# ONYX Alpha 8–10 Verification & Test Report

## Executed Verification Suite

All checks below were executed cleanly against the final saved repository state on `1.0.0-alpha.4`:

| Check Command | Scope | Result |
| --- | --- | --- |
| `npm --prefix desktop run typecheck` | Renderer (`tsconfig.json`) + Main/Preload (`tsconfig.main.json`) | Passed (exit `0`) |
| `npm --prefix desktop run test` | Desktop Vitest suite (`15` test files) | **15/15 files, 73/73 tests passed** |
| `npm --prefix desktop run build` | Vite renderer build (`2159` modules) + Main TS compile | Passed (exit `0`) |
| `npm --prefix desktop run verify:bundle` | Renderer Node-leak scan (`33` JS bundles, `0` leaks) + resources | Passed (exit `0`) |
| `npm --prefix desktop run version:check` | `desktop/package.json` prerelease version verification | Passed (`1.0.0-alpha.4`, `prerelease=true`) |
| `npm run test` | Root website Vitest suite (`3` test files) | **3/3 files, 9/9 tests passed** |

## New Alpha 8–10 Test Suites Added

- **`desktop/tests/alpha8-computer-vision.test.ts` (5 tests)**:
  - Observe vs. Assist directory permission sync and containment.
  - SSRF URL validation blocking loopback, metadata IP `169.254.169.254`, private CIDRs, and `file:`.
  - Application launch allowlist and capability gating.
  - Explicit `allowScreenCapture` gating, privacy-gated `inspectScreen`, and approved workspace image inspection.
  - Workflow consequential approval gating, tool execution (`calculator`), duplication, and cancellation.
- **`desktop/tests/alpha9-studio-projects.test.ts` (3 tests)**:
  - `CodingStudioService` canonical `realpathSync` confinement (traversal + symlink), `proposePatch` -> `approvePatch` -> `revertPatch` lifecycle, and allowlisted test runner verification.
  - `ResearchEngine` grounded local `KnowledgeEngine` RAG citations (`[1]`), editable reports, and notes against an OpenAI SSE mock endpoint.
  - `ProjectEngine`, honest `CreatorStudioService.getMediaCapabilities`, and `OutputManager` approved-path enforcement with valid PDF (`%PDF-1.4`, `xref`, `%%EOF`) and OpenXML DOCX (`PK` ZIP + `word/document.xml`) generation.
- **`desktop/tests/alpha10-ecosystem.test.ts` (4 tests)**:
  - `LearningEngine` bounded adjustments (`[-25, 25]`), `LEARNING_TRAINING_NOTICE`, offline privacy precedence over positive cloud history, and reset.
  - `HardwareIntelligenceService` host inspection and honest `"Insufficient Information"` handling for unknown model metadata.
  - `ActivityCenterService` unified job visibility, global `emergencyStop()`, `HealthCenterService` checks, and secret-redacted `DiagnosticReport` export (`AIza...` and `sk-proj-...` stripped).
  - End-to-end v1 -> v6 schema migration preserving legacy user data.
