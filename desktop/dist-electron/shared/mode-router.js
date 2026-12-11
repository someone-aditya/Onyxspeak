"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isLoopbackEndpoint = isLoopbackEndpoint;
exports.isCloudProvider = isCloudProvider;
exports.isLocalProvider = isLocalProvider;
exports.resolveAiRoute = resolveAiRoute;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
function isLoopbackEndpoint(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string")
        return false;
    try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
            return false;
        return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
    }
    catch {
        return false;
    }
}
function isCloudProvider(providerId) {
    return providerId === "gemini" || providerId === "openrouter" || providerId === "custom";
}
function isLocalProvider(providerId) {
    return providerId === "ollama" || providerId === "lmstudio";
}
function modelMatchesCapabilities(model, required) {
    if (!model || required.length === 0)
        return true;
    return required.every((cap) => model.capabilities[cap]);
}
function isProviderReady(provider, models, requireLoopback) {
    if (!provider.enabled) {
        return { ready: false, reason: `${provider.name} is disabled.` };
    }
    if (requireLoopback && !isLoopbackEndpoint(provider.endpoint)) {
        return {
            ready: false,
            reason: `Offline Mode rejected non-local endpoint (${provider.endpoint}) for ${provider.name}.`,
        };
    }
    if (provider.kind === "cloud") {
        if (!provider.hasApiKey) {
            return { ready: false, reason: `${provider.name} has no API key configured.` };
        }
        if (provider.status === "error") {
            return {
                ready: false,
                reason: provider.statusMessage || `${provider.name} reported an error.`,
            };
        }
        return { ready: true };
    }
    // Local provider (ollama / lmstudio)
    if (provider.status !== "connected") {
        return {
            ready: false,
            reason: provider.statusMessage || `${provider.name} server is not running.`,
        };
    }
    if (models.length === 0 && !provider.defaultModel) {
        return {
            ready: false,
            reason: `${provider.name} is running, but no downloaded/loaded model is available.`,
        };
    }
    return { ready: true };
}
function pickModelForProvider(provider, preferredModelId, models, required, avoidPaidAutoSwitch) {
    const candidates = models.filter((m) => modelMatchesCapabilities(m, required));
    if (preferredModelId) {
        const exact = candidates.find((m) => m.id === preferredModelId);
        if (exact)
            return exact.id;
        if (models.length === 0 && provider.kind === "cloud")
            return preferredModelId;
    }
    if (provider.defaultModel) {
        const def = candidates.find((m) => m.id === provider.defaultModel);
        if (def)
            return def.id;
        if (models.length === 0 && provider.kind === "cloud")
            return provider.defaultModel;
    }
    if (candidates.length > 0) {
        if (avoidPaidAutoSwitch) {
            const nonPaid = candidates.find((m) => m.pricing !== "paid");
            if (nonPaid)
                return nonPaid.id;
            return null;
        }
        return candidates[0]?.id ?? null;
    }
    return null;
}
/**
 * Backend-authoritative AI routing policy for Online, Offline, and Auto modes.
 * Never allows cloud requests in Offline Mode and never silently switches to paid models.
 */
function resolveAiRoute(req) {
    const required = req.requiredCapabilities ?? ["text"];
    const byId = new Map(req.providers.map((p) => [p.id, p]));
    if (req.operatingMode === "offline") {
        const preferred = byId.get(req.preferredProviderId);
        // Hard-block any cloud provider in Offline Mode
        if (preferred && isLocalProvider(preferred.id)) {
            const models = req.modelsByProvider[preferred.id] ?? [];
            const check = isProviderReady(preferred, models, true);
            if (check.ready) {
                const modelId = pickModelForProvider(preferred, req.preferredModelId, models, required, false);
                if (modelId) {
                    return {
                        allowed: true,
                        providerId: preferred.id,
                        modelId,
                        modeApplied: "offline",
                        usedFallback: false,
                        reason: `Offline Mode routed locally via ${preferred.name} (${modelId}).`,
                    };
                }
            }
        }
        // Check any local loopback provider (Ollama or LM Studio)
        const localCandidates = req.providers.filter((p) => isLocalProvider(p.id));
        const rejectionReasons = [];
        for (const local of localCandidates) {
            const models = req.modelsByProvider[local.id] ?? [];
            const check = isProviderReady(local, models, true);
            if (!check.ready) {
                if (check.reason)
                    rejectionReasons.push(check.reason);
                continue;
            }
            const modelId = pickModelForProvider(local, "", models, required, false);
            if (modelId) {
                return {
                    allowed: true,
                    providerId: local.id,
                    modelId,
                    modeApplied: "offline",
                    usedFallback: local.id !== req.preferredProviderId,
                    reason: `Offline Mode routed locally via ${local.name} (${modelId}).`,
                };
            }
        }
        return {
            allowed: false,
            providerId: null,
            modelId: null,
            modeApplied: "offline",
            usedFallback: false,
            reason: rejectionReasons[0] ??
                "Offline Mode is active and blocks all cloud providers. Start Ollama or LM Studio with a downloaded model on localhost.",
        };
    }
    if (req.operatingMode === "online") {
        const preferred = byId.get(req.preferredProviderId);
        if (preferred && isCloudProvider(preferred.id)) {
            const models = req.modelsByProvider[preferred.id] ?? [];
            const check = isProviderReady(preferred, models, false);
            if (check.ready) {
                const modelId = pickModelForProvider(preferred, req.preferredModelId, models, required, false);
                if (modelId) {
                    return {
                        allowed: true,
                        providerId: preferred.id,
                        modelId,
                        modeApplied: "online",
                        usedFallback: false,
                        reason: `Online Mode routed via ${preferred.name} (${modelId}).`,
                    };
                }
            }
            return {
                allowed: false,
                providerId: null,
                modelId: null,
                modeApplied: "online",
                usedFallback: false,
                reason: check.reason ?? `${preferred.name} is not ready in Online Mode.`,
            };
        }
        const firstCloud = req.providers.find((p) => isCloudProvider(p.id) && p.enabled && p.hasApiKey);
        if (firstCloud) {
            const models = req.modelsByProvider[firstCloud.id] ?? [];
            const check = isProviderReady(firstCloud, models, false);
            if (check.ready) {
                // Never silently switch to a paid model not explicitly chosen
                const modelId = pickModelForProvider(firstCloud, "", models, required, true);
                if (modelId) {
                    return {
                        allowed: true,
                        providerId: firstCloud.id,
                        modelId,
                        modeApplied: "online",
                        usedFallback: false,
                        reason: `Online Mode routed via configured cloud provider ${firstCloud.name} (${modelId}).`,
                    };
                }
            }
        }
        return {
            allowed: false,
            providerId: null,
            modelId: null,
            modeApplied: "online",
            usedFallback: false,
            reason: "Online Mode requires a configured cloud provider API key (Gemini, OpenRouter, or Custom API).",
        };
    }
    // Auto Mode:
    // 1. Try preferred provider if ready (cloud or local)
    const preferred = byId.get(req.preferredProviderId);
    if (preferred) {
        const models = req.modelsByProvider[preferred.id] ?? [];
        const check = isProviderReady(preferred, models, isLocalProvider(preferred.id));
        if (check.ready) {
            const modelId = pickModelForProvider(preferred, req.preferredModelId, models, required, false);
            if (modelId) {
                return {
                    allowed: true,
                    providerId: preferred.id,
                    modelId,
                    modeApplied: "auto",
                    usedFallback: false,
                    reason: `Auto Mode selected ${preferred.name} (${modelId}).`,
                };
            }
        }
    }
    // 2. Try other free/configured cloud providers only without silently switching to paid models
    for (const cloud of req.providers.filter((p) => isCloudProvider(p.id) && p.id !== req.preferredProviderId)) {
        const models = req.modelsByProvider[cloud.id] ?? [];
        const check = isProviderReady(cloud, models, false);
        if (!check.ready)
            continue;
        const modelId = pickModelForProvider(cloud, "", models, required, true);
        if (modelId) {
            return {
                allowed: true,
                providerId: cloud.id,
                modelId,
                modeApplied: "auto",
                usedFallback: true,
                reason: `Auto Mode routed to configured non-paid model on ${cloud.name} (${modelId}).`,
            };
        }
    }
    // 3. Local fallback ONLY if explicitly permitted by user (disabled by default)
    if (req.autoAllowLocalFallback) {
        for (const local of req.providers.filter((p) => isLocalProvider(p.id))) {
            const models = req.modelsByProvider[local.id] ?? [];
            const check = isProviderReady(local, models, true);
            if (!check.ready)
                continue;
            const modelId = pickModelForProvider(local, "", models, required, false);
            if (modelId) {
                return {
                    allowed: true,
                    providerId: local.id,
                    modelId,
                    modeApplied: "auto",
                    usedFallback: true,
                    reason: `Auto Mode fell back to local ${local.name} (${modelId}) as permitted.`,
                };
            }
        }
    }
    return {
        allowed: false,
        providerId: null,
        modelId: null,
        modeApplied: "auto",
        usedFallback: false,
        reason: req.autoAllowLocalFallback
            ? "Auto Mode found no reachable cloud provider or ready local model."
            : "Auto Mode found no reachable cloud provider, and automatic local fallback is disabled.",
    };
}
