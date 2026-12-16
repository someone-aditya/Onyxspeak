import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import type { GeneratedOutputRecord, OutputFormat } from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import type { LocalDatabase } from "../../database/store";
import type { PermissionManager } from "../agents/permission-manager";

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "onyx-output"
  );
}

function escapePdfLiteral(line: string): string {
  return line
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Generates a valid multi-line PDF 1.4 document with real byte-offset xref table
 * and literal `(text) Tj` commands readable by PDF viewers and ONYX KnowledgeEngine.
 */
export function buildValidPdfBuffer(title: string, bodyText: string): Buffer {
  const rawLines = [title, "", ...bodyText.split(/\r?\n/)];
  const wrappedLines: string[] = [];
  for (const line of rawLines) {
    if (!line.trim()) {
      wrappedLines.push("");
      continue;
    }
    let remaining = line;
    while (remaining.length > 88) {
      wrappedLines.push(remaining.slice(0, 88));
      remaining = remaining.slice(88);
    }
    wrappedLines.push(remaining);
  }

  const linesPerPage = 44;
  const pages: string[][] = [];
  for (let i = 0; i < wrappedLines.length; i += linesPerPage) {
    pages.push(wrappedLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([title]);

  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font
  const pageObjNums: number[] = [];
  let nextObjNum = 4;
  const pageEntries: Array<{ pageObjNum: number; contentObjNum: number; stream: string }> = [];

  for (const pageLines of pages) {
    const contentOps: string[] = ["BT", "/F1 11 Tf", "54 750 Td", "15 TL"];
    for (let idx = 0; idx < pageLines.length; idx += 1) {
      const escaped = escapePdfLiteral(pageLines[idx]!);
      if (idx === 0) {
        contentOps.push(`(${escaped}) Tj`);
      } else {
        contentOps.push(`T* (${escaped}) Tj`);
      }
    }
    contentOps.push("ET");
    const stream = contentOps.join("\n");
    const pageObjNum = nextObjNum++;
    const contentObjNum = nextObjNum++;
    pageObjNums.push(pageObjNum);
    pageEntries.push({ pageObjNum, contentObjNum, stream });
  }

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageObjNums.length} >>\nendobj\n`;
  objects[3] = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;

  for (const entry of pageEntries) {
    objects[entry.pageObjNum] =
      `${entry.pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${entry.contentObjNum} 0 R >>\nendobj\n`;
    const byteLen = Buffer.byteLength(entry.stream, "latin1");
    objects[entry.contentObjNum] =
      `${entry.contentObjNum} 0 obj\n<< /Length ${byteLen} >>\nstream\n${entry.stream}\nendstream\nendobj\n`;
  }

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 1; i < nextObjNum; i += 1) {
    offsets[i] = Buffer.byteLength(pdf, "latin1");
    pdf += objects[i]!;
  }
  const xrefStart = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${nextObjNum}\n0000000000 65535 f \n`;
  for (let i = 1; i < nextObjNum; i += 1) {
    pdf += `${String(offsets[i]!).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${nextObjNum} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

/**
 * Generates a valid Word (.docx) OpenXML archive using JSZip.
 */
export async function buildValidDocxBuffer(title: string, bodyText: string): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style>
</w:styles>`,
  );

  const paragraphs = [title, ...bodyText.split(/\r?\n/)].map((line, index) => {
    const style = index === 0 ? '<w:pPr><w:pStyle w:val="Title"/></w:pPr>' : "";
    return `<w:p>${style}<w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`;
  });

  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join("\n    ")}
    <w:sectPr/>
  </w:body>
</w:document>`,
  );

  return zip.generateAsync({ type: "nodebuffer" });
}

export class OutputManager {
  private readonly db: LocalDatabase;
  private readonly permissions: PermissionManager;
  private readonly core: OnyxCore;

  constructor(db: LocalDatabase, permissions: PermissionManager, core: OnyxCore) {
    this.db = db;
    this.permissions = permissions;
    this.core = core;
    this.core.modules.register({
      id: "output-manager",
      name: "OutputManager",
      version: "1.0.0-beta.1",
      status: "ready",
      detail: "Multi-format export manager (.md, .txt, .csv, .json, .code, .pdf, .docx)",
      capabilities: [
        "pdf-1.4-generation",
        "docx-openxml-generation",
        "path-confined-exports",
        "output-library-tracking",
      ],
    });
  }

  listOutputs(): GeneratedOutputRecord[] {
    return this.db.getSnapshot().generatedOutputs;
  }

  deleteOutput(outputId: string): void {
    this.db.update((draft) => {
      draft.generatedOutputs = draft.generatedOutputs.filter((o) => o.id !== outputId);
    });
  }

  async exportOutput(params: {
    title: string;
    content: string;
    format: OutputFormat;
    sourceType: GeneratedOutputRecord["sourceType"];
    sourceId?: string | null;
    destinationDir?: string;
    overwrite?: boolean;
  }): Promise<GeneratedOutputRecord> {
    const targetDir = params.destinationDir
      ? path.resolve(params.destinationDir)
      : this.db.outputsDir;
    const isDefaultOutputs = path.resolve(targetDir) === path.resolve(this.db.outputsDir);
    if (!isDefaultOutputs) {
      const check = this.permissions.isPathAllowed(targetDir, "write");
      if (!check.allowed) {
        throw new Error(
          check.reason ?? `Export path "${targetDir}" is outside approved directories.`,
        );
      }
    }

    fs.mkdirSync(targetDir, { recursive: true });
    const ext = params.format === "code" ? "txt" : params.format;
    const baseName = slugify(params.title);
    let filePath = path.join(targetDir, `${baseName}.${ext}`);
    if (fs.existsSync(filePath) && !params.overwrite) {
      filePath = path.join(targetDir, `${baseName}-${Date.now()}.${ext}`);
    }

    let buffer: Buffer;
    let validated = true;

    if (params.format === "pdf") {
      buffer = buildValidPdfBuffer(params.title, params.content);
      validated = buffer.subarray(0, 5).toString("latin1") === "%PDF-";
    } else if (params.format === "docx") {
      buffer = await buildValidDocxBuffer(params.title, params.content);
      validated = buffer.subarray(0, 2).toString("latin1") === "PK";
    } else if (params.format === "json") {
      let formatted = params.content;
      try {
        formatted = JSON.stringify(JSON.parse(params.content), null, 2);
      } catch {
        formatted = JSON.stringify({ title: params.title, content: params.content }, null, 2);
      }
      buffer = Buffer.from(formatted, "utf-8");
    } else {
      buffer = Buffer.from(params.content, "utf-8");
    }

    fs.writeFileSync(filePath, buffer);
    const stat = fs.statSync(filePath);

    const record: GeneratedOutputRecord = {
      id: crypto.randomUUID(),
      title: params.title.trim() || "ONYX Output",
      sourceType: params.sourceType,
      sourceId: params.sourceId ?? null,
      format: params.format,
      filePath,
      sizeBytes: stat.size,
      contentPreview: params.content.slice(0, 400),
      validated,
      createdAt: new Date().toISOString(),
    };

    this.db.update((draft) => {
      draft.generatedOutputs.unshift(record);
      if (draft.generatedOutputs.length > 120) {
        draft.generatedOutputs = draft.generatedOutputs.slice(0, 120);
      }
    });
    this.db.appendAudit({
      actor: "OutputManager",
      action: `export_${params.format}`,
      target: filePath,
      approved: true,
      result: "success",
    });
    this.core.events.emit("output:exported", {
      outputId: record.id,
      title: record.title,
      format: record.format,
    });
    return record;
  }
}
