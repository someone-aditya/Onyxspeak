# ONYX Knowledge Engine (Local RAG)

**Core Module ID:** `knowledge-engine` (`1.0.0-alpha.7`)  
**Source Files:** `desktop/src/services/knowledge/{document-parser,knowledge-engine,index}.ts`, `desktop/src/services/knowledge-library.ts`  
**Renderer View:** `desktop/src/renderer/views/KnowledgeLibraryView.tsx`

---

## 1. Document Parsing & Chunking (`document-parser.ts`)
- **Supported Extensions (`SUPPORTED_KNOWLEDGE_EXTENSIONS`):** `.txt`, `.md`, `.markdown`, `.csv`, `.json`, `.pdf`, `.docx`, `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.py`, `.rs`, `.go`, `.html`, `.css`, `.yaml`, `.yml`, `.sql`, `.log` (max 25 MB per file).
- **DOCX (`extractDocxText`):** Loads ZIP archive via `jszip`, parses `word/document.xml`, converts `<w:tab/>`, `<w:br/>`, and `</w:p>` boundaries cleanly, and decodes XML entities.
- **PDF (`extractPdfText`):**
  - Verifies `%PDF` signature and rejects `/Encrypt` password-protected PDFs with an explicit error.
  - Extracts literal `(...) Tj`, array `[...] TJ`, and hex `<...> Tj` (including UTF-16BE BOM) text operators from both uncompressed bodies and `FlateDecode` streams via Node `zlib.inflateSync` / `inflateRawSync`.
  - Measures printable character density; if `< 16` chars or `< 70%` printable ratio, honestly indexes metadata with an OCR-required `warning` rather than indexing binary noise.
- **Section-Aware Chunking (`chunkDocumentText`):** Splits Markdown headings (`#`–`####`) into labeled sections (`sectionTitle`), subdivides oversized sections (default `maxChars = 1100`, `overlapChars = 160`) on paragraph/sentence/newline/space boundaries, and records `charStart`, `charEnd`, and `tokenEstimate`. Every file also gets a SHA-256 `checksum`.

---

## 2. Collections, Approved Folder Indexing & Re-indexing (`knowledge-engine.ts`)
- **Collections:** Users organize files into `KnowledgeCollection[]` (`"General"` / `default` protected from deletion; deleting custom collections reassigns documents safely back to `"General"`).
- **Approved Folder Indexing (`importApprovedFolder`):** Uses `PermissionManager.resolveApprovedPath(folderPath, "read")`, recursively walks up to depth 4 (max 100 files, skipping `.git`/dotfiles, `node_modules`, `dist`), deduplicates via `(sourcePath, checksum)`, and logs `KnowledgeIndexingJob` records.
- **Re-indexing (`reindexDocument`):** Re-reads disk source file if `sourcePath` exists and updates chunks, checksum, and metadata.

---

## 3. Retrieval Scoring & Optional Vector Boost
1. **Lexical BM25 (`retrieveCitations`):**
   - Tokenizes query and chunks while filtering common English `STOPWORDS` (`the`, `is`, `on`, `to`, `what`, etc.) so function words cannot cause false positives.
   - Uses BM25 (`k1 = 1.2`, `b = 0.75`) over exact tokens (allowing substring fallback only for terms `>= 4` chars), boosts title/section matches (`+1.4`) and exact phrase matches (`+3.0`), and requires `score >= 0.4`.
2. **Optional Ollama Embeddings (`tryComputeOllamaEmbeddings` & `retrieveWithOptionalVectorBoost`):**
   - If local Ollama is enabled and an embedding model (`embed|bge|nomic|minilm`) is cached, computes local `/api/embeddings` vectors (max 24 chunks per document) and merges cosine similarity (`sim >= 0.35`, weighted `* 3`) alongside BM25.
   - Reports accurate mode (`"lexical"` vs `"ollama-vector"`).

---

## 4. Grounded RAG, No-Evidence Guard, Comparison & Privacy Boundary
- **Honest No-Evidence Handling (`answerQuestion`):** If retrieval yields `0` citations, returns immediately with `grounded: false`, `noEvidenceFound: true`, `citations: []`, and no LLM call.
- **Verified Citations & Chat Grounding:** Both `KnowledgeEngine.answerQuestion` and `AssistantView` (`useKnowledge` toggle or `@knowledge` prefix in `onyx:sendChat`) inject numbered `[1]`, `[2]` passages and return structured `KnowledgeCitation[]` referencing real local chunks.
- **Document Comparison (`compareDocuments`):** Accepts 2–4 document IDs and compares top chunks via `IntelligenceEngine` with document citations.
- **Cloud Document Privacy Boundary:** Both `answerQuestion` and `compareDocuments` (and chat requests containing attachments or Knowledge citations) set `includesLocalDocumentContext: true`. Unless `settings.routing.allowCloudDocumentContext` is explicitly enabled, `IntelligenceEngine` blocks cloud egress and requires a local runtime.
