# ONYX Full Ecosystem Integration (Alpha 8–10)

## Overview

Alpha 8 through Alpha 10 connect ONYX's subsystems through unified state persistence, centralized backend wiring (`desktop/src/backend/onyx-backend.ts`), typed IPC/preload bridges (`desktop/src/main/ipc.ts`, `desktop/src/main/preload.ts`), event broadcasting, and unified operational views.

## Subsystem Wiring

- **Database Schema v6** (`desktop/src/database/migrations.ts`, `desktop/src/database/store.ts`):
  - Cleanly upgrades v1–v5 databases to `LATEST_DB_VERSION = 6`, initializing `computerPermission`, `discoveredApps`, `computerWorkflows`, `visionObservations`, `researchProjects`, `codePatches`, `projects`, `workspaces`, `outputs`, `learningSettings`, `learningFeedback`, and `adaptiveRoutingStats` without deleting legacy conversations or memories.
- **Activity Center (`ActivityCenterService`)** (`desktop/src/services/ecosystem/activity-health.ts`):
  - Aggregates active tasks across `AgentRuntime`, `WorkflowEngine`, `ResearchEngine`, and model downloads (`ActivityCenterView.tsx`).
  - Supports cross-subsystem cancellation (`cancelActivity`) and global **`emergencyStop()`**, which stops running AI streams, agent tasks, and all active/paused/awaiting-approval workflows.
- **Health Center (`HealthCenterService`)** (`desktop/src/services/ecosystem/activity-health.ts`):
  - Runs real probes for Database/Migrations, Secret Vault encryption, AI Providers, Local Runtimes (Ollama/LM Studio), Voice STT/TTS, Computer Adapters, and Host Hardware (`HealthCenterView.tsx`).
  - Exports secret-redacted JSON `DiagnosticReport` bundles (`healthExportDiagnosticsDialog`).
- **Renderer Navigation** (`desktop/src/renderer/`):
  - All 22 `NavSectionId` routes organized across 4 collapsible groups in `Sidebar.tsx`, indexed by `TopBar.tsx`, and lazy-loaded in `App.tsx`.
