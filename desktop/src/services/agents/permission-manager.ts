import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { normalizeAgentPolicy } from "../../../../shared/state-normalizer";
import type {
  AgentApprovalRequest,
  AgentPermissionPolicy,
  AgentRoleId,
  ToolRiskLevel,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import { redactSensitiveText } from "../../core/logger";
import type { LocalDatabase } from "../../database/store";

export class PendingApprovalError extends Error {
  readonly approval: AgentApprovalRequest;

  constructor(approval: AgentApprovalRequest) {
    super(`Approval required for ${approval.toolName}: ${approval.actionSummary}`);
    this.name = "PendingApprovalError";
    this.approval = approval;
  }
}

const FORBIDDEN_PATH_PATTERNS = [
  /vault\.enc$/i,
  /onyx-db\.json$/i,
  /\.ssh([\\/]|$)/i,
  /\.gnupg([\\/]|$)/i,
  /id_rsa/i,
  /id_ed25519/i,
  /\.env(\.|$)/i,
  /credentials\.json$/i,
];

function canonicalizeForContainment(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    if (fs.existsSync(resolved)) {
      return fs.realpathSync(resolved);
    }
    const parent = path.dirname(resolved);
    if (fs.existsSync(parent)) {
      return path.join(fs.realpathSync(parent), path.basename(resolved));
    }
  } catch {
    // Fallback to path.resolve if realpath is inaccessible
  }
  return resolved;
}

export class PermissionManager {
  private readonly core: OnyxCore;
  private readonly db: LocalDatabase;
  private emergencyStopLock = false;
  private readonly grantedExecutionTools = new Set<string>();

  constructor(core: OnyxCore, db: LocalDatabase) {
    this.core = core;
    this.db = db;

    this.core.modules.register({
      id: "permission-manager",
      name: "Agent Permission Manager",
      version: "1.0.0-beta.1",
      status: "ready",
      capabilities: [
        "observe-assist-execute-modes",
        "approved-folder-confinement",
        "app-allowlist-enforcement",
        "expiring-approval-gates",
        "emergency-stop-lock",
      ],
    });
  }

  getPolicy(): AgentPermissionPolicy {
    return this.db.getSnapshot().agentPolicy;
  }

  updatePolicy(patch: Partial<AgentPermissionPolicy>): AgentPermissionPolicy {
    const updated = this.db.update((draft) => {
      draft.agentPolicy = normalizeAgentPolicy({
        ...draft.agentPolicy,
        ...patch,
      });
      // Synchronize shared directories, apps, and operating mode with Computer Control policy
      draft.computerPermission.mode = draft.agentPolicy.mode;
      draft.computerPermission.approvedDirectories = [...draft.agentPolicy.approvedFolders];
      draft.computerPermission.approvedApps = [...draft.agentPolicy.allowedAppIds];
    });
    this.db.appendAudit({
      actor: "PermissionManager",
      action: "update_agent_policy",
      target: `mode=${updated.agentPolicy.mode}`,
      approved: true,
      result: "success",
    });
    return updated.agentPolicy;
  }

  addApprovedFolder(folderPath: string): AgentPermissionPolicy {
    const resolved = path.resolve(folderPath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new Error(`Approved folder does not exist or is not a directory: ${resolved}`);
    }
    const current = this.getPolicy();
    if (current.approvedFolders.some((f) => path.resolve(f) === resolved)) {
      return current;
    }
    return this.updatePolicy({
      approvedFolders: [...current.approvedFolders, resolved],
    });
  }

  removeApprovedFolder(folderPath: string): AgentPermissionPolicy {
    const resolved = path.resolve(folderPath);
    const current = this.getPolicy();
    return this.updatePolicy({
      approvedFolders: current.approvedFolders.filter((f) => path.resolve(f) !== resolved),
    });
  }

  assertPathAllowed(rawTarget: string, access: "read" | "write" = "write"): string {
    return this.resolveApprovedPath(rawTarget, access);
  }

  isPathAllowed(
    rawTarget: string,
    access: "read" | "write" = "write",
  ): {
    allowed: boolean;
    path?: string;
    reason?: string;
  } {
    try {
      const resolved = this.resolveApprovedPath(rawTarget, access);
      return { allowed: true, path: resolved };
    } catch (err) {
      return {
        allowed: false,
        reason: err instanceof Error ? err.message : "Path access denied.",
      };
    }
  }

  isWebSearchAllowed(): { allowed: boolean; reason?: string } {
    const snap = this.db.getSnapshot();
    if (snap.settings.operatingMode === "offline") {
      return { allowed: false, reason: "Offline Mode blocks external web search." };
    }
    if (snap.settings.privateMode) {
      return { allowed: false, reason: "Private Mode blocks external web search." };
    }
    if (!snap.agentPolicy.allowWebSearch) {
      return { allowed: false, reason: "Web search is disabled in Agent Permission Policy." };
    }
    return { allowed: true };
  }

  hasApprovedRequest(executionId: string, toolName: string, target?: string): boolean {
    if (this.grantedExecutionTools.has(`${executionId}:${toolName}`)) {
      return true;
    }
    const now = Date.now();
    return this.db
      .getSnapshot()
      .agentApprovals.some(
        (a) =>
          a.executionId === executionId &&
          a.toolName === toolName &&
          (target === undefined || a.target === target) &&
          a.status === "approved" &&
          Date.parse(a.expiresAt) >= now,
      );
  }

  requestApproval(params: {
    taskId: string;
    agentId: AgentRoleId;
    actionType: string;
    riskLevel: ToolRiskLevel;
    description: string;
    target: string;
  }): AgentApprovalRequest {
    const snap = this.db.getSnapshot();
    const existing = snap.agentApprovals.find(
      (a) =>
        a.executionId === params.taskId &&
        a.toolName === params.actionType &&
        a.status === "pending" &&
        Date.parse(a.expiresAt) > Date.now(),
    );
    if (existing) return existing;

    const now = new Date();
    const request: AgentApprovalRequest = {
      id: crypto.randomUUID(),
      executionId: params.taskId,
      agentId: params.agentId,
      toolName: params.actionType,
      riskLevel: params.riskLevel,
      actionSummary: params.description,
      target: redactSensitiveText(params.target).slice(0, 180),
      inputPreview: redactSensitiveText(params.description).slice(0, 240),
      status: "pending",
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 15 * 60 * 1000).toISOString(),
    };

    this.db.update((draft) => {
      draft.agentApprovals.unshift(request);
      if (draft.agentApprovals.length > 100) {
        draft.agentApprovals = draft.agentApprovals.slice(0, 100);
      }
    });
    this.core.events.emit("agent:event", {
      executionId: params.taskId,
      agentRole: params.agentId,
      type: "approval:requested",
      message: `Approval requested for ${params.actionType} (${request.id})`,
      timestamp: request.createdAt,
    });
    return request;
  }

  cancelTaskApprovals(taskId: string): void {
    this.db.update((draft) => {
      for (const req of draft.agentApprovals) {
        if (req.executionId === taskId && req.status === "pending") {
          req.status = "rejected";
        }
      }
    });
  }

  triggerEmergencyStop(): void {
    this.emergencyStopLock = true;
    this.grantedExecutionTools.clear();
    this.db.update((draft) => {
      for (const req of draft.agentApprovals) {
        if (req.status === "pending") {
          req.status = "rejected";
        }
      }
    });
  }

  clearEmergencyStop(): void {
    this.emergencyStopLock = false;
  }

  isEmergencyStopped(): boolean {
    return this.emergencyStopLock;
  }

  listApprovals(): AgentApprovalRequest[] {
    const now = Date.now();
    this.db.update((draft) => {
      for (const req of draft.agentApprovals) {
        if (req.status === "pending" && Date.parse(req.expiresAt) < now) {
          req.status = "expired";
        }
      }
    });
    return this.db.getSnapshot().agentApprovals;
  }

  approveRequest(approvalId: string): AgentApprovalRequest | null {
    let found: AgentApprovalRequest | null = null;
    const now = Date.now();
    this.db.update((draft) => {
      const req = draft.agentApprovals.find((a) => a.id === approvalId);
      if (!req) return;
      if (Date.parse(req.expiresAt) < now) {
        req.status = "expired";
        return;
      }
      req.status = "approved";
      found = { ...req };
    });

    if (found) {
      const approved = found as AgentApprovalRequest;
      this.grantedExecutionTools.add(`${approved.executionId}:${approved.toolName}`);
      this.db.appendAudit({
        actor: "User",
        action: `approve_tool:${approved.toolName}`,
        target: approved.target,
        approved: true,
        result: "success",
      });
      this.core.events.emit("agent:event", {
        executionId: approved.executionId,
        agentRole: approved.agentId,
        type: "approval:resolved",
        message: `Approved ${approved.toolName} (${approved.id})`,
        timestamp: new Date().toISOString(),
      });
    }
    return found;
  }

  rejectRequest(approvalId: string): AgentApprovalRequest | null {
    let found: AgentApprovalRequest | null = null;
    this.db.update((draft) => {
      const req = draft.agentApprovals.find((a) => a.id === approvalId);
      if (!req) return;
      req.status = "rejected";
      found = { ...req };
    });
    if (found) {
      const rejected = found as AgentApprovalRequest;
      this.db.appendAudit({
        actor: "User",
        action: `reject_tool:${rejected.toolName}`,
        target: rejected.target,
        approved: false,
        result: "denied",
      });
      this.core.events.emit("agent:event", {
        executionId: rejected.executionId,
        agentRole: rejected.agentId,
        type: "approval:resolved",
        message: `Rejected ${rejected.toolName} (${rejected.id})`,
        timestamp: new Date().toISOString(),
      });
    }
    return found;
  }

  resolveApprovedPath(rawTarget: string, access: "read" | "write"): string {
    const trimmed = rawTarget.trim();
    if (!trimmed || trimmed.includes("\0")) {
      throw new Error("Invalid file path.");
    }

    const snap = this.db.getSnapshot();
    const filesPerm = snap.permissions.find((p) => p.key === "files");
    if (filesPerm && !filesPerm.enabled) {
      throw new Error("Permission denied: File Operations permission is disabled.");
    }

    const roots = [
      canonicalizeForContainment(this.db.projectsDir),
      ...snap.agentPolicy.approvedFolders.map((dir) => canonicalizeForContainment(dir)),
    ];

    // If relative path is provided, confine inside projectsDir by default
    const candidatePath = path.isAbsolute(trimmed)
      ? trimmed
      : path.join(this.db.projectsDir, trimmed);
    const canonicalTarget = canonicalizeForContainment(candidatePath);

    for (const pattern of FORBIDDEN_PATH_PATTERNS) {
      if (pattern.test(canonicalTarget)) {
        this.db.appendAudit({
          actor: "PermissionManager",
          action: `file_${access}_blocked`,
          target: canonicalTarget,
          approved: false,
          result: "denied",
          detail: "Sensitive credential or database file protected.",
        });
        throw new Error(
          "Security boundary: access to protected credential or database files is denied.",
        );
      }
    }

    const insideApprovedRoot = roots.some(
      (root) => canonicalTarget === root || canonicalTarget.startsWith(root + path.sep),
    );
    if (!insideApprovedRoot) {
      this.db.appendAudit({
        actor: "PermissionManager",
        action: `file_${access}_blocked`,
        target: canonicalTarget,
        approved: false,
        result: "denied",
        detail: "Path is outside approved folders and workspace projects directory.",
      });
      throw new Error(
        `Security boundary: path "${trimmed}" is outside approved folders. Add the folder in Agent Center first.`,
      );
    }

    return canonicalTarget;
  }

  authorizeToolCall(params: {
    toolName: string;
    riskLevel: ToolRiskLevel;
    requiresApprovalByDefault: boolean;
    agentId: AgentRoleId | null;
    executionId: string | null;
    target: string;
    inputPreview: string;
    directApproval?: boolean;
  }): void {
    if (this.emergencyStopLock) {
      throw new Error("Emergency Stop lock is active. All tool actions are halted.");
    }

    const snap = this.db.getSnapshot();
    const policy = snap.agentPolicy;

    if (params.toolName === "web-search") {
      if (snap.settings.operatingMode === "offline" || snap.settings.privateMode) {
        throw new Error(
          "Privacy/Offline boundary: web search is blocked in Offline or Private Mode.",
        );
      }
      if (!policy.allowWebSearch) {
        throw new Error("Policy denied: web search is disabled in Agent Permission Policy.");
      }
    }

    if (params.toolName === "app-launch") {
      if (!policy.allowedAppIds.includes(params.target)) {
        this.db.appendAudit({
          actor: params.agentId ?? "ToolRegistry",
          action: "app_launch_denied",
          target: params.target,
          approved: false,
          result: "denied",
          detail: "Application is not on the Agent allowedAppIds allowlist.",
        });
        throw new Error(
          `Security boundary: app "${params.target}" is not in Agent Permission Policy allowlist.`,
        );
      }
    }

    const isMutatingOrHighRisk = params.riskLevel !== "low" || params.requiresApprovalByDefault;
    if (policy.mode === "observe" && isMutatingOrHighRisk) {
      this.db.appendAudit({
        actor: params.agentId ?? "ToolRegistry",
        action: `tool_blocked:${params.toolName}`,
        target: params.target,
        approved: false,
        result: "denied",
        detail: "Blocked by Observe mode.",
      });
      throw new Error(
        `Observe Mode blocked "${params.toolName}" (${params.riskLevel} risk). Switch to Assist or Execute mode to allow.`,
      );
    }

    const grantKey = params.executionId ? `${params.executionId}:${params.toolName}` : null;
    const hasGrant =
      Boolean(params.directApproval) ||
      Boolean(grantKey && this.grantedExecutionTools.has(grantKey));

    const needsApproval =
      params.riskLevel === "high" ||
      (policy.mode === "assist" &&
        (params.riskLevel === "medium" || params.requiresApprovalByDefault));

    if (needsApproval && !hasGrant) {
      if (!params.executionId || !params.agentId) {
        throw new Error(
          `Explicit confirmation required to run ${params.riskLevel}-risk tool "${params.toolName}".`,
        );
      }

      // Check if there is already a pending approval for this execution/tool
      const existing = snap.agentApprovals.find(
        (a) =>
          a.executionId === params.executionId &&
          a.toolName === params.toolName &&
          a.status === "pending" &&
          Date.parse(a.expiresAt) > Date.now(),
      );
      if (existing) {
        throw new PendingApprovalError(existing);
      }

      const now = new Date();
      const request: AgentApprovalRequest = {
        id: crypto.randomUUID(),
        executionId: params.executionId,
        agentId: params.agentId,
        toolName: params.toolName,
        riskLevel: params.riskLevel,
        actionSummary: `Execute ${params.toolName} (${params.riskLevel} risk)`,
        target: redactSensitiveText(params.target).slice(0, 180),
        inputPreview: redactSensitiveText(params.inputPreview).slice(0, 240),
        status: "pending",
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000).toISOString(),
      };

      this.db.update((draft) => {
        draft.agentApprovals.unshift(request);
        if (draft.agentApprovals.length > 100) {
          draft.agentApprovals = draft.agentApprovals.slice(0, 100);
        }
      });
      this.core.events.emit("agent:event", {
        executionId: params.executionId,
        agentRole: params.agentId,
        type: "approval:requested",
        message: `Approval requested for ${params.toolName} (${request.id})`,
        timestamp: request.createdAt,
      });

      throw new PendingApprovalError(request);
    }
  }
}
