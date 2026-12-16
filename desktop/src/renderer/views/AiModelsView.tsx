import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  HardDrive,
  Info,
  KeyRound,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";
import type {
  AppSettings,
  CapabilityKey,
  LocalRuntimeDiagnostic,
  ModelInfo,
  ModelInspectionResult,
  OllamaCatalogEntry,
  OllamaPullProgress,
  OperatingMode,
  ProviderId,
  TaskCategory,
} from "../../../../shared/types";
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
} from "../components/ui/Primitives";
import type { DesktopAppState } from "../types";

interface AiModelsViewProps {
  state: DesktopAppState;
  localRuntimes: { ollama: LocalRuntimeDiagnostic; lmstudio: LocalRuntimeDiagnostic } | null;
  ollamaCatalog: OllamaCatalogEntry[];
  diskSpace: { freeBytes: number | null; totalBytes: number | null } | null;
  pullProgress: OllamaPullProgress | null;
  onUpdateMode: (mode: OperatingMode, autoAllowLocalFallback?: boolean) => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onUpdateProvider: (
    providerId: ProviderId,
    patch: { enabled?: boolean; endpoint?: string; defaultModel?: string },
  ) => Promise<void>;
  onSaveApiKey: (
    providerId: ProviderId,
    apiKey: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteApiKey: (providerId: ProviderId) => Promise<void>;
  onTestProvider: (
    providerId: ProviderId,
  ) => Promise<{ ok: boolean; message: string; latencyMs: number }>;
  onRefreshModels: (providerId: ProviderId) => Promise<void>;
  onRefreshAllModels: () => Promise<void>;
  onInspectModel: (providerId: ProviderId, modelId: string) => Promise<ModelInspectionResult>;
  onDeleteOllamaModel: (modelId: string) => Promise<void>;
  onProbeLocalRuntimes: () => Promise<void>;
  onPullOllamaModel: (modelId: string) => Promise<void>;
  onCancelOllamaPull: (modelId: string) => Promise<void>;
  onSetDefaultModel: (providerId: ProviderId, modelId: string) => Promise<void>;
  onToggleFavoriteModel: (providerId: ProviderId, modelId: string) => Promise<void>;
  onOpenExternalUrl: (url: string) => Promise<void>;
}

const CAPABILITIES: CapabilityKey[] = ["text", "vision", "audio", "streaming", "tools"];
const ASSIGNABLE_TASKS: TaskCategory[] = [
  "general",
  "reasoning",
  "coding",
  "research",
  "summarization",
  "document-analysis",
  "creative-writing",
  "productivity",
];

function formatGb(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "Unavailable";
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

export function AiModelsView({
  state,
  localRuntimes,
  ollamaCatalog,
  diskSpace,
  pullProgress,
  onUpdateMode,
  onUpdateSettings,
  onUpdateProvider,
  onSaveApiKey,
  onDeleteApiKey,
  onTestProvider,
  onRefreshModels,
  onRefreshAllModels,
  onInspectModel,
  onDeleteOllamaModel,
  onProbeLocalRuntimes,
  onPullOllamaModel,
  onCancelOllamaPull,
  onSetDefaultModel,
  onToggleFavoriteModel,
  onOpenExternalUrl,
}: AiModelsViewProps) {
  const [keyInputs, setKeyInputs] = useState<Partial<Record<ProviderId, string>>>({});
  const [endpointDrafts, setEndpointDrafts] = useState<Partial<Record<ProviderId, string>>>({});
  const [testingId, setTestingId] = useState<ProviderId | null>(null);
  const [probing, setProbing] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [confirmPullEntry, setConfirmPullEntry] = useState<OllamaCatalogEntry | null>(null);
  const [confirmDeleteKeyId, setConfirmDeleteKeyId] = useState<ProviderId | null>(null);
  const [confirmDeleteOllamaId, setConfirmDeleteOllamaId] = useState<string | null>(null);
  const [inspectedModel, setInspectedModel] = useState<ModelInspectionResult | null>(null);
  const [inspectingKey, setInspectingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [capFilter, setCapFilter] = useState<CapabilityKey | "all">("all");
  const [providerFilter, setProviderFilter] = useState<ProviderId | "all">("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | "local" | "cloud">("all");

  const providers = Object.values(state.providers);
  const installedOllamaIds = new Set((state.cachedModels.ollama ?? []).map((m) => m.id));
  const isPulling =
    pullProgress !== null &&
    (pullProgress.status === "starting" ||
      pullProgress.status === "downloading" ||
      pullProgress.status === "verifying");

  const allModels = useMemo(() => {
    const merged: ModelInfo[] = [];
    for (const p of providers) {
      const list = state.cachedModels[p.id] ?? [];
      for (const m of list) {
        merged.push(m);
      }
      if (p.defaultModel && !list.some((m) => m.id === p.defaultModel)) {
        merged.push({
          id: p.defaultModel,
          name: p.defaultModel,
          providerId: p.id,
          pricing: p.kind === "local" ? "local" : "unknown",
          capabilities: { text: true, vision: false, audio: false, streaming: true, tools: false },
        });
      }
    }
    return merged.filter((m) => {
      const providerKind = state.providers[m.providerId]?.kind ?? "cloud";
      if (scopeFilter !== "all" && providerKind !== scopeFilter) return false;
      if (providerFilter !== "all" && m.providerId !== providerFilter) return false;
      if (capFilter !== "all" && !m.capabilities[capFilter]) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!m.id.toLowerCase().includes(q) && !m.name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [
    providers,
    state.providers,
    state.cachedModels,
    scopeFilter,
    providerFilter,
    capFilter,
    search,
  ]);

  const handleSaveKey = async (id: ProviderId) => {
    const val = (keyInputs[id] ?? "").trim();
    if (!val) return;
    const res = await onSaveApiKey(id, val);
    setKeyInputs((prev) => ({ ...prev, [id]: "" }));
    setFeedback(res.ok ? `Encrypted key saved for ${id}.` : res.error || "Failed to save key.");
  };

  const handleTest = async (id: ProviderId) => {
    setTestingId(id);
    setFeedback(null);
    try {
      const res = await onTestProvider(id);
      setFeedback(`${id}: ${res.message}${res.latencyMs ? ` (${res.latencyMs} ms)` : ""}`);
    } finally {
      setTestingId(null);
    }
  };

  const handleProbeLocal = async () => {
    setProbing(true);
    try {
      await onProbeLocalRuntimes();
    } finally {
      setProbing(false);
    }
  };

  const handleRefreshAll = async () => {
    setRefreshingAll(true);
    setFeedback(null);
    try {
      await onRefreshAllModels();
      setFeedback("Refreshed models across enabled local and cloud providers.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to refresh models.");
    } finally {
      setRefreshingAll(false);
    }
  };

  const handleInspect = async (providerId: ProviderId, modelId: string) => {
    const key = `${providerId}:${modelId}`;
    setInspectingKey(key);
    try {
      const info = await onInspectModel(providerId, modelId);
      setInspectedModel(info);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to inspect model.");
    } finally {
      setInspectingKey(null);
    }
  };

  const handleConfirmPull = async () => {
    if (!confirmPullEntry) return;
    const entry = confirmPullEntry;
    setConfirmPullEntry(null);
    setFeedback(null);
    try {
      await onPullOllamaModel(entry.id);
      setFeedback(`${entry.id} is ready in Ollama.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to download model.");
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Inference & Routing"
        title="AI Providers, Models & Operating Mode"
        description="Configure Online, Offline, and Auto routing, OS-encrypted provider keys, local runtimes, and curated Ollama model downloads."
      />

      {/* Operating Mode Control */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">Operating Mode</h2>
            <p className="text-xs text-[#94A3B8]">
              Offline Mode blocks all cloud endpoints and restricts requests to loopback local
              runtimes only.
            </p>
          </div>
          <div className="flex rounded-lg border border-[#262A33] bg-[#060709] p-1">
            {(["online", "offline", "auto"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => void onUpdateMode(mode)}
                className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                  state.settings.operatingMode === mode
                    ? mode === "offline"
                      ? "bg-[#A78BFA]/20 text-[#A78BFA]"
                      : "bg-[#38BDF8]/20 text-[#38BDF8]"
                    : "text-[#94A3B8] hover:text-[#E2E8F0]"
                }`}
              >
                {mode === "offline" ? (
                  <WifiOff className="size-3.5" />
                ) : mode === "auto" ? (
                  <Cpu className="size-3.5" />
                ) : (
                  <Wifi className="size-3.5" />
                )}
                {mode}
              </button>
            ))}
          </div>
        </div>

        <Card
          variant="inset"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
        >
          <div className="max-w-2xl">
            <div className="font-medium text-[#E2E8F0]">Auto Mode Opt-In Local Fallback</div>
            <div className="text-[#94A3B8]">
              Disabled by default. When enabled, Auto Mode falls back to connected Ollama or LM
              Studio only if cloud routing is unavailable—never silently switching paid cloud
              models.
            </div>
          </div>
          <label className="flex items-center gap-2 text-[#E2E8F0] cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={state.settings.autoAllowLocalFallback}
              onChange={(e) => void onUpdateMode(state.settings.operatingMode, e.target.checked)}
              className="accent-[#38BDF8]"
            />
            Allow Local Fallback
          </label>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
          <span>
            Vault status:{" "}
            <strong
              className={
                state.vaultStatus.encryptionAvailable ? "text-emerald-300" : "text-amber-300"
              }
            >
              {state.vaultStatus.backendName}
            </strong>
          </span>
          <span>
            Active target:{" "}
            <strong className="font-mono text-[#38BDF8]">
              {state.settings.activeProviderId} / {state.settings.activeModelId || "unset"}
            </strong>
          </span>
        </div>
      </Card>

      {feedback && (
        <InlineAlert tone="info" onDismiss={() => setFeedback(null)}>
          {feedback}
        </InlineAlert>
      )}

      {/* Local Runtime Diagnostics + Model Download Manager */}
      <Card className="p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
              Local Model Setup &amp; Download Manager (Offline Mode Ready)
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Installing ONYX does not automatically bundle an AI model. Install Ollama or LM
              Studio, verify runtime status, and download models with confirmation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-1.5 text-xs text-[#94A3B8] tabular-nums">
              <HardDrive className="size-3.5 text-[#38BDF8]" />
              Disk free:{" "}
              <strong className="text-[#E2E8F0]">{formatGb(diskSpace?.freeBytes)}</strong>
            </span>
            <Button size="sm" loading={probing} onClick={() => void handleProbeLocal()}>
              {!probing && <RefreshCw className="size-3.5" />}
              {probing ? "Probing…" : "Refresh & Probe Runtimes"}
            </Button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {(["ollama", "lmstudio"] as const).map((id) => {
            const diag = localRuntimes?.[id];
            const cfg = state.providers[id];
            const label = id === "ollama" ? "Ollama" : "LM Studio";
            const downloadUrl =
              diag?.downloadUrl ||
              (id === "ollama" ? "https://ollama.com/download" : "https://lmstudio.ai/");

            return (
              <Card key={id} variant="inset" className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-display font-semibold text-[#E4E7EC]">{label}</span>
                  <StatusTag
                    tone={diag?.connected ? "success" : "warning"}
                    icon={
                      diag?.connected ? (
                        <CheckCircle2 className="size-3" />
                      ) : (
                        <AlertTriangle className="size-3" />
                      )
                    }
                  >
                    {diag
                      ? diag.connected
                        ? "Connected"
                        : diag.running
                          ? "No Model"
                          : "Offline"
                      : cfg.status}
                  </StatusTag>
                </div>

                {diag ? (
                  <div className="grid grid-cols-2 gap-2 text-xs text-[#94A3B8]">
                    <div>Installed: {diag.installed ? "Yes" : "Not found"}</div>
                    <div>Server: {diag.running ? "Running" : "Stopped"}</div>
                    <div>Model ready: {diag.modelReady ? "Yes" : "No"}</div>
                    <div>Version: {diag.version ?? "—"}</div>
                  </div>
                ) : (
                  <p className="text-xs text-[#94A3B8]">{cfg.statusMessage}</p>
                )}

                {diag?.error && <InlineAlert tone="warning">{diag.error}</InlineAlert>}

                <div className="flex items-center justify-between pt-1 text-xs">
                  <span className="font-mono text-[#64748B]">{cfg.endpoint}</span>
                  <button
                    type="button"
                    onClick={() => void onOpenExternalUrl(downloadUrl)}
                    className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                  >
                    Official Download <ExternalLink className="size-3" />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>

        {/* Active Pull Progress */}
        {pullProgress && (
          <Card variant="highlight" className="p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[#E2E8F0]">
                {pullProgress.modelId} — {pullProgress.message}
              </span>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[#38BDF8] tabular-nums">
                  {pullProgress.percent}%
                </span>
                {isPulling && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => void onCancelOllamaPull(pullProgress.modelId)}
                  >
                    <X className="size-3" /> Cancel
                  </Button>
                )}
              </div>
            </div>
            <ProgressBar
              value={pullProgress.percent}
              label={`Downloading ${pullProgress.modelId}`}
            />
          </Card>
        )}

        {/* Curated Official Ollama Model Catalog */}
        <div className="space-y-3 border-t border-[#262A33] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-display font-semibold text-[#E4E7EC]">
              Curated Official Ollama Library Models (Explicit Confirmation Required)
            </span>
            <span className="text-[#94A3B8]">
              Requires Ollama running on localhost · LM Studio models are downloaded inside LM
              Studio
            </span>
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {ollamaCatalog.map((entry) => {
              const isInstalled = installedOllamaIds.has(entry.id);
              const enoughDisk =
                diskSpace?.freeBytes === null ||
                diskSpace?.freeBytes === undefined ||
                diskSpace.freeBytes >= entry.estimatedBytes + 1_000_000_000;

              return (
                <Card
                  key={entry.id}
                  variant="inset"
                  className="flex flex-col justify-between p-3.5 text-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-semibold text-[#E4E7EC]">
                        {entry.name}
                      </span>
                      <span className="font-mono text-[11px] text-[#38BDF8] tabular-nums">
                        {entry.estimatedSizeLabel}
                      </span>
                    </div>
                    <p className="text-[#94A3B8] leading-relaxed">{entry.summary}</p>
                    <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
                      {entry.id} · {entry.parameterSize} · {entry.recommendedRamGb} GB RAM+
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-[#262A33] pt-2.5">
                    {isInstalled ? (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateMode("offline").then(() =>
                            onSetDefaultModel("ollama", entry.id),
                          )
                        }
                        className="inline-flex items-center gap-1 font-medium text-emerald-300 hover:underline"
                      >
                        <CheckCircle2 className="size-3.5" /> Installed · Use Offline
                      </button>
                    ) : !enoughDisk ? (
                      <StatusTag tone="error" icon={<XCircle className="size-3" />}>
                        Insufficient disk space
                      </StatusTag>
                    ) : (
                      <Button
                        size="sm"
                        variant="accent-outline"
                        disabled={isPulling}
                        onClick={() => setConfirmPullEntry(entry)}
                      >
                        <Download className="size-3" /> Pull via Ollama
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Provider Cards */}
      <section className="grid gap-4 lg:grid-cols-2">
        {providers.map((p) => {
          const endpointValue = endpointDrafts[p.id] ?? p.endpoint;
          const offlineBlocked = state.settings.operatingMode === "offline" && p.kind === "cloud";

          return (
            <Card key={p.id} className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Cpu className="size-4 text-[#38BDF8]" />
                  <div>
                    <h3 className="font-display font-semibold text-[#E4E7EC]">{p.name}</h3>
                    <span className="font-mono text-[10px] uppercase text-[#94A3B8]">
                      {p.kind} provider
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <StatusTag
                    tone={
                      offlineBlocked
                        ? "violet"
                        : p.status === "connected"
                          ? "success"
                          : p.status === "error"
                            ? "error"
                            : "neutral"
                    }
                  >
                    {offlineBlocked ? "Blocked in Offline" : p.status}
                  </StatusTag>
                  <label className="flex items-center gap-1.5 text-xs text-[#E2E8F0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={p.enabled}
                      onChange={(e) => void onUpdateProvider(p.id, { enabled: e.target.checked })}
                      className="accent-[#38BDF8]"
                    />
                    Enabled
                  </label>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <label className="block text-[#94A3B8]">Endpoint URL</label>
                <div className="flex gap-2">
                  <Input
                    value={endpointValue}
                    onChange={(e) => setEndpointDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                    className="flex-1 font-mono"
                  />
                  <Button
                    size="sm"
                    onClick={() => void onUpdateProvider(p.id, { endpoint: endpointValue })}
                  >
                    Save
                  </Button>
                </div>
              </div>

              {p.kind === "cloud" && (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1.5 text-[#94A3B8]">
                      <KeyRound className="size-3.5" />
                      API Key ({p.hasApiKey ? "Stored encrypted" : "Not stored"})
                    </label>
                    {p.hasApiKey && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKeyId(p.id)}
                        className="inline-flex items-center gap-1 text-red-300 hover:underline"
                      >
                        <Trash2 className="size-3" /> Delete Key
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      type="password"
                      value={keyInputs[p.id] ?? ""}
                      onChange={(e) => setKeyInputs((k) => ({ ...k, [p.id]: e.target.value }))}
                      placeholder={p.hasApiKey ? "Enter new key to replace…" : "Paste API key…"}
                      className="flex-1"
                    />
                    <Button size="sm" variant="primary" onClick={() => void handleSaveKey(p.id)}>
                      Save Key
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262A33] pt-3 text-xs">
                <span className="max-w-[55%] truncate text-[#94A3B8]" title={p.statusMessage}>
                  {p.statusMessage}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    disabled={offlineBlocked}
                    onClick={() => void onRefreshModels(p.id)}
                  >
                    Fetch Models
                  </Button>
                  <Button
                    size="sm"
                    variant="accent-outline"
                    disabled={offlineBlocked || testingId === p.id}
                    loading={testingId === p.id}
                    onClick={() => void handleTest(p.id)}
                  >
                    {testingId === p.id ? "Testing…" : "Test Connection"}
                  </Button>
                </div>
              </div>
            </Card>
          );
        })}
      </section>

      {/* Model Directory */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
              Model Hub &amp; Capabilities
            </h2>
            <p className="text-[11px] text-[#94A3B8]">
              Inspect hardware estimates, assign models per task category, or set your active
              default.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="accent-outline"
              loading={refreshingAll}
              onClick={() => void handleRefreshAll()}
            >
              {!refreshingAll && <RefreshCw className="size-3.5" />}
              {refreshingAll ? "Refreshing…" : "Refresh All"}
            </Button>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-[#64748B]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search models…"
                className="w-44 pl-8"
              />
            </div>
            <Select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as "all" | "local" | "cloud")}
              aria-label="Filter models by local or cloud"
            >
              <option value="all">Local &amp; Cloud</option>
              <option value="local">Local Only</option>
              <option value="cloud">Cloud Only</option>
            </Select>
            <Select
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value as ProviderId | "all")}
              aria-label="Filter models by provider"
            >
              <option value="all">All Providers</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Select
              value={capFilter}
              onChange={(e) => setCapFilter(e.target.value as CapabilityKey | "all")}
              aria-label="Filter models by capability"
            >
              <option value="all">All Capabilities</option>
              {CAPABILITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {inspectedModel && (
          <Card variant="highlight" className="p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Info className="size-4 text-[#38BDF8]" />
                <span className="font-mono font-semibold text-[#E4E7EC]">
                  {inspectedModel.providerId} / {inspectedModel.modelId}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectedModel(null)}
                aria-label="Close model inspection"
                className="rounded p-1 text-[#94A3B8] hover:text-[#E2E8F0]"
              >
                <X className="size-3.5" />
              </button>
            </div>
            <p className="font-mono text-[11px] text-[#38BDF8] tabular-nums">
              {inspectedModel.hardwareEstimate.note}
            </p>
            <div className="grid gap-2 border-t border-[#262A33] pt-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(inspectedModel.details).map(([k, v]) => (
                <div key={k} className="truncate">
                  <span className="text-[#64748B]">{k}: </span>
                  <span className="font-mono text-[#E2E8F0]">{v}</span>
                </div>
              ))}
            </div>
          </Card>
        )}

        {allModels.length === 0 ? (
          <EmptyState
            icon={<Cpu className="size-4" />}
            title="No matching models cached"
            description='Click "Refresh All" or "Refresh & Probe Runtimes" above to populate live models.'
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {allModels.map((m) => {
              const key = `${m.providerId}:${m.id}`;
              const isFavorite = state.settings.favoriteModelKeys.includes(key);
              const isDefault =
                state.settings.activeProviderId === m.providerId &&
                state.settings.activeModelId === m.id;
              const capsSummary = CAPABILITIES.filter((c) => m.capabilities[c]).join(" · ");
              const ramLabel =
                m.hardwareEstimate?.estimatedRamGb !== null &&
                m.hardwareEstimate?.estimatedRamGb !== undefined
                  ? `~${m.hardwareEstimate.estimatedRamGb} GB RAM`
                  : null;

              return (
                <div
                  key={key}
                  className={`flex flex-col justify-between rounded-lg border p-3.5 text-xs ${
                    isDefault ? "border-[#38BDF8] bg-[#38BDF8]/10" : "border-[#262A33] bg-[#060709]"
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate font-mono font-medium text-[#E2E8F0]" title={m.id}>
                        {m.name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleInspect(m.providerId, m.id)}
                          aria-label={`Inspect ${m.id}`}
                          className="text-[#94A3B8] hover:text-[#38BDF8]"
                          title="Inspect model metadata & hardware estimate"
                        >
                          <Info className="size-3.5" />
                        </button>
                        {m.providerId === "ollama" && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOllamaId(m.id)}
                            aria-label={`Delete local model ${m.id}`}
                            className="text-[#64748B] hover:text-red-300"
                            title="Delete local Ollama model"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onToggleFavoriteModel(m.providerId, m.id)}
                          aria-label="Toggle favorite"
                          className={
                            isFavorite ? "text-amber-300" : "text-[#64748B] hover:text-[#E2E8F0]"
                          }
                        >
                          <Star className="size-3.5" fill={isFavorite ? "currentColor" : "none"} />
                        </button>
                      </div>
                    </div>

                    <div className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                      <span className="text-[#E2E8F0]">{m.providerId}</span>
                      <span> · </span>
                      <span
                        className={
                          m.pricing === "local"
                            ? "text-[#A78BFA]"
                            : m.pricing === "free"
                              ? "text-emerald-300"
                              : "text-[#94A3B8]"
                        }
                      >
                        {m.pricing}
                      </span>
                      {ramLabel && (
                        <>
                          <span> · </span>
                          <span>{ramLabel}</span>
                        </>
                      )}
                      {(m.sizeLabel || m.contextWindow) && (
                        <>
                          <span> · </span>
                          <span>
                            {m.sizeLabel || `${Math.round((m.contextWindow ?? 0) / 1000)}k ctx`}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="text-[11px] text-[#64748B]">
                      {capsSummary || "text"}
                      {inspectingKey === key ? " · inspecting…" : ""}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#262A33] pt-2.5">
                    <Select
                      aria-label={`Assign ${m.id} to task`}
                      value=""
                      onChange={(e) => {
                        const task = e.target.value as TaskCategory;
                        if (!task) return;
                        void onUpdateSettings({
                          taskModelAssignments: {
                            ...state.settings.taskModelAssignments,
                            [task]: { providerId: m.providerId, modelId: m.id },
                          },
                        }).then(() => {
                          setFeedback(`Assigned ${m.id} to ${task} tasks.`);
                        });
                      }}
                      className="max-w-[130px] py-1 text-[11px]"
                    >
                      <option value="">Assign Task…</option>
                      {ASSIGNABLE_TASKS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>

                    <button
                      type="button"
                      onClick={() => void onSetDefaultModel(m.providerId, m.id)}
                      className="inline-flex items-center gap-1 font-medium text-[#38BDF8] hover:underline whitespace-nowrap"
                    >
                      {isDefault && <CheckCircle2 className="size-3" />}
                      {isDefault ? "Active Default" : "Set Active"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirmPullEntry !== null}
        title="Download local model via Ollama?"
        description={
          confirmPullEntry
            ? `Model "${confirmPullEntry.id}" (${confirmPullEntry.estimatedSizeLabel}, recommended ${confirmPullEntry.recommendedRamGb} GB RAM+) will download from the official Ollama registry to your local runtime.`
            : ""
        }
        confirmLabel="Confirm Download"
        tone="info"
        onCancel={() => setConfirmPullEntry(null)}
        onConfirm={() => void handleConfirmPull()}
      />

      <ConfirmDialog
        open={confirmDeleteKeyId !== null}
        title="Delete stored API key?"
        description={
          confirmDeleteKeyId
            ? `This removes the encrypted ${confirmDeleteKeyId} API key from your OS credential vault.`
            : ""
        }
        confirmLabel="Delete API Key"
        tone="danger"
        onCancel={() => setConfirmDeleteKeyId(null)}
        onConfirm={() => {
          if (!confirmDeleteKeyId) return;
          const id = confirmDeleteKeyId;
          setConfirmDeleteKeyId(null);
          void onDeleteApiKey(id);
        }}
      />

      <ConfirmDialog
        open={confirmDeleteOllamaId !== null}
        title="Delete local Ollama model?"
        description={
          confirmDeleteOllamaId
            ? `This permanently deletes "${confirmDeleteOllamaId}" from your local Ollama storage. Re-downloading will be required to use it offline again.`
            : ""
        }
        confirmLabel="Delete Local Model"
        tone="danger"
        onCancel={() => setConfirmDeleteOllamaId(null)}
        onConfirm={() => {
          if (!confirmDeleteOllamaId) return;
          const id = confirmDeleteOllamaId;
          setConfirmDeleteOllamaId(null);
          void onDeleteOllamaModel(id)
            .then(() => setFeedback(`Deleted local model ${id}.`))
            .catch((err) =>
              setFeedback(err instanceof Error ? err.message : "Failed to delete model."),
            );
        }}
      />
    </div>
  );
}
