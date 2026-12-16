import crypto from "node:crypto";
import type { AgentType, PendingApproval, TaskItem } from "../../../shared/types";
import type { LocalDatabase } from "../database/store";
import type { CreatorStudioService } from "./creator-studio";
import type { IntelligenceEngine } from "./intelligence";
import type { KnowledgeLibraryService } from "./knowledge-library";
import type { ProviderManager } from "./providers/manager";

export class MissionControlService {
  private readonly db: LocalDatabase;
  private readonly providers: ProviderManager;
  private readonly knowledge: KnowledgeLibraryService;
  private readonly creator: CreatorStudioService;
  private readonly intelligence?: IntelligenceEngine;
  private emergencyStopped = false;

  constructor(
    db: LocalDatabase,
    providers: ProviderManager,
    knowledge: KnowledgeLibraryService,
    creator: CreatorStudioService,
    intelligence?: IntelligenceEngine,
  ) {
    this.db = db;
    this.providers = providers;
    this.knowledge = knowledge;
    this.creator = creator;
    this.intelligence = intelligence;
  }

  recoverInterruptedTasks(): number {
    const now = new Date().toISOString();
    let recoveredCount = 0;

    this.db.update((draft) => {
      for (const task of draft.tasks) {
        if (task.status === "running") {
          recoveredCount += 1;
          task.status = "failed";
          task.error = "Interrupted by application restart before completion.";
          task.updatedAt = now;
          task.logs.push({
            id: crypto.randomUUID(),
            timestamp: now,
            level: "warn",
            message: "Task marked failed during startup recovery after unexpected shutdown.",
          });
        }
      }
    });

    return recoveredCount;
  }

  listTasks(): TaskItem[] {
    return this.db.getSnapshot().tasks;
  }

  listApprovals(): PendingApproval[] {
    return this.db.getSnapshot().approvals;
  }

  createTask(params: {
    title: string;
    prompt: string;
    agent: AgentType;
    requiresApproval?: boolean;
  }): TaskItem {
    const now = new Date().toISOString();
    const requiresApproval =
      params.requiresApproval ??
      (params.agent === "file-management" || params.agent === "deployment");

    const task: TaskItem = {
      id: crypto.randomUUID(),
      title: params.title.trim() || `${params.agent} task`,
      prompt: params.prompt.trim(),
      agent: params.agent,
      status: "queued",
      progress: 0,
      requiresApproval,
      approved: !requiresApproval,
      output: "",
      error: null,
      createdAt: now,
      updatedAt: now,
      logs: [
        {
          id: crypto.randomUUID(),
          timestamp: now,
          level: "info",
          message: `Task queued for ${params.agent} agent.`,
        },
      ],
    };

    this.db.update((draft) => {
      draft.tasks.unshift(task);
      if (requiresApproval) {
        draft.approvals.unshift({
          id: crypto.randomUUID(),
          taskId: task.id,
          actionType: params.agent,
          description: `Approve ${params.agent} agent task: ${task.title}`,
          target: task.prompt.slice(0, 120),
          createdAt: now,
        });
      }
    });

    return task;
  }

  private appendLog(taskId: string, level: "info" | "warn" | "error" | "action", message: string) {
    this.db.update((draft) => {
      const t = draft.tasks.find((x) => x.id === taskId);
      if (!t) return;
      t.logs.push({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        level,
        message,
      });
      t.updatedAt = new Date().toISOString();
    });
  }

  approveTask(approvalId: string): void {
    let taskId: string | null = null;
    this.db.update((draft) => {
      const idx = draft.approvals.findIndex((a) => a.id === approvalId);
      if (idx === -1) return;
      const approval = draft.approvals[idx]!;
      taskId = approval.taskId;
      draft.approvals.splice(idx, 1);
      const t = draft.tasks.find((x) => x.id === approval.taskId);
      if (t) t.approved = true;
    });
    if (taskId) {
      this.appendLog(taskId, "action", "User granted permission.");
      this.db.appendAudit({
        actor: "MissionControl",
        action: "approve_task",
        target: taskId,
        approved: true,
        result: "success",
      });
      void this.runTask(taskId);
    }
  }

  rejectApproval(approvalId: string): void {
    this.db.update((draft) => {
      const idx = draft.approvals.findIndex((a) => a.id === approvalId);
      if (idx === -1) return;
      const approval = draft.approvals[idx]!;
      draft.approvals.splice(idx, 1);
      const t = draft.tasks.find((x) => x.id === approval.taskId);
      if (t) {
        t.status = "cancelled";
        t.error = "Denied by user.";
        t.updatedAt = new Date().toISOString();
      }
    });
  }

  async runTask(taskId: string): Promise<TaskItem> {
    this.emergencyStopped = false;
    const snap = this.db.getSnapshot();
    const task = snap.tasks.find((t) => t.id === taskId);
    if (!task) throw new Error("Task not found.");
    if (task.requiresApproval && !task.approved) {
      throw new Error("Task requires user approval before execution.");
    }

    this.db.update((draft) => {
      const t = draft.tasks.find((x) => x.id === taskId);
      if (t) {
        t.status = "running";
        t.progress = 15;
        t.error = null;
      }
    });
    this.appendLog(taskId, "info", `Starting ${task.agent} agent execution.`);

    try {
      let output = "";
      if (task.agent === "research") {
        const docs = this.knowledge.search(task.prompt, 5);
        this.appendLog(
          taskId,
          "info",
          `Found ${docs.length} matching Knowledge Library document(s).`,
        );
        const context = docs.map((d) => `[${d.title}]\n${d.content.slice(0, 1500)}`).join("\n\n");
        const messages = [
          {
            role: "system" as const,
            content:
              "You are ONYX Research Agent. Synthesize findings accurately and cite local sources if provided.",
          },
          {
            role: "user" as const,
            content: context
              ? `Question: ${task.prompt}\n\nLocal Knowledge Context:\n${context}`
              : task.prompt,
          },
        ];
        const res = this.intelligence
          ? await this.intelligence.execute({
              messages,
              taskCategory: "research",
              includesLocalDocumentContext: Boolean(context),
            })
          : await this.providers.executeChat({
              messages,
              onToken: () => {},
            });
        output = res.fullText;
      } else if (task.agent === "coding" || task.agent === "design") {
        const proj = this.creator.createProject({
          name: task.title,
          category: task.agent === "design" ? "design" : "web-app",
          description: task.prompt,
        });
        this.appendLog(taskId, "action", `Created Creator Studio workspace at ${proj.rootPath}`);
        try {
          const updated = await this.creator.generateWithAi(proj.id, task.prompt);
          output = `Generated ${Object.keys(updated.files).length} file(s) in ${updated.rootPath}.`;
        } catch (aiErr) {
          output = `Scaffolded starter project at ${proj.rootPath} (AI enrichment skipped: ${aiErr instanceof Error ? aiErr.message : "unavailable"}).`;
        }
      } else if (task.agent === "testing") {
        const projects = this.creator.list(false);
        const latest = projects[0];
        if (!latest) {
          output = "No active Creator Studio projects found to check.";
        } else {
          const check = this.creator.runChecks(latest.id);
          output = `Checked "${latest.name}": ${check.output}`;
        }
      } else if (task.agent === "file-management") {
        const docs = this.knowledge.list();
        const projects = this.creator.list(false);
        output = `Indexed ${docs.length} Knowledge Library item(s) and ${projects.length} Creator Studio project(s) under ${this.db.dataDir}.`;
      } else {
        const messages = [
          {
            role: "system" as const,
            content: `You are ONYX ${task.agent} agent. Provide a concrete, actionable plan with verification steps.`,
          },
          { role: "user" as const, content: task.prompt },
        ];
        const res = this.intelligence
          ? await this.intelligence.execute({
              messages,
              taskCategory: task.agent === "planning" ? "reasoning" : "productivity",
            })
          : await this.providers.executeChat({
              messages,
              onToken: () => {},
            });
        output = res.fullText;
      }

      if (this.emergencyStopped) {
        throw new Error("Aborted by Emergency Stop.");
      }

      this.db.update((draft) => {
        const t = draft.tasks.find((x) => x.id === taskId);
        if (t && t.status === "running") {
          t.status = "completed";
          t.progress = 100;
          t.output = output;
          t.updatedAt = new Date().toISOString();
        }
      });
      this.appendLog(taskId, "info", "Task completed.");
      this.db.pushNotification({
        title: `Task completed: ${task.title}`,
        body: output.slice(0, 140),
        level: "success",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Task execution failed.";
      this.db.update((draft) => {
        const t = draft.tasks.find((x) => x.id === taskId);
        if (t && t.status !== "cancelled" && t.status !== "paused") {
          t.status = "failed";
          t.error = msg;
          t.updatedAt = new Date().toISOString();
        }
      });
      this.appendLog(taskId, "error", msg);
    }

    return this.db.getSnapshot().tasks.find((t) => t.id === taskId)!;
  }

  pauseTask(taskId: string): void {
    this.db.update((draft) => {
      const t = draft.tasks.find((x) => x.id === taskId);
      if (t && (t.status === "running" || t.status === "queued")) {
        t.status = "paused";
        t.updatedAt = new Date().toISOString();
      }
    });
    this.appendLog(taskId, "warn", "Task paused by user.");
  }

  cancelTask(taskId: string): void {
    this.db.update((draft) => {
      const t = draft.tasks.find((x) => x.id === taskId);
      if (t) {
        t.status = "cancelled";
        t.updatedAt = new Date().toISOString();
      }
      draft.approvals = draft.approvals.filter((a) => a.taskId !== taskId);
    });
    this.appendLog(taskId, "warn", "Task cancelled by user.");
  }

  emergencyStopAll(): void {
    this.emergencyStopped = true;
    this.providers.abortAll();
    this.db.update((draft) => {
      for (const t of draft.tasks) {
        if (t.status === "running" || t.status === "queued") {
          t.status = "cancelled";
          t.error = "Stopped by Emergency Stop.";
          t.updatedAt = new Date().toISOString();
        }
      }
      draft.approvals = [];
    });
    this.db.appendAudit({
      actor: "User",
      action: "emergency_stop",
      target: "all_agents_and_ai",
      approved: true,
      result: "success",
    });
  }
}
