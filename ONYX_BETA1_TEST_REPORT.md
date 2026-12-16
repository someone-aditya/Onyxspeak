# ONYX Beta 1 Verification & Test Report (`1.0.0-beta.1`)

## 1. Automated Verification Summary

| Check | Command | Result | Coverage / Output |
| :--- | :--- | :--- | :--- |
| Dependency Security Audit | `bun audit` | **PASSED** | `0` vulnerabilities across 547 checked packages |
| Desktop TypeScript Check | `npm --prefix desktop run typecheck` | **PASSED** | Zero errors across `tsconfig.json` & `tsconfig.main.json` |
| Desktop Test Suite | `npm --prefix desktop run test` | **PASSED** | **16 test files, 79/79 tests passed** |
| Desktop Production Build | `npm --prefix desktop run build` | **PASSED** | Vite renderer (33 JS assets + CSS + HTML) & Electron main TypeScript emit succeeded |
| Bundle & Resource Safety | `npm --prefix desktop run verify:bundle` | **PASSED** | `33` renderer JS bundles scanned, `0` Node.js API leaks |
| Version & Tag Check | `npm --prefix desktop run version:check` & `sync-version.mjs --tag v1.0.0-beta.1` | **PASSED** | `desktop/package.json` verified at `1.0.0-beta.1` (`prerelease=true`) |
| Website Separation & Tests | `npm run test` | **PASSED** | **3 test files, 9/9 tests passed** (includes `website-separation.test.ts`, `releases.test.ts`, `app-routing.test.tsx`) |
| Website Production Build | `npm run build` | **PASSED** | Client + SSR + Nitro bundle built cleanly |

---

## 2. Desktop Test Suite Breakdown (16 Files / 79 Tests)

1. `tests/alpha5-intelligence.test.ts` (`5 tests`): Multi-provider routing, retry/fallback, secret redaction, metrics logging.
2. `tests/alpha6-agents-tools.test.ts` (`5 tests`): ToolRegistry Zod validation, PermissionManager modes, AgentRuntime pause/resume, emergency stop.
3. `tests/alpha7-memory-knowledge.test.ts` (`4 tests`): Categorized memory lifecycle, secret exclusion, RAG citation grounding, document comparison, privacy boundaries.
4. `tests/alpha8-computer-vision.test.ts` (`6 tests`): Display/app discovery, browser HTTP redirect blocking, shell-free launch argument validation, Vision privacy gating, workflow orchestration.
5. `tests/alpha9-studio-projects.test.ts` (`3 tests`): ResearchEngine workflow, CodingStudio symlink containment & allowlisted test execution, ProjectEngine allowlisted updates, OutputManager `.pdf`/`.docx` export.
6. `tests/alpha10-ecosystem.test.ts` (`4 tests`): LearningEngine feedback & bounded scoring, HardwareIntelligence probing, ActivityCenter aggregation/cancellation, HealthCenter redacted diagnostics, v1->v6 DB migration.
7. `tests/beta1-stabilization.test.ts` (`5 tests`):
   - Startup recovery across `AgentRuntime`, `WorkflowEngine`, `ResearchEngine`, and `MissionControlService` + clean restart + post-restart `approveAndResume` safety.
   - Corrupt & 0-byte `onyx-db.json` automatic `.bak` recovery and `.corrupt` quarantine without clobbering backups.
   - PDF FlateDecode stream cap, DOCX 15 MB XML limit, and 1.5 MB / 2 MB file size limits.
   - Strict Zod `SettingsPatchSchema` & `AttachmentRefSchema`, `isTrustedNavigationUrl`, HTTP(S) STT endpoint scheme check, and Creator Studio `.zip` validation.
   - `1.0.0-beta.1` module version uniformity, JSX entity cleanup, and Three.js eye disposal check.
8. `tests/backend-features.test.ts` (`5 tests`): Conversation CRUD, Creator Studio, Backup export/restore, Diagnostics.
9. `tests/mode-router.test.ts` (`6 tests`): Offline/Online/Auto mode routing decisions.
10. `tests/packaging-config.test.ts` (`5 tests`): Electron Builder macOS (`arm64`/`x64`, unsigned handling) and Windows NSIS config + `1.0.0-beta.1` verification.
11. `tests/providers-and-vault.test.ts` (`10 tests`): Encrypted vault key isolation and provider normalization.
12. `tests/renderer-bundle.test.ts` (`1 test`): Clean renderer production bundle check.
13. `tests/security-part1.test.ts` (`4 tests`): Vault isolation, path traversal denial, secret exclusion.
14. `tests/setup-wizard-recovery.test.ts` (`7 tests`): Setup wizard offline/online mode transition & state normalization.
15. `tests/updater.test.ts` (`2 tests`): SemVer parsing and pre-release comparison (`alpha` -> `beta` -> stable).
16. `tests/voice-stt.test.ts` (`7 tests`): WAV encoding, endpoint normalization, offline mode STT blocking.

---

## 3. Checks Not Executable in Current Container Environment

The following checks require desktop OS runtimes outside the headless Linux build container and must be executed on Windows/macOS hosts or GitHub Actions release runners:
- **Interactive Electron Launch (`--smoke-test` / GUI):** Container lacks GTK3/X11 system libraries (`libgtk-3.so.0` missing). Covered on Windows and macOS runners by `.github/workflows/release-desktop.yml`.
- **Native Windows NSIS & macOS DMG/ZIP Compilation:** `pack:win` and `pack:mac` require Windows/macOS runners (`makensis` / `hdiutil`).
- **Live Cloud & Local Model Network Inference / Audio Microphone Hardware Capture:** Live provider keys, Ollama/LM Studio daemons, and physical microphone hardware were not invoked in CI tests.
