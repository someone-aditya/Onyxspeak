# ONYX Development Roadmap

## Completed Increments

- **`1.0.0-alpha.1` – `1.0.0-alpha.2`**: Initial Electron + React architecture, OS-encrypted `SecretVault`, Online/Offline/Auto policy router, Windows NSIS & macOS unsigned DMG/ZIP CI builds, website/desktop TypeScript isolation.
- **`1.0.0-alpha.3`**: Setup Wizard null/partial state recovery, `state-normalizer.ts` defensive hydration, preload IPC validation, `--smoke-test` startup diagnostics.
- **`1.0.0-alpha.4`**: End-to-end microphone capture & STT pipeline (`16 kHz` PCM16 WAV resampling, silent `GainNode(0)`, `whisper.cpp`, Windows `System.Speech.Recognition`, OpenAI Whisper, Gemini Audio STT, editable composer review, OS TTS preserved).

---

## Current Increment: `1.0.0-alpha.5` — Unified Intelligence Engine & Model Hub

1. **ONYX Core (`desktop/src/core/`)**: Module registry, typed event bus, secret-scrubbing structured logger.
2. **Database Migrations (`desktop/src/database/`)**: Schema versioning (`v1 -> v2`) preserving existing settings, conversations, memories, knowledge, and projects while adding routing preferences, per-task model bindings, usage metrics, routing decision history, and persisted model cache.
3. **Provider Abstraction & Adapters (`desktop/src/services/providers/`)**:
   - Honest capability state modeling (`"supported" | "unsupported" | "unknown"`).
   - Ollama model inspection (`/api/show`), deletion (`DELETE /api/delete`), and real token counts (`prompt_eval_count` / `eval_count`).
   - OpenRouter / OpenAI-compatible usage capture (`stream_options.include_usage`) and rate-limit/auth scrubbing.
   - Gemini SSE `usageMetadata` tracking.
4. **IntelligenceEngine (`desktop/src/services/intelligence/`)**:
   - Unified `executeRequest()` across Assistant, Knowledge summarization, and Mission Control.
   - Task classification across 7 categories (`general`, `reasoning`, `coding`, `summarization`, `document-analysis`, `research`, `creative-writing`).
   - Routing modes (`local-first`, `cloud-first`, `balanced`, `manual`) layered cleanly over security Operating Modes (`online`, `offline`, `auto`).
   - Permitted fallback handling and routing/usage ledger.
5. **UI Upgrades**:
   - New **Intelligence** dashboard (`IntelligenceView.tsx`).
   - Upgraded **Model Hub** (`AiModelsView.tsx`) with Model Discovery, Model Details inspector, task-specific model preferences, confirmed Ollama download & delete, and provider credential management.
   - Updated **Assistant** (`AssistantView.tsx`) showing task category selector, routing mode, real provider/model badge per message, and cloud-document-context protection.

---

## Upcoming Increments toward Beta 1

- **Alpha 6 — Tool Registry, Memory & Knowledge RAG**: Standardized `ToolDefinition` registry with risk tiers, embedding/chunked RAG retrieval over Knowledge Library documents, and explicit memory source provenance.
- **Alpha 7 — Agent Runtime, Research & Computer Operations**: Multi-step planner using registered tools, structured web research reports, and `OBSERVE` / `ASSIST` / `EXECUTE` permission-gated desktop/screen automation.
- **Beta 1 — Hardening & Polish**: End-to-end integration tests across packaged builds, SQLite storage evaluation if dataset scale demands indexed queries, and optional code-signed/notarized installers.
