# ONYX Coding Studio (Alpha 9)

## Overview

`CodingStudioService` (`desktop/src/services/coding/coding-studio.ts`) delivers a security-confined developer environment inside ONYX for browsing repositories, searching symbols, explaining code, proposing reviewable AI file patches, and running allowlisted test suites.

## Architecture & Security Boundaries

- **Canonical Workspace Containment**:
  - Every file read, search, or write resolves paths through `safeResolveInsideRoot`, using `fs.realpathSync` on both the configured workspace root and target paths to prevent `..` traversal or symlink escapes.
- **Read-Only Analysis (`explainFile`)**:
  - Streams context to `IntelligenceEngine` with `taskCategory: "coding"` and `includesLocalDocumentContext: true` without touching disk files.
- **Human-Approved Patch Workflow (`proposePatch` -> `approvePatch` / `rejectPatch` / `revertPatch`)**:
  - `proposePatch` parses structured JSON containing `title`, `description`, and `proposedContent`, computing a line-by-line `diffPreview` while keeping the workspace file untouched (`status: "pending"`).
  - `approvePatch` writes the proposed content inside the confined root and marks the patch `"approved"`.
  - `revertPatch` restores exact `originalContent` bytes on disk.
- **Allowlisted Test Execution (`detectTestCommands` / `runApprovedTestCommand`)**:
  - Inspects `package.json`, `pyproject.toml`, etc. to populate known runner IDs (`npm-test`, `npm-lint`, `pytest`, etc.).
  - Rejects any runner outside the internal allowlist (`arbitrary-rm-rf` fails immediately) and requires `explicitApproval: true` before invoking `spawn` with `shell: false`.

## UI & Verification

- UI implemented in `desktop/src/renderer/views/CodingStudioView.tsx`.
- Traversal resistance, symlink escape rejection, patch lifecycle, and allowlisted runner checks are verified in `desktop/tests/alpha9-studio-projects.test.ts`.
