# ONYX Model Hub & Provider Management

**Sources:** `desktop/src/services/providers/{manager,ollama,lmstudio,gemini,openai-compat,model-metadata,types}.ts`  
**Renderer View:** `desktop/src/renderer/views/AiModelsView.tsx`

---

## 1. Supported Providers & Adapters (`ProviderManager`)
All providers implement `AiProviderAdapter` (`testConnection`, `listModels`, `streamChat`):

| Provider ID | Kind | Adapter | Endpoint Defaults / Requirements |
|---|---|---|---|
| `gemini` | Cloud | `GeminiAdapter` | `https://generativelanguage.googleapis.com/v1beta` (`x-goog-api-key` via `SecretVault`) |
| `openrouter` | Cloud | `OpenAiCompatAdapter("openrouter")` | `https://openrouter.ai/api/v1` (Bearer key via `SecretVault`) |
| `custom` | Cloud | `OpenAiCompatAdapter("custom")` | User-configured HTTPS endpoint + encrypted Bearer key |
| `ollama` | Local | `OllamaAdapter` | Loopback only (`http://127.0.0.1:11434`); verified with `isLoopbackEndpoint` |
| `lmstudio` | Local | `OpenAiCompatAdapter("lmstudio")` | Loopback only (`http://127.0.0.1:1234/v1`); verified with `isLoopbackEndpoint` |

---

## 2. Local Runtime Probing & Diagnostics (`ollama.ts`, `lmstudio.ts`)
- **`probeOllamaRuntime(endpoint)`:** Checks host `ollama` binary availability (`which` / `where` + OS standard paths), queries `GET /api/version` (2s timeout) and `GET /api/tags` (2.5s timeout), enriches installed models with size labels, quantization, inferred capabilities (`vision` on `llava`/`vision`/`qwen2.5vl`/`gemma3`), `estimateHardwareFromModelId`, and `inferRecommendedTasks`.
- **`probeLmStudioRuntime(endpoint)`:** Queries local OpenAI-compatible `/models` endpoint over loopback to populate available loaded models.
- **`OllamaAdapter.streamChat`:** Parses NDJSON line-by-line from `POST /api/chat` and flushes any final non-newline-terminated trailing chunk on EOF, recording `prompt_eval_count` and `eval_count` token usage when returned by Ollama.

---

## 3. Model Inspection, Hardware Estimation & Lifecycle Management
- **Hardware Estimator (`model-metadata.ts`):**
  - Calculates estimated RAM/VRAM overhead from byte size (`sizeGb * 1.35 + 1.0 GB` KV/runtime headroom) or parameter count + quantization (`FP16/BF16` ~2.0 B/param, `Q8` ~1.1 B/param, standard 4-bit ~0.65 B/param, times `1.3 + 1.0 GB`).
  - Produces clear machine recommendations (`8 GB+`, `16 GB recommended`, or `24–32 GB+ / dedicated GPU recommended`).
- **Model Inspection (`inspectModel`):**
  - For Ollama: calls `POST /api/show` to read parameter size, quantization level, family, prompt template status, and `*.context_length`.
  - For other providers: summarizes cached metadata, pricing class, context window, and hardware estimates.
- **Curated Official Ollama Pulls & Disk Guards (`pullOllamaModel`, `cancelOllamaPull`, `deleteLocalOllamaModel`):**
  - Restricts one-click catalog pulls to loopback endpoints and curated catalog entries (`llama3.2:1b`, `llama3.2:3b`, `qwen2.5:3b`, `gemma3:4b`, `mistral:7b`, `qwen2.5-coder:7b`).
  - Verifies free disk space (`fs.statfsSync`) exceeds estimated model bytes + 1 GB safety buffer prior to `POST /api/pull`.
  - Streams download progress over `onyx:ollamaPullProgress` and supports live cancellation via `AbortController`.
  - Allows deleting installed Ollama models via `DELETE /api/delete` with audit logging (`delete_local_model`).

---

## 4. Credential Protection & Offline Safety
- Cloud keys are encrypted at rest inside `secrets.vault.json` (mode `0o600`) via Electron `safeStorage` (`SecretVault`) and never leave the main/backend process (`hasApiKey: boolean` only in state snapshots).
- In `offline` mode, `ProviderManager` blocks cloud `testProvider`, `refreshModels`, and `streamWithProvider` calls and rejects any local provider pointing to non-loopback hosts.
