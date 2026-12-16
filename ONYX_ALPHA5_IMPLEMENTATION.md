# ONYX Alpha 5 Implementation Report

**Scope:** Part 1 of 2 — Core Architecture, Unified Intelligence Engine, Provider Adapters, and Model Hub  
**Package Version:** `1.0.0-alpha.4` (intentionally preserved per `desktop/package.json` and `desktop/scripts/sync-version.mjs` checks; releases and tags were not altered)  
**Target Desktop Stack:** Electron 35 + React 19 + TypeScript + Vite 8 + Node.js (`desktop/`)

---

## 1. Objective & Scope
Alpha 5 evolves ONYX's multi-provider chat bridge into a centralized **Unified Intelligence Engine** and hardware-aware **Model Hub** while preserving all existing Alpha 4 capabilities (3D Digital Face, Voice/STT/TTS, Creator Studio, Mission Control, Backup/Restore, and Website separation).

---

## 2. Implemented Core Infrastructure (`desktop/src/core/`)
- `desktop/src/core/events.ts` (`OnyxEventBus`): Strongly typed publish/subscribe event bus supporting `core:module-registered`, `core:module-status`, `intelligence:routed`, `intelligence:completed`, `agent:event`, `tool:executed`, `memory:changed`, and `knowledge:indexed`, retaining a bounded 250-entry event ring buffer (`getRecent`).
- `desktop/src/core/logger.ts` (`OnyxLogger`, `redactSensitiveText`): Structured in-memory ring-buffer logger (`maxEntries = 400`) that scrubs API keys (`AIza...`, `sk-...`, `sk-or-v1-...`, `ghp_...`, `github_pat_...`), `Bearer` tokens, URL query credentials, and JSON secret fields prior to storage or emission.
- `desktop/src/core/module-registry.ts` (`OnyxModuleRegistry`): Tracks registered backend modules (`intelligence-engine`, `agent-runtime`, `permission-manager`, `tool-registry`, `memory-engine`, `knowledge-engine`) with capabilities and live status (`ready` | `degraded` | `error`).
- `desktop/src/core/index.ts` (`OnyxCore`): Unifies `events`, `logger`, and `modules`.

---

## 3. Unified Intelligence Engine & Routing (`desktop/src/services/intelligence/`)
- `desktop/src/services/intelligence/task-classifier.ts` (`classifyTaskCategory`): Heuristic + explicit override classification across 8 task categories (`general`, `reasoning`, `coding`, `research`, `summarization`, `document-analysis`, `creative-writing`, `productivity`), honoring attached files and `includesLocalDocumentContext`.
- `desktop/src/services/intelligence/task-router.ts` (`resolveUnifiedRoute`): Deterministic multi-factor candidate scoring engine supporting 6 routing strategies (`local-first`, `cloud-first`, `balanced`, `privacy-first`, `performance-first`, `manual`), per-task model overrides (`taskModelAssignments`), capability filters (`text`, `vision`, `audio`, `streaming`, `tools`), context window bounds, and a hard guard preventing silent automatic fallback onto paid cloud models not explicitly chosen by the user.
- `desktop/src/services/intelligence/intelligence-engine.ts` (`IntelligenceEngine`): Orchestrates `previewRoute`, `execute`, `stop`, `getMetrics`, and `getRoutingHistory`; performs pre-flight local runtime probing when needed; enforces `assertPrivacyBoundary` before every dispatch attempt; implements bounded exponential-backoff retry on transient `429`/`5xx`/timeout errors (only before streaming tokens begin); falls back sequentially across eligible alternatives; and persists `RoutingDecisionRecord[]` and cumulative `IntelligenceMetrics` (tokens, requests, failures, fallbacks, avg latency).

---

## 4. Model Hub & Provider Management (`desktop/src/services/providers/`)
- `desktop/src/services/providers/model-metadata.ts`: Infers parameter size, quantization (`Q4_*`, `Q8_*`, `FP16`, etc.), and estimated RAM/VRAM requirements (`estimateHardwareFromModelId`) along with recommended tasks (`inferRecommendedTasks`).
- `desktop/src/services/providers/manager.ts` (`ProviderManager`): Coordinates `GeminiAdapter`, `OpenAiCompatAdapter` (OpenRouter, Custom OpenAI-compatible, LM Studio), and `OllamaAdapter`. Handles encrypted credential lookup via `SecretVault`, loopback enforcement for local runtimes, live `/api/tags`/`/api/version`/`/api/show` probing, curated local Ollama model downloads with free disk verification, cancellation, and deletion.

---

## 5. Persistence, IPC & Desktop UI Integration
- **Schema Migration (`desktop/src/database/migrations.ts`):** `migrateV1ToV2` adds `settings.routing`, `settings.taskModelAssignments`, `cachedModels`, `routingHistory`, and `intelligenceMetrics` while preserving all existing user conversations, memories, and settings.
- **IPC (`desktop/src/main/ipc.ts`) & Preload (`desktop/src/preload/index.ts`):** Added Zod-validated channels `onyx:intelligencePreviewRoute`, `onyx:intelligenceMetrics`, `onyx:intelligenceHistory`, `onyx:inspectModel`, `onyx:deleteOllamaModel`, `onyx:refreshAllModels`, and extended `onyx:sendChat` with `taskCategory`, `routingPreference`, `overrideProviderId`, and `overrideModelId`.
- **Renderer Views (`desktop/src/renderer/views/`):**
  - `IntelligenceView.tsx`: Interactive routing simulator (`previewRoute`), 6-strategy selector, per-task model assignment matrix, local document cloud-egress toggle, timeout/retry settings, metrics dashboard, and routing decision log.
  - `AiModelsView.tsx`: Upgraded Model Hub with live provider connection testing, model inspection drawer (parameters, quantization, context window, RAM estimate), curated local Ollama pull workflow with progress/cancellation, and delete actions.
  - `AssistantView.tsx`: Displays per-reply routed `taskCategory`, `latencyMs`, provider/model attribution, and local/cloud status.
