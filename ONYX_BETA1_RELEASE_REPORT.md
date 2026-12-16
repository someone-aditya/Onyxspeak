# ONYX Desktop Beta 1 Release Report (`1.0.0-beta.1`)

**Product:** ONYX — Your Personal AI Operating Environment  
**Target Version:** `1.0.0-beta.1` (Upgraded from `1.0.0-alpha.4` / Alpha 5–10 Stabilization)  
**Database Schema Version:** `v6` (`LATEST_DB_VERSION = 6`)  
**Release Readiness Verdict:** **Beta 1 Ready with Disclosed Limitations**

---

## 1. Executive Summary

ONYX Beta 1 (`1.0.0-beta.1`) stabilizes, hardens, and unifies the complete Alpha 5–10 desktop feature set into a single cohesive personal AI operating environment without breaking backwards compatibility or rewriting existing subsystems.

All major pillars — Intelligence Engine & Model Hub, Agent Runtime & Tool Registry, Persistent Memory & Knowledge RAG, Computer Operations & Vision, Research/Coding/Creator/Project Studios, Output Manager, Adaptive Learning, Hardware Intelligence, Activity Center, and Health Diagnostics — remain integrated under Electron `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false` architecture and unified `1.0.0-beta.1` module versioning.

---

## 2. Key Stabilization & Integration Changes in Beta 1

### A. Restart Recovery & Data Resilience
- **Database Backup Recovery (`desktop/src/database/store.ts`):**
  - Hardened `LocalDatabase.loadFromDisk()` to automatically restore from `onyx-db.json.bak` on corrupted JSON, invalid object structures, and truncated/0-byte primary files.
  - Quarantines unreadable primary database files to `onyx-db.json.corrupt` and heals the primary database via atomic write (`onyx-db.json.tmp` -> `renameSync`) **without overwriting** the healthy `.bak` file.
  - Guarded `persist()` so empty files (`<= 2` bytes) never replace an intact `.bak`.
- **Interrupted Work Reconciliation (`onyx-backend.ts` + Runtime Engines):**
  - `AgentRuntime.recoverInterruptedExecutions()` transitions stale `"planning"` or `"running"` executions left over from an ungraceful exit into `"failed"` with a clear restart explanation, and marks expired pending approvals `"expired"`.
  - `AgentRuntime.approveAndResume()` safely fails executions whose runtime context predates an app restart instead of leaving them stuck indefinitely in `"running"`.
  - `WorkflowEngine.recoverInterruptedWorkflows()` marks stale `"running"` workflows and active steps as `"failed"`.
  - `ResearchEngine.recoverInterruptedResearch()` marks stale `"planning" | "searching" | "analyzing" | "reviewing"` projects as `"failed"`, and `cancelResearch()` cleanly cancels active DB research records even when no active `AbortController` exists.
  - `MissionControlService.recoverInterruptedTasks()` reconciles stale `"running"` legacy tasks cleanly.

### B. Security & Resource Hardening
- **BrowserWindow Navigation Guards (`desktop/src/main/index.ts`, `navigation-guard.ts`):** Attached `will-navigate` listeners across the main window, floating face window, and startup diagnostic window to block unexpected external navigation outside the bundled renderer origin (`file://`, configured `ONYX_RENDERER_URL` origin, or internal `data:text/html;` recovery HTML).
- **Strict IPC Validation (`desktop/src/main/ipc.ts`, `ipc-schemas.ts`):** Replaced permissive casting on `onyx:updateSettings` and `z.any()` on `onyx:sendChat` attachments with strict Zod schemas (`SettingsPatchSchema` and `AttachmentRefSchema`).
- **Decompression & File Size Caps (`document-parser.ts`, `builtin-tools.ts`, `coding-studio.ts`):**
  - Added `maxOutputLength: 10 MB` per stream and 4 MB cumulative text ceiling to PDF `zlib` FlateDecode parsing.
  - Added 15 MB uncompressed/XML size validation to `extractDocxText`.
  - Enforced 2 MB direct file size check on `document-analysis` fallback reads and 1.5 MB size checks on `CodingStudioService.explainOrDebugFile` and `proposePatch`.
- **Network & Export Validation (`voice-service.ts`, `builtin-tools.ts`, `creator-studio.ts`):**
  - Enforced `http://` / `https://` protocol checks on OpenAI-compatible Whisper STT endpoints.
  - Configured `performRealWebSearch` with `redirect: "error"`, 12-second timeout signals, and HTTP(S) URL sanitization.
  - Validated `CreatorStudioService.exportZip` destination paths to require `.zip` extension and reject existing directory targets.

### C. Performance, Lifecycle & UI Polish
- **Three.js GPU Resource Cleanup (`desktop/src/renderer/components/DesktopFace.tsx`):** Disposed all articulated eye geometries and materials (`scleraGeo`, `scleraMat`, `irisGeo`, `irisMat`, `pupilGeo`, `pupilMat`, `eyelidGeo`, `eyelidMat`) in `useEffect` cleanup.
- **Renderer Event & Polling Optimization (`desktop/src/renderer/App.tsx`):**
  - Coalesced rapid `agentEvent` and `ecosystemEvent` bursts via a 150ms debounced state refresh timer.
  - Made telemetry polling visibility-aware (`document.hidden`) and route-aware (3s metrics cadence on Home / System Monitor vs. 15s off-tab; 3s voice status polling when active vs. 12s idle).
  - Fixed voice barge-in closure staleness and 60fps `requestAnimationFrame` IPC flooding using React refs (`bargeInEnabledRef`, `voiceSpeakingRef`) and a 600ms cooldown.
- **UI Text Fixes (`AgentsView.tsx`, `ToolsView.tsx`):** Fixed literal `&amp;` entity rendering inside `PageHeader` string `title` props.

---

## 3. Release Readiness Assessment

- **Source & Build Integrity:** Verified clean across TypeScript (`tsconfig.json` & `tsconfig.main.json`), Vitest (`79/79` desktop tests + `9/9` website tests), Vite production builds (desktop + website), renderer leak scanner (`verify:bundle`), and SemVer release tag verifier (`v1.0.0-beta.1`).
- **Platform Native Packaging & Live Desktop Execution:** Windows NSIS (`.exe`) and macOS (`.dmg`/`.zip` `arm64`/`x64`) installers are built by `.github/workflows/release-desktop.yml` on native `windows-latest` and `macos-latest` runners. This Linux container environment cannot launch the GTK-linked Electron GUI or build native Windows/macOS installers directly.

**Status:** Ready to tag and cut `v1.0.0-beta.1` via CI once reviewed, with known limitations clearly disclosed in `ONYX_BETA1_KNOWN_LIMITATIONS.md`.
