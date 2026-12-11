import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import type {
  CapabilityKey,
  LocalRuntimeDiagnostic,
  ModelInfo,
  OperatingMode,
  ProviderId,
} from "../../../../shared/types";
import type { DesktopAppState } from "../types";

interface AiModelsViewProps {
  state: DesktopAppState;
  localRuntimes: { ollama: LocalRuntimeDiagnostic; lmstudio: LocalRuntimeDiagnostic } | null;
  onUpdateMode: (mode: OperatingMode, autoAllowLocalFallback?: boolean) => Promise<void>;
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
  onProbeLocalRuntimes: () => Promise<void>;
  onSetDefaultModel: (providerId: ProviderId, modelId: string) => Promise<void>;
  onToggleFavoriteModel: (providerId: ProviderId, modelId: string) => Promise<void>;
  onOpenExternalUrl: (url: string) => Promise<void>;
}

const CAPABILITIES: CapabilityKey[] = ["text", "vision", "audio", "streaming", "tools"];

export function AiModelsView({
  state,
  localRuntimes,
  onUpdateMode,
  onUpdateProvider,
  onSaveApiKey,
  onDeleteApiKey,
  onTestProvider,
  onRefreshModels,
  onProbeLocalRuntimes,
  onSetDefaultModel,
  onToggleFavoriteModel,
  onOpenExternalUrl,
}: AiModelsViewProps) {
  const [keyInputs, setKeyInputs] = useState<Partial<Record<ProviderId, string>>>({});
  const [endpointDrafts, setEndpointDrafts] = useState<Partial<Record<ProviderId, string>>>({});
  const [testingId, setTestingId] = useState<ProviderId | null>(null);
  const [probing, setProbing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [capFilter, setCapFilter] = useState<CapabilityKey | "all">("all");
  const [providerFilter, setProviderFilter] = useState<ProviderId | "all">("all");

  const providers = Object.values(state.providers);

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
      if (providerFilter !== "all" && m.providerId !== providerFilter) return false;
      if (capFilter !== "all" && !m.capabilities[capFilter]) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!m.id.toLowerCase().includes(q) && !m.name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [providers, state.cachedModels, providerFilter, capFilter, search]);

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

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-[#E2E8F0]">AI Providers, Models & Operating Mode</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Configure Online, Offline, and Auto routing, encrypted provider keys, and local runtimes.
        </p>
      </div>

      {/* Operating Mode Control */}
      <section className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#E2E8F0]">Operating Mode</h2>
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
                ) : (
                  <Wifi className="size-3.5" />
                )}
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#262A33] bg-[#060709] px-4 py-3 text-xs">
          <div>
            <div className="font-medium text-[#E2E8F0]">Auto Mode Opt-In Local Fallback</div>
            <div className="text-[#94A3B8]">
              Disabled by default. When enabled, Auto Mode falls back to connected Ollama or LM
              Studio only if cloud routing is unavailable—never silently switching paid cloud
              models.
            </div>
          </div>
          <label className="flex items-center gap-2 text-[#E2E8F0]">
            <input
              type="checkbox"
              checked={state.settings.autoAllowLocalFallback}
              onChange={(e) => void onUpdateMode(state.settings.operatingMode, e.target.checked)}
              className="accent-[#38BDF8]"
            />
            Allow Local Fallback
          </label>
        </div>

        <div className="flex items-center justify-between text-xs text-[#94A3B8]">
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
      </section>

      {feedback && (
        <div className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-4 py-2.5 text-xs text-[#E2E8F0]">
          {feedback}
        </div>
      )}

      {/* Local Runtime Diagnostics */}
      <section className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#E2E8F0]">
              Local AI Runtimes (Offline Mode Ready)
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Probe localhost Ollama and LM Studio services to verify installed binaries, server
              state, and loaded models.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleProbeLocal()}
            disabled={probing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#262A33] bg-[#171A20] px-3 py-1.5 text-xs text-[#E2E8F0] hover:border-[#38BDF8]/60"
          >
            <RefreshCw className={`size-3.5 ${probing ? "animate-spin" : ""}`} />
            {probing ? "Probing…" : "Probe Local Runtimes"}
          </button>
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
              <div
                key={id}
                className="rounded-lg border border-[#262A33] bg-[#060709] p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#E2E8F0]">{label}</span>
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                      diag?.connected
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {diag
                      ? diag.connected
                        ? "Connected"
                        : diag.running
                          ? "No Model"
                          : "Offline"
                      : cfg.status}
                  </span>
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

                {diag?.error && (
                  <div className="flex items-start gap-2 rounded border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    <span>{diag.error}</span>
                  </div>
                )}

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
              </div>
            );
          })}
        </div>
      </section>

      {/* Provider Cards */}
      <section className="grid gap-4 lg:grid-cols-2">
        {providers.map((p) => {
          const endpointValue = endpointDrafts[p.id] ?? p.endpoint;
          const offlineBlocked = state.settings.operatingMode === "offline" && p.kind === "cloud";

          return (
            <div
              key={p.id}
              className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Cpu className="size-4 text-[#38BDF8]" />
                  <div>
                    <h3 className="font-semibold text-[#E2E8F0]">{p.name}</h3>
                    <span className="font-mono text-[10px] uppercase text-[#94A3B8]">
                      {p.kind} provider
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                      offlineBlocked
                        ? "bg-[#A78BFA]/15 text-[#A78BFA]"
                        : p.status === "connected"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : p.status === "error"
                            ? "bg-red-500/15 text-red-300"
                            : "bg-[#171A20] text-[#94A3B8]"
                    }`}
                  >
                    {offlineBlocked ? "Blocked in Offline" : p.status}
                  </span>
                  <label className="flex items-center gap-1.5 text-xs text-[#E2E8F0]">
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
                  <input
                    value={endpointValue}
                    onChange={(e) => setEndpointDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                    className="flex-1 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-1.5 font-mono text-xs text-[#E2E8F0]"
                  />
                  <button
                    type="button"
                    onClick={() => void onUpdateProvider(p.id, { endpoint: endpointValue })}
                    className="rounded-lg border border-[#262A33] bg-[#171A20] px-3 py-1.5 text-xs text-[#E2E8F0] hover:border-[#38BDF8]/60"
                  >
                    Save
                  </button>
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
                        onClick={() => void onDeleteApiKey(p.id)}
                        className="inline-flex items-center gap-1 text-red-300 hover:underline"
                      >
                        <Trash2 className="size-3" /> Delete Key
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={keyInputs[p.id] ?? ""}
                      onChange={(e) => setKeyInputs((k) => ({ ...k, [p.id]: e.target.value }))}
                      placeholder={p.hasApiKey ? "Enter new key to replace…" : "Paste API key…"}
                      className="flex-1 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-1.5 text-xs text-[#E2E8F0]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveKey(p.id)}
                      className="rounded-lg bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-[#060709]"
                    >
                      Save Key
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262A33] pt-3 text-xs">
                <span className="max-w-[60%] truncate text-[#94A3B8]" title={p.statusMessage}>
                  {p.statusMessage}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={offlineBlocked}
                    onClick={() => void onRefreshModels(p.id)}
                    className="rounded-lg border border-[#262A33] bg-[#171A20] px-2.5 py-1 text-xs text-[#E2E8F0] disabled:opacity-40"
                  >
                    Fetch Models
                  </button>
                  <button
                    type="button"
                    disabled={offlineBlocked || testingId === p.id}
                    onClick={() => void handleTest(p.id)}
                    className="rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/10 px-2.5 py-1 text-xs font-medium text-[#38BDF8] disabled:opacity-40"
                  >
                    {testingId === p.id ? "Testing…" : "Test Connection"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Model Directory */}
      <section className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#E2E8F0]">Model Selector & Capabilities</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-[#64748B]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search models…"
                className="rounded-lg border border-[#262A33] bg-[#060709] py-1.5 pl-8 pr-3 text-xs text-[#E2E8F0]"
              />
            </div>
            <select
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value as ProviderId | "all")}
              className="rounded-lg border border-[#262A33] bg-[#060709] px-2.5 py-1.5 text-xs text-[#E2E8F0]"
            >
              <option value="all">All Providers</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={capFilter}
              onChange={(e) => setCapFilter(e.target.value as CapabilityKey | "all")}
              className="rounded-lg border border-[#262A33] bg-[#060709] px-2.5 py-1.5 text-xs text-[#E2E8F0]"
            >
              <option value="all">All Capabilities</option>
              {CAPABILITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {allModels.length === 0 ? (
          <p className="text-xs text-[#94A3B8]">
            No matching models cached. Click &ldquo;Fetch Models&rdquo; or &ldquo;Probe Local
            Runtimes&rdquo; above.
          </p>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
            {allModels.map((m) => {
              const key = `${m.providerId}:${m.id}`;
              const isFavorite = state.settings.favoriteModelKeys.includes(key);
              const isDefault =
                state.settings.activeProviderId === m.providerId &&
                state.settings.activeModelId === m.id;

              return (
                <div
                  key={key}
                  className={`flex flex-col justify-between rounded-lg border p-3 text-xs ${
                    isDefault ? "border-[#38BDF8] bg-[#38BDF8]/10" : "border-[#262A33] bg-[#060709]"
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate font-mono font-medium text-[#E2E8F0]" title={m.id}>
                        {m.name}
                      </span>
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
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded bg-[#171A20] px-1.5 py-0.5 text-[#94A3B8]">
                        {m.providerId}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 uppercase ${
                          m.pricing === "local"
                            ? "bg-[#A78BFA]/15 text-[#A78BFA]"
                            : m.pricing === "free"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-[#171A20] text-[#94A3B8]"
                        }`}
                      >
                        {m.pricing}
                      </span>
                      {CAPABILITIES.filter((c) => m.capabilities[c]).map((c) => (
                        <span
                          key={c}
                          className="rounded border border-[#262A33] px-1 py-0.5 text-[#94A3B8]"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between pt-2 border-t border-[#262A33]">
                    <span className="text-[10px] text-[#64748B]">
                      {m.sizeLabel ||
                        (m.contextWindow ? `${Math.round(m.contextWindow / 1000)}k ctx` : "")}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onSetDefaultModel(m.providerId, m.id)}
                      className="inline-flex items-center gap-1 font-medium text-[#38BDF8] hover:underline"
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
      </section>
    </div>
  );
}
