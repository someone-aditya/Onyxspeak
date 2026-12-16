# ONYX Tool Ecosystem

**Core Module ID:** `tool-registry` (`1.0.0-alpha.6`)  
**Source Files:** `desktop/src/services/tools/{tool-registry,builtin-tools,index}.ts`

---

## 1. Registry Contract (`ToolRegistry`)
Every tool registered with `ToolRegistry` defines:
- `name`: Unique identifier
- `category`: `"utility"` | `"web"` | `"files"` | `"knowledge"` | `"system"` | `"models"` | `"apps"`
- `riskLevel`: `"low"` | `"medium"` | `"high"`
- `timeoutMs`: Strict execution timeout enforced via `AbortController`
- `requiresApprovalByDefault`: Boolean default gate flag
- `parameters` & `schema`: UI metadata + runtime `zod` schema validation
- `resolveTarget`: Target string passed to `PermissionManager` and `auditLog`
- `execute(parsedInput, ctx)`: Async implementation returning `{ summary, data }`

### Execution Pipeline (`executeTool`)
1. Validates input with `tool.schema.parse(...)`.
2. Scrubs input preview with `redactSensitiveText`.
3. Invokes `PermissionManager.authorizeToolCall(...)`. Denied attempts record a `"denied"` `ToolExecutionRecord`; `PendingApprovalError` bubbles up for Agent pause/resume.
4. Wraps execution in a timeout `AbortController` linked to caller `signal`.
5. Records a `ToolExecutionRecord` (`toolExecutions`, max 200) and appends a redacted `AuditLogEntry`, emitting `"tool:executed"` on `OnyxCore.events`.

---

## 2. Built-in Tool Inventory (11 Tools)
| # | Tool Name | Category | Risk | Approval Default | Timeout | Security & Implementation Notes |
|---|---|---|---|---|---|---|
| 1 | `calculator` | `utility` | `low` | `false` | 2,000 ms | Uses custom recursive-descent parser `evaluateSafeMath` (`+ - * / % ^`, `pi`, `e`, `sqrt`, `abs`, `round`, `floor`, `ceil`, `sin`, `cos`, `tan`, `log`, `ln`, `min`, `max`, `pow`). Zero `eval` or `Function`. Rejects JS payloads (`process.exit`, `require`, `globalThis`, `constructor`). |
| 2 | `datetime` | `utility` | `low` | `false` | 2,000 ms | Formats current UTC/local date via `Intl.DateTimeFormat` for any IANA timezone and computes day diffs against an ISO date. |
| 3 | `web-search` | `web` | `low` | `false` | 12,000 ms | Queries `https://api.duckduckgo.com/?...&format=json`. Hard-blocked by `PermissionManager` in `offline` mode, `privateMode`, or when `agentPolicy.allowWebSearch === false`. |
| 4 | `file-read` | `files` | `low` | `false` | 5,000 ms | Strictly confined via `PermissionManager.resolveApprovedPath(..., "read")`. Enforces 2 MB read cap and configurable `maxChars`. |
| 5 | `file-creation` | `files` | `medium` | `true` | 5,000 ms | Strictly confined via `PermissionManager.resolveApprovedPath(..., "write")`. Blocked in `observe` mode, approval-gated in `assist` mode, respects `overwrite` flag. |
| 6 | `document-analysis` | `knowledge` | `low` | `false` | 15,000 ms | Reads Knowledge document via `knowledgeHook` or `KnowledgeLibraryService`, or approved file path; computes word/line counts, Markdown headings, and excerpt. |
| 7 | `app-discovery` | `apps` | `low` | `false` | 8,000 ms | Calls `IntegrationsService.detectAll()` to list detected local editors, browsers, and tools. |
| 8 | `app-launch` | `apps` | `high` | `true` | 6,000 ms | Always requires explicit approval (`riskLevel === "high"`), checks `agentPolicy.allowedAppIds`, and confines optional `targetPath` via `resolveApprovedPath`. |
| 9 | `knowledge-search` | `knowledge` | `low` | `false` | 5,000 ms | Wired through `knowledgeHook` to `KnowledgeEngine.retrieveCitations` for section-aware BM25 chunk hits, falling back to `KnowledgeLibraryService.search`. |
| 10 | `model-info` | `models` | `low` | `false` | 3,000 ms | Reports active provider/model, operating mode, routing preference, and cached hardware RAM estimates without mutating or exposing keys. |
| 11 | `system-info` | `system` | `low` | `false` | 4,000 ms | Samples live CPU cores, RAM usage, OS platform/arch, and disk metrics via `SystemMonitorService`. |
