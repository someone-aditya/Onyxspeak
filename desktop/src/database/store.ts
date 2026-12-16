import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  createDefaultAgentPolicy,
  createDefaultCodingWorkspace,
  createDefaultComputerPermission,
  createDefaultIntegrations as createSharedDefaultIntegrations,
  createDefaultIntelligenceMetrics,
  createDefaultKnowledgeCollection,
  createDefaultLearningSettings,
  createDefaultPermissions,
  createDefaultProviders,
  createDefaultSettings,
  createDefaultWorkspace,
  DEFAULT_WORKSPACE_ID,
  normalizeCachedModels,
  normalizeProviders,
  normalizeSettings,
} from "../../../shared/state-normalizer";
import type {
  AdaptiveRoutingStats,
  AgentApprovalRequest,
  AgentExecution,
  AgentPermissionPolicy,
  AppSettings,
  ApplicationInformation,
  AuditLogEntry,
  CodePatchHunk,
  CodingWorkspaceConfig,
  ComputerEvent,
  ComputerExecution,
  ComputerPermission,
  ComputerWorkflow,
  Conversation,
  CreatorProject,
  FeedbackRecord,
  GeneratedOutputRecord,
  HardwareProfile,
  IntegrationPlugin,
  IntelligenceMetrics,
  KnowledgeChunk,
  KnowledgeCollection,
  KnowledgeDocument,
  KnowledgeDocumentMeta,
  KnowledgeIndexingJob,
  LearningSettings,
  MemoryItem,
  MemoryRecord,
  ModelInfo,
  NotificationItem,
  OnyxProject,
  OnyxWorkspace,
  PendingApproval,
  PermissionGrant,
  ProviderConfig,
  ProviderId,
  ResearchProject,
  RoutingDecisionRecord,
  TaskItem,
  TestRunRecord,
  ToolExecutionRecord,
  VisionObservation,
} from "../../../shared/types";
import { LATEST_DB_VERSION, runDatabaseMigrations } from "./migrations";

export {
  createDefaultPermissions,
  createDefaultProviders,
  createDefaultSettings,
  LATEST_DB_VERSION,
};

export function createDefaultIntegrations(): IntegrationPlugin[] {
  return createSharedDefaultIntegrations(process.platform);
}

export interface OnyxDatabaseSchema {
  version: number;
  settings: AppSettings;
  providers: Record<ProviderId, ProviderConfig>;
  conversations: Conversation[];
  memories: MemoryItem[];
  knowledge: KnowledgeDocument[];
  projects: CreatorProject[];
  tasks: TaskItem[];
  approvals: PendingApproval[];
  permissions: PermissionGrant[];
  auditLog: AuditLogEntry[];
  integrations: IntegrationPlugin[];
  notifications: NotificationItem[];
  cachedModels: Record<ProviderId, ModelInfo[]>;
  routingHistory: RoutingDecisionRecord[];
  intelligenceMetrics: IntelligenceMetrics;
  agentPolicy: AgentPermissionPolicy;
  agentExecutions: AgentExecution[];
  agentApprovals: AgentApprovalRequest[];
  toolExecutions: ToolExecutionRecord[];
  memoryRecords: MemoryRecord[];
  knowledgeCollections: KnowledgeCollection[];
  knowledgeChunks: KnowledgeChunk[];
  knowledgeDocMeta: Record<string, KnowledgeDocumentMeta>;
  knowledgeIndexingJobs: KnowledgeIndexingJob[];
  computerPermission: ComputerPermission;
  discoveredApps: ApplicationInformation[];
  visionObservations: VisionObservation[];
  computerEvents: ComputerEvent[];
  computerExecutions: ComputerExecution[];
  computerWorkflows: ComputerWorkflow[];
  researchProjects: ResearchProject[];
  codingWorkspace: CodingWorkspaceConfig;
  codePatches: CodePatchHunk[];
  testRunLogs: TestRunRecord[];
  onyxProjects: OnyxProject[];
  workspaces: OnyxWorkspace[];
  activeWorkspaceId: string;
  generatedOutputs: GeneratedOutputRecord[];
  feedbackRecords: FeedbackRecord[];
  adaptiveRoutingStats: Record<string, AdaptiveRoutingStats>;
  learningSettings: LearningSettings;
  lastHardwareProfile: HardwareProfile | null;
}

export function createInitialDatabase(): OnyxDatabaseSchema {
  return {
    version: LATEST_DB_VERSION,
    settings: createDefaultSettings(),
    providers: createDefaultProviders(),
    conversations: [],
    memories: [],
    knowledge: [],
    projects: [],
    tasks: [],
    approvals: [],
    permissions: createDefaultPermissions(),
    auditLog: [],
    integrations: createDefaultIntegrations(),
    notifications: [
      {
        id: crypto.randomUUID(),
        title: "Welcome to ONYX Desktop",
        body: "Configure an AI provider in AI Models (Gemini, OpenRouter, or local Ollama / LM Studio) to begin.",
        level: "info",
        createdAt: new Date().toISOString(),
        read: false,
      },
    ],
    cachedModels: normalizeCachedModels({}),
    routingHistory: [],
    intelligenceMetrics: createDefaultIntelligenceMetrics(),
    agentPolicy: createDefaultAgentPolicy(),
    agentExecutions: [],
    agentApprovals: [],
    toolExecutions: [],
    memoryRecords: [],
    knowledgeCollections: [createDefaultKnowledgeCollection()],
    knowledgeChunks: [],
    knowledgeDocMeta: {},
    knowledgeIndexingJobs: [],
    computerPermission: createDefaultComputerPermission(),
    discoveredApps: [],
    visionObservations: [],
    computerEvents: [],
    computerExecutions: [],
    computerWorkflows: [],
    researchProjects: [],
    codingWorkspace: createDefaultCodingWorkspace(),
    codePatches: [],
    testRunLogs: [],
    onyxProjects: [],
    workspaces: [createDefaultWorkspace()],
    activeWorkspaceId: DEFAULT_WORKSPACE_ID,
    generatedOutputs: [],
    feedbackRecords: [],
    adaptiveRoutingStats: {},
    learningSettings: createDefaultLearningSettings(),
    lastHardwareProfile: null,
  };
}

export class LocalDatabase {
  readonly dataDir: string;
  readonly dbPath: string;
  readonly backupDir: string;
  readonly projectsDir: string;
  readonly outputsDir: string;
  private state: OnyxDatabaseSchema;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.dbPath = path.join(dataDir, "onyx-db.json");
    this.backupDir = path.join(dataDir, "backups");
    this.projectsDir = path.join(dataDir, "projects");
    this.outputsDir = path.join(dataDir, "outputs");
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.backupDir, { recursive: true });
    fs.mkdirSync(this.projectsDir, { recursive: true });
    fs.mkdirSync(this.outputsDir, { recursive: true });
    this.state = this.loadFromDisk();
  }

  private writeAtomic(nextState: OnyxDatabaseSchema, createBackup: boolean): void {
    const tmpPath = `${this.dbPath}.tmp`;
    const bakPath = `${this.dbPath}.bak`;
    const serialized = JSON.stringify(nextState, null, 2);
    if (createBackup && fs.existsSync(this.dbPath)) {
      try {
        const stat = fs.statSync(this.dbPath);
        if (stat.size > 2) {
          fs.copyFileSync(this.dbPath, bakPath);
        }
      } catch {
        // Ignore stat/copy failure so atomic primary write still proceeds
      }
    }
    fs.writeFileSync(tmpPath, serialized, "utf-8");
    fs.renameSync(tmpPath, this.dbPath);
  }

  private quarantineCorruptPrimary(): void {
    if (!fs.existsSync(this.dbPath)) return;
    try {
      const corruptPath = `${this.dbPath}.corrupt`;
      fs.copyFileSync(this.dbPath, corruptPath);
    } catch {
      // Best-effort quarantine only
    }
  }

  private tryLoadBackup(defaults: OnyxDatabaseSchema): OnyxDatabaseSchema | null {
    const bakPath = `${this.dbPath}.bak`;
    if (!fs.existsSync(bakPath)) return null;
    try {
      const bakRaw = fs.readFileSync(bakPath, "utf-8");
      if (!bakRaw.trim()) return null;
      const parsedBak = JSON.parse(bakRaw) as unknown;
      if (!parsedBak || typeof parsedBak !== "object" || Array.isArray(parsedBak)) {
        return null;
      }
      const { migrated } = runDatabaseMigrations(parsedBak, defaults);
      this.quarantineCorruptPrimary();
      // Heal primary DB from backup without overwriting the healthy .bak file
      this.writeAtomic(migrated, false);
      return migrated;
    } catch {
      return null;
    }
  }

  private loadFromDisk(): OnyxDatabaseSchema {
    const defaults = createInitialDatabase();
    if (!fs.existsSync(this.dbPath)) {
      const recovered = this.tryLoadBackup(defaults);
      if (recovered) return recovered;
      this.writeAtomic(defaults, false);
      return defaults;
    }
    try {
      const raw = fs.readFileSync(this.dbPath, "utf-8");
      if (!raw.trim()) {
        const recovered = this.tryLoadBackup(defaults);
        if (recovered) return recovered;
        this.writeAtomic(defaults, false);
        return defaults;
      }
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        const recovered = this.tryLoadBackup(defaults);
        if (recovered) return recovered;
        this.quarantineCorruptPrimary();
        this.writeAtomic(defaults, false);
        return defaults;
      }
      const { migrated, changed } = runDatabaseMigrations(parsed, defaults);
      if (changed) {
        this.persist(migrated);
      }
      return migrated;
    } catch {
      const recovered = this.tryLoadBackup(defaults);
      if (recovered) return recovered;
      this.quarantineCorruptPrimary();
      this.writeAtomic(defaults, false);
      return defaults;
    }
  }

  private mergeWithDefaults(
    defaults: OnyxDatabaseSchema,
    parsed: Partial<OnyxDatabaseSchema>,
  ): OnyxDatabaseSchema {
    return runDatabaseMigrations(parsed, defaults).migrated;
  }

  private persist(nextState: OnyxDatabaseSchema): void {
    this.writeAtomic(nextState, true);
  }

  getSnapshot(): OnyxDatabaseSchema {
    return structuredClone(this.state);
  }

  update(mutator: (draft: OnyxDatabaseSchema) => void): OnyxDatabaseSchema {
    const draft = structuredClone(this.state);
    mutator(draft);
    draft.providers = normalizeProviders(draft.providers);
    draft.settings = normalizeSettings(draft.settings, draft.providers);
    this.state = draft;
    this.persist(this.state);
    return this.getSnapshot();
  }

  appendAudit(entry: Omit<AuditLogEntry, "id" | "timestamp">): AuditLogEntry {
    const full: AuditLogEntry = {
      ...entry,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    };
    this.update((draft) => {
      draft.auditLog.unshift(full);
      if (draft.auditLog.length > 500) {
        draft.auditLog = draft.auditLog.slice(0, 500);
      }
    });
    return full;
  }

  pushNotification(item: Omit<NotificationItem, "id" | "createdAt" | "read">): NotificationItem {
    const full: NotificationItem = {
      ...item,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      read: false,
    };
    this.update((draft) => {
      draft.notifications.unshift(full);
      if (draft.notifications.length > 100) {
        draft.notifications = draft.notifications.slice(0, 100);
      }
    });
    return full;
  }

  replaceAllForRestore(restored: OnyxDatabaseSchema): void {
    const defaults = createInitialDatabase();
    this.state = this.mergeWithDefaults(defaults, restored);
    this.persist(this.state);
  }
}
