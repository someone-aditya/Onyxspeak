import crypto from "node:crypto";
import type {
  AgentOperationMode,
  ComputerWorkflow,
  WorkflowStepDefinition,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import type { LocalDatabase } from "../../database/store";
import type { PermissionManager } from "../agents/permission-manager";
import type { ToolRegistry } from "../tools/tool-registry";
import type { ComputerEngine } from "./computer-engine";

export class WorkflowEngine {
  private readonly db: LocalDatabase;
  private readonly tools: ToolRegistry;
  private readonly permissions: PermissionManager;
  private readonly computer: ComputerEngine;
  private readonly core: OnyxCore;
  private readonly activeWorkflowIds = new Set<string>();
  private readonly controllers = new Map<string, AbortController>();
  private readonly pausedIds = new Set<string>();

  constructor(
    db: LocalDatabase,
    tools: ToolRegistry,
    permissions: PermissionManager,
    computer: ComputerEngine,
    core: OnyxCore,
  ) {
    this.db = db;
    this.tools = tools;
    this.permissions = permissions;
    this.computer = computer;
    this.core = core;

    this.core.modules.register({
      id: "workflow-engine",
      name: "WorkflowEngine",
      version: "1.0.0-beta.1",
      status: "ready",
      detail:
        "Multi-step computer workflow orchestration integrated with ToolRegistry & approval gates",
      capabilities: ["multi-step-workflows", "approval-gates", "pause-resume-cancel", "audit-logs"],
    });

    this.ensureDefaultTemplates();
  }

  recoverInterruptedWorkflows(): number {
    const now = new Date().toISOString();
    let recoveredCount = 0;

    this.db.update((draft) => {
      for (const wf of draft.computerWorkflows) {
        if (wf.status === "running" && !this.activeWorkflowIds.has(wf.id)) {
          recoveredCount += 1;
          wf.status = "failed";
          wf.error = "Interrupted by application restart before completion.";
          wf.updatedAt = now;
          for (const step of wf.steps) {
            if (step.status === "running") {
              step.status = "failed";
              step.error = "Interrupted by application restart.";
              step.completedAt = now;
            }
          }
        }
      }
    });

    return recoveredCount;
  }

  private ensureDefaultTemplates(): void {
    const existing = this.db.getSnapshot().computerWorkflows;
    if (existing.length > 0) return;

    this.createWorkflow({
      name: "Environment & Model Readiness Check",
      objective: "Verify system telemetry, active models, and installed applications",
      description: "Read-only diagnostic workflow safe to run in Observe, Assist, or Execute mode.",
      operationMode: "observe",
      isTemplate: true,
      steps: [
        {
          title: "Sample Host Hardware & OS",
          description: "Inspect CPU, RAM, and workspace disk availability",
          toolId: "system-info",
          input: {},
        },
        {
          title: "Inspect AI Models & Routing",
          description: "Check active provider and configured model inventory",
          toolId: "model-info",
          input: {},
        },
        {
          title: "Discover Installed Applications",
          description: "Scan local editors, browsers, and developer tools",
          toolId: "app-discovery",
          input: {},
        },
      ],
    });
  }

  listWorkflows(): ComputerWorkflow[] {
    return this.db.getSnapshot().computerWorkflows;
  }

  listActiveIds(): string[] {
    return Array.from(this.activeWorkflowIds);
  }

  createWorkflow(params: {
    name: string;
    objective: string;
    description?: string;
    operationMode?: AgentOperationMode;
    isTemplate?: boolean;
    steps: Array<{
      title: string;
      description?: string;
      toolId: string;
      input?: Record<string, unknown>;
      dependsOn?: string[];
      consequential?: boolean;
      timeoutMs?: number;
      maxRetries?: number;
    }>;
  }): ComputerWorkflow {
    const now = new Date().toISOString();
    const wfId = crypto.randomUUID();
    const steps: WorkflowStepDefinition[] = params.steps.map((s, idx) => ({
      id: `${wfId}-step-${idx + 1}`,
      index: idx,
      title: s.title.trim() || `Step ${idx + 1}`,
      description: s.description?.trim() || "",
      toolId: s.toolId,
      input: s.input ?? {},
      dependsOn: s.dependsOn ?? [],
      requiresApproval: Boolean(
        s.consequential ||
        s.toolId === "app-launch" ||
        s.toolId === "visual-inspect" ||
        s.toolId === "workspace-organize" ||
        s.toolId === "file-creation",
      ),
      consequential: Boolean(
        s.consequential || s.toolId === "app-launch" || s.toolId === "workspace-organize",
      ),
      timeoutMs: s.timeoutMs ?? 20_000,
      maxRetries: s.maxRetries ?? 1,
      status: "pending",
      attempts: 0,
      output: null,
      verified: false,
      error: null,
      startedAt: null,
      completedAt: null,
    }));

    const hasApprovalSteps = steps.some((s) => s.requiresApproval);
    const workflow: ComputerWorkflow = {
      id: wfId,
      name: params.name.trim() || "Custom Workflow",
      objective: params.objective.trim(),
      description: params.description?.trim() || "",
      isTemplate: Boolean(params.isTemplate),
      operationMode: params.operationMode ?? "assist",
      status: hasApprovalSteps ? "awaiting-approval" : "ready",
      progress: 0,
      requiredTools: Array.from(new Set(steps.map((s) => s.toolId))),
      requiredPermissions: steps.some((s) => s.toolId === "app-launch")
        ? ["input"]
        : steps.some((s) => s.toolId === "visual-inspect")
          ? ["screen"]
          : steps.some((s) => s.toolId.startsWith("file-") || s.toolId === "workspace-organize")
            ? ["files"]
            : [],
      steps,
      resultSummary: null,
      error: null,
      lastRunAt: null,
      createdAt: now,
      updatedAt: now,
    };

    this.db.update((draft) => {
      draft.computerWorkflows.unshift(workflow);
    });
    this.computer.emitEvent("workflow-created", `Created workflow "${workflow.name}"`, workflow.id);
    return workflow;
  }

  duplicateWorkflow(workflowId: string): ComputerWorkflow {
    const existing = this.listWorkflows().find((w) => w.id === workflowId);
    if (!existing) throw new Error("Workflow not found.");
    return this.createWorkflow({
      name: `${existing.name} (Copy)`,
      objective: existing.objective,
      description: existing.description,
      operationMode: existing.operationMode,
      isTemplate: false,
      steps: existing.steps.map((s) => ({
        title: s.title,
        description: s.description,
        toolId: s.toolId,
        input: { ...s.input },
        consequential: s.consequential,
        timeoutMs: s.timeoutMs,
        maxRetries: s.maxRetries,
      })),
    });
  }

  deleteWorkflow(workflowId: string): void {
    this.cancelWorkflow(workflowId);
    this.db.update((draft) => {
      draft.computerWorkflows = draft.computerWorkflows.filter((w) => w.id !== workflowId);
    });
  }

  pauseWorkflow(workflowId: string): void {
    this.pausedIds.add(workflowId);
    this.db.update((draft) => {
      const wf = draft.computerWorkflows.find((w) => w.id === workflowId);
      if (wf && wf.status === "running") {
        wf.status = "paused";
        wf.updatedAt = new Date().toISOString();
      }
    });
  }

  cancelWorkflow(workflowId: string): void {
    this.controllers.get(workflowId)?.abort(new Error("Workflow cancelled by user."));
    this.controllers.delete(workflowId);
    this.activeWorkflowIds.delete(workflowId);
    this.permissions.cancelTaskApprovals(workflowId);
    this.db.update((draft) => {
      const wf = draft.computerWorkflows.find((w) => w.id === workflowId);
      if (
        wf &&
        (wf.status === "running" || wf.status === "paused" || wf.status === "awaiting-approval")
      ) {
        wf.status = "cancelled";
        wf.updatedAt = new Date().toISOString();
      }
    });
    this.computer.emitEvent("workflow-cancelled", `Cancelled workflow ${workflowId}`, workflowId);
  }

  emergencyStopAll(): void {
    const ids = new Set<string>(this.activeWorkflowIds);
    for (const wf of this.listWorkflows()) {
      if (wf.status === "running" || wf.status === "paused" || wf.status === "awaiting-approval") {
        ids.add(wf.id);
      }
    }
    for (const id of ids) {
      this.cancelWorkflow(id);
    }
  }

  async runWorkflow(workflowId: string, explicitApproval = false): Promise<ComputerWorkflow> {
    if (this.activeWorkflowIds.has(workflowId)) {
      throw new Error("Workflow is already running.");
    }
    const wf = this.listWorkflows().find((w) => w.id === workflowId);
    if (!wf) throw new Error("Workflow not found.");

    const needsApproval = wf.steps.some((s) => s.requiresApproval);
    if (
      needsApproval &&
      !explicitApproval &&
      !this.permissions.hasApprovedRequest(workflowId, "workflow-execution", wf.name)
    ) {
      this.permissions.requestApproval({
        taskId: workflowId,
        agentId: "computer-operations",
        actionType: "workflow-execution",
        riskLevel: "high",
        description: `Approve workflow "${wf.name}" containing consequential actions`,
        target: wf.name,
      });
      this.db.update((draft) => {
        const target = draft.computerWorkflows.find((w) => w.id === workflowId);
        if (target) {
          target.status = "awaiting-approval";
          target.updatedAt = new Date().toISOString();
        }
      });
      this.computer.emitEvent(
        "approval-requested",
        `Approval requested before running "${wf.name}"`,
        workflowId,
      );
      return this.listWorkflows().find((w) => w.id === workflowId)!;
    }

    const abortCtrl = new AbortController();
    this.activeWorkflowIds.add(workflowId);
    this.controllers.set(workflowId, abortCtrl);
    this.pausedIds.delete(workflowId);

    this.db.update((draft) => {
      const target = draft.computerWorkflows.find((w) => w.id === workflowId);
      if (!target) return;
      target.status = "running";
      target.error = null;
      target.progress = 0;
      target.lastRunAt = new Date().toISOString();
      for (const step of target.steps) {
        step.status = "pending";
        step.output = null;
        step.error = null;
        step.verified = false;
        step.attempts = 0;
      }
    });
    this.computer.emitEvent("workflow-started", `Started workflow "${wf.name}"`, workflowId);

    try {
      const total = wf.steps.length || 1;
      for (let i = 0; i < wf.steps.length; i += 1) {
        if (abortCtrl.signal.aborted) {
          throw new Error("Workflow cancelled by user.");
        }
        if (this.pausedIds.has(workflowId)) {
          return this.listWorkflows().find((w) => w.id === workflowId)!;
        }

        const step = wf.steps[i]!;
        const currentSnap = this.listWorkflows().find((w) => w.id === workflowId)!;
        const unfinishedDep = step.dependsOn.some((depId) => {
          const dep = currentSnap.steps.find((s) => s.id === depId);
          return dep && dep.status !== "completed";
        });
        if (unfinishedDep) {
          throw new Error(`Dependency failed or incomplete before step "${step.title}".`);
        }

        this.db.update((draft) => {
          const t = draft.computerWorkflows.find((w) => w.id === workflowId);
          const s = t?.steps[i];
          if (s) {
            s.status = "running";
            s.startedAt = new Date().toISOString();
          }
        });

        let lastErr: unknown = null;
        let stepResult: unknown = null;
        let succeeded = false;
        const maxAttempts = Math.max(1, step.maxRetries + 1);
        const stepStart = Date.now();

        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          if (abortCtrl.signal.aborted) break;
          try {
            stepResult = await this.tools.executeTool({
              toolName: step.toolId,
              input: step.input,
              executionId: workflowId,
              agentId: "computer-operations",
              directApproval: explicitApproval || !step.requiresApproval,
              signal: abortCtrl.signal,
            });
            succeeded = true;
            break;
          } catch (err) {
            lastErr = err;
          }
        }

        if (!succeeded) {
          const errMsg = lastErr instanceof Error ? lastErr.message : "Step failed.";
          this.db.update((draft) => {
            const t = draft.computerWorkflows.find((w) => w.id === workflowId);
            const s = t?.steps[i];
            if (s) {
              s.status = "failed";
              s.attempts = maxAttempts;
              s.error = errMsg;
              s.completedAt = new Date().toISOString();
            }
          });
          this.computer.logExecution({
            workflowId,
            workflowName: wf.name,
            actionType: step.toolId,
            toolId: step.toolId,
            target: step.title,
            permissionDecision:
              errMsg.toLowerCase().includes("denied") ||
              errMsg.toLowerCase().includes("observe mode")
                ? "denied"
                : "allowed",
            status:
              errMsg.toLowerCase().includes("denied") ||
              errMsg.toLowerCase().includes("observe mode")
                ? "denied"
                : "failed",
            summary: `Step "${step.title}" failed`,
            error: errMsg,
            durationMs: Date.now() - stepStart,
          });
          throw new Error(errMsg);
        }

        this.db.update((draft) => {
          const t = draft.computerWorkflows.find((w) => w.id === workflowId);
          const s = t?.steps[i];
          if (s && t) {
            s.status = "completed";
            s.verified = true;
            s.output = stepResult;
            s.completedAt = new Date().toISOString();
            t.progress = Math.round(((i + 1) / total) * 100);
            t.updatedAt = new Date().toISOString();
          }
        });
        this.computer.logExecution({
          workflowId,
          workflowName: wf.name,
          actionType: step.toolId,
          toolId: step.toolId,
          target: step.title,
          permissionDecision: explicitApproval ? "approved" : "allowed",
          status: "success",
          summary: `Completed "${step.title}"`,
          error: null,
          durationMs: Date.now() - stepStart,
        });
        this.computer.emitEvent(
          "workflow-step-completed",
          `Workflow "${wf.name}" completed step ${i + 1}/${total}: ${step.title}`,
          workflowId,
        );
      }

      this.db.update((draft) => {
        const t = draft.computerWorkflows.find((w) => w.id === workflowId);
        if (t) {
          t.status = "completed";
          t.progress = 100;
          t.resultSummary = `Completed ${t.steps.length} verified step(s).`;
          t.updatedAt = new Date().toISOString();
        }
      });
      this.computer.emitEvent("workflow-completed", `Workflow "${wf.name}" completed.`, workflowId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Workflow execution failed.";
      const cancelled = abortCtrl.signal.aborted;
      this.db.update((draft) => {
        const t = draft.computerWorkflows.find((w) => w.id === workflowId);
        if (t && t.status !== "paused") {
          t.status = cancelled ? "cancelled" : "failed";
          t.error = msg;
          t.updatedAt = new Date().toISOString();
        }
      });
      this.computer.emitEvent(
        cancelled ? "workflow-cancelled" : "workflow-failed",
        `Workflow "${wf.name}": ${msg}`,
        workflowId,
      );
    } finally {
      this.controllers.delete(workflowId);
      this.activeWorkflowIds.delete(workflowId);
    }

    return this.listWorkflows().find((w) => w.id === workflowId)!;
  }
}
