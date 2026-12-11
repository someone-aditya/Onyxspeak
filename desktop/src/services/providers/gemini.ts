import type { ModelInfo, ProviderConfig } from "../../../../shared/types";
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

export class GeminiAdapter implements AiProviderAdapter {
  readonly id = "gemini" as const;

  async listModels(config: ProviderConfig, apiKey: string | null): Promise<ModelInfo[]> {
    if (!apiKey) return [];
    const base = config.endpoint.replace(/\/$/, "");
    const res = await fetch(`${base}/models?key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) {
      throw new Error(`Gemini models request failed (${res.status}).`);
    }
    const data = (await res.json()) as { models?: GeminiModelRaw[] };
    const rawModels = Array.isArray(data.models) ? data.models : [];
    return rawModels
      .filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m) => {
        const id = (m.name ?? "").replace(/^models\//, "");
        return {
          id,
          name: m.displayName || id,
          providerId: "gemini" as const,
          pricing: "unknown" as const,
          capabilities: {
            text: true,
            vision:
              id.includes("flash") ||
              id.includes("pro") ||
              id.includes("gemini-2") ||
              id.includes("gemini-1.5"),
            audio: id.includes("flash") || id.includes("gemini-2"),
            streaming: true,
            tools: true,
          },
          ...(typeof m.inputTokenLimit === "number" ? { contextWindow: m.inputTokenLimit } : {}),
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
        message: err instanceof Error ? err.message : "Gemini connection failed.",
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
      `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(options.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(systemInstruction ? { systemInstruction } : {}),
          contents,
        }),
        signal: options.signal,
      },
    );

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => "");
      throw new Error(
        `Gemini API error (${res.status}): ${errText.slice(0, 240) || res.statusText}`,
      );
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
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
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

    return { fullText, modelId: model, providerId: "gemini" };
  }
}
