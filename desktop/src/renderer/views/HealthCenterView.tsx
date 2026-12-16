import { useEffect, useState } from "react";
import { Download, HeartPulse, RefreshCw } from "lucide-react";
import type { HealthCheckItem } from "../../../../shared/types";
import { Button, Card, PageHeader, StatusTag } from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

export function HealthCenterView({
  state,
  onNotify,
}: {
  state: DesktopAppState;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const [checks, setChecks] = useState<HealthCheckItem[]>([]);
  const [running, setRunning] = useState(false);

  const runChecks = async () => {
    setRunning(true);
    try {
      const res = (await getBridge().healthRunChecks()) as { checks: HealthCheckItem[] };
      setChecks(res.checks);
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    void runChecks();
  }, []);

  const checkTone = (s: HealthCheckItem["status"]) =>
    s === "healthy" ? "success" : s === "degraded" ? "warning" : "neutral";

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Alpha 10 · System Diagnostics"
        title="Health Center & Registered Core Modules"
        description="Runs live probes across local database, secret vault, providers, voice engines, computer adapters, and hardware, with secret-redacted diagnostic bundles."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" loading={running} onClick={() => void runChecks()}>
              <RefreshCw className="size-3.5" /> Run Probes
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                const res = (await getBridge().healthExportDiagnosticsDialog()) as {
                  savedPath: string | null;
                };
                if (res?.savedPath) {
                  onNotify?.("success", "Redacted diagnostic report exported", res.savedPath);
                }
              }}
            >
              <Download className="size-3.5" /> Save Diagnostic Report (JSON)
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 md:grid-cols-2">
        {checks.map((chk) => (
          <Card key={chk.id} className="p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#E4E7EC]">
                <HeartPulse className="size-4 text-[#38BDF8]" />
                {chk.subsystem}
              </div>
              <StatusTag tone={checkTone(chk.status)}>{chk.status}</StatusTag>
            </div>
            <div className="text-xs text-[#E2E8F0]">{chk.summary}</div>
            <div className="font-mono text-[10px] text-[#64748B] truncate">{chk.detail}</div>
          </Card>
        ))}
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
            Registered OnyxCore Modules ({state.coreModules?.length ?? 0})
          </h2>
        </div>
        <div className="grid gap-2 md:grid-cols-3">
          {(state.coreModules ?? []).map((mod) => (
            <div
              key={mod.id}
              className="rounded-lg border border-[#262A33] bg-[#060709] p-3 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#E2E8F0] truncate">{mod.name}</span>
                <StatusTag tone={mod.status === "ready" ? "success" : "error"}>
                  {mod.status}
                </StatusTag>
              </div>
              <div className="text-[11px] text-[#94A3B8] line-clamp-2">{mod.detail}</div>
            </div>
          ))}
        </div>
      </Card>

      {state.coreLogs && state.coreLogs.length > 0 && (
        <Card className="p-4 space-y-2">
          <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
            Recent Core Logs (Redacted)
          </h2>
          <div className="max-h-60 space-y-1 overflow-y-auto font-mono text-[11px]">
            {state.coreLogs.slice(0, 20).map((log) => (
              <div
                key={log.id}
                className="flex items-center gap-2 rounded border border-[#262A33]/60 bg-[#060709] px-2.5 py-1.5"
              >
                <StatusTag
                  tone={
                    log.level === "error" ? "error" : log.level === "warn" ? "warning" : "neutral"
                  }
                >
                  {log.level}
                </StatusTag>
                <span className="text-[#38BDF8] shrink-0">[{log.scope}]</span>
                <span className="text-[#94A3B8] truncate">{log.message}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
