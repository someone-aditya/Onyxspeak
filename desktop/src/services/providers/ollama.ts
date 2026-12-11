import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { LocalRuntimeDiagnostic, ModelInfo, ProviderConfig } from "../../../../shared/types";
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
          models?: Array<{ name?: string; size?: number }>;
        };
        models = (tagsData.models ?? [])
          .filter((m) => typeof m.name === "string" && m.name.length > 0)
          .map((m) => {
            const name = m.name!;
            const sizeLabel = formatSizeGb(m.size);
            return {
              id: name,
              name,
              providerId: "ollama" as const,
              pricing: "local" as const,
              capabilities: {
                text: true,
                vision:
                  name.includes("llava") || name.includes("vision") || name.includes("qwen2.5vl"),
                audio: false,
                streaming: true,
                tools: true,
              },
              ...(sizeLabel ? { sizeLabel } : {}),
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
          const parsed = JSON.parse(trimmed) as { message?: { content?: string } };
          const token = parsed.message?.content;
          if (token) {
            fullText += token;
            options.onToken(token);
          }
        } catch {
          // Ignore partial NDJSON line
        }
      }
    }

    return { fullText, modelId: options.modelId, providerId: "ollama" };
  }
}
