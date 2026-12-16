# ONYX Testing Strategy

## 1. Automated Test Layers

### A. Desktop Unit & Integration Tests (`desktop/tests/*.test.ts`, Vitest)
- **`intelligence-engine.test.ts` (Alpha 5)**:
  - `OnyxCore` module registry, typed `OnyxEventBus`, and secret-scrubbing `OnyxLogger`.
  - Database schema migration `v1 -> v2` preserving existing conversations, memories, knowledge, projects, and settings; malformed/partial state recovery.
  - `IntelligenceEngine` initialization, task classification, capability-aware routing (`local-first`, `cloud-first`, `balanced`, `manual`), permitted vs blocked fallbacks, and real vs `"unknown"` capability handling.
  - Mocked OpenRouter SSE streaming + usage capture + `401`/`429` error sanitization.
  - Mocked Ollama runtime availability, `/api/show` inspection, `DELETE /api/delete` model removal, unavailable setup guidance, and Offline Mode loopback boundary.
  - Assistant integration (`sendChatMessage` via `IntelligenceEngine` persisting `routingDecision` + `usage` on assistant messages) and Knowledge cloud-context guard.
  - IPC Zod validation schema coverage and end-to-end state normalization.
- **`mode-router.test.ts`**: Loopback validation, Offline Mode cloud rejection, Auto fallback opt-in, paid-model protection.
- **`providers-and-vault.test.ts`**: `SecretVault` encryption enforcement, Gemini SSE header key handling & error scrubbing, Ollama pull catalog/disk/cancel checks, LM Studio probing, emergency stop partial-token preservation.
- **`voice-stt.test.ts`**: Mic device helpers, 48 kHz -> 16 kHz PCM16 resampling, encrypted STT keys, Offline Mode audio guard, `whisper-cli`, Gemini STT -> Assistant workflow, preload sandbox checks.
- **`setup-wizard-recovery.test.ts`**: Empty/corrupt DB recovery, SSR rendering of `SetupWizard`, legacy migration, `cachedModels` & `vaultStatus` presence.
- **`backend-features.test.ts`**: Restart persistence, dictation/commands, Creator Studio path traversal protection & ZIP export, Mission Control approvals, backups, system telemetry.
- **`renderer-bundle.test.ts`**: Static verification that `desktop/src/renderer/` contains zero Node.js runtime imports or cross-project website imports.
- **`packaging-config.test.ts` & `updater.test.ts`**: Version synchronization, unsigned macOS/Windows `electron-builder` plan, SemVer update comparisons.

### B. Website Separation & Release Tests (`src/test/*.test.ts`, Vitest)
- `releases.test.ts`, `website-separation.test.ts`, `app-routing.test.tsx`.

### C. Build & Bundle Safety Verification
- `npm --prefix desktop run version:check`
- `npm --prefix desktop run typecheck` (`tsconfig.json` + `tsconfig.main.json`)
- `npm --prefix desktop run build` (`vite build` + `tsc -p tsconfig.main.json`)
- `npm --prefix desktop run verify:bundle` (scans all built JS bundles in `desktop/dist/assets/` for Node leaks and verifies required resources/binaries)
- `npx tsc --noEmit` & `npm run test` & `lint_applet` & `compile_applet`

## 2. Honesty & Hardware Boundaries
- All provider HTTP calls and CLI integrations in unit tests use mocked `fetch` or controlled temp binaries—no live cloud APIs or paid accounts are hit in CI unit tests.
- Packaged `.exe` (Windows NSIS) and `.dmg` (macOS arm64/x64) builds and `--smoke-test` startup probes execute on native GitHub Actions runners (`windows-latest`, `macos-latest`), never falsely simulated on Linux.
