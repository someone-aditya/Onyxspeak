# ONYX Workflow Engine (Alpha 8)

## Overview

`WorkflowEngine` (`desktop/src/services/computer/workflow-engine.ts`) orchestrates multi-step computer and tool automations across ONYX while integrating directly with `ToolRegistry`, `AgentRuntime`, and `PermissionManager`.

## Execution Lifecycle

- **Creation & Persistence**: Workflows (`ComputerWorkflow`) contain ordered `WorkflowStep` definitions specifying `title`, `toolId`, `input`, and `consequential` flags, stored in `draft.computerWorkflows`.
- **Consequential Approval Gate**:
  - Calling `runWorkflow(id, explicitApproval = false)` pauses automatically in status `"awaiting-approval"` whenever any step is flagged `consequential: true` (or requires write/computer mutations), preventing silent execution.
  - Passing `explicitApproval = true` (triggered after explicit user confirmation in `ComputerControlView`) resumes execution across `ToolRegistry.executeTool(...)`.
- **Live Controls & Cancellation**:
  - Supports `pauseWorkflow`, `resumeWorkflow`, `cancelWorkflow`, `duplicateWorkflow`, and `deleteWorkflow`.
  - `emergencyStopAll()` aborts all in-flight `AbortController` handles and marks all workflows currently in `"running"`, `"paused"`, or `"awaiting-approval"` states as `"cancelled"` with timestamps and audit records.
- **Built-in Tool Integration**:
  - Alpha 8 adds `browser-inspect`, `visual-inspect`, and `workspace-organize` tools alongside `research-brief` and `project-summary` in `ToolRegistry` (`16` total built-in tools).

## Verification

- Workflow approval gating, execution, duplication, cancellation, and emergency stop paths are covered by `desktop/tests/alpha8-computer-vision.test.ts` and `desktop/tests/alpha10-ecosystem.test.ts`.
