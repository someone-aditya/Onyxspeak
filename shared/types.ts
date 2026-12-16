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

export type TaskCategory =
  | "general"
  | "reasoning"
  | "coding"
  | "research"
  | "summarization"
  | "document-analysis"
  | "creative-writing"
  | "productivity";

export type TaskCategoryInput = TaskCategory | "auto";

export type RoutingPreference =
  "local-first" | "cloud-first" | "balanced" | "privacy-first" | "performance-first" | "manual";

export interface HardwareEstimate {
  parameterBillions: number | null;
  estimatedRamGb: number | null;
  quantization: string | null;
  note: string;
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
  description?: string;
  recommendedTasks?: TaskCategory[];
  hardwareEstimate?: HardwareEstimate;
  capabilityConfidence?: "verified" | "inferred";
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
  | "intelligence"
  | "agents"
  | "tools"
  | "computer"
  | "research"
  | "coding"
  | "projects"
  | "outputs"
  | "mission-control"
  | "creator-studio"
  | "knowledge-library"
  | "memory"
  | "integrations"
  | "ai-models"
  | "learning"
  | "hardware"
  | "activity"
  | "health"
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
  taskCategory?: TaskCategory;
  routingReason?: string;
  usage?: UsageMetrics;
  latencyMs?: number;
  attachments?: AttachmentRef[];
  citations?: KnowledgeCitation[];
  usedMemoryIds?: string[];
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

export interface RoutingSettings {
  preference: RoutingPreference;
  requestTimeoutMs: number;
  maxRetries: number;
  allowAutoFallback: boolean;
  allowCloudDocumentContext: boolean;
}

export interface TaskModelAssignment {
  providerId: ProviderId;
  modelId: string;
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
  routing: RoutingSettings;
  taskModelAssignments: Partial<Record<TaskCategory, TaskModelAssignment>>;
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

export interface UsageMetrics {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  reportedByProvider: boolean;
}

export interface IntelligenceMetrics {
  totalRequests: number;
  totalSuccess: number;
  totalFailures: number;
  totalFallbacks: number;
  avgLatencyMs: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  byProvider: Record<string, { requests: number; failures: number; avgLatencyMs: number }>;
  byCategory: Record<string, number>;
  lastUpdatedAt: string | null;
}

export interface RoutingAlternative {
  providerId: ProviderId;
  modelId: string;
  kind: ProviderKind;
  score: number;
  reason: string;
  eligible: boolean;
  learningAdjustment?: number;
  hardwareTier?: ModelCompatibilityTier;
}

export interface RoutingDecision {
  allowed: boolean;
  taskCategory: TaskCategory;
  routingPreference: RoutingPreference;
  operatingMode: OperatingMode;
  providerId: ProviderId | null;
  modelId: string | null;
  providerKind: ProviderKind | null;
  dataLeavesDevice: boolean;
  usedFallback: boolean;
  reason: string;
  alternatives: RoutingAlternative[];
  hardwareEstimate: HardwareEstimate | null;
  privacyBlockedCloud: boolean;
}

export interface RoutingDecisionRecord {
  id: string;
  timestamp: string;
  taskCategory: TaskCategory;
  routingPreference: RoutingPreference;
  operatingMode: OperatingMode;
  providerId: ProviderId | null;
  modelId: string | null;
  success: boolean;
  fallbackUsed: boolean;
  latencyMs: number;
  dataLeavesDevice: boolean;
  reason: string;
  usage?: UsageMetrics;
  error?: string;
}

export interface AIRequest {
  requestId?: string;
  messages: Array<{
    role: "system" | "user" | "assistant";
    content: string;
    attachments?: AttachmentRef[];
  }>;
  taskCategory?: TaskCategoryInput;
  routingPreference?: RoutingPreference;
  overrideProviderId?: ProviderId;
  overrideModelId?: string;
  requiredCapabilities?: CapabilityKey[];
  minContextWindow?: number;
  includesLocalDocumentContext?: boolean;
  allowCloudDocumentContext?: boolean;
  allowFallback?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
  onToken?: (delta: string, route: RoutingDecision) => void;
}

export interface AIResponse {
  requestId: string;
  fullText: string;
  route: RoutingDecision;
  usage: UsageMetrics;
  latencyMs: number;
  attempts: number;
  fallbackUsed: boolean;
  stopped: boolean;
}

export interface CoreModuleInfo {
  id: string;
  name: string;
  version: string;
  status: "ready" | "degraded" | "error";
  detail?: string;
  capabilities: string[];
  registeredAt: string;
}

export interface OnyxLogEntry {
  id: string;
  timestamp: string;
  level: "info" | "warn" | "error";
  scope: string;
  message: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface ModelInspectionResult {
  providerId: ProviderId;
  modelId: string;
  parameters?: string;
  quantization?: string;
  contextWindow?: number;
  family?: string;
  templatePresent?: boolean;
  hardwareEstimate: HardwareEstimate;
  details: Record<string, string>;
}

export type AgentRoleId =
  "general" | "research" | "coding" | "document" | "productivity" | "computer-operations";

export type AgentPermissionMode = "observe" | "assist" | "execute";

export type ToolRiskLevel = "low" | "medium" | "high";

export type ToolCategory = "utility" | "web" | "files" | "knowledge" | "system" | "models" | "apps";

export interface AgentPermissionPolicy {
  mode: AgentPermissionMode;
  approvedFolders: string[];
  allowedAppIds: string[];
  allowWebSearch: boolean;
  maxSteps: number;
  maxDurationMs: number;
  maxDelegationDepth: number;
}

export interface AgentDefinition {
  id: AgentRoleId;
  name: string;
  description: string;
  defaultTaskCategory: TaskCategory;
  allowedTools: string[];
  canDelegateTo: AgentRoleId[];
  approvalRequiredForHighRisk: boolean;
}

export interface AgentPlanStep {
  id: string;
  index: number;
  title: string;
  toolName?: string;
  status: "pending" | "running" | "waiting-approval" | "completed" | "failed" | "skipped";
  resultSummary?: string;
  error?: string;
}

export interface AgentApprovalRequest {
  id: string;
  executionId: string;
  agentId: AgentRoleId;
  toolName: string;
  riskLevel: ToolRiskLevel;
  actionSummary: string;
  target: string;
  inputPreview: string;
  status: "pending" | "approved" | "rejected" | "expired";
  expiresAt: string;
  createdAt: string;
}

export interface AgentLogEntry {
  timestamp: string;
  level: "info" | "warn" | "error" | "action";
  message: string;
}

export interface AgentExecution {
  id: string;
  agentId: AgentRoleId;
  goal: string;
  status: "planning" | "running" | "waiting-approval" | "completed" | "failed" | "cancelled";
  plan: AgentPlanStep[];
  output: string;
  error: string | null;
  stepCount: number;
  delegationDepth: number;
  parentExecutionId: string | null;
  toolsUsed: string[];
  providerId: ProviderId | null;
  modelId: string | null;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  logs: AgentLogEntry[];
}

export interface ToolParameterSpec {
  name: string;
  type: "string" | "number" | "boolean" | "object";
  required: boolean;
  description: string;
}

export interface ToolDefinitionSummary {
  name: string;
  description: string;
  category: ToolCategory;
  riskLevel: ToolRiskLevel;
  timeoutMs: number;
  requiresApprovalByDefault: boolean;
  parameters: ToolParameterSpec[];
}

export interface ToolExecutionRecord {
  id: string;
  timestamp: string;
  toolName: string;
  executionId: string | null;
  agentId: AgentRoleId | null;
  approved: boolean;
  status: "success" | "denied" | "error" | "timeout";
  durationMs: number;
  inputSummary: string;
  outputSummary: string;
  error?: string;
}

export interface AgentRuntimeEvent {
  type: "execution:updated" | "approval:requested" | "approval:resolved" | "tool:executed";
  executionId?: string;
  approvalId?: string;
  toolName?: string;
  timestamp: string;
}

export type MemoryCategory =
  | "user-preference"
  | "project-memory"
  | "important-instruction"
  | "frequent-info"
  | "workflow-preference"
  | "explicit-fact";

export interface MemoryRevision {
  id: string;
  content: string;
  category: MemoryCategory;
  editedAt: string;
  reason: string;
}

export interface MemoryRecord {
  id: string;
  content: string;
  category: MemoryCategory;
  approved: boolean;
  pinned: boolean;
  importance: number;
  projectId: string | null;
  sourceConversationId: string | null;
  sourceType: "manual" | "extracted" | "migrated" | "imported";
  tags: string[];
  revisions: MemoryRevision[];
  createdAt: string;
  updatedAt: string;
  lastAccessedAt: string | null;
}

export interface KnowledgeCollection {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeChunk {
  id: string;
  documentId: string;
  collectionId: string;
  chunkIndex: number;
  sectionTitle: string;
  content: string;
  charStart: number;
  charEnd: number;
  tokenEstimate: number;
  embedding?: number[];
}

export interface KnowledgeDocumentMeta {
  documentId: string;
  collectionId: string;
  checksum: string;
  parserEngine: string;
  chunkCount: number;
  indexedAt: string;
  embeddingMode: "lexical" | "ollama-vector";
  warning?: string | null;
}

export interface KnowledgeIndexingJob {
  id: string;
  targetType: "file" | "folder" | "reindex" | "note";
  targetLabel: string;
  collectionId: string;
  status: "completed" | "partial" | "failed";
  filesProcessed: number;
  chunksCreated: number;
  error: string | null;
  startedAt: string;
  completedAt: string;
}

export interface KnowledgeCitation {
  documentId: string;
  documentTitle: string;
  collectionId: string;
  chunkId: string;
  chunkIndex: number;
  sectionTitle: string;
  excerpt: string;
  score: number;
}

export interface KnowledgeRagResult {
  question: string;
  answer: string;
  citations: KnowledgeCitation[];
  grounded: boolean;
  noEvidenceFound: boolean;
  mode: "lexical" | "ollama-vector";
  providerId: ProviderId | null;
  modelId: string | null;
  privacyNote: string;
}

// ---------------------------------------------------------------------------
// Alpha 8 — Computer Operations, Vision & Workflow Automation
// ---------------------------------------------------------------------------

export type AgentOperationMode = AgentPermissionMode;

export interface ComputerPermission {
  mode: AgentOperationMode;
  allowScreenCapture: boolean;
  allowCloudVision: boolean;
  allowApplicationLaunch: boolean;
  allowBrowserInspection: boolean;
  approvedApps: string[];
  approvedDirectories: string[];
}

export interface DisplayInformation {
  id: string;
  label: string;
  primary: boolean;
  width: number;
  height: number;
  scaleFactor: number;
}

export interface ApplicationInformation {
  id: string;
  name: string;
  executable: string;
  location: string | null;
  category: IntegrationPlugin["category"];
  installed: boolean;
  approved: boolean;
  source: "integration" | "os-discovery";
  lastLaunchedAt: string | null;
}

export type ComputerAdapterKind =
  "electron" | "accessibility" | "browser" | "application" | "vision";

export interface ComputerAdapterDescriptor {
  id: string;
  name: string;
  kind: ComputerAdapterKind;
  supportedOs: Array<"win32" | "darwin" | "linux">;
  supportedActions: string[];
  requiredPermissions: PermissionKey[];
  dependencies: string[];
  available: boolean;
  unavailableReason: string | null;
  knownLimitations: string[];
}

export interface ComputerCapability {
  id: string;
  name: string;
  supported: boolean;
  adapterId: string;
  requiresPermission: PermissionKey | null;
  detail: string;
}

export interface ComputerEnvironment {
  platform: string;
  arch: string;
  hostname: string;
  displays: DisplayInformation[];
  capabilities: ComputerCapability[];
  adapters: ComputerAdapterDescriptor[];
  captureActive: boolean;
  lastCapturedAt: string | null;
  sampledAt: string;
}

export interface VisionObservation {
  id: string;
  capturedAt: string;
  sourceKind: "screen-capture" | "uploaded-image" | "workspace-image";
  displayId: string;
  width: number;
  height: number;
  layoutSummary: string;
  detectedControls: string[];
  visibleText: string[];
  loadingOrErrorStates: string[];
  usedAiVision: boolean;
  providerId: ProviderId | null;
  modelId: string | null;
  blockedByPrivacyPolicy: boolean;
  previewDataUrl: string | null;
  warning: string | null;
}

export interface ComputerEvent {
  id: string;
  timestamp: string;
  type:
    | "vision-analyzed"
    | "browser-inspected"
    | "app-launched"
    | "workflow-created"
    | "workflow-started"
    | "workflow-step-completed"
    | "workflow-completed"
    | "workflow-failed"
    | "workflow-cancelled"
    | "approval-requested"
    | "workspace-files";
  message: string;
  workflowId?: string;
}

export interface ComputerExecution {
  id: string;
  timestamp: string;
  workflowId: string | null;
  workflowName: string;
  actionType: string;
  toolId: string;
  target: string;
  permissionDecision: "allowed" | "approved" | "denied";
  status: "success" | "failed" | "denied";
  summary: string;
  error: string | null;
  durationMs: number;
}

export interface WorkflowStepDefinition {
  id: string;
  index: number;
  title: string;
  description: string;
  toolId: string;
  input: Record<string, unknown>;
  dependsOn: string[];
  requiresApproval: boolean;
  consequential: boolean;
  timeoutMs: number;
  maxRetries: number;
  status: "pending" | "running" | "waiting-approval" | "completed" | "failed" | "skipped";
  attempts: number;
  output: unknown;
  verified: boolean;
  error: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ComputerWorkflow {
  id: string;
  name: string;
  objective: string;
  description: string;
  isTemplate: boolean;
  operationMode: AgentOperationMode;
  status:
    "ready" | "awaiting-approval" | "running" | "paused" | "completed" | "failed" | "cancelled";
  progress: number;
  requiredTools: string[];
  requiredPermissions: PermissionKey[];
  steps: WorkflowStepDefinition[];
  resultSummary: string | null;
  error: string | null;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Alpha 9 — Research, Coding Studio, Creator Expansion, Projects & Outputs
// ---------------------------------------------------------------------------

export type ResearchMode = "quick" | "deep" | "comparative" | "document" | "project";
export type ResearchDepth = "shallow" | "standard" | "deep";

export interface ResearchQuery {
  id: string;
  text: string;
  subQuestions: string[];
  mode: ResearchMode;
  depth: ResearchDepth;
  createdAt: string;
}

export interface ResearchPlan {
  summary: string;
  subQuestions: string[];
  searchQueries: string[];
  requiredTools: string[];
  maxSources: number;
  createdAt: string;
}

export interface ResearchSource {
  id: string;
  citationId: string;
  title: string;
  url: string | null;
  domain: string | null;
  retrievedAt: string;
  sourceType: "web" | "knowledge" | "project-file" | "browser-page";
  extractedContent: string;
  relevantPassages: string[];
  contentHash: string;
  available: boolean;
  unavailableReason: string | null;
  duplicateOfId: string | null;
}

export interface ResearchEvidence {
  id: string;
  citationId: string;
  sourceId: string;
  sourceTitle: string;
  url: string | null;
  excerpt: string;
  verifiedSupport: boolean;
}

export interface ResearchFinding {
  id: string;
  claim: string;
  evidence: ResearchEvidence[];
  isAiInterpretation: boolean;
  unsupportedReason: string | null;
  confidence: "grounded" | "partial" | "unsupported";
}

export interface ResearchCitation {
  citationId: string;
  sourceId: string;
  title: string;
  url: string | null;
  domain: string | null;
  excerpt: string;
}

export interface ResearchReport {
  title: string;
  summary: string;
  markdown: string;
  comparisonTable: { headers: string[]; rows: string[][] } | null;
  conflictsAndGaps: string[];
  informationGaps: string[];
  citations: ResearchCitation[];
  generatedAt: string;
  updatedAt: string;
  editedByUser: boolean;
}

export interface ResearchProject {
  id: string;
  workspaceId: string | null;
  title: string;
  objective: string;
  mode: ResearchMode;
  depth: ResearchDepth;
  status:
    | "draft"
    | "planning"
    | "searching"
    | "analyzing"
    | "reviewing"
    | "completed"
    | "failed"
    | "cancelled";
  progress: number;
  selectedCollectionIds: string[];
  sourceProjectId: string | null;
  useWebSearch: boolean;
  useKnowledge: boolean;
  queries: ResearchQuery[];
  plan: ResearchPlan | null;
  sources: ResearchSource[];
  findings: ResearchFinding[];
  report: ResearchReport | null;
  notes: string;
  providerId: ProviderId | null;
  modelId: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CodeFileEntry {
  relativePath: string;
  name: string;
  isDirectory: boolean;
  sizeBytes: number;
  extension: string;
  language: string;
  children?: CodeFileEntry[];
}

export interface CodePatchHunk {
  id: string;
  relativePath: string;
  title: string;
  description: string;
  originalContent: string;
  proposedContent: string;
  diffPreview: string;
  status: "pending" | "approved" | "rejected" | "reverted";
  providerId: ProviderId | null;
  modelId: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface CodeSearchMatch {
  relativePath: string;
  line: number;
  column: number;
  preview: string;
}

export interface CodingWorkspaceConfig {
  projectRootPath: string | null;
  openFiles: string[];
  activeFilePath: string | null;
  fontSize: number;
  wrapLines: boolean;
}

export interface DetectedTestCommand {
  id: string;
  label: string;
  runner: "npm" | "pytest" | "cargo" | "go";
  command: string;
  args: string[];
  cwd: string;
}

export interface TestRunRecord {
  id: string;
  commandLabel: string;
  command: string;
  args: string[];
  cwd: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  approved: boolean;
  timestamp: string;
}

export type ProjectType = "software" | "research" | "content" | "study" | "personal" | "automation";

export type ProjectStatus = "active" | "paused" | "completed" | "archived";
export type ProjectPriority = "low" | "medium" | "high";

export interface WorkspaceProjectTask {
  id: string;
  projectId: string;
  title: string;
  description: string;
  status: "todo" | "in-progress" | "done" | "blocked";
  priority: ProjectPriority;
  dueDate: string | null;
  assignedAgentId: AgentRoleId | null;
  agentTaskId: string | null;
  resultSummary: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OnyxProject {
  id: string;
  workspaceId: string;
  name: string;
  type: ProjectType;
  description: string;
  goals: string[];
  status: ProjectStatus;
  notes: string;
  linkedCollectionIds: string[];
  linkedMemoryIds: string[];
  linkedCreatorProjectId: string | null;
  linkedResearchIds: string[];
  linkedWorkflowIds: string[];
  linkedCodingPath: string | null;
  associatedAgents: AgentRoleId[];
  tasks: WorkspaceProjectTask[];
  activityHistory: Array<{ id: string; timestamp: string; message: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface OnyxWorkspace {
  id: string;
  name: string;
  description: string;
  projectId: string | null;
  activeView: NavSectionId;
  linkedCollectionIds: string[];
  linkedMemoryIds: string[];
  codingRootPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export type OutputFormat = "txt" | "md" | "pdf" | "docx" | "csv" | "json" | "code";

export interface GeneratedOutputRecord {
  id: string;
  title: string;
  sourceType: "research" | "coding" | "creator" | "project" | "assistant" | "health";
  sourceId: string | null;
  format: OutputFormat;
  filePath: string;
  sizeBytes: number;
  contentPreview: string;
  validated: boolean;
  createdAt: string;
}

export type CreatorMediaWorkspaceId = "writing" | "image" | "audio" | "video" | "code";

export interface CreatorCapabilityInfo {
  workspace: CreatorMediaWorkspaceId;
  label: string;
  supported: boolean;
  providerBacked: boolean;
  summary: string;
  unavailableReason: string | null;
}

// ---------------------------------------------------------------------------
// Alpha 10 — Learning Engine, Hardware Intelligence & Full Ecosystem
// ---------------------------------------------------------------------------

export type FeedbackRating = "positive" | "negative";

export interface FeedbackRecord {
  id: string;
  timestamp: string;
  targetType: "chat" | "research" | "coding" | "agent" | "creator";
  targetId: string;
  providerId: ProviderId | null;
  modelId: string | null;
  taskCategory: TaskCategory;
  rating: FeedbackRating;
  correctionNote: string;
  promptPreview: string;
  responsePreview: string;
}

export interface AdaptiveRoutingStats {
  key: string; // `${providerId}:${modelId}:${taskCategory}`
  providerId: ProviderId;
  modelId: string;
  taskCategory: TaskCategory;
  samples: number;
  successes: number;
  failures: number;
  avgLatencyMs: number;
  positiveFeedback: number;
  negativeFeedback: number;
  scoreAdjustment: number;
  updatedAt: string;
}

export interface LearningSettings {
  adaptiveRoutingEnabled: boolean;
  collectMeasuredTelemetry: boolean;
}

export interface LearningInsights {
  adaptiveRoutingEnabled: boolean;
  totalFeedback: number;
  positiveFeedback: number;
  negativeFeedback: number;
  topPerformingModels: AdaptiveRoutingStats[];
  categorySummary: Array<{
    category: TaskCategory;
    requests: number;
    successRatePercent: number | null;
    avgLatencyMs: number | null;
  }>;
  trainingNotice: string;
}

export interface GpuAdapterInfo {
  name: string;
  vendor: string;
  vramBytes: number | null;
  driverVersion: string | null;
  detectionMethod: string;
}

export interface HardwareProfile {
  platform: string;
  arch: string;
  osRelease: string;
  cpuModel: string | null;
  cpuCores: number;
  ramTotalBytes: number;
  ramFreeBytes: number;
  storageTotalBytes: number | null;
  storageFreeBytes: number | null;
  gpus: GpuAdapterInfo[];
  gpuDetectionNote: string;
  sampledAt: string;
}

export type ModelCompatibilityTier =
  "Excellent Fit" | "Good Fit" | "Limited Fit" | "Not Recommended" | "Insufficient Information";

export interface ModelCompatibilityEstimate {
  modelId: string;
  providerId: ProviderId;
  tier: ModelCompatibilityTier;
  estimatedRamGb: number | null;
  estimatedVramGb: number | null;
  availableRamGb: number;
  availableVramGb: number | null;
  reason: string;
  localExecution: boolean;
}

export type GlobalActivityKind =
  "agent-execution" | "workflow" | "research" | "model-pull" | "knowledge-index";

export interface GlobalActivityItem {
  id: string;
  kind: GlobalActivityKind;
  title: string;
  status: string;
  progress: number | null;
  detail: string;
  cancellable: boolean;
  startedAt: string;
  updatedAt: string;
}

export interface HealthCheckItem {
  id: string;
  subsystem: string;
  status: "healthy" | "degraded" | "unavailable";
  summary: string;
  detail: string;
}

export interface DiagnosticReport {
  generatedAt: string;
  appVersion: string;
  schemaVersion: number;
  platform: string;
  hardware: HardwareProfile;
  modules: CoreModuleInfo[];
  checks: HealthCheckItem[];
  recentErrors: OnyxLogEntry[];
  privacyNote: string;
}
