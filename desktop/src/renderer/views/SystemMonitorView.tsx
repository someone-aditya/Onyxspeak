import {
  Activity,
  Cpu,
  HardDrive,
  MemoryStick,
  Mic,
  Network,
  RefreshCw,
  Server,
} from "lucide-react";
import type { SystemMetrics, VoiceEngineStatus } from "../../../../shared/types";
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

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#E2E8F0]">System Monitor</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Live hardware telemetry, voice engine diagnostics, and AI runtime availability.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefreshMetrics()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#262A33] bg-[#0F1014] px-3 py-1.5 text-xs text-[#E2E8F0] hover:border-[#38BDF8]/60"
        >
          <RefreshCw className="size-3.5" />
          Sample Now
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>CPU Usage</span>
            <Cpu className="size-4 text-[#38BDF8]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#E2E8F0]">
            {metrics?.cpuUsagePercent !== null && metrics?.cpuUsagePercent !== undefined
              ? `${metrics.cpuUsagePercent}%`
              : "Sampling…"}
          </div>
          <div
            className="mt-1 truncate text-xs text-[#64748B]"
            title={metrics?.cpuModel ?? undefined}
          >
            {metrics ? `${metrics.cpuCores} cores · ${metrics.cpuModel ?? "CPU"}` : "Unavailable"}
          </div>
        </div>

        <div className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Memory (RAM)</span>
            <MemoryStick className="size-4 text-[#38BDF8]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#E2E8F0]">
            {metrics ? `${metrics.ramUsagePercent}%` : "Unavailable"}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">
            {metrics
              ? `${formatBytes(metrics.ramUsedBytes)} / ${formatBytes(metrics.ramTotalBytes)}`
              : "Unavailable"}
          </div>
        </div>

        <div className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Storage Free</span>
            <HardDrive className="size-4 text-[#38BDF8]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#E2E8F0]">
            {formatBytes(metrics?.storageFreeBytes)}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">
            Total: {formatBytes(metrics?.storageTotalBytes)}
          </div>
        </div>

        <div className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Process RSS & Uptime</span>
            <Activity className="size-4 text-[#38BDF8]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#E2E8F0]">
            {formatBytes(metrics?.processMemoryRssBytes)}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">
            OS uptime: {formatUptime(metrics?.uptimeSeconds)}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#E2E8F0]">
            <Server className="size-4 text-[#38BDF8]" />
            Provider & Task Health
          </h2>
          <div className="space-y-2 text-xs">
            {providerList.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2"
              >
                <span className="font-medium text-[#E2E8F0]">{p.name}</span>
                <span className="font-mono text-[#94A3B8]">{p.status}</span>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-[#262A33] bg-[#060709] p-3 text-xs text-[#94A3B8]">
            Active running Mission Control tasks:{" "}
            <strong className="text-[#E2E8F0]">{runningTasks.length}</strong>
          </div>
        </section>

        <section className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#E2E8F0]">
            <Mic className="size-4 text-[#38BDF8]" />
            Voice Engine & Network
          </h2>
          {voiceStatus ? (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2">
                <span className="text-[#94A3B8]">Local STT ({voiceStatus.sttEngineName})</span>
                <span className={voiceStatus.sttAvailable ? "text-emerald-300" : "text-amber-300"}>
                  {voiceStatus.sttAvailable
                    ? "Ready"
                    : voiceStatus.sttMissingReason || "Unavailable"}
                </span>
              </div>
              <div className="flex justify-between rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2">
                <span className="text-[#94A3B8]">OS TTS ({voiceStatus.ttsEngineName})</span>
                <span className={voiceStatus.ttsAvailable ? "text-emerald-300" : "text-amber-300"}>
                  {voiceStatus.ttsAvailable ? "Available" : "Unavailable"}
                </span>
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
                    className="flex justify-between rounded border border-[#262A33] bg-[#060709] px-2.5 py-1.5 font-mono text-[11px]"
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
        </section>
      </div>
    </div>
  );
}
