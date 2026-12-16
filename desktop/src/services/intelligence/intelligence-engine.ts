import crypto from "node:crypto";
import { isCloudProvider, isLoopbackEndpoint } from "../../../../shared/mode-router";
import type {
  AIRequest,
  AIResponse,
  CapabilityKey,
  IntelligenceMetrics,
  ModelCompatibilityTier,
  ProviderId,
  RoutingDecision,
  RoutingDecisionRecord,
  TaskCategory,
  UsageMetrics,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import { redactSensitiveText } from "../../core/logger";
import type { LocalDatabase } from "../../database/store";
import type { ProviderManager } from "../providers/manager";
import { classifyTaskCategory } from "./task-classifier";
import { resolveUnifiedRoute } from "./task-router";

export interface IntelligenceOptimizationHooks {
  getLearningAdjustments?: (taskCategory: TaskCategory) => Record<string, number>;
  getHardwareFits?: () => Record<string, ModelCompatibilityTier>;
  onExecutionRecorded?: (record: RoutingDecisionRecord) => void;
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /(429|500|502|503|504|timeout|timed out|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed)/i.test(
    msg,
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class IntelligenceEngine {
  private readonly core: OnyxCore;
  private readonly db: LocalDatabase;
  private readonly providers: ProviderManager;
  private optimizationHooks: IntelligenceOptimizationHooks = {};

  constructor(core: OnyxCore, db: LocalDatabase, providers: ProviderManager) {
    this.core = core;
    this.db = db;
    this.providers = providers;

    this.core.modules.register({
      id: "intelligence-engine",
      name: "Unified Intelligence Engine",
      version: "1.0.0-beta.1",
      status: "ready",
      capabilities: [
        "6-mode-routing",
        "8-task-categories",
        "privacy-boundary-enforcement",
        "retry-and-fallback",
        "usage-and-latency-metrics",
      ],
    });
  }

  setOptimizationHooks(hooks: IntelligenceOptimizationHooks): void {
    this.optimizationHooks = hooks;
  }

  isCapabilitySupported(
    providerId: ProviderId,
    modelId: string,
    capability: CapabilityKey,
  ): { supported: boolean; reason: string } {
    const cached = this.providers.getCachedModels()[providerId] ?? [];
    const found = cached.find((m) => m.id === modelId);
    if (found) {
      if (found.capabilities[capability]) {
        return { supported: true, reason: `${modelId} reports ${capability} support.` };
      }
      return {
        supported: false,
        reason: `Model "${modelId}" does not support "${capability}" capability.`,
      };
    }

    if (capability === "vision") {
      const heuristicVision =
        /(vision|llava|bakllava|minicpm-v|qwen.*vl|gemma-?3|gemini|gpt-4o|claude-3|claude-4)/i.test(
          modelId,
        );
      return heuristicVision
        ? { supported: true, reason: `${modelId} matches multimodal model family.` }
        : {
            supported: false,
            reason: `Model "${modelId}" has no verified vision metadata.`,
          };
    }

    return { supported: true, reason: `Defaulting ${capability} assumption for ${modelId}.` };
  }

  async previewRoute(
    request: Pick<
      AIRequest,
      | "messages"
      | "taskCategory"
      | "routingPreference"
      | "overrideProviderId"
      | "overrideModelId"
      | "requiredCapabilities"
      | "minContextWindow"
      | "includesLocalDocumentContext"
      | "allowCloudDocumentContext"
    >,
    probeLocal = false,
  ): Promise<RoutingDecision> {
    if (probeLocal) {
      await this.providers.probeLocalRuntimes().catch(() => {});
    }
    const snap = this.db.getSnapshot();
    const taskCategory = classifyTaskCategory(request);
    const providersWithKeys = this.providers.getProviderSnapshotWithKeys();
    const learningAdjustments = snap.learningSettings.adaptiveRoutingEnabled
      ? this.optimizationHooks.getLearningAdjustments?.(taskCategory)
      : undefined;
    const hardwareFits = this.optimizationHooks.getHardwareFits?.();

    return resolveUnifiedRoute({
      settings: snap.settings,
      providers: providersWithKeys,
      modelsByProvider: this.providers.getCachedModels(),
      taskCategory,
      ...(learningAdjustments ? { learningAdjustments } : {}),
      ...(hardwareFits ? { hardwareFits } : {}),
      ...(request.routingPreference ? { routingPreference: request.routingPreference } : {}),
      ...(request.overrideProviderId ? { overrideProviderId: request.overrideProviderId } : {}),
      ...(request.overrideModelId ? { overrideModelId: request.overrideModelId } : {}),
      ...(request.requiredCapabilities
        ? { requiredCapabilities: request.requiredCapabilities }
        : {}),
      ...(request.minContextWindow ? { minContextWindow: request.minContextWindow } : {}),
      ...(request.includesLocalDocumentContext !== undefined
        ? { includesLocalDocumentContext: request.includesLocalDocumentContext }
        : {}),
      ...(request.allowCloudDocumentContext !== undefined
        ? { allowCloudDocumentContext: request.allowCloudDocumentContext }
        : {}),
    });
  }

  getMetrics(): IntelligenceMetrics {
    return this.db.getSnapshot().intelligenceMetrics;
  }

  getRoutingHistory(limit = 50): RoutingDecisionRecord[] {
    return this.db.getSnapshot().routingHistory.slice(0, Math.max(1, limit));
  }

  stop(requestId?: string): boolean {
    if (requestId) return this.providers.stopGeneration(requestId);
    this.providers.abortAll();
    return true;
  }

  private assertPrivacyBoundary(
    decision: RoutingDecision,
    includesLocalDoc: boolean,
    allowCloudDoc: boolean,
  ) {
    if (!decision.providerId) return;
    const snap = this.db.getSnapshot();
    const cfg = snap.providers[decision.providerId];
    if (!cfg) throw new Error(`Unknown provider: ${decision.providerId}`);

    if (snap.settings.operatingMode === "offline" && isCloudProvider(decision.providerId)) {
      throw new Error("Security boundary: Offline Mode blocked a cloud provider request.");
    }
    if (decision.routingPreference === "privacy-first" && isCloudProvider(decision.providerId)) {
      throw new Error("Privacy boundary: Privacy-First routing blocked cloud execution.");
    }
    if (snap.settings.privateMode && isCloudProvider(decision.providerId)) {
      throw new Error("Privacy boundary: Private Mode blocked cloud execution.");
    }
    if (includesLocalDoc && !allowCloudDoc && isCloudProvider(decision.providerId)) {
      throw new Error(
        "Privacy boundary: local document context cannot be sent to cloud providers when cloud document context is disabled.",
      );
    }
    if (cfg.kind === "local" && !isLoopbackEndpoint(cfg.endpoint)) {
      throw new Error(
        `Security boundary: local provider ${cfg.name} must use a loopback endpoint.`,
      );
    }
  }

  private recordExecution(params: {
    route: RoutingDecision;
    success: boolean;
    fallbackUsed: boolean;
    latencyMs: number;
    usage?: UsageMetrics;
    error?: string;
  }) {
    const now = new Date().toISOString();
    const record: RoutingDecisionRecord = {
      id: crypto.randomUUID(),
      timestamp: now,
      taskCategory: params.route.taskCategory,
      routingPreference: params.route.routingPreference,
      operatingMode: params.route.operatingMode,
      providerId: params.route.providerId,
      modelId: params.route.modelId,
      success: params.success,
      fallbackUsed: params.fallbackUsed,
      latencyMs: params.latencyMs,
      dataLeavesDevice: params.route.dataLeavesDevice,
      reason: params.route.reason,
      ...(params.usage ? { usage: params.usage } : {}),
      ...(params.error ? { error: redactSensitiveText(params.error) } : {}),
    };

    this.db.update((draft) => {
      draft.routingHistory.unshift(record);
      if (draft.routingHistory.length > 150) {
        draft.routingHistory = draft.routingHistory.slice(0, 150);
      }

      const m = draft.intelligenceMetrics;
      const prevTotal = m.totalRequests;
      m.totalRequests += 1;
      if (params.success) m.totalSuccess += 1;
      else m.totalFailures += 1;
      if (params.fallbackUsed) m.totalFallbacks += 1;
      m.avgLatencyMs =
        prevTotal === 0
          ? params.latencyMs
          : Math.round((m.avgLatencyMs * prevTotal + params.latencyMs) / m.totalRequests);
      if (params.usage?.promptTokens) m.totalPromptTokens += params.usage.promptTokens;
      if (params.usage?.completionTokens) m.totalCompletionTokens += params.usage.completionTokens;
      m.byCategory[params.route.taskCategory] = (m.byCategory[params.route.taskCategory] ?? 0) + 1;

      if (params.route.providerId) {
        const key = params.route.providerId;
        const entry = m.byProvider[key] ?? { requests: 0, failures: 0, avgLatencyMs: 0 };
        const pPrev = entry.requests;
        entry.requests += 1;
        if (!params.success) entry.failures += 1;
        entry.avgLatencyMs =
          pPrev === 0
            ? params.latencyMs
            : Math.round((entry.avgLatencyMs * pPrev + params.latencyMs) / entry.requests);
        m.byProvider[key] = entry;
      }
      m.lastUpdatedAt = now;
    });

    this.optimizationHooks.onExecutionRecorded?.(record);
  }

  async execute(request: AIRequest): Promise<AIResponse> {
    const requestId = request.requestId ?? crypto.randomUUID();
    const initialSnap = this.db.getSnapshot();
    const pref = request.routingPreference ?? initialSnap.settings.routing.preference;

    const allowCloudDocInitial =
      request.allowCloudDocumentContext ??
      initialSnap.settings.routing.allowCloudDocumentContext ??
      false;
    const forceLocalForDoc = Boolean(request.includesLocalDocumentContext) && !allowCloudDocInitial;
    const explicitLocalTarget =
      request.overrideProviderId === "ollama" ||
      request.overrideProviderId === "lmstudio" ||
      initialSnap.settings.activeProviderId === "ollama" ||
      initialSnap.settings.activeProviderId === "lmstudio";

    const shouldProbeLocal =
      initialSnap.settings.operatingMode === "offline" ||
      pref === "privacy-first" ||
      initialSnap.settings.privateMode ||
      forceLocalForDoc ||
      explicitLocalTarget ||
      (initialSnap.settings.operatingMode === "auto" &&
        (pref === "local-first" || initialSnap.settings.autoAllowLocalFallback));

    const initialRoute = await this.previewRoute(request, shouldProbeLocal);
    const taskCategory: TaskCategory = initialRoute.taskCategory;

    this.core.events.emit("intelligence:routed", {
      requestId,
      taskCategory,
      routingPreference: initialRoute.routingPreference,
      providerId: initialRoute.providerId,
      modelId: initialRoute.modelId,
      allowed: initialRoute.allowed,
      reason: initialRoute.reason,
    });

    if (!initialRoute.allowed || !initialRoute.providerId || !initialRoute.modelId) {
      this.recordExecution({
        route: initialRoute,
        success: false,
        fallbackUsed: false,
        latencyMs: 0,
        error: initialRoute.reason,
      });
      throw new Error(initialRoute.reason);
    }

    const snap = this.db.getSnapshot();
    const timeoutMs = request.timeoutMs ?? snap.settings.routing.requestTimeoutMs ?? 45000;
    const maxRetries = Math.max(0, request.maxRetries ?? snap.settings.routing.maxRetries ?? 1);
    const allowFallback =
      (request.allowFallback ?? snap.settings.routing.allowAutoFallback ?? true) &&
      pref !== "manual";
    const includesLocalDoc = Boolean(request.includesLocalDocumentContext);
    const allowCloudDoc =
      request.allowCloudDocumentContext ?? snap.settings.routing.allowCloudDocumentContext ?? false;

    const candidateTargets: Array<{
      providerId: ProviderId;
      modelId: string;
      isFallback: boolean;
    }> = [
      {
        providerId: initialRoute.providerId,
        modelId: initialRoute.modelId,
        isFallback: initialRoute.usedFallback,
      },
    ];

    if (allowFallback) {
      for (const alt of initialRoute.alternatives) {
        if (!alt.eligible) continue;
        if (initialRoute.privacyBlockedCloud && isCloudProvider(alt.providerId)) continue;
        if (alt.providerId === initialRoute.providerId && alt.modelId === initialRoute.modelId) {
          continue;
        }
        candidateTargets.push({
          providerId: alt.providerId,
          modelId: alt.modelId,
          isFallback: true,
        });
      }
    }

    const startedAt = Date.now();
    let totalAttempts = 0;
    let lastError: unknown = null;

    for (const target of candidateTargets) {
      const attemptRoute: RoutingDecision =
        target.providerId === initialRoute.providerId && target.modelId === initialRoute.modelId
          ? initialRoute
          : {
              ...initialRoute,
              providerId: target.providerId,
              modelId: target.modelId,
              providerKind: isCloudProvider(target.providerId) ? "cloud" : "local",
              dataLeavesDevice: isCloudProvider(target.providerId),
              usedFallback: true,
              reason: `${initialRoute.reason} · fallback to ${target.providerId}/${target.modelId}`,
            };

      this.assertPrivacyBoundary(attemptRoute, includesLocalDoc, allowCloudDoc);

      for (let retry = 0; retry <= maxRetries; retry += 1) {
        totalAttempts += 1;
        let streamedAnyToken = false;
        try {
          const result = await this.providers.streamWithProvider({
            requestId,
            providerId: target.providerId,
            modelId: target.modelId,
            messages: request.messages,
            timeoutMs,
            onToken: (delta) => {
              streamedAnyToken = true;
              request.onToken?.(delta, attemptRoute);
            },
          });

          const latencyMs = Date.now() - startedAt;
          const usage: UsageMetrics = result.usage ?? {
            promptTokens: null,
            completionTokens: null,
            totalTokens: null,
            reportedByProvider: false,
          };

          this.recordExecution({
            route: attemptRoute,
            success: true,
            fallbackUsed: target.isFallback,
            latencyMs,
            usage,
          });
          this.core.events.emit("intelligence:completed", {
            requestId,
            providerId: target.providerId,
            modelId: target.modelId,
            latencyMs,
            success: true,
            fallbackUsed: target.isFallback,
          });
          this.core.logger.info(
            "IntelligenceEngine",
            `Executed via ${target.providerId}/${target.modelId}`,
            {
              taskCategory,
              latencyMs,
              fallbackUsed: target.isFallback,
            },
          );

          return {
            requestId,
            fullText: result.fullText,
            route: attemptRoute,
            usage,
            latencyMs,
            attempts: totalAttempts,
            fallbackUsed: target.isFallback,
            stopped: false,
          };
        } catch (err) {
          lastError = err;
          const isAbort =
            err instanceof Error &&
            (err.name === "AbortError" || /\baborted\b/i.test(err.message)) &&
            !/timed out/i.test(err.message);
          if (isAbort) {
            throw err;
          }
          if (streamedAnyToken || !isTransientError(err) || retry === maxRetries) {
            break;
          }
          await sleep(180 * Math.pow(2, retry));
        }
      }
    }

    const latencyMs = Date.now() - startedAt;
    const errorMsg =
      lastError instanceof Error ? redactSensitiveText(lastError.message) : "AI request failed.";
    this.recordExecution({
      route: initialRoute,
      success: false,
      fallbackUsed: candidateTargets.length > 1,
      latencyMs,
      error: errorMsg,
    });
    this.core.logger.error("IntelligenceEngine", errorMsg, {
      taskCategory,
      providerId: initialRoute.providerId,
    });
    throw lastError instanceof Error ? lastError : new Error(errorMsg);
  }
}
