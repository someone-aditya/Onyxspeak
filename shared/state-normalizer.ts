import type {
  AgentApprovalRequest,
  AgentDefinition,
  AgentExecution,
  AgentPermissionMode,
  AgentPermissionPolicy,
  AppSettings,
  ApplicationInformation,
  AdaptiveRoutingStats,
  AuditLogEntry,
  CodePatchHunk,
  CodingWorkspaceConfig,
  ComputerEvent,
  ComputerExecution,
  ComputerPermission,
  ComputerWorkflow,
  Conversation,
  CoreModuleInfo,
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
  LocalRuntimeDiagnostic,
  MemoryCategory,
  MemoryItem,
  MemoryRecord,
  ModelInfo,
  NotificationItem,
  OnyxLogEntry,
  OnyxProject,
  OnyxWorkspace,
  OperatingMode,
  PendingApproval,
  PermissionGrant,
  ProviderConfig,
  ProviderId,
  ResearchProject,
  RoutingDecisionRecord,
  RoutingPreference,
  RoutingSettings,
  SttProviderId,
  TaskCategory,
  TaskItem,
  TaskModelAssignment,
  TestRunRecord,
  ToolExecutionRecord,
  UserProfile,
  VisionObservation,
  VoiceMode,
} from "./types";

export const TASK_CATEGORIES: readonly TaskCategory[] = [
  "general",
  "reasoning",
  "coding",
  "research",
  "summarization",
  "document-analysis",
  "creative-writing",
  "productivity",
] as const;

export const ROUTING_PREFERENCES: readonly RoutingPreference[] = [
  "local-first",
  "cloud-first",
  "balanced",
  "privacy-first",
  "performance-first",
  "manual",
] as const;

export const PROVIDER_IDS: readonly ProviderId[] = [
  "gemini",
  "openrouter",
  "custom",
  "ollama",
  "lmstudio",
] as const;

const OPERATING_MODES = new Set<OperatingMode>(["online", "offline", "auto"]);
const THEME_ACCENTS = new Set<AppSettings["themeAccent"]>(["cyan", "violet", "silver"]);
const VOICE_MODES = new Set<VoiceMode>(["conversation", "dictation", "command", "creation"]);
const STT_PROVIDERS = new Set<SttProviderId>([
  "auto",
  "whisper-local",
  "windows-speech",
  "openai-whisper",
  "gemini",
]);
const PROVIDER_STATUSES = new Set<ProviderConfig["status"]>([
  "connected",
  "error",
  "unconfigured",
  "offline",
]);
const PERSONALITIES = new Set<UserProfile["personality"]>([
  "balanced",
  "concise",
  "analytical",
  "creative",
]);
const PARTICLE_DENSITIES = new Set<AppSettings["faceCustomization"]["particleDensity"]>([
  "low",
  "balanced",
  "high",
]);
const INTERRUPTION_SENSITIVITIES = new Set<AppSettings["voice"]["interruptionSensitivity"]>([
  "low",
  "medium",
  "high",
]);

export const AGENT_PERMISSION_MODES = new Set<AgentPermissionMode>([
  "observe",
  "assist",
  "execute",
]);

export const AGENT_DEFINITIONS: readonly AgentDefinition[] = [
  {
    id: "general",
    name: "General Assistant Agent",
    description:
      "Multi-step reasoning and orchestration across calculation, date/time, system checks, knowledge search, and web lookup.",
    defaultTaskCategory: "general",
    allowedTools: [
      "calculator",
      "datetime",
      "web-search",
      "knowledge-search",
      "model-info",
      "system-info",
    ],
    canDelegateTo: ["research", "document", "productivity"],
    approvalRequiredForHighRisk: true,
  },
  {
    id: "research",
    name: "Research Agent",
    description:
      "Investigates topics by combining live web search, local Knowledge Library search, and structured document analysis.",
    defaultTaskCategory: "research",
    allowedTools: [
      "web-search",
      "browser-inspect",
      "research-run",
      "knowledge-search",
      "document-analysis",
      "file-read",
      "datetime",
      "model-info",
    ],
    canDelegateTo: ["document"],
    approvalRequiredForHighRisk: true,
  },
  {
    id: "coding",
    name: "Coding Agent",
    description:
      "Inspects approved project files, computes metrics, checks active models, and scaffolds files cleanly with approval gates.",
    defaultTaskCategory: "coding",
    allowedTools: [
      "file-read",
      "file-creation",
      "knowledge-search",
      "document-analysis",
      "calculator",
      "model-info",
      "system-info",
    ],
    canDelegateTo: ["document"],
    approvalRequiredForHighRisk: true,
  },
  {
    id: "document",
    name: "Document Agent",
    description:
      "Analyzes local documents, extracts summaries, searches Knowledge collections, and exports structured reports.",
    defaultTaskCategory: "document-analysis",
    allowedTools: [
      "knowledge-search",
      "document-analysis",
      "file-read",
      "file-creation",
      "calculator",
    ],
    canDelegateTo: [],
    approvalRequiredForHighRisk: true,
  },
  {
    id: "productivity",
    name: "Productivity Agent",
    description:
      "Turns goals and local context into structured action plans, checklists, schedules, and approved notes/files.",
    defaultTaskCategory: "productivity",
    allowedTools: [
      "datetime",
      "calculator",
      "knowledge-search",
      "file-creation",
      "app-discovery",
      "project-task-add",
    ],
    canDelegateTo: ["document"],
    approvalRequiredForHighRisk: true,
  },
  {
    id: "computer-operations",
    name: "Computer Operations Agent",
    description:
      "Audited host inspection, app discovery, screen vision, safe browser inspection, and approval-gated app launch or folder operations.",
    defaultTaskCategory: "productivity",
    allowedTools: [
      "system-info",
      "app-discovery",
      "app-launch",
      "visual-inspect",
      "browser-inspect",
      "workspace-organize",
      "file-read",
      "file-creation",
      "datetime",
    ],
    canDelegateTo: [],
    approvalRequiredForHighRisk: true,
  },
] as const;

export interface NormalizedDesktopAppState {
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
  vaultStatus: { encryptionAvailable: boolean; backendName: string };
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
  coreModules?: CoreModuleInfo[];
  coreLogs?: OnyxLogEntry[];
}

export interface NormalizedLocalRuntimes {
  ollama: LocalRuntimeDiagnostic;
  lmstudio: LocalRuntimeDiagnostic;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value);
}

export function createDefaultRoutingSettings(): RoutingSettings {
  return {
    preference: "balanced",
    requestTimeoutMs: 45000,
    maxRetries: 2,
    allowAutoFallback: true,
    allowCloudDocumentContext: false,
  };
}

const ROUTING_PREFERENCE_SET = new Set<RoutingPreference>(ROUTING_PREFERENCES);
const TASK_CATEGORY_SET = new Set<TaskCategory>(TASK_CATEGORIES);

export function createDefaultAgentPolicy(): AgentPermissionPolicy {
  return {
    mode: "assist",
    approvedFolders: [],
    allowedAppIds: ["explorer", "vscode", "notepad"],
    allowWebSearch: true,
    maxSteps: 8,
    maxDurationMs: 120000,
    maxDelegationDepth: 2,
  };
}

export function normalizeAgentPolicy(raw: unknown): AgentPermissionPolicy {
  const base = createDefaultAgentPolicy();
  if (!isRecord(raw)) return base;
  return {
    mode:
      typeof raw["mode"] === "string" &&
      AGENT_PERMISSION_MODES.has(raw["mode"] as AgentPermissionMode)
        ? (raw["mode"] as AgentPermissionMode)
        : base.mode,
    approvedFolders: Array.isArray(raw["approvedFolders"])
      ? raw["approvedFolders"].filter(
          (p): p is string => typeof p === "string" && p.trim().length > 0,
        )
      : base.approvedFolders,
    allowedAppIds: Array.isArray(raw["allowedAppIds"])
      ? raw["allowedAppIds"].filter(
          (id): id is string => typeof id === "string" && id.trim().length > 0,
        )
      : base.allowedAppIds,
    allowWebSearch:
      typeof raw["allowWebSearch"] === "boolean" ? raw["allowWebSearch"] : base.allowWebSearch,
    maxSteps:
      typeof raw["maxSteps"] === "number" && Number.isFinite(raw["maxSteps"])
        ? Math.max(1, Math.min(20, Math.round(raw["maxSteps"])))
        : base.maxSteps,
    maxDurationMs:
      typeof raw["maxDurationMs"] === "number" && Number.isFinite(raw["maxDurationMs"])
        ? Math.max(5000, Math.min(600000, Math.round(raw["maxDurationMs"])))
        : base.maxDurationMs,
    maxDelegationDepth:
      typeof raw["maxDelegationDepth"] === "number" && Number.isFinite(raw["maxDelegationDepth"])
        ? Math.max(0, Math.min(4, Math.round(raw["maxDelegationDepth"])))
        : base.maxDelegationDepth,
  };
}

export function createDefaultComputerPermission(): ComputerPermission {
  return {
    mode: "assist",
    allowScreenCapture: false,
    allowCloudVision: false,
    allowApplicationLaunch: false,
    allowBrowserInspection: true,
    approvedApps: ["vscode", "explorer", "notepad"],
    approvedDirectories: [],
  };
}

export function normalizeComputerPermission(raw: unknown): ComputerPermission {
  const base = createDefaultComputerPermission();
  if (!isRecord(raw)) return base;
  return {
    mode:
      typeof raw["mode"] === "string" &&
      AGENT_PERMISSION_MODES.has(raw["mode"] as AgentPermissionMode)
        ? (raw["mode"] as AgentPermissionMode)
        : base.mode,
    allowScreenCapture:
      typeof raw["allowScreenCapture"] === "boolean"
        ? raw["allowScreenCapture"]
        : base.allowScreenCapture,
    allowCloudVision:
      typeof raw["allowCloudVision"] === "boolean"
        ? raw["allowCloudVision"]
        : base.allowCloudVision,
    allowApplicationLaunch:
      typeof raw["allowApplicationLaunch"] === "boolean"
        ? raw["allowApplicationLaunch"]
        : base.allowApplicationLaunch,
    allowBrowserInspection:
      typeof raw["allowBrowserInspection"] === "boolean"
        ? raw["allowBrowserInspection"]
        : base.allowBrowserInspection,
    approvedApps: Array.isArray(raw["approvedApps"])
      ? raw["approvedApps"].filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      : base.approvedApps,
    approvedDirectories: Array.isArray(raw["approvedDirectories"])
      ? raw["approvedDirectories"].filter(
          (x): x is string => typeof x === "string" && x.trim().length > 0,
        )
      : base.approvedDirectories,
  };
}

export function createDefaultCodingWorkspace(): CodingWorkspaceConfig {
  return {
    projectRootPath: null,
    openFiles: [],
    activeFilePath: null,
    fontSize: 13,
    wrapLines: false,
  };
}

export function normalizeCodingWorkspace(raw: unknown): CodingWorkspaceConfig {
  const base = createDefaultCodingWorkspace();
  if (!isRecord(raw)) return base;
  return {
    projectRootPath: typeof raw["projectRootPath"] === "string" ? raw["projectRootPath"] : null,
    openFiles: Array.isArray(raw["openFiles"])
      ? raw["openFiles"].filter((f): f is string => typeof f === "string")
      : [],
    activeFilePath: typeof raw["activeFilePath"] === "string" ? raw["activeFilePath"] : null,
    fontSize:
      typeof raw["fontSize"] === "number" && Number.isFinite(raw["fontSize"])
        ? Math.max(10, Math.min(22, Math.round(raw["fontSize"])))
        : base.fontSize,
    wrapLines: typeof raw["wrapLines"] === "boolean" ? raw["wrapLines"] : base.wrapLines,
  };
}

export const DEFAULT_WORKSPACE_ID = "default-workspace";

export function createDefaultWorkspace(): OnyxWorkspace {
  const now = new Date(0).toISOString();
  return {
    id: DEFAULT_WORKSPACE_ID,
    name: "Personal Workspace",
    description: "Default ONYX AI operating workspace",
    projectId: null,
    activeView: "home",
    linkedCollectionIds: [],
    linkedMemoryIds: [],
    codingRootPath: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultLearningSettings(): LearningSettings {
  return {
    adaptiveRoutingEnabled: true,
    collectMeasuredTelemetry: true,
  };
}

export function normalizeLearningSettings(raw: unknown): LearningSettings {
  const base = createDefaultLearningSettings();
  if (!isRecord(raw)) return base;
  return {
    adaptiveRoutingEnabled:
      typeof raw["adaptiveRoutingEnabled"] === "boolean"
        ? raw["adaptiveRoutingEnabled"]
        : base.adaptiveRoutingEnabled,
    collectMeasuredTelemetry:
      typeof raw["collectMeasuredTelemetry"] === "boolean"
        ? raw["collectMeasuredTelemetry"]
        : base.collectMeasuredTelemetry,
  };
}

export const MEMORY_CATEGORIES: readonly MemoryCategory[] = [
  "user-preference",
  "project-memory",
  "important-instruction",
  "frequent-info",
  "workflow-preference",
  "explicit-fact",
] as const;

export const DEFAULT_KNOWLEDGE_COLLECTION_ID = "default";

export function createDefaultKnowledgeCollection(): KnowledgeCollection {
  const now = new Date(0).toISOString();
  return {
    id: DEFAULT_KNOWLEDGE_COLLECTION_ID,
    name: "General",
    description: "Default local Knowledge Library collection",
    createdAt: now,
    updatedAt: now,
  };
}

export function mapLegacyMemoryCategory(cat: MemoryItem["category"]): MemoryCategory {
  switch (cat) {
    case "preference":
      return "user-preference";
    case "project":
      return "project-memory";
    case "workflow":
      return "workflow-preference";
    case "fact":
    default:
      return "explicit-fact";
  }
}

export function mapMemoryCategoryToLegacy(cat: MemoryCategory): MemoryItem["category"] {
  switch (cat) {
    case "user-preference":
    case "important-instruction":
      return "preference";
    case "project-memory":
      return "project";
    case "workflow-preference":
      return "workflow";
    case "frequent-info":
    case "explicit-fact":
    default:
      return "fact";
  }
}

export function createDefaultIntelligenceMetrics(): IntelligenceMetrics {
  return {
    totalRequests: 0,
    totalSuccess: 0,
    totalFailures: 0,
    totalFallbacks: 0,
    avgLatencyMs: 0,
    totalPromptTokens: 0,
    totalCompletionTokens: 0,
    byProvider: {},
    byCategory: {},
    lastUpdatedAt: null,
  };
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
    routing: createDefaultRoutingSettings(),
    taskModelAssignments: {},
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
      micDeviceId: "",
      sttProvider: "auto",
      sttEndpoint: "https://api.openai.com/v1",
      sttModel: "whisper-1",
      sttLanguage: "en",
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

export function createDefaultIntegrations(platform = "win32"): IntegrationPlugin[] {
  const isWin = platform === "win32";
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
      executableHint: isWin ? "explorer" : "open",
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
      executableHint: isWin ? "notepad" : "open",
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

export function createDefaultLocalRuntimeDiagnostic(
  providerId: "ollama" | "lmstudio",
): LocalRuntimeDiagnostic {
  return providerId === "ollama"
    ? {
        providerId: "ollama",
        installed: false,
        running: false,
        connected: false,
        modelReady: false,
        endpoint: "http://127.0.0.1:11434",
        version: null,
        models: [],
        error: "Ollama runtime has not been probed yet.",
        downloadUrl: "https://ollama.com/download",
      }
    : {
        providerId: "lmstudio",
        installed: false,
        running: false,
        connected: false,
        modelReady: false,
        endpoint: "http://127.0.0.1:1234/v1",
        version: null,
        models: [],
        error: "LM Studio runtime has not been probed yet.",
        downloadUrl: "https://lmstudio.ai/",
      };
}

export function normalizeProviderConfig(id: ProviderId, raw: unknown): ProviderConfig {
  const base = createDefaultProviders()[id];
  if (!isRecord(raw)) {
    return base;
  }

  const endpoint =
    typeof raw["endpoint"] === "string" && raw["endpoint"].trim().length > 0
      ? raw["endpoint"].trim()
      : base.endpoint;

  const status =
    typeof raw["status"] === "string" &&
    PROVIDER_STATUSES.has(raw["status"] as ProviderConfig["status"])
      ? (raw["status"] as ProviderConfig["status"])
      : base.status;

  return {
    id: base.id,
    name: typeof raw["name"] === "string" && raw["name"].trim() ? raw["name"].trim() : base.name,
    kind: base.kind,
    enabled: typeof raw["enabled"] === "boolean" ? raw["enabled"] : base.enabled,
    endpoint,
    hasApiKey:
      base.kind === "cloud" && typeof raw["hasApiKey"] === "boolean" ? raw["hasApiKey"] : false,
    defaultModel:
      typeof raw["defaultModel"] === "string" ? raw["defaultModel"].trim() : base.defaultModel,
    lastTestedAt: typeof raw["lastTestedAt"] === "string" ? raw["lastTestedAt"] : null,
    status,
    statusMessage:
      typeof raw["statusMessage"] === "string" ? raw["statusMessage"] : base.statusMessage,
  };
}

export function normalizeProviders(raw: unknown): Record<ProviderId, ProviderConfig> {
  const source = isRecord(raw) ? raw : {};
  return {
    gemini: normalizeProviderConfig("gemini", source["gemini"]),
    openrouter: normalizeProviderConfig("openrouter", source["openrouter"]),
    custom: normalizeProviderConfig("custom", source["custom"]),
    ollama: normalizeProviderConfig("ollama", source["ollama"]),
    lmstudio: normalizeProviderConfig("lmstudio", source["lmstudio"]),
  };
}

function normalizeProfiles(raw: unknown, fallback: UserProfile[]): UserProfile[] {
  if (!Array.isArray(raw)) return fallback;
  const normalized: UserProfile[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = typeof item["id"] === "string" && item["id"].trim() ? item["id"].trim() : "";
    if (!id) continue;
    normalized.push({
      id,
      name:
        typeof item["name"] === "string" && item["name"].trim()
          ? item["name"].trim()
          : "Primary Profile",
      assistantName:
        typeof item["assistantName"] === "string" && item["assistantName"].trim()
          ? item["assistantName"].trim()
          : "ONYX",
      personality:
        typeof item["personality"] === "string" &&
        PERSONALITIES.has(item["personality"] as UserProfile["personality"])
          ? (item["personality"] as UserProfile["personality"])
          : "balanced",
    });
  }
  return normalized.length > 0 ? normalized : fallback;
}

export function normalizeSettings(
  raw: unknown,
  providers?: Record<ProviderId, ProviderConfig>,
): AppSettings {
  const defaults = createDefaultSettings();
  const src = isRecord(raw) ? raw : {};

  const profiles = normalizeProfiles(src["profiles"], defaults.profiles);
  const rawActiveProfileId =
    typeof src["activeProfileId"] === "string" ? src["activeProfileId"] : defaults.activeProfileId;
  const activeProfileId = profiles.some((p) => p.id === rawActiveProfileId)
    ? rawActiveProfileId
    : profiles[0]!.id;

  const operatingMode =
    typeof src["operatingMode"] === "string" &&
    OPERATING_MODES.has(src["operatingMode"] as OperatingMode)
      ? (src["operatingMode"] as OperatingMode)
      : defaults.operatingMode;

  let activeProviderId = isProviderId(src["activeProviderId"])
    ? src["activeProviderId"]
    : defaults.activeProviderId;
  if (providers && !providers[activeProviderId]) {
    activeProviderId = defaults.activeProviderId;
  }

  const rawRouting = isRecord(src["routing"]) ? src["routing"] : {};
  const routingDefaults = createDefaultRoutingSettings();
  const routing: RoutingSettings = {
    preference:
      typeof rawRouting["preference"] === "string" &&
      ROUTING_PREFERENCE_SET.has(rawRouting["preference"] as RoutingPreference)
        ? (rawRouting["preference"] as RoutingPreference)
        : routingDefaults.preference,
    requestTimeoutMs:
      typeof rawRouting["requestTimeoutMs"] === "number" &&
      Number.isFinite(rawRouting["requestTimeoutMs"]) &&
      rawRouting["requestTimeoutMs"] >= 3000
        ? Math.min(300000, Math.round(rawRouting["requestTimeoutMs"]))
        : routingDefaults.requestTimeoutMs,
    maxRetries:
      typeof rawRouting["maxRetries"] === "number" &&
      Number.isFinite(rawRouting["maxRetries"]) &&
      rawRouting["maxRetries"] >= 0
        ? Math.min(5, Math.round(rawRouting["maxRetries"]))
        : routingDefaults.maxRetries,
    allowAutoFallback:
      typeof rawRouting["allowAutoFallback"] === "boolean"
        ? rawRouting["allowAutoFallback"]
        : routingDefaults.allowAutoFallback,
    allowCloudDocumentContext:
      typeof rawRouting["allowCloudDocumentContext"] === "boolean"
        ? rawRouting["allowCloudDocumentContext"]
        : routingDefaults.allowCloudDocumentContext,
  };

  const taskModelAssignments: Partial<Record<TaskCategory, TaskModelAssignment>> = {};
  if (isRecord(src["taskModelAssignments"])) {
    for (const [cat, val] of Object.entries(src["taskModelAssignments"])) {
      if (!TASK_CATEGORY_SET.has(cat as TaskCategory) || !isRecord(val)) continue;
      if (
        isProviderId(val["providerId"]) &&
        typeof val["modelId"] === "string" &&
        val["modelId"].trim()
      ) {
        taskModelAssignments[cat as TaskCategory] = {
          providerId: val["providerId"],
          modelId: val["modelId"].trim(),
        };
      }
    }
  }

  const rawFace = isRecord(src["faceCustomization"]) ? src["faceCustomization"] : {};
  const rawVoice = isRecord(src["voice"]) ? src["voice"] : {};
  const rawBg = isRecord(src["background"]) ? src["background"] : {};
  const rawShortcuts = isRecord(src["shortcuts"]) ? src["shortcuts"] : {};
  const rawUpdates = isRecord(src["updates"]) ? src["updates"] : {};

  return {
    onboardingCompleted:
      typeof src["onboardingCompleted"] === "boolean"
        ? src["onboardingCompleted"]
        : defaults.onboardingCompleted,
    activeProfileId,
    profiles,
    operatingMode,
    autoAllowLocalFallback:
      typeof src["autoAllowLocalFallback"] === "boolean"
        ? src["autoAllowLocalFallback"]
        : defaults.autoAllowLocalFallback,
    activeProviderId,
    activeModelId:
      typeof src["activeModelId"] === "string" ? src["activeModelId"] : defaults.activeModelId,
    favoriteModelKeys: Array.isArray(src["favoriteModelKeys"])
      ? src["favoriteModelKeys"].filter((k): k is string => typeof k === "string")
      : defaults.favoriteModelKeys,
    routing,
    taskModelAssignments,
    memoryEnabled:
      typeof src["memoryEnabled"] === "boolean" ? src["memoryEnabled"] : defaults.memoryEnabled,
    privateMode:
      typeof src["privateMode"] === "boolean" ? src["privateMode"] : defaults.privateMode,
    themeAccent:
      typeof src["themeAccent"] === "string" &&
      THEME_ACCENTS.has(src["themeAccent"] as AppSettings["themeAccent"])
        ? (src["themeAccent"] as AppSettings["themeAccent"])
        : defaults.themeAccent,
    faceCustomization: {
      faceColor:
        typeof rawFace["faceColor"] === "string" && rawFace["faceColor"].trim()
          ? rawFace["faceColor"]
          : defaults.faceCustomization.faceColor,
      eyeColor:
        typeof rawFace["eyeColor"] === "string" && rawFace["eyeColor"].trim()
          ? rawFace["eyeColor"]
          : defaults.faceCustomization.eyeColor,
      particleDensity:
        typeof rawFace["particleDensity"] === "string" &&
        PARTICLE_DENSITIES.has(
          rawFace["particleDensity"] as AppSettings["faceCustomization"]["particleDensity"],
        )
          ? (rawFace["particleDensity"] as AppSettings["faceCustomization"]["particleDensity"])
          : defaults.faceCustomization.particleDensity,
      animationIntensity:
        typeof rawFace["animationIntensity"] === "number" &&
        Number.isFinite(rawFace["animationIntensity"])
          ? rawFace["animationIntensity"]
          : defaults.faceCustomization.animationIntensity,
      wireframeOpacity:
        typeof rawFace["wireframeOpacity"] === "number" &&
        Number.isFinite(rawFace["wireframeOpacity"])
          ? rawFace["wireframeOpacity"]
          : defaults.faceCustomization.wireframeOpacity,
      faceScale:
        typeof rawFace["faceScale"] === "number" && Number.isFinite(rawFace["faceScale"])
          ? rawFace["faceScale"]
          : defaults.faceCustomization.faceScale,
      visualEffects:
        typeof rawFace["visualEffects"] === "boolean"
          ? rawFace["visualEffects"]
          : defaults.faceCustomization.visualEffects,
    },
    voice: {
      mode:
        typeof rawVoice["mode"] === "string" && VOICE_MODES.has(rawVoice["mode"] as VoiceMode)
          ? (rawVoice["mode"] as VoiceMode)
          : defaults.voice.mode,
      continuousListening:
        typeof rawVoice["continuousListening"] === "boolean"
          ? rawVoice["continuousListening"]
          : defaults.voice.continuousListening,
      bargeInEnabled:
        typeof rawVoice["bargeInEnabled"] === "boolean"
          ? rawVoice["bargeInEnabled"]
          : defaults.voice.bargeInEnabled,
      interruptionSensitivity:
        typeof rawVoice["interruptionSensitivity"] === "string" &&
        INTERRUPTION_SENSITIVITIES.has(
          rawVoice["interruptionSensitivity"] as AppSettings["voice"]["interruptionSensitivity"],
        )
          ? (rawVoice["interruptionSensitivity"] as AppSettings["voice"]["interruptionSensitivity"])
          : defaults.voice.interruptionSensitivity,
      wakeWordEnabled:
        typeof rawVoice["wakeWordEnabled"] === "boolean"
          ? rawVoice["wakeWordEnabled"]
          : defaults.voice.wakeWordEnabled,
      wakeWord:
        typeof rawVoice["wakeWord"] === "string" ? rawVoice["wakeWord"] : defaults.voice.wakeWord,
      ttsEnabled:
        typeof rawVoice["ttsEnabled"] === "boolean"
          ? rawVoice["ttsEnabled"]
          : defaults.voice.ttsEnabled,
      ttsVoice:
        typeof rawVoice["ttsVoice"] === "string" ? rawVoice["ttsVoice"] : defaults.voice.ttsVoice,
      ttsRate:
        typeof rawVoice["ttsRate"] === "number" && Number.isFinite(rawVoice["ttsRate"])
          ? rawVoice["ttsRate"]
          : defaults.voice.ttsRate,
      backgroundListening:
        typeof rawVoice["backgroundListening"] === "boolean"
          ? rawVoice["backgroundListening"]
          : defaults.voice.backgroundListening,
      whisperBinaryPath:
        typeof rawVoice["whisperBinaryPath"] === "string"
          ? rawVoice["whisperBinaryPath"]
          : defaults.voice.whisperBinaryPath,
      whisperModelPath:
        typeof rawVoice["whisperModelPath"] === "string"
          ? rawVoice["whisperModelPath"]
          : defaults.voice.whisperModelPath,
      micDeviceId:
        typeof rawVoice["micDeviceId"] === "string"
          ? rawVoice["micDeviceId"]
          : defaults.voice.micDeviceId,
      sttProvider:
        typeof rawVoice["sttProvider"] === "string" &&
        STT_PROVIDERS.has(rawVoice["sttProvider"] as SttProviderId)
          ? (rawVoice["sttProvider"] as SttProviderId)
          : defaults.voice.sttProvider,
      sttEndpoint:
        typeof rawVoice["sttEndpoint"] === "string" && rawVoice["sttEndpoint"].trim()
          ? rawVoice["sttEndpoint"].trim()
          : defaults.voice.sttEndpoint,
      sttModel:
        typeof rawVoice["sttModel"] === "string" && rawVoice["sttModel"].trim()
          ? rawVoice["sttModel"].trim()
          : defaults.voice.sttModel,
      sttLanguage:
        typeof rawVoice["sttLanguage"] === "string" && rawVoice["sttLanguage"].trim()
          ? rawVoice["sttLanguage"].trim()
          : defaults.voice.sttLanguage,
    },
    background: {
      launchAtStartup:
        typeof rawBg["launchAtStartup"] === "boolean"
          ? rawBg["launchAtStartup"]
          : defaults.background.launchAtStartup,
      minimizeToTray:
        typeof rawBg["minimizeToTray"] === "boolean"
          ? rawBg["minimizeToTray"]
          : defaults.background.minimizeToTray,
      closeToTray:
        typeof rawBg["closeToTray"] === "boolean"
          ? rawBg["closeToTray"]
          : defaults.background.closeToTray,
      showFloatingFace:
        typeof rawBg["showFloatingFace"] === "boolean"
          ? rawBg["showFloatingFace"]
          : defaults.background.showFloatingFace,
      floatingAlwaysOnTop:
        typeof rawBg["floatingAlwaysOnTop"] === "boolean"
          ? rawBg["floatingAlwaysOnTop"]
          : defaults.background.floatingAlwaysOnTop,
      notificationsEnabled:
        typeof rawBg["notificationsEnabled"] === "boolean"
          ? rawBg["notificationsEnabled"]
          : defaults.background.notificationsEnabled,
    },
    shortcuts: {
      toggleWindow:
        typeof rawShortcuts["toggleWindow"] === "string" && rawShortcuts["toggleWindow"].trim()
          ? rawShortcuts["toggleWindow"]
          : defaults.shortcuts.toggleWindow,
      toggleVoice:
        typeof rawShortcuts["toggleVoice"] === "string" && rawShortcuts["toggleVoice"].trim()
          ? rawShortcuts["toggleVoice"]
          : defaults.shortcuts.toggleVoice,
      emergencyStop:
        typeof rawShortcuts["emergencyStop"] === "string" && rawShortcuts["emergencyStop"].trim()
          ? rawShortcuts["emergencyStop"]
          : defaults.shortcuts.emergencyStop,
    },
    updates: {
      channel:
        rawUpdates["channel"] === "beta" || rawUpdates["channel"] === "stable"
          ? rawUpdates["channel"]
          : defaults.updates.channel,
      autoCheck:
        typeof rawUpdates["autoCheck"] === "boolean"
          ? rawUpdates["autoCheck"]
          : defaults.updates.autoCheck,
      dismissedVersion:
        typeof rawUpdates["dismissedVersion"] === "string" ? rawUpdates["dismissedVersion"] : null,
    },
    developerMode:
      typeof src["developerMode"] === "boolean" ? src["developerMode"] : defaults.developerMode,
  };
}

export function normalizeCachedModels(raw: unknown): Record<ProviderId, ModelInfo[]> {
  const result: Record<ProviderId, ModelInfo[]> = {
    gemini: [],
    openrouter: [],
    custom: [],
    ollama: [],
    lmstudio: [],
  };
  if (!isRecord(raw)) return result;
  for (const id of PROVIDER_IDS) {
    const list = raw[id];
    if (Array.isArray(list)) {
      result[id] = list.filter((m): m is ModelInfo => isRecord(m) && typeof m["id"] === "string");
    }
  }
  return result;
}

export function normalizeVaultStatus(raw: unknown): {
  encryptionAvailable: boolean;
  backendName: string;
} {
  if (!isRecord(raw)) {
    return { encryptionAvailable: false, backendName: "OS Keyring (Unavailable)" };
  }
  return {
    encryptionAvailable:
      typeof raw["encryptionAvailable"] === "boolean" ? raw["encryptionAvailable"] : false,
    backendName:
      typeof raw["backendName"] === "string" && raw["backendName"].trim()
        ? raw["backendName"]
        : "OS Keyring",
  };
}

function normalizeLocalRuntimeDiagnostic(
  providerId: "ollama" | "lmstudio",
  raw: unknown,
): LocalRuntimeDiagnostic {
  const base = createDefaultLocalRuntimeDiagnostic(providerId);
  if (!isRecord(raw)) return base;
  return {
    providerId,
    installed: typeof raw["installed"] === "boolean" ? raw["installed"] : base.installed,
    running: typeof raw["running"] === "boolean" ? raw["running"] : base.running,
    connected: typeof raw["connected"] === "boolean" ? raw["connected"] : base.connected,
    modelReady: typeof raw["modelReady"] === "boolean" ? raw["modelReady"] : base.modelReady,
    endpoint:
      typeof raw["endpoint"] === "string" && raw["endpoint"].trim()
        ? raw["endpoint"].trim()
        : base.endpoint,
    version: typeof raw["version"] === "string" ? raw["version"] : null,
    models: Array.isArray(raw["models"])
      ? raw["models"].filter((m): m is ModelInfo => isRecord(m) && typeof m["id"] === "string")
      : [],
    error: typeof raw["error"] === "string" ? raw["error"] : null,
    downloadUrl:
      typeof raw["downloadUrl"] === "string" && raw["downloadUrl"].trim()
        ? raw["downloadUrl"]
        : base.downloadUrl,
  };
}

export function normalizeLocalRuntimes(raw: unknown): NormalizedLocalRuntimes {
  const src = isRecord(raw) ? raw : {};
  return {
    ollama: normalizeLocalRuntimeDiagnostic("ollama", src["ollama"]),
    lmstudio: normalizeLocalRuntimeDiagnostic("lmstudio", src["lmstudio"]),
  };
}

export function normalizeIntelligenceMetrics(raw: unknown): IntelligenceMetrics {
  const base = createDefaultIntelligenceMetrics();
  if (!isRecord(raw)) return base;
  return {
    totalRequests: typeof raw["totalRequests"] === "number" ? raw["totalRequests"] : 0,
    totalSuccess: typeof raw["totalSuccess"] === "number" ? raw["totalSuccess"] : 0,
    totalFailures: typeof raw["totalFailures"] === "number" ? raw["totalFailures"] : 0,
    totalFallbacks: typeof raw["totalFallbacks"] === "number" ? raw["totalFallbacks"] : 0,
    avgLatencyMs: typeof raw["avgLatencyMs"] === "number" ? raw["avgLatencyMs"] : 0,
    totalPromptTokens: typeof raw["totalPromptTokens"] === "number" ? raw["totalPromptTokens"] : 0,
    totalCompletionTokens:
      typeof raw["totalCompletionTokens"] === "number" ? raw["totalCompletionTokens"] : 0,
    byProvider: isRecord(raw["byProvider"])
      ? (raw["byProvider"] as IntelligenceMetrics["byProvider"])
      : {},
    byCategory: isRecord(raw["byCategory"])
      ? (raw["byCategory"] as IntelligenceMetrics["byCategory"])
      : {},
    lastUpdatedAt: typeof raw["lastUpdatedAt"] === "string" ? raw["lastUpdatedAt"] : null,
  };
}

export function normalizeDesktopAppState(raw: unknown): NormalizedDesktopAppState {
  const src = isRecord(raw) ? raw : {};
  const providers = normalizeProviders(src["providers"]);
  const settings = normalizeSettings(src["settings"], providers);

  return {
    version:
      typeof src["version"] === "number" && Number.isFinite(src["version"]) ? src["version"] : 2,
    settings,
    providers,
    conversations: Array.isArray(src["conversations"])
      ? (src["conversations"] as Conversation[])
      : [],
    memories: Array.isArray(src["memories"]) ? (src["memories"] as MemoryItem[]) : [],
    knowledge: Array.isArray(src["knowledge"]) ? (src["knowledge"] as KnowledgeDocument[]) : [],
    projects: Array.isArray(src["projects"]) ? (src["projects"] as CreatorProject[]) : [],
    tasks: Array.isArray(src["tasks"]) ? (src["tasks"] as TaskItem[]) : [],
    approvals: Array.isArray(src["approvals"]) ? (src["approvals"] as PendingApproval[]) : [],
    permissions:
      Array.isArray(src["permissions"]) && src["permissions"].length > 0
        ? (src["permissions"] as PermissionGrant[])
        : createDefaultPermissions(),
    auditLog: Array.isArray(src["auditLog"]) ? (src["auditLog"] as AuditLogEntry[]) : [],
    integrations:
      Array.isArray(src["integrations"]) && src["integrations"].length > 0
        ? (src["integrations"] as IntegrationPlugin[])
        : createDefaultIntegrations(),
    notifications: Array.isArray(src["notifications"])
      ? (src["notifications"] as NotificationItem[])
      : [],
    vaultStatus: normalizeVaultStatus(src["vaultStatus"]),
    cachedModels: normalizeCachedModels(src["cachedModels"]),
    routingHistory: Array.isArray(src["routingHistory"])
      ? (src["routingHistory"] as RoutingDecisionRecord[])
      : [],
    intelligenceMetrics: normalizeIntelligenceMetrics(src["intelligenceMetrics"]),
    agentPolicy: normalizeAgentPolicy(src["agentPolicy"]),
    agentExecutions: Array.isArray(src["agentExecutions"])
      ? (src["agentExecutions"] as AgentExecution[])
      : [],
    agentApprovals: Array.isArray(src["agentApprovals"])
      ? (src["agentApprovals"] as AgentApprovalRequest[])
      : [],
    toolExecutions: Array.isArray(src["toolExecutions"])
      ? (src["toolExecutions"] as ToolExecutionRecord[])
      : [],
    memoryRecords: Array.isArray(src["memoryRecords"])
      ? (src["memoryRecords"] as MemoryRecord[])
      : [],
    knowledgeCollections:
      Array.isArray(src["knowledgeCollections"]) && src["knowledgeCollections"].length > 0
        ? (src["knowledgeCollections"] as KnowledgeCollection[])
        : [createDefaultKnowledgeCollection()],
    knowledgeChunks: Array.isArray(src["knowledgeChunks"])
      ? (src["knowledgeChunks"] as KnowledgeChunk[])
      : [],
    knowledgeDocMeta: isRecord(src["knowledgeDocMeta"])
      ? (src["knowledgeDocMeta"] as Record<string, KnowledgeDocumentMeta>)
      : {},
    knowledgeIndexingJobs: Array.isArray(src["knowledgeIndexingJobs"])
      ? (src["knowledgeIndexingJobs"] as KnowledgeIndexingJob[])
      : [],
    computerPermission: normalizeComputerPermission(src["computerPermission"]),
    discoveredApps: Array.isArray(src["discoveredApps"])
      ? (src["discoveredApps"] as ApplicationInformation[])
      : [],
    visionObservations: Array.isArray(src["visionObservations"])
      ? (src["visionObservations"] as VisionObservation[])
      : [],
    computerEvents: Array.isArray(src["computerEvents"])
      ? (src["computerEvents"] as ComputerEvent[])
      : [],
    computerExecutions: Array.isArray(src["computerExecutions"])
      ? (src["computerExecutions"] as ComputerExecution[])
      : [],
    computerWorkflows: Array.isArray(src["computerWorkflows"])
      ? (src["computerWorkflows"] as ComputerWorkflow[])
      : [],
    researchProjects: Array.isArray(src["researchProjects"])
      ? (src["researchProjects"] as ResearchProject[])
      : [],
    codingWorkspace: normalizeCodingWorkspace(src["codingWorkspace"]),
    codePatches: Array.isArray(src["codePatches"]) ? (src["codePatches"] as CodePatchHunk[]) : [],
    testRunLogs: Array.isArray(src["testRunLogs"]) ? (src["testRunLogs"] as TestRunRecord[]) : [],
    onyxProjects: Array.isArray(src["onyxProjects"]) ? (src["onyxProjects"] as OnyxProject[]) : [],
    workspaces:
      Array.isArray(src["workspaces"]) && src["workspaces"].length > 0
        ? (src["workspaces"] as OnyxWorkspace[])
        : [createDefaultWorkspace()],
    activeWorkspaceId:
      typeof src["activeWorkspaceId"] === "string" && src["activeWorkspaceId"].trim()
        ? src["activeWorkspaceId"]
        : DEFAULT_WORKSPACE_ID,
    generatedOutputs: Array.isArray(src["generatedOutputs"])
      ? (src["generatedOutputs"] as GeneratedOutputRecord[])
      : [],
    feedbackRecords: Array.isArray(src["feedbackRecords"])
      ? (src["feedbackRecords"] as FeedbackRecord[])
      : [],
    adaptiveRoutingStats: isRecord(src["adaptiveRoutingStats"])
      ? (src["adaptiveRoutingStats"] as Record<string, AdaptiveRoutingStats>)
      : {},
    learningSettings: normalizeLearningSettings(src["learningSettings"]),
    lastHardwareProfile: isRecord(src["lastHardwareProfile"])
      ? (src["lastHardwareProfile"] as unknown as HardwareProfile)
      : null,
    ...(Array.isArray(src["coreModules"])
      ? { coreModules: src["coreModules"] as CoreModuleInfo[] }
      : {}),
    ...(Array.isArray(src["coreLogs"]) ? { coreLogs: src["coreLogs"] as OnyxLogEntry[] } : {}),
  };
}
