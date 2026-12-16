# ONYX Alpha 7 Implementation Report

**Scope:** Part 1 of 2 — Persistent Memory Engine, Knowledge Intelligence (Local RAG), Schema v4, and End-to-End Chat/Agent Grounding  
**Package Version:** `1.0.0-alpha.4` (preserved)  
**Primary Directories:** `desktop/src/services/memory/`, `desktop/src/services/knowledge/`, `desktop/src/renderer/views/{MemoryView,KnowledgeLibraryView,AssistantView}.tsx`

---

## 1. Objective & Scope
Alpha 7 upgrades ONYX with persistent, user-controlled cross-conversation **Memory Intelligence** and a local-first **Knowledge RAG Engine** capable of parsing TXT, Markdown, CSV, JSON, source code, DOCX archives, and PDF documents into section-aware chunks with verified source citations.

---

## 2. Persistence & Database Layer (`desktop/src/database/`)
> **Storage Implementation Note:** ONYX's desktop backend persists state via `LocalDatabase` (`desktop/src/database/store.ts`) using atomic temporary-file-and-rename JSON persistence (`onyx-db.json`, `.tmp` + `.bak` recovery) rather than a native compiled SQLite binary addon, avoiding native ABI breakage across Windows/macOS Electron builds while preserving structured schema versioning and migrations.

- **Schema v4 (`desktop/src/database/migrations.ts`):** `LATEST_DB_VERSION = 4`.
- `migrateV3ToV4`:
  - Converts legacy `memories[]` items into `MemoryRecord[]` (`memoryRecords`), preserving approval flags, timestamps, and mapping legacy categories (`preference` -> `user-preference`, `project` -> `project-memory`, `workflow` -> `workflow-preference`, `fact` -> `explicit-fact`).
  - Provisions the default `"General"` (`default`) `KnowledgeCollection` plus named collections for existing non-General folders.
  - Automatically chunks and indexes pre-existing `knowledge[]` documents into `knowledgeChunks[]` and `knowledgeDocMeta` (`parserEngine: "migrated-v3"`, `embeddingMode: "lexical"`).

---

## 3. Core Subsystems Delivered
1. **Persistent Memory Engine (`desktop/src/services/memory/memory-engine.ts`):**
   - 6 memory categories, pinning, 1–5 importance rating, project scoping (`projectId`), source tracking (`manual` | `extracted` | `migrated` | `imported`), tags, and up to 20 revision snapshots (`MemoryRevision[]`) on edits.
   - `containsSensitiveSecret(text)` guard blocking API keys, tokens, JWTs, PEM private keys, and credential assignments on creation, editing, auto-extraction, and JSON import.
   - Guarded `extractCandidatesFromExchange` adding **unapproved** (`approved: false`) candidate suggestions only when `settings.memoryEnabled && !settings.privateMode`.
   - Scoped `retrieveRelevant` used automatically inside `OnyxBackend.sendChatMessage` (storing `usedMemoryIds` on assistant messages).
2. **Document Parsers & Knowledge Engine (`desktop/src/services/knowledge/`):**
   - `document-parser.ts`: `jszip` DOCX parser (`word/document.xml`), pure-Node PDF parser handling uncompressed text operators and `zlib.inflateSync`/`inflateRawSync` `FlateDecode` streams, encrypted PDF rejection, scanned/image-only OCR warning detection, SHA-256 checksums, and section-aware overlapping chunker.
   - `knowledge-engine.ts`: Collection CRUD, approved-folder recursive indexing (`importApprovedFolder` confined via `PermissionManager.resolveApprovedPath`), stopword-filtered BM25 lexical retrieval + optional Ollama `/api/embeddings` cosine similarity boost, non-fabricated `KnowledgeCitation[]` RAG (`answerQuestion` with `noEvidenceFound: true` guard), multi-doc `compareDocuments`, and `KnowledgeSearchHook` integration for `knowledge-search` and `document-analysis` agent tools.

---

## 4. IPC, Preload & UI Integration
- **IPC (`desktop/src/main/ipc.ts`) & Preload (`desktop/src/preload/index.ts`):** Exposed Zod-validated channels `onyx:memoryCreateRecord`, `onyx:memoryUpdateRecord`, `onyx:memoryDeleteRecord`, `onyx:memoryExportJson`, `onyx:memoryImportJson`, `onyx:knowledgeImportFolderDialog`, `onyx:knowledgeCreateCollection`, `onyx:knowledgeDeleteCollection`, `onyx:knowledgeReindexDoc`, `onyx:knowledgeAnswerQuestion`, `onyx:knowledgeCompareDocs`, and `useKnowledge` on `onyx:sendChat`.
- **Renderer Views:**
  - `MemoryView.tsx`: 6-category filter, search bar, pending approval review queue, pin/importance/edit/delete controls (`ConfirmDialog`), revision history inspector, JSON export/import, and active Private Mode warning.
  - `KnowledgeLibraryView.tsx`: Collections sidebar, file & approved-folder indexing, indexing jobs status, Document Reader + Chunks Inspector, and Ask & Compare RAG workspace displaying clickable verified source citations and active local-privacy badge.
  - `AssistantView.tsx`: Knowledge Grounding composer toggle (also triggered via `@knowledge`), inline routed telemetry (`taskCategory · latencyMs · mem count`), and expandable clickable `Verified Local Sources` cards.
