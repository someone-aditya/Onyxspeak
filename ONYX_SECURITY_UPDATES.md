# ONYX Security Updates (Alpha 8–10)

## Summary of Security Enforcements

1. **Workspace & Directory Containment (`fs.realpathSync`)**
   - `CodingStudioService` and `OutputManager` resolve canonical targets with `fs.realpathSync` inside approved roots, blocking both relative path traversal (`../`) and symlink escape vectors.
   - `ComputerEngine.organizeDirectoryByExtension` and `OnyxVisionService.inspectImage` enforce `PermissionManager` approved folder membership.
2. **SSRF Protection (`validateExternalBrowserUrl`)**
   - `BrowserAutomationAdapter` (`desktop/src/services/computer/adapters.ts`) rejects non-HTTP(S) schemes (`file:`, `javascript:`, etc.), loopback addresses (`127.0.0.1`, `localhost`, `::1`), cloud metadata endpoints (`169.254.169.254`), and private RFC1918 networks.
   - External web content is wrapped in untrusted-content delimiters before model ingestion.
3. **Command & Application Execution Hardening**
   - `CodingStudioService.runApprovedTestCommand` only executes allowlisted project runner IDs and rejects unapproved calls (`explicitApproval: false`).
   - `ApplicationManager.launchApplication` blocks launches in `observe` mode, rejects unapproved or undiscovered executables, and never uses raw shell string interpolation.
4. **Log & Diagnostic Bundle Redaction (`desktop/src/core/logger.ts`)**
   - Fixed a JavaScript `String.prototype.replace` replacer bug in `redactSensitiveText` where non-capturing patterns passed `(match, offset, fullString)` and caused `g1`/`g2` checks to re-emit the unredacted input string.
   - Structured `SECRET_RULES` now enforce exact capture-group counts and redact `AIza...` (16+ suffix chars), `sk-...`, `sk-or-v1-...`, `ghp_...`, `github_pat_...`, Bearer tokens, query secret parameters, and JSON secret fields prior to disk or diagnostic JSON export.
5. **Privacy Overrides**
   - `offline` operating mode, local-only vision settings (`allowCloudVision: false`), and `allowCloudDocumentContext: false` override any learned positive score in `IntelligenceEngine` / `LearningEngine`.
