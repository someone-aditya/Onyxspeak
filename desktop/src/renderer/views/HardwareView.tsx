import { useEffect, useState } from "react";
import { Cpu, HardDrive, RefreshCw } from "lucide-react";
import type { HardwareProfile, ModelCompatibilityEstimate } from "../../../../shared/types";
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  PageHeader,
  StatusTag,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

export function HardwareView({
  state,
  onRefreshState,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const [profile, setProfile] = useState<HardwareProfile | null>(state.lastHardwareProfile);
  const [compat, setCompat] = useState<ModelCompatibilityEstimate[]>([]);
  const [loading, setLoading] = useState(false);

  const runProbe = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const [hwRes, compatRes] = await Promise.all([
        getBridge().hardwareInspect(),
        getBridge().hardwareCompatibility(forceRefresh),
      ]);
      const typedHw = hwRes as { profile: HardwareProfile; state: DesktopAppState };
      const typedCompat = compatRes as {
        profile: HardwareProfile;
        estimates: ModelCompatibilityEstimate[];
      };
      setProfile(typedHw.profile);
      setCompat(typedCompat.estimates ?? []);
      onRefreshState(typedHw.state);
      if (forceRefresh) onNotify?.("success", "Hardware compatibility updated");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runProbe(false);
  }, []);

  const tierTone = (tier: ModelCompatibilityEstimate["tier"]) => {
    switch (tier) {
      case "Excellent Fit":
        return "success" as const;
      case "Good Fit":
        return "cyan" as const;
      case "Limited Fit":
        return "warning" as const;
      case "Not Recommended":
        return "error" as const;
      default:
        return "neutral" as const;
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Alpha 10 · Hardware Intelligence"
        title="Host Hardware & Model Fit Inspector"
        description="Measures real CPU, RAM, storage, and best-effort GPU VRAM. Unknown parameter sizes report Insufficient Information honestly."
        actions={
          <Button variant="primary" loading={loading} onClick={() => void runProbe(true)}>
            <RefreshCw className="size-3.5" /> Re-inspect Hardware
          </Button>
        }
      />

      {profile && (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            <Card className="p-4 space-y-1">
              <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                CPU Cores
              </div>
              <div className="font-display text-2xl font-bold text-[#E4E7EC] tabular-nums">
                {profile.cpuCores}
              </div>
              <div className="truncate text-[11px] text-[#94A3B8]">
                {profile.cpuModel || profile.arch}
              </div>
            </Card>

            <Card className="p-4 space-y-1">
              <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                System Memory
              </div>
              <div className="font-display text-2xl font-bold text-[#38BDF8] tabular-nums">
                {(profile.ramTotalBytes / 1024 ** 3).toFixed(1)} GB
              </div>
              <div className="text-[11px] text-[#94A3B8] tabular-nums">
                {(profile.ramFreeBytes / 1024 ** 3).toFixed(1)} GB free
              </div>
            </Card>

            <Card className="p-4 space-y-1">
              <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                Disk Headroom
              </div>
              <div className="font-display text-2xl font-bold text-[#E4E7EC] tabular-nums">
                {profile.storageFreeBytes !== null
                  ? `${(profile.storageFreeBytes / 1024 ** 3).toFixed(1)} GB`
                  : "Unavailable"}
              </div>
              <div className="text-[11px] text-[#94A3B8]">
                {profile.platform} · {profile.osRelease}
              </div>
            </Card>

            <Card className="p-4 space-y-1">
              <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                Detected GPU
              </div>
              <div className="font-display text-base font-bold text-[#E4E7EC] truncate">
                {profile.gpus[0]?.name || "Unavailable"}
              </div>
              <div className="text-[11px] text-[#94A3B8] tabular-nums">
                {profile.gpus[0]?.vramBytes
                  ? `${(profile.gpus[0].vramBytes / 1024 ** 3).toFixed(1)} GB VRAM`
                  : "VRAM unreported"}
              </div>
            </Card>
          </div>

          <InlineAlert tone="info">{profile.gpuDetectionNote}</InlineAlert>
        </>
      )}

      <Card className="p-4 space-y-3">
        <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
          Model Compatibility Matrix ({compat.length})
        </h2>
        {compat.length === 0 ? (
          <EmptyState
            icon={<Cpu className="size-5" />}
            title="No cached models to evaluate"
            description="Open Model Hub to probe Ollama/LM Studio or refresh configured provider catalogs."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#262A33] font-mono text-[10px] text-[#94A3B8] uppercase">
                  <th className="py-2 pr-4">Model</th>
                  <th className="py-2 pr-4">Execution</th>
                  <th className="py-2 pr-4">Est. RAM / VRAM</th>
                  <th className="py-2 pr-4">Compatibility Tier</th>
                  <th className="py-2">Assessment</th>
                </tr>
              </thead>
              <tbody>
                {compat.map((item) => (
                  <tr
                    key={`${item.providerId}:${item.modelId}`}
                    className="border-b border-[#262A33]/60 text-[#E2E8F0]"
                  >
                    <td className="py-2 pr-4 font-mono">
                      {item.providerId}/{item.modelId}
                    </td>
                    <td className="py-2 pr-4">{item.localExecution ? "Local" : "Cloud"}</td>
                    <td className="py-2 pr-4 font-mono tabular-nums">
                      {item.estimatedRamGb !== null
                        ? `${item.estimatedRamGb} GB${item.estimatedVramGb ? ` / ${item.estimatedVramGb} GB` : ""}`
                        : "—"}
                    </td>
                    <td className="py-2 pr-4">
                      <StatusTag tone={tierTone(item.tier)}>{item.tier}</StatusTag>
                    </td>
                    <td className="py-2 text-[#94A3B8]">{item.reason}</td>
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
