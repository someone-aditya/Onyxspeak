import { useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  ShieldAlert,
  X,
} from "lucide-react";
import type { AgentType, TaskStatus } from "../../../../shared/types";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Input,
  PageHeader,
  ProgressBar,
  Select,
  StatusTag,
  type StatusTone,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

const AGENTS: Array<{ id: AgentType; label: string }> = [
  { id: "research", label: "Research Agent" },
  { id: "coding", label: "Coding Agent" },
  { id: "design", label: "Design Agent" },
  { id: "testing", label: "Testing Agent" },
  { id: "file-management", label: "File Management Agent" },
  { id: "planning", label: "Project Planning Agent" },
  { id: "deployment", label: "Deployment Agent" },
];

function taskTone(status: TaskStatus): StatusTone {
  switch (status) {
    case "completed":
      return "success";
    case "running":
      return "cyan";
    case "failed":
      return "error";
    case "paused":
      return "warning";
    case "cancelled":
    case "queued":
    default:
      return "neutral";
  }
}

function TaskStatusIcon({ status }: { status: TaskStatus }) {
  switch (status) {
    case "completed":
      return <CheckCircle2 className="size-3" />;
    case "failed":
      return <AlertCircle className="size-3" />;
    case "paused":
      return <Pause className="size-3" />;
    case "running":
      return <Play className="size-3" />;
    default:
      return <Clock className="size-3" />;
  }
}

export function MissionControlView({
  state,
  onRefreshState,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [agent, setAgent] = useState<AgentType>("planning");
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [confirmEmergencyStop, setConfirmEmergencyStop] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    const next = (await getBridge().createTask({
      title: title || `${agent} task`,
      prompt,
      agent,
      requiresApproval,
    })) as DesktopAppState;
    onRefreshState(next);
    setTitle("");
    setPrompt("");
    onNotify?.("success", "Task queued in Mission Control", title || agent);
  };

  const runningCount = state.tasks.filter(
    (t) => t.status === "running" || t.status === "queued",
  ).length;
  const completedCount = state.tasks.filter((t) => t.status === "completed").length;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Orchestration"
        title="Mission Control"
        description="Assign background tasks to specialized ONYX agents with pause, retry, cancel, and explicit permission approval gates."
        actions={
          <Button variant="danger" onClick={() => setConfirmEmergencyStop(true)}>
            <ShieldAlert className="size-4" />
            Emergency Stop All
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card variant="inset" className="p-3.5">
          <div className="text-[11px] text-[#94A3B8]">Total Tasks</div>
          <div className="mt-1 font-mono text-xl font-bold text-[#E4E7EC] tabular-nums">
            {state.tasks.length}
          </div>
        </Card>
        <Card variant="inset" className="p-3.5">
          <div className="text-[11px] text-[#94A3B8]">Active Queue</div>
          <div className="mt-1 font-mono text-xl font-bold text-[#38BDF8] tabular-nums">
            {runningCount}
          </div>
        </Card>
        <Card variant="inset" className="p-3.5">
          <div className="text-[11px] text-[#94A3B8]">Completed</div>
          <div className="mt-1 font-mono text-xl font-bold text-emerald-300 tabular-nums">
            {completedCount}
          </div>
        </Card>
        <Card variant="inset" className="p-3.5">
          <div className="text-[11px] text-[#94A3B8]">Pending Approvals</div>
          <div className="mt-1 font-mono text-xl font-bold text-amber-200 tabular-nums">
            {state.approvals.length}
          </div>
        </Card>
      </div>

      {state.approvals.length > 0 && (
        <Card variant="highlight" className="space-y-3 p-5">
          <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#38BDF8]">
            <ShieldAlert className="size-4" />
            Pending Permission Approvals ({state.approvals.length})
          </div>
          <div className="space-y-2">
            {state.approvals.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#262A33] bg-[#060709] p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-[#E2E8F0]">{a.description}</div>
                  <div className="text-[#94A3B8]">{a.target}</div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={async () => {
                      const next = (await getBridge().approveTask(a.id)) as DesktopAppState;
                      onRefreshState(next);
                      onNotify?.("success", "Task approved");
                    }}
                  >
                    <Check className="size-3.5" /> Approve &amp; Run
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      const next = (await getBridge().rejectApproval(a.id)) as DesktopAppState;
                      onRefreshState(next);
                      onNotify?.("info", "Task approval denied");
                    }}
                  >
                    <X className="size-3.5" /> Deny
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="p-5">
        <form onSubmit={create} className="grid gap-3 md:grid-cols-4">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title"
          />
          <Select
            value={agent}
            onChange={(e) => setAgent(e.target.value as AgentType)}
            aria-label="Agent type"
          >
            {AGENTS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </Select>
          <Input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Instruction for agent..."
            className="md:col-span-2"
          />
          <label className="flex items-center gap-2 text-xs text-[#94A3B8] md:col-span-3 cursor-pointer">
            <input
              type="checkbox"
              checked={requiresApproval}
              onChange={(e) => setRequiresApproval(e.target.checked)}
              className="accent-[#38BDF8]"
            />
            Require explicit approval before executing
          </label>
          <Button type="submit" variant="primary" size="md">
            <Plus className="size-4" /> Queue Task
          </Button>
        </form>
      </Card>

      <div className="space-y-3">
        {state.tasks.length === 0 ? (
          <EmptyState
            icon={<Rocket className="size-5" />}
            title="No tasks queued yet"
            description="Create an instruction above to launch an agent workflow with live logs and progress."
          />
        ) : (
          state.tasks.map((t) => (
            <Card key={t.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-semibold text-[#E4E7EC]">
                      {t.title}
                    </span>
                    <StatusTag tone="cyan">{t.agent}</StatusTag>
                    <StatusTag
                      tone={taskTone(t.status)}
                      icon={<TaskStatusIcon status={t.status} />}
                    >
                      <span className="tabular-nums">
                        {t.status} · {t.progress}%
                      </span>
                    </StatusTag>
                  </div>
                  <p className="text-xs text-[#94A3B8]">{t.prompt}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(t.status === "paused" || t.status === "failed" || t.status === "queued") &&
                    t.approved && (
                      <Button
                        size="sm"
                        onClick={async () => {
                          const next = (await getBridge().runTask(t.id)) as DesktopAppState;
                          onRefreshState(next);
                        }}
                      >
                        {t.status === "failed" ? (
                          <RefreshCw className="size-3" />
                        ) : (
                          <Play className="size-3" />
                        )}
                        {t.status === "failed" ? "Retry" : "Run"}
                      </Button>
                    )}
                  {(t.status === "running" || t.status === "queued") && (
                    <Button
                      size="sm"
                      onClick={async () => {
                        const next = (await getBridge().pauseTask(t.id)) as DesktopAppState;
                        onRefreshState(next);
                      }}
                    >
                      <Pause className="size-3" /> Pause
                    </Button>
                  )}
                  {t.status !== "completed" && t.status !== "cancelled" && (
                    <Button size="sm" variant="danger" onClick={() => setConfirmCancelId(t.id)}>
                      <X className="size-3" /> Cancel
                    </Button>
                  )}
                </div>
              </div>

              <ProgressBar
                value={t.progress}
                label={`${t.title} progress`}
                tone={t.status === "completed" ? "success" : "cyan"}
              />

              {t.output && (
                <pre className="max-h-48 overflow-auto rounded-lg border border-[#262A33] bg-[#060709] p-3 font-mono text-xs whitespace-pre-wrap text-[#E2E8F0]">
                  {t.output}
                </pre>
              )}
              {t.error && <InlineAlert tone="error">{t.error}</InlineAlert>}
              <details className="text-xs text-[#94A3B8]">
                <summary className="cursor-pointer select-none hover:text-[#E2E8F0]">
                  Task Logs (<span className="tabular-nums">{t.logs.length}</span>)
                </summary>
                <ul className="mt-2 space-y-1 font-mono text-[11px]">
                  {t.logs.map((l) => (
                    <li key={l.id}>
                      [{l.level}] {l.message}
                    </li>
                  ))}
                </ul>
              </details>
            </Card>
          ))
        )}
      </div>

      <ConfirmDialog
        open={confirmCancelId !== null}
        title="Cancel active task?"
        description="Cancelling stops remaining task steps and records the cancellation in the task log."
        confirmLabel="Cancel Task"
        tone="danger"
        onCancel={() => setConfirmCancelId(null)}
        onConfirm={() => {
          if (!confirmCancelId) return;
          const id = confirmCancelId;
          setConfirmCancelId(null);
          void getBridge()
            .cancelTask(id)
            .then((next) => {
              onRefreshState(next as DesktopAppState);
              onNotify?.("warning", "Task cancelled");
            });
        }}
      />

      <ConfirmDialog
        open={confirmEmergencyStop}
        title="Trigger Emergency Stop?"
        description="This immediately aborts active AI generations, stops spoken output, and pauses running agent tasks."
        confirmLabel="Emergency Stop All"
        tone="danger"
        onCancel={() => setConfirmEmergencyStop(false)}
        onConfirm={() => {
          setConfirmEmergencyStop(false);
          void getBridge()
            .emergencyStop()
            .then((next) => {
              onRefreshState(next as DesktopAppState);
              onNotify?.("warning", "Emergency stop executed");
            });
        }}
      />
    </div>
  );
}
