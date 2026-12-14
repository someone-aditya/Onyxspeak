import crypto from "node:crypto";
import {
  isCloudProvider,
  isLoopbackEndpoint,
  resolveAiRoute,
  type RouteDecision,
} from "../../../../shared/mode-router";
import type {
  CapabilityKey,
  LocalRuntimeDiagnostic,
  ModelInfo,
  OllamaCatalogEntry,
  OllamaPullProgress,
  ProviderConfig,
  ProviderId,
} from "../../../../shared/types";
import type { LocalDatabase } from "../../database/store";
import type { SecretVault } from "../../main/secrets";
import { GeminiAdapter } from "./gemini";
import { probeLmStudioRuntime } from "./lmstudio";
import {
  checkDiskSpaceBytes,
  OLLAMA_OFFICIAL_CATALOG,
  OllamaAdapter,
  probeOllamaRuntime,
  pullOllamaModel,
} from "./ollama";
import { OpenAiCompatAdapter } from "./openai-compat";
import type { AiProviderAdapter, ConnectionTestResult, ProviderChatMessage } from "./types";

export interface ChatExecutionResult {
  requestId: string;
  route: RouteDecision;
  fullText: string;
}

export class ProviderManager {
  private readonly db: LocalDatabase;
  private readonly vault: SecretVault;
  private readonly adapters: Record<ProviderId, AiProviderAdapter>;
  private readonly modelsCache: Partial<Record<ProviderId, ModelInfo[]>> = {};
  private readonly activeRequests = new Map<string, AbortController>();
  private readonly activePulls = new Map<string, AbortController>();

  constructor(db: LocalDatabase, vault: SecretVault) {
    this.db = db;
    this.vault = vault;
    this.adapters = {
      gemini: new GeminiAdapter(),
      openrouter: new OpenAiCompatAdapter("openrouter"),
      custom: new OpenAiCompatAdapter("custom"),
      ollama: new OllamaAdapter(),
      lmstudio: new OpenAiCompatAdapter("lmstudio"),
    };
  }

  getCachedModels(): Partial<Record<ProviderId, ModelInfo[]>> {
    return { ...this.modelsCache };
  }

  syncKeyFlags(): ProviderConfig[] {
    const updated = this.db.update((draft) => {
      for (const id of Object.keys(draft.providers) as ProviderId[]) {
        const provider = draft.providers[id];
        if (provider && provider.kind === "cloud") {
          provider.hasApiKey = this.vault.hasKey(id);
        }
      }
    });
    return Object.values(updated.providers);
  }

  async probeLocalRuntimes(): Promise<{
    ollama: LocalRuntimeDiagnostic;
    lmstudio: LocalRuntimeDiagnostic;
  }> {
    const snap = this.db.getSnapshot();
    const ollamaEndpoint = snap.providers.ollama?.endpoint || "http://127.0.0.1:11434";
    const lmstudioEndpoint = snap.providers.lmstudio?.endpoint || "http://127.0.0.1:1234/v1";
    const [ollama, lmstudio] = await Promise.all([
      probeOllamaRuntime(ollamaEndpoint),
      probeLmStudioRuntime(lmstudioEndpoint),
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

  async testProvider(providerId: ProviderId): Promise<ConnectionTestResult> {
    const snap = this.db.getSnapshot();
    const config = snap.providers[providerId];
    if (!config) {
      return { ok: false, message: `Unknown provider: ${providerId}`, models: [], latencyMs: 0 };
    }
    if (snap.settings.operatingMode === "offline" && isCloudProvider(providerId)) {
      return {
        ok: false,
        message: "Offline Mode is active: cloud provider tests are blocked.",
        models: [],
        latencyMs: 0,
      };
    }
    if (config.kind === "local" && !isLoopbackEndpoint(config.endpoint)) {
      return {
        ok: false,
        message: `Local provider endpoint must point to localhost/127.0.0.1 (got ${config.endpoint}).`,
        models: [],
        latencyMs: 0,
      };
    }

    const apiKey = config.kind === "cloud" ? this.vault.getDecryptedKey(providerId) : null;
    const result = await this.adapters[providerId].testConnection(
      { ...config, hasApiKey: Boolean(apiKey) },
      apiKey,
    );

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

  async refreshModels(providerId: ProviderId): Promise<ModelInfo[]> {
    const snap = this.db.getSnapshot();
    const config = snap.providers[providerId];
    if (snap.settings.operatingMode === "offline" && isCloudProvider(providerId)) {
      throw new Error("Offline Mode blocks cloud model discovery.");
    }
    const apiKey = config.kind === "cloud" ? this.vault.getDecryptedKey(providerId) : null;
    const models = await this.adapters[providerId].listModels(config, apiKey);
    this.modelsCache[providerId] = models;
    return models;
  }

  async executeChat(params: {
    requestId?: string;
    messages: ProviderChatMessage[];
    overrideProviderId?: ProviderId;
    overrideModelId?: string;
    requiredCapabilities?: CapabilityKey[];
    onToken: (delta: string, route: RouteDecision) => void;
  }): Promise<ChatExecutionResult> {
    const snap = this.db.getSnapshot();

    // Probe local runtimes fresh when Offline or Auto fallback may be needed
    if (
      snap.settings.operatingMode === "offline" ||
      (snap.settings.operatingMode === "auto" && snap.settings.autoAllowLocalFallback) ||
      params.overrideProviderId === "ollama" ||
      params.overrideProviderId === "lmstudio"
    ) {
      await this.probeLocalRuntimes();
    }

    const refreshed = this.db.getSnapshot();
    const route = resolveAiRoute({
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
      if (isCloudProvider(route.providerId)) {
        throw new Error("Security boundary: Offline Mode blocked a cloud provider request.");
      }
      if (!isLoopbackEndpoint(chosenConfig.endpoint)) {
        throw new Error("Security boundary: Offline Mode blocked a non-loopback endpoint.");
      }
    }

    const apiKey =
      chosenConfig.kind === "cloud" ? this.vault.getDecryptedKey(chosenConfig.id) : null;
    const requestId = params.requestId ?? crypto.randomUUID();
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
    } finally {
      this.activeRequests.delete(requestId);
    }
  }

  stopGeneration(requestId: string): boolean {
    const controller = this.activeRequests.get(requestId);
    if (!controller) return false;
    controller.abort();
    this.activeRequests.delete(requestId);
    return true;
  }

  abortAll(): void {
    for (const controller of this.activeRequests.values()) {
      controller.abort();
    }
    this.activeRequests.clear();
    for (const controller of this.activePulls.values()) {
      controller.abort();
    }
    this.activePulls.clear();
  }

  getOllamaCatalog(): OllamaCatalogEntry[] {
    return OLLAMA_OFFICIAL_CATALOG;
  }

  getDiskSpace(): { freeBytes: number | null; totalBytes: number | null } {
    return checkDiskSpaceBytes(this.db.dataDir);
  }

  async pullLocalOllamaModel(
    modelId: string,
    onProgress: (progress: OllamaPullProgress) => void,
  ): Promise<void> {
    if (this.activePulls.has(modelId)) {
      throw new Error(`Model ${modelId} is already downloading.`);
    }
    const snap = this.db.getSnapshot();
    const controller = new AbortController();
    this.activePulls.set(modelId, controller);
    try {
      await pullOllamaModel({
        endpoint: snap.providers.ollama.endpoint,
        modelId,
        dataDir: this.db.dataDir,
        signal: controller.signal,
        onProgress,
      });
      await this.probeLocalRuntimes();
      this.db.appendAudit({
        actor: "ProviderManager",
        action: "pull_local_model",
        target: modelId,
        approved: true,
        result: "success",
      });
    } catch (err) {
      if (controller.signal.aborted) {
        onProgress({
          modelId,
          status: "cancelled",
          completedBytes: 0,
          totalBytes: 0,
          percent: 0,
          message: `Download cancelled for ${modelId}.`,
        });
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to download Ollama model.";
      onProgress({
        modelId,
        status: "error",
        completedBytes: 0,
        totalBytes: 0,
        percent: 0,
        message,
      });
      throw err;
    } finally {
      this.activePulls.delete(modelId);
    }
  }

  cancelOllamaPull(modelId: string): boolean {
    const controller = this.activePulls.get(modelId);
    if (!controller) return false;
    controller.abort();
    this.activePulls.delete(modelId);
    return true;
  }
}
