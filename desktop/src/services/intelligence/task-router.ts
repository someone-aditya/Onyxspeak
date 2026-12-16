import {
  isCloudProvider,
  isLocalProvider,
  isLoopbackEndpoint,
} from "../../../../shared/mode-router";
import type {
  AppSettings,
  CapabilityKey,
  HardwareEstimate,
  ModelCompatibilityTier,
  ModelInfo,
  OperatingMode,
  ProviderConfig,
  ProviderId,
  RoutingAlternative,
  RoutingDecision,
  RoutingPreference,
  TaskCategory,
} from "../../../../shared/types";

export interface UnifiedRouteInput {
  settings: AppSettings;
  providers: ProviderConfig[];
  modelsByProvider: Partial<Record<ProviderId, ModelInfo[]>>;
  taskCategory: TaskCategory;
  routingPreference?: RoutingPreference;
  overrideProviderId?: ProviderId;
  overrideModelId?: string;
  requiredCapabilities?: CapabilityKey[];
  minContextWindow?: number;
  includesLocalDocumentContext?: boolean;
  allowCloudDocumentContext?: boolean;
  learningAdjustments?: Record<string, number>;
  hardwareFits?: Record<string, ModelCompatibilityTier>;
}

interface Candidate {
  provider: ProviderConfig;
  model: ModelInfo;
  score: number;
  reasons: string[];
  explicitlySelected: boolean;
  learningAdjustment?: number;
  hardwareTier?: ModelCompatibilityTier;
}

function defaultModelInfo(provider: ProviderConfig, modelId: string): ModelInfo {
  return {
    id: modelId,
    name: modelId,
    providerId: provider.id,
    pricing: provider.kind === "local" ? "local" : "unknown",
    capabilities: { text: true, vision: false, audio: false, streaming: true, tools: true },
  };
}

function isProviderOperational(
  provider: ProviderConfig,
  requireLoopback: boolean,
): { ok: boolean; reason?: string } {
  if (!provider.enabled) {
    return { ok: false, reason: `${provider.name} is disabled.` };
  }
  if (provider.kind === "local") {
    if (requireLoopback && !isLoopbackEndpoint(provider.endpoint)) {
      return {
        ok: false,
        reason: `${provider.name} endpoint (${provider.endpoint}) is non-loopback.`,
      };
    }
    if (provider.status !== "connected") {
      return {
        ok: false,
        reason: provider.statusMessage || `${provider.name} runtime is offline.`,
      };
    }
    return { ok: true };
  }
  if (!provider.hasApiKey) {
    return { ok: false, reason: `${provider.name} has no API key configured.` };
  }
  if (provider.status === "error") {
    return { ok: false, reason: provider.statusMessage || `${provider.name} reported an error.` };
  }
  return { ok: true };
}

function checkModelCapabilities(model: ModelInfo, required: CapabilityKey[]): boolean {
  return required.every((cap) => model.capabilities[cap]);
}

function hardwareTierScoreDelta(
  tier: ModelCompatibilityTier | undefined,
  isLocal: boolean,
): number {
  if (!isLocal || !tier) return 0;
  switch (tier) {
    case "Excellent Fit":
      return 12;
    case "Good Fit":
      return 6;
    case "Limited Fit":
      return -15;
    case "Not Recommended":
      return -48;
    default:
      return 0;
  }
}

function scoreCandidate(params: {
  provider: ProviderConfig;
  model: ModelInfo;
  preference: RoutingPreference;
  taskCategory: TaskCategory;
  isDefaultActive: boolean;
  isTaskAssigned: boolean;
  isOverride: boolean;
  isFavorite: boolean;
  learningAdjustment?: number;
  hardwareTier?: ModelCompatibilityTier;
}): { score: number; reasons: string[] } {
  let score = 50;
  const reasons: string[] = [];
  const isLocal = params.provider.kind === "local";

  if (params.isOverride) {
    score += 200;
    reasons.push("explicit request override");
  }
  if (params.isTaskAssigned) {
    score += 120;
    reasons.push(`assigned for ${params.taskCategory}`);
  }
  if (params.isDefaultActive) {
    score += params.preference === "balanced" ? 20 : 45;
    reasons.push("active default model");
  }
  if (params.isFavorite) {
    score += 15;
    reasons.push("favorited");
  }

  switch (params.preference) {
    case "local-first":
    case "privacy-first":
      score += isLocal ? 90 : -100;
      reasons.push(isLocal ? "local-first priority" : "cloud deprioritized");
      break;
    case "cloud-first":
      score += !isLocal ? 85 : -25;
      reasons.push(!isLocal ? "cloud-first priority" : "local fallback");
      break;
    case "performance-first":
      if (!isLocal) score += 55;
      if (/pro|70b|72b|sonnet|opus|4o|gemini-2\.5-pro|r1|coder/i.test(params.model.id)) {
        score += 40;
        reasons.push("high-capability model tier");
      }
      if ((params.model.contextWindow ?? 0) >= 64000) {
        score += 15;
      }
      break;
    case "balanced":
      if (
        isLocal &&
        (params.taskCategory === "general" ||
          params.taskCategory === "summarization" ||
          params.taskCategory === "productivity")
      ) {
        score += 55;
        reasons.push("balanced local efficiency");
      } else if (
        !isLocal &&
        (params.taskCategory === "coding" ||
          params.taskCategory === "reasoning" ||
          params.taskCategory === "research")
      ) {
        score += 55;
        reasons.push("balanced cloud capability");
      } else {
        score += isLocal ? 20 : 25;
      }
      break;
    case "manual":
      if (!params.isOverride && !params.isTaskAssigned && !params.isDefaultActive) {
        score -= 80;
      }
      break;
  }

  if (params.model.recommendedTasks?.includes(params.taskCategory)) {
    score += 22;
    reasons.push(`suited for ${params.taskCategory}`);
  }
  if (params.model.pricing === "free" || params.model.pricing === "local") {
    score += 8;
  }

  if (
    typeof params.learningAdjustment === "number" &&
    params.learningAdjustment !== 0 &&
    params.preference !== "manual"
  ) {
    const bounded = Math.max(-25, Math.min(25, params.learningAdjustment));
    score += bounded;
    reasons.push(`adaptive ${bounded > 0 ? "+" : ""}${bounded}`);
  }

  const hwDelta = hardwareTierScoreDelta(params.hardwareTier, isLocal);
  if (hwDelta !== 0) {
    score += hwDelta;
    reasons.push(`hw:${params.hardwareTier}`);
  }

  return { score, reasons };
}

export function resolveUnifiedRoute(input: UnifiedRouteInput): RoutingDecision {
  const operatingMode: OperatingMode = input.settings.operatingMode;
  const preference: RoutingPreference =
    input.routingPreference ?? input.settings.routing?.preference ?? "balanced";
  const requiredCaps: CapabilityKey[] = input.requiredCapabilities ?? ["text"];
  const minContext = input.minContextWindow ?? 0;

  const docContextCloudBlocked =
    Boolean(input.includesLocalDocumentContext) &&
    !(
      input.allowCloudDocumentContext ??
      input.settings.routing?.allowCloudDocumentContext ??
      false
    );

  const privacyBlockedCloud =
    operatingMode === "offline" ||
    preference === "privacy-first" ||
    input.settings.privateMode ||
    docContextCloudBlocked;

  const taskAssignment = input.settings.taskModelAssignments?.[input.taskCategory];
  const favorites = new Set(input.settings.favoriteModelKeys ?? []);

  const candidates: Candidate[] = [];
  const rejectedAlternatives: RoutingAlternative[] = [];

  for (const provider of input.providers) {
    const isCloud = isCloudProvider(provider.id);

    if (privacyBlockedCloud && isCloud) {
      rejectedAlternatives.push({
        providerId: provider.id,
        modelId: provider.defaultModel || "cloud-model",
        kind: provider.kind,
        score: -999,
        eligible: false,
        reason:
          operatingMode === "offline"
            ? "Blocked by Offline Mode."
            : docContextCloudBlocked
              ? "Blocked: local document context requires local-only execution."
              : input.settings.privateMode
                ? "Blocked by Private Mode."
                : "Blocked by Privacy-First routing.",
      });
      continue;
    }

    if (
      operatingMode === "auto" &&
      !input.settings.autoAllowLocalFallback &&
      isLocalProvider(provider.id) &&
      input.overrideProviderId !== provider.id &&
      input.settings.activeProviderId !== provider.id &&
      taskAssignment?.providerId !== provider.id &&
      preference !== "local-first" &&
      preference !== "privacy-first" &&
      preference !== "balanced"
    ) {
      rejectedAlternatives.push({
        providerId: provider.id,
        modelId: provider.defaultModel || "local-model",
        kind: provider.kind,
        score: -500,
        eligible: false,
        reason: "Auto local fallback is disabled.",
      });
      continue;
    }

    const op = isProviderOperational(provider, isLocalProvider(provider.id));
    if (!op.ok) {
      rejectedAlternatives.push({
        providerId: provider.id,
        modelId: provider.defaultModel || "unset",
        kind: provider.kind,
        score: -100,
        eligible: false,
        reason: op.reason ?? "Provider unavailable.",
      });
      continue;
    }

    const cached = input.modelsByProvider[provider.id] ?? [];
    const modelMap = new Map<string, ModelInfo>();
    for (const m of cached) modelMap.set(m.id, m);

    if (provider.defaultModel && !modelMap.has(provider.defaultModel)) {
      modelMap.set(provider.defaultModel, defaultModelInfo(provider, provider.defaultModel));
    }
    if (
      input.overrideProviderId === provider.id &&
      input.overrideModelId &&
      !modelMap.has(input.overrideModelId)
    ) {
      modelMap.set(input.overrideModelId, defaultModelInfo(provider, input.overrideModelId));
    }
    if (
      input.settings.activeProviderId === provider.id &&
      input.settings.activeModelId &&
      !modelMap.has(input.settings.activeModelId)
    ) {
      modelMap.set(
        input.settings.activeModelId,
        defaultModelInfo(provider, input.settings.activeModelId),
      );
    }
    if (taskAssignment?.providerId === provider.id && !modelMap.has(taskAssignment.modelId)) {
      modelMap.set(taskAssignment.modelId, defaultModelInfo(provider, taskAssignment.modelId));
    }

    for (const model of modelMap.values()) {
      const isOverride =
        input.overrideProviderId === provider.id &&
        (!input.overrideModelId || input.overrideModelId === model.id);
      const isDefaultActive =
        input.settings.activeProviderId === provider.id &&
        input.settings.activeModelId === model.id;
      const isTaskAssigned =
        taskAssignment?.providerId === provider.id && taskAssignment.modelId === model.id;
      const explicitlySelected = isOverride || isDefaultActive || isTaskAssigned;

      // Never silently auto-switch to paid cloud models not explicitly chosen
      if (model.pricing === "paid" && !explicitlySelected) {
        continue;
      }

      if (!checkModelCapabilities(model, requiredCaps)) {
        continue;
      }
      if (minContext > 0 && model.contextWindow && model.contextWindow < minContext) {
        continue;
      }
      if (preference === "manual" && !explicitlySelected) {
        continue;
      }

      const modelKey = `${provider.id}:${model.id}`;
      const learningAdj =
        input.learningAdjustments?.[`${modelKey}:${input.taskCategory}`] ??
        input.learningAdjustments?.[modelKey];
      const hwTier = input.hardwareFits?.[modelKey];

      const { score, reasons } = scoreCandidate({
        provider,
        model,
        preference,
        taskCategory: input.taskCategory,
        isDefaultActive,
        isTaskAssigned,
        isOverride,
        isFavorite: favorites.has(modelKey),
        ...(learningAdj !== undefined ? { learningAdjustment: learningAdj } : {}),
        ...(hwTier !== undefined ? { hardwareTier: hwTier } : {}),
      });

      candidates.push({
        provider,
        model,
        score,
        reasons,
        explicitlySelected,
        ...(learningAdj !== undefined ? { learningAdjustment: learningAdj } : {}),
        ...(hwTier !== undefined ? { hardwareTier: hwTier } : {}),
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const chosen = candidates[0];
  if (!chosen) {
    const reason = privacyBlockedCloud
      ? docContextCloudBlocked
        ? "Privacy boundary: local document context cannot leave device when cloud document sharing is disabled, and no local model is running."
        : "Privacy/Offline boundary blocked cloud providers and no local Ollama/LM Studio model is ready."
      : operatingMode === "online"
        ? "Online Mode found no configured cloud provider matching the required capabilities."
        : "No ready AI provider or model matched this request. Configure a provider key or start Ollama / LM Studio.";

    return {
      allowed: false,
      taskCategory: input.taskCategory,
      routingPreference: preference,
      operatingMode,
      providerId: null,
      modelId: null,
      providerKind: null,
      dataLeavesDevice: false,
      usedFallback: false,
      reason,
      alternatives: rejectedAlternatives.slice(0, 6),
      hardwareEstimate: null,
      privacyBlockedCloud,
    };
  }

  const usedFallback =
    Boolean(input.overrideProviderId && chosen.provider.id !== input.overrideProviderId) ||
    (!input.overrideProviderId &&
      chosen.provider.id !== input.settings.activeProviderId &&
      !taskAssignment);

  const alternatives: RoutingAlternative[] = [
    ...candidates.slice(1, 5).map((c) => ({
      providerId: c.provider.id,
      modelId: c.model.id,
      kind: c.provider.kind,
      score: c.score,
      eligible: true,
      reason: c.reasons.join(", ") || "eligible candidate",
      ...(c.learningAdjustment !== undefined ? { learningAdjustment: c.learningAdjustment } : {}),
      ...(c.hardwareTier !== undefined ? { hardwareTier: c.hardwareTier } : {}),
    })),
    ...rejectedAlternatives.slice(0, 4),
  ];

  const hardwareEstimate: HardwareEstimate | null = chosen.model.hardwareEstimate ?? null;
  const reasonParts = [
    `Selected ${chosen.provider.name} (${chosen.model.id})`,
    `task=${input.taskCategory}`,
    `strategy=${preference}`,
  ];
  if (chosen.reasons.length > 0) {
    reasonParts.push(chosen.reasons.slice(0, 2).join(", "));
  }
  if (privacyBlockedCloud) {
    reasonParts.push("cloud blocked locally");
  }

  return {
    allowed: true,
    taskCategory: input.taskCategory,
    routingPreference: preference,
    operatingMode,
    providerId: chosen.provider.id,
    modelId: chosen.model.id,
    providerKind: chosen.provider.kind,
    dataLeavesDevice: chosen.provider.kind === "cloud",
    usedFallback,
    reason: reasonParts.join(" · "),
    alternatives,
    hardwareEstimate,
    privacyBlockedCloud,
  };
}
