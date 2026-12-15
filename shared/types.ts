export type FaceState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "happy"
  | "serious"
  | "error"
  | "executing"
  | "private";

export interface FaceCustomization {
  faceColor: string;
  eyeColor: string;
  particleDensity: "low" | "balanced" | "high";
  animationIntensity: number;
  wireframeOpacity: number;
  faceScale: number;
  visualEffects: boolean;
}

export type OperatingMode = "online" | "offline" | "auto";

export type ProviderId = "gemini" | "openrouter" | "custom" | "ollama" | "lmstudio";

export type ProviderKind = "cloud" | "local";

export type CapabilityKey = "text" | "vision" | "audio" | "streaming" | "tools";

export interface ModelCapabilities {
  text: boolean;
  vision: boolean;
  audio: boolean;
  streaming: boolean;
  tools: boolean;
}

export interface ModelInfo {
  id: string;
  name: string;
  providerId: ProviderId;
  pricing: "free" | "paid" | "local" | "unknown";
  capabilities: ModelCapabilities;
  contextWindow?: number;
  sizeLabel?: string;
  favorite?: boolean;
}

export interface ProviderConfig {
  id: ProviderId;
  name: string;
  kind: ProviderKind;
  enabled: boolean;
  endpoint: string;
  hasApiKey: boolean;
  defaultModel: string;
  lastTestedAt: string | null;
  status: "connected" | "error" | "unconfigured" | "offline";
  statusMessage: string;
}

export interface LocalRuntimeDiagnostic {
  providerId: "ollama" | "lmstudio";
  installed: boolean;
  running: boolean;
  connected: boolean;
  modelReady: boolean;
  endpoint: string;
  version: string | null;
  models: ModelInfo[];
  error: string | null;
  downloadUrl: string;
}

export type NavSectionId =
  | "home"
  | "assistant"
  | "mission-control"
  | "creator-studio"
  | "knowledge-library"
  | "integrations"
  | "ai-models"
  | "system-monitor"
  | "settings";

export type VoiceMode = "conversation" | "dictation" | "command" | "creation";

export type SttProviderId =
  "auto" | "whisper-local" | "windows-speech" | "openai-whisper" | "gemini";

export interface VoiceTranscriptionResult {
  ok: boolean;
  text: string;
  engine: string;
  mode: "local" | "cloud";
  error?: string;
}

export interface VoiceSettings {
  mode: VoiceMode;
  continuousListening: boolean;
  bargeInEnabled: boolean;
  interruptionSensitivity: "low" | "medium" | "high";
  wakeWordEnabled: boolean;
  wakeWord: string;
  ttsEnabled: boolean;
  ttsVoice: string;
  ttsRate: number;
  backgroundListening: boolean;
  whisperBinaryPath: string;
  whisperModelPath: string;
  micDeviceId: string;
  sttProvider: SttProviderId;
  sttEndpoint: string;
  sttModel: string;
  sttLanguage: string;
}

export interface VoiceEngineStatus {
  micPermission: "granted" | "denied" | "prompt" | "unknown";
  micActive: boolean;
  speaking: boolean;
  sttAvailable: boolean;
  sttEngineName: string;
  sttMissingReason: string | null;
  sttProvider: SttProviderId;
  sttMode: "local" | "cloud" | "unconfigured";
  sttHasDedicatedKey: boolean;
  sttHasOpenAiKey: boolean;
  sttHasGeminiKey: boolean;
  windowsSpeechAvailable: boolean;
  ttsAvailable: boolean;
  ttsEngineName: string;
  wakeWordActive: boolean;
}

export interface AttachmentRef {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  textExcerpt?: string;
  dataUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: string;
  providerId?: ProviderId;
  modelId?: string;
  modeUsed?: OperatingMode;
  attachments?: AttachmentRef[];
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  projectId?: string | null;
  messages: ChatMessage[];
}

export interface MemoryItem {
  id: string;
  content: string;
  category: "preference" | "project" | "fact" | "workflow";
  approved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  folder: string;
  sourcePath: string | null;
  fileType: string;
  sizeBytes: number;
  content: string;
  summary: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TaskStatus = "queued" | "running" | "paused" | "completed" | "failed" | "cancelled";

export type AgentType =
  "research" | "coding" | "design" | "testing" | "file-management" | "planning" | "deployment";

export interface MissionLogEntry {
  id: string;
  timestamp: string;
  level: "info" | "warn" | "error" | "action";
  message: string;
}

export interface PendingApproval {
  id: string;
  taskId: string;
  actionType: string;
  description: string;
  target: string;
  createdAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  prompt: string;
  agent: AgentType;
  status: TaskStatus;
  progress: number;
  requiresApproval: boolean;
  approved: boolean;
  output: string;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  logs: MissionLogEntry[];
}

export type CreatorCategory =
  | "website"
  | "web-app"
  | "desktop-app"
  | "mobile-app"
  | "game"
  | "document"
  | "presentation"
  | "design"
  | "code-project"
  | "image";

export interface CreatorFileSnapshot {
  id: string;
  timestamp: string;
  note: string;
  files: Record<string, string>;
}

export interface CreatorProject {
  id: string;
  name: string;
  category: CreatorCategory;
  description: string;
  rootPath: string;
  files: Record<string, string>;
  entryHtmlPath: string | null;
  plan: string[];
  lastCheckOutput: string | null;
  lastCheckPassed: boolean | null;
  history: CreatorFileSnapshot[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export type PermissionKey =
  "screen" | "input" | "files" | "clipboard" | "browser" | "microphone" | "notifications";

export interface PermissionGrant {
  key: PermissionKey;
  label: string;
  description: string;
  enabled: boolean;
  requireConfirmation: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  target: string;
  approved: boolean;
  result: "success" | "denied" | "error";
  detail?: string;
}

export interface IntegrationPlugin {
  id: string;
  name: string;
  description: string;
  category: "editor" | "browser" | "system" | "media" | "developer";
  installed: boolean;
  enabled: boolean;
  status: "available" | "connected" | "not-detected" | "error";
  permissions: PermissionKey[];
  executableHint: string;
  lastCheckedAt: string | null;
}

export interface SystemMetrics {
  timestamp: string;
  platform: string;
  arch: string;
  hostname: string;
  uptimeSeconds: number | null;
  cpuModel: string | null;
  cpuCores: number;
  cpuUsagePercent: number | null;
  ramTotalBytes: number;
  ramUsedBytes: number;
  ramUsagePercent: number;
  storageTotalBytes: number | null;
  storageFreeBytes: number | null;
  networkInterfaces: Array<{ name: string; address: string; internal: boolean }>;
  processMemoryRssBytes: number;
  electronVersion: string | null;
  nodeVersion: string;
}

export interface UserProfile {
  id: string;
  name: string;
  assistantName: string;
  personality: "balanced" | "concise" | "analytical" | "creative";
}

export interface AppSettings {
  onboardingCompleted: boolean;
  activeProfileId: string;
  profiles: UserProfile[];
  operatingMode: OperatingMode;
  autoAllowLocalFallback: boolean;
  activeProviderId: ProviderId;
  activeModelId: string;
  favoriteModelKeys: string[];
  memoryEnabled: boolean;
  privateMode: boolean;
  themeAccent: "cyan" | "violet" | "silver";
  faceCustomization: FaceCustomization;
  voice: VoiceSettings;
  background: {
    launchAtStartup: boolean;
    minimizeToTray: boolean;
    closeToTray: boolean;
    showFloatingFace: boolean;
    floatingAlwaysOnTop: boolean;
    notificationsEnabled: boolean;
  };
  shortcuts: {
    toggleWindow: string;
    toggleVoice: string;
    emergencyStop: string;
  };
  updates: {
    channel: "stable" | "beta";
    autoCheck: boolean;
    dismissedVersion: string | null;
  };
  developerMode: boolean;
}

export interface OllamaCatalogEntry {
  id: string;
  name: string;
  parameterSize: string;
  estimatedSizeLabel: string;
  estimatedBytes: number;
  recommendedRamGb: number;
  summary: string;
  capabilities: {
    text: boolean;
    vision: boolean;
    tools: boolean;
  };
}

export interface OllamaPullProgress {
  modelId: string;
  status: "starting" | "downloading" | "verifying" | "completed" | "cancelled" | "error";
  completedBytes: number;
  totalBytes: number;
  percent: number;
  message: string;
}

export interface UpdateState {
  currentVersion: string;
  latestVersion: string | null;
  status: "idle" | "checking" | "available" | "up-to-date" | "downloading" | "ready" | "error";
  releaseNotes: string | null;
  releaseUrl: string | null;
  downloadProgress: number;
  error: string | null;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  level: "info" | "success" | "warning" | "error";
  createdAt: string;
  read: boolean;
}
