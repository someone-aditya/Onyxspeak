import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_KNOWLEDGE_COLLECTION_ID,
  createDefaultKnowledgeCollection,
} from "../../../shared/state-normalizer";
import type {
  KnowledgeChunk,
  KnowledgeDocument,
  KnowledgeDocumentMeta,
} from "../../../shared/types";
import type { LocalDatabase } from "../database/store";
import type { IntelligenceEngine } from "./intelligence";
import {
  chunkDocumentText,
  computeDocumentChecksum,
  extractPdfText,
} from "./knowledge/document-parser";
import type { ProviderManager } from "./providers/manager";

export class KnowledgeLibraryService {
  private readonly db: LocalDatabase;
  private readonly providers: ProviderManager;
  private readonly intelligence?: IntelligenceEngine;

  constructor(db: LocalDatabase, providers: ProviderManager, intelligence?: IntelligenceEngine) {
    this.db = db;
    this.providers = providers;
    this.intelligence = intelligence;
  }

  private indexSync(
    doc: KnowledgeDocument,
    parserEngine: string,
    warning: string | null = null,
  ): void {
    const folderName = doc.folder.trim() || "General";
    const now = new Date().toISOString();

    this.db.update((draft) => {
      if (draft.knowledgeCollections.length === 0) {
        draft.knowledgeCollections.push(createDefaultKnowledgeCollection());
      }
      let col = draft.knowledgeCollections.find(
        (c) => c.name.toLowerCase() === folderName.toLowerCase(),
      );
      if (!col) {
        col =
          folderName.toLowerCase() === "general"
            ? createDefaultKnowledgeCollection()
            : {
                id: `col-${crypto.randomUUID().slice(0, 8)}`,
                name: folderName,
                description: `Local collection: ${folderName}`,
                createdAt: now,
                updatedAt: now,
              };
        if (!draft.knowledgeCollections.some((c) => c.id === col!.id)) {
          draft.knowledgeCollections.push(col);
        }
      }

      const drafts = chunkDocumentText(doc.content);
      const chunks: KnowledgeChunk[] = drafts.map((ch) => ({
        id: crypto.randomUUID(),
        documentId: doc.id,
        collectionId: col?.id ?? DEFAULT_KNOWLEDGE_COLLECTION_ID,
        chunkIndex: ch.chunkIndex,
        sectionTitle: ch.sectionTitle,
        content: ch.content,
        charStart: ch.charStart,
        charEnd: ch.charEnd,
        tokenEstimate: ch.tokenEstimate,
      }));
      const meta: KnowledgeDocumentMeta = {
        documentId: doc.id,
        collectionId: col?.id ?? DEFAULT_KNOWLEDGE_COLLECTION_ID,
        checksum: computeDocumentChecksum(doc.content),
        parserEngine,
        chunkCount: chunks.length,
        indexedAt: now,
        embeddingMode: "lexical",
        warning,
      };
      draft.knowledgeChunks = draft.knowledgeChunks.filter((c) => c.documentId !== doc.id);
      draft.knowledgeChunks.push(...chunks);
      draft.knowledgeDocMeta[doc.id] = meta;
    });
  }

  list(): KnowledgeDocument[] {
    return this.db.getSnapshot().knowledge;
  }

  importFromFile(filePath: string, folder = "General"): KnowledgeDocument {
    const stat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const rawBuf = fs.readFileSync(filePath);
    let content = "";
    let warning: string | null = null;
    let parserEngine = "utf8-text";

    if (ext === ".pdf") {
      const pdfRes = extractPdfText(rawBuf);
      content = pdfRes.text;
      warning = pdfRes.warning;
      parserEngine = "pdf-stream-zlib";
    } else {
      content = rawBuf.toString("utf-8");
    }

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
    this.indexSync(doc, parserEngine, warning);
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
    this.indexSync(doc, "markdown-note");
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
      draft.knowledgeChunks = draft.knowledgeChunks.filter((c) => c.documentId !== id);
      delete draft.knowledgeDocMeta[id];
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
    const messages = [
      {
        role: "system" as const,
        content:
          "Summarize the provided local document clearly with key takeaways and action items.",
      },
      {
        role: "user" as const,
        content: `Title: ${doc.title}\n\n${snippet}`,
      },
    ];
    const res = this.intelligence
      ? await this.intelligence.execute({
          messages,
          taskCategory: "summarization",
          includesLocalDocumentContext: true,
        })
      : await this.providers.executeChat({
          messages,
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
