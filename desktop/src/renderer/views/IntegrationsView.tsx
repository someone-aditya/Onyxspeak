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
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  PageHeader,
  StatusTag,
} from "../components/ui/Primitives";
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
  const [auditFilter, setAuditFilter] = useState<"all" | "success" | "failed">("all");

  const filteredAudit = state.auditLog.filter((entry) => {
    if (auditFilter === "success") return entry.result === "success";
    if (auditFilter === "failed") return entry.result !== "success";
    return true;
  });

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
      <PageHeader
        eyebrow="Desktop Control"
        title="Integrations & Permissions"
        description="Manage local app integrations, computer-control permission scopes, and the recorded action audit log."
        actions={
          <div
            role="tablist"
            aria-label="Integrations sections"
            className="flex items-center gap-1.5"
          >
            {(["integrations", "permissions", "audit"] as const).map((t) => (
              <Button
                key={t}
                role="tab"
                aria-selected={tab === t}
                size="sm"
                variant={tab === t ? "accent-outline" : "secondary"}
                onClick={() => setTab(t)}
                className="capitalize"
              >
                {t === "audit" ? `Audit Log (${state.auditLog.length})` : t}
              </Button>
            ))}
          </div>
        }
      />

      {launchFeedback && (
        <InlineAlert tone="info" onDismiss={() => setLaunchFeedback(null)}>
          {launchFeedback}
        </InlineAlert>
      )}

      {tab === "integrations" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#94A3B8]">
              Detected binaries on this machine are verified before enabling or launching.
            </span>
            <Button size="sm" loading={detecting} onClick={handleDetect}>
              {!detecting && <RefreshCw className="size-3.5" />}
              {detecting ? "Scanning…" : "Detect Installed Apps"}
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {state.integrations.map((plugin) => (
              <Card key={plugin.id} className="flex flex-col justify-between p-5">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Plug className="size-4 shrink-0 text-[#38BDF8]" />
                      <h2 className="font-display font-semibold text-[#E4E7EC] truncate">
                        {plugin.name}
                      </h2>
                    </div>
                    <StatusTag
                      tone={plugin.installed ? "success" : "neutral"}
                      icon={
                        plugin.installed ? (
                          <CheckCircle2 className="size-3" />
                        ) : (
                          <XCircle className="size-3" />
                        )
                      }
                    >
                      {plugin.installed ? "Detected" : "Not Detected"}
                    </StatusTag>
                  </div>
                  <p className="text-xs leading-relaxed text-[#94A3B8]">{plugin.description}</p>
                  <div className="font-mono text-[11px] text-[#64748B]">
                    Executable: {plugin.executableHint}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {plugin.permissions.map((perm) => (
                      <span
                        key={perm}
                        className="rounded border border-[#262A33] bg-[#060709] px-1.5 py-0.5 font-mono text-[10px] text-[#94A3B8]"
                      >
                        {perm}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#262A33] pt-3">
                  <label className="flex items-center gap-2 text-xs text-[#E2E8F0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={plugin.enabled}
                      onChange={(e) => void onToggleIntegration(plugin.id, e.target.checked)}
                      className="accent-[#38BDF8]"
                    />
                    Enabled
                  </label>

                  <Button
                    size="sm"
                    disabled={!plugin.installed || !plugin.enabled}
                    onClick={() => void handleLaunch(plugin.id)}
                  >
                    <ExternalLink className="size-3" />
                    Launch
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === "permissions" && (
        <div className="space-y-3">
          {state.permissions.map((perm) => (
            <Card key={perm.key} className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="flex items-start gap-3">
                <ShieldCheck
                  className={`mt-0.5 size-5 shrink-0 ${perm.enabled ? "text-[#38BDF8]" : "text-[#64748B]"}`}
                />
                <div>
                  <div className="font-display text-sm font-medium text-[#E4E7EC]">
                    {perm.label}
                  </div>
                  <div className="text-xs text-[#94A3B8]">{perm.description}</div>
                </div>
              </div>

              <div className="flex items-center gap-5 text-xs">
                <label className="flex items-center gap-2 text-[#E2E8F0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={perm.requireConfirmation}
                    onChange={(e) => void onTogglePermission(perm.key, undefined, e.target.checked)}
                    className="accent-[#A78BFA]"
                  />
                  Require Confirmation
                </label>

                <label className="flex items-center gap-2 font-medium text-[#E2E8F0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={perm.enabled}
                    onChange={(e) => void onTogglePermission(perm.key, e.target.checked)}
                    className="accent-[#38BDF8]"
                  />
                  <StatusTag tone={perm.enabled ? "success" : "neutral"}>
                    {perm.enabled ? "Granted" : "Denied"}
                  </StatusTag>
                </label>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "audit" && (
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#E4E7EC]">
              <Terminal className="size-4 text-[#38BDF8]" />
              Security &amp; Action Audit Log
              <span className="font-mono text-xs font-normal text-[#64748B] tabular-nums">
                ({filteredAudit.length})
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "success", label: "Success" },
                  { id: "failed", label: "Denied / Failed" },
                ] as const
              ).map((opt) => (
                <Button
                  key={opt.id}
                  size="sm"
                  variant={auditFilter === opt.id ? "accent-outline" : "secondary"}
                  onClick={() => setAuditFilter(opt.id)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </div>
          {filteredAudit.length === 0 ? (
            <EmptyState
              icon={<Terminal className="size-4" />}
              title={
                state.auditLog.length === 0 ? "No audited actions yet" : "No matching audit entries"
              }
              description={
                state.auditLog.length === 0
                  ? "Every permission-gated command, launch, and file operation is logged locally."
                  : "Change the status filter above to view all recorded actions."
              }
            />
          ) : (
            <div className="max-h-[520px] space-y-2 overflow-y-auto">
              {filteredAudit.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {entry.result === "success" ? (
                      <CheckCircle2 className="size-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="size-3.5 shrink-0 text-red-400" />
                    )}
                    <span className="font-mono text-[#38BDF8]">{entry.actor}</span>
                    <span className="text-[#E2E8F0]">{entry.action}</span>
                    <span className="text-[#94A3B8] truncate">→ {entry.target}</span>
                    {entry.detail && <span className="text-[#64748B]">({entry.detail})</span>}
                  </div>
                  <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
                    {new Date(entry.timestamp).toLocaleString()}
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
