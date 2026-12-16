import { useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  FolderPlus,
  Play,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  XCircle,
} from "lucide-react";
import { AGENT_DEFINITIONS } from "../../../../shared/state-normalizer";
import type { AgentPermissionMode, AgentRoleId } from "../../../../shared/types";
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  PageHeader,
  StatusTag,
  Textarea,
} from "../components/ui/Primitives";
import { getBridge, type DesktopAppState } from "../types";

interface AgentsViewProps {
  state: DesktopAppState;
  onRefreshState: (raw: unknown) => void;
  onNotify: (
    tone: "info" | "success" | "warning" | "error",
    title: string,
    detail?: string,
  ) => void;
}

const PERMISSION_MODES: Array<{ id: AgentPermissionMode; label: string; hint: string }> = [
  {
    id: "observe",
    label: "Observe",
    hint: "Read-only & compute tools only. Blocks all file writes and app launches.",
  },
  {
    id: "assist",
    label: "Assist",
    hint: "Low-risk tools run immediately; medium & high-risk actions pause for approval.",
  },
  {
    id: "execute",
    label: "Execute",
    hint: "Low & medium-risk tools run automatically inside approved folders; high-risk tools still gate.",
  },
];

export function AgentsView({ state, onRefreshState, onNotify }: AgentsViewProps) {
  const [selectedAgent, setSelectedAgent] = useState<AgentRoleId>("general");
  const [goal, setGoal] = useState("");
  const [launching, setLaunching] = useState(false);
  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(
    state.agentExecutions[0]?.id ?? null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pendingApprovals = useMemo(
    () => state.agentApprovals.filter((a) => a.status === "pending"),
    [state.agentApprovals],
  );
  const activeAgentDef =
    AGENT_DEFINITIONS.find((a) => a.id === selectedAgent) ?? AGENT_DEFINITIONS[0]!;
  const selectedExecution =
    state.agentExecutions.find((e) => e.id === selectedExecutionId) ??
    state.agentExecutions[0] ??
    null;

  const handleLaunch = async () => {
    if (!goal.trim()) return;
    setLaunching(true);
    setErrorMsg(null);
    try {
      const res = (await getBridge().agentStart({
        agentId: selectedAgent,
        goal: goal.trim(),
        waitForCompletion: false,
      })) as { execution?: { id: string }; state: unknown };
      onRefreshState(res.state);
      if (res.execution?.id) {
        setSelectedExecutionId(res.execution.id);
      }
      setGoal("");
      onNotify("info", `${activeAgentDef.name} started`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to launch agent.";
      setErrorMsg(msg);
      onNotify("error", "Agent start failed", msg);
    } finally {
      setLaunching(false);
    }
  };

  const handleUpdatePolicy = async (patch: Record<string, unknown>) => {
    const next = await getBridge().agentUpdatePolicy(patch);
    onRefreshState(next);
  };

  const handleApprove = async (approvalId: string) => {
    try {
      const next = await getBridge().agentApprove(approvalId);
      onRefreshState(next);
      onNotify("success", "Action approved and agent resumed");
    } catch (err) {
      onNotify("error", "Approval failed", err instanceof Error ? err.message : "Unknown error");
    }
  };

  const handleReject = async (approvalId: string) => {
    const next = await getBridge().agentReject(approvalId);
    onRefreshState(next);
    onNotify("warning", "Action rejected");
  };

  const handleToggleAllowedApp = async (appId: string) => {
    const current = state.agentPolicy.allowedAppIds;
    const nextApps = current.includes(appId)
      ? current.filter((id) => id !== appId)
      : [...current, appId];
    await handleUpdatePolicy({ allowedAppIds: nextApps });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Autonomous Runtime"
        title="Agent Center & Permission Guardrails"
        description="Run multi-step tasks across 6 specialized agents with transparent step plans, expiring approval gates, approved-folder confinement, and instant cancellation."
        actions={
          <StatusTag
            tone={
              state.agentPolicy.mode === "observe"
                ? "violet"
                : state.agentPolicy.mode === "assist"
                  ? "cyan"
                  : "warning"
            }
            icon={<ShieldCheck className="size-3" />}
          >
            Policy: {state.agentPolicy.mode}
          </StatusTag>
        }
      />

      {errorMsg && (
        <InlineAlert tone="error" onDismiss={() => setErrorMsg(null)}>
          {errorMsg}
        </InlineAlert>
      )}

      {/* Pending Agent Approvals Queue */}
      {pendingApprovals.length > 0 && (
        <Card variant="highlight" className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
            <ShieldAlert className="size-4 text-amber-300" />
            <span>Pending Permission Approvals ({pendingApprovals.length})</span>
          </div>
          <div className="space-y-2">
            {pendingApprovals.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-[#060709] p-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 font-mono text-[#E4E7EC]">
                    <span>{req.toolName}</span>
                    <span className="text-[#64748B]">·</span>
                    <span className="text-amber-300 uppercase">{req.riskLevel} risk</span>
                    <span className="text-[#64748B]">·</span>
                    <span className="text-[#94A3B8]">{req.agentId} agent</span>
                  </div>
                  <div className="text-[#94A3B8]">{req.actionSummary}</div>
                  <div className="truncate font-mono text-[11px] text-[#64748B]">
                    Target: {req.target}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="primary" onClick={() => void handleApprove(req.id)}>
                    <CheckCircle2 className="size-3.5" /> Approve &amp; Resume
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void handleReject(req.id)}>
                    <XCircle className="size-3.5" /> Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Launcher + Permission Policy */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="p-5 space-y-4 lg:col-span-7">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
              Launch Specialized Agent
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Choose an agent role and describe the multi-step goal. Each agent can only invoke its
              authorized tools.
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {AGENT_DEFINITIONS.map((def) => {
              const active = def.id === selectedAgent;
              return (
                <button
                  key={def.id}
                  type="button"
                  onClick={() => setSelectedAgent(def.id)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    active
                      ? "border-[#38BDF8] bg-[#38BDF8]/10 text-[#E4E7EC]"
                      : "border-[#262A33] bg-[#060709] text-[#94A3B8] hover:border-[#38BDF8]/40 hover:text-[#E2E8F0]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-[#E4E7EC]">
                      {def.name}
                    </span>
                    <Bot className={`size-3.5 ${active ? "text-[#38BDF8]" : "text-[#64748B]"}`} />
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#94A3B8]">
                    {def.description}
                  </p>
                  <div className="mt-1.5 truncate font-mono text-[10px] text-[#64748B]">
                    Tools: {def.allowedTools.join(" · ")}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            <Textarea
              rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder={`Describe a goal for ${activeAgentDef.name} (e.g. "Inspect system telemetry and summarize local models" or "Write file notes.md with project roadmap")…`}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
              <span>
                Max {state.agentPolicy.maxSteps} steps · Delegation depth ≤{" "}
                {state.agentPolicy.maxDelegationDepth}
              </span>
              <Button
                size="sm"
                variant="primary"
                loading={launching}
                disabled={!goal.trim()}
                onClick={() => void handleLaunch()}
              >
                <Play className="size-3.5" /> Start Agent Workflow
              </Button>
            </div>
          </div>
        </Card>

        <Card className="p-5 space-y-4 lg:col-span-5">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
              Permission Mode &amp; Sandboxing
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Controls tool autonomy, folder confinement, web access, and allowlisted desktop apps.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {PERMISSION_MODES.map((m) => {
              const active = state.agentPolicy.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    void handleUpdatePolicy({ mode: m.id }).then(() =>
                      onNotify("info", `Agent permission mode: ${m.label}`),
                    )
                  }
                  className={`rounded-lg border px-2.5 py-2 text-center text-xs font-medium transition-colors ${
                    active
                      ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                      : "border-[#262A33] bg-[#060709] text-[#94A3B8] hover:text-[#E2E8F0]"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] leading-relaxed text-[#94A3B8]">
            {PERMISSION_MODES.find((m) => m.id === state.agentPolicy.mode)?.hint}
          </p>

          <label className="flex cursor-pointer items-center justify-between border-t border-[#262A33] pt-3 text-xs">
            <span className="text-[#E2E8F0]">Allow External Web Search Tool</span>
            <input
              type="checkbox"
              checked={state.agentPolicy.allowWebSearch}
              onChange={(e) => void handleUpdatePolicy({ allowWebSearch: e.target.checked })}
              className="accent-[#38BDF8]"
            />
          </label>

          {/* Approved Folders */}
          <div className="space-y-2 border-t border-[#262A33] pt-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#E2E8F0]">Approved File Folders</span>
              <Button
                size="sm"
                onClick={() =>
                  void getBridge()
                    .agentAddApprovedFolder()
                    .then(onRefreshState)
                    .catch((err) =>
                      onNotify(
                        "error",
                        "Failed to add folder",
                        err instanceof Error ? err.message : "",
                      ),
                    )
                }
              >
                <FolderPlus className="size-3.5" /> Add Folder
              </Button>
            </div>
            {state.agentPolicy.approvedFolders.length === 0 ? (
              <p className="text-[11px] text-[#64748B]">
                Only ONYX workspace project directories are writable until you add an approved
                folder.
              </p>
            ) : (
              <ul className="space-y-1">
                {state.agentPolicy.approvedFolders.map((folder) => (
                  <li
                    key={folder}
                    className="flex items-center justify-between gap-2 rounded border border-[#262A33] bg-[#060709] px-2.5 py-1.5 font-mono text-[11px] text-[#E2E8F0]"
                  >
                    <span className="truncate" title={folder}>
                      {folder}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void getBridge().agentRemoveApprovedFolder(folder).then(onRefreshState)
                      }
                      aria-label={`Remove approved folder ${folder}`}
                      className="text-[#64748B] hover:text-red-300"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Allowlisted App IDs */}
          <div className="space-y-1.5 border-t border-[#262A33] pt-3 text-xs">
            <div className="font-medium text-[#E2E8F0]">Allowlisted App Launches</div>
            <div className="flex flex-wrap gap-2">
              {state.integrations.map((intg) => {
                const allowed = state.agentPolicy.allowedAppIds.includes(intg.id);
                return (
                  <label
                    key={intg.id}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#262A33] bg-[#060709] px-2 py-1 text-[11px] text-[#E2E8F0]"
                  >
                    <input
                      type="checkbox"
                      checked={allowed}
                      onChange={() => void handleToggleAllowedApp(intg.id)}
                      className="accent-[#38BDF8]"
                    />
                    {intg.id}
                  </label>
                );
              })}
            </div>
          </div>
        </Card>
      </div>

      {/* Executions List & Step Inspector */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="p-5 space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">Execution History</h2>
            <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
              {state.agentExecutions.length} runs
            </span>
          </div>

          {state.agentExecutions.length === 0 ? (
            <EmptyState
              icon={<Bot className="size-4" />}
              title="No agent runs yet"
              description="Select a specialized agent above and launch a workflow to view live plans and tool traces."
            />
          ) : (
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {state.agentExecutions.map((exec) => {
                const isSelected = selectedExecution?.id === exec.id;
                return (
                  <button
                    key={exec.id}
                    type="button"
                    onClick={() => setSelectedExecutionId(exec.id)}
                    className={`w-full rounded-lg border p-3 text-left text-xs transition-colors ${
                      isSelected
                        ? "border-[#38BDF8] bg-[#38BDF8]/10"
                        : "border-[#262A33] bg-[#060709] hover:border-[#38BDF8]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#E4E7EC]">{exec.agentId}</span>
                      <StatusTag
                        tone={
                          exec.status === "completed"
                            ? "success"
                            : exec.status === "waiting-approval"
                              ? "warning"
                              : exec.status === "failed" || exec.status === "cancelled"
                                ? "error"
                                : "cyan"
                        }
                      >
                        {exec.status}
                      </StatusTag>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[#E2E8F0]">{exec.goal}</p>
                    <div className="mt-1.5 font-mono text-[10px] text-[#64748B] tabular-nums">
                      {exec.stepCount} steps · {exec.toolsUsed.length} tools ·{" "}
                      {new Date(exec.startedAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-4 lg:col-span-7">
          {!selectedExecution ? (
            <EmptyState
              icon={<Bot className="size-4" />}
              title="Select an execution"
              description="Inspect step plans, tool observations, logs, and synthesized responses."
            />
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#262A33] pb-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-semibold text-[#E4E7EC]">
                      {selectedExecution.agentId} agent
                    </span>
                    <StatusTag
                      tone={
                        selectedExecution.status === "completed"
                          ? "success"
                          : selectedExecution.status === "waiting-approval"
                            ? "warning"
                            : selectedExecution.status === "failed" ||
                                selectedExecution.status === "cancelled"
                              ? "error"
                              : "cyan"
                      }
                    >
                      {selectedExecution.status}
                    </StatusTag>
                  </div>
                  <p className="text-xs text-[#94A3B8]">{selectedExecution.goal}</p>
                </div>

                {(selectedExecution.status === "running" ||
                  selectedExecution.status === "planning" ||
                  selectedExecution.status === "waiting-approval") && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      void getBridge().agentCancel(selectedExecution.id).then(onRefreshState)
                    }
                  >
                    <Square className="size-3" /> Cancel Run
                  </Button>
                )}
              </div>

              {/* Plan Steps */}
              <div className="space-y-2 text-xs">
                <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                  Execution Plan ({selectedExecution.plan.length} steps)
                </div>
                <div className="divide-y divide-[#262A33]/60 rounded-lg border border-[#262A33] bg-[#060709]">
                  {selectedExecution.plan.map((step) => (
                    <div key={step.id} className="space-y-1 px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#E2E8F0] tabular-nums">
                          {step.index + 1}. {step.title}
                        </span>
                        <span className="font-mono text-[11px] text-[#94A3B8]">
                          {step.toolName ? `${step.toolName} · ` : ""}
                          {step.status}
                        </span>
                      </div>
                      {step.resultSummary && (
                        <div className="text-[11px] text-[#94A3B8]">{step.resultSummary}</div>
                      )}
                      {step.error && <div className="text-[11px] text-red-300">{step.error}</div>}
                    </div>
                  ))}
                </div>
              </div>

              {selectedExecution.error && (
                <InlineAlert tone="error">{selectedExecution.error}</InlineAlert>
              )}

              {selectedExecution.output && (
                <div className="space-y-1.5 text-xs">
                  <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                    Verified Agent Output
                  </div>
                  <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#262A33] bg-[#060709] p-3 font-mono text-[11px] leading-relaxed text-[#E2E8F0]">
                    {selectedExecution.output}
                  </pre>
                </div>
              )}

              {/* Step Logs */}
              <div className="space-y-1.5 text-xs">
                <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                  Execution Log
                </div>
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[#262A33] bg-[#060709] p-2.5 font-mono text-[11px]">
                  {selectedExecution.logs.map((l, idx) => (
                    <div key={idx} className="flex gap-2 text-[#94A3B8]">
                      <span className="shrink-0 text-[#64748B] tabular-nums">
                        {new Date(l.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </span>
                      <span
                        className={
                          l.level === "error"
                            ? "text-red-300"
                            : l.level === "warn"
                              ? "text-amber-300"
                              : l.level === "action"
                                ? "text-[#38BDF8]"
                                : "text-[#E2E8F0]"
                        }
                      >
                        {l.message}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
