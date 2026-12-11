"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpenAiCompatAdapter = void 0;
function inferOpenAiPricing(raw, providerId) {
    if (providerId === "lmstudio")
        return "local";
    if (raw.id?.endsWith(":free"))
        return "free";
    if (raw.pricing?.prompt === "0" && raw.pricing?.completion === "0")
        return "free";
    if (raw.pricing?.prompt && Number(raw.pricing.prompt) > 0)
        return "paid";
    return "unknown";
}
class OpenAiCompatAdapter {
    id;
    constructor(id) {
        this.id = id;
    }
    async listModels(config, apiKey) {
        const base = config.endpoint.replace(/\/$/, "");
        const headers = { Accept: "application/json" };
        if (apiKey)
            headers["Authorization"] = `Bearer ${apiKey}`;
        const res = await fetch(`${base}/models`, { headers });
        if (!res.ok) {
            throw new Error(`${config.name} models request failed (${res.status}).`);
        }
        const payload = (await res.json());
        const rows = Array.isArray(payload.data) ? payload.data : [];
        return rows
            .filter((r) => typeof r.id === "string" && r.id.length > 0)
            .slice(0, 120)
            .map((r) => {
            const id = r.id;
            const modality = r.architecture?.modality ?? "";
            return {
                id,
                name: r.name || id,
                providerId: this.id,
                pricing: inferOpenAiPricing(r, this.id),
                capabilities: {
                    text: true,
                    vision: modality.includes("image") || id.includes("vision") || id.includes("vl"),
                    audio: modality.includes("audio"),
                    streaming: true,
                    tools: true,
                },
                ...(typeof r.context_length === "number" ? { contextWindow: r.context_length } : {}),
            };
        });
    }
    async testConnection(config, apiKey) {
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
        }
        catch (err) {
            return {
                ok: false,
                message: err instanceof Error ? err.message : `${config.name} connection failed.`,
                models: [],
                latencyMs: Date.now() - start,
            };
        }
    }
    async streamChat(options) {
        if (options.config.kind === "cloud" && !options.apiKey) {
            throw new Error(`${options.config.name} API key is missing.`);
        }
        const base = options.config.endpoint.replace(/\/$/, "");
        const headers = {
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
        const res = await fetch(`${base}/chat/completions`, {
            method: "POST",
            headers,
            body: JSON.stringify({
                model: options.modelId,
                messages: formattedMessages,
                stream: true,
            }),
            signal: options.signal,
        });
        if (!res.ok || !res.body) {
            const errText = await res.text().catch(() => "");
            throw new Error(`${options.config.name} error (${res.status}): ${errText.slice(0, 240) || res.statusText}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let fullText = "";
        while (true) {
            const { value, done } = await reader.read();
            if (done)
                break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith("data:"))
                    continue;
                const payload = trimmed.slice(5).trim();
                if (!payload || payload === "[DONE]")
                    continue;
                try {
                    const parsed = JSON.parse(payload);
                    const delta = parsed.choices?.[0]?.delta?.content;
                    if (delta) {
                        fullText += delta;
                        options.onToken(delta);
                    }
                }
                catch {
                    // Ignore malformed partial SSE chunk
                }
            }
        }
        return { fullText, modelId: options.modelId, providerId: this.id };
    }
}
exports.OpenAiCompatAdapter = OpenAiCompatAdapter;
