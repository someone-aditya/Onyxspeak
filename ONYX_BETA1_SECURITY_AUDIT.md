# ONYX Beta 1 Security Audit (`1.0.0-beta.1`)

## 1. Security Architecture Overview

ONYX Desktop enforces local-first, defense-in-depth isolation across its Electron main process, IPC bridge, filesystem helpers, network adapters, secret storage, and React renderer:

1. **Process & Sandbox Isolation (`desktop/src/main/index.ts`, `desktop/src/preload/index.ts`):**
   - `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true` on all `BrowserWindow` instances (main, floating face, and startup diagnostic windows).
   - `setWindowOpenHandler(() => ({ action: "deny" }))` denies popup creation; external URLs open only through explicit OS shell actions validated for safe schemes.
   - `will-navigate` origin guards (`isTrustedNavigationUrl`) block unexpected window navigation away from the local ONYX app bundle or development server origin.
   - Microphone audio permissions (`media` / audio-only) are selectively allowed while camera/geolocation/other hardware prompts are denied by default.

2. **Secret Storage & Redaction (`desktop/src/main/secrets.ts`, `desktop/src/core/logger.ts`):**
   - API keys are encrypted via Electron `safeStorage` (`DPAPI` on Windows, Keychain on macOS) and stored separately in `vault.enc`.
   - `getState()`, diagnostic bundles, core logs, and `MemoryEngine` strip or reject API tokens (`AIza...`, `sk-...`, `Bearer ...`).

3. **IPC Input Validation (`desktop/src/main/ipc.ts`, `desktop/src/main/ipc-schemas.ts`):**
   - All mutating IPC handlers validate inputs with Zod before reaching backend services.
   - In Beta 1, `onyx:updateSettings` (`SettingsPatchSchema` with `.strict()`) and `onyx:sendChat` attachments (`AttachmentRefSchema`) were hardened to eliminate unvalidated object pass-through.

4. **Filesystem & Workspace Containment (`permission-manager.ts`, `coding-studio.ts`, `document-parser.ts`):**
   - Agent file tools (`file-read`, `file-creation`, `document-analysis`) and `OutputManager` resolve paths through `PermissionManager.resolveApprovedPath` and reject reads/writes outside explicitly approved folders as well as vault/credential files (`vault.enc`, `.env`, SSH/cloud keys).
   - `CodingStudioService` verifies every ancestor directory along target paths via `lstatSync` + `realpathSync` to block symlink escape attacks even when creating new nested files.
   - File size & decompression limits guard against oversized reads and malformed compressed inputs: `file-read` & `document-analysis` (2 MB), `CodingStudioService` read/explain/propose-patch (1.5 MB), PDF FlateDecode streams (10 MB per stream / 4 MB total extracted stream text), DOCX `word/document.xml` (15 MB).

5. **Network & Subprocess Controls (`adapters.ts`, `builtin-tools.ts`, `voice-service.ts`, `integrations.ts`, `application-manager.ts`):**
   - `BrowserAutomationAdapter.inspectPage` validates target URLs against localhost/loopback/private IP ranges and inspects redirects manually (`redirect: "manual"`, max 3 hops, re-validating every `Location` header).
   - `performRealWebSearch` enforces 12-second timeouts, `redirect: "error"`, and HTTP(S) URL filtering on results.
   - Whisper STT endpoints validate `http://` or `https://` schemes and block cloud endpoints while Operating Mode is `offline`.
   - Subprocesses (`execFile` / `spawn` with `shell: false`) reject shell metacharacters in launch arguments and restrict Coding Studio tests to an explicit allowlist.

---

## 2. Vulnerabilities & Gaps Resolved Before Beta 1

| Area | Issue Identified | Resolution Implemented |
| :--- | :--- | :--- |
| Main Window Navigation | Missing `will-navigate` enforcement across Electron windows | Added `guardWindowNavigation` (`isTrustedNavigationUrl`) to main, floating, and diagnostic windows |
| IPC Settings & Attachments | Unvalidated `Settings` patch object and `z.array(z.any())` attachments | Enforced strict `SettingsPatchSchema` and `AttachmentRefSchema` Zod validation |
| Compressed Document Parsing | Unbounded `zlib.inflateSync` in PDF parser and unbounded DOCX XML extraction | Enforced 10 MB per-stream / 4 MB cumulative PDF caps and 15 MB DOCX XML limit |
| Workspace Large-File Reads | `document-analysis` fallback & `CodingStudioService` AI review lacked size guards | Enforced 2 MB (`document-analysis`) and 1.5 MB (`CodingStudioService`) stat size checks |
| Audio Endpoint & Export Inputs | Missing scheme check on Whisper STT URL; unchecked `.zip` path in Creator Studio | Enforced `http:`/`https:` scheme check and `.zip` non-directory validation |
| Database Backup Preservation | Empty/corrupt primary DB could skip `.bak` recovery or overwrite healthy `.bak` | Added `.bak` recovery on empty/corrupt primary, `.corrupt` quarantine, and `>2` byte backup guard |

---

## 3. Residual Risk & Recommended Next Steps

- **Unsigned Beta Artifacts:** Beta 1 installers remain unsigned unless signing certificates (`WIN_CSC_LINK` / `MAC_CSC_LINK`) are supplied in CI, requiring SmartScreen / Gatekeeper acknowledgment during installation.
- **Native OS Automation Scope:** Arbitrary third-party desktop GUI clicking remains intentionally unsupported in Beta 1; OS interaction flows through permission-gated tools and explicit user approvals.
