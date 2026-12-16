# ONYX Project Engine & Output Manager (Alpha 9)

## Overview

`ProjectEngine` (`desktop/src/services/projects/project-engine.ts`) and `OutputManager` (`desktop/src/services/projects/output-manager.ts`) unify ONYX workstreams, cross-module resource links, task tracking, and validated multi-format file exports.

## ProjectEngine (`desktop/src/services/projects/project-engine.ts`)

- **Workspaces & Projects**:
  - Manages `OnyxWorkspace` containers and `OnyxProject` records (`software`, `research`, `writing`, `general`, `automation`) persisted in `LocalDatabase` (`workspaces`, `projects`).
  - Links cross-subsystem IDs: `linkedConversationIds`, `linkedCollectionIds`, `linkedWorkflowIds`, `linkedResearchIds`, `linkedOutputIds`, and optional `workspaceDirectory`.
- **Tasks & Linked Summaries**:
  - Supports `addTask`, `updateTask`, and `deleteTask` per project (`todo` | `in-progress` | `done`).
  - `getProjectLinkedSummary` computes live counts (`tasksTotal`, `tasksDone`, `conversationsCount`, `collectionsCount`, `workflowsCount`, `researchCount`, `outputsCount`).

## OutputManager (`desktop/src/services/projects/output-manager.ts`)

- **Supported Export Formats**: `.txt`, `.md`, `.csv`, `.json`, `.code`, `.pdf` (real PDF-1.4 writer with valid `xref` table and `%%EOF` trailer), and `.docx` (real OpenXML ZIP package generated with `jszip` containing `word/document.xml`, `[Content_Types].xml`, and `_rels/.rels`).
- **Path Containment**: Validates destination directories against `PermissionManager` approved folders before writing any artifact (`OutputRecord`).
- **Views**: `desktop/src/renderer/views/ProjectsView.tsx` and `desktop/src/renderer/views/OutputsView.tsx`.
- **Verification**: Verified in `desktop/tests/alpha9-studio-projects.test.ts` (including PDF signature/xref/trailer inspection and ZIP/XML unpacking of `.docx` exports).
