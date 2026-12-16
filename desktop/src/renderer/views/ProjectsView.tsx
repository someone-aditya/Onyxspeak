import { useState } from "react";
import { CheckSquare, FileOutput, FolderKanban, Layers, Plus, Trash2 } from "lucide-react";
import type { NavSectionId, OnyxProject, ProjectType } from "../../../../shared/types";
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  StatusTag,
  Textarea,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

export function ProjectsView({
  state,
  onRefreshState,
  onNavigate,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNavigate: (section: NavSectionId) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(state.onyxProjects[0]?.id ?? null);
  const [newProjName, setNewProjName] = useState("");
  const [newProjType, setNewProjType] = useState<ProjectType>("software");
  const [newWsName, setNewWsName] = useState("");
  const [newTaskTitle, setNewTaskTitle] = useState("");

  const active =
    state.onyxProjects.find((p) => p.id === selectedId) ?? state.onyxProjects[0] ?? null;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Alpha 9 · Project & Workspace Hub"
        title="ONYX Projects & Context Workspaces"
        description="Group tasks, notes, Knowledge Library collections, Coding workspaces, Research runs, and Computer workflows into persistent workspaces."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={state.activeWorkspaceId}
              onChange={async (e) => {
                const next = (await getBridge().workspaceSwitch(e.target.value)) as DesktopAppState;
                onRefreshState(next);
              }}
              aria-label="Active workspace"
            >
              {state.workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  Workspace: {w.name}
                </option>
              ))}
            </Select>
            <Input
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="New workspace"
              className="w-40"
            />
            <Button
              size="sm"
              disabled={!newWsName.trim()}
              onClick={async () => {
                const next = (await getBridge().workspaceCreate(
                  newWsName.trim(),
                )) as DesktopAppState;
                onRefreshState(next);
                setNewWsName("");
                onNotify?.("success", "Workspace created");
              }}
            >
              <Layers className="size-3.5" /> Add Workspace
            </Button>
          </div>
        }
      />

      <Card className="p-4">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newProjName.trim()) return;
            const res = (await getBridge().projectCreate({
              name: newProjName.trim(),
              type: newProjType,
            })) as { project: OnyxProject; state: DesktopAppState };
            onRefreshState(res.state);
            setSelectedId(res.project.id);
            setNewProjName("");
            onNotify?.("success", "Project created", res.project.name);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Input
            value={newProjName}
            onChange={(e) => setNewProjName(e.target.value)}
            placeholder="Project name (e.g. Q3 Product Launch)"
            className="flex-1 min-w-[220px]"
          />
          <Select
            value={newProjType}
            onChange={(e) => setNewProjType(e.target.value as ProjectType)}
          >
            <option value="software">Software</option>
            <option value="research">Research</option>
            <option value="content">Content</option>
            <option value="study">Study</option>
            <option value="personal">Personal</option>
            <option value="automation">Automation</option>
          </Select>
          <Button type="submit" variant="primary" disabled={!newProjName.trim()}>
            <Plus className="size-3.5" /> Create Project
          </Button>
        </form>
      </Card>

      {state.onyxProjects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="size-5" />}
          title="No ONYX projects created yet"
          description="Create a project above to organize milestones, link knowledge collections, track workflows, and export structured briefs."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Card className="p-3 space-y-1.5 self-start">
            {state.onyxProjects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedId(p.id)}
                className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                  active?.id === p.id
                    ? "border-[#38BDF8]/50 bg-[#171A20] text-[#E4E7EC]"
                    : "border-[#262A33] bg-[#060709] text-[#94A3B8] hover:text-[#E2E8F0]"
                }`}
              >
                <div className="truncate font-medium">{p.name}</div>
                <div className="mt-1 flex items-center justify-between font-mono text-[10px]">
                  <span>{p.type}</span>
                  <span>
                    {p.tasks.filter((t) => t.status === "done").length}/{p.tasks.length} tasks
                  </span>
                </div>
              </button>
            ))}
          </Card>

          {active && (
            <div className="space-y-4">
              <Card className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                        {active.name}
                      </h2>
                      <StatusTag tone="cyan">{active.type}</StatusTag>
                      <StatusTag tone={active.status === "completed" ? "success" : "neutral"}>
                        {active.status}
                      </StatusTag>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={async () => {
                        const content = [
                          `# ${active.name} (${active.type})`,
                          "",
                          `Status: ${active.status}`,
                          "",
                          "## Tasks",
                          ...active.tasks.map((t) => `- [${t.status}] ${t.title}`),
                          "",
                          "## Notes",
                          active.notes || "(none)",
                        ].join("\n");
                        const res = (await getBridge().outputExportDialog({
                          title: active.name,
                          format: "md",
                          content,
                          sourceType: "project",
                          sourceId: active.id,
                        })) as { record: { filePath: string }; state: DesktopAppState } | null;
                        if (res) {
                          onRefreshState(res.state);
                          onNotify?.("success", "Project brief exported", res.record.filePath);
                        }
                      }}
                    >
                      <FileOutput className="size-3.5" /> Export Brief
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        const next = (await getBridge().projectDelete(
                          active.id,
                        )) as DesktopAppState;
                        onRefreshState(next);
                        setSelectedId(null);
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>

                <Textarea
                  rows={4}
                  value={active.notes}
                  onChange={async (e) => {
                    const next = (await getBridge().projectUpdate(active.id, {
                      notes: e.target.value,
                    })) as DesktopAppState;
                    onRefreshState(next);
                  }}
                  placeholder="Project notes & architectural decisions..."
                />
              </Card>

              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] tracking-wider text-[#94A3B8] uppercase">
                    Milestones &amp; Tasks
                  </span>
                </div>
                <div className="flex gap-2">
                  <Input
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Add milestone or task..."
                  />
                  <Button
                    variant="primary"
                    disabled={!newTaskTitle.trim()}
                    onClick={async () => {
                      const next = (await getBridge().projectAddTask({
                        projectId: active.id,
                        title: newTaskTitle.trim(),
                      })) as DesktopAppState;
                      onRefreshState(next);
                      setNewTaskTitle("");
                    }}
                  >
                    <CheckSquare className="size-3.5" /> Add Task
                  </Button>
                </div>

                <div className="space-y-1.5">
                  {active.tasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs"
                    >
                      <span
                        className={`flex-1 truncate ${
                          task.status === "done" ? "line-through text-[#64748B]" : "text-[#E2E8F0]"
                        }`}
                      >
                        {task.title}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Select
                          value={task.status}
                          onChange={async (e) => {
                            const next = (await getBridge().projectUpdateTask(active.id, task.id, {
                              status: e.target.value,
                            })) as DesktopAppState;
                            onRefreshState(next);
                          }}
                        >
                          <option value="todo">To Do</option>
                          <option value="in-progress">In Progress</option>
                          <option value="done">Done</option>
                          <option value="blocked">Blocked</option>
                        </Select>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            const next = (await getBridge().projectDeleteTask(
                              active.id,
                              task.id,
                            )) as DesktopAppState;
                            onRefreshState(next);
                          }}
                        >
                          <Trash2 className="size-3.5 text-red-400" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-4 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => onNavigate("research")}>
                  Open Research Studio
                </Button>
                <Button size="sm" onClick={() => onNavigate("coding")}>
                  Open Coding Studio
                </Button>
                <Button size="sm" onClick={() => onNavigate("creator-studio")}>
                  Open Creator Studio
                </Button>
                <Button size="sm" onClick={() => onNavigate("knowledge-library")}>
                  Open Knowledge Library
                </Button>
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
