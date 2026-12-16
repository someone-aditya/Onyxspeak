import { useEffect, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Copy,
  FolderOpen,
  Globe,
  Monitor,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  Workflow,
  XCircle,
} from "lucide-react";
import type {
  AgentOperationMode,
  ComputerEnvironment,
  ComputerWorkflow,
} from "../../../../shared/types";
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
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

export function ComputerControlView({
  state,
  onRefreshState,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const [env, setEnv] = useState<ComputerEnvironment | null>(null);
  const [tab, setTab] = useState<"permissions" | "vision" | "workflows" | "audit">("permissions");
  const [selectedDisplayId, setSelectedDisplayId] = useState<string>("");
  const [visionPrompt, setVisionPrompt] = useState(
    "Summarize layout, visible text, controls, and loading/error states.",
  );
  const [visionBusy, setVisionBusy] = useState(false);

  const [browserUrl, setBrowserUrl] = useState("https://example.com");
  const [browserResult, setBrowserResult] = useState<{
    url: string;
    title: string;
    excerpt: string;
  } | null>(null);
  const [browserLoading, setBrowserLoading] = useState(false);

  const [orgDir, setOrgDir] = useState(state.computerPermission.approvedDirectories[0] ?? "");
  const [orgResult, setOrgResult] = useState<{
    directory?: string;
    moved: Array<{ from: string; to: string }>;
    dryRun: boolean;
  } | null>(null);

  const [wfName, setWfName] = useState("");
  const [wfObjective, setWfObjective] = useState("");
  const [wfToolId, setWfToolId] = useState("browser-inspect");
  const [wfTarget, setWfTarget] = useState("https://example.com");
  const [wfRequireApproval, setWfRequireApproval] = useState(true);
  const [runningWfId, setRunningWfId] = useState<string | null>(null);

  const loadEnv = () => {
    void getBridge()
      .computerGetEnvironment()
      .then((res) => {
        const typed = res as ComputerEnvironment;
        setEnv(typed);
        if (!selectedDisplayId && typed.displays[0]) {
          setSelectedDisplayId(typed.displays[0].id);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadEnv();
  }, []);

  const perm = state.computerPermission;

  const updatePerm = async (patch: Partial<typeof perm>) => {
    const next = (await getBridge().computerUpdatePermission(patch)) as DesktopAppState;
    onRefreshState(next);
    onNotify?.("success", "Computer control policy updated");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Alpha 8 · Computer Operations"
        title="Computer Control, Vision & Workflow Automation"
        description="Permission-gated adapters, single-shot visual inspection, SSRF-protected browser checks, and auditable multi-step workflows."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(["permissions", "vision", "workflows", "audit"] as const).map((t) => (
              <Button
                key={t}
                size="sm"
                variant={tab === t ? "accent-outline" : "secondary"}
                onClick={() => setTab(t)}
              >
                {t === "permissions"
                  ? "Adapters & Access"
                  : t === "vision"
                    ? "Vision & Browser"
                    : t === "workflows"
                      ? `Workflows (${state.computerWorkflows.length})`
                      : `Executions (${state.computerExecutions.length})`}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={loadEnv}>
              <RefreshCw className="size-3.5" /> Refresh Env
            </Button>
          </div>
        }
      />

      {tab === "permissions" && (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] tracking-wider text-[#94A3B8] uppercase">
                  Operating Mode
                </span>
                <StatusTag
                  tone={
                    perm.mode === "observe" ? "violet" : perm.mode === "assist" ? "cyan" : "warning"
                  }
                >
                  {perm.mode}
                </StatusTag>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(["observe", "assist", "execute"] as AgentOperationMode[]).map((m) => (
                  <Button
                    key={m}
                    size="sm"
                    variant={perm.mode === m ? "primary" : "secondary"}
                    onClick={() => void updatePerm({ mode: m })}
                  >
                    {m}
                  </Button>
                ))}
              </div>
              <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                {perm.mode === "observe"
                  ? "Read-only inspection. Consequential writes, file moves, and app launches are blocked."
                  : perm.mode === "assist"
                    ? "Draft & execute approved actions with explicit user confirmation per consequential step."
                    : "Automated execution across approved folders and allowlisted applications only."}
              </p>
            </Card>

            <Card className="p-4 space-y-2.5 lg:col-span-2">
              <div className="font-mono text-[11px] tracking-wider text-[#94A3B8] uppercase">
                Capability Gates
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  {
                    key: "allowScreenCapture" as const,
                    label: "Single-Shot Screen Capture",
                    detail: "Explicit manual screenshot only; no background recording.",
                  },
                  {
                    key: "allowCloudVision" as const,
                    label: "Cloud Vision Routing",
                    detail: "Allow sending captured screenshots to enabled cloud vision models.",
                  },
                  {
                    key: "allowApplicationLaunch" as const,
                    label: "App Launch Allowlist",
                    detail: "Permit launching explicitly approved local apps.",
                  },
                  {
                    key: "allowBrowserInspection" as const,
                    label: "Browser URL Inspection",
                    detail: "Fetch & inspect public HTTP/HTTPS pages with SSRF guard.",
                  },
                ].map((item) => {
                  const enabled = perm[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => void updatePerm({ [item.key]: !enabled })}
                      className="flex items-start justify-between gap-3 rounded-lg border border-[#262A33] bg-[#060709] p-3 text-left transition-colors hover:border-[#38BDF8]/45"
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-medium text-[#E2E8F0]">{item.label}</div>
                        <div className="text-[11px] text-[#94A3B8]">{item.detail}</div>
                      </div>
                      <StatusTag tone={enabled ? "cyan" : "neutral"}>
                        {enabled ? "Allowed" : "Blocked"}
                      </StatusTag>
                    </button>
                  );
                })}
              </div>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
                    Approved Directories
                  </h2>
                  <p className="text-[11px] text-[#94A3B8]">
                    Synced with Agent Sandbox Policy ({perm.approvedDirectories.length} folder(s)).
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="accent-outline"
                  onClick={async () => {
                    const res = (await getBridge().computerAddApprovedDirDialog()) as {
                      folderPath: string | null;
                      state: DesktopAppState;
                    };
                    if (res.folderPath) {
                      onRefreshState(res.state);
                      setOrgDir(res.folderPath);
                      onNotify?.("success", "Approved directory added", res.folderPath);
                    }
                  }}
                >
                  <FolderOpen className="size-3.5" /> Add Folder
                </Button>
              </div>
              {perm.approvedDirectories.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#262A33] p-4 text-center text-xs text-[#94A3B8]">
                  No directories approved yet. Workspace file tools and organization remain
                  confined.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {perm.approvedDirectories.map((dir) => (
                    <li
                      key={dir}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs"
                    >
                      <span className="truncate font-mono text-[#E2E8F0]">{dir}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const next = (await getBridge().agentRemoveApprovedFolder(
                            dir,
                          )) as DesktopAppState;
                          onRefreshState(next);
                        }}
                      >
                        <Trash2 className="size-3.5 text-red-400" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
                    Discovered Applications &amp; Allowlist
                  </h2>
                  <p className="text-[11px] text-[#94A3B8]">
                    Only discovered + approved apps can be launched.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    const res = (await getBridge().computerDiscoverApps()) as {
                      state: DesktopAppState;
                    };
                    onRefreshState(res.state);
                    onNotify?.("info", "Application discovery complete");
                  }}
                >
                  <RefreshCw className="size-3.5" /> Discover Apps
                </Button>
              </div>
              {state.discoveredApps.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#262A33] p-4 text-center text-xs text-[#94A3B8]">
                  Run Discover Apps to probe installed local binaries.
                </p>
              ) : (
                <div className="max-h-64 space-y-1.5 overflow-y-auto">
                  {state.discoveredApps.map((app) => (
                    <div
                      key={app.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#E2E8F0] truncate">{app.name}</div>
                        <div className="truncate font-mono text-[10px] text-[#64748B]">
                          {app.location || app.executable}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant={app.approved ? "accent-outline" : "secondary"}
                          onClick={async () => {
                            const next = (await getBridge().computerApproveApp(
                              app.id,
                              !app.approved,
                            )) as DesktopAppState;
                            onRefreshState(next);
                          }}
                        >
                          {app.approved ? "Approved" : "Approve"}
                        </Button>
                        <Button
                          size="sm"
                          disabled={!app.approved}
                          onClick={async () => {
                            const res = (await getBridge().computerLaunchApp(app.id, [], true)) as {
                              result: { ok: boolean; message: string };
                              state: DesktopAppState;
                            };
                            onRefreshState(res.state);
                            onNotify?.(res.result.ok ? "success" : "warning", res.result.message);
                          }}
                        >
                          Launch
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {env && (
            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
                  Platform Adapters &amp; Display Surface ({env.platform} · {env.arch})
                </h2>
                <span className="font-mono text-[10px] text-[#64748B]">
                  {env.displays.length} display(s) reported
                </span>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {env.adapters.map((adapter) => (
                  <div
                    key={adapter.id}
                    className="rounded-lg border border-[#262A33] bg-[#060709] p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#E2E8F0] truncate">{adapter.name}</span>
                      <StatusTag tone={adapter.available ? "success" : "warning"}>
                        {adapter.available ? "Available" : "Limited"}
                      </StatusTag>
                    </div>
                    <p className="text-[11px] text-[#94A3B8]">
                      Actions: {adapter.supportedActions.slice(0, 3).join(", ")}
                    </p>
                    {adapter.knownLimitations[0] && (
                      <p className="text-[10px] text-[#64748B]">{adapter.knownLimitations[0]}</p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === "vision" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
                Explicit Screen &amp; Image Vision
              </h2>
              <StatusTag tone={perm.allowScreenCapture ? "cyan" : "neutral"}>
                {perm.allowScreenCapture ? "Capture Enabled" : "Capture Disabled"}
              </StatusTag>
            </div>
            <p className="text-xs text-[#94A3B8]">
              Captures occur only when you click Capture Display or select an uploaded image. No
              background screen recording is ever active.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={selectedDisplayId}
                onChange={(e) => setSelectedDisplayId(e.target.value)}
                aria-label="Select display"
                className="flex-1"
              >
                {(env?.displays ?? []).length === 0 ? (
                  <option value="">Primary Display</option>
                ) : (
                  env!.displays.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label} ({d.width}×{d.height})
                    </option>
                  ))
                )}
              </Select>
              <Button
                variant="primary"
                loading={visionBusy}
                disabled={!perm.allowScreenCapture}
                onClick={async () => {
                  setVisionBusy(true);
                  try {
                    const res = (await getBridge().computerInspectScreen({
                      displayId: selectedDisplayId || undefined,
                      prompt: visionPrompt,
                    })) as { state: DesktopAppState; observation: { warning: string | null } };
                    onRefreshState(res.state);
                    onNotify?.(
                      res.observation.warning ? "warning" : "success",
                      "Screen observation recorded",
                      res.observation.warning ?? undefined,
                    );
                  } catch (err) {
                    onNotify?.(
                      "error",
                      "Screen capture failed",
                      err instanceof Error ? err.message : undefined,
                    );
                  } finally {
                    setVisionBusy(false);
                  }
                }}
              >
                <Camera className="size-3.5" /> Capture Display
              </Button>
              <Button
                variant="secondary"
                loading={visionBusy}
                onClick={async () => {
                  setVisionBusy(true);
                  try {
                    const res = (await getBridge().computerInspectImageDialog(visionPrompt)) as {
                      state: DesktopAppState;
                    } | null;
                    if (res) {
                      onRefreshState(res.state);
                      onNotify?.("success", "Image inspected");
                    }
                  } catch (err) {
                    onNotify?.(
                      "error",
                      "Image inspection failed",
                      err instanceof Error ? err.message : undefined,
                    );
                  } finally {
                    setVisionBusy(false);
                  }
                }}
              >
                <Upload className="size-3.5" /> Inspect Image File
              </Button>
            </div>
            <Input
              value={visionPrompt}
              onChange={(e) => setVisionPrompt(e.target.value)}
              placeholder="Vision analysis instruction"
            />
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {state.visionObservations.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#262A33] p-4 text-center text-xs text-[#94A3B8]">
                  No vision observations recorded yet.
                </p>
              ) : (
                state.visionObservations.slice(0, 6).map((obs) => (
                  <div
                    key={obs.id}
                    className="rounded-lg border border-[#262A33] bg-[#060709] p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StatusTag tone={obs.blockedByPrivacyPolicy ? "violet" : "cyan"}>
                        {obs.sourceKind} · {obs.width}×{obs.height}
                      </StatusTag>
                      <span className="font-mono text-[10px] text-[#64748B] tabular-nums">
                        {new Date(obs.capturedAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-[#E2E8F0] leading-relaxed">{obs.layoutSummary}</p>
                    {obs.warning && (
                      <p className="font-mono text-[10px] text-amber-300">{obs.warning}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>

          <div className="space-y-6">
            <Card className="p-4 space-y-3">
              <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
                Safe Browser Page Inspector (SSRF Guarded)
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Reads title and sanitized visible text from public HTTP/HTTPS pages. Blocks
                loopback, private subnets, metadata hosts, and untrusted prompts.
              </p>
              <div className="flex gap-2">
                <Input
                  value={browserUrl}
                  onChange={(e) => setBrowserUrl(e.target.value)}
                  placeholder="https://..."
                />
                <Button
                  variant="accent-outline"
                  loading={browserLoading}
                  disabled={!perm.allowBrowserInspection}
                  onClick={async () => {
                    setBrowserLoading(true);
                    try {
                      const res = (await getBridge().computerInspectBrowser(browserUrl)) as {
                        result: { url: string; title: string; excerpt: string };
                        state: DesktopAppState;
                      };
                      setBrowserResult(res.result);
                      onRefreshState(res.state);
                    } catch (err) {
                      onNotify?.(
                        "error",
                        "Browser inspection blocked or failed",
                        err instanceof Error ? err.message : undefined,
                      );
                    } finally {
                      setBrowserLoading(false);
                    }
                  }}
                >
                  <Globe className="size-3.5" /> Inspect URL
                </Button>
              </div>
              {browserResult && (
                <div className="rounded-lg border border-[#262A33] bg-[#060709] p-3 space-y-1 text-xs">
                  <div className="font-semibold text-[#E4E7EC]">{browserResult.title}</div>
                  <div className="font-mono text-[10px] text-[#38BDF8]">{browserResult.url}</div>
                  <p className="max-h-36 overflow-y-auto text-[11px] text-[#94A3B8] whitespace-pre-wrap">
                    {browserResult.excerpt}
                  </p>
                </div>
              )}
            </Card>

            <Card className="p-4 space-y-3">
              <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
                Approved Directory Organizer
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Preview extension grouping first; live move requires Assist/Execute mode inside an
                approved directory.
              </p>
              <div className="flex gap-2">
                <Input
                  value={orgDir}
                  onChange={(e) => setOrgDir(e.target.value)}
                  placeholder="Approved folder path"
                />
                <Button
                  size="sm"
                  onClick={async () => {
                    try {
                      const res = (await getBridge().computerOrganizeDir(orgDir, true)) as {
                        result: typeof orgResult;
                        state: DesktopAppState;
                      };
                      setOrgResult(res.result);
                      onRefreshState(res.state);
                    } catch (err) {
                      onNotify?.(
                        "error",
                        "Preview blocked",
                        err instanceof Error ? err.message : undefined,
                      );
                    }
                  }}
                >
                  Preview
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={perm.mode === "observe"}
                  onClick={async () => {
                    try {
                      const res = (await getBridge().computerOrganizeDir(orgDir, false)) as {
                        result: typeof orgResult;
                        state: DesktopAppState;
                      };
                      setOrgResult(res.result);
                      onRefreshState(res.state);
                      onNotify?.("success", "Directory organized");
                    } catch (err) {
                      onNotify?.(
                        "error",
                        "Organize blocked",
                        err instanceof Error ? err.message : undefined,
                      );
                    }
                  }}
                >
                  Apply Move
                </Button>
              </div>
              {orgResult && (
                <InlineAlert tone="info">
                  {orgResult.dryRun
                    ? `Dry run: ${orgResult.moved.length} file(s) planned.`
                    : `Moved ${orgResult.moved.length} file(s).`}
                </InlineAlert>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === "workflows" && (
        <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <Card className="p-4 space-y-3 self-start">
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">Create Workflow</h2>
            <Input
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              placeholder="Workflow name (e.g. Inspect Docs Site)"
            />
            <Input
              value={wfObjective}
              onChange={(e) => setWfObjective(e.target.value)}
              placeholder="Objective"
            />
            <Select value={wfToolId} onChange={(e) => setWfToolId(e.target.value)}>
              <option value="browser-inspect">Inspect Browser URL</option>
              <option value="visual-inspect">Capture Screen Observation</option>
              <option value="workspace-organize">Organize Directory (Dry Run)</option>
              <option value="knowledge-search">Search Knowledge Base</option>
            </Select>
            <Input
              value={wfTarget}
              onChange={(e) => setWfTarget(e.target.value)}
              placeholder="Target URL, prompt, folder, or query"
            />
            <label className="flex items-center gap-2 text-xs text-[#94A3B8]">
              <input
                type="checkbox"
                checked={wfRequireApproval}
                onChange={(e) => setWfRequireApproval(e.target.checked)}
              />
              Require explicit approval before run
            </label>
            <Button
              variant="primary"
              className="w-full"
              disabled={!wfName.trim()}
              onClick={async () => {
                const inputObj =
                  wfToolId === "browser-inspect"
                    ? { url: wfTarget }
                    : wfToolId === "visual-inspect"
                      ? { prompt: wfTarget }
                      : wfToolId === "workspace-organize"
                        ? { targetDir: wfTarget, dryRun: true }
                        : { query: wfTarget };
                const res = (await getBridge().workflowCreate({
                  name: wfName,
                  objective: wfObjective || wfName,
                  steps: [
                    {
                      title: `Execute ${wfToolId}`,
                      toolId: wfToolId,
                      input: inputObj,
                      requiresApproval: wfRequireApproval,
                      consequential: wfRequireApproval,
                    },
                  ],
                })) as { state: DesktopAppState };
                onRefreshState(res.state);
                setWfName("");
                setWfObjective("");
                onNotify?.("success", "Workflow created");
              }}
            >
              <Plus className="size-3.5" /> Save Workflow
            </Button>
          </Card>

          <div className="space-y-3">
            {state.computerWorkflows.length === 0 ? (
              <EmptyState
                icon={<Workflow className="size-5" />}
                title="No workflows saved"
                description="Create a permissioned workflow on the left to test step-by-step tool orchestration."
              />
            ) : (
              state.computerWorkflows.map((wf: ComputerWorkflow) => (
                <Card key={wf.id} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-sm font-semibold text-[#E4E7EC]">
                          {wf.name}
                        </span>
                        <StatusTag
                          tone={
                            wf.status === "completed"
                              ? "success"
                              : wf.status === "failed" || wf.status === "cancelled"
                                ? "error"
                                : wf.status === "running"
                                  ? "cyan"
                                  : "neutral"
                          }
                        >
                          {wf.status}
                        </StatusTag>
                      </div>
                      <p className="text-xs text-[#94A3B8]">{wf.objective}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="primary"
                        loading={runningWfId === wf.id}
                        onClick={async () => {
                          setRunningWfId(wf.id);
                          try {
                            const res = (await getBridge().workflowRun(wf.id, true)) as {
                              workflow: ComputerWorkflow;
                              state: DesktopAppState;
                            };
                            onRefreshState(res.state);
                            onNotify?.(
                              res.workflow.status === "completed" ? "success" : "warning",
                              `Workflow ${res.workflow.status}`,
                              res.workflow.error ?? undefined,
                            );
                          } finally {
                            setRunningWfId(null);
                          }
                        }}
                      >
                        <Play className="size-3.5" /> Run Approved
                      </Button>
                      <Button
                        size="sm"
                        onClick={async () => {
                          const next = (await getBridge().workflowPause(wf.id)) as DesktopAppState;
                          onRefreshState(next);
                        }}
                      >
                        <Pause className="size-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        onClick={async () => {
                          const next = (await getBridge().workflowCancel(wf.id)) as DesktopAppState;
                          onRefreshState(next);
                        }}
                      >
                        <XCircle className="size-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        onClick={async () => {
                          const next = (await getBridge().workflowDuplicate(
                            wf.id,
                          )) as DesktopAppState;
                          onRefreshState(next);
                        }}
                      >
                        <Copy className="size-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          const next = (await getBridge().workflowDelete(wf.id)) as DesktopAppState;
                          onRefreshState(next);
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                  <ProgressBar value={wf.progress} />
                  {wf.error && <InlineAlert tone="warning">{wf.error}</InlineAlert>}
                  <div className="space-y-1">
                    {wf.steps.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded border border-[#262A33] bg-[#060709] px-3 py-1.5 text-xs"
                      >
                        <span className="truncate text-[#E2E8F0]">
                          {s.index + 1}. {s.title} ({s.toolId})
                        </span>
                        <StatusTag
                          tone={
                            s.status === "completed"
                              ? "success"
                              : s.status === "failed"
                                ? "error"
                                : "neutral"
                          }
                        >
                          {s.status}
                        </StatusTag>
                      </div>
                    ))}
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "audit" && (
        <Card className="p-4 space-y-3">
          <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
            Computer Action Execution Ledger
          </h2>
          {state.computerExecutions.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="size-5" />}
              title="No recorded computer executions"
              description="Screen captures, browser inspections, app launches, and workflow steps are audited here."
            />
          ) : (
            <div className="space-y-1.5">
              {state.computerExecutions.slice(0, 30).map((ex) => (
                <div
                  key={ex.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      {ex.status === "success" ? (
                        <CheckCircle2 className="size-3.5 text-emerald-400" />
                      ) : (
                        <Monitor className="size-3.5 text-amber-400" />
                      )}
                      <span className="font-mono text-[#E2E8F0]">{ex.toolId}</span>
                      <span className="text-[#94A3B8] truncate">{ex.target}</span>
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">{ex.summary}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusTag tone={ex.status === "success" ? "success" : "error"}>
                      {ex.status}
                    </StatusTag>
                    <span className="font-mono text-[10px] text-[#64748B] tabular-nums">
                      {ex.durationMs}ms
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
