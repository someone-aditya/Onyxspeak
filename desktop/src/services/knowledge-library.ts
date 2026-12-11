import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { KnowledgeDocument } from "../../../shared/types";
import type { LocalDatabase } from "../database/store";
import type { ProviderManager } from "./providers/manager";

function extractPdfPrintableText(buffer: Buffer): string {
  // Lightweight pure-JS text stream extraction for uncompressed PDF text operators;
  // reports clearly if the PDF uses compressed streams or scanned images.
  const latin = buffer.toString("latin1");
  const matches = latin.match(/\(([^()]{2,200})\)\s*Tj/g) ?? [];
  const extracted = matches
    .map((m) =>
      m
        .replace(/^\(/, "")
        .replace(/\)\s*Tj$/, "")
        .replace(/\\([()\\])/g, "$1"),
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (extracted.length > 20) return extracted;
  return "[PDF imported: compressed or image-based PDF detected. Plaintext extraction requires text-layer PDFs or external OCR.]";
}

export class KnowledgeLibraryService {
  private readonly db: LocalDatabase;
  private readonly providers: ProviderManager;

  constructor(db: LocalDatabase, providers: ProviderManager) {
    this.db = db;
    this.providers = providers;
  }

  list(): KnowledgeDocument[] {
    return this.db.getSnapshot().knowledge;
  }

  importFromFile(filePath: string, folder = "General"): KnowledgeDocument {
    const stat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const rawBuf = fs.readFileSync(filePath);
    const content = ext === ".pdf" ? extractPdfPrintableText(rawBuf) : rawBuf.toString("utf-8");

    const doc: KnowledgeDocument = {
      id: crypto.randomUUID(),
      title: path.basename(filePath),
      folder: folder.trim() || "General",
      sourcePath: filePath,
      fileType: ext.replace(/^\./, "") || "txt",
      sizeBytes: stat.size,
      content,
      summary: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.db.update((draft) => {
      draft.knowledge.unshift(doc);
    });
    this.db.appendAudit({
      actor: "KnowledgeLibrary",
      action: "import_file",
      target: filePath,
      approved: true,
      result: "success",
    });
    return doc;
  }

  createNote(title: string, content: string, folder = "Notes"): KnowledgeDocument {
    const doc: KnowledgeDocument = {
      id: crypto.randomUUID(),
      title: title.trim() || "Untitled Note",
      folder: folder.trim() || "Notes",
      sourcePath: null,
      fileType: "md",
      sizeBytes: Buffer.byteLength(content, "utf-8"),
      content,
      summary: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.db.update((draft) => {
      draft.knowledge.unshift(doc);
    });
    return doc;
  }

  rename(id: string, title: string, folder?: string): void {
    this.db.update((draft) => {
      const target = draft.knowledge.find((d) => d.id === id);
      if (!target) return;
      target.title = title.trim() || target.title;
      if (folder !== undefined) target.folder = folder.trim() || target.folder;
      target.updatedAt = new Date().toISOString();
    });
  }

  delete(id: string): void {
    this.db.update((draft) => {
      draft.knowledge = draft.knowledge.filter((d) => d.id !== id);
    });
  }

  search(query: string, limit = 8): KnowledgeDocument[] {
    const q = query.trim().toLowerCase();
    const docs = this.db.getSnapshot().knowledge;
    if (!q) return docs.slice(0, limit);
    const terms = q.split(/\s+/).filter(Boolean);
    return docs
      .map((doc) => {
        const hay = `${doc.title}\n${doc.folder}\n${doc.content}`.toLowerCase();
        let score = 0;
        for (const t of terms) {
          if (doc.title.toLowerCase().includes(t)) score += 5;
          if (hay.includes(t)) score += 2;
        }
        return { doc, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.doc);
  }

  exportToFile(id: string, destinationPath: string): void {
    const doc = this.db.getSnapshot().knowledge.find((d) => d.id === id);
    if (!doc) throw new Error("Document not found.");
    fs.writeFileSync(destinationPath, doc.content, "utf-8");
  }

  async summarize(id: string): Promise<KnowledgeDocument> {
    const doc = this.db.getSnapshot().knowledge.find((d) => d.id === id);
    if (!doc) throw new Error("Document not found.");
    const snippet = doc.content.slice(0, 12000);
    const res = await this.providers.executeChat({
      messages: [
        {
          role: "system",
          content:
            "Summarize the provided local document clearly with key takeaways and action items.",
        },
        {
          role: "user",
          content: `Title: ${doc.title}\n\n${snippet}`,
        },
      ],
      onToken: () => {},
    });

    let updatedDoc = doc;
    this.db.update((draft) => {
      const target = draft.knowledge.find((d) => d.id === id);
      if (target) {
        target.summary = res.fullText;
        target.updatedAt = new Date().toISOString();
        updatedDoc = { ...target };
      }
    });
    return updatedDoc;
  }
}
