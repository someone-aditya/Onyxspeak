import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import JSZip from "jszip";

export interface ParsedDocumentResult {
  title: string;
  fileType: string;
  sizeBytes: number;
  checksum: string;
  content: string;
  parserEngine: string;
  warning: string | null;
}

export interface TextChunkDraft {
  chunkIndex: number;
  sectionTitle: string;
  content: string;
  charStart: number;
  charEnd: number;
  tokenEstimate: number;
}

export const SUPPORTED_KNOWLEDGE_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".json",
  ".pdf",
  ".docx",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".rs",
  ".go",
  ".html",
  ".css",
  ".yaml",
  ".yml",
  ".sql",
  ".log",
]);

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\([()\\])/g, "$1")
    .replace(/\\([0-7]{1,3})/g, (_m, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length < 2) return "";
  const bytes = Buffer.from(clean.length % 2 === 0 ? clean : `${clean}0`, "hex");
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    // UTF-16BE with BOM
    const chars: string[] = [];
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i]! << 8) | bytes[i + 1]!;
      if (code >= 32 || code === 10) chars.push(String.fromCharCode(code));
    }
    return chars.join("");
  }
  return Array.from(bytes)
    .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : b === 10 || b === 13 ? "\n" : " "))
    .join("");
}

function extractTextOperatorsFromPdfChunk(source: string): string[] {
  const out: string[] = [];

  // Match literal strings inside ( ... ) Tj or [ ... ] TJ arrays
  const tjMatches = source.match(/\((?:\\.|[^\\()])*\)\s*Tj/g) ?? [];
  for (const m of tjMatches) {
    const inner = m.replace(/^\(/, "").replace(/\)\s*Tj$/, "");
    const decoded = decodePdfLiteralString(inner).trim();
    if (decoded) out.push(decoded);
  }

  const tjArrayMatches = source.match(/\[(?:[^[\]]*)\]\s*TJ/g) ?? [];
  for (const arr of tjArrayMatches) {
    const parts: string[] = [];
    const innerItems = arr.match(/\((?:\\.|[^\\()])*\)|<([0-9a-fA-F\s]+)>/g) ?? [];
    for (const item of innerItems) {
      if (item.startsWith("(")) {
        parts.push(decodePdfLiteralString(item.slice(1, -1)));
      } else if (item.startsWith("<")) {
        parts.push(decodePdfHexString(item.slice(1, -1)));
      }
    }
    const joined = parts.join("").trim();
    if (joined) out.push(joined);
  }

  const hexTjMatches = source.match(/<([0-9a-fA-F\s]{4,})>\s*Tj/g) ?? [];
  for (const m of hexTjMatches) {
    const hex = m.replace(/^</, "").replace(/>\s*Tj$/, "");
    const decoded = decodePdfHexString(hex).trim();
    if (decoded) out.push(decoded);
  }

  return out;
}

export function extractPdfText(buffer: Buffer): { text: string; warning: string | null } {
  const header = buffer.subarray(0, 16).toString("latin1");
  if (!header.includes("%PDF")) {
    throw new Error("Invalid PDF header: file does not begin with %PDF.");
  }

  const latin = buffer.toString("latin1");
  if (/\/Encrypt\b/.test(latin)) {
    throw new Error("Encrypted PDF detected. Remove password protection before importing.");
  }

  const extractedParts: string[] = [];

  // 1. Direct uncompressed operators in file body
  extractedParts.push(...extractTextOperatorsFromPdfChunk(latin));

  const MAX_PDF_INFLATE_BYTES = 10 * 1024 * 1024;
  const MAX_TOTAL_STREAM_TEXT_BYTES = 4 * 1024 * 1024;
  let totalStreamTextBytes = 0;

  // 2. Decompress FlateDecode PDF streams via Node built-in zlib
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(latin)) !== null) {
    if (totalStreamTextBytes >= MAX_TOTAL_STREAM_TEXT_BYTES) break;
    const rawStream = match[1];
    if (!rawStream) continue;
    const rawBytes = Buffer.from(rawStream, "latin1");
    let inflated: Buffer | null = null;
    try {
      inflated = zlib.inflateSync(rawBytes, { maxOutputLength: MAX_PDF_INFLATE_BYTES });
    } catch {
      try {
        inflated = zlib.inflateRawSync(rawBytes, { maxOutputLength: MAX_PDF_INFLATE_BYTES });
      } catch {
        inflated = null;
      }
    }
    if (inflated) {
      totalStreamTextBytes += inflated.byteLength;
      const streamText = inflated.toString("latin1");
      extractedParts.push(...extractTextOperatorsFromPdfChunk(streamText));
    }
  }

  const combined = extractedParts
    .join(" ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const printableChars = (combined.match(/[a-zA-Z0-9.,;:!?'"()\-\s]/g) ?? []).length;
  const printableRatio = combined.length > 0 ? printableChars / combined.length : 0;

  if (combined.length >= 16 && printableRatio >= 0.7) {
    return { text: combined, warning: null };
  }

  return {
    text: "[PDF imported with no extractable text layer: scanned/image-only or custom-encoded PDF detected. OCR is required for full text search.]",
    warning:
      "No readable text layer extracted (scanned/image-only or custom font encoding). File metadata indexed, OCR recommended.",
  };
}

export async function extractDocxText(buffer: Buffer): Promise<string> {
  const MAX_DOCX_XML_BYTES = 15 * 1024 * 1024;
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Invalid DOCX archive: missing word/document.xml.");
  }
  const metaSize = (docFile as unknown as { _data?: { uncompressedSize?: number } })._data
    ?.uncompressedSize;
  if (typeof metaSize === "number" && metaSize > MAX_DOCX_XML_BYTES) {
    throw new Error("DOCX word/document.xml exceeds 15 MB safety limit.");
  }
  const xml = await docFile.async("string");
  if (Buffer.byteLength(xml, "utf-8") > MAX_DOCX_XML_BYTES) {
    throw new Error("DOCX content exceeds 15 MB safety limit.");
  }

  // Preserve paragraph breaks cleanly
  const paragraphs = xml
    .replace(/<w:tab\b[^>]*\/>/g, "\t")
    .replace(/<w:br\b[^>]*\/>/g, "\n")
    .split(/<\/w:p>/g)
    .map((para) =>
      decodeXmlEntities(para.replace(/<[^>]+>/g, ""))
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter((p) => p.length > 0);

  return paragraphs.join("\n\n").trim();
}

export function computeDocumentChecksum(content: Buffer | string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

export function chunkDocumentText(
  content: string,
  options?: { maxChars?: number; overlapChars?: number },
): TextChunkDraft[] {
  const maxChars = Math.max(250, options?.maxChars ?? 1100);
  const overlapChars = Math.max(
    0,
    Math.min(Math.floor(maxChars / 2), options?.overlapChars ?? 160),
  );
  const normalized = content.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return [];
  }

  const lines = normalized.split("\n");
  const sections: Array<{ title: string; startOffset: number; text: string }> = [];
  let currentTitle = "Document Body";
  let currentLines: string[] = [];
  let currentOffset = 0;
  let cursor = 0;

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch && currentLines.join("\n").trim().length > 0) {
      sections.push({
        title: currentTitle,
        startOffset: currentOffset,
        text: currentLines.join("\n").trim(),
      });
      currentTitle = headingMatch[2]!.trim().slice(0, 90);
      currentLines = [line];
      currentOffset = cursor;
    } else {
      if (headingMatch && currentLines.length === 0) {
        currentTitle = headingMatch[2]!.trim().slice(0, 90);
      }
      currentLines.push(line);
    }
    cursor += line.length + 1;
  }

  if (currentLines.join("\n").trim().length > 0) {
    sections.push({
      title: currentTitle,
      startOffset: currentOffset,
      text: currentLines.join("\n").trim(),
    });
  }

  const chunks: TextChunkDraft[] = [];
  let chunkIndex = 0;

  for (const section of sections) {
    const text = section.text;
    if (text.length <= maxChars) {
      chunks.push({
        chunkIndex: chunkIndex++,
        sectionTitle: section.title,
        content: text,
        charStart: section.startOffset,
        charEnd: section.startOffset + text.length,
        tokenEstimate: Math.max(1, Math.ceil(text.length / 4)),
      });
      continue;
    }

    let pos = 0;
    while (pos < text.length) {
      let end = Math.min(text.length, pos + maxChars);
      if (end < text.length) {
        const breakCandidate = Math.max(
          text.lastIndexOf("\n\n", end),
          text.lastIndexOf(". ", end),
          text.lastIndexOf("\n", end),
          text.lastIndexOf(" ", end),
        );
        if (breakCandidate > pos + Math.floor(maxChars * 0.45)) {
          end = breakCandidate + 1;
        }
      }

      const slice = text.slice(pos, end).trim();
      if (slice.length > 0) {
        chunks.push({
          chunkIndex: chunkIndex++,
          sectionTitle: section.title,
          content: slice,
          charStart: section.startOffset + pos,
          charEnd: section.startOffset + end,
          tokenEstimate: Math.max(1, Math.ceil(slice.length / 4)),
        });
      }

      if (end >= text.length) break;
      const nextPos = Math.max(pos + 1, end - overlapChars);
      pos = nextPos;
    }
  }

  return chunks;
}

export async function parseDocumentFromFile(filePath: string): Promise<ParsedDocumentResult> {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    throw new Error(`Not a regular file: ${filePath}`);
  }
  if (stat.size > 25 * 1024 * 1024) {
    throw new Error(`File exceeds 25 MB Knowledge indexing limit: ${path.basename(filePath)}`);
  }

  const ext = path.extname(filePath).toLowerCase();
  const rawBuf = fs.readFileSync(filePath);
  const checksum = computeDocumentChecksum(rawBuf);
  const title = path.basename(filePath);

  if (ext === ".pdf") {
    const { text, warning } = extractPdfText(rawBuf);
    return {
      title,
      fileType: "pdf",
      sizeBytes: stat.size,
      checksum,
      content: text,
      parserEngine: "pdf-stream-zlib",
      warning,
    };
  }

  if (ext === ".docx") {
    const text = await extractDocxText(rawBuf);
    return {
      title,
      fileType: "docx",
      sizeBytes: stat.size,
      checksum,
      content: text || "[DOCX document contained no extractable body paragraphs.]",
      parserEngine: "docx-jszip-xml",
      warning: text ? null : "Document contained no readable XML paragraphs.",
    };
  }

  const text = rawBuf.toString("utf-8");
  return {
    title,
    fileType: ext.replace(/^\./, "") || "txt",
    sizeBytes: stat.size,
    checksum,
    content: text,
    parserEngine: ext === ".csv" ? "utf8-csv" : ext === ".json" ? "utf8-json" : "utf8-text",
    warning: null,
  };
}
