import {
  Activity,
  CheckCircle2,
  Cpu,
  HardDrive,
  MemoryStick,
  Mic,
  Network,
  RefreshCw,
  Server,
  XCircle,
} from "lucide-react";
import type { SystemMetrics, VoiceEngineStatus } from "../../../../shared/types";
import {
  Button,
  Card,
  PageHeader,
  ProgressBar,
  RadialGauge,
  StatusTag,
} from "../components/ui/Primitives";
import type { DesktopAppState } from "../types";

interface SystemMonitorViewProps {
  state: DesktopAppState;
  metrics: SystemMetrics | null;
  voiceStatus: VoiceEngineStatus | null;
  onRefreshMetrics: () => Promise<void>;
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return "Unavailable";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(1)} ${units[idx]}`;
}

function formatUptime(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return "Unavailable";
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  return `${hrs}h ${mins}m`;
}

export function SystemMonitorView({
  state,
  metrics,
  voiceStatus,
  onRefreshMetrics,
}: SystemMonitorViewProps) {
  const providerList = Object.values(state.providers);
  const runningTasks = state.tasks.filter((t) => t.status === "running");
  const cpuPercent =
    metrics?.cpuUsagePercent !== null && metrics?.cpuUsagePercent !== undefined
      ? metrics.cpuUsagePercent
      : null;
  const ramPercent = metrics ? metrics.ramUsagePercent : null;
  const storageUsedPercent =
    metrics?.storageFreeBytes !== null &&
    metrics?.storageFreeBytes !== undefined &&
    metrics?.storageTotalBytes
      ? Math.round(
          ((metrics.storageTotalBytes - metrics.storageFreeBytes) / metrics.storageTotalBytes) *
            100,
        )
      : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Telemetry & Health"
        title="System Monitor"
        description="Live hardware utilization, local and cloud AI runtime availability, and speech engine diagnostics."
        actions={
          <Button size="sm" onClick={() => void onRefreshMetrics()}>
            <RefreshCw className="size-3.5" />
            Sample Now
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-[#94A3B8]">
                <Cpu className="size-3.5 text-[#38BDF8]" />
                <span>CPU Usage</span>
              </div>
              <div className="font-mono text-2xl font-bold text-[#E4E7EC] tabular-nums">
                {cpuPercent !== null ? `${cpuPercent}%` : "Sampling…"}
              </div>
            </div>
            <RadialGauge
              value={cpuPercent}
              tone={cpuPercent !== null && cpuPercent > 85 ? "warning" : "cyan"}
              label="CPU usage gauge"
            />
          </div>
          <div className="truncate text-xs text-[#64748B]" title={metrics?.cpuModel ?? undefined}>
            {metrics ? `${metrics.cpuCores} cores · ${metrics.cpuModel ?? "CPU"}` : "Unavailable"}
          </div>
        </Card>

        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-[#94A3B8]">
                <MemoryStick className="size-3.5 text-[#38BDF8]" />
                <span>Memory (RAM)</span>
              </div>
              <div className="font-mono text-2xl font-bold text-[#E4E7EC] tabular-nums">
                {ramPercent !== null ? `${ramPercent}%` : "Unavailable"}
              </div>
            </div>
            <RadialGauge
              value={ramPercent}
              tone={ramPercent !== null && ramPercent > 85 ? "warning" : "violet"}
              label="Memory usage gauge"
            />
          </div>
          <div className="text-xs text-[#64748B] tabular-nums">
            {metrics
              ? `${formatBytes(metrics.ramUsedBytes)} / ${formatBytes(metrics.ramTotalBytes)}`
              : "Unavailable"}
          </div>
        </Card>

        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Storage Free</span>
            <HardDrive className="size-4 text-[#38BDF8]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#E4E7EC] tabular-nums">
            {formatBytes(metrics?.storageFreeBytes)}
          </div>
          <ProgressBar value={storageUsedPercent ?? 0} label="Storage capacity used" />
          <div className="text-xs text-[#64748B] tabular-nums">
            Total capacity: {formatBytes(metrics?.storageTotalBytes)}
          </div>
        </Card>

        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Process RSS &amp; Uptime</span>
            <Activity className="size-4 text-[#38BDF8]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#E4E7EC] tabular-nums">
            {formatBytes(metrics?.processMemoryRssBytes)}
          </div>
          <div className="text-xs text-[#64748B] tabular-nums">
            OS uptime: {formatUptime(metrics?.uptimeSeconds)}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5 space-y-3">
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-[#E4E7EC]">
            <Server className="size-4 text-[#38BDF8]" />
            Provider &amp; Task Health
          </h2>
          <div className="space-y-2 text-xs">
            {providerList.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2"
              >
                <span className="font-medium text-[#E2E8F0]">{p.name}</span>
                <StatusTag
                  tone={
                    p.status === "connected"
                      ? "success"
                      : p.status === "error"
                        ? "error"
                        : "neutral"
                  }
                >
                  {p.status}
                </StatusTag>
              </div>
            ))}
          </div>
          <Card variant="inset" className="p-3 text-xs text-[#94A3B8]">
            Active running Mission Control tasks:{" "}
            <strong className="font-mono text-[#E2E8F0] tabular-nums">{runningTasks.length}</strong>
          </Card>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-[#E4E7EC]">
            <Mic className="size-4 text-[#38BDF8]" />
            Voice Engine &amp; Network
          </h2>
          {voiceStatus ? (
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2">
                <span className="text-[#94A3B8]">
                  {voiceStatus.sttMode === "cloud" ? "Cloud STT" : "Local STT"} (
                  {voiceStatus.sttEngineName})
                </span>
                <StatusTag
                  tone={voiceStatus.sttAvailable ? "success" : "warning"}
                  icon={
                    voiceStatus.sttAvailable ? (
                      <CheckCircle2 className="size-3" />
                    ) : (
                      <XCircle className="size-3" />
                    )
                  }
                >
                  {voiceStatus.sttAvailable ? "Ready" : "Not configured"}
                </StatusTag>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2">
                <span className="text-[#94A3B8]">OS TTS ({voiceStatus.ttsEngineName})</span>
                <StatusTag
                  tone={voiceStatus.ttsAvailable ? "success" : "warning"}
                  icon={
                    voiceStatus.ttsAvailable ? (
                      <CheckCircle2 className="size-3" />
                    ) : (
                      <XCircle className="size-3" />
                    )
                  }
                >
                  {voiceStatus.ttsAvailable ? "Available" : "Unavailable"}
                </StatusTag>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#94A3B8]">Voice engine status unavailable.</p>
          )}

          <div className="pt-2">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#94A3B8]">
              <Network className="size-3.5" />
              Active Network Interfaces
            </div>
            {metrics && metrics.networkInterfaces.length > 0 ? (
              <div className="max-h-36 space-y-1 overflow-y-auto text-xs">
                {metrics.networkInterfaces.map((n, idx) => (
                  <div
                    key={`${n.name}-${idx}`}
                    className="flex justify-between rounded border border-[#262A33] bg-[#060709] px-2.5 py-1.5 font-mono text-[11px] tabular-nums"
                  >
                    <span className="text-[#E2E8F0]">{n.name}</span>
                    <span className="text-[#94A3B8]">
                      {n.address} {n.internal ? "(loopback)" : ""}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#94A3B8]">No network interface telemetry.</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
