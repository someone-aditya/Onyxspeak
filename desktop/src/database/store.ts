import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  createDefaultIntegrations as createSharedDefaultIntegrations,
  createDefaultPermissions,
  createDefaultProviders,
  createDefaultSettings,
  normalizeProviders,
  normalizeSettings,
} from "../../../shared/state-normalizer";
import type {
  AppSettings,
  AuditLogEntry,
  Conversation,
  CreatorProject,
  IntegrationPlugin,
  KnowledgeDocument,
  MemoryItem,
  NotificationItem,
  PendingApproval,
  PermissionGrant,
  ProviderConfig,
  ProviderId,
  TaskItem,
} from "../../../shared/types";

export { createDefaultPermissions, createDefaultProviders, createDefaultSettings };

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
}

export function createInitialDatabase(): OnyxDatabaseSchema {
  return {
    version: 1,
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
  };
}

export class LocalDatabase {
  readonly dataDir: string;
  readonly dbPath: string;
  readonly backupDir: string;
  readonly projectsDir: string;
  private state: OnyxDatabaseSchema;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.dbPath = path.join(dataDir, "onyx-db.json");
    this.backupDir = path.join(dataDir, "backups");
    this.projectsDir = path.join(dataDir, "projects");
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.backupDir, { recursive: true });
    fs.mkdirSync(this.projectsDir, { recursive: true });
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): OnyxDatabaseSchema {
    const defaults = createInitialDatabase();
    if (!fs.existsSync(this.dbPath)) {
      this.persist(defaults);
      return defaults;
    }
    try {
      const raw = fs.readFileSync(this.dbPath, "utf-8");
      if (!raw.trim()) {
        this.persist(defaults);
        return defaults;
      }
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return defaults;
      }
      return this.mergeWithDefaults(defaults, parsed as Partial<OnyxDatabaseSchema>);
    } catch {
      const bakPath = `${this.dbPath}.bak`;
      if (fs.existsSync(bakPath)) {
        try {
          const bakRaw = fs.readFileSync(bakPath, "utf-8");
          if (bakRaw.trim()) {
            const parsedBak = JSON.parse(bakRaw) as unknown;
            if (parsedBak && typeof parsedBak === "object" && !Array.isArray(parsedBak)) {
              return this.mergeWithDefaults(defaults, parsedBak as Partial<OnyxDatabaseSchema>);
            }
          }
        } catch {
          // fall through to clean defaults
        }
      }
      return defaults;
    }
  }

  private mergeWithDefaults(
    defaults: OnyxDatabaseSchema,
    parsed: Partial<OnyxDatabaseSchema>,
  ): OnyxDatabaseSchema {
    const src =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : ({} as Partial<OnyxDatabaseSchema>);
    const providers = normalizeProviders(src.providers);
    const settings = normalizeSettings(src.settings, providers);

    return {
      version:
        typeof src.version === "number" && Number.isFinite(src.version)
          ? src.version
          : defaults.version,
      settings,
      providers,
      conversations: Array.isArray(src.conversations) ? src.conversations : defaults.conversations,
      memories: Array.isArray(src.memories) ? src.memories : defaults.memories,
      knowledge: Array.isArray(src.knowledge) ? src.knowledge : defaults.knowledge,
      projects: Array.isArray(src.projects) ? src.projects : defaults.projects,
      tasks: Array.isArray(src.tasks) ? src.tasks : defaults.tasks,
      approvals: Array.isArray(src.approvals) ? src.approvals : defaults.approvals,
      permissions:
        Array.isArray(src.permissions) && src.permissions.length > 0
          ? src.permissions
          : defaults.permissions,
      auditLog: Array.isArray(src.auditLog) ? src.auditLog : defaults.auditLog,
      integrations:
        Array.isArray(src.integrations) && src.integrations.length > 0
          ? src.integrations
          : defaults.integrations,
      notifications: Array.isArray(src.notifications) ? src.notifications : defaults.notifications,
    };
  }

  private persist(nextState: OnyxDatabaseSchema): void {
    const tmpPath = `${this.dbPath}.tmp`;
    const bakPath = `${this.dbPath}.bak`;
    const serialized = JSON.stringify(nextState, null, 2);
    if (fs.existsSync(this.dbPath)) {
      fs.copyFileSync(this.dbPath, bakPath);
    }
    fs.writeFileSync(tmpPath, serialized, "utf-8");
    fs.renameSync(tmpPath, this.dbPath);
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
