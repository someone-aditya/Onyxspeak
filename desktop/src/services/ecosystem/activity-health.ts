import fs from "node:fs";
import type {
  DiagnosticReport,
  GlobalActivityItem,
  GlobalActivityKind,
  HealthCheckItem,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import { redactSensitiveText } from "../../core/logger";
import { LATEST_DB_VERSION, type LocalDatabase } from "../../database/store";
import type { SecretVault } from "../../main/secrets";
import type { AgentRuntime } from "../agents";
import type { ComputerEngine, WorkflowEngine } from "../computer";
import type { HardwareIntelligenceService } from "../hardware/hardware-intelligence";
import type { MissionControlService } from "../mission-control";
import type { ProviderManager } from "../providers/manager";
import type { ResearchEngine } from "../research/research-engine";
import type { VoiceService } from "../voice/voice-service";

export class ActivityCenterService {
  private readonly db: LocalDatabase;
  private readonly core: OnyxCore;
  private readonly agentRuntime: AgentRuntime;
  private readonly workflows: WorkflowEngine;
  private readonly research: ResearchEngine;
  private readonly providers: ProviderManager;
  private readonly mission: MissionControlService;

  constructor(params: {
    db: LocalDatabase;
    core: OnyxCore;
    agentRuntime: AgentRuntime;
    workflows: WorkflowEngine;
    research: ResearchEngine;
    providers: ProviderManager;
    mission: MissionControlService;
  }) {
    this.db = params.db;
    this.core = params.core;
    this.agentRuntime = params.agentRuntime;
    this.workflows = params.workflows;
    this.research = params.research;
    this.providers = params.providers;
    this.mission = params.mission;

    this.core.modules.register({
      id: "activity-center",
      name: "ActivityCenterService",
      version: "1.0.0-beta.1",
      status: "ready",
      detail:
        "Unified live job aggregation and cancellation across agents, workflows, research & pulls",
      capabilities: ["unified-activity-feed", "cross-engine-cancellation"],
    });
  }

  listActivities(): GlobalActivityItem[] {
    const snap = this.db.getSnapshot();
    const items: GlobalActivityItem[] = [];

    for (const exec of snap.agentExecutions) {
      if (
        exec.status === "planning" ||
        exec.status === "running" ||
        exec.status === "waiting-approval"
      ) {
        const done = exec.plan.filter((p) => p.status === "completed").length;
        const pct = exec.plan.length > 0 ? Math.round((done / exec.plan.length) * 100) : null;
        items.push({
          id: exec.id,
          kind: "agent-execution",
          title: `Agent (${exec.agentId}): ${exec.goal.slice(0, 64)}`,
          status: exec.status,
          progress: pct,
          detail: `Step ${exec.stepCount} · ${exec.toolsUsed.length} tool(s) used`,
          cancellable: true,
          startedAt: exec.startedAt,
          updatedAt: exec.updatedAt,
        });
      }
    }

    for (const wf of snap.computerWorkflows) {
      if (wf.status === "running" || wf.status === "paused" || wf.status === "awaiting-approval") {
        items.push({
          id: wf.id,
          kind: "workflow",
          title: `Workflow: ${wf.name}`,
          status: wf.status,
          progress: wf.progress,
          detail: `${wf.steps.filter((s) => s.status === "completed").length}/${wf.steps.length} steps`,
          cancellable: true,
          startedAt: wf.lastRunAt ?? wf.createdAt,
          updatedAt: wf.updatedAt,
        });
      }
    }

    for (const r of snap.researchProjects) {
      if (
        r.status === "planning" ||
        r.status === "searching" ||
        r.status === "analyzing" ||
        r.status === "reviewing"
      ) {
        items.push({
          id: r.id,
          kind: "research",
          title: `Research: ${r.title}`,
          status: r.status,
          progress: r.progress,
          detail: `${r.mode} (${r.depth})`,
          cancellable: true,
          startedAt: r.createdAt,
          updatedAt: r.updatedAt,
        });
      }
    }

    for (const pullId of this.providers.listActivePullIds()) {
      const now = new Date().toISOString();
      items.push({
        id: pullId,
        kind: "model-pull",
        title: `Model Download: ${pullId}`,
        status: "downloading",
        progress: null,
        detail: "Ollama local pull stream active",
        cancellable: true,
        startedAt: now,
        updatedAt: now,
      });
    }

    for (const task of snap.tasks) {
      if (task.status === "running" || task.status === "queued" || task.status === "paused") {
        items.push({
          id: task.id,
          kind: "agent-execution",
          title: `Mission Task: ${task.title}`,
          status: task.status,
          progress: task.progress,
          detail: `Mission agent: ${task.agent}`,
          cancellable: true,
          startedAt: task.createdAt,
          updatedAt: task.updatedAt,
        });
      }
    }

    for (const job of snap.knowledgeIndexingJobs.slice(0, 4)) {
      items.push({
        id: job.id,
        kind: "knowledge-index",
        title: `Knowledge Index: ${job.targetLabel}`,
        status: job.status,
        progress: 100,
        detail: `${job.filesProcessed} file(s), ${job.chunksCreated} chunk(s)`,
        cancellable: false,
        startedAt: job.startedAt,
        updatedAt: job.completedAt,
      });
    }

    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  cancelActivity(kind: GlobalActivityKind, id: string): boolean {
    let ok = false;
    if (kind === "agent-execution") {
      if (this.db.getSnapshot().agentExecutions.some((e) => e.id === id)) {
        this.agentRuntime.cancelExecution(id);
        ok = true;
      } else {
        this.mission.cancelTask(id);
        ok = true;
      }
    } else if (kind === "workflow") {
      this.workflows.cancelWorkflow(id);
      ok = true;
    } else if (kind === "research") {
      ok = this.research.cancelResearch(id);
    } else if (kind === "model-pull") {
      ok = this.providers.cancelOllamaPull(id);
    }
    this.core.events.emit("activity:updated", {
      kind,
      id,
      status: ok ? "cancelled" : "unchanged",
    });
    return ok;
  }
}

export class HealthCenterService {
  private readonly db: LocalDatabase;
  private readonly vault: SecretVault;
  private readonly core: OnyxCore;
  private readonly providers: ProviderManager;
  private readonly voice: VoiceService;
  private readonly computer: ComputerEngine;
  private readonly hardware: HardwareIntelligenceService;

  constructor(params: {
    db: LocalDatabase;
    vault: SecretVault;
    core: OnyxCore;
    providers: ProviderManager;
    voice: VoiceService;
    computer: ComputerEngine;
    hardware: HardwareIntelligenceService;
  }) {
    this.db = params.db;
    this.vault = params.vault;
    this.core = params.core;
    this.providers = params.providers;
    this.voice = params.voice;
    this.computer = params.computer;
    this.hardware = params.hardware;

    this.core.modules.register({
      id: "health-center",
      name: "HealthCenterService",
      version: "1.0.0-beta.1",
      status: "ready",
      detail: "Real subsystem health probes and secret-redacted diagnostic bundle generator",
      capabilities: ["subsystem-health-checks", "secret-redacted-diagnostics"],
    });
  }

  async runChecks(): Promise<{
    checks: HealthCheckItem[];
    hardware: Awaited<ReturnType<HardwareIntelligenceService["inspectHardware"]>>;
  }> {
    const snap = this.db.getSnapshot();
    const checks: HealthCheckItem[] = [];

    // 1. Storage & Database check
    let dbWritable = false;
    try {
      fs.accessSync(this.db.dataDir, fs.constants.W_OK);
      dbWritable = true;
    } catch {
      dbWritable = false;
    }
    checks.push({
      id: "database",
      subsystem: "Local Database & Migrations",
      status: dbWritable ? "healthy" : "degraded",
      summary: dbWritable
        ? `Schema v${snap.version} (target v${LATEST_DB_VERSION}) writable`
        : "Database directory is not writable",
      detail: `Path: ${this.db.dataDir}`,
    });

    // 2. Encryption Vault check
    const vaultStatus = this.vault.getStatus();
    checks.push({
      id: "vault",
      subsystem: "Secret Vault & Key Encryption",
      status: vaultStatus.encryptionAvailable ? "healthy" : "degraded",
      summary: vaultStatus.encryptionAvailable
        ? `OS encryption active (${vaultStatus.backendName})`
        : "OS safeStorage encryption unavailable in current runtime",
      detail: "Keys are never exported in diagnostic reports.",
    });

    // 3. AI Providers & Routing
    const configuredProviders = Object.values(snap.providers).filter(
      (p) => p.enabled && (p.kind === "local" || p.hasApiKey),
    );
    checks.push({
      id: "providers",
      subsystem: "AI Providers & Routing",
      status: configuredProviders.length > 0 ? "healthy" : "degraded",
      summary:
        configuredProviders.length > 0
          ? `${configuredProviders.length} provider(s) configured (Mode: ${snap.settings.operatingMode})`
          : "No AI provider configured with a key or local endpoint",
      detail: `Active target: ${snap.settings.activeProviderId}/${snap.settings.activeModelId || "unset"}`,
    });

    // 4. Local Runtimes probe
    let localSummary = "Local runtime probe skipped";
    let localStatus: HealthCheckItem["status"] = "degraded";
    try {
      const diag = await this.providers.probeLocalRuntimes();
      const connectedCount = Number(diag.ollama.connected) + Number(diag.lmstudio.connected);
      localStatus = connectedCount > 0 ? "healthy" : "unavailable";
      localSummary =
        connectedCount > 0
          ? `Ollama=${diag.ollama.connected ? "online" : "offline"}, LM Studio=${diag.lmstudio.connected ? "online" : "offline"}`
          : "No local model server responding on localhost";
    } catch (err) {
      localStatus = "unavailable";
      localSummary = err instanceof Error ? err.message : "Local probe error";
    }
    checks.push({
      id: "local-runtimes",
      subsystem: "Local AI Runtimes (Ollama / LM Studio)",
      status: localStatus,
      summary: localSummary,
      detail: "Probes localhost endpoints directly without cloud traffic.",
    });

    // 5. Voice Engine
    const voiceStatus = await this.voice.getStatus();
    checks.push({
      id: "voice",
      subsystem: "Voice STT & TTS",
      status: voiceStatus.sttAvailable || voiceStatus.ttsAvailable ? "healthy" : "degraded",
      summary: `STT: ${voiceStatus.sttEngineName} · TTS: ${voiceStatus.ttsEngineName}`,
      detail: voiceStatus.sttMissingReason ?? "Ready for speech input and output.",
    });

    // 6. Computer Operations & Vision
    const env = this.computer.getEnvironment();
    const readyAdapters = env.adapters.filter((a) => a.available).length;
    checks.push({
      id: "computer",
      subsystem: "Computer Operations & Adapters",
      status: readyAdapters > 0 ? "healthy" : "degraded",
      summary: `${readyAdapters}/${env.adapters.length} adapter(s) active (Mode: ${snap.computerPermission.mode})`,
      detail: `${env.displays.length} display(s), ${snap.agentPolicy.approvedFolders.length} approved folder(s).`,
    });

    // 7. Hardware & Storage
    const hw = await this.hardware.inspectHardware();
    const freeGb = hw.storageFreeBytes
      ? Number((hw.storageFreeBytes / 1024 ** 3).toFixed(1))
      : null;
    checks.push({
      id: "hardware",
      subsystem: "Host Hardware & Disk Headroom",
      status: freeGb !== null && freeGb < 2 ? "degraded" : "healthy",
      summary: `${hw.cpuCores} CPU cores · ${(hw.ramTotalBytes / 1024 ** 3).toFixed(1)} GB RAM · ${freeGb !== null ? `${freeGb} GB free disk` : "disk N/A"}`,
      detail: hw.gpuDetectionNote,
    });

    return { checks, hardware: hw };
  }

  async generateDiagnosticReport(appVersion = "1.0.0-beta.1"): Promise<DiagnosticReport> {
    const snap = this.db.getSnapshot();
    const { checks, hardware } = await this.runChecks();
    const recentErrors = this.core.logger
      .list(120)
      .filter((l) => l.level === "error" || l.level === "warn")
      .slice(0, 30)
      .map((entry) => ({
        ...entry,
        message: redactSensitiveText(entry.message),
      }));

    return {
      generatedAt: new Date().toISOString(),
      appVersion,
      schemaVersion: snap.version,
      platform: `${process.platform}/${process.arch}`,
      hardware,
      modules: this.core.modules.list(),
      checks: checks.map((c) => ({
        ...c,
        summary: redactSensitiveText(c.summary),
        detail: redactSensitiveText(c.detail),
      })),
      recentErrors,
      privacyNote:
        "Diagnostic report strictly excludes API keys, SecretVault blobs, prompts, and file contents.",
    };
  }
}
