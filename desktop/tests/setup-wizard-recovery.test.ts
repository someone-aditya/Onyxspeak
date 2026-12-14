import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeDesktopAppState, normalizeLocalRuntimes } from "../../shared/state-normalizer";
import { OnyxBackend } from "../src/backend/onyx-backend";
import type { EncryptionBackend } from "../src/main/secrets";
import type { DesktopAppState } from "../src/renderer/types";
import { SetupWizard } from "../src/renderer/views/SetupWizard";

const DESKTOP_ROOT = path.resolve(import.meta.dirname, "..");

const fakeEncryption: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plainText: string) => Buffer.from(`enc:${plainText}`, "utf8"),
  decryptString: (encrypted: Buffer) => encrypted.toString("utf8").replace(/^enc:/, ""),
};

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-wizard-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function renderSetupWizardMarkup(stateInput: unknown, localRuntimesInput: unknown = null): string {
  const noopAsync = async () => {};
  return renderToStaticMarkup(
    React.createElement(SetupWizard, {
      state: stateInput as DesktopAppState,
      localRuntimes: localRuntimesInput as DesktopAppState extends never
        ? never
        : Parameters<typeof SetupWizard>[0]["localRuntimes"],
      onUpdateSettings: noopAsync,
      onSaveApiKey: async () => ({ ok: true }),
      onTestProvider: async () => ({ ok: true, message: "OK", latencyMs: 1 }),
      onProbeLocalRuntimes: noopAsync,
      onOpenExternalUrl: noopAsync,
      onComplete: noopAsync,
      onSkip: noopAsync,
    }),
  );
}

describe("ONYX Alpha 3 Setup Wizard & provider state recovery", () => {
  it("prevents the original alpha.2 cachedModels['ollama'] TypeError and returns complete state after Offline Mode selection", () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, fakeEncryption);

    // Exact alpha.2 failure scenario: SetupWizard clicks Offline Mode -> updateSettings
    const updatedState = backend.updateSettings({
      operatingMode: "offline",
      activeProviderId: "ollama",
    });

    expect(updatedState.settings.operatingMode).toBe("offline");
    expect(updatedState.settings.activeProviderId).toBe("ollama");
    expect(updatedState.providers.ollama).toBeDefined();
    expect(updatedState.providers.ollama.id).toBe("ollama");
    expect(Array.isArray(updatedState.cachedModels.ollama)).toBe(true);
    expect(updatedState.vaultStatus).toBeDefined();

    // Simulate pre-fix raw DB payload (cachedModels and vaultStatus omitted) being passed to SetupWizard
    const rawWithoutCachedModels = {
      settings: {
        operatingMode: "offline",
        activeProviderId: "ollama",
        activeModelId: "llama3.2:3b",
      },
      providers: {},
    };
    const normalized = normalizeDesktopAppState(rawWithoutCachedModels);
    expect(Array.isArray(normalized.cachedModels.ollama)).toBe(true);
    expect(normalized.providers.ollama.endpoint).toBe("http://127.0.0.1:11434");

    const html = renderSetupWizardMarkup(rawWithoutCachedModels, null);
    expect(html).toContain("ONYX SETUP");
    expect(html).toContain("Beyond Commands. Beyond Ordinary.");
  });

  it("initializes complete provider defaults on a brand-new install with no existing database", () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, fakeEncryption);
    const state = backend.getState();

    expect(state.settings.onboardingCompleted).toBe(false);
    expect(Object.keys(state.providers)).toEqual([
      "gemini",
      "openrouter",
      "custom",
      "ollama",
      "lmstudio",
    ]);
    expect(Object.keys(state.cachedModels)).toEqual([
      "gemini",
      "openrouter",
      "custom",
      "ollama",
      "lmstudio",
    ]);
    expect(state.providers.ollama.kind).toBe("local");
    expect(state.providers.gemini.kind).toBe("cloud");
    expect(state.vaultStatus.encryptionAvailable).toBe(true);

    const html = renderSetupWizardMarkup(state, null);
    expect(html).toContain("ONYX SETUP");
  });

  it("recovers safely from empty, partial, and corrupted settings files on startup", () => {
    const cases: Array<{ name: string; rawContent: string }> = [
      { name: "empty string", rawContent: "" },
      { name: "empty json object", rawContent: "{}" },
      { name: "invalid json", rawContent: "{ broken json" },
      {
        name: "null providers and missing ollama",
        rawContent: JSON.stringify({
          schemaVersion: 1,
          settings: {
            operatingMode: "offline",
            activeProviderId: "ollama",
            voice: null,
            profiles: [],
          },
          providers: null,
        }),
      },
      {
        name: "partial ollama provider and invalid activeProviderId",
        rawContent: JSON.stringify({
          schemaVersion: 1,
          settings: {
            activeProviderId: "deleted-provider",
            onboardingCompleted: false,
          },
          providers: {
            ollama: {
              endpoint: "",
              defaultModel: "qwen2.5:14b",
            },
          },
        }),
      },
    ];

    for (const testCase of cases) {
      const dir = makeTempDir();
      fs.writeFileSync(path.join(dir, "onyx-db.json"), testCase.rawContent, "utf8");

      const backend = new OnyxBackend(dir, fakeEncryption);
      const state = backend.getState();

      expect(state.providers.ollama, testCase.name).toBeDefined();
      expect(state.providers.ollama.endpoint, testCase.name).toMatch(/^http:\/\/127\.0\.0\.1/);
      expect(state.providers.gemini, testCase.name).toBeDefined();
      expect(state.settings.profiles.length, testCase.name).toBeGreaterThan(0);
      expect(state.cachedModels.ollama, testCase.name).toEqual([]);

      const html = renderSetupWizardMarkup(state, null);
      expect(html, testCase.name).toContain("ONYX SETUP");
    }
  });

  it("migrates legacy DB settings while preserving existing Gemini, Ollama, and custom provider configurations", () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, "onyx-db.json"),
      JSON.stringify({
        schemaVersion: 1,
        settings: {
          onboardingCompleted: false,
          operatingMode: "online",
          activeProviderId: "gemini",
          activeModelId: "gemini-2.5-pro",
        },
        providers: {
          gemini: {
            id: "gemini",
            defaultModel: "gemini-2.5-pro",
            status: "connected",
          },
          ollama: {
            id: "ollama",
            endpoint: "http://127.0.0.1:22434",
            defaultModel: "qwen2.5:7b",
          },
          custom: {
            id: "custom",
            endpoint: "https://llm.internal.example/v1",
            defaultModel: "my-custom-model",
          },
        },
      }),
      "utf8",
    );

    const backend = new OnyxBackend(dir, fakeEncryption);
    const state = backend.getState();

    expect(state.settings.activeProviderId).toBe("gemini");
    expect(state.settings.activeModelId).toBe("gemini-2.5-pro");
    expect(state.providers.gemini.defaultModel).toBe("gemini-2.5-pro");
    expect(state.providers.ollama.endpoint).toBe("http://127.0.0.1:22434");
    expect(state.providers.ollama.defaultModel).toBe("qwen2.5:7b");
    expect(state.providers.custom.endpoint).toBe("https://llm.internal.example/v1");
    expect(state.providers.custom.defaultModel).toBe("my-custom-model");
    expect(state.providers.openrouter.id).toBe("openrouter");
    expect(state.providers.lmstudio.id).toBe("lmstudio");
  });

  it("persists completed setup wizard configuration cleanly across restarts", () => {
    const dir = makeTempDir();
    const firstBoot = new OnyxBackend(dir, fakeEncryption);
    firstBoot.updateProviderConfig("ollama", { defaultModel: "llama3.2:3b" });
    firstBoot.updateSettings({
      operatingMode: "offline",
      activeProviderId: "ollama",
      activeModelId: "llama3.2:3b",
      onboardingCompleted: true,
    });

    // Simulate closing and relaunching desktop app
    const secondBoot = new OnyxBackend(dir, fakeEncryption);
    const restartedState = secondBoot.getState();

    expect(restartedState.settings.onboardingCompleted).toBe(true);
    expect(restartedState.settings.operatingMode).toBe("offline");
    expect(restartedState.settings.activeProviderId).toBe("ollama");
    expect(restartedState.settings.activeModelId).toBe("llama3.2:3b");
    expect(restartedState.providers.ollama.defaultModel).toBe("llama3.2:3b");
    expect(restartedState.cachedModels.ollama).toEqual([]);
  });

  it("returns full state from resetSettings/updateProviderConfig and preserves preload sandbox safety", () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, fakeEncryption);

    const updatedProvider = backend.updateProviderConfig("ollama", {
      endpoint: "http://127.0.0.1:11435",
    });
    expect(updatedProvider.providers.ollama.endpoint).toBe("http://127.0.0.1:11435");
    expect(updatedProvider.cachedModels.ollama).toBeDefined();
    expect(updatedProvider.vaultStatus).toBeDefined();

    const resetState = backend.resetSettings();
    expect(resetState.settings.onboardingCompleted).toBe(false);
    expect(resetState.providers.ollama).toBeDefined();
    expect(resetState.cachedModels.ollama).toBeDefined();
    expect(resetState.vaultStatus).toBeDefined();

    const preloadSource = fs.readFileSync(path.join(DESKTOP_ROOT, "src/preload/index.ts"), "utf8");
    expect(preloadSource).toContain("assertValidStatePayload");
    expect(preloadSource).toContain("assertValidLocalRuntimesPayload");
    // sandbox: true forbids importing relative local modules in preload
    expect(preloadSource).not.toMatch(/from\s+["']\.\.?\//);
  });

  it("normalizes partial runtime diagnostics and renders SetupWizard safely with incomplete inputs", () => {
    const normalizedRuntimes = normalizeLocalRuntimes({
      lmstudio: { connected: true, models: [] },
    });
    expect(normalizedRuntimes.ollama.connected).toBe(false);
    expect(normalizedRuntimes.ollama.endpoint).toBe("http://127.0.0.1:11434");
    expect(normalizedRuntimes.lmstudio.connected).toBe(true);

    const htmlWithIncompleteObjects = renderSetupWizardMarkup(null, { ollama: null });
    expect(htmlWithIncompleteObjects).toContain("ONYX SETUP");
  });
});
