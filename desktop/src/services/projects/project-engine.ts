import crypto from "node:crypto";
import type {
  AgentRoleId,
  NavSectionId,
  OnyxProject,
  OnyxWorkspace,
  ProjectPriority,
  ProjectStatus,
  ProjectType,
  WorkspaceProjectTask,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import type { LocalDatabase } from "../../database/store";

export class ProjectEngine {
  private readonly db: LocalDatabase;
  private readonly core: OnyxCore;

  constructor(db: LocalDatabase, core: OnyxCore) {
    this.db = db;
    this.core = core;
    this.core.modules.register({
      id: "project-engine",
      name: "ProjectEngine",
      version: "1.0.0-beta.1",
      status: "ready",
      detail: "Unified personal projects, workspace contexts, milestones, and linked resources",
      capabilities: [
        "unified-projects",
        "workspace-contexts",
        "task-milestones",
        "cross-module-linking",
      ],
    });
  }

  listProjects(): OnyxProject[] {
    return this.db.getSnapshot().onyxProjects;
  }

  createProject(params: {
    name: string;
    type: ProjectType;
    description?: string;
    goals?: string[];
    workspaceId?: string;
    linkedCollectionIds?: string[];
    linkedMemoryIds?: string[];
    linkedCreatorProjectId?: string | null;
    linkedResearchIds?: string[];
    linkedWorkflowIds?: string[];
    linkedCodingPath?: string | null;
    associatedAgents?: AgentRoleId[];
  }): OnyxProject {
    const now = new Date().toISOString();
    const snap = this.db.getSnapshot();
    const project: OnyxProject = {
      id: crypto.randomUUID(),
      workspaceId: params.workspaceId ?? snap.activeWorkspaceId,
      name: params.name.trim() || "Untitled Project",
      type: params.type,
      description: params.description?.trim() ?? "",
      goals: (params.goals ?? []).map((g) => g.trim()).filter(Boolean),
      status: "active",
      notes: "",
      linkedCollectionIds: params.linkedCollectionIds ?? [],
      linkedMemoryIds: params.linkedMemoryIds ?? [],
      linkedCreatorProjectId: params.linkedCreatorProjectId ?? null,
      linkedResearchIds: params.linkedResearchIds ?? [],
      linkedWorkflowIds: params.linkedWorkflowIds ?? [],
      linkedCodingPath: params.linkedCodingPath ?? null,
      associatedAgents: params.associatedAgents ?? ["general"],
      tasks: [],
      activityHistory: [
        { id: crypto.randomUUID(), timestamp: now, message: `Project created (${params.type}).` },
      ],
      createdAt: now,
      updatedAt: now,
    };
    this.db.update((draft) => {
      draft.onyxProjects.unshift(project);
    });
    this.core.events.emit("project:event", {
      type: "project-created",
      projectId: project.id,
      message: `Created project ${project.name}`,
    });
    return project;
  }

  updateProject(
    projectId: string,
    patch: Partial<
      Pick<
        OnyxProject,
        | "name"
        | "description"
        | "goals"
        | "status"
        | "notes"
        | "linkedCollectionIds"
        | "linkedMemoryIds"
        | "linkedCreatorProjectId"
        | "linkedResearchIds"
        | "linkedWorkflowIds"
        | "linkedCodingPath"
        | "associatedAgents"
      >
    >,
  ): OnyxProject {
    let updated: OnyxProject | null = null;
    this.db.update((draft) => {
      const target = draft.onyxProjects.find((p) => p.id === projectId);
      if (!target) return;
      if (patch.name !== undefined) target.name = patch.name;
      if (patch.description !== undefined) target.description = patch.description;
      if (patch.goals !== undefined) target.goals = patch.goals;
      if (patch.status !== undefined) target.status = patch.status;
      if (patch.notes !== undefined) target.notes = patch.notes;
      if (patch.linkedCollectionIds !== undefined)
        target.linkedCollectionIds = patch.linkedCollectionIds;
      if (patch.linkedMemoryIds !== undefined) target.linkedMemoryIds = patch.linkedMemoryIds;
      if (patch.linkedCreatorProjectId !== undefined)
        target.linkedCreatorProjectId = patch.linkedCreatorProjectId;
      if (patch.linkedResearchIds !== undefined) target.linkedResearchIds = patch.linkedResearchIds;
      if (patch.linkedWorkflowIds !== undefined) target.linkedWorkflowIds = patch.linkedWorkflowIds;
      if (patch.linkedCodingPath !== undefined) target.linkedCodingPath = patch.linkedCodingPath;
      if (patch.associatedAgents !== undefined) target.associatedAgents = patch.associatedAgents;
      target.updatedAt = new Date().toISOString();
      target.activityHistory.unshift({
        id: crypto.randomUUID(),
        timestamp: target.updatedAt,
        message: "Updated project metadata/links.",
      });
      if (target.activityHistory.length > 50) {
        target.activityHistory = target.activityHistory.slice(0, 50);
      }
      updated = structuredClone(target);
    });
    const finalProject = updated as OnyxProject | null;
    if (!finalProject) throw new Error("Project not found.");
    this.core.events.emit("project:event", {
      type: "project-updated",
      projectId,
      message: `Updated project ${finalProject.name}`,
    });
    return finalProject;
  }

  deleteProject(projectId: string): void {
    this.db.update((draft) => {
      draft.onyxProjects = draft.onyxProjects.filter((p) => p.id !== projectId);
    });
    this.core.events.emit("project:event", {
      type: "project-deleted",
      projectId,
      message: `Deleted project ${projectId}`,
    });
  }

  addTask(
    projectId: string,
    params: {
      title: string;
      description?: string;
      priority?: ProjectPriority;
      dueDate?: string | null;
      assignedAgentId?: AgentRoleId | null;
    },
  ): WorkspaceProjectTask {
    const now = new Date().toISOString();
    const task: WorkspaceProjectTask = {
      id: crypto.randomUUID(),
      projectId,
      title: params.title.trim() || "Untitled Task",
      description: params.description?.trim() ?? "",
      status: "todo",
      priority: params.priority ?? "medium",
      dueDate: params.dueDate ?? null,
      assignedAgentId: params.assignedAgentId ?? null,
      agentTaskId: null,
      resultSummary: null,
      createdAt: now,
      updatedAt: now,
    };
    let found = false;
    this.db.update((draft) => {
      const target = draft.onyxProjects.find((p) => p.id === projectId);
      if (!target) return;
      found = true;
      target.tasks.unshift(task);
      target.updatedAt = now;
      target.activityHistory.unshift({
        id: crypto.randomUUID(),
        timestamp: now,
        message: `Added task "${task.title}"`,
      });
    });
    if (!found) throw new Error("Project not found.");
    this.core.events.emit("project:event", {
      type: "project-task-added",
      projectId,
      message: `Added task ${task.title}`,
    });
    return task;
  }

  updateTask(
    projectId: string,
    taskId: string,
    patch: Partial<
      Pick<
        WorkspaceProjectTask,
        | "title"
        | "description"
        | "status"
        | "priority"
        | "dueDate"
        | "assignedAgentId"
        | "agentTaskId"
        | "resultSummary"
      >
    >,
  ): WorkspaceProjectTask {
    let updated: WorkspaceProjectTask | null = null;
    this.db.update((draft) => {
      const proj = draft.onyxProjects.find((p) => p.id === projectId);
      const task = proj?.tasks.find((t) => t.id === taskId);
      if (!proj || !task) return;
      if (patch.title !== undefined) task.title = patch.title;
      if (patch.description !== undefined) task.description = patch.description;
      if (patch.status !== undefined) task.status = patch.status;
      if (patch.priority !== undefined) task.priority = patch.priority;
      if (patch.dueDate !== undefined) task.dueDate = patch.dueDate;
      if (patch.assignedAgentId !== undefined) task.assignedAgentId = patch.assignedAgentId;
      if (patch.agentTaskId !== undefined) task.agentTaskId = patch.agentTaskId;
      if (patch.resultSummary !== undefined) task.resultSummary = patch.resultSummary;
      task.updatedAt = new Date().toISOString();
      proj.updatedAt = task.updatedAt;
      updated = structuredClone(task);
    });
    const finalTask = updated as WorkspaceProjectTask | null;
    if (!finalTask) throw new Error("Project task not found.");
    this.core.events.emit("project:event", {
      type: "project-task-updated",
      projectId,
      message: `Updated task ${finalTask.title}`,
    });
    return finalTask;
  }

  deleteTask(projectId: string, taskId: string): void {
    this.db.update((draft) => {
      const proj = draft.onyxProjects.find((p) => p.id === projectId);
      if (!proj) return;
      proj.tasks = proj.tasks.filter((t) => t.id !== taskId);
      proj.updatedAt = new Date().toISOString();
    });
    this.core.events.emit("project:event", {
      type: "project-task-deleted",
      projectId,
      message: `Deleted task ${taskId}`,
    });
  }

  setProjectStatus(projectId: string, status: ProjectStatus): OnyxProject {
    return this.updateProject(projectId, { status });
  }

  getProjectLinkedSummary(projectId: string) {
    const snap = this.db.getSnapshot();
    const project = snap.onyxProjects.find((p) => p.id === projectId);
    if (!project) throw new Error("Project not found.");
    return {
      projectId: project.id,
      tasksDone: project.tasks.filter((t) => t.status === "done").length,
      tasksTotal: project.tasks.length,
      conversationsCount: snap.conversations.filter(
        (c) => !c.deletedAt && c.projectId === project.id,
      ).length,
      collectionsCount: project.linkedCollectionIds.length,
      memoriesCount: project.linkedMemoryIds.length,
      researchCount: project.linkedResearchIds.length,
      workflowsCount: project.linkedWorkflowIds.length,
      outputsCount: snap.generatedOutputs.filter((o) => o.sourceId === project.id).length,
    };
  }

  listWorkspaces(): OnyxWorkspace[] {
    return this.db.getSnapshot().workspaces;
  }

  createWorkspace(params: {
    name: string;
    description?: string;
    projectId?: string | null;
  }): OnyxWorkspace {
    const now = new Date().toISOString();
    const ws: OnyxWorkspace = {
      id: crypto.randomUUID(),
      name: params.name.trim() || "New Workspace",
      description: params.description?.trim() ?? "",
      projectId: params.projectId ?? null,
      activeView: "home",
      linkedCollectionIds: [],
      linkedMemoryIds: [],
      codingRootPath: null,
      createdAt: now,
      updatedAt: now,
    };
    this.db.update((draft) => {
      draft.workspaces.push(ws);
      draft.activeWorkspaceId = ws.id;
    });
    this.core.events.emit("project:event", {
      type: "workspace-created",
      projectId: ws.projectId ?? "",
      message: `Created workspace ${ws.name}`,
    });
    return ws;
  }

  switchWorkspace(workspaceId: string): OnyxWorkspace {
    const existing = this.db.getSnapshot().workspaces.find((w) => w.id === workspaceId);
    if (!existing) throw new Error("Workspace not found.");
    this.db.update((draft) => {
      draft.activeWorkspaceId = workspaceId;
    });
    this.core.events.emit("project:event", {
      type: "workspace-switched",
      projectId: existing.projectId ?? "",
      message: `Switched workspace to ${existing.name}`,
    });
    return existing;
  }

  updateWorkspace(
    workspaceId: string,
    patch: Partial<
      Pick<
        OnyxWorkspace,
        | "name"
        | "description"
        | "projectId"
        | "activeView"
        | "linkedCollectionIds"
        | "linkedMemoryIds"
        | "codingRootPath"
      >
    >,
  ): OnyxWorkspace {
    let updated: OnyxWorkspace | null = null;
    this.db.update((draft) => {
      const ws = draft.workspaces.find((w) => w.id === workspaceId);
      if (!ws) return;
      if (patch.name !== undefined) ws.name = patch.name;
      if (patch.description !== undefined) ws.description = patch.description;
      if (patch.projectId !== undefined) ws.projectId = patch.projectId;
      if (patch.activeView !== undefined) ws.activeView = patch.activeView;
      if (patch.linkedCollectionIds !== undefined)
        ws.linkedCollectionIds = patch.linkedCollectionIds;
      if (patch.linkedMemoryIds !== undefined) ws.linkedMemoryIds = patch.linkedMemoryIds;
      if (patch.codingRootPath !== undefined) ws.codingRootPath = patch.codingRootPath;
      ws.updatedAt = new Date().toISOString();
      updated = structuredClone(ws);
    });
    const finalWorkspace = updated as OnyxWorkspace | null;
    if (!finalWorkspace) throw new Error("Workspace not found.");
    this.core.events.emit("project:event", {
      type: "workspace-updated",
      projectId: finalWorkspace.projectId ?? "",
      message: `Updated workspace ${finalWorkspace.name}`,
    });
    return finalWorkspace;
  }

  setActiveWorkspaceView(view: NavSectionId): void {
    const activeId = this.db.getSnapshot().activeWorkspaceId;
    this.db.update((draft) => {
      const ws = draft.workspaces.find((w) => w.id === activeId);
      if (ws) {
        ws.activeView = view;
        ws.updatedAt = new Date().toISOString();
      }
    });
  }
}
