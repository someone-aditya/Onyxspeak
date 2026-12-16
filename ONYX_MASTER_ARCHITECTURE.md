# ONYX Master Architecture

**Product:** ONYX — Personal AI Operating Environment  
**Creator:** Aditya Singh  
**Tagline:** Beyond Commands. Beyond Ordinary.  
**Current Increment:** `1.0.0-alpha.5` (evolved from `1.0.0-alpha.4`)

---

## 1. Repository Inspection & Architectural Assessment

ONYX is structured into two isolated TypeScript/Vite applications sharing pure browser-safe domain contracts:

1. **Official Website (`src/`, `website/`, root `package.json`)**
   - Informational TanStack Start + Vite site deployed to GitHub Pages (`vite.pages.config.ts`).
   - Fetches real release installers from `someone-aditya/Onyxspeak` via GitHub Releases API (`src/components/site/releases.ts`).
   - Strictly separated from desktop runtime code.

2. **Electron Desktop Application (`desktop/`)**
   - **Main Process (`desktop/src/main/`)**: Window lifecycle, tray, single-instance lock, OS credential vault (`safeStorage`), media permissions (`setPermissionCheckHandler` / `setPermissionRequestHandler`), Zod-validated IPC (`ipc.ts`), and GitHub release checker (`updater.ts`).
   - **Sandboxed Preload (`desktop/src/preload/index.ts`)**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Exposes `window.onyxDesktop` with runtime payload assertions and zero relative imports.
   - **Renderer (`desktop/src/renderer/`)**: React 19 + TypeScript + Tailwind v4 + Three.js (`DesktopFace`) + Lucide icons. Zero Node.js or backend imports (`tests/renderer-bundle.test.ts` + `scripts/verify-installer.mjs`).
   - **Local Backend & Storage (`desktop/src/backend/`, `desktop/src/database/`)**:
     - Currently uses an atomic file store (`onyx-db.json` with `.tmp` + `.bak` recovery in `LocalDatabase`) rather than SQLite, paired with `SecretVault` (`secrets.vault.json` encrypted via OS keychain/DPAPI).
     - Alpha 5 introduces versioned schema migrations (`v1 -> v2`) in `desktop/src/database/migrations.ts` while maintaining atomic recovery and 100% backward compatibility with existing Alpha 1–4 databases.
   - **Services (`desktop/src/services/`)**:
     - `core/` (Alpha 5): Structured secret-redacting logger, typed event bus, and module lifecycle registry.
     - `intelligence/` (Alpha 5): Centralized `IntelligenceEngine`, task classifier, and task-aware router (`Local First`, `Cloud First`, `Balanced`, `Manual Selection`).
     - `providers/`: `OllamaAdapter`, `OpenAiCompatAdapter` (OpenRouter, Custom OpenAI-compatible, LM Studio), `GeminiAdapter`, coordinated by `ProviderManager`.
     - `voice/`: Capture/resampling (`audio-capture.ts`), local `whisper.cpp`, Windows `System.Speech.Recognition`, OpenAI-compatible Whisper, Gemini Audio STT, and OS TTS (`say`, SAPI, `espeak-ng`).
     - `knowledge-library.ts`, `creator-studio.ts`, `mission-control.ts`, `integrations.ts`, `system-monitor.ts`, `backup.ts`.

---

## 2. Target Modular Subsystem Topology

```
+-----------------------------------------------------------------------------+
|                       Renderer (React + TypeScript)                         |
|  Home | Assistant | Intelligence | Model Hub | Agents/Mission | Studio ...  |
+-------------------------------------+---------------------------------------+
                                      | window.onyxDesktop (Sandboxed IPC)
+-------------------------------------v---------------------------------------+
|                     Electron Main & Preload Boundary                        |
|  Zod IPC Validation | Permissions | Window/Tray | SecretVault (safeStorage) |
+-------------------------------------+---------------------------------------+
                                      |
+-------------------------------------v---------------------------------------+
|                         OnyxBackend Orchestrator                            |
|                                                                             |
|  [A] ONYX CORE ------------> Logger | EventBus | ModuleRegistry             |
|  [B] ONYX INTELLIGENCE ----> IntelligenceEngine | TaskClassifier | Router   |
|  [C] ONYX ENGINE ----------> Ollama | OpenRouter | Gemini | OpenAI-Compat   |
|                              | LM Studio | Future Adapters                  |
|  [D] ONYX MODEL HUB -------> Discovery | Details | Pull/Delete | Task Prefs |
|  [E] ONYX STORAGE ---------> LocalDatabase + Schema Migrations (v1 -> v2)   |
|  [F] DOMAIN SERVICES ------> Voice/STT/TTS | Knowledge | Mission | Creator  |
+-----------------------------------------------------------------------------+
```

---

## 3. Core Data Flows in Alpha 5

1. **Unified AI Execution Flow**
   `AssistantView / KnowledgeLibrary / MissionControl` → `OnyxBackend` → `IntelligenceEngine.executeRequest()` → `TaskClassifier` → `TaskRouter` (inspects `operatingMode`, `routingPreference`, `taskModelPreferences`, cached/probed provider health, model capabilities, `autoAllowLocalFallback`) → `ProviderManager` → Selected Adapter (`Ollama` / `OpenRouter` / `Gemini` / `LM Studio` / `Custom`) → Standardized `AIResponse` + `RoutingDecisionRecord` + `UsageMetrics` persisted in `LocalDatabase`.

2. **Cloud Context Boundary**
   Local Knowledge Library documents are **not** sent to cloud providers unless `settings.allowCloudDocumentContext === true`. When false in Online/Auto cloud routes, ONYX keeps Knowledge context local or routes locally if permitted.

3. **Model Hub Lifecycle**
   - **Discovery**: Live fetch from Ollama `/api/tags`, LM Studio `/v1/models`, OpenRouter `/models`, Gemini `/models`, Custom `/models`, persisted into `cachedModels` and normalized cleanly.
   - **Inspection**: Ollama `/api/show` exposes context window, quantization, parameter size, and family metadata; unknown capabilities are represented explicitly as `"unknown"`.
   - **Install / Remove**: Curated Ollama catalog pull with disk-space precheck, user confirmation, streaming progress, and cancellation; local Ollama deletion (`DELETE /api/delete`) with explicit user confirmation.
