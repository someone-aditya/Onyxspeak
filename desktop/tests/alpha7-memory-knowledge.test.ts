import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import JSZip from "jszip";
import { afterEach, describe, expect, it } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import { LATEST_DB_VERSION, runDatabaseMigrations } from "../src/database/migrations";
import type { EncryptionBackend } from "../src/main/secrets";
import { chunkDocumentText, parseDocumentFromFile } from "../src/services/knowledge";

const mockCrypto: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(p, "utf-8"),
  decryptString: (b) => b.toString("utf-8"),
};

const tempDirs: string[] = [];
const openServers: http.Server[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-alpha7-test-"));
  tempDirs.push(dir);
  return dir;
}

async function startMockServer(
  handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void,
): Promise<string> {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.from(c)));
    req.on("end", () => handler(req, Buffer.concat(chunks).toString("utf-8"), res));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  openServers.push(server);
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Failed to start mock server.");
  return `http://127.0.0.1:${addr.port}`;
}

async function buildRealDocx(filePath: string, paragraphs: string[]): Promise<void> {
  const zip = new JSZip();
  const bodyXml = paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join("");
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${bodyXml}</w:body></w:document>`,
  );
  const buf = await zip.generateAsync({ type: "nodebuffer" });
  fs.writeFileSync(filePath, buf);
}

function buildFlatePdf(filePath: string, textLine: string): void {
  const contentStream = `BT /F1 12 Tf 72 720 Td (${textLine}) Tj ET`;
  const compressed = zlib.deflateSync(Buffer.from(contentStream, "latin1"));
  const header = Buffer.from(
    "%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n4 0 obj<< /Filter /FlateDecode >>\nstream\n",
    "latin1",
  );
  const footer = Buffer.from("\nendstream\nendobj\n%%EOF", "latin1");
  fs.writeFileSync(filePath, Buffer.concat([header, compressed, footer]));
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  await Promise.all(
    openServers.splice(0).map(
      (s) =>
        new Promise<void>((resolve) => {
          s.close(() => resolve());
        }),
    ),
  );
});

describe("ONYX Alpha 7 — Persistent Memory & Knowledge Intelligence", () => {
  it("parses real DOCX archives, zlib-compressed PDFs, and section-chunks Markdown cleanly", async () => {
    const dir = makeTempDir();
    const docxPath = path.join(dir, "architecture.docx");
    await buildRealDocx(docxPath, [
      "ONYX Architecture Specification",
      "The Intelligence Engine routes tasks locally or to approved cloud models.",
    ]);
    const parsedDocx = await parseDocumentFromFile(docxPath);
    expect(parsedDocx.parserEngine).toBe("docx-jszip-xml");
    expect(parsedDocx.content).toContain("ONYX Architecture Specification");
    expect(parsedDocx.content).toContain("Intelligence Engine routes tasks locally");

    const pdfPath = path.join(dir, "compressed-report.pdf");
    buildFlatePdf(pdfPath, "FlateDecode PDF quarterly reliability report 99.95 uptime");
    const parsedPdf = await parseDocumentFromFile(pdfPath);
    expect(parsedPdf.parserEngine).toBe("pdf-stream-zlib");
    expect(parsedPdf.content).toContain("quarterly reliability report 99.95 uptime");
    expect(parsedPdf.warning).toBeNull();

    const scannedPdfPath = path.join(dir, "scanned.pdf");
    fs.writeFileSync(scannedPdfPath, "%PDF-1.4\n%binary image stream only\n%%EOF", "latin1");
    const parsedScanned = await parseDocumentFromFile(scannedPdfPath);
    expect(parsedScanned.warning).toMatch(/OCR/i);

    const mdChunks = chunkDocumentText(
      "# Intro\nAlpha text.\n\n## Details\n" + "Word ".repeat(350),
      { maxChars: 400, overlapChars: 60 },
    );
    expect(mdChunks.length).toBeGreaterThan(2);
    expect(mdChunks[0]?.sectionTitle).toBe("Intro");
    expect(mdChunks[1]?.sectionTitle).toBe("Details");
  });

  it("manages categorized memories with secret protection, revisions, scoped retrieval, and Private Mode pause", () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);

    expect(() =>
      backend.memoryEngine.createRecord({
        content: "My Gemini key is AIzaSyFakeTestKey1234567890abcd",
        category: "important-instruction",
      }),
    ).toThrow(/sensitive credential/i);

    const pref = backend.memoryEngine.createRecord({
      content: "Always write concise TypeScript code with Zod schemas",
      category: "user-preference",
      pinned: true,
      importance: 5,
      tags: ["typescript", "zod"],
    });
    const proj = backend.memoryEngine.createRecord({
      content: "Use Postgres connection pooling for BillingService",
      category: "project-memory",
      projectId: "proj-billing",
    });

    backend.memoryEngine.updateRecord(pref.id, {
      content: "Always write concise TypeScript code with Zod v4 schemas",
    });
    const refreshed = backend.memoryEngine.listRecords().find((r) => r.id === pref.id);
    expect(refreshed?.revisions).toHaveLength(1);
    expect(refreshed?.revisions[0]?.content).toContain("with Zod schemas");

    const globalHits = backend.memoryEngine.retrieveRelevant({
      query: "TypeScript schema design",
    });
    expect(globalHits.some((m) => m.id === pref.id)).toBe(true);
    expect(globalHits.some((m) => m.id === proj.id)).toBe(false);

    const projectHits = backend.memoryEngine.retrieveRelevant({
      query: "BillingService pooling",
      projectId: "proj-billing",
    });
    expect(projectHits.some((m) => m.id === proj.id)).toBe(true);

    // Candidate extraction skips secrets & honors Private Mode
    const extracted = backend.memoryEngine.extractCandidatesFromExchange({
      userPrompt: "I prefer dark terminal themes. My token is ghp_Abcdef12345678901234567890.",
      conversationId: "conv-1",
    });
    expect(extracted).toHaveLength(1);
    expect(extracted[0]?.approved).toBe(false);

    backend.updateSettings({ privateMode: true });
    expect(backend.memoryEngine.retrieveRelevant({ query: "TypeScript" })).toEqual([]);
    expect(
      backend.memoryEngine.extractCandidatesFromExchange({
        userPrompt: "Always use spaces instead of tabs.",
        conversationId: "conv-2",
      }),
    ).toEqual([]);

    const exported = backend.memoryEngine.exportJson();
    expect(exported.count).toBeGreaterThanOrEqual(2);
    const importSummary = backend.memoryEngine.importJson({
      records: [
        { content: "Imported safe fact about Rust builds", category: "explicit-fact" },
        { content: "sk-test-secret-12345678901234567890", category: "frequent-info" },
      ],
    });
    expect(importSummary.imported).toBe(1);
    expect(importSummary.skippedSensitive).toBe(1);
  });

  it("executes verified Knowledge RAG with honest no-evidence handling, document comparison, and privacy boundary enforcement", async () => {
    const dir = makeTempDir();
    const docsDir = path.join(dir, "workspace-docs");
    fs.mkdirSync(docsDir, { recursive: true });
    fs.writeFileSync(
      path.join(docsDir, "latency-guide.md"),
      "# Latency Guide\nP99 latency must remain below 120ms for local Ollama streaming inference.\n",
    );
    fs.writeFileSync(
      path.join(docsDir, "security-guide.md"),
      "# Security Guide\nAll cloud API keys stay inside vault.enc protected by Electron safeStorage.\n",
    );

    const ollamaUrl = await startMockServer((req, _body, res) => {
      if (req.url === "/api/version") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ version: "0.5.1" }));
        return;
      }
      if (req.url === "/api/tags") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ models: [{ name: "qwen2.5:7b", size: 4_000_000_000 }] }));
        return;
      }
      if (req.url === "/api/chat") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: { role: "assistant", content: "Per [1], P99 latency target is under 120ms." },
            done: true,
            prompt_eval_count: 30,
            eval_count: 10,
          }) + "\n",
        );
        return;
      }
      res.writeHead(404).end();
    });

    const backend = new OnyxBackend(dir, mockCrypto);
    backend.updateProviderConfig("ollama", {
      endpoint: ollamaUrl,
      enabled: true,
      defaultModel: "qwen2.5:7b",
    });
    await backend.providers.refreshModels("ollama");
    backend.updateSettings({
      operatingMode: "auto",
      activeProviderId: "ollama",
      activeModelId: "qwen2.5:7b",
      routing: {
        preference: "local-first",
        requestTimeoutMs: 15000,
        maxRetries: 1,
        allowAutoFallback: false,
        allowCloudDocumentContext: false,
      },
    });

    backend.agentPermissions.addApprovedFolder(docsDir);
    const col = backend.knowledgeEngine.createCollection("Engineering Docs");
    const job = await backend.knowledgeEngine.importApprovedFolder(docsDir, col.id);
    expect(job.status).toBe("completed");
    expect(job.filesProcessed).toBe(2);

    // No-evidence guard prevents fabricated citations
    const noMatch = await backend.knowledgeEngine.answerQuestion({
      question: "What is the underwater volcano depth on Europa?",
      collectionId: col.id,
    });
    expect(noMatch.noEvidenceFound).toBe(true);
    expect(noMatch.citations).toEqual([]);

    // Grounded RAG query returns real citation pointing to latency-guide.md
    const rag = await backend.knowledgeEngine.answerQuestion({
      question: "What is the P99 latency target?",
      collectionId: col.id,
    });
    expect(rag.grounded).toBe(true);
    expect(rag.citations.length).toBeGreaterThanOrEqual(1);
    expect(rag.citations[0]?.documentTitle).toBe("latency-guide.md");
    expect(rag.citations[0]?.excerpt).toContain("120ms");

    // Document comparison works across 2 docs
    const docs = backend.knowledge.list();
    const cmp = await backend.knowledgeEngine.compareDocuments([docs[0]!.id, docs[1]!.id]);
    expect(cmp.citations).toHaveLength(2);
    expect(cmp.answer.length).toBeGreaterThan(5);

    // Tool hook integrates KnowledgeEngine chunk retrieval
    const toolRes = await backend.tools.executeTool({
      toolName: "knowledge-search",
      input: { query: "vault.enc safeStorage" },
    });
    expect(toolRes.summary).toContain("Knowledge entry");

    // Cloud document privacy block when cloud-only is active and local is offline
    const cloudMockUrl = await startMockServer((req, _body, res) => {
      if (req.url?.startsWith("/models")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ models: [{ name: "models/gemini-2.5-flash" }] }));
        return;
      }
      res.writeHead(404).end();
    });
    backend.updateProviderConfig("gemini", { enabled: true, endpoint: cloudMockUrl });
    backend.saveProviderApiKey("gemini", "AIzaSyMockCloudKeyForTest1234567");
    await backend.providers.refreshModels("gemini");
    backend.updateProviderConfig("ollama", { enabled: false });
    backend.updateSettings({
      operatingMode: "online",
      routing: {
        preference: "cloud-first",
        requestTimeoutMs: 15000,
        maxRetries: 0,
        allowAutoFallback: false,
        allowCloudDocumentContext: false,
      },
    });
    await expect(
      backend.knowledgeEngine.answerQuestion({ question: "What is the P99 latency target?" }),
    ).rejects.toThrow(/blocked|privacy|cloud/i);
  });

  it("migrates legacy v1/v3 databases to v4 while indexing existing knowledge documents", () => {
    const legacyV3 = {
      version: 3,
      memories: [
        {
          id: "m-legacy",
          content: "User builds desktop apps with Electron",
          category: "project",
          approved: true,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      knowledge: [
        {
          id: "k-legacy",
          title: "Runbook.md",
          folder: "Operations",
          sourcePath: null,
          fileType: "md",
          sizeBytes: 120,
          content: "# Incident Runbook\nRestart worker pool if queue depth exceeds 500.",
          summary: null,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    };

    const { migrated, changed } = runDatabaseMigrations(legacyV3);
    expect(changed).toBe(true);
    expect(migrated.version).toBe(LATEST_DB_VERSION);
    expect(migrated.memoryRecords).toHaveLength(1);
    expect(migrated.memoryRecords[0]?.category).toBe("project-memory");
    expect(migrated.knowledgeChunks.length).toBeGreaterThanOrEqual(1);
    expect(migrated.knowledgeDocMeta["k-legacy"]?.parserEngine).toBe("migrated-v3");
    expect(migrated.knowledgeCollections.some((c) => c.name === "Operations")).toBe(true);
  });
});
