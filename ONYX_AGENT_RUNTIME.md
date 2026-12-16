# ONYX Agent Runtime Architecture

**Core Module IDs:** `agent-runtime` (`1.0.0-alpha.6`), `permission-manager` (`1.0.0-alpha.6`)  
**Source Files:** `desktop/src/services/agents/{agent-runtime,permission-manager,index}.ts`

---

## 1. Specialized Agent Roles (`AGENT_DEFINITIONS`)
| Agent ID | Name | Default Task Category | Allowed Tools | Can Delegate To |
|---|---|---|---|---|
| `general` | General Assistant Agent | `general` | `calculator`, `datetime`, `web-search`, `knowledge-search`, `model-info`, `system-info` | `research`, `document`, `productivity` |
| `research` | Research Agent | `research` | `web-search`, `knowledge-search`, `document-analysis`, `file-read`, `datetime`, `model-info` | `document` |
| `coding` | Coding Agent | `coding` | `file-read`, `file-creation`, `knowledge-search`, `document-analysis`, `calculator`, `model-info`, `system-info` | `document` |
| `document` | Document Agent | `document-analysis` | `knowledge-search`, `document-analysis`, `file-read`, `file-creation`, `calculator` | *(none)* |
| `productivity` | Productivity Agent | `productivity` | `datetime`, `calculator`, `knowledge-search`, `file-creation`, `app-discovery` | `document` |
| `computer-operations` | Computer Operations Agent | `productivity` | `system-info`, `app-discovery`, `app-launch`, `file-read`, `file-creation`, `datetime` | *(none)* |

> **Alpha 8 Extension Boundary:** `computer-operations` establishes the audited permission and allowlist boundary for future desktop UI/automation adapters in Part 2.

---

## 2. Execution Lifecycle & Guardrails
1. **Validation & Guardrails at Start (`startExecution`):**
   - Rejects empty goals.
   - Clears stale emergency-stop lock when a new user-initiated execution starts.
   - Verifies `delegationDepth <= policy.maxDelegationDepth` (default `2`, max `4`).
   - Checks `visitedAgents` to reject recursive delegation cycles (`Delegation cycle detected`).
   - Stores an initial `AgentExecution` record (`status: "planning"`) in `LocalDatabase` (history capped at 80).
2. **Plan Generation (`tryLlmPlan` / `buildDeterministicPlan`):**
   - Attempts structured JSON planning via `IntelligenceEngine` constrained strictly to `agent.allowedTools` (up to 6 steps, 12s planning timeout).
   - If no AI provider is ready or JSON parsing fails, constructs a deterministic tool plan from goal intent.
3. **Bounded Step Loop (`runLoop`):**
   - Aborts immediately if `execution.status === "cancelled"` or `AbortController.signal.aborted`.
   - Enforces `stepCount < policy.maxSteps` (default `8`, range `1–20`).
   - Enforces `Date.now() - startedAtMs <= policy.maxDurationMs` (default `120000` ms, range `5000–600000` ms).
   - Enforces role-level tool whitelist (`agent.allowedTools.includes(step.toolName)`).
   - Retries transient failures once *only* for `riskLevel === "low"` tools.
4. **Pause & Resume Approval Flow:**
   - When `PermissionManager.authorizeToolCall` throws `PendingApprovalError`, the execution transitions cleanly to `status: "waiting-approval"`, freezes step progress, emits `agent:event` (`approval:requested`), and persists an `AgentApprovalRequest` with a 15-minute expiration.
   - Calling `approveAndResume(approvalId)` records a user audit entry, grants that execution+tool pair (`grantedExecutionTools`), resets waiting steps to `pending`, and resumes `runLoop` from the paused step.
   - Calling `rejectApproval(approvalId)` aborts the `AbortController`, marks the waiting step `failed`, and transitions execution to `cancelled`.
5. **Verified Synthesis (`synthesizeResponse`):**
   - Final non-tool synthesis step feeds only *observed* tool summaries into `IntelligenceEngine` (setting `includesLocalDocumentContext: true` whenever `knowledge-search`, `document-analysis`, or `file-read` ran) and instructs the model never to claim unexecuted actions. Falls back to a structured verified log if AI execution is unavailable.

---

## 3. Delegation & Emergency Stop
- **`delegateToAgent`:** Checks `parentDef.canDelegateTo.includes(targetAgentId)` and passes `visitedAgents` + `delegationDepth + 1` to block cycles and runaway chains.
- **`emergencyStopAll`:** Triggers `PermissionManager.triggerEmergencyStop()`, rejects all pending approval requests, aborts every active `AbortController`, and marks active executions `cancelled`.
