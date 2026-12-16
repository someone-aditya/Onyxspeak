import type { ModelInfo, ProviderConfig, ProviderId, UsageMetrics } from "../../../../shared/types";
import { estimateHardwareFromModelId, inferRecommendedTasks } from "./model-metadata";
import type {
  AiProviderAdapter,
  ConnectionTestResult,
  StreamChatOptions,
  StreamChatResult,
} from "./types";

interface OpenAiModelRaw {
  id?: string;
  name?: string;
  context_length?: number;
  pricing?: { prompt?: string; completion?: string };
  architecture?: { modality?: string };
}

function inferOpenAiPricing(raw: OpenAiModelRaw, providerId: ProviderId): ModelInfo["pricing"] {
  if (providerId === "lmstudio") return "local";
  if (raw.id?.endsWith(":free")) return "free";
  if (raw.pricing?.prompt === "0" && raw.pricing?.completion === "0") return "free";
  if (raw.pricing?.prompt && Number(raw.pricing.prompt) > 0) return "paid";
  return "unknown";
}

function formatOpenAiError(
  providerName: string,
  status: number,
  errText: string,
  statusText: string,
): string {
  if (status === 401 || status === 403) {
    return `${providerName} authentication failed (${status}). Check your API key in AI Models & Providers.`;
  }
  if (status === 404) {
    return `${providerName} endpoint or model not found (404). Verify the model ID and base URL.`;
  }
  if (status === 429) {
    return `${providerName} rate limit or quota exceeded (429). Wait briefly and try again.`;
  }
  return `${providerName} error (${status}): ${errText.trim().slice(0, 220) || statusText || "Request failed"}`;
}

export class OpenAiCompatAdapter implements AiProviderAdapter {
  readonly id: ProviderId;

  constructor(id: "openrouter" | "custom" | "lmstudio") {
    this.id = id;
  }

  async listModels(config: ProviderConfig, apiKey: string | null): Promise<ModelInfo[]> {
    const base = config.endpoint.replace(/\/$/, "");
    const headers: Record<string, string> = { Accept: "application/json" };
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

    let res: Response;
    try {
      res = await fetch(`${base}/models`, { headers, signal: AbortSignal.timeout(12000) });
    } catch (err) {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        throw new Error(`${config.name} connection timed out after 12 seconds.`);
      }
      throw new Error(
        err instanceof Error ? err.message : `Unable to reach ${config.name} endpoint.`,
      );
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(formatOpenAiError(config.name, res.status, errText, res.statusText));
    }
    const payload = (await res.json()) as { data?: OpenAiModelRaw[] };
    const rows = Array.isArray(payload.data) ? payload.data : [];

    return rows
      .filter((r) => typeof r.id === "string" && r.id.length > 0)
      .slice(0, 120)
      .map((r) => {
        const id = r.id!;
        const modality = r.architecture?.modality ?? "";
        const capabilities = {
          text: true,
          vision: modality.includes("image") || id.includes("vision") || id.includes("vl"),
          audio: modality.includes("audio"),
          streaming: true,
          tools: true,
        };
        const baseModel: ModelInfo = {
          id,
          name: r.name || id,
          providerId: this.id,
          pricing: inferOpenAiPricing(r, this.id),
          capabilities,
          capabilityConfidence: modality ? "verified" : "inferred",
          hardwareEstimate: estimateHardwareFromModelId(id),
          ...(typeof r.context_length === "number" ? { contextWindow: r.context_length } : {}),
        };
        return {
          ...baseModel,
          recommendedTasks: inferRecommendedTasks(baseModel),
        };
      });
  }

  async testConnection(
    config: ProviderConfig,
    apiKey: string | null,
  ): Promise<ConnectionTestResult> {
    const start = Date.now();
    if (config.kind === "cloud" && !apiKey) {
      return {
        ok: false,
        message: `${config.name} requires an API key.`,
        models: [],
        latencyMs: 0,
      };
    }
    try {
      const models = await this.listModels(config, apiKey);
      return {
        ok: true,
        message: `Connected to ${config.name} (${models.length} models found).`,
        models,
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : `${config.name} connection failed.`,
        models: [],
        latencyMs: Date.now() - start,
      };
    }
  }

  async streamChat(options: StreamChatOptions): Promise<StreamChatResult> {
    if (options.config.kind === "cloud" && !options.apiKey) {
      throw new Error(`${options.config.name} API key is missing.`);
    }
    const base = options.config.endpoint.replace(/\/$/, "");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (options.apiKey) {
      headers["Authorization"] = `Bearer ${options.apiKey}`;
    }
    if (this.id === "openrouter") {
      headers["HTTP-Referer"] = "https://someone-aditya.github.io/Onyxspeak/";
      headers["X-Title"] = "ONYX Desktop";
    }

    const formattedMessages = options.messages.map((m) => {
      const extraText = (m.attachments ?? [])
        .filter((a) => a.textExcerpt)
        .map((a) => `\n[Attached file: ${a.name}]\n${a.textExcerpt}`)
        .join("\n");
      return {
        role: m.role,
        content: extraText ? `${m.content}${extraText}` : m.content,
      };
    });

    const bodyPayload: Record<string, unknown> = {
      model: options.modelId,
      messages: formattedMessages,
      stream: true,
    };
    if (this.id === "openrouter") {
      bodyPayload["stream_options"] = { include_usage: true };
    }

    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(bodyPayload),
      signal: options.signal,
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => "");
      throw new Error(formatOpenAiError(options.config.name, res.status, errText, res.statusText));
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
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
            usage?: {
              prompt_tokens?: number;
              completion_tokens?: number;
              total_tokens?: number;
            };
          };
          if (parsed.usage) {
            usage = {
              promptTokens: parsed.usage.prompt_tokens ?? usage.promptTokens,
              completionTokens: parsed.usage.completion_tokens ?? usage.completionTokens,
              totalTokens: parsed.usage.total_tokens ?? usage.totalTokens,
              reportedByProvider: true,
            };
          }
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            options.onToken(delta);
          }
        } catch {
          // Ignore malformed partial SSE chunk
        }
      }
    }

    return { fullText, modelId: options.modelId, providerId: this.id, usage };
  }
}
