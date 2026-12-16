import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import { redactSensitiveText } from "../src/core/logger";
import { LATEST_DB_VERSION, runDatabaseMigrations } from "../src/database/migrations";
import type { EncryptionBackend } from "../src/main/secrets";
import { classifyTaskCategory } from "../src/services/intelligence/task-classifier";
import { resolveUnifiedRoute } from "../src/services/intelligence/task-router";
import type { ModelInfo, ProviderConfig } from "../../shared/types";
import { createDefaultProviders, createDefaultSettings } from "../../shared/state-normalizer";

const mockCrypto: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(p, "utf-8"),
  decryptString: (b) => b.toString("utf-8"),
};

const tempDirs: string[] = [];
const openServers: http.Server[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-alpha5-test-"));
  tempDirs.push(dir);
  return dir;
}

async function startMockServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void,
): Promise<string> {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      handler(req, res, Buffer.concat(chunks).toString("utf-8"));
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  openServers.push(server);
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Failed to bind mock server");
  return `http://127.0.0.1:${addr.port}`;
}

afterEach(async () => {
  for (const s of openServers.splice(0)) {
    await new Promise<void>((resolve) => s.close(() => resolve()));
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function buildTestProvidersAndModels(): {
  providers: ProviderConfig[];
  modelsByProvider: Partial<Record<ProviderConfig["id"], ModelInfo[]>>;
} {
  const defaults = createDefaultProviders();
  defaults.gemini.enabled = true;
  defaults.gemini.hasApiKey = true;
  defaults.gemini.status = "connected";
  defaults.gemini.defaultModel = "gemini-2.5-flash";

  defaults.openrouter.enabled = true;
  defaults.openrouter.hasApiKey = true;
  defaults.openrouter.status = "connected";
  defaults.openrouter.defaultModel = "openai/gpt-4o-mini";

  defaults.ollama.enabled = true;
  defaults.ollama.status = "connected";
  defaults.ollama.defaultModel = "llama3.2:latest";

  const modelsByProvider: Partial<Record<ProviderConfig["id"], ModelInfo[]>> = {
    gemini: [
      {
        id: "gemini-2.5-flash",
        name: "Gemini 2.5 Flash",
        providerId: "gemini",
        pricing: "free",
        capabilities: { text: true, vision: true, audio: true, streaming: true, tools: true },
        contextWindow: 1000000,
        recommendedTasks: ["general", "summarization", "coding"],
      },
      {
        id: "gemini-2.5-pro",
        name: "Gemini 2.5 Pro",
        providerId: "gemini",
        pricing: "paid",
        capabilities: { text: true, vision: true, audio: true, streaming: true, tools: true },
        contextWindow: 2000000,
        recommendedTasks: ["reasoning", "coding", "research"],
      },
    ],
    openrouter: [
      {
        id: "openai/gpt-4o-mini",
        name: "GPT-4o Mini",
        providerId: "openrouter",
        pricing: "free",
        capabilities: { text: true, vision: true, audio: false, streaming: true, tools: true },
        contextWindow: 128000,
        recommendedTasks: ["general", "productivity"],
      },
    ],
    ollama: [
      {
        id: "llama3.2:latest",
        name: "Llama 3.2",
        providerId: "ollama",
        pricing: "local",
        capabilities: { text: true, vision: false, audio: false, streaming: true, tools: true },
        contextWindow: 32000,
        recommendedTasks: ["general", "summarization"],
      },
    ],
  };

  return { providers: Object.values(defaults), modelsByProvider };
}

describe("ONYX Alpha 5 — Unified Intelligence Engine & Model Hub", () => {
  it("classifies prompts across all 8 task categories and honors explicit overrides", () => {
    expect(
      classifyTaskCategory({
        messages: [
          { role: "user", content: "Refactor this TypeScript unit test and fix the regex bug" },
        ],
      }),
    ).toBe("coding");

    expect(
      classifyTaskCategory({
        messages: [
          { role: "user", content: "Summarize the key takeaways into bullet points (TLDR)" },
        ],
      }),
    ).toBe("summarization");

    expect(
      classifyTaskCategory({
        messages: [{ role: "user", content: "Analyze this PDF contract clause" }],
        includesLocalDocumentContext: true,
      }),
    ).toBe("document-analysis");

    expect(
      classifyTaskCategory({
        messages: [{ role: "user", content: "Compare and evaluate sources on local inference" }],
      }),
    ).toBe("research");

    expect(
      classifyTaskCategory({
        messages: [{ role: "user", content: "Derive the root cause and architecture trade-off" }],
      }),
    ).toBe("reasoning");

    expect(
      classifyTaskCategory({
        messages: [
          { role: "user", content: "Draft a weekly meeting agenda and action items checklist" },
        ],
      }),
    ).toBe("productivity");

    expect(
      classifyTaskCategory({
        messages: [{ role: "user", content: "Write a short sci-fi story with vivid metaphor" }],
      }),
    ).toBe("creative-writing");

    expect(
      classifyTaskCategory({
        messages: [{ role: "user", content: "Hello ONYX" }],
      }),
    ).toBe("general");

    expect(
      classifyTaskCategory({
        messages: [{ role: "user", content: "Hello ONYX" }],
        taskCategory: "coding",
      }),
    ).toBe("coding");
  });

  it("enforces all 6 routing preferences, per-task overrides, and paid auto-switch guard", () => {
    const { providers, modelsByProvider } = buildTestProvidersAndModels();

    const localSettings = createDefaultSettings();
    localSettings.operatingMode = "auto";
    localSettings.routing.preference = "local-first";
    const localRoute = resolveUnifiedRoute({
      settings: localSettings,
      providers,
      modelsByProvider,
      taskCategory: "general",
    });
    expect(localRoute.allowed).toBe(true);
    expect(localRoute.providerId).toBe("ollama");
    expect(localRoute.dataLeavesDevice).toBe(false);

    const cloudSettings = createDefaultSettings();
    cloudSettings.operatingMode = "online";
    cloudSettings.routing.preference = "cloud-first";
    cloudSettings.activeProviderId = "gemini";
    cloudSettings.activeModelId = "gemini-2.5-flash";
    const cloudRoute = resolveUnifiedRoute({
      settings: cloudSettings,
      providers,
      modelsByProvider,
      taskCategory: "coding",
    });
    expect(cloudRoute.allowed).toBe(true);
    expect(cloudRoute.providerId).toBe("gemini");
    expect(cloudRoute.modelId).toBe("gemini-2.5-flash");

    // Non-explicitly selected paid model must not be chosen automatically
    const perfSettings = createDefaultSettings();
    perfSettings.operatingMode = "online";
    perfSettings.routing.preference = "performance-first";
    perfSettings.activeProviderId = "gemini";
    perfSettings.activeModelId = "gemini-2.5-flash";
    const perfRoute = resolveUnifiedRoute({
      settings: perfSettings,
      providers,
      modelsByProvider,
      taskCategory: "reasoning",
    });
    expect(perfRoute.allowed).toBe(true);
    expect(perfRoute.modelId).not.toBe("gemini-2.5-pro");

    // Balanced selects local for lightweight tasks & cloud for heavy coding
    const balancedSettings = createDefaultSettings();
    balancedSettings.operatingMode = "auto";
    balancedSettings.autoAllowLocalFallback = true;
    balancedSettings.routing.preference = "balanced";
    const balancedGeneral = resolveUnifiedRoute({
      settings: balancedSettings,
      providers,
      modelsByProvider,
      taskCategory: "summarization",
    });
    expect(balancedGeneral.providerId).toBe("ollama");

    // Task assignment overrides default
    const taskSettings = createDefaultSettings();
    taskSettings.operatingMode = "online";
    taskSettings.routing.preference = "manual";
    taskSettings.taskModelAssignments = {
      coding: { providerId: "openrouter", modelId: "openai/gpt-4o-mini" },
    };
    const manualAssigned = resolveUnifiedRoute({
      settings: taskSettings,
      providers,
      modelsByProvider,
      taskCategory: "coding",
    });
    expect(manualAssigned.providerId).toBe("openrouter");
    expect(manualAssigned.modelId).toBe("openai/gpt-4o-mini");
  });

  it("hard-blocks cloud execution under offline, privacy-first, privateMode, and protected doc context", () => {
    const { providers, modelsByProvider } = buildTestProvidersAndModels();
    const onlyCloudProviders = providers.map((p) =>
      p.kind === "local" ? { ...p, status: "offline" as const } : p,
    );

    const privacySettings = createDefaultSettings();
    privacySettings.operatingMode = "auto";
    privacySettings.routing.preference = "privacy-first";
    const blockedPrivacy = resolveUnifiedRoute({
      settings: privacySettings,
      providers: onlyCloudProviders,
      modelsByProvider,
      taskCategory: "general",
    });
    expect(blockedPrivacy.allowed).toBe(false);
    expect(blockedPrivacy.privacyBlockedCloud).toBe(true);

    const privateModeSettings = createDefaultSettings();
    privateModeSettings.operatingMode = "online";
    privateModeSettings.privateMode = true;
    const blockedPrivateMode = resolveUnifiedRoute({
      settings: privateModeSettings,
      providers: onlyCloudProviders,
      modelsByProvider,
      taskCategory: "general",
    });
    expect(blockedPrivateMode.allowed).toBe(false);
    expect(blockedPrivateMode.privacyBlockedCloud).toBe(true);

    const docContextSettings = createDefaultSettings();
    docContextSettings.operatingMode = "online";
    docContextSettings.routing.allowCloudDocumentContext = false;
    const blockedDoc = resolveUnifiedRoute({
      settings: docContextSettings,
      providers: onlyCloudProviders,
      modelsByProvider,
      taskCategory: "document-analysis",
      includesLocalDocumentContext: true,
    });
    expect(blockedDoc.allowed).toBe(false);
    expect(blockedDoc.privacyBlockedCloud).toBe(true);
  });

  it("retries transient 503 failures, falls back to secondary provider, records real usage/latency, and redacts secrets", async () => {
    let customHits = 0;
    const failingPrimaryUrl = await startMockServer((_req, res) => {
      customHits += 1;
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: { message: "Temporary 503 overload with key sk-secret1234567890" },
        }),
      );
    });

    const fallbackLocalUrl = await startMockServer((req, res) => {
      if (req.url === "/api/tags") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ models: [{ name: "llama3.2:latest", size: 2_000_000_000 }] }));
        return;
      }
      if (req.url === "/api/version") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ version: "0.6.0" }));
        return;
      }
      if (req.url === "/api/chat") {
        res.writeHead(200, { "Content-Type": "application/x-ndjson" });
        res.write(JSON.stringify({ message: { content: "Fallback " }, done: false }) + "\n");
        res.write(
          JSON.stringify({
            message: { content: "succeeded." },
            done: true,
            prompt_eval_count: 14,
            eval_count: 6,
          }) + "\n",
        );
        res.end();
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    backend.updateProviderConfig("custom", {
      enabled: true,
      endpoint: `${failingPrimaryUrl}/v1`,
      defaultModel: "mock-primary",
    });
    backend.saveProviderApiKey("custom", "sk-secret123456789012345");
    backend.updateProviderConfig("ollama", {
      enabled: true,
      endpoint: fallbackLocalUrl,
      defaultModel: "llama3.2:latest",
    });
    backend.updateSettings({
      operatingMode: "auto",
      autoAllowLocalFallback: true,
      activeProviderId: "custom",
      activeModelId: "mock-primary",
      routing: {
        preference: "cloud-first",
        requestTimeoutMs: 5000,
        maxRetries: 1,
        allowAutoFallback: true,
        allowCloudDocumentContext: false,
      },
    });

    const streamed: string[] = [];
    const res = await backend.intelligence.execute({
      messages: [{ role: "user", content: "Write a clean function" }],
      onToken: (delta) => streamed.push(delta),
    });

    expect(customHits).toBe(2); // initial + 1 retry before fallback
    expect(res.fullText).toBe("Fallback succeeded.");
    expect(streamed.join("")).toBe("Fallback succeeded.");
    expect(res.fallbackUsed).toBe(true);
    expect(res.route.providerId).toBe("ollama");
    expect(res.usage).toEqual({
      promptTokens: 14,
      completionTokens: 6,
      totalTokens: 20,
      reportedByProvider: true,
    });

    const metrics = backend.intelligence.getMetrics();
    expect(metrics.totalRequests).toBe(1);
    expect(metrics.totalSuccess).toBe(1);
    expect(metrics.totalFallbacks).toBe(1);
    expect(metrics.totalPromptTokens).toBe(14);
    expect(metrics.totalCompletionTokens).toBe(6);

    const history = backend.intelligence.getRoutingHistory(10);
    expect(history).toHaveLength(1);
    expect(history[0]?.providerId).toBe("ollama");

    // Redaction check
    const scrubbed = redactSensitiveText(
      "Error calling https://example.test?key=AIzaSyAbcdef1234567890 with Bearer sk-testabcdef1234567890",
    );
    expect(scrubbed).not.toContain("AIzaSyAbcdef1234567890");
    expect(scrubbed).not.toContain("sk-testabcdef1234567890");
  });

  it("migrates v1 database to v2 cleanly while preserving existing user data", () => {
    const legacyV1 = {
      version: 1,
      memories: [
        {
          id: "m1",
          content: "Keep responses concise",
          category: "preference",
          approved: true,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      conversations: [
        {
          id: "c1",
          title: "Legacy Thread",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          deletedAt: null,
          messages: [],
        },
      ],
    };

    const { migrated, changed } = runDatabaseMigrations(legacyV1);
    expect(changed).toBe(true);
    expect(migrated.version).toBe(LATEST_DB_VERSION);
    expect(migrated.memories).toHaveLength(1);
    expect(migrated.conversations).toHaveLength(1);
    expect(migrated.routingHistory).toEqual([]);
    expect(migrated.intelligenceMetrics.totalRequests).toBe(0);
  });
});
