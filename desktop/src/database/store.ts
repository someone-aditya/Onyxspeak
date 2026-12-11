import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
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

export function createDefaultSettings(): AppSettings {
  return {
    onboardingCompleted: false,
    activeProfileId: "default",
    profiles: [
      {
        id: "default",
        name: "Primary Profile",
        assistantName: "ONYX",
        personality: "balanced",
      },
    ],
    operatingMode: "auto",
    autoAllowLocalFallback: false,
    activeProviderId: "gemini",
    activeModelId: "gemini-2.5-flash",
    favoriteModelKeys: [],
    memoryEnabled: true,
    privateMode: false,
    themeAccent: "cyan",
    faceCustomization: {
      faceColor: "#E2E8F0",
      eyeColor: "#38BDF8",
      particleDensity: "balanced",
      animationIntensity: 1,
      wireframeOpacity: 0.36,
      faceScale: 1.0,
      visualEffects: true,
    },
    voice: {
      mode: "conversation",
      continuousListening: false,
      bargeInEnabled: true,
      interruptionSensitivity: "medium",
      wakeWordEnabled: false,
      wakeWord: "Hey ONYX",
      ttsEnabled: true,
      ttsVoice: "system-default",
      ttsRate: 1.0,
      backgroundListening: false,
      whisperBinaryPath: "",
      whisperModelPath: "",
    },
    background: {
      launchAtStartup: false,
      minimizeToTray: true,
      closeToTray: true,
      showFloatingFace: false,
      floatingAlwaysOnTop: true,
      notificationsEnabled: true,
    },
    shortcuts: {
      toggleWindow: "CommandOrControl+Shift+O",
      toggleVoice: "CommandOrControl+Shift+Space",
      emergencyStop: "CommandOrControl+Shift+Escape",
    },
    updates: {
      channel: "stable",
      autoCheck: true,
      dismissedVersion: null,
    },
    developerMode: false,
  };
}

export function createDefaultProviders(): Record<ProviderId, ProviderConfig> {
  return {
    gemini: {
      id: "gemini",
      name: "Google Gemini",
      kind: "cloud",
      enabled: true,
      endpoint: "https://generativelanguage.googleapis.com/v1beta",
      hasApiKey: false,
      defaultModel: "gemini-2.5-flash",
      lastTestedAt: null,
      status: "unconfigured",
      statusMessage: "Add a Gemini API key to connect.",
    },
    openrouter: {
      id: "openrouter",
      name: "OpenRouter",
      kind: "cloud",
      enabled: true,
      endpoint: "https://openrouter.ai/api/v1",
      hasApiKey: false,
      defaultModel: "openrouter/auto",
      lastTestedAt: null,
      status: "unconfigured",
      statusMessage: "Add an OpenRouter API key to connect.",
    },
    custom: {
      id: "custom",
      name: "Custom OpenAI-Compatible API",
      kind: "cloud",
      enabled: false,
      endpoint: "https://api.openai.com/v1",
      hasApiKey: false,
      defaultModel: "",
      lastTestedAt: null,
      status: "unconfigured",
      statusMessage: "Configure endpoint and API key.",
    },
    ollama: {
      id: "ollama",
      name: "Ollama (Local)",
      kind: "local",
      enabled: true,
      endpoint: "http://127.0.0.1:11434",
      hasApiKey: false,
      defaultModel: "",
      lastTestedAt: null,
      status: "offline",
      statusMessage: "Not checked yet.",
    },
    lmstudio: {
      id: "lmstudio",
      name: "LM Studio (Local)",
      kind: "local",
      enabled: true,
      endpoint: "http://127.0.0.1:1234/v1",
      hasApiKey: false,
      defaultModel: "",
      lastTestedAt: null,
      status: "offline",
      statusMessage: "Not checked yet.",
    },
  };
}

export function createDefaultPermissions(): PermissionGrant[] {
  return [
    {
      key: "files",
      label: "File Operations",
      description: "Read, create, and export files in approved project or document folders.",
      enabled: true,
      requireConfirmation: true,
    },
    {
      key: "browser",
      label: "Browser & Links",
      description: "Open explicitly approved external HTTPS links in your default browser.",
      enabled: true,
      requireConfirmation: true,
    },
    {
      key: "clipboard",
      label: "Clipboard Access",
      description: "Copy generated code, dictation text, or responses when requested.",
      enabled: true,
      requireConfirmation: false,
    },
    {
      key: "microphone",
      label: "Microphone",
      description: "Capture audio only when listening or wake word mode is explicitly enabled.",
      enabled: false,
      requireConfirmation: true,
    },
    {
      key: "screen",
      label: "Screen Awareness",
      description: "Capture a screenshot only when explicitly triggered for visual debugging.",
      enabled: false,
      requireConfirmation: true,
    },
    {
      key: "input",
      label: "Application Automation",
      description: "Launch approved local applications or execute workspace commands.",
      enabled: false,
      requireConfirmation: true,
    },
    {
      key: "notifications",
      label: "Desktop Notifications",
      description: "Show completion and error notifications for background tasks.",
      enabled: true,
      requireConfirmation: false,
    },
  ];
}

export function createDefaultIntegrations(): IntegrationPlugin[] {
  return [
    {
      id: "vscode",
      name: "Visual Studio Code",
      description: "Open generated Creator Studio projects and workspaces directly in VS Code.",
      category: "editor",
      installed: false,
      enabled: false,
      status: "not-detected",
      permissions: ["files", "input"],
      executableHint: "code",
      lastCheckedAt: null,
    },
    {
      id: "explorer",
      name: "File Explorer / Finder",
      description:
        "Reveal exported projects, backups, and knowledge files in your OS file manager.",
      category: "system",
      installed: true,
      enabled: true,
      status: "available",
      permissions: ["files"],
      executableHint: process.platform === "win32" ? "explorer" : "open",
      lastCheckedAt: null,
    },
    {
      id: "firefox",
      name: "Mozilla Firefox",
      description: "Open local previews and documentation links in Firefox.",
      category: "browser",
      installed: false,
      enabled: false,
      status: "not-detected",
      permissions: ["browser"],
      executableHint: "firefox",
      lastCheckedAt: null,
    },
    {
      id: "chrome",
      name: "Google Chrome",
      description: "Open web previews and developer URLs in Chrome.",
      category: "browser",
      installed: false,
      enabled: false,
      status: "not-detected",
      permissions: ["browser"],
      executableHint: "chrome",
      lastCheckedAt: null,
    },
    {
      id: "notepad",
      name: "Notepad / TextEdit",
      description: "Open plain-text notes and dictation exports in your system text editor.",
      category: "editor",
      installed: false,
      enabled: false,
      status: "not-detected",
      permissions: ["files"],
      executableHint: process.platform === "win32" ? "notepad" : "open",
      lastCheckedAt: null,
    },
    {
      id: "spotify",
      name: "Spotify",
      description: "Launch Spotify desktop app when approved.",
      category: "media",
      installed: false,
      enabled: false,
      status: "not-detected",
      permissions: ["input"],
      executableHint: "spotify",
      lastCheckedAt: null,
    },
    {
      id: "github",
      name: "GitHub CLI & Releases",
      description: "Inspect repository status and check ONYX release tags.",
      category: "developer",
      installed: false,
      enabled: true,
      status: "not-detected",
      permissions: ["browser", "files"],
      executableHint: "gh",
      lastCheckedAt: null,
    },
  ];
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
      const parsed = JSON.parse(raw) as Partial<OnyxDatabaseSchema>;
      return this.mergeWithDefaults(defaults, parsed);
    } catch {
      const bakPath = `${this.dbPath}.bak`;
      if (fs.existsSync(bakPath)) {
        try {
          const bakRaw = fs.readFileSync(bakPath, "utf-8");
          const parsedBak = JSON.parse(bakRaw) as Partial<OnyxDatabaseSchema>;
          return this.mergeWithDefaults(defaults, parsedBak);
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
    return {
      version: parsed.version ?? defaults.version,
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
        faceCustomization: {
          ...defaults.settings.faceCustomization,
          ...(parsed.settings?.faceCustomization ?? {}),
        },
        voice: {
          ...defaults.settings.voice,
          ...(parsed.settings?.voice ?? {}),
        },
        background: {
          ...defaults.settings.background,
          ...(parsed.settings?.background ?? {}),
        },
        shortcuts: {
          ...defaults.settings.shortcuts,
          ...(parsed.settings?.shortcuts ?? {}),
        },
        updates: {
          ...defaults.settings.updates,
          ...(parsed.settings?.updates ?? {}),
        },
      },
      providers: {
        ...defaults.providers,
        ...(parsed.providers ?? {}),
      },
      conversations: Array.isArray(parsed.conversations)
        ? parsed.conversations
        : defaults.conversations,
      memories: Array.isArray(parsed.memories) ? parsed.memories : defaults.memories,
      knowledge: Array.isArray(parsed.knowledge) ? parsed.knowledge : defaults.knowledge,
      projects: Array.isArray(parsed.projects) ? parsed.projects : defaults.projects,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : defaults.tasks,
      approvals: Array.isArray(parsed.approvals) ? parsed.approvals : defaults.approvals,
      permissions:
        Array.isArray(parsed.permissions) && parsed.permissions.length > 0
          ? parsed.permissions
          : defaults.permissions,
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : defaults.auditLog,
      integrations:
        Array.isArray(parsed.integrations) && parsed.integrations.length > 0
          ? parsed.integrations
          : defaults.integrations,
      notifications: Array.isArray(parsed.notifications)
        ? parsed.notifications
        : defaults.notifications,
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
