# ONYX Persistent Memory Engine

**Core Module ID:** `memory-engine` (`1.0.0-alpha.7`)  
**Source File:** `desktop/src/services/memory/memory-engine.ts`  
**Renderer View:** `desktop/src/renderer/views/MemoryView.tsx`

---

## 1. Data Model & Categories (`shared/types.ts`)
Each `MemoryRecord` stores:
- `id`, `content`, `category`, `approved`, `pinned`, `importance` (`1..5`)
- `projectId` (`string | null`), `sourceConversationId` (`string | null`)
- `sourceType`: `"manual"` | `"extracted"` | `"migrated"` | `"imported"`
- `tags`: deduplicated lowercase strings
- `revisions`: bounded array (max 20) of `MemoryRevision` snapshots recorded whenever `content` or `category` changes
- `createdAt`, `updatedAt`, `lastAccessedAt`

### Six Memory Categories (`MEMORY_CATEGORIES`)
1. `user-preference`
2. `project-memory`
3. `important-instruction`
4. `frequent-info`
5. `workflow-preference`
6. `explicit-fact`

Legacy `MemoryItem[]` (`draft.memories`) is synchronized automatically via `syncLegacyMirror` so older consumers stay consistent.

---

## 2. Security & Secret Exclusion (`containsSensitiveSecret`)
Before any memory is stored, updated, auto-extracted, or imported from JSON, `containsSensitiveSecret(text)` rejects:
- Google/Gemini keys (`AIza...`)
- `sk-` / `sk-proj-` / `sk-ant-` / `sk-or-v1-` keys
- GitHub PATs (`ghp_`, `gho_`, `ghu_`, `ghs_`, `github_pat_`)
- AWS Access Key IDs (`AKIA...`)
- Slack tokens (`xox...`)
- `Bearer ...` headers and 3-segment JWTs (`eyJ...`)
- PEM `-----BEGIN ... PRIVATE KEY-----` blocks
- Plain credential assignments (`password=...`, `api_key:...`, `secret:...`, etc.)

Rejected manual writes log a `memory_secret_blocked` denial into `LocalDatabase.auditLog` and throw a descriptive error.

---

## 3. Private Mode, Memory Toggle & Candidate Extraction
- **Zero-Leak Private Mode Guarantee:** When `settings.privateMode === true` or `settings.memoryEnabled === false`:
  - `retrieveRelevant()` immediately returns `[]` (no memories are injected into chat prompts).
  - `extractCandidatesFromExchange()` immediately returns `[]` (no candidate memories are recorded from conversations).
- **Approval Queue Discipline:** `extractCandidatesFromExchange()` extracts at most 2 concise preference/instruction/project/workflow/fact sentences per prompt, deduplicates against existing memory contents, checks `containsSensitiveSecret()`, and writes candidates with `approved: false` and `tags: ["auto-extracted"]` so only user-approved memories enter prompt context.

---

## 4. Scoped Relevance Scoring (`retrieveRelevant`)
Candidate pool includes only `approved === true` records matching:
- Global (`projectId === null`), or matching the active conversation/project `projectId` when supplied.

Score combines:
- `+4.5` if `pinned`
- `+0.5 * importance` (`1..5`)
- `+2.0` if category is `important-instruction`
- `+2.2` for matching `projectId`
- `+2.5` per overlapping tokenized term (`content` + `tags`) and `+3.0` for exact substring match (`>= 4` chars)
- Mild recency decay (`max(0, 1.2 - ageDays * 0.02)`)

---

## 5. Revision History, Export & Import
- **`updateRecord(id, patch, reason)`:** Captures previous `content` and `category` into `revisions` (max 20 entries) before applying edits.
- **`exportJson()`:** Returns `{ exportedAt, count, records }` for portable user backups.
- **`importJson(payload)`:** Validates input shape (`MemoryRecord[]` or `{ records: [...] }`), blocks secrets (`skippedSensitive`), skips exact duplicates (`skippedDuplicates`), and emits `"memory:changed"`.
