"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProviderManager = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const mode_router_1 = require("../../../../shared/mode-router");
const gemini_1 = require("./gemini");
const lmstudio_1 = require("./lmstudio");
const ollama_1 = require("./ollama");
const openai_compat_1 = require("./openai-compat");
class ProviderManager {
    db;
    vault;
    adapters;
    modelsCache = {};
    activeRequests = new Map();
    constructor(db, vault) {
        this.db = db;
        this.vault = vault;
        this.adapters = {
            gemini: new gemini_1.GeminiAdapter(),
            openrouter: new openai_compat_1.OpenAiCompatAdapter("openrouter"),
            custom: new openai_compat_1.OpenAiCompatAdapter("custom"),
            ollama: new ollama_1.OllamaAdapter(),
            lmstudio: new openai_compat_1.OpenAiCompatAdapter("lmstudio"),
        };
    }
    getCachedModels() {
        return { ...this.modelsCache };
    }
    syncKeyFlags() {
        const snap = this.db.getSnapshot();
        const updated = this.db.update((draft) => {
            for (const id of Object.keys(draft.providers)) {
                if (draft.providers[id].kind === "cloud") {
                    draft.providers[id].hasApiKey = this.vault.hasKey(id);
                }
            }
        });
        return Object.values(updated.providers);
    }
    async probeLocalRuntimes() {
        const snap = this.db.getSnapshot();
        const [ollama, lmstudio] = await Promise.all([
            (0, ollama_1.probeOllamaRuntime)(snap.providers.ollama.endpoint),
            (0, lmstudio_1.probeLmStudioRuntime)(snap.providers.lmstudio.endpoint),
        ]);
        this.modelsCache.ollama = ollama.models;
        this.modelsCache.lmstudio = lmstudio.models;
        this.db.update((draft) => {
            draft.providers.ollama.status = ollama.connected ? "connected" : "offline";
            draft.providers.ollama.statusMessage =
                ollama.error ?? `Running (${ollama.models.length} models installed)`;
            draft.providers.ollama.lastTestedAt = new Date().toISOString();
            if (!draft.providers.ollama.defaultModel && ollama.models[0]) {
                draft.providers.ollama.defaultModel = ollama.models[0].id;
            }
            draft.providers.lmstudio.status = lmstudio.connected ? "connected" : "offline";
            draft.providers.lmstudio.statusMessage =
                lmstudio.error ?? `Running (${lmstudio.models.length} models loaded)`;
            draft.providers.lmstudio.lastTestedAt = new Date().toISOString();
            if (!draft.providers.lmstudio.defaultModel && lmstudio.models[0]) {
                draft.providers.lmstudio.defaultModel = lmstudio.models[0].id;
            }
        });
        return { ollama, lmstudio };
    }
    async testProvider(providerId) {
        const snap = this.db.getSnapshot();
        const config = snap.providers[providerId];
        if (!config) {
            return { ok: false, message: `Unknown provider: ${providerId}`, models: [], latencyMs: 0 };
        }
        if (snap.settings.operatingMode === "offline" && (0, mode_router_1.isCloudProvider)(providerId)) {
            return {
                ok: false,
                message: "Offline Mode is active: cloud provider tests are blocked.",
                models: [],
                latencyMs: 0,
            };
        }
        if (config.kind === "local" && !(0, mode_router_1.isLoopbackEndpoint)(config.endpoint)) {
            return {
                ok: false,
                message: `Local provider endpoint must point to localhost/127.0.0.1 (got ${config.endpoint}).`,
                models: [],
                latencyMs: 0,
            };
        }
        const apiKey = config.kind === "cloud" ? this.vault.getDecryptedKey(providerId) : null;
        const result = await this.adapters[providerId].testConnection({ ...config, hasApiKey: Boolean(apiKey) }, apiKey);
        if (result.models.length > 0) {
            this.modelsCache[providerId] = result.models;
        }
        this.db.update((draft) => {
            const target = draft.providers[providerId];
            target.lastTestedAt = new Date().toISOString();
            target.status = result.ok ? "connected" : "error";
            target.statusMessage = result.message;
            target.hasApiKey = config.kind === "cloud" ? this.vault.hasKey(providerId) : false;
            if (result.ok && !target.defaultModel && result.models[0]) {
                target.defaultModel = result.models[0].id;
            }
        });
        return result;
    }
    async refreshModels(providerId) {
        const snap = this.db.getSnapshot();
        const config = snap.providers[providerId];
        if (snap.settings.operatingMode === "offline" && (0, mode_router_1.isCloudProvider)(providerId)) {
            throw new Error("Offline Mode blocks cloud model discovery.");
        }
        const apiKey = config.kind === "cloud" ? this.vault.getDecryptedKey(providerId) : null;
        const models = await this.adapters[providerId].listModels(config, apiKey);
        this.modelsCache[providerId] = models;
        return models;
    }
    async executeChat(params) {
        const snap = this.db.getSnapshot();
        // Probe local runtimes fresh when Offline or Auto fallback may be needed
        if (snap.settings.operatingMode === "offline" ||
            (snap.settings.operatingMode === "auto" && snap.settings.autoAllowLocalFallback) ||
            params.overrideProviderId === "ollama" ||
            params.overrideProviderId === "lmstudio") {
            await this.probeLocalRuntimes();
        }
        const refreshed = this.db.getSnapshot();
        const route = (0, mode_router_1.resolveAiRoute)({
            operatingMode: refreshed.settings.operatingMode,
            preferredProviderId: params.overrideProviderId ?? refreshed.settings.activeProviderId,
            preferredModelId: params.overrideModelId ?? refreshed.settings.activeModelId,
            autoAllowLocalFallback: refreshed.settings.autoAllowLocalFallback,
            requiredCapabilities: params.requiredCapabilities ?? ["text"],
            providers: Object.values(refreshed.providers).map((p) => ({
                ...p,
                hasApiKey: p.kind === "cloud" ? this.vault.hasKey(p.id) : false,
            })),
            modelsByProvider: this.modelsCache,
        });
        if (!route.allowed || !route.providerId || !route.modelId) {
            throw new Error(route.reason);
        }
        const chosenConfig = refreshed.providers[route.providerId];
        // Defense-in-depth backend boundary enforcement
        if (refreshed.settings.operatingMode === "offline") {
            if ((0, mode_router_1.isCloudProvider)(route.providerId)) {
                throw new Error("Security boundary: Offline Mode blocked a cloud provider request.");
            }
            if (!(0, mode_router_1.isLoopbackEndpoint)(chosenConfig.endpoint)) {
                throw new Error("Security boundary: Offline Mode blocked a non-loopback endpoint.");
            }
        }
        const apiKey = chosenConfig.kind === "cloud" ? this.vault.getDecryptedKey(chosenConfig.id) : null;
        const requestId = params.requestId ?? node_crypto_1.default.randomUUID();
        const controller = new AbortController();
        this.activeRequests.set(requestId, controller);
        try {
            const result = await this.adapters[chosenConfig.id].streamChat({
                config: chosenConfig,
                apiKey,
                modelId: route.modelId,
                messages: params.messages,
                signal: controller.signal,
                onToken: (delta) => params.onToken(delta, route),
            });
            return { requestId, route, fullText: result.fullText };
        }
        finally {
            this.activeRequests.delete(requestId);
        }
    }
    stopGeneration(requestId) {
        const controller = this.activeRequests.get(requestId);
        if (!controller)
            return false;
        controller.abort();
        this.activeRequests.delete(requestId);
        return true;
    }
    abortAll() {
        for (const controller of this.activeRequests.values()) {
            controller.abort();
        }
        this.activeRequests.clear();
    }
}
exports.ProviderManager = ProviderManager;
