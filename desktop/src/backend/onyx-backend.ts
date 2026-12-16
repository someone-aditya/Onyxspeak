import crypto from "node:crypto";
import {
  normalizeDesktopAppState,
  normalizeProviders,
  normalizeSettings,
} from "../../../shared/state-normalizer";
import type {
  AppSettings,
  CapabilityKey,
  Conversation,
  CreatorCategory,
  MemoryItem,
  ProviderConfig,
  ProviderId,
  RoutingPreference,
  TaskCategoryInput,
} from "../../../shared/types";
import { OnyxCore } from "../core";
import { LocalDatabase, createDefaultSettings } from "../database/store";
import { SecretVault, type EncryptionBackend } from "../main/secrets";
import { BackupService } from "../services/backup";
import { CodingStudioService } from "../services/coding/coding-studio";
import {
  ApplicationManager,
  BrowserAutomationAdapter,
  ComputerEngine,
  ElectronDesktopAdapter,
  OnyxVisionService,
  OsAccessibilityAdapter,
  WorkflowEngine,
  type DesktopCaptureBridge,
} from "../services/computer";
import { CreatorStudioService } from "../services/creator-studio";
import { ActivityCenterService, HealthCenterService } from "../services/ecosystem/activity-health";
import { HardwareIntelligenceService } from "../services/hardware/hardware-intelligence";
import { IntegrationsService } from "../services/integrations";
import { IntelligenceEngine } from "../services/intelligence";
import { KnowledgeEngine } from "../services/knowledge";
import { KnowledgeLibraryService } from "../services/knowledge-library";
import { LearningEngine } from "../services/learning/learning-engine";
import { MemoryEngine } from "../services/memory";
import { MissionControlService } from "../services/mission-control";
import { OutputManager } from "../services/outputs/output-manager";
import { ProjectEngine } from "../services/projects/project-engine";
import { ProviderManager } from "../services/providers/manager";
import { ResearchEngine } from "../services/research/research-engine";
import { SystemMonitorService } from "../services/system-monitor";
import { VoiceService } from "../services/voice/voice-service";
import { AgentRuntime, PermissionManager } from "../services/agents";
import { ToolRegistry, registerBuiltinTools } from "../services/tools";
import { mapMemoryCategoryToLegacy } from "../../../shared/state-normalizer";
import type { KnowledgeCitation } from "../../../shared/types";

export class OnyxBackend {
  readonly core: OnyxCore;
  readonly db: LocalDatabase;
  readonly vault: SecretVault;
  readonly providers: ProviderManager;
  readonly intelligence: IntelligenceEngine;
  readonly voice: VoiceService;
  readonly memoryEngine: MemoryEngine;
  readonly knowledge: KnowledgeLibraryService;
  readonly knowledgeEngine: KnowledgeEngine;
  readonly creator: CreatorStudioService;
  readonly mission: MissionControlService;
  readonly systemMonitor: SystemMonitorService;
  readonly integrations: IntegrationsService;
  readonly backup: BackupService;
  readonly agentPermissions: PermissionManager;
  readonly tools: ToolRegistry;
  readonly agentRuntime: AgentRuntime;
  readonly applicationManager: ApplicationManager;
  readonly desktopAdapter: ElectronDesktopAdapter;
  readonly accessibilityAdapter: OsAccessibilityAdapter;
  readonly browserAdapter: BrowserAutomationAdapter;
  readonly vision: OnyxVisionService;
  readonly computerEngine: ComputerEngine;
  readonly workflowEngine: WorkflowEngine;
  readonly researchEngine: ResearchEngine;
  readonly codingStudio: CodingStudioService;
  readonly projectEngine: ProjectEngine;
  readonly outputManager: OutputManager;
  readonly learningEngine: LearningEngine;
  readonly hardwareIntelligence: HardwareIntelligenceService;
  readonly activityCenter: ActivityCenterService;
  readonly healthCenter: HealthCenterService;

  constructor(dataDir: string, encryptionBackend: EncryptionBackend) {
    this.core = new OnyxCore();
    this.db = new LocalDatabase(dataDir);
    this.vault = new SecretVault(dataDir, encryptionBackend);
    this.providers = new ProviderManager(this.db, this.vault);
    this.providers.syncKeyFlags();
    this.core.modules.register({
      id: "provider-manager",
      name: "ProviderManager",
      version: "1.0.0-beta.1",
      status: "ready",
      capabilities: ["multi-provider-chat", "ollama-runtime", "lmstudio-runtime", "streaming"],
    });
    this.intelligence = new IntelligenceEngine(this.core, this.db, this.providers);
    this.voice = new VoiceService(this.db, this.vault);
    this.core.modules.register({
      id: "voice-service",
      name: "VoiceService",
      version: "1.0.0-beta.1",
      status: "ready",
      capabilities: ["speech-to-text", "text-to-speech", "wake-word-support"],
    });
    this.memoryEngine = new MemoryEngine(this.core, this.db);
    this.knowledge = new KnowledgeLibraryService(this.db, this.providers, this.intelligence);
    this.creator = new CreatorStudioService(this.db, this.providers, this.intelligence, this.core);
    this.mission = new MissionControlService(
      this.db,
      this.providers,
      this.knowledge,
      this.creator,
      this.intelligence,
    );
    this.systemMonitor = new SystemMonitorService();
    this.integrations = new IntegrationsService(this.db);
    this.backup = new BackupService(this.db);
    this.agentPermissions = new PermissionManager(this.core, this.db);
    this.knowledgeEngine = new KnowledgeEngine(
      this.core,
      this.db,
      this.providers,
      this.intelligence,
      this.agentPermissions,
    );

    this.applicationManager = new ApplicationManager(this.db, this.integrations, this.core);
    this.desktopAdapter = new ElectronDesktopAdapter();
    this.accessibilityAdapter = new OsAccessibilityAdapter();
    this.browserAdapter = new BrowserAutomationAdapter(this.db);
    this.vision = new OnyxVisionService(
      this.db,
      this.desktopAdapter,
      this.intelligence,
      this.agentPermissions,
      this.core,
    );
    this.computerEngine = new ComputerEngine({
      db: this.db,
      permissions: this.agentPermissions,
      apps: this.applicationManager,
      desktopAdapter: this.desktopAdapter,
      accessibilityAdapter: this.accessibilityAdapter,
      browserAdapter: this.browserAdapter,
      vision: this.vision,
      core: this.core,
    });
    this.researchEngine = new ResearchEngine(
      this.db,
      this.intelligence,
      this.knowledgeEngine,
      this.browserAdapter,
      this.agentPermissions,
      this.core,
    );
    this.codingStudio = new CodingStudioService(this.db, this.intelligence, this.core);
    this.projectEngine = new ProjectEngine(this.db, this.core);
    this.outputManager = new OutputManager(this.db, this.agentPermissions, this.core);
    this.learningEngine = new LearningEngine(this.db, this.core);
    this.hardwareIntelligence = new HardwareIntelligenceService(this.db, this.core);

    this.intelligence.setOptimizationHooks({
      getLearningAdjustments: (cat) => this.learningEngine.getAdjustmentsForCategory(cat),
      getHardwareFits: () => this.hardwareIntelligence.getHardwareFitsMap(),
      onExecutionRecorded: (rec) => this.learningEngine.ingestRoutingDecision(rec),
    });

    this.tools = new ToolRegistry(this.core, this.db, this.agentPermissions);
    registerBuiltinTools(this.tools, {
      db: this.db,
      permissions: this.agentPermissions,
      providers: this.providers,
      intelligence: this.intelligence,
      knowledge: this.knowledge,
      integrations: this.integrations,
      systemMonitor: this.systemMonitor,
      knowledgeHook: {
        search: (query, limit) => {
          const { citations } = this.knowledgeEngine.retrieveCitations(query, {
            maxResults: limit ?? 5,
          });
          const collections = new Map(
            this.knowledgeEngine.listCollections().map((c) => [c.id, c.name]),
          );
          return citations.map((c) => ({
            documentId: c.documentId,
            title: c.documentTitle,
            folder: collections.get(c.collectionId) ?? "General",
            excerpt: `[${c.sectionTitle}] ${c.excerpt}`,
            score: c.score,
          }));
        },
        analyzeDocument: (docIdOrTitle) => {
          const doc = this.knowledge
            .list()
            .find(
              (d) => d.id === docIdOrTitle || d.title.toLowerCase() === docIdOrTitle.toLowerCase(),
            );
          if (!doc) return null;
          return {
            id: doc.id,
            title: doc.title,
            fileType: doc.fileType,
            sizeBytes: doc.sizeBytes,
            content: doc.content,
            summary: doc.summary,
          };
        },
      },
      computerHook: {
        inspectBrowserPage: (url) => this.computerEngine.inspectBrowserPage(url),
        inspectScreen: (p) => this.computerEngine.inspectScreen(p),
        organizeDirectory: (dir, dryRun) =>
          this.computerEngine.organizeDirectoryByExtension(dir, dryRun),
      },
      researchHook: {
        runQuick: (objective) =>
          this.researchEngine.asAgentExecutor()({
            objective,
            taskId: "tool-research-run",
          }),
      },
      projectHook: {
        addTask: (projectId, title, description) =>
          this.projectEngine.addTask(projectId, { title, description }),
      },
    });
    this.agentRuntime = new AgentRuntime(
      this.core,
      this.db,
      this.intelligence,
      this.agentPermissions,
      this.tools,
    );
    this.workflowEngine = new WorkflowEngine(
      this.db,
      this.tools,
      this.agentPermissions,
      this.computerEngine,
      this.core,
    );
    this.activityCenter = new ActivityCenterService({
      db: this.db,
      core: this.core,
      agentRuntime: this.agentRuntime,
      workflows: this.workflowEngine,
      research: this.researchEngine,
      providers: this.providers,
      mission: this.mission,
    });
    this.healthCenter = new HealthCenterService({
      db: this.db,
      vault: this.vault,
      core: this.core,
      providers: this.providers,
      voice: this.voice,
      computer: this.computerEngine,
      hardware: this.hardwareIntelligence,
    });

    const recoveredAgents = this.agentRuntime.recoverInterruptedExecutions();
    const recoveredWorkflows = this.workflowEngine.recoverInterruptedWorkflows();
    const recoveredResearch = this.researchEngine.recoverInterruptedResearch();
    const recoveredTasks = this.mission.recoverInterruptedTasks();
    const totalRecovered =
      recoveredAgents + recoveredWorkflows + recoveredResearch + recoveredTasks;
    if (totalRecovered > 0) {
      this.core.logger.warn(
        "StartupRecovery",
        `Reconciled ${totalRecovered} interrupted task(s) from previous session (agents=${recoveredAgents}, workflows=${recoveredWorkflows}, research=${recoveredResearch}, mission=${recoveredTasks}).`,
      );
    }
  }

  attachDesktopCaptureBridge(bridge: DesktopCaptureBridge): void {
    this.desktopAdapter.attachBridge(bridge);
  }

  getState() {
    const snap = this.db.getSnapshot();
    return normalizeDesktopAppState({
      ...snap,
      vaultStatus: this.vault.getStatus(),
      cachedModels: this.providers.getCachedModels(),
      coreModules: this.core.modules.list(),
      coreLogs: this.core.logger.list(80),
    });
  }

  updateSettings(patch: Partial<AppSettings>) {
    const safePatch =
      patch && typeof patch === "object" && !Array.isArray(patch)
        ? patch
        : ({} as Partial<AppSettings>);
    this.db.update((draft) => {
      draft.providers = normalizeProviders(draft.providers);
      const merged = {
        ...draft.settings,
        ...safePatch,
        routing: {
          ...draft.settings.routing,
          ...(safePatch.routing && typeof safePatch.routing === "object" ? safePatch.routing : {}),
        },
        taskModelAssignments:
          safePatch.taskModelAssignments && typeof safePatch.taskModelAssignments === "object"
            ? safePatch.taskModelAssignments
            : draft.settings.taskModelAssignments,
        faceCustomization: {
          ...draft.settings.faceCustomization,
          ...(safePatch.faceCustomization && typeof safePatch.faceCustomization === "object"
            ? safePatch.faceCustomization
            : {}),
        },
        voice: {
          ...draft.settings.voice,
          ...(safePatch.voice && typeof safePatch.voice === "object" ? safePatch.voice : {}),
        },
        background: {
          ...draft.settings.background,
          ...(safePatch.background && typeof safePatch.background === "object"
            ? safePatch.background
            : {}),
        },
        shortcuts: {
          ...draft.settings.shortcuts,
          ...(safePatch.shortcuts && typeof safePatch.shortcuts === "object"
            ? safePatch.shortcuts
            : {}),
        },
        updates: {
          ...draft.settings.updates,
          ...(safePatch.updates && typeof safePatch.updates === "object" ? safePatch.updates : {}),
        },
      };
      draft.settings = normalizeSettings(merged, draft.providers);
    });
    return this.getState();
  }

  resetSettings() {
    const defaults = createDefaultSettings();
    this.db.update((draft) => {
      draft.settings = defaults;
    });
    return this.getState();
  }

  updateProviderConfig(providerId: ProviderId, patch: Partial<ProviderConfig>) {
    this.db.update((draft) => {
      draft.providers = normalizeProviders(draft.providers);
      const target = draft.providers[providerId];
      if (!target) return;
      if (typeof patch.enabled === "boolean") target.enabled = patch.enabled;
      if (typeof patch.endpoint === "string" && patch.endpoint.trim()) {
        target.endpoint = patch.endpoint.trim();
      }
      if (typeof patch.defaultModel === "string") {
        target.defaultModel = patch.defaultModel.trim();
      }
      target.hasApiKey = target.kind === "cloud" ? this.vault.hasKey(providerId) : false;
    });
    return this.getState();
  }

  saveProviderApiKey(providerId: ProviderId, apiKey: string) {
    const res = this.vault.setKey(providerId, apiKey);
    if (res.ok) {
      this.db.update((draft) => {
        draft.providers = normalizeProviders(draft.providers);
        draft.providers[providerId].hasApiKey = true;
        draft.providers[providerId].statusMessage =
          "API key saved encrypted. Click Test Connection.";
      });
      this.db.appendAudit({
        actor: "ProviderManager",
        action: "save_api_key",
        target: providerId,
        approved: true,
        result: "success",
      });
    }
    return res;
  }

  deleteProviderApiKey(providerId: ProviderId) {
    this.vault.deleteKey(providerId);
    this.db.update((draft) => {
      draft.providers = normalizeProviders(draft.providers);
      draft.providers[providerId].hasApiKey = false;
      draft.providers[providerId].status = "unconfigured";
      draft.providers[providerId].statusMessage = "API key removed.";
    });
  }

  saveSttApiKey(target: "openai-whisper" | "gemini", apiKey: string) {
    const keyId = target === "gemini" ? "stt_gemini" : "stt_openai";
    const res = this.vault.setKey(keyId, apiKey);
    if (res.ok) {
      this.db.appendAudit({
        actor: "VoiceService",
        action: "save_stt_api_key",
        target,
        approved: true,
        result: "success",
      });
    }
    return res;
  }

  deleteSttApiKey(target: "openai-whisper" | "gemini") {
    const keyId = target === "gemini" ? "stt_gemini" : "stt_openai";
    this.vault.deleteKey(keyId);
    this.db.appendAudit({
      actor: "VoiceService",
      action: "delete_stt_api_key",
      target,
      approved: true,
      result: "success",
    });
  }

  createConversation(title = "New conversation", projectId: string | null = null): Conversation {
    const now = new Date().toISOString();
    const conv: Conversation = {
      id: crypto.randomUUID(),
      title: title.trim() || "New conversation",
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      projectId,
      messages: [],
    };
    this.db.update((draft) => {
      draft.conversations.unshift(conv);
    });
    return conv;
  }

  renameConversation(id: string, title: string): void {
    this.db.update((draft) => {
      const c = draft.conversations.find((x) => x.id === id);
      if (c) {
        c.title = title.trim() || c.title;
        c.updatedAt = new Date().toISOString();
      }
    });
  }

  softDeleteConversation(id: string): void {
    this.db.update((draft) => {
      const c = draft.conversations.find((x) => x.id === id);
      if (c) c.deletedAt = new Date().toISOString();
    });
  }

  restoreConversation(id: string): void {
    this.db.update((draft) => {
      const c = draft.conversations.find((x) => x.id === id);
      if (c) c.deletedAt = null;
    });
  }

  purgeConversation(id: string): void {
    this.db.update((draft) => {
      draft.conversations = draft.conversations.filter((x) => x.id !== id);
    });
  }

  async sendChatMessage(params: {
    conversationId: string;
    prompt: string;
    taskCategory?: TaskCategoryInput;
    routingPreference?: RoutingPreference;
    overrideProviderId?: ProviderId;
    overrideModelId?: string;
    attachments?: Conversation["messages"][number]["attachments"];
    requiredCapabilities?: CapabilityKey[];
    includesLocalDocumentContext?: boolean;
    useKnowledge?: boolean;
    onToken: (delta: string) => void;
  }) {
    const snap = this.db.getSnapshot();
    const conv = snap.conversations.find((c) => c.id === params.conversationId);
    if (!conv) throw new Error("Conversation not found.");

    const now = new Date().toISOString();
    const userMsgId = crypto.randomUUID();

    this.db.update((draft) => {
      const c = draft.conversations.find((x) => x.id === params.conversationId);
      if (!c) return;
      c.messages.push({
        id: userMsgId,
        role: "user",
        content: params.prompt,
        createdAt: now,
        ...(params.attachments ? { attachments: params.attachments } : {}),
      });
      if (c.messages.length === 1 && c.title === "New conversation") {
        c.title = params.prompt.slice(0, 48) || "Conversation";
      }
      c.updatedAt = now;
    });

    const memories = this.memoryEngine.retrieveRelevant({
      query: params.prompt,
      projectId: conv.projectId ?? null,
      maxResults: 8,
    });
    const usedMemoryIds = memories.map((m) => m.id);

    let citations: KnowledgeCitation[] = [];
    const shouldQueryKnowledge =
      Boolean(params.useKnowledge) || /^@knowledge\b/i.test(params.prompt.trim());
    if (shouldQueryKnowledge) {
      citations = this.knowledgeEngine.retrieveCitations(
        params.prompt.replace(/^@knowledge\b/i, "").trim() || params.prompt,
        { maxResults: 4 },
      ).citations;
    }

    const profile = snap.settings.profiles.find((p) => p.id === snap.settings.activeProfileId);

    const systemLines = [
      `You are ${profile?.assistantName || "ONYX"}, a voice-first personal AI desktop assistant (${profile?.personality || "balanced"} tone).`,
      "Be honest about what tools or actions have run. Never claim an unverified result.",
    ];
    if (memories.length > 0) {
      systemLines.push(
        "Approved persistent memories:\n" +
          memories.map((m) => `- [${m.category}] ${m.content}`).join("\n"),
      );
    }
    if (citations.length > 0) {
      systemLines.push(
        "Grounded local Knowledge Library passages (cite using [1], [2], etc.):\n" +
          citations
            .map(
              (cit, idx) =>
                `[${idx + 1}] ${cit.documentTitle} (${cit.sectionTitle}): ${cit.excerpt}`,
            )
            .join("\n"),
      );
    }

    const updatedConv = this.db
      .getSnapshot()
      .conversations.find((c) => c.id === params.conversationId)!;
    const apiMessages = [
      { role: "system" as const, content: systemLines.join("\n\n") },
      ...updatedConv.messages.map((m) => ({
        role: m.role,
        content: m.content,
        ...(m.attachments ? { attachments: m.attachments } : {}),
      })),
    ];

    let partialText = "";
    try {
      const hasAttachmentDocs = Boolean(
        params.attachments && params.attachments.some((a) => Boolean(a.textExcerpt)),
      );
      const execResult = await this.intelligence.execute({
        messages: apiMessages,
        ...(params.taskCategory ? { taskCategory: params.taskCategory } : {}),
        ...(params.routingPreference ? { routingPreference: params.routingPreference } : {}),
        ...(params.overrideProviderId ? { overrideProviderId: params.overrideProviderId } : {}),
        ...(params.overrideModelId ? { overrideModelId: params.overrideModelId } : {}),
        ...(params.requiredCapabilities
          ? { requiredCapabilities: params.requiredCapabilities }
          : {}),
        includesLocalDocumentContext: Boolean(
          params.includesLocalDocumentContext || hasAttachmentDocs || citations.length > 0,
        ),
        onToken: (delta) => {
          partialText += delta;
          params.onToken(delta);
        },
      });

      this.db.update((draft) => {
        const c = draft.conversations.find((x) => x.id === params.conversationId);
        if (!c) return;
        c.messages.push({
          id: crypto.randomUUID(),
          role: "assistant",
          content: execResult.fullText,
          createdAt: new Date().toISOString(),
          ...(execResult.route.providerId ? { providerId: execResult.route.providerId } : {}),
          ...(execResult.route.modelId ? { modelId: execResult.route.modelId } : {}),
          modeUsed: execResult.route.operatingMode,
          taskCategory: execResult.route.taskCategory,
          routingReason: execResult.route.reason,
          usage: execResult.usage,
          latencyMs: execResult.latencyMs,
          ...(citations.length > 0 ? { citations } : {}),
          ...(usedMemoryIds.length > 0 ? { usedMemoryIds } : {}),
        });
        c.updatedAt = new Date().toISOString();
      });

      // Guarded candidate memory extraction (auto-skipped in Private Mode or Memory disabled)
      this.memoryEngine.extractCandidatesFromExchange({
        userPrompt: params.prompt,
        conversationId: params.conversationId,
        projectId: conv.projectId ?? null,
      });

      return {
        requestId: execResult.requestId,
        route: {
          allowed: execResult.route.allowed,
          providerId: execResult.route.providerId,
          modelId: execResult.route.modelId,
          modeApplied: execResult.route.operatingMode,
          usedFallback: execResult.fallbackUsed,
          reason: execResult.route.reason,
        },
        intelligenceRoute: execResult.route,
        usage: execResult.usage,
        latencyMs: execResult.latencyMs,
        fullText: execResult.fullText,
        citations,
        usedMemoryIds,
        stopped: false,
      };
    } catch (err) {
      const isAbort =
        err instanceof Error && (err.name === "AbortError" || /\baborted\b/i.test(err.message));

      if (isAbort) {
        if (partialText.trim().length > 0) {
          this.db.update((draft) => {
            const c = draft.conversations.find((x) => x.id === params.conversationId);
            if (!c) return;
            c.messages.push({
              id: crypto.randomUUID(),
              role: "assistant",
              content: `${partialText.trimEnd()}\n\n[Stopped by user]`,
              createdAt: new Date().toISOString(),
              modeUsed: snap.settings.operatingMode,
            });
            c.updatedAt = new Date().toISOString();
          });
        }
        return {
          requestId: "stopped",
          route: {
            allowed: true,
            reason: "Response stopped by user.",
            providerId: null,
            modelId: null,
            modeApplied: snap.settings.operatingMode,
          },
          fullText: partialText,
          stopped: true,
        };
      }

      const errorMessage = err instanceof Error ? err.message : "AI request failed.";
      this.db.update((draft) => {
        const c = draft.conversations.find((x) => x.id === params.conversationId);
        if (!c) return;
        c.messages.push({
          id: crypto.randomUUID(),
          role: "assistant",
          content: "",
          error: errorMessage,
          createdAt: new Date().toISOString(),
        });
        c.updatedAt = new Date().toISOString();
      });
      throw err;
    }
  }

  addMemory(content: string, category: MemoryItem["category"], approved = true): MemoryItem {
    const rec = this.memoryEngine.createRecord({
      content,
      category,
      approved,
      sourceType: "manual",
    });
    return {
      id: rec.id,
      content: rec.content,
      category: mapMemoryCategoryToLegacy(rec.category),
      approved: rec.approved,
      createdAt: rec.createdAt,
      updatedAt: rec.updatedAt,
    };
  }

  updateMemory(
    id: string,
    patch: Partial<Pick<MemoryItem, "content" | "approved" | "category">>,
  ): void {
    this.memoryEngine.updateRecord(id, patch);
  }

  deleteMemory(id: string): void {
    this.memoryEngine.deleteRecord(id);
  }

  createProject(name: string, category: CreatorCategory, description: string) {
    return this.creator.createProject({ name, category, description });
  }

  emergencyStop() {
    this.providers.abortAll();
    this.voice.stopSpeaking();
    this.voice.setMicActive(false);
    this.mission.emergencyStopAll();
    this.agentRuntime.emergencyStopAll();
    this.workflowEngine.emergencyStopAll();
    this.researchEngine.emergencyStop();
  }
}
