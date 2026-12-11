import type { OnyxDesktopBridge } from "../preload/index";
import type {
  AppSettings,
  AuditLogEntry,
  Conversation,
  CreatorProject,
  IntegrationPlugin,
  KnowledgeDocument,
  MemoryItem,
  ModelInfo,
  NotificationItem,
  PendingApproval,
  PermissionGrant,
  ProviderConfig,
  ProviderId,
  TaskItem,
} from "../../../shared/types";

export interface DesktopAppState {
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
  cachedModels: Partial<Record<ProviderId, ModelInfo[]>>;
}

declare global {
  interface Window {
    onyxDesktop?: OnyxDesktopBridge;
  }
}

export function getBridge(): OnyxDesktopBridge {
  if (!window.onyxDesktop) {
    throw new Error("ONYX Desktop IPC bridge is unavailable outside Electron.");
  }
  return window.onyxDesktop;
}
