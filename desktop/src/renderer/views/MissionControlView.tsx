import { useState } from "react";
import { Check, Pause, Play, Plus, RefreshCw, ShieldAlert, X } from "lucide-react";
import type { AgentType } from "../../../../shared/types";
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

export function MissionControlView({
  state,
  onRefreshState,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
}) {
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [agent, setAgent] = useState<AgentType>("planning");
  const [requiresApproval, setRequiresApproval] = useState(false);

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
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="font-mono text-xs tracking-widest text-[#38BDF8] uppercase">
            Orchestration
          </div>
          <h1 className="mt-1 text-2xl font-bold text-[#E2E8F0]">Mission Control</h1>
        </div>
        <button
          type="button"
          onClick={async () => {
            const next = (await getBridge().emergencyStop()) as DesktopAppState;
            onRefreshState(next);
          }}
          className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-300"
        >
          <ShieldAlert className="size-4" />
          Emergency Stop All
        </button>
      </div>

      {state.approvals.length > 0 && (
        <section className="space-y-3 rounded-xl border border-[#38BDF8]/40 bg-[#0F1014] p-5">
          <h2 className="text-sm font-semibold text-[#38BDF8]">Pending Permission Approvals</h2>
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
                  <button
                    type="button"
                    onClick={async () => {
                      const next = (await getBridge().approveTask(a.id)) as DesktopAppState;
                      onRefreshState(next);
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-[#38BDF8] px-3 py-1.5 font-semibold text-[#060709]"
                  >
                    <Check className="size-3.5" /> Approve & Run
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const next = (await getBridge().rejectApproval(a.id)) as DesktopAppState;
                      onRefreshState(next);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-[#262A33] bg-[#171A20] px-3 py-1.5 text-[#E2E8F0]"
                  >
                    <X className="size-3.5" /> Deny
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <form
        onSubmit={create}
        className="grid gap-3 rounded-xl border border-[#262A33] bg-[#0F1014] p-5 md:grid-cols-4"
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Task title"
          className="rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-sm text-[#E2E8F0]"
        />
        <select
          value={agent}
          onChange={(e) => setAgent(e.target.value as AgentType)}
          className="rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-sm text-[#E2E8F0]"
        >
          {AGENTS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Instruction for agent..."
          className="rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-sm text-[#E2E8F0] md:col-span-2"
        />
        <label className="flex items-center gap-2 text-xs text-[#94A3B8] md:col-span-3">
          <input
            type="checkbox"
            checked={requiresApproval}
            onChange={(e) => setRequiresApproval(e.target.checked)}
          />
          Require explicit approval before executing
        </label>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060709]"
        >
          <Plus className="size-4" /> Queue Task
        </button>
      </form>

      <div className="space-y-3">
        {state.tasks.length === 0 ? (
          <div className="rounded-xl border border-[#262A33] bg-[#0F1014] p-6 text-sm text-[#94A3B8]">
            No tasks queued yet.
          </div>
        ) : (
          state.tasks.map((t) => (
            <article
              key={t.id}
              className="space-y-3 rounded-xl border border-[#262A33] bg-[#0F1014] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#E2E8F0]">{t.title}</span>
                    <span className="rounded border border-[#262A33] bg-[#171A20] px-2 py-0.5 font-mono text-[10px] text-[#38BDF8] uppercase">
                      {t.agent}
                    </span>
                    <span className="rounded border border-[#262A33] px-2 py-0.5 font-mono text-[10px] uppercase text-[#94A3B8]">
                      {t.status} · {t.progress}%
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#94A3B8]">{t.prompt}</p>
                </div>
                <div className="flex gap-2 text-xs">
                  {(t.status === "paused" || t.status === "failed" || t.status === "queued") &&
                    t.approved && (
                      <button
                        type="button"
                        onClick={async () => {
                          const next = (await getBridge().runTask(t.id)) as DesktopAppState;
                          onRefreshState(next);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#262A33] bg-[#171A20] px-2.5 py-1 text-[#E2E8F0]"
                      >
                        {t.status === "failed" ? (
                          <RefreshCw className="size-3" />
                        ) : (
                          <Play className="size-3" />
                        )}
                        {t.status === "failed" ? "Retry" : "Run"}
                      </button>
                    )}
                  {(t.status === "running" || t.status === "queued") && (
                    <button
                      type="button"
                      onClick={async () => {
                        const next = (await getBridge().pauseTask(t.id)) as DesktopAppState;
                        onRefreshState(next);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#262A33] bg-[#171A20] px-2.5 py-1 text-[#E2E8F0]"
                    >
                      <Pause className="size-3" /> Pause
                    </button>
                  )}
                  {t.status !== "completed" && t.status !== "cancelled" && (
                    <button
                      type="button"
                      onClick={async () => {
                        const next = (await getBridge().cancelTask(t.id)) as DesktopAppState;
                        onRefreshState(next);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-red-300"
                    >
                      <X className="size-3" /> Cancel
                    </button>
                  )}
                </div>
              </div>
              {t.output && (
                <pre className="max-h-48 overflow-auto rounded-lg border border-[#262A33] bg-[#060709] p-3 text-xs whitespace-pre-wrap text-[#E2E8F0]">
                  {t.output}
                </pre>
              )}
              {t.error && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                  {t.error}
                </div>
              )}
              <details className="text-xs text-[#94A3B8]">
                <summary className="cursor-pointer">Task Logs ({t.logs.length})</summary>
                <ul className="mt-2 space-y-1 font-mono text-[11px]">
                  {t.logs.map((l) => (
                    <li key={l.id}>
                      [{l.level}] {l.message}
                    </li>
                  ))}
                </ul>
              </details>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
