# ONYX Security Model (Part 1: Alpha 5–7)

**Scope:** Threat boundaries across Core Logging, Credential Vault, IPC/Preload Isolation, Intelligence Routing, Agents, Tools, Memory, and Knowledge  
**Verification Test File:** `desktop/tests/security-part1.test.ts`

---

## 1. Electron & Process Isolation
- **Preload Bridge (`desktop/src/preload/index.ts`):** Uses `contextBridge.exposeInMainWorld("onyxDesktop", ...)` with zero relative imports (`verify:bundle` asserts `0` Node/backend leaks across all built renderer JS chunks).
- **Renderer Boundaries (`desktop/src/renderer/`):** No Node `fs`, `child_process`, database handles, or secret material exist in renderer code. External links validate `https:` protocol in `onyx:openExternalUrl` (`desktop/src/main/ipc.ts`).
- **IPC Input Validation (`desktop/src/main/ipc.ts`):** Handlers validate inputs using Zod schemas (e.g., `ProviderIdSchema`, `AgentRoleSchema`, `MemoryCategorySchema`, `z.record(z.string(), z.unknown())`).

---

## 2. Encrypted Secrets & Redaction
- **OS Credential Vault (`desktop/src/main/secrets.ts`):**
  - Stores provider and STT API keys encrypted at rest via Electron `safeStorage` (Windows DPAPI / macOS Keychain / Linux OS Keyring) in `secrets.vault.json` (`0o600` file permissions, atomic `.tmp` rename).
  - Refuses plaintext storage when `safeStorage.isEncryptionAvailable()` is `false`.
  - Never returns decrypted keys to the renderer (`ProviderConfig.hasApiKey: boolean` only).
- **Log & Error Redaction (`desktop/src/core/logger.ts`):**
  - `redactSensitiveText` strips Gemini (`AIza...`), OpenAI/OpenRouter (`sk-...`), GitHub tokens, `Bearer` tokens, URL query `?key=`/`?token=` params, and JSON secret fields from `OnyxLogger`, `RoutingDecisionRecord.error`, `ToolExecutionRecord`, `AgentLogEntry`, and `AgentApprovalRequest` previews.
- **Persistent Memory Secret Blocker (`desktop/src/services/memory/memory-engine.ts`):**
  - `containsSensitiveSecret()` blocks API keys, JWTs, PEM private key blocks, and credential assignments from entering `memoryRecords` via manual input, chat candidate extraction, or JSON import.

---

## 3. Intelligence Privacy & Offline Egress Controls
`resolveUnifiedRoute` + `IntelligenceEngine.assertPrivacyBoundary` + `ProviderManager` enforce layered cloud-egress checks:
1. **Offline Mode (`operatingMode === "offline"`):** Blocks all cloud providers and rejects non-loopback local endpoints (`isLoopbackEndpoint`).
2. **Privacy-First Strategy (`routingPreference === "privacy-first"`):** Blocks all cloud dispatch.
3. **Private Mode (`settings.privateMode === true`):** Blocks cloud dispatch, pauses memory retrieval (`[]`), and disables automatic memory candidate extraction (`[]`).
4. **Local Document Protection (`includesLocalDocumentContext && !allowCloudDocumentContext`):** Blocks sending Knowledge RAG passages, attachments, or document-analysis observations to cloud providers unless explicitly enabled in Intelligence settings.
5. **Paid Auto-Switch Guard:** Never auto-selects paid cloud models not explicitly chosen by the user.

---

## 4. Agent & Tool Execution Controls
- **Execution Modes (`AgentPermissionPolicy.mode`):**
  - `observe`: Blocks all medium/high-risk or mutating tools.
  - `assist` (default): Requires user approval for medium and high-risk tools, pausing execution into `waiting-approval` with 15-minute expiring requests.
  - `execute`: Allows low/medium tools within approved boundaries; **high-risk tools (`app-launch`) still require explicit approval**.
- **Canonical Folder Confinement (`PermissionManager.resolveApprovedPath`):**
  - Canonicalizes targets using `fs.realpathSync` (preventing symlink escapes) and confines file reads/writes to `db.projectsDir` and user-approved `approvedFolders`.
  - Unconditionally blocks protected files matching `/vault\.enc$/i`, `/onyx-db\.json$/i`, `/\.ssh/`, `/\.gnupg/`, `id_rsa`, `id_ed25519`, `.env*`, and `credentials.json`.
  - `CreatorStudioService.updateFile` independently blocks path traversal (`../`).
- **App Allowlist & Web Policy:** `app-launch` checks `agentPolicy.allowedAppIds`; `web-search` is hard-blocked in `offline`/`privateMode` or when `allowWebSearch === false`.
- **Safe Expression Evaluation:** `calculator` uses a recursive-descent parser (`evaluateSafeMath`) with zero `eval` or dynamic code execution.
- **Loop, Delegation & Emergency Controls:** Bounded `maxSteps` (`1–20`), `maxDurationMs`, `maxDelegationDepth`, `visitedAgents` cycle prevention, and global `emergencyStop` that aborts active provider streams, agents, mission tasks, and pending approvals.
