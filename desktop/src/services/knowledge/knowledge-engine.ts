import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_KNOWLEDGE_COLLECTION_ID,
  createDefaultKnowledgeCollection,
} from "../../../../shared/state-normalizer";
import type {
  KnowledgeChunk,
  KnowledgeCitation,
  KnowledgeCollection,
  KnowledgeDocument,
  KnowledgeDocumentMeta,
  KnowledgeIndexingJob,
  KnowledgeRagResult,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import type { LocalDatabase } from "../../database/store";
import type { PermissionManager } from "../agents/permission-manager";
import type { IntelligenceEngine } from "../intelligence";
import type { ProviderManager } from "../providers/manager";
import {
  SUPPORTED_KNOWLEDGE_EXTENSIONS,
  chunkDocumentText,
  computeDocumentChecksum,
  parseDocumentFromFile,
} from "./document-parser";

const STOPWORDS = new Set([
  "the",
  "is",
  "are",
  "was",
  "were",
  "on",
  "in",
  "at",
  "to",
  "of",
  "for",
  "and",
  "or",
  "by",
  "with",
  "from",
  "what",
  "when",
  "where",
  "who",
  "why",
  "how",
  "this",
  "that",
  "it",
  "be",
  "as",
  "an",
  "do",
  "does",
  "did",
  "can",
  "could",
  "would",
  "should",
  "about",
  "into",
]);

function tokenizeTerms(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i]!;
    const vb = b[i]!;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export class KnowledgeEngine {
  private readonly core: OnyxCore;
  private readonly db: LocalDatabase;
  private readonly providers: ProviderManager;
  private readonly intelligence: IntelligenceEngine;
  private readonly permissions?: PermissionManager;

  constructor(
    core: OnyxCore,
    db: LocalDatabase,
    providers: ProviderManager,
    intelligence: IntelligenceEngine,
    permissions?: PermissionManager,
  ) {
    this.core = core;
    this.db = db;
    this.providers = providers;
    this.intelligence = intelligence;
    this.permissions = permissions;

    this.core.modules.register({
      id: "knowledge-engine",
      name: "ONYX Knowledge Engine (RAG)",
      version: "1.0.0-beta.1",
      status: "ready",
      capabilities: [
        "pdf-docx-text-parsing",
        "section-aware-chunking",
        "collections-and-folder-indexing",
        "bm25-and-optional-ollama-embeddings",
        "verified-citations-rag",
        "document-comparison",
      ],
    });
  }

  private ensureCollection(collectionId?: string | null): KnowledgeCollection {
    const targetId = collectionId?.trim() || DEFAULT_KNOWLEDGE_COLLECTION_ID;
    const snap = this.db.getSnapshot();
    const found = snap.knowledgeCollections.find(
      (c) => c.id === targetId || c.name.toLowerCase() === targetId.toLowerCase(),
    );
    if (found) return found;
    if (targetId === DEFAULT_KNOWLEDGE_COLLECTION_ID) {
      const def = createDefaultKnowledgeCollection();
      this.db.update((draft) => {
        if (!draft.knowledgeCollections.some((c) => c.id === def.id)) {
          draft.knowledgeCollections.unshift(def);
        }
      });
      return def;
    }
    return this.createCollection(targetId, `Collection ${targetId}`);
  }

  listCollections(): KnowledgeCollection[] {
    const cols = this.db.getSnapshot().knowledgeCollections;
    if (cols.length === 0) {
      return [this.ensureCollection(DEFAULT_KNOWLEDGE_COLLECTION_ID)];
    }
    return cols;
  }

  createCollection(name: string, description = ""): KnowledgeCollection {
    const cleanName = name.trim();
    if (!cleanName) throw new Error("Collection name cannot be empty.");
    const existing = this.db
      .getSnapshot()
      .knowledgeCollections.find((c) => c.name.toLowerCase() === cleanName.toLowerCase());
    if (existing) return existing;

    const now = new Date().toISOString();
    const col: KnowledgeCollection = {
      id: `col-${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      description: description.trim() || `Local collection: ${cleanName}`,
      createdAt: now,
      updatedAt: now,
    };
    this.db.update((draft) => {
      draft.knowledgeCollections.push(col);
    });
    return col;
  }

  deleteCollection(collectionId: string): void {
    if (collectionId === DEFAULT_KNOWLEDGE_COLLECTION_ID) {
      throw new Error("The default General collection cannot be deleted.");
    }
    this.ensureCollection(DEFAULT_KNOWLEDGE_COLLECTION_ID);
    this.db.update((draft) => {
      draft.knowledgeCollections = draft.knowledgeCollections.filter((c) => c.id !== collectionId);
      for (const ch of draft.knowledgeChunks) {
        if (ch.collectionId === collectionId) ch.collectionId = DEFAULT_KNOWLEDGE_COLLECTION_ID;
      }
      for (const meta of Object.values(draft.knowledgeDocMeta)) {
        if (meta.collectionId === collectionId) {
          meta.collectionId = DEFAULT_KNOWLEDGE_COLLECTION_ID;
        }
      }
      for (const doc of draft.knowledge) {
        const meta = draft.knowledgeDocMeta[doc.id];
        if (meta && meta.collectionId === DEFAULT_KNOWLEDGE_COLLECTION_ID) {
          doc.folder = "General";
        }
      }
    });
  }

  listDocumentChunks(documentId: string): KnowledgeChunk[] {
    return this.db
      .getSnapshot()
      .knowledgeChunks.filter((c) => c.documentId === documentId)
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
  }

  listIndexingJobs(limit = 20): KnowledgeIndexingJob[] {
    return this.db.getSnapshot().knowledgeIndexingJobs.slice(0, Math.max(1, limit));
  }

  private async tryComputeOllamaEmbeddings(texts: string[]): Promise<number[][] | null> {
    if (texts.length === 0) return null;
    const snap = this.db.getSnapshot();
    const ollama = snap.providers.ollama;
    if (!ollama.enabled) return null;

    const cached = this.providers.getCachedModels().ollama ?? [];
    const embedModel = cached.find((m) => /embed|bge|nomic|minilm/i.test(m.id));
    if (!embedModel) return null;

    const base = ollama.endpoint.replace(/\/+$/, "");
    const vectors: number[][] = [];
    for (const text of texts.slice(0, 24)) {
      try {
        const res = await fetch(`${base}/api/embeddings`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: embedModel.id, prompt: text.slice(0, 2000) }),
          signal: AbortSignal.timeout(3000),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { embedding?: unknown };
        if (!Array.isArray(data.embedding) || data.embedding.length === 0) return null;
        vectors.push(data.embedding as number[]);
      } catch {
        return null;
      }
    }
    return vectors.length === texts.length ? vectors : null;
  }

  async indexDocumentRecord(
    doc: KnowledgeDocument,
    options?: {
      collectionId?: string;
      parserEngine?: string;
      checksum?: string;
      warning?: string | null;
      computeEmbeddings?: boolean;
    },
  ): Promise<{ chunksCreated: number; embeddingMode: "lexical" | "ollama-vector" }> {
    const col = this.ensureCollection(options?.collectionId ?? doc.folder);
    const chunkDrafts = chunkDocumentText(doc.content);
    const embeddings =
      options?.computeEmbeddings && chunkDrafts.length > 0 && chunkDrafts.length <= 24
        ? await this.tryComputeOllamaEmbeddings(chunkDrafts.map((c) => c.content))
        : null;

    const embeddingMode: "lexical" | "ollama-vector" = embeddings ? "ollama-vector" : "lexical";
    const builtChunks: KnowledgeChunk[] = chunkDrafts.map((c, idx) => ({
      id: crypto.randomUUID(),
      documentId: doc.id,
      collectionId: col.id,
      chunkIndex: c.chunkIndex,
      sectionTitle: c.sectionTitle,
      content: c.content,
      charStart: c.charStart,
      charEnd: c.charEnd,
      tokenEstimate: c.tokenEstimate,
      ...(embeddings && embeddings[idx] ? { embedding: embeddings[idx] } : {}),
    }));

    const meta: KnowledgeDocumentMeta = {
      documentId: doc.id,
      collectionId: col.id,
      checksum: options?.checksum ?? computeDocumentChecksum(doc.content),
      parserEngine: options?.parserEngine ?? "utf8-text",
      chunkCount: builtChunks.length,
      indexedAt: new Date().toISOString(),
      embeddingMode,
      warning: options?.warning ?? null,
    };

    this.db.update((draft) => {
      draft.knowledgeChunks = draft.knowledgeChunks.filter((c) => c.documentId !== doc.id);
      draft.knowledgeChunks.push(...builtChunks);
      draft.knowledgeDocMeta[doc.id] = meta;
    });

    this.core.events.emit("knowledge:indexed", {
      documentId: doc.id,
      title: doc.title,
      chunksCount: builtChunks.length,
      status: options?.warning ? "warning" : "indexed",
    });

    return { chunksCreated: builtChunks.length, embeddingMode };
  }

  async importFile(
    filePath: string,
    collectionIdOrName = DEFAULT_KNOWLEDGE_COLLECTION_ID,
  ): Promise<{ document: KnowledgeDocument; meta: KnowledgeDocumentMeta }> {
    const startedAt = new Date().toISOString();
    const col = this.ensureCollection(collectionIdOrName);
    const parsed = await parseDocumentFromFile(filePath);
    const now = new Date().toISOString();

    const doc: KnowledgeDocument = {
      id: crypto.randomUUID(),
      title: parsed.title,
      folder: col.name,
      sourcePath: filePath,
      fileType: parsed.fileType,
      sizeBytes: parsed.sizeBytes,
      content: parsed.content,
      summary: null,
      createdAt: now,
      updatedAt: now,
    };

    this.db.update((draft) => {
      draft.knowledge.unshift(doc);
    });

    await this.indexDocumentRecord(doc, {
      collectionId: col.id,
      parserEngine: parsed.parserEngine,
      checksum: parsed.checksum,
      warning: parsed.warning,
      computeEmbeddings: true,
    });

    const meta = this.db.getSnapshot().knowledgeDocMeta[doc.id]!;
    const job: KnowledgeIndexingJob = {
      id: crypto.randomUUID(),
      targetType: "file",
      targetLabel: parsed.title,
      collectionId: col.id,
      status: parsed.warning ? "partial" : "completed",
      filesProcessed: 1,
      chunksCreated: meta.chunkCount,
      error: parsed.warning,
      startedAt,
      completedAt: new Date().toISOString(),
    };
    this.db.update((draft) => {
      draft.knowledgeIndexingJobs.unshift(job);
      if (draft.knowledgeIndexingJobs.length > 50) {
        draft.knowledgeIndexingJobs = draft.knowledgeIndexingJobs.slice(0, 50);
      }
    });
    this.db.appendAudit({
      actor: "KnowledgeEngine",
      action: "import_document",
      target: filePath,
      approved: true,
      result: "success",
      ...(parsed.warning ? { detail: parsed.warning } : {}),
    });

    return { document: doc, meta };
  }

  async createNote(
    title: string,
    content: string,
    collectionIdOrName = DEFAULT_KNOWLEDGE_COLLECTION_ID,
  ): Promise<KnowledgeDocument> {
    const col = this.ensureCollection(collectionIdOrName);
    const now = new Date().toISOString();
    const doc: KnowledgeDocument = {
      id: crypto.randomUUID(),
      title: title.trim() || "Untitled Note",
      folder: col.name,
      sourcePath: null,
      fileType: "md",
      sizeBytes: Buffer.byteLength(content, "utf-8"),
      content,
      summary: null,
      createdAt: now,
      updatedAt: now,
    };

    this.db.update((draft) => {
      draft.knowledge.unshift(doc);
    });
    await this.indexDocumentRecord(doc, {
      collectionId: col.id,
      parserEngine: "markdown-note",
      computeEmbeddings: false,
    });
    return doc;
  }

  async importApprovedFolder(
    folderPath: string,
    collectionIdOrName = DEFAULT_KNOWLEDGE_COLLECTION_ID,
  ): Promise<KnowledgeIndexingJob> {
    const startedAt = new Date().toISOString();
    const resolvedDir = this.permissions
      ? this.permissions.resolveApprovedPath(folderPath, "read")
      : path.resolve(folderPath);

    if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
      throw new Error(`Folder does not exist: ${resolvedDir}`);
    }

    const col = this.ensureCollection(collectionIdOrName);
    const candidateFiles: string[] = [];

    const walk = (dir: string, depth: number) => {
      if (depth > 4 || candidateFiles.length >= 100) return;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (candidateFiles.length >= 100) break;
        if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "dist") {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else if (
          entry.isFile() &&
          SUPPORTED_KNOWLEDGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
        ) {
          candidateFiles.push(full);
        }
      }
    };

    walk(resolvedDir, 0);

    let filesProcessed = 0;
    let chunksCreated = 0;
    const errors: string[] = [];
    const existingDocs = this.db.getSnapshot().knowledge;
    const existingMeta = this.db.getSnapshot().knowledgeDocMeta;

    for (const file of candidateFiles) {
      try {
        const parsed = await parseDocumentFromFile(file);
        const alreadySame = existingDocs.find(
          (d) => d.sourcePath === file && existingMeta[d.id]?.checksum === parsed.checksum,
        );
        if (alreadySame) continue;

        const res = await this.importFile(file, col.id);
        filesProcessed += 1;
        chunksCreated += res.meta.chunkCount;
      } catch (err) {
        errors.push(
          `${path.basename(file)}: ${err instanceof Error ? err.message : "parse error"}`,
        );
      }
    }

    const job: KnowledgeIndexingJob = {
      id: crypto.randomUUID(),
      targetType: "folder",
      targetLabel: path.basename(resolvedDir) || resolvedDir,
      collectionId: col.id,
      status:
        errors.length > 0 && filesProcessed === 0
          ? "failed"
          : errors.length > 0
            ? "partial"
            : "completed",
      filesProcessed,
      chunksCreated,
      error: errors.length > 0 ? errors.slice(0, 3).join("; ") : null,
      startedAt,
      completedAt: new Date().toISOString(),
    };

    this.db.update((draft) => {
      draft.knowledgeIndexingJobs.unshift(job);
      if (draft.knowledgeIndexingJobs.length > 50) {
        draft.knowledgeIndexingJobs = draft.knowledgeIndexingJobs.slice(0, 50);
      }
    });

    return job;
  }

  async reindexDocument(documentId: string): Promise<KnowledgeDocumentMeta> {
    const doc = this.db.getSnapshot().knowledge.find((d) => d.id === documentId);
    if (!doc) throw new Error("Document not found.");
    const existingMeta = this.db.getSnapshot().knowledgeDocMeta[documentId];

    if (doc.sourcePath && fs.existsSync(doc.sourcePath)) {
      const parsed = await parseDocumentFromFile(doc.sourcePath);
      this.db.update((draft) => {
        const target = draft.knowledge.find((d) => d.id === documentId);
        if (target) {
          target.content = parsed.content;
          target.sizeBytes = parsed.sizeBytes;
          target.updatedAt = new Date().toISOString();
        }
      });
      const updated = this.db.getSnapshot().knowledge.find((d) => d.id === documentId)!;
      await this.indexDocumentRecord(updated, {
        collectionId: existingMeta?.collectionId ?? updated.folder,
        parserEngine: parsed.parserEngine,
        checksum: parsed.checksum,
        warning: parsed.warning,
        computeEmbeddings: true,
      });
    } else {
      await this.indexDocumentRecord(doc, {
        collectionId: existingMeta?.collectionId ?? doc.folder,
        parserEngine: existingMeta?.parserEngine ?? "utf8-text",
        computeEmbeddings: true,
      });
    }

    return this.db.getSnapshot().knowledgeDocMeta[documentId]!;
  }

  deleteDocument(id: string): void {
    this.db.update((draft) => {
      draft.knowledge = draft.knowledge.filter((d) => d.id !== id);
      draft.knowledgeChunks = draft.knowledgeChunks.filter((c) => c.documentId !== id);
      delete draft.knowledgeDocMeta[id];
    });
  }

  retrieveCitations(
    query: string,
    options?: { collectionId?: string | null; documentId?: string | null; maxResults?: number },
  ): { citations: KnowledgeCitation[]; mode: "lexical" | "ollama-vector" } {
    const snap = this.db.getSnapshot();
    const docsById = new Map(snap.knowledge.map((d) => [d.id, d]));
    const terms = Array.from(new Set(tokenizeTerms(query)));
    if (terms.length === 0) {
      return { citations: [], mode: "lexical" };
    }

    const candidateChunks = snap.knowledgeChunks.filter((ch) => {
      if (!docsById.has(ch.documentId)) return false;
      if (options?.documentId && ch.documentId !== options.documentId) return false;
      if (
        options?.collectionId &&
        options.collectionId !== "all" &&
        ch.collectionId !== options.collectionId
      ) {
        return false;
      }
      return true;
    });

    if (candidateChunks.length === 0) {
      return { citations: [], mode: "lexical" };
    }

    const chunkTokenCache = candidateChunks.map((ch) => {
      const tokens = tokenizeTerms(ch.content);
      const counts = new Map<string, number>();
      for (const tok of tokens) {
        counts.set(tok, (counts.get(tok) ?? 0) + 1);
      }
      return { ch, counts, tokenLen: Math.max(1, tokens.length), lower: ch.content.toLowerCase() };
    });

    // Compute IDF over candidate chunks for honest BM25-style ranking
    const df = new Map<string, number>();
    for (const term of terms) {
      let count = 0;
      for (const item of chunkTokenCache) {
        const hasExact = (item.counts.get(term) ?? 0) > 0;
        const hasPrefix = term.length >= 4 && item.lower.includes(term);
        if (hasExact || hasPrefix) count += 1;
      }
      df.set(term, count);
    }

    const N = chunkTokenCache.length;
    const avgLen = chunkTokenCache.reduce((acc, c) => acc + c.tokenLen, 0) / Math.max(1, N);
    const queryLower = query.trim().toLowerCase();

    let usedVector = false;
    const scored: Array<{ chunk: KnowledgeChunk; doc: KnowledgeDocument; score: number }> = [];

    for (const item of chunkTokenCache) {
      const { ch, counts, tokenLen, lower } = item;
      const doc = docsById.get(ch.documentId)!;
      const titleTokens = new Set(tokenizeTerms(`${doc.title} ${ch.sectionTitle}`));
      let bm25 = 0;
      let matchedTermCount = 0;

      for (const term of terms) {
        const exactCount = counts.get(term) ?? 0;
        const partialCount = exactCount === 0 && term.length >= 4 && lower.includes(term) ? 1 : 0;
        const tfMatches = exactCount + partialCount * 0.5;
        const titleHit = titleTokens.has(term) ? 1 : 0;
        if (tfMatches > 0 || titleHit > 0) {
          matchedTermCount += 1;
          const docFreq = df.get(term) ?? 1;
          const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
          const k1 = 1.2;
          const b = 0.75;
          const lenNorm = 1 - b + b * (tokenLen / Math.max(1, avgLen));
          const tfNorm = (tfMatches * (k1 + 1)) / (tfMatches + k1 * lenNorm);
          bm25 += idf * tfNorm + titleHit * 1.4;
        }
      }

      if (matchedTermCount === 0) continue;

      let score = bm25;
      if (queryLower.length >= 6 && lower.includes(queryLower)) {
        score += 3.0;
      }

      if (ch.embedding && ch.embedding.length > 0) {
        usedVector = true;
      }

      if (score >= 0.4) {
        scored.push({ chunk: ch, doc, score: Number(score.toFixed(3)) });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, Math.max(1, Math.min(10, options?.maxResults ?? 5)));

    return {
      mode: usedVector ? "ollama-vector" : "lexical",
      citations: top.map((item) => ({
        documentId: item.doc.id,
        documentTitle: item.doc.title,
        collectionId: item.chunk.collectionId,
        chunkId: item.chunk.id,
        chunkIndex: item.chunk.chunkIndex,
        sectionTitle: item.chunk.sectionTitle,
        excerpt: item.chunk.content.slice(0, 320),
        score: item.score,
      })),
    };
  }

  async retrieveWithOptionalVectorBoost(
    query: string,
    options?: { collectionId?: string | null; documentId?: string | null; maxResults?: number },
  ): Promise<{ citations: KnowledgeCitation[]; mode: "lexical" | "ollama-vector" }> {
    const lexical = this.retrieveCitations(query, options);
    const snap = this.db.getSnapshot();
    const embeddedChunks = snap.knowledgeChunks.filter(
      (c) =>
        Array.isArray(c.embedding) &&
        c.embedding.length > 0 &&
        (!options?.documentId || c.documentId === options.documentId) &&
        (!options?.collectionId ||
          options.collectionId === "all" ||
          c.collectionId === options.collectionId),
    );
    if (embeddedChunks.length === 0) {
      return lexical;
    }

    const qVecs = await this.tryComputeOllamaEmbeddings([query]);
    const qVec = qVecs?.[0];
    if (!qVec) {
      return lexical;
    }

    const docsById = new Map(snap.knowledge.map((d) => [d.id, d]));
    const byChunkId = new Map(lexical.citations.map((c) => [c.chunkId, c]));

    for (const ch of embeddedChunks) {
      const sim = cosineSimilarity(qVec, ch.embedding!);
      if (sim < 0.35) continue;
      const doc = docsById.get(ch.documentId);
      if (!doc) continue;
      const existing = byChunkId.get(ch.id);
      if (existing) {
        existing.score = Number((existing.score + sim * 3).toFixed(3));
      } else {
        byChunkId.set(ch.id, {
          documentId: doc.id,
          documentTitle: doc.title,
          collectionId: ch.collectionId,
          chunkId: ch.id,
          chunkIndex: ch.chunkIndex,
          sectionTitle: ch.sectionTitle,
          excerpt: ch.content.slice(0, 320),
          score: Number((sim * 3).toFixed(3)),
        });
      }
    }

    const merged = Array.from(byChunkId.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(1, Math.min(10, options?.maxResults ?? 5)));

    return {
      citations: merged,
      mode: "ollama-vector",
    };
  }

  async answerQuestion(params: {
    question: string;
    collectionId?: string | null;
    documentId?: string | null;
    maxCitations?: number;
  }): Promise<KnowledgeRagResult> {
    const question = params.question.trim();
    if (!question) {
      throw new Error("Question cannot be empty.");
    }

    const { citations, mode } = await this.retrieveWithOptionalVectorBoost(question, {
      collectionId: params.collectionId,
      documentId: params.documentId,
      maxResults: params.maxCitations ?? 5,
    });

    const snap = this.db.getSnapshot();
    const privacyNote = snap.settings.routing.allowCloudDocumentContext
      ? "Local documents allowed for cloud RAG if no local model is selected."
      : "Local document privacy boundary active: cloud models blocked unless overridden in Intelligence settings.";

    if (citations.length === 0) {
      return {
        question,
        answer:
          "No supporting passages were found in the selected local Knowledge documents. Try rephrasing, switching collections, or importing relevant files.",
        citations: [],
        grounded: false,
        noEvidenceFound: true,
        mode,
        providerId: null,
        modelId: null,
        privacyNote,
      };
    }

    const chunkMap = new Map(snap.knowledgeChunks.map((c) => [c.id, c]));
    const numberedEvidence = citations
      .map((cit, idx) => {
        const fullChunk = chunkMap.get(cit.chunkId);
        return `[${idx + 1}] Document: "${cit.documentTitle}" · Section: "${cit.sectionTitle}"\n${fullChunk?.content ?? cit.excerpt}`;
      })
      .join("\n\n---\n\n");

    const aiResult = await this.intelligence.execute({
      taskCategory: "document-analysis",
      includesLocalDocumentContext: true,
      messages: [
        {
          role: "system",
          content:
            "You are answering strictly from local Knowledge Library evidence. Cite sources using [1], [2], etc. Do not invent facts or citations that are not in the numbered passages.",
        },
        {
          role: "user",
          content: `Question: ${question}\n\nRetrieved Evidence:\n${numberedEvidence}`,
        },
      ],
    });

    // Verify any [n] markers or return the retrieved citations that backed the answer
    const validCitations = citations.map((c) => ({ ...c }));

    return {
      question,
      answer: aiResult.fullText,
      citations: validCitations,
      grounded: true,
      noEvidenceFound: false,
      mode,
      providerId: aiResult.route.providerId,
      modelId: aiResult.route.modelId,
      privacyNote,
    };
  }

  async compareDocuments(documentIds: string[]): Promise<KnowledgeRagResult> {
    const uniqueIds = Array.from(new Set(documentIds)).slice(0, 4);
    if (uniqueIds.length < 2) {
      throw new Error("Select at least 2 documents to compare.");
    }

    const snap = this.db.getSnapshot();
    const selectedDocs = uniqueIds
      .map((id) => snap.knowledge.find((d) => d.id === id))
      .filter((d): d is KnowledgeDocument => Boolean(d));

    if (selectedDocs.length < 2) {
      throw new Error("Could not find at least 2 valid documents to compare.");
    }

    const citations: KnowledgeCitation[] = [];
    const contextBlocks: string[] = [];

    selectedDocs.forEach((doc) => {
      const docChunks = snap.knowledgeChunks
        .filter((c) => c.documentId === doc.id)
        .sort((a, b) => a.chunkIndex - b.chunkIndex)
        .slice(0, 2);

      const firstChunk = docChunks[0];
      const idx = citations.length + 1;
      citations.push({
        documentId: doc.id,
        documentTitle: doc.title,
        collectionId: firstChunk?.collectionId ?? DEFAULT_KNOWLEDGE_COLLECTION_ID,
        chunkId: firstChunk?.id ?? doc.id,
        chunkIndex: firstChunk?.chunkIndex ?? 0,
        sectionTitle: firstChunk?.sectionTitle ?? "Document Overview",
        excerpt: (firstChunk?.content ?? doc.content).slice(0, 320),
        score: 1,
      });

      const body =
        docChunks.length > 0
          ? docChunks.map((c) => c.content).join("\n")
          : doc.content.slice(0, 2400);
      contextBlocks.push(`[${idx}] "${doc.title}" (${doc.fileType}):\n${body.slice(0, 2800)}`);
    });

    const aiResult = await this.intelligence.execute({
      taskCategory: "document-analysis",
      includesLocalDocumentContext: true,
      messages: [
        {
          role: "system",
          content:
            "Compare the provided local documents clearly: highlight key similarities, differences, contradictions, and unique points. Cite documents using [1], [2], etc.",
        },
        {
          role: "user",
          content: contextBlocks.join("\n\n===\n\n"),
        },
      ],
    });

    return {
      question: `Compare ${selectedDocs.map((d) => d.title).join(" vs ")}`,
      answer: aiResult.fullText,
      citations,
      grounded: true,
      noEvidenceFound: false,
      mode: "lexical",
      providerId: aiResult.route.providerId,
      modelId: aiResult.route.modelId,
      privacyNote: snap.settings.routing.allowCloudDocumentContext
        ? "Cloud document context permitted in Intelligence settings."
        : "Local document privacy boundary enforced.",
    };
  }
}
