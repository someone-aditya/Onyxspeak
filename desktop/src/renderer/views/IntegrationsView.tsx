import { useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Plug,
  RefreshCw,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import type { PermissionKey } from "../../../../shared/types";
import type { DesktopAppState } from "../types";

interface IntegrationsViewProps {
  state: DesktopAppState;
  onDetectIntegrations: () => Promise<void>;
  onToggleIntegration: (id: string, enabled: boolean) => Promise<void>;
  onLaunchIntegration: (id: string) => Promise<{ ok: boolean; message: string }>;
  onTogglePermission: (
    key: PermissionKey,
    enabled?: boolean,
    requireConfirmation?: boolean,
  ) => Promise<void>;
}

export function IntegrationsView({
  state,
  onDetectIntegrations,
  onToggleIntegration,
  onLaunchIntegration,
  onTogglePermission,
}: IntegrationsViewProps) {
  const [tab, setTab] = useState<"integrations" | "permissions" | "audit">("integrations");
  const [detecting, setDetecting] = useState(false);
  const [launchFeedback, setLaunchFeedback] = useState<string | null>(null);

  const handleDetect = async () => {
    setDetecting(true);
    setLaunchFeedback(null);
    try {
      await onDetectIntegrations();
    } finally {
      setDetecting(false);
    }
  };

  const handleLaunch = async (id: string) => {
    setLaunchFeedback(null);
    const res = await onLaunchIntegration(id);
    setLaunchFeedback(res.message);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#E2E8F0]">Integrations & Permissions</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Manage local app integrations, computer-control permissions, and the action audit log.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {(["integrations", "permissions", "audit"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg border px-3 py-1.5 text-xs capitalize transition-colors ${
                tab === t
                  ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                  : "border-[#262A33] bg-[#0F1014] text-[#94A3B8] hover:text-[#E2E8F0]"
              }`}
            >
              {t === "audit" ? `Audit Log (${state.auditLog.length})` : t}
            </button>
          ))}
        </div>
      </div>

      {launchFeedback && (
        <div className="rounded-lg border border-[#262A33] bg-[#0F1014] px-4 py-3 text-xs text-[#E2E8F0]">
          {launchFeedback}
        </div>
      )}

      {tab === "integrations" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#94A3B8]">
              Detected binaries on this machine are verified before enabling or launching.
            </span>
            <button
              type="button"
              onClick={handleDetect}
              disabled={detecting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#262A33] bg-[#0F1014] px-3 py-1.5 text-xs text-[#E2E8F0] hover:border-[#38BDF8]/60 disabled:opacity-60"
            >
              <RefreshCw className={`size-3.5 ${detecting ? "animate-spin" : ""}`} />
              {detecting ? "Scanning…" : "Detect Installed Apps"}
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {state.integrations.map((plugin) => (
              <div
                key={plugin.id}
                className="flex flex-col justify-between rounded-xl border border-[#262A33] bg-[#0F1014] p-5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Plug className="size-4 text-[#38BDF8]" />
                      <h2 className="font-semibold text-[#E2E8F0]">{plugin.name}</h2>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[10px] uppercase ${
                        plugin.installed
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-[#171A20] text-[#94A3B8]"
                      }`}
                    >
                      {plugin.installed ? "Detected" : "Not Detected"}
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8]">{plugin.description}</p>
                  <div className="font-mono text-[11px] text-[#64748B]">
                    Executable: {plugin.executableHint}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {plugin.permissions.map((perm) => (
                      <span
                        key={perm}
                        className="rounded border border-[#262A33] bg-[#060709] px-1.5 py-0.5 text-[10px] text-[#94A3B8]"
                      >
                        {perm}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#262A33] pt-3">
                  <label className="flex items-center gap-2 text-xs text-[#E2E8F0]">
                    <input
                      type="checkbox"
                      checked={plugin.enabled}
                      onChange={(e) => void onToggleIntegration(plugin.id, e.target.checked)}
                      className="accent-[#38BDF8]"
                    />
                    Enabled
                  </label>

                  <button
                    type="button"
                    disabled={!plugin.installed || !plugin.enabled}
                    onClick={() => void handleLaunch(plugin.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#262A33] bg-[#171A20] px-2.5 py-1 text-xs text-[#E2E8F0] hover:border-[#38BDF8]/60 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ExternalLink className="size-3" />
                    Launch
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "permissions" && (
        <div className="space-y-3">
          {state.permissions.map((perm) => (
            <div
              key={perm.key}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#262A33] bg-[#0F1014] p-4"
            >
              <div className="flex items-start gap-3">
                <ShieldCheck
                  className={`mt-0.5 size-5 ${perm.enabled ? "text-[#38BDF8]" : "text-[#64748B]"}`}
                />
                <div>
                  <div className="font-medium text-[#E2E8F0]">{perm.label}</div>
                  <div className="text-xs text-[#94A3B8]">{perm.description}</div>
                </div>
              </div>

              <div className="flex items-center gap-5 text-xs">
                <label className="flex items-center gap-2 text-[#E2E8F0]">
                  <input
                    type="checkbox"
                    checked={perm.requireConfirmation}
                    onChange={(e) => void onTogglePermission(perm.key, undefined, e.target.checked)}
                    className="accent-[#A78BFA]"
                  />
                  Require Confirmation
                </label>

                <label className="flex items-center gap-2 font-medium text-[#E2E8F0]">
                  <input
                    type="checkbox"
                    checked={perm.enabled}
                    onChange={(e) => void onTogglePermission(perm.key, e.target.checked)}
                    className="accent-[#38BDF8]"
                  />
                  {perm.enabled ? "Granted" : "Denied"}
                </label>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "audit" && (
        <div className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#E2E8F0]">
            <Terminal className="size-4 text-[#38BDF8]" />
            Security & Action Audit Log
          </div>
          {state.auditLog.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">No audited actions recorded yet.</p>
          ) : (
            <div className="max-h-[520px] space-y-2 overflow-y-auto">
              {state.auditLog.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    {entry.result === "success" ? (
                      <CheckCircle2 className="size-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="size-3.5 text-red-400" />
                    )}
                    <span className="font-mono text-[#38BDF8]">{entry.actor}</span>
                    <span className="text-[#E2E8F0]">{entry.action}</span>
                    <span className="text-[#94A3B8]">→ {entry.target}</span>
                    {entry.detail && <span className="text-[#64748B]">({entry.detail})</span>}
                  </div>
                  <div className="font-mono text-[10px] text-[#64748B]">
                    {new Date(entry.timestamp).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
