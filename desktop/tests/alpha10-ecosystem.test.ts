import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import { LATEST_DB_VERSION, runDatabaseMigrations } from "../src/database/migrations";
import type { EncryptionBackend } from "../src/main/secrets";
import { LEARNING_TRAINING_NOTICE } from "../src/services/learning/learning-engine";

const mockCrypto: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(p, "utf-8"),
  decryptString: (b) => b.toString("utf-8"),
};

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-alpha10-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("ONYX Alpha 10 — Learning, Hardware Intelligence, Activity & Health Center", () => {
  it("computes bounded adaptive routing adjustments and preserves privacy overrides over learned scores", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);

    // Record many positive signals for Gemini cloud + negative signals for local Ollama
    for (let i = 0; i < 15; i += 1) {
      backend.learningEngine.recordFeedback({
        targetType: "chat",
        targetId: `msg-cloud-${i}`,
        providerId: "gemini",
        modelId: "gemini-2.5-flash",
        taskCategory: "coding",
        rating: "positive",
      });
      backend.learningEngine.ingestRoutingDecision({
        id: `route-cloud-${i}`,
        timestamp: new Date().toISOString(),
        taskCategory: "coding",
        routingPreference: "balanced",
        operatingMode: "online",
        providerId: "gemini",
        modelId: "gemini-2.5-flash",
        success: true,
        fallbackUsed: false,
        latencyMs: 320,
        dataLeavesDevice: true,
        reason: "Cloud OK",
      });
      backend.learningEngine.recordFeedback({
        targetType: "chat",
        targetId: `msg-local-${i}`,
        providerId: "ollama",
        modelId: "qwen2.5-coder:7b",
        taskCategory: "coding",
        rating: "negative",
      });
    }

    const adj = backend.learningEngine.getAdjustmentsForCategory("coding");
    expect(adj["gemini:gemini-2.5-flash"]).toBeLessThanOrEqual(25);
    expect(adj["gemini:gemini-2.5-flash"]).toBeGreaterThan(0);
    expect(adj["ollama:qwen2.5-coder:7b"]).toBeGreaterThanOrEqual(-25);
    expect(adj["ollama:qwen2.5-coder:7b"]).toBeLessThan(0);

    const insights = backend.learningEngine.getInsights();
    expect(insights.trainingNotice).toBe(LEARNING_TRAINING_NOTICE);
    expect(insights.positiveFeedback).toBe(15);
    expect(insights.negativeFeedback).toBe(15);

    // Privacy policy enforcement check: even with positive cloud score, offline mode must keep cloud out
    backend.saveProviderApiKey("gemini", "AIzaSyTestDummyKey1234567890");
    backend.updateProviderConfig("ollama", { enabled: true, defaultModel: "qwen2.5-coder:7b" });
    backend.db.update((draft) => {
      draft.providers.ollama.status = "connected";
      draft.cachedModels.ollama = [
        {
          id: "qwen2.5-coder:7b",
          name: "qwen2.5-coder:7b",
          providerId: "ollama",
          pricing: "local",
          sizeLabel: "7B",
          capabilities: { text: true, vision: false, audio: false, streaming: true, tools: true },
          available: true,
        },
      ];
      draft.cachedModels.gemini = [
        {
          id: "gemini-2.5-flash",
          name: "Gemini 2.5 Flash",
          providerId: "gemini",
          pricing: "paid",
          sizeLabel: "Cloud",
          capabilities: { text: true, vision: true, audio: false, streaming: true, tools: true },
          available: true,
        },
      ];
    });
    backend.updateSettings({ operatingMode: "offline" });
    const offlineDecision = await backend.intelligence.previewRoute({
      messages: [{ role: "user", content: "Write TS helper" }],
      taskCategory: "coding",
    });
    expect(offlineDecision.dataLeavesDevice).toBe(false);
    expect(offlineDecision.providerId).toBe("ollama");

    backend.learningEngine.resetLearningData();
    expect(backend.learningEngine.listFeedback().length).toBe(0);
  });

  it("inspects host hardware honestly and evaluates known vs unknown model sizes cleanly", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    const hw = await backend.hardwareIntelligence.inspectHardware();

    expect(hw.cpuCores).toBeGreaterThan(0);
    expect(hw.ramTotalBytes).toBeGreaterThan(0);
    expect(typeof hw.gpuDetectionNote).toBe("string");

    backend.db.update((draft) => {
      draft.cachedModels.ollama = [
        {
          id: "llama3.2:3b",
          name: "llama3.2:3b",
          providerId: "ollama",
          pricing: "local",
          sizeLabel: "3B",
          capabilities: { text: true, vision: false, audio: false, streaming: true, tools: false },
          available: true,
        },
        {
          id: "mystery-custom-model",
          name: "mystery-custom-model",
          providerId: "ollama",
          pricing: "local",
          sizeLabel: "unknown",
          capabilities: { text: true, vision: false, audio: false, streaming: true, tools: false },
          available: true,
        },
      ];
    });

    const { estimates } = await backend.hardwareIntelligence.listAllCompatibility(true);
    const known = estimates.find((e) => e.modelId === "llama3.2:3b");
    const unknown = estimates.find((e) => e.modelId === "mystery-custom-model");

    expect(known).toBeDefined();
    expect(known?.tier).not.toBe("Insufficient Information");
    expect(unknown?.tier).toBe("Insufficient Information");
  });

  it("aggregates active work, stops all on emergencyStop, and produces secret-redacted diagnostic bundles", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);

    const wf = backend.workflowEngine.createWorkflow({
      name: "Background Audit WF",
      objective: "Test activity listing",
      steps: [{ title: "Step 1", toolId: "system-info", input: {} }],
    });
    // Mark workflow running in state to verify ActivityCenter listing + emergencyStop
    backend.db.update((draft) => {
      const target = draft.computerWorkflows.find((w) => w.id === wf.id);
      if (target) target.status = "running";
    });
    expect(
      backend.activityCenter.listActivities().some((a) => a.kind === "workflow" && a.id === wf.id),
    ).toBe(true);

    backend.emergencyStop();
    const wfAfterStop = backend.workflowEngine.listWorkflows().find((w) => w.id === wf.id);
    expect(wfAfterStop?.status).not.toBe("running");

    // Log a sensitive error and verify HealthCenter export redacts secrets completely
    backend.core.logger.error(
      "AuthCheck",
      "Failed call with AIzaSySecretTokenABC123 and sk-proj-999999999999",
    );
    const checks = await backend.healthCenter.runChecks();
    expect(checks.checks.length).toBeGreaterThanOrEqual(6);

    const reportPath = path.join(dir, "diagnostics.json");
    const report = await backend.healthCenter.generateDiagnosticReport("1.0.0-beta.1");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf-8");
    expect(report.modules.length).toBeGreaterThanOrEqual(8);
    const serialized = fs.readFileSync(reportPath, "utf-8");
    expect(serialized).not.toContain("AIzaSySecretTokenABC123");
    expect(serialized).not.toContain("sk-proj-999999999999");
  });

  it("migrates legacy v1 database state safely to latest Alpha 10 schema without losing user records", () => {
    const legacyState = {
      version: 1,
      settings: { activeModelId: "gemini-2.5-flash", operatingMode: "auto" },
      conversations: [
        {
          id: "conv-legacy",
          title: "Saved Chat",
          messages: [],
          createdAt: "2025-01-01T00:00:00.000Z",
          updatedAt: "2025-01-01T00:00:00.000Z",
        },
      ],
      memories: [
        {
          id: "mem-1",
          content: "User prefers dark UI",
          category: "preference",
          createdAt: "2025-01-01T00:00:00.000Z",
        },
      ],
    };

    const { migrated } = runDatabaseMigrations(legacyState);
    expect(migrated.version).toBe(LATEST_DB_VERSION);
    expect((migrated.conversations as Array<{ id: string }>)[0]?.id).toBe("conv-legacy");
    expect(Array.isArray(migrated.workspaces)).toBe(true);
    expect(Array.isArray(migrated.computerWorkflows)).toBe(true);
    expect(Array.isArray(migrated.researchProjects)).toBe(true);
    expect(typeof migrated.adaptiveRoutingStats).toBe("object");
  });
});
