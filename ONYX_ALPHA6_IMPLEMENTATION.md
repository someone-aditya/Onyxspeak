# ONYX Alpha 6 Implementation Report

**Scope:** Part 1 of 2 — Agent Runtime, PermissionManager, Tool Ecosystem, and Database Schema v3  
**Package Version:** `1.0.0-alpha.4` (preserved)  
**Primary Directories:** `desktop/src/services/agents/`, `desktop/src/services/tools/`, `desktop/src/renderer/views/{AgentsView,ToolsView}.tsx`

---

## 1. Objective & Scope
Alpha 6 introduces an audited, permission-gated **Agent Runtime** and **Tool Ecosystem** that enables ONYX to plan and execute multi-step workflows using specialized agent roles and Zod-validated tools—without unsafe shell execution, `eval`, or silent privilege escalation.

---

## 2. Core Components Delivered
1. **Agent Runtime (`desktop/src/services/agents/agent-runtime.ts`):**
   - Exposes 6 specialized agent roles defined in `shared/state-normalizer.ts` (`AGENT_DEFINITIONS`): `general`, `research`, `coding`, `document`, `productivity`, and `computer-operations`.
   - Hybrid planner: uses `IntelligenceEngine` when an eligible model is configured (generating strict JSON tool plans limited to the agent's `allowedTools`), and falls back cleanly to a deterministic goal parser (`buildDeterministicPlan`) so workflows operate deterministically even without an active LLM or during tests.
   - Multi-step execution loop with approval pause/resume (`waiting-approval` -> `approveAndResume` / `rejectApproval`), retry once for transient low-risk tool errors, verified-observation synthesis, emergency stop, and execution cancellation.
2. **Permission Manager (`desktop/src/services/agents/permission-manager.ts`):**
   - Implements 3 execution autonomy modes (`observe`, `assist`, `execute`).
   - Enforces canonicalized (`fs.realpathSync`) folder confinement (`resolveApprovedPath`) against `approvedFolders` + workspace `projectsDir`.
   - Hard-blocks access to credential and database files (`vault.enc`, `onyx-db.json`, `.ssh`, `.gnupg`, `id_rsa`, `id_ed25519`, `.env*`, `credentials.json`).
   - Manages 15-minute expiring `AgentApprovalRequest` gates, `allowedAppIds` allowlists for `app-launch`, offline/private blocks for `web-search`, and global Emergency Stop lock (`triggerEmergencyStop`).
3. **Tool Registry & 11 Built-in Tools (`desktop/src/services/tools/{tool-registry,builtin-tools}.ts`):**
   - Registers 11 Zod-validated tools: `calculator` (recursive-descent math parser, zero `eval`), `datetime`, `web-search`, `file-read`, `file-creation`, `document-analysis`, `app-discovery`, `app-launch`, `knowledge-search`, `model-info`, and `system-info`.
   - Enforces per-tool `timeoutMs`, abort propagation, `redactSensitiveText` on summaries/logs, `ToolExecutionRecord` persistence (capped at 200), and `LocalDatabase.appendAudit` entries.

---

## 3. Schema Migration, IPC & UI
- **Schema v3 (`desktop/src/database/migrations.ts`):** `migrateV2ToV3` adds `agentPolicy`, `agentExecutions`, `agentApprovals`, and `toolExecutions` while preserving existing v1/v2 data.
- **IPC (`desktop/src/main/ipc.ts`) & Preload (`desktop/src/preload/index.ts`):** Exposed Zod-validated channels `onyx:agentListDefinitions`, `onyx:agentStart`, `onyx:agentCancel`, `onyx:agentApprove`, `onyx:agentReject`, `onyx:agentUpdatePolicy`, `onyx:agentAddApprovedFolder`, `onyx:agentRemoveApprovedFolder`, `onyx:toolList`, `onyx:toolExecute`, and push event `onyx:agentEvent`.
- **Renderer Views:**
  - `AgentsView.tsx` ("Agent Center"): Agent selector, goal runner, live step-by-step plan & execution log viewer, pending approval banner with approve/reject buttons, policy mode selector (`observe` | `assist` | `execute`), approved folder picker, app allowlist toggles, and step/duration/delegation guardrails.
  - `ToolsView.tsx` ("Tool Ecosystem"): Searchable tool catalog with risk badges, parameter schemas, interactive manual tool runner (requiring explicit confirmation for medium/high risk actions), and recent tool execution audit history.
