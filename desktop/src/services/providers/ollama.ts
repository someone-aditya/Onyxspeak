import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { isLoopbackEndpoint } from "../../../../shared/mode-router";
import type {
  LocalRuntimeDiagnostic,
  ModelInfo,
  ModelInspectionResult,
  OllamaCatalogEntry,
  OllamaPullProgress,
  ProviderConfig,
  UsageMetrics,
} from "../../../../shared/types";
import { estimateHardwareFromModelId, inferRecommendedTasks } from "./model-metadata";
import type {
  AiProviderAdapter,
  ConnectionTestResult,
  StreamChatOptions,
  StreamChatResult,
} from "./types";

const execFileAsync = promisify(execFile);

function formatSizeGb(bytes: number | undefined): string | undefined {
  if (!bytes || bytes <= 0) return undefined;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

export async function detectOllamaBinary(): Promise<boolean> {
  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    await execFileAsync(cmd, ["ollama"], { timeout: 1500 });
    return true;
  } catch {
    const home = os.homedir();
    const candidates =
      process.platform === "win32"
        ? [path.join(process.env["LOCALAPPDATA"] ?? "", "Programs", "Ollama", "ollama.exe")]
        : process.platform === "darwin"
          ? ["/Applications/Ollama.app", "/usr/local/bin/ollama", "/opt/homebrew/bin/ollama"]
          : ["/usr/local/bin/ollama", "/usr/bin/ollama", path.join(home, ".ollama")];
    return candidates.some((p) => p && fs.existsSync(p));
  }
}

export async function probeOllamaRuntime(endpoint: string): Promise<LocalRuntimeDiagnostic> {
  const base = endpoint.replace(/\/$/, "");
  const installed = await detectOllamaBinary();
  let running = false;
  let version: string | null = null;
  let models: ModelInfo[] = [];
  let error: string | null = null;

  try {
    const vRes = await fetch(`${base}/api/version`, { signal: AbortSignal.timeout(2000) });
    if (vRes.ok) {
      running = true;
      const vData = (await vRes.json()) as { version?: string };
      version = vData.version ?? null;
    }
  } catch (err) {
    error = err instanceof Error ? err.message : "Ollama server unreachable.";
  }

  if (running) {
    try {
      const tagsRes = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(2500) });
      if (tagsRes.ok) {
        const tagsData = (await tagsRes.json()) as {
          models?: Array<{
            name?: string;
            size?: number;
            details?: { parameter_size?: string; quantization_level?: string; family?: string };
          }>;
        };
        models = (tagsData.models ?? [])
          .filter((m) => typeof m.name === "string" && m.name.length > 0)
          .map((m) => {
            const name = m.name!;
            const sizeLabel = formatSizeGb(m.size);
            const quant = m.details?.quantization_level ?? null;
            const paramHint = m.details?.parameter_size
              ? `${name}:${m.details.parameter_size}`
              : name;
            const hardwareEstimate = estimateHardwareFromModelId(paramHint, m.size, quant);
            const baseModel: ModelInfo = {
              id: name,
              name,
              providerId: "ollama" as const,
              pricing: "local" as const,
              capabilities: {
                text: true,
                vision:
                  name.includes("llava") ||
                  name.includes("vision") ||
                  name.includes("qwen2.5vl") ||
                  name.includes("gemma3"),
                audio: false,
                streaming: true,
                tools: !name.includes("gemma3"),
              },
              capabilityConfidence: "inferred",
              hardwareEstimate,
              ...(sizeLabel ? { sizeLabel } : {}),
            };
            return {
              ...baseModel,
              recommendedTasks: inferRecommendedTasks(baseModel),
            };
          });
      }
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to list Ollama models.";
    }
  }

  return {
    providerId: "ollama",
    installed: installed || running,
    running,
    connected: running,
    modelReady: models.length > 0,
    endpoint: base,
    version,
    models,
    error: running
      ? models.length === 0
        ? "Ollama is running, but no models are installed yet (run `ollama pull llama3.2`)."
        : null
      : (error ?? "Ollama is not running."),
    downloadUrl: "https://ollama.com/download",
  };
}

export const OLLAMA_OFFICIAL_CATALOG: OllamaCatalogEntry[] = [
  {
    id: "llama3.2:1b",
    name: "Llama 3.2 1B",
    parameterSize: "1.2B",
    estimatedSizeLabel: "~1.3 GB",
    estimatedBytes: 1_300_000_000,
    recommendedRamGb: 4,
    summary: "Compact general assistant model for fast local responses on modest laptops.",
    capabilities: { text: true, vision: false, tools: true },
  },
  {
    id: "llama3.2:3b",
    name: "Llama 3.2 3B",
    parameterSize: "3.2B",
    estimatedSizeLabel: "~2.0 GB",
    estimatedBytes: 2_000_000_000,
    recommendedRamGb: 8,
    summary: "Balanced everyday local assistant with strong instruction following and tool use.",
    capabilities: { text: true, vision: false, tools: true },
  },
  {
    id: "qwen2.5:3b",
    name: "Qwen 2.5 3B",
    parameterSize: "3.1B",
    estimatedSizeLabel: "~1.9 GB",
    estimatedBytes: 1_900_000_000,
    recommendedRamGb: 8,
    summary: "Lightweight multilingual reasoning and structured output model.",
    capabilities: { text: true, vision: false, tools: true },
  },
  {
    id: "gemma3:4b",
    name: "Gemma 3 4B",
    parameterSize: "4.3B",
    estimatedSizeLabel: "~3.3 GB",
    estimatedBytes: 3_300_000_000,
    recommendedRamGb: 8,
    summary: "Multimodal local vision + text model from the official Ollama library.",
    capabilities: { text: true, vision: true, tools: false },
  },
  {
    id: "mistral:7b",
    name: "Mistral 7B",
    parameterSize: "7.2B",
    estimatedSizeLabel: "~4.1 GB",
    estimatedBytes: 4_100_000_000,
    recommendedRamGb: 16,
    summary: "Reliable 7B text reasoning and writing model for 16 GB+ systems.",
    capabilities: { text: true, vision: false, tools: true },
  },
  {
    id: "qwen2.5-coder:7b",
    name: "Qwen 2.5 Coder 7B",
    parameterSize: "7.6B",
    estimatedSizeLabel: "~4.7 GB",
    estimatedBytes: 4_700_000_000,
    recommendedRamGb: 16,
    summary: "Code generation and refactoring model tailored for Creator Studio and local coding.",
    capabilities: { text: true, vision: false, tools: true },
  },
];

export function checkDiskSpaceBytes(dirPath: string): {
  freeBytes: number | null;
  totalBytes: number | null;
} {
  try {
    const stat = fs.statfsSync(dirPath);
    return {
      freeBytes: stat.bavail * stat.bsize,
      totalBytes: stat.blocks * stat.bsize,
    };
  } catch {
    return { freeBytes: null, totalBytes: null };
  }
}

export async function pullOllamaModel(params: {
  endpoint: string;
  modelId: string;
  dataDir: string;
  signal: AbortSignal;
  onProgress: (progress: OllamaPullProgress) => void;
}): Promise<void> {
  const base = params.endpoint.replace(/\/$/, "");
  if (!isLoopbackEndpoint(base)) {
    throw new Error("Ollama endpoint must be a local loopback URL (localhost / 127.0.0.1).");
  }

  const catalogEntry = OLLAMA_OFFICIAL_CATALOG.find((m) => m.id === params.modelId);
  if (!catalogEntry) {
    throw new Error(
      `Model "${params.modelId}" is not in the curated official Ollama library catalog.`,
    );
  }

  const disk = checkDiskSpaceBytes(params.dataDir);
  const requiredWithBuffer = catalogEntry.estimatedBytes + 1_000_000_000;
  if (disk.freeBytes !== null && disk.freeBytes < requiredWithBuffer) {
    const freeGb = (disk.freeBytes / 1024 / 1024 / 1024).toFixed(1);
    const reqGb = (requiredWithBuffer / 1024 / 1024 / 1024).toFixed(1);
    throw new Error(
      `Insufficient free disk space (${freeGb} GB free, need at least ${reqGb} GB including safety buffer).`,
    );
  }

  params.onProgress({
    modelId: params.modelId,
    status: "starting",
    completedBytes: 0,
    totalBytes: catalogEntry.estimatedBytes,
    percent: 0,
    message: `Connecting to local Ollama server to pull ${params.modelId}...`,
  });

  const res = await fetch(`${base}/api/pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: params.modelId, stream: true }),
    signal: params.signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Ollama pull failed (${res.status}): ${errText.slice(0, 240) || res.statusText}`,
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as {
          status?: string;
          completed?: number;
          total?: number;
          error?: string;
        };
        if (parsed.error) {
          throw new Error(parsed.error);
        }
        const totalBytes = parsed.total ?? catalogEntry.estimatedBytes;
        const completedBytes = parsed.completed ?? 0;
        const percent =
          totalBytes > 0 ? Math.min(100, Math.round((completedBytes / totalBytes) * 100)) : 0;
        const statusText = parsed.status ?? "downloading";
        params.onProgress({
          modelId: params.modelId,
          status:
            statusText === "success"
              ? "completed"
              : statusText.includes("verifying")
                ? "verifying"
                : "downloading",
          completedBytes,
          totalBytes,
          percent,
          message: statusText,
        });
      } catch (parseErr) {
        if (parseErr instanceof Error && !parseErr.message.includes("JSON")) {
          throw parseErr;
        }
      }
    }
  }

  params.onProgress({
    modelId: params.modelId,
    status: "completed",
    completedBytes: catalogEntry.estimatedBytes,
    totalBytes: catalogEntry.estimatedBytes,
    percent: 100,
    message: `${params.modelId} downloaded and verified.`,
  });
}

export async function inspectOllamaModel(
  endpoint: string,
  modelId: string,
): Promise<ModelInspectionResult> {
  const base = endpoint.replace(/\/$/, "");
  if (!isLoopbackEndpoint(base)) {
    throw new Error("Ollama endpoint must be a local loopback URL.");
  }
  const res = await fetch(`${base}/api/show`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: modelId }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Ollama inspect failed (${res.status}): ${errText.slice(0, 200) || res.statusText}`,
    );
  }
  const payload = (await res.json()) as {
    template?: string;
    details?: { parameter_size?: string; quantization_level?: string; family?: string };
    model_info?: Record<string, unknown>;
  };
  const paramSize = payload.details?.parameter_size;
  const quant = payload.details?.quantization_level;
  const family = payload.details?.family;
  let contextWindow: number | undefined;
  if (payload.model_info && typeof payload.model_info === "object") {
    for (const [k, v] of Object.entries(payload.model_info)) {
      if (k.endsWith(".context_length") && typeof v === "number" && Number.isFinite(v)) {
        contextWindow = v;
        break;
      }
    }
  }
  const details: Record<string, string> = {};
  if (paramSize) details["Parameters"] = paramSize;
  if (quant) details["Quantization"] = quant;
  if (family) details["Family"] = family;
  if (contextWindow) details["Context Window"] = `${contextWindow.toLocaleString()} tokens`;

  return {
    providerId: "ollama",
    modelId,
    ...(paramSize ? { parameters: paramSize } : {}),
    ...(quant ? { quantization: quant } : {}),
    ...(contextWindow ? { contextWindow } : {}),
    ...(family ? { family } : {}),
    templatePresent: Boolean(payload.template),
    hardwareEstimate: estimateHardwareFromModelId(
      paramSize ? `${modelId}:${paramSize}` : modelId,
      undefined,
      quant ?? null,
    ),
    details,
  };
}

export async function deleteOllamaModel(endpoint: string, modelId: string): Promise<void> {
  const base = endpoint.replace(/\/$/, "");
  if (!isLoopbackEndpoint(base)) {
    throw new Error("Ollama endpoint must be a local loopback URL.");
  }
  const res = await fetch(`${base}/api/delete`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: modelId }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Ollama delete failed (${res.status}): ${errText.slice(0, 200) || res.statusText}`,
    );
  }
}

export class OllamaAdapter implements AiProviderAdapter {
  readonly id = "ollama" as const;

  async listModels(config: ProviderConfig): Promise<ModelInfo[]> {
    const diag = await probeOllamaRuntime(config.endpoint);
    if (!diag.running) {
      throw new Error(diag.error || "Ollama server is not running.");
    }
    return diag.models;
  }

  async testConnection(config: ProviderConfig): Promise<ConnectionTestResult> {
    const start = Date.now();
    const diag = await probeOllamaRuntime(config.endpoint);
    return {
      ok: diag.connected && diag.modelReady,
      message: diag.connected
        ? diag.modelReady
          ? `Ollama v${diag.version ?? "local"} connected (${diag.models.length} models installed).`
          : "Ollama is running, but no models are downloaded yet."
        : diag.installed
          ? "Ollama is installed, but its local server is not running."
          : "Ollama was not detected on this computer.",
      models: diag.models,
      latencyMs: Date.now() - start,
    };
  }

  async streamChat(options: StreamChatOptions): Promise<StreamChatResult> {
    const base = options.config.endpoint.replace(/\/$/, "");
    const formatted = options.messages.map((m) => {
      const extraText = (m.attachments ?? [])
        .filter((a) => a.textExcerpt)
        .map((a) => `\n[Attached file: ${a.name}]\n${a.textExcerpt}`)
        .join("\n");
      return {
        role: m.role,
        content: extraText ? `${m.content}${extraText}` : m.content,
      };
    });

    const res = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: options.modelId,
        messages: formatted,
        stream: true,
      }),
      signal: options.signal,
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Ollama error (${res.status}): ${errText.slice(0, 240) || res.statusText}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let fullText = "";
    let usage: UsageMetrics = {
      promptTokens: null,
      completionTokens: null,
      totalTokens: null,
      reportedByProvider: false,
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as {
            message?: { content?: string };
            done?: boolean;
            prompt_eval_count?: number;
            eval_count?: number;
          };
          const token = parsed.message?.content;
          if (token) {
            fullText += token;
            options.onToken(token);
          }
          if (
            parsed.done &&
            (typeof parsed.prompt_eval_count === "number" || typeof parsed.eval_count === "number")
          ) {
            const promptTokens =
              typeof parsed.prompt_eval_count === "number" ? parsed.prompt_eval_count : null;
            const completionTokens =
              typeof parsed.eval_count === "number" ? parsed.eval_count : null;
            usage = {
              promptTokens,
              completionTokens,
              totalTokens:
                promptTokens !== null && completionTokens !== null
                  ? promptTokens + completionTokens
                  : null,
              reportedByProvider: true,
            };
          }
        } catch {
          // Ignore partial NDJSON line
        }
      }
    }

    const trailing = buffer.trim();
    if (trailing) {
      try {
        const parsed = JSON.parse(trailing) as {
          message?: { content?: string };
          done?: boolean;
          prompt_eval_count?: number;
          eval_count?: number;
        };
        const token = parsed.message?.content;
        if (token) {
          fullText += token;
          options.onToken(token);
        }
        if (
          parsed.done &&
          (typeof parsed.prompt_eval_count === "number" || typeof parsed.eval_count === "number")
        ) {
          const promptTokens =
            typeof parsed.prompt_eval_count === "number" ? parsed.prompt_eval_count : null;
          const completionTokens = typeof parsed.eval_count === "number" ? parsed.eval_count : null;
          usage = {
            promptTokens,
            completionTokens,
            totalTokens:
              promptTokens !== null && completionTokens !== null
                ? promptTokens + completionTokens
                : null,
            reportedByProvider: true,
          };
        }
      } catch {
        // Ignore invalid trailing fragment
      }
    }

    return { fullText, modelId: options.modelId, providerId: "ollama", usage };
  }
}
