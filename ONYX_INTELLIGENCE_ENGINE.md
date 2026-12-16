# ONYX Unified Intelligence Engine Architecture

**Core Module ID:** `intelligence-engine` (`1.0.0-alpha.5`)  
**Source Directory:** `desktop/src/services/intelligence/`  
**Shared Contracts:** `shared/types.ts`, `shared/mode-router.ts`, `shared/state-normalizer.ts`

---

## 1. Design Philosophy
The Intelligence Engine decouples *what* a subsystem needs to accomplish (Chat, Agent Planning/Synthesis, Knowledge RAG, Document Comparison, Creator Studio) from *which* model executes it. Every request is routed through `IntelligenceEngine` so privacy boundaries, offline guarantees, task preferences, retries, fallbacks, and telemetry remain consistent desktop-wide.

---

## 2. Task Classification (`task-classifier.ts`)
`classifyTaskCategory(request)` maps incoming requests to one of 8 canonical `TaskCategory` values:
1. `general`
2. `reasoning`
3. `coding`
4. `research`
5. `summarization`
6. `document-analysis`
7. `creative-writing`
8. `productivity`

**Resolution rules:**
- If `request.taskCategory` is explicitly supplied and not `"auto"`, it is returned immediately.
- If `request.includesLocalDocumentContext` is `true` or messages carry attachments, `summarization` (when summarize intent keywords match) or `document-analysis` is chosen.
- Otherwise, keyword/pattern heuristics inspect up to the 3 latest user messages to distinguish coding, summarization, research, reasoning, productivity, creative writing, or general conversation.

---

## 3. Routing Engine (`task-router.ts`)
`resolveUnifiedRoute(input)` produces a complete `RoutingDecision` containing `allowed`, `providerId`, `modelId`, `dataLeavesDevice`, `usedFallback`, `privacyBlockedCloud`, human-readable `reason`, `hardwareEstimate`, and ranked `alternatives[]`.

### Supported Routing Preferences (`RoutingPreference`)
| Strategy | Scoring Behavior |
|---|---|
| `local-first` | Strongly prioritizes operational loopback providers (`ollama`, `lmstudio`, `+90`), deprioritizing cloud (`-100`). |
| `cloud-first` | Prioritizes configured cloud providers (`+85`), keeping local models available as fallback (`-25`). |
| `balanced` | Routes lightweight tasks (`general`, `summarization`, `productivity`) toward local efficiency (`+55`) and heavy tasks (`coding`, `reasoning`, `research`) toward cloud capability (`+55`). |
| `privacy-first` | Hard-blocks all cloud providers (`privacyBlockedCloud = true`); executes only on local loopback runtimes. |
| `performance-first` | Favors cloud providers (`+55`), large/high-capability model tiers (`+40`), and `>= 64k` context windows (`+15`). |
| `manual` | Restricts eligibility strictly to explicitly selected override, task-assigned, or default active models; disables fallback. |

### Safety & Cost Guards in Candidate Selection
- **Privacy & Offline Hard Blocks:** Any cloud candidate is rejected before scoring when `operatingMode === "offline"`, `routingPreference === "privacy-first"`, `settings.privateMode === true`, or `includesLocalDocumentContext && !allowCloudDocumentContext`.
- **Paid Model Auto-Switch Guard:** Models marked `pricing: "paid"` are never auto-selected unless explicitly chosen as `overrideModelId`, `activeModelId`, or `taskModelAssignments[taskCategory]`.
- **Auto Local Fallback Honor:** Under `operatingMode === "auto"`, unconfigured/non-preferred local fallback obeys `settings.autoAllowLocalFallback`.

---

## 4. Execution Pipeline (`intelligence-engine.ts`)
1. **Runtime Probe Decision:** Probes local Ollama / LM Studio endpoints before routing when offline, `privacy-first`, `privateMode`, local-doc forced-local, local override, or `auto` with `local-first`/`autoAllowLocalFallback`.
2. **Event Emission:** Emits `intelligence:routed` on `OnyxCore.events`.
3. **Defense-in-Depth `assertPrivacyBoundary`:** Re-verifies operating mode, privacy mode, local document rules, and loopback URL constraints (`isLoopbackEndpoint`) right before network dispatch.
4. **Transient Retry & Fallback Loop:**
   - Primary target + eligible non-blocked alternatives (omitted in `manual` mode or if `allowAutoFallback === false`).
   - Retries up to `settings.routing.maxRetries` (exponential delay `180 * 2^retry` ms) *only* if zero tokens have streamed and the error matches transient patterns (`429`, `500`, `502`, `503`, `504`, `timeout`, `ECONNRESET`, `ETIMEDOUT`, `EAI_AGAIN`, `fetch failed`).
   - User aborts (`AbortError`) bypass retries and propagate cleanly.
5. **Metrics & History Persistence:** Updates `intelligenceMetrics` (total requests, successes, failures, fallbacks, running average latency, prompt/completion tokens, per-provider & per-category counters) and prepends a redacted `RoutingDecisionRecord` (capped at 150 records) in `LocalDatabase`.
