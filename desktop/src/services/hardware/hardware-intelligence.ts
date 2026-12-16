import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { promisify } from "node:util";
import type {
  GpuAdapterInfo,
  HardwareProfile,
  ModelCompatibilityEstimate,
  ModelCompatibilityTier,
  ModelInfo,
  ProviderId,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import type { LocalDatabase } from "../../database/store";
import { isCloudProvider } from "../../../../shared/mode-router";
import { estimateHardwareFromModelId } from "../providers/model-metadata";
import { OLLAMA_OFFICIAL_CATALOG } from "../providers/ollama";

const execFileAsync = promisify(execFile);

function gb(bytes: number): number {
  return Number((bytes / 1024 ** 3).toFixed(2));
}

async function detectGpusBestEffort(): Promise<{
  gpus: GpuAdapterInfo[];
  note: string;
}> {
  // 1. Try NVIDIA SMI first across platforms
  try {
    const { stdout } = await execFileAsync(
      "nvidia-smi",
      ["--query-gpu=name,memory.total,driver_version", "--format=csv,noheader,nounits"],
      { timeout: 1600 },
    );
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      const gpus: GpuAdapterInfo[] = lines.map((line) => {
        const [nameRaw, memRaw, driverRaw] = line.split(",").map((s) => s.trim());
        const memMib = Number.parseFloat(memRaw ?? "");
        return {
          name: nameRaw || "NVIDIA GPU",
          vendor: "NVIDIA",
          vramBytes:
            Number.isFinite(memMib) && memMib > 0 ? Math.round(memMib * 1024 * 1024) : null,
          driverVersion: driverRaw || null,
          detectionMethod: "nvidia-smi",
        };
      });
      return { gpus, note: "Detected via nvidia-smi." };
    }
  } catch {
    // fallback to OS native probes
  }

  // 2. Windows CIM probe
  if (process.platform === "win32") {
    try {
      const { stdout } = await execFileAsync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          "Get-CimInstance Win32_VideoController | Select-Object Name,AdapterCompatibility,AdapterRAM,DriverVersion | ConvertTo-Json -Compress",
        ],
        { timeout: 2200 },
      );
      const raw = stdout.trim();
      if (raw) {
        const parsed = JSON.parse(raw) as
          | {
              Name?: string;
              AdapterCompatibility?: string;
              AdapterRAM?: number;
              DriverVersion?: string;
            }
          | Array<{
              Name?: string;
              AdapterCompatibility?: string;
              AdapterRAM?: number;
              DriverVersion?: string;
            }>;
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        const gpus = arr
          .filter((item) => Boolean(item?.Name))
          .map((item) => ({
            name: String(item.Name),
            vendor: String(item.AdapterCompatibility || "Unknown"),
            vramBytes:
              typeof item.AdapterRAM === "number" && item.AdapterRAM > 0 ? item.AdapterRAM : null,
            driverVersion: item.DriverVersion ? String(item.DriverVersion) : null,
            detectionMethod: "Win32_VideoController",
          }));
        if (gpus.length > 0) {
          return { gpus, note: "Detected via Windows CIM VideoController." };
        }
      }
    } catch {
      // ignore unavailable powershell
    }
  }

  // 3. macOS system_profiler
  if (process.platform === "darwin") {
    try {
      const { stdout } = await execFileAsync("system_profiler", ["SPDisplaysDataType", "-json"], {
        timeout: 2000,
      });
      const parsed = JSON.parse(stdout) as {
        SPDisplaysDataType?: Array<Record<string, unknown>>;
      };
      const items = parsed.SPDisplaysDataType ?? [];
      const gpus: GpuAdapterInfo[] = items.map((item) => {
        const name = String(item["sppci_model"] ?? item["_name"] ?? "Apple Display Adapter");
        const vendor = String(item["spdisplays_vendor"] ?? "Apple");
        const vramStr = String(item["spdisplays_vram"] ?? "");
        const matchGb = vramStr.match(/([\d.]+)\s*GB/i);
        const matchMb = vramStr.match(/([\d.]+)\s*MB/i);
        const vramBytes = matchGb
          ? Math.round(Number.parseFloat(matchGb[1]!) * 1024 ** 3)
          : matchMb
            ? Math.round(Number.parseFloat(matchMb[1]!) * 1024 ** 2)
            : null;
        return {
          name,
          vendor,
          vramBytes,
          driverVersion: item["spdisplays_metal"] ? String(item["spdisplays_metal"]) : null,
          detectionMethod: "system_profiler",
        };
      });
      if (gpus.length > 0) {
        return {
          gpus,
          note: "Detected via macOS system_profiler (Apple Silicon uses unified system RAM).",
        };
      }
    } catch {
      // ignore
    }
  }

  // 4. Linux lspci fallback (no VRAM guessing)
  if (process.platform === "linux") {
    try {
      const { stdout } = await execFileAsync("lspci", [], { timeout: 1500 });
      const lines = stdout
        .split(/\r?\n/)
        .filter((l) => /(VGA compatible controller|3D controller|Display controller)/i.test(l));
      if (lines.length > 0) {
        const gpus: GpuAdapterInfo[] = lines.map((line) => {
          const desc = line.replace(/^[^:]+:\s*/, "").trim();
          const vendor = /nvidia/i.test(desc)
            ? "NVIDIA"
            : /amd|ati|radeon/i.test(desc)
              ? "AMD"
              : /intel/i.test(desc)
                ? "Intel"
                : "Unknown";
          return {
            name: desc,
            vendor,
            vramBytes: null,
            driverVersion: null,
            detectionMethod: "lspci (VRAM unreported)",
          };
        });
        return {
          gpus,
          note: "Detected GPU controller via lspci; exact dedicated VRAM was not reported by the driver.",
        };
      }
    } catch {
      // ignore missing lspci in containers
    }
  }

  return {
    gpus: [],
    note: "No GPU adapter reported by OS tools (or running in a virtualized/headless environment). Local inference estimates will use system RAM.",
  };
}

export class HardwareIntelligenceService {
  private readonly db: LocalDatabase;
  private readonly core: OnyxCore;

  constructor(db: LocalDatabase, core: OnyxCore) {
    this.db = db;
    this.core = core;
    this.core.modules.register({
      id: "hardware-intelligence",
      name: "HardwareIntelligenceService",
      version: "1.0.0-beta.1",
      status: "ready",
      detail:
        "Host CPU, RAM, storage, best-effort GPU profiling, and local model compatibility scoring",
      capabilities: [
        "host-hardware-probe",
        "gpu-vram-best-effort",
        "model-compatibility-tiers",
        "router-hardware-hints",
      ],
    });
  }

  getLastProfile(): HardwareProfile | null {
    return this.db.getSnapshot().lastHardwareProfile;
  }

  private sampleSyncFallback(dataDir: string): HardwareProfile {
    let storageTotalBytes: number | null = null;
    let storageFreeBytes: number | null = null;
    try {
      const stats = fs.statfsSync(dataDir);
      storageTotalBytes = stats.blocks * stats.bsize;
      storageFreeBytes = stats.bavail * stats.bsize;
    } catch {
      storageTotalBytes = null;
      storageFreeBytes = null;
    }

    const cpus = os.cpus();
    return {
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
      cpuModel: cpus[0]?.model ?? null,
      cpuCores: cpus.length,
      ramTotalBytes: os.totalmem(),
      ramFreeBytes: os.freemem(),
      storageTotalBytes,
      storageFreeBytes,
      gpus: [],
      gpuDetectionNote: "GPU probe pending; run Refresh Hardware Inspection for adapter details.",
      sampledAt: new Date().toISOString(),
    };
  }

  async inspectHardware(dataDir = this.db.dataDir): Promise<HardwareProfile> {
    const base = this.sampleSyncFallback(dataDir);
    const gpuProbe = await detectGpusBestEffort();
    const profile: HardwareProfile = {
      ...base,
      gpus: gpuProbe.gpus,
      gpuDetectionNote: gpuProbe.note,
      sampledAt: new Date().toISOString(),
    };

    this.db.update((draft) => {
      draft.lastHardwareProfile = profile;
    });
    return profile;
  }

  evaluateModelCompatibility(
    model: ModelInfo,
    profile: HardwareProfile,
  ): ModelCompatibilityEstimate {
    const totalRamGb = gb(profile.ramTotalBytes);
    const vramSumBytes = profile.gpus.reduce((acc, g) => acc + (g.vramBytes ?? 0), 0);
    const availableVramGb = vramSumBytes > 0 ? gb(vramSumBytes) : null;

    if (isCloudProvider(model.providerId)) {
      return {
        modelId: model.id,
        providerId: model.providerId,
        tier: "Good Fit",
        estimatedRamGb: null,
        estimatedVramGb: null,
        availableRamGb: totalRamGb,
        availableVramGb,
        reason:
          "Cloud-hosted model executes remotely; local RAM/VRAM limits do not constrain inference.",
        localExecution: false,
      };
    }

    const est = model.hardwareEstimate ?? estimateHardwareFromModelId(model.id);
    const neededGb = est.estimatedRamGb;
    if (neededGb === null || !Number.isFinite(neededGb) || totalRamGb <= 0) {
      return {
        modelId: model.id,
        providerId: model.providerId,
        tier: "Insufficient Information",
        estimatedRamGb: neededGb,
        estimatedVramGb: neededGb,
        availableRamGb: totalRamGb,
        availableVramGb,
        reason:
          est.note ||
          "Model parameter count or quantization metadata is unavailable to reliably size memory fit.",
        localExecution: true,
      };
    }

    let tier: ModelCompatibilityTier;
    let reason: string;

    if (availableVramGb !== null && neededGb <= availableVramGb * 0.85) {
      tier = "Excellent Fit";
      reason = `Estimated ~${neededGb} GB footprint fits within ${availableVramGb} GB detected GPU VRAM.`;
    } else if (neededGb <= totalRamGb * 0.52) {
      tier = "Excellent Fit";
      reason = `Estimated ~${neededGb} GB footprint fits comfortably inside ${totalRamGb} GB system RAM.`;
    } else if (neededGb <= totalRamGb * 0.76) {
      tier = "Good Fit";
      reason = `Estimated ~${neededGb} GB footprint runs within ${totalRamGb} GB RAM with moderate headroom.`;
    } else if (neededGb <= totalRamGb * 0.96) {
      tier = "Limited Fit";
      reason = `Estimated ~${neededGb} GB footprint approaches ${totalRamGb} GB RAM limit; expect slower speeds or close heavy apps.`;
    } else {
      tier = "Not Recommended";
      reason = `Estimated ~${neededGb} GB exceeds available ${totalRamGb} GB RAM${availableVramGb ? ` / ${availableVramGb} GB VRAM` : ""}; risk of OOM or heavy swapping.`;
    }

    return {
      modelId: model.id,
      providerId: model.providerId,
      tier,
      estimatedRamGb: neededGb,
      estimatedVramGb: neededGb,
      availableRamGb: totalRamGb,
      availableVramGb,
      reason,
      localExecution: true,
    };
  }

  async listAllCompatibility(forceRefresh = false): Promise<{
    profile: HardwareProfile;
    estimates: ModelCompatibilityEstimate[];
  }> {
    const profile =
      forceRefresh || !this.getLastProfile()
        ? await this.inspectHardware()
        : this.getLastProfile()!;

    const snap = this.db.getSnapshot();
    const seen = new Set<string>();
    const estimates: ModelCompatibilityEstimate[] = [];

    for (const [providerId, list] of Object.entries(snap.cachedModels) as Array<
      [ProviderId, ModelInfo[]]
    >) {
      for (const m of list ?? []) {
        const key = `${providerId}:${m.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        estimates.push(this.evaluateModelCompatibility(m, profile));
      }
    }

    for (const cat of OLLAMA_OFFICIAL_CATALOG) {
      const key = `ollama:${cat.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      estimates.push(
        this.evaluateModelCompatibility(
          {
            id: cat.id,
            name: cat.name,
            providerId: "ollama",
            pricing: "local",
            sizeLabel: cat.estimatedSizeLabel,
            capabilities: {
              text: true,
              vision: cat.capabilities.vision,
              audio: false,
              streaming: true,
              tools: cat.capabilities.tools,
            },
            hardwareEstimate: {
              parameterBillions: Number.parseFloat(cat.parameterSize) || null,
              estimatedRamGb: cat.recommendedRamGb,
              quantization: "Q4",
              note: `Catalog estimate (${cat.estimatedSizeLabel}, ${cat.recommendedRamGb} GB recommended RAM)`,
            },
          },
          profile,
        ),
      );
    }

    return { profile, estimates };
  }

  getHardwareFitsMap(): Record<string, ModelCompatibilityTier> {
    const profile = this.getLastProfile() ?? this.sampleSyncFallback(this.db.dataDir);
    const snap = this.db.getSnapshot();
    const map: Record<string, ModelCompatibilityTier> = {};
    for (const [providerId, list] of Object.entries(snap.cachedModels) as Array<
      [ProviderId, ModelInfo[]]
    >) {
      for (const m of list ?? []) {
        const est = this.evaluateModelCompatibility(m, profile);
        map[`${providerId}:${m.id}`] = est.tier;
      }
    }
    return map;
  }
}
