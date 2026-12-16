import { useMemo, useState } from "react";
import { Activity, Cpu, GitBranch, Lock, Play, RotateCcw, ShieldCheck, Zap } from "lucide-react";
import type {
  AppSettings,
  ModelInfo,
  ProviderId,
  RoutingDecision,
  RoutingPreference,
  TaskCategory,
  TaskCategoryInput,
  TaskModelAssignment,
} from "../../../../shared/types";
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Input,
  PageHeader,
  Select,
  StatusTag,
} from "../components/ui/Primitives";
import { getBridge, type DesktopAppState } from "../types";

interface IntelligenceViewProps {
  state: DesktopAppState;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onNotify: (
    tone: "info" | "success" | "warning" | "error",
    title: string,
    detail?: string,
  ) => void;
}

const ROUTING_MODES: Array<{
  id: RoutingPreference;
  label: string;
  summary: string;
}> = [
  {
    id: "local-first",
    label: "Local-First",
    summary:
      "Prioritizes connected Ollama or LM Studio models; falls back to cloud only if enabled.",
  },
  {
    id: "cloud-first",
    label: "Cloud-First",
    summary: "Prioritizes configured cloud models; uses local models when offline or requested.",
  },
  {
    id: "balanced",
    label: "Balanced",
    summary:
      "Matches lightweight tasks locally and complex reasoning/coding tasks to high-capacity engines.",
  },
  {
    id: "privacy-first",
    label: "Privacy-First",
    summary: "Hard-blocks all cloud providers. Execution stays 100% on loopback local runtimes.",
  },
  {
    id: "performance-first",
    label: "Performance-First",
    summary: "Prioritizes high-capability tiers and large context windows regardless of provider.",
  },
  {
    id: "manual",
    label: "Manual",
    summary:
      "Strictly honors active default, per-task assignment, or explicit override without auto-switching.",
  },
];

const TASK_CATEGORIES: Array<{ id: TaskCategory; label: string; hint: string }> = [
  { id: "general", label: "General Conversation", hint: "Everyday questions & assistant turns" },
  { id: "reasoning", label: "Deep Reasoning", hint: "Architecture, math, root-cause analysis" },
  {
    id: "coding",
    label: "Coding & Engineering",
    hint: "Code generation, debugging, TypeScript/Python",
  },
  { id: "research", label: "Research & Synthesis", hint: "Comparative analysis & investigation" },
  { id: "summarization", label: "Summarization", hint: "Condensing threads, notes & transcripts" },
  {
    id: "document-analysis",
    label: "Document Analysis",
    hint: "PDF/DOCX/CSV inspection & grounded Q&A",
  },
  { id: "creative-writing", label: "Creative Writing", hint: "Narratives, copywriting & ideation" },
  {
    id: "productivity",
    label: "Productivity & Planning",
    hint: "Checklists, roadmaps & action items",
  },
];

export function IntelligenceView({ state, onUpdateSettings, onNotify }: IntelligenceViewProps) {
  const [simPrompt, setSimPrompt] = useState(
    "Refactor this TypeScript IPC handler and add strict Zod validation.",
  );
  const [simCategory, setSimCategory] = useState<TaskCategoryInput>("auto");
  const [simIncludesDoc, setSimIncludesDoc] = useState(false);
  const [simLoading, setSimLoading] = useState(false);
  const [simDecision, setSimDecision] = useState<RoutingDecision | null>(null);
  const [simError, setSimError] = useState<string | null>(null);

  const [timeoutDraft, setTimeoutDraft] = useState(String(state.settings.routing.requestTimeoutMs));
  const [retriesDraft, setRetriesDraft] = useState(String(state.settings.routing.maxRetries));

  const availableModels = useMemo(() => {
    const items: Array<{ key: string; providerId: ProviderId; model: ModelInfo; label: string }> =
      [];
    for (const p of Object.values(state.providers)) {
      const cached = state.cachedModels[p.id] ?? [];
      const seen = new Set<string>();
      for (const m of cached) {
        seen.add(m.id);
        items.push({
          key: `${p.id}::${m.id}`,
          providerId: p.id,
          model: m,
          label: `${p.name} — ${m.id} (${p.kind})`,
        });
      }
      if (p.defaultModel && !seen.has(p.defaultModel)) {
        items.push({
          key: `${p.id}::${p.defaultModel}`,
          providerId: p.id,
          model: {
            id: p.defaultModel,
            name: p.defaultModel,
            providerId: p.id,
            pricing: p.kind === "local" ? "local" : "unknown",
            capabilities: { text: true, vision: false, audio: false, streaming: true, tools: true },
          },
          label: `${p.name} — ${p.defaultModel} (default)`,
        });
      }
    }
    return items;
  }, [state.providers, state.cachedModels]);

  const handleSetRoutingPref = async (preference: RoutingPreference) => {
    await onUpdateSettings({
      routing: { ...state.settings.routing, preference },
    });
    onNotify("info", "Routing strategy updated", preference);
  };

  const handleSaveResilience = async () => {
    const parsedTimeout = Math.max(5000, Math.min(300000, Number(timeoutDraft) || 45000));
    const parsedRetries = Math.max(0, Math.min(4, Math.floor(Number(retriesDraft) || 0)));
    setTimeoutDraft(String(parsedTimeout));
    setRetriesDraft(String(parsedRetries));
    await onUpdateSettings({
      routing: {
        ...state.settings.routing,
        requestTimeoutMs: parsedTimeout,
        maxRetries: parsedRetries,
      },
    });
    onNotify("success", "Execution resilience updated");
  };

  const handleAssignTaskModel = async (task: TaskCategory, rawKey: string) => {
    const nextAssignments: Partial<Record<TaskCategory, TaskModelAssignment>> = {
      ...state.settings.taskModelAssignments,
    };
    if (!rawKey) {
      delete nextAssignments[task];
    } else {
      const sep = rawKey.indexOf("::");
      if (sep > 0) {
        const providerId = rawKey.slice(0, sep) as ProviderId;
        const modelId = rawKey.slice(sep + 2);
        nextAssignments[task] = { providerId, modelId };
      }
    }
    await onUpdateSettings({ taskModelAssignments: nextAssignments });
    onNotify("info", rawKey ? `Assigned model for ${task}` : `Cleared override for ${task}`);
  };

  const handleSimulateRoute = async () => {
    setSimLoading(true);
    setSimError(null);
    try {
      const decision = await getBridge().intelligencePreviewRoute({
        prompt: simPrompt,
        taskCategory: simCategory,
        includesLocalDocumentContext: simIncludesDoc,
        probeLocal: false,
      });
      setSimDecision(decision);
    } catch (err) {
      setSimError(err instanceof Error ? err.message : "Failed to preview routing decision.");
    } finally {
      setSimLoading(false);
    }
  };

  const m = state.intelligenceMetrics;
  const successRate =
    m.totalRequests > 0 ? Math.round((m.totalSuccess / m.totalRequests) * 100) : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Routing & Policy"
        title="Unified Intelligence Engine"
        description="Configure multi-provider routing policies, per-task model specialization, strict privacy boundaries, and inspect live execution telemetry."
        actions={
          <StatusTag
            tone={
              state.settings.operatingMode === "offline" ||
              state.settings.routing.preference === "privacy-first"
                ? "violet"
                : "cyan"
            }
            icon={<GitBranch className="size-3" />}
          >
            {state.settings.operatingMode} · {state.settings.routing.preference}
          </StatusTag>
        }
      />

      {/* Telemetry Summary Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="font-mono text-[10px] tracking-wider text-[#94A3B8] uppercase">
            Total Routed Requests
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-[#E4E7EC] tabular-nums">
              {m.totalRequests}
            </span>
            <span className="font-mono text-[11px] text-[#38BDF8] tabular-nums">
              {successRate === null ? "No runs" : `${successRate}% ok`}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#64748B] tabular-nums">
            {m.totalSuccess} succeeded · {m.totalFailures} failed
          </div>
        </Card>

        <Card className="p-4">
          <div className="font-mono text-[10px] tracking-wider text-[#94A3B8] uppercase">
            Average Latency
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-[#E4E7EC] tabular-nums">
              {m.totalRequests > 0 ? `${m.avgLatencyMs} ms` : "—"}
            </span>
            <Activity className="size-4 text-[#38BDF8]" />
          </div>
          <div className="mt-1 text-[11px] text-[#64748B] tabular-nums">
            Auto-fallbacks triggered: {m.totalFallbacks}
          </div>
        </Card>

        <Card className="p-4">
          <div className="font-mono text-[10px] tracking-wider text-[#94A3B8] uppercase">
            Provider Token Usage
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-[#E4E7EC] tabular-nums">
              {(m.totalPromptTokens + m.totalCompletionTokens).toLocaleString()}
            </span>
            <Zap className="size-4 text-[#38BDF8]" />
          </div>
          <div className="mt-1 text-[11px] text-[#64748B] tabular-nums">
            {m.totalPromptTokens.toLocaleString()} prompt ·{" "}
            {m.totalCompletionTokens.toLocaleString()} completion
          </div>
        </Card>

        <Card className="p-4">
          <div className="font-mono text-[10px] tracking-wider text-[#94A3B8] uppercase">
            Privacy Boundary
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-display text-lg font-semibold text-[#E4E7EC]">
              {state.settings.operatingMode === "offline" ||
              state.settings.routing.preference === "privacy-first" ||
              state.settings.privateMode
                ? "Local Only"
                : state.settings.routing.allowCloudDocumentContext
                  ? "Cloud Docs Allowed"
                  : "Docs Protected"}
            </span>
            <ShieldCheck className="size-4 text-[#A78BFA]" />
          </div>
          <div className="mt-1 text-[11px] text-[#64748B]">
            {state.settings.routing.allowCloudDocumentContext
              ? "Document context may use cloud models"
              : "Local doc context blocked from cloud"}
          </div>
        </Card>
      </section>

      {/* Routing Strategy & Resilience */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="p-5 space-y-4 lg:col-span-7">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">Routing Strategy</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Controls how IntelligenceEngine ranks eligible local and cloud engines for each task.
            </p>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {ROUTING_MODES.map((mode) => {
              const active = state.settings.routing.preference === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => void handleSetRoutingPref(mode.id)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    active
                      ? mode.id === "privacy-first"
                        ? "border-[#A78BFA] bg-[#A78BFA]/12 text-[#E4E7EC]"
                        : "border-[#38BDF8] bg-[#38BDF8]/10 text-[#E4E7EC]"
                      : "border-[#262A33] bg-[#060709] text-[#94A3B8] hover:border-[#38BDF8]/40 hover:text-[#E2E8F0]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-[#E4E7EC]">
                      {mode.label}
                    </span>
                    {mode.id === "privacy-first" && <Lock className="size-3.5 text-[#A78BFA]" />}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#94A3B8]">{mode.summary}</p>
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="p-5 space-y-4 lg:col-span-5">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
              Resilience &amp; Privacy Guardrails
            </h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Request timeouts, transient retries, fallback behavior, and document boundaries.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="block text-[#94A3B8]">Timeout (ms)</span>
              <Input
                type="number"
                min={5000}
                max={300000}
                step={1000}
                value={timeoutDraft}
                onChange={(e) => setTimeoutDraft(e.target.value)}
                className="font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[#94A3B8]">Max Retries (0–4)</span>
              <Input
                type="number"
                min={0}
                max={4}
                value={retriesDraft}
                onChange={(e) => setRetriesDraft(e.target.value)}
                className="font-mono tabular-nums"
              />
            </label>
          </div>

          <div className="space-y-2.5 border-t border-[#262A33] pt-3 text-xs">
            <label className="flex cursor-pointer items-start justify-between gap-3">
              <div>
                <div className="font-medium text-[#E2E8F0]">Automatic Provider Fallback</div>
                <div className="text-[11px] text-[#94A3B8]">
                  Retry on an eligible secondary model if the primary fails transiently.
                </div>
              </div>
              <input
                type="checkbox"
                checked={state.settings.routing.allowAutoFallback}
                onChange={(e) =>
                  void onUpdateSettings({
                    routing: { ...state.settings.routing, allowAutoFallback: e.target.checked },
                  })
                }
                className="mt-1 accent-[#38BDF8]"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3">
              <div>
                <div className="font-medium text-[#E2E8F0]">Allow Cloud Document Context</div>
                <div className="text-[11px] text-[#94A3B8]">
                  Off by default. When off, prompts carrying local document/attachment excerpts run
                  locally only.
                </div>
              </div>
              <input
                type="checkbox"
                checked={state.settings.routing.allowCloudDocumentContext}
                onChange={(e) =>
                  void onUpdateSettings({
                    routing: {
                      ...state.settings.routing,
                      allowCloudDocumentContext: e.target.checked,
                    },
                  })
                }
                className="mt-1 accent-[#38BDF8]"
              />
            </label>
          </div>

          <div className="flex justify-end pt-1">
            <Button size="sm" variant="accent-outline" onClick={() => void handleSaveResilience()}>
              Apply Timeout &amp; Retries
            </Button>
          </div>
        </Card>
      </div>

      {/* Per-Task Model Assignment Matrix */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
              Per-Task Model Specialization
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Pin dedicated local or cloud models to specific task categories, or leave on Policy
              Auto.
            </p>
          </div>
          {Object.keys(state.settings.taskModelAssignments).length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void onUpdateSettings({ taskModelAssignments: {} })}
            >
              <RotateCcw className="size-3.5" /> Reset All to Auto
            </Button>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {TASK_CATEGORIES.map((task) => {
            const assigned = state.settings.taskModelAssignments[task.id];
            const currentValue = assigned ? `${assigned.providerId}::${assigned.modelId}` : "";
            return (
              <div
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#262A33] bg-[#060709] px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[#E2E8F0]">{task.label}</div>
                  <div className="text-[11px] text-[#64748B]">{task.hint}</div>
                </div>
                <Select
                  value={currentValue}
                  onChange={(e) => void handleAssignTaskModel(task.id, e.target.value)}
                  aria-label={`Model for ${task.label}`}
                  className="w-56"
                >
                  <option value="">
                    Policy Auto ({state.settings.activeModelId || "default"})
                  </option>
                  {availableModels.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                  {assigned && !availableModels.some((item) => item.key === currentValue) && (
                    <option value={currentValue}>
                      {assigned.providerId} — {assigned.modelId}
                    </option>
                  )}
                </Select>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Live Route Simulator */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
              Route Decision Simulator
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Dry-run task classification and privacy-boundary checks without sending tokens to a
              model.
            </p>
          </div>
          <Button
            size="sm"
            variant="primary"
            loading={simLoading}
            onClick={() => void handleSimulateRoute()}
          >
            <Play className="size-3.5" /> Simulate Route
          </Button>
        </div>

        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <Input
              value={simPrompt}
              onChange={(e) => setSimPrompt(e.target.value)}
              placeholder="Enter sample user prompt to classify and route…"
            />
          </div>
          <div className="md:col-span-3">
            <Select
              value={simCategory}
              onChange={(e) => setSimCategory(e.target.value as TaskCategoryInput)}
              className="w-full"
              aria-label="Simulated task category"
            >
              <option value="auto">Auto Classify</option>
              {TASK_CATEGORIES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
          </div>
          <label className="md:col-span-3 flex cursor-pointer items-center gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs text-[#E2E8F0]">
            <input
              type="checkbox"
              checked={simIncludesDoc}
              onChange={(e) => setSimIncludesDoc(e.target.checked)}
              className="accent-[#38BDF8]"
            />
            Includes Local Doc Context
          </label>
        </div>

        {simError && <InlineAlert tone="error">{simError}</InlineAlert>}

        {simDecision && (
          <div className="space-y-3 rounded-lg border border-[#262A33] bg-[#060709] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Cpu className="size-4 text-[#38BDF8]" />
                <span className="font-mono font-semibold text-[#E4E7EC]">
                  {simDecision.allowed
                    ? `${simDecision.providerId} / ${simDecision.modelId}`
                    : "Blocked / No Route"}
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono text-[11px] text-[#94A3B8]">
                <span>task={simDecision.taskCategory}</span>
                <span>·</span>
                <span>{simDecision.dataLeavesDevice ? "Cloud egress" : "On-device"}</span>
                <StatusTag tone={simDecision.allowed ? "success" : "error"}>
                  {simDecision.allowed ? "Allowed" : "Blocked"}
                </StatusTag>
              </div>
            </div>
            <p className="text-[#94A3B8]">{simDecision.reason}</p>
            {simDecision.hardwareEstimate && (
              <div className="font-mono text-[11px] text-[#64748B] tabular-nums">
                Hardware estimate: {simDecision.hardwareEstimate.note}
              </div>
            )}
            {simDecision.alternatives.length > 0 && (
              <div className="border-t border-[#262A33] pt-2.5">
                <div className="mb-1.5 font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                  Evaluated Alternatives
                </div>
                <div className="divide-y divide-[#262A33]/60">
                  {simDecision.alternatives.map((alt, idx) => (
                    <div
                      key={`${alt.providerId}-${alt.modelId}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                    >
                      <span className="font-mono text-[#E2E8F0]">
                        {alt.providerId} / {alt.modelId}
                      </span>
                      <span className="text-[#94A3B8]">
                        {alt.eligible ? `score ${alt.score}` : "ineligible"} · {alt.reason}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Routing Execution History */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
              Recent Routing Decisions
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Persisted execution trace with latency, fallback status, and provider-reported usage.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
            {state.routingHistory.length} records
          </span>
        </div>

        {state.routingHistory.length === 0 ? (
          <EmptyState
            icon={<GitBranch className="size-4" />}
            title="No routed requests yet"
            description="Send a message in Assistant or run a task to inspect live model selection, latency, and token telemetry."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#262A33] font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                <tr>
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Task</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Latency</th>
                  <th className="py-2 pr-3">Tokens</th>
                  <th className="py-2 pr-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262A33]/60">
                {state.routingHistory.slice(0, 20).map((item) => (
                  <tr key={item.id} className="text-[#E2E8F0]">
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#94A3B8] tabular-nums">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">{item.taskCategory}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">
                      {item.providerId ? `${item.providerId} / ${item.modelId}` : "Blocked"}
                      {item.fallbackUsed ? " (fallback)" : ""}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] tabular-nums">
                      {item.latencyMs} ms
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#94A3B8] tabular-nums">
                      {item.usage?.totalTokens != null
                        ? item.usage.totalTokens.toLocaleString()
                        : "Unreported"}
                    </td>
                    <td className="py-2.5 pr-3">
                      <StatusTag tone={item.success ? "success" : "error"}>
                        {item.success ? "OK" : "Failed"}
                      </StatusTag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
