import { describe, expect, it } from "vitest";
import {
  isCloudProvider,
  isLocalProvider,
  isLoopbackEndpoint,
  resolveAiRoute,
} from "../../shared/mode-router";
import type { ModelInfo, ProviderConfig, ProviderId } from "../../shared/types";

function makeProviders(
  overrides: Partial<Record<ProviderId, Partial<ProviderConfig>>> = {},
): ProviderConfig[] {
  const defaults: Record<ProviderId, ProviderConfig> = {
    gemini: {
      id: "gemini",
      name: "Google Gemini",
      kind: "cloud",
      enabled: true,
      endpoint: "https://generativelanguage.googleapis.com/v1beta",
      hasApiKey: true,
      defaultModel: "gemini-2.5-flash",
      lastTestedAt: null,
      status: "connected",
      statusMessage: "Connected",
    },
    openrouter: {
      id: "openrouter",
      name: "OpenRouter",
      kind: "cloud",
      enabled: true,
      endpoint: "https://openrouter.ai/api/v1",
      hasApiKey: true,
      defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
      lastTestedAt: null,
      status: "connected",
      statusMessage: "Connected",
    },
    custom: {
      id: "custom",
      name: "Custom OpenAI-Compatible",
      kind: "cloud",
      enabled: false,
      endpoint: "https://api.example.com/v1",
      hasApiKey: false,
      defaultModel: "",
      lastTestedAt: null,
      status: "unconfigured",
      statusMessage: "",
    },
    ollama: {
      id: "ollama",
      name: "Ollama",
      kind: "local",
      enabled: true,
      endpoint: "http://127.0.0.1:11434",
      hasApiKey: false,
      defaultModel: "llama3.2:latest",
      lastTestedAt: null,
      status: "connected",
      statusMessage: "Running",
    },
    lmstudio: {
      id: "lmstudio",
      name: "LM Studio",
      kind: "local",
      enabled: true,
      endpoint: "http://localhost:1234/v1",
      hasApiKey: false,
      defaultModel: "qwen2.5-7b-instruct",
      lastTestedAt: null,
      status: "offline",
      statusMessage: "Offline",
    },
  };

  return (Object.keys(defaults) as ProviderId[]).map((id) => ({
    ...defaults[id],
    ...(overrides[id] ?? {}),
  }));
}

const SAMPLE_MODELS: Partial<Record<ProviderId, ModelInfo[]>> = {
  gemini: [
    {
      id: "gemini-2.5-flash",
      name: "Gemini 2.5 Flash",
      providerId: "gemini",
      pricing: "free",
      capabilities: { text: true, vision: true, audio: true, streaming: true, tools: true },
    },
  ],
  openrouter: [
    {
      id: "paid-frontier-model",
      name: "Paid Frontier",
      providerId: "openrouter",
      pricing: "paid",
      capabilities: { text: true, vision: true, audio: false, streaming: true, tools: true },
    },
  ],
  ollama: [
    {
      id: "llama3.2:latest",
      name: "llama3.2:latest",
      providerId: "ollama",
      pricing: "local",
      capabilities: { text: true, vision: false, audio: false, streaming: true, tools: false },
    },
  ],
};

describe("mode-router policy", () => {
  it("validates loopback endpoints strictly", () => {
    expect(isLoopbackEndpoint("http://127.0.0.1:11434")).toBe(true);
    expect(isLoopbackEndpoint("http://localhost:1234/v1")).toBe(true);
    expect(isLoopbackEndpoint("http://[::1]:11434")).toBe(true);
    expect(isLoopbackEndpoint("https://api.openai.com/v1")).toBe(false);
    expect(isLoopbackEndpoint("http://192.168.1.40:11434")).toBe(false);
    expect(isLoopbackEndpoint("file:///etc/passwd")).toBe(false);
    expect(isCloudProvider("gemini")).toBe(true);
    expect(isLocalProvider("ollama")).toBe(true);
  });

  it("blocks all cloud providers in Offline Mode and routes only to local loopback", () => {
    const decision = resolveAiRoute({
      operatingMode: "offline",
      preferredProviderId: "gemini",
      preferredModelId: "gemini-2.5-flash",
      autoAllowLocalFallback: false,
      providers: makeProviders(),
      modelsByProvider: SAMPLE_MODELS,
    });

    expect(decision.allowed).toBe(true);
    expect(decision.providerId).toBe("ollama");
    expect(decision.modeApplied).toBe("offline");
    expect(decision.usedFallback).toBe(true);
  });

  it("rejects non-loopback local endpoints in Offline Mode", () => {
    const decision = resolveAiRoute({
      operatingMode: "offline",
      preferredProviderId: "ollama",
      preferredModelId: "llama3.2:latest",
      autoAllowLocalFallback: false,
      providers: makeProviders({
        ollama: { endpoint: "http://10.0.0.8:11434", status: "connected" },
      }),
      modelsByProvider: SAMPLE_MODELS,
    });

    expect(decision.allowed).toBe(false);
    expect(decision.providerId).toBeNull();
    expect(decision.reason.toLowerCase()).toContain("non-local");
  });

  it("does NOT silently fall back to local models in Auto Mode when autoAllowLocalFallback is false", () => {
    const decision = resolveAiRoute({
      operatingMode: "auto",
      preferredProviderId: "gemini",
      preferredModelId: "gemini-2.5-flash",
      autoAllowLocalFallback: false,
      providers: makeProviders({
        gemini: { hasApiKey: false, status: "unconfigured" },
        openrouter: { hasApiKey: false, status: "unconfigured" },
      }),
      modelsByProvider: SAMPLE_MODELS,
    });

    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain("automatic local fallback is disabled");
  });

  it("falls back to connected local model in Auto Mode ONLY when autoAllowLocalFallback is true", () => {
    const decision = resolveAiRoute({
      operatingMode: "auto",
      preferredProviderId: "gemini",
      preferredModelId: "gemini-2.5-flash",
      autoAllowLocalFallback: true,
      providers: makeProviders({
        gemini: { hasApiKey: false, status: "unconfigured" },
        openrouter: { hasApiKey: false, status: "unconfigured" },
      }),
      modelsByProvider: SAMPLE_MODELS,
    });

    expect(decision.allowed).toBe(true);
    expect(decision.providerId).toBe("ollama");
    expect(decision.usedFallback).toBe(true);
  });

  it("never silently switches to another provider's paid model in Auto Mode", () => {
    const decision = resolveAiRoute({
      operatingMode: "auto",
      preferredProviderId: "gemini",
      preferredModelId: "gemini-2.5-flash",
      autoAllowLocalFallback: false,
      providers: makeProviders({
        gemini: { hasApiKey: false, status: "unconfigured" },
        openrouter: { defaultModel: "", hasApiKey: true, status: "connected" },
      }),
      modelsByProvider: SAMPLE_MODELS,
    });

    expect(decision.allowed).toBe(false);
  });
});
