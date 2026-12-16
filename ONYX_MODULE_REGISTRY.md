# ONYX Module Registry

Registry of implemented subsystems and planned extension points for ONYX Beta 1.

| ID | Module Name | Location | Status | Responsibilities |
|---|---|---|---|---|
| `core` | ONYX Core | `desktop/src/core/` | Implemented (Alpha 5) | Lifecycle tracking (`module-registry.ts`), secret-redacting structured logger (`logger.ts`), internal event bus (`events.ts`). |
| `storage` | ONYX Database & Migrations | `desktop/src/database/` | Implemented (Alpha 5) | Atomic JSON persistence (`store.ts`), `.tmp`/`.bak` corruption recovery, idempotent schema migrations (`migrations.ts` `v1 -> v2`). |
| `security` | ONYX Security & Vault | `desktop/src/main/secrets.ts`, `ipc.ts`, `index.ts` | Implemented | OS-encrypted API key vault (`safeStorage`), sandboxed preload, Zod IPC schemas, offline loopback enforcement, audit log. |
| `intelligence` | ONYX Intelligence Engine | `desktop/src/services/intelligence/` | Implemented (Alpha 5) | Unified `executeRequest()`, task classification, capability-aware routing (`Local First`, `Cloud First`, `Balanced`, `Manual`), fallback policy, usage/decision history. |
| `providers` | ONYX Engine Adapters | `desktop/src/services/providers/` | Implemented (Alpha 5) | `AiProviderAdapter` interface; Ollama (native `/api/chat`, `/api/pull`, `/api/show`, `/api/delete`), OpenRouter, Custom OpenAI-compat, LM Studio, Google Gemini. |
| `model-hub` | ONYX Model Hub | `desktop/src/services/providers/manager.ts`, `AiModelsView.tsx` | Implemented (Alpha 5) | Discovery, capability inspection (known vs unknown), default & per-task model binding, confirmed Ollama pull/cancel/remove. |
| `voice` | ONYX Voice & STT | `desktop/src/services/voice/`, `renderer/utils/audio-capture.ts` | Implemented (Alpha 4) | Audio permission handling, 16 kHz PCM16 capture, `whisper.cpp`, Windows SAPI/Speech, OpenAI Whisper STT, Gemini Audio STT, OS TTS & barge-in. |
| `assistant` | ONYX Assistant | `desktop/src/renderer/views/AssistantView.tsx`, `onyx-backend.ts` | Implemented (Alpha 5) | Multi-thread chat, attachments, voice/dictation/command/creation modes, task-aware routing attribution, stop generation. |
| `knowledge` | ONYX Knowledge Library | `desktop/src/services/knowledge-library.ts`, `KnowledgeLibraryView.tsx` | Implemented | Local text/markdown/uncompressed-PDF import, search, summaries, cloud document context privacy gate. |
| `mission-control` | ONYX Agents & Mission Control | `desktop/src/services/mission-control.ts`, `MissionControlView.tsx` | Foundation (Pre-Alpha 6) | Task queue, agent modes, approval queue, Emergency Stop; to be expanded with modular Tool Registry & multi-step planner. |
| `creator-studio` | ONYX Studio | `desktop/src/services/creator-studio.ts`, `CreatorStudioView.tsx` | Implemented | 10 project categories, safe sandboxed file ops, snapshots, validation checks, ZIP export. |
| `integrations` | ONYX Integrations | `desktop/src/services/integrations.ts`, `IntegrationsView.tsx` | Foundation | Local app detection (`where`/`which`/`.app`), permission-checked launcher, audit log. |
| `system-monitor` | ONYX System Monitor | `desktop/src/services/system-monitor.ts`, `SystemMonitorView.tsx` | Implemented | Real OS CPU/RAM/disk/network metrics and process telemetry. |
| `tools` | ONYX Tool Registry | Planned (Alpha 6) | Planned | Declarative tool contracts, schemas, risk levels, and permission enforcement. |
| `computer-ops` | ONYX Computer Operations | Planned (Alpha 7) | Planned | `OBSERVE` / `ASSIST` / `EXECUTE` gated OS, browser, screenshot, and input automation. |
| `research` | ONYX Research | Planned (Alpha 7) | Planned | Structured multi-source web research, citations, comparisons, and exportable reports. |
