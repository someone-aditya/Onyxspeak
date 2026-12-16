import type { ModelInfo, ProviderConfig, UsageMetrics } from "../../../../shared/types";
import { estimateHardwareFromModelId, inferRecommendedTasks } from "./model-metadata";
import type {
  AiProviderAdapter,
  ConnectionTestResult,
  ProviderChatMessage,
  StreamChatOptions,
  StreamChatResult,
} from "./types";

interface GeminiModelRaw {
  name?: string;
  displayName?: string;
  inputTokenLimit?: number;
  supportedGenerationMethods?: string[];
}

interface GeminiContentPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

function toGeminiContents(messages: ProviderChatMessage[]) {
  const systemParts: string[] = [];
  const contents: Array<{ role: "user" | "model"; parts: GeminiContentPart[] }> = [];

  for (const msg of messages) {
    if (msg.role === "system") {
      systemParts.push(msg.content);
      continue;
    }
    const parts: GeminiContentPart[] = [];
    if (msg.content) parts.push({ text: msg.content });
    for (const att of msg.attachments ?? []) {
      if (att.textExcerpt) {
        parts.push({ text: `\n[Attached file: ${att.name}]\n${att.textExcerpt}` });
      } else if (att.dataUrl && att.mimeType.startsWith("image/")) {
        const base64 = att.dataUrl.split(",")[1];
        if (base64) {
          parts.push({ inlineData: { mimeType: att.mimeType, data: base64 } });
        }
      }
    }
    if (parts.length === 0) parts.push({ text: "" });
    contents.push({
      role: msg.role === "assistant" ? "model" : "user",
      parts,
    });
  }

  return {
    systemInstruction:
      systemParts.length > 0 ? { parts: [{ text: systemParts.join("\n\n") }] } : undefined,
    contents,
  };
}

function scrubKey(text: string, apiKey: string | null | undefined): string {
  let cleaned = text.replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]");
  if (apiKey && apiKey.length >= 6) {
    cleaned = cleaned.split(apiKey).join("[REDACTED]");
  }
  return cleaned;
}

function formatGeminiError(
  status: number,
  errText: string,
  statusText: string,
  apiKey?: string | null,
): string {
  if (status === 401 || status === 403) {
    return `Gemini authentication failed (${status}). Check that your Gemini API key is valid and enabled.`;
  }
  if (status === 404) {
    return "Gemini model or endpoint not found (404). Verify the selected model ID.";
  }
  if (status === 429) {
    return "Gemini rate limit or quota exceeded (429). Wait a moment and retry, or switch models.";
  }
  const detail = scrubKey(errText, apiKey).trim().slice(0, 220) || statusText || "Request failed";
  return `Gemini error (${status}): ${detail}`;
}

export class GeminiAdapter implements AiProviderAdapter {
  readonly id = "gemini" as const;

  async listModels(config: ProviderConfig, apiKey: string | null): Promise<ModelInfo[]> {
    if (!apiKey) return [];
    const base = config.endpoint.replace(/\/$/, "");
    let res: Response;
    try {
      res = await fetch(`${base}/models`, {
        headers: {
          Accept: "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: AbortSignal.timeout(12000),
      });
    } catch (err) {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        throw new Error("Gemini connection timed out after 12 seconds.");
      }
      throw new Error(
        scrubKey(err instanceof Error ? err.message : "Network error reaching Gemini.", apiKey),
      );
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(formatGeminiError(res.status, errText, res.statusText, apiKey));
    }
    const data = (await res.json()) as { models?: GeminiModelRaw[] };
    const rawModels = Array.isArray(data.models) ? data.models : [];
    return rawModels
      .filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m) => {
        const id = (m.name ?? "").replace(/^models\//, "");
        const capabilities = {
          text: true,
          vision:
            id.includes("flash") ||
            id.includes("pro") ||
            id.includes("gemini-2") ||
            id.includes("gemini-1.5"),
          audio: id.includes("flash") || id.includes("gemini-2"),
          streaming: true,
          tools: true,
        };
        const baseModel: ModelInfo = {
          id,
          name: m.displayName || id,
          providerId: "gemini" as const,
          pricing: "unknown" as const,
          capabilities,
          capabilityConfidence: "inferred",
          hardwareEstimate: estimateHardwareFromModelId(id),
          ...(typeof m.inputTokenLimit === "number" ? { contextWindow: m.inputTokenLimit } : {}),
        };
        return {
          ...baseModel,
          recommendedTasks: inferRecommendedTasks(baseModel),
        };
      })
      .filter((m) => m.id.length > 0);
  }

  async testConnection(
    config: ProviderConfig,
    apiKey: string | null,
  ): Promise<ConnectionTestResult> {
    const start = Date.now();
    if (!apiKey) {
      return {
        ok: false,
        message: "No Gemini API key saved.",
        models: [],
        latencyMs: 0,
      };
    }
    try {
      const models = await this.listModels(config, apiKey);
      return {
        ok: true,
        message: `Connected to Google Gemini (${models.length} models available).`,
        models,
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      return {
        ok: false,
        message: scrubKey(err instanceof Error ? err.message : "Gemini connection failed.", apiKey),
        models: [],
        latencyMs: Date.now() - start,
      };
    }
  }

  async streamChat(options: StreamChatOptions): Promise<StreamChatResult> {
    if (!options.apiKey) {
      throw new Error("Gemini API key is missing.");
    }
    const base = options.config.endpoint.replace(/\/$/, "");
    const model = options.modelId.replace(/^models\//, "");
    const { systemInstruction, contents } = toGeminiContents(options.messages);

    const res = await fetch(
      `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": options.apiKey,
        },
        body: JSON.stringify({
          ...(systemInstruction ? { systemInstruction } : {}),
          contents,
        }),
        signal: options.signal,
      },
    );

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => "");
      throw new Error(formatGeminiError(res.status, errText, res.statusText, options.apiKey));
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
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            usageMetadata?: {
              promptTokenCount?: number;
              candidatesTokenCount?: number;
              totalTokenCount?: number;
            };
          };
          if (parsed.usageMetadata) {
            usage = {
              promptTokens: parsed.usageMetadata.promptTokenCount ?? usage.promptTokens,
              completionTokens: parsed.usageMetadata.candidatesTokenCount ?? usage.completionTokens,
              totalTokens: parsed.usageMetadata.totalTokenCount ?? usage.totalTokens,
              reportedByProvider: true,
            };
          }
          const parts = parsed.candidates?.[0]?.content?.parts ?? [];
          for (const part of parts) {
            if (part.text) {
              fullText += part.text;
              options.onToken(part.text);
            }
          }
        } catch {
          // Ignore malformed partial SSE chunk
        }
      }
    }

    return { fullText, modelId: model, providerId: "gemini", usage };
  }
}
