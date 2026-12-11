import fs from "node:fs";
import os from "node:os";
import type { SystemMetrics } from "../../../shared/types";

interface CpuTimesSnapshot {
  idle: number;
  total: number;
}

function readCpuSnapshot(): CpuTimesSnapshot {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }
  return { idle, total };
}

export class SystemMonitorService {
  private lastCpu: CpuTimesSnapshot | null = null;

  sample(dataDir: string): SystemMetrics {
    const currentCpu = readCpuSnapshot();
    let cpuUsagePercent: number | null = null;

    if (this.lastCpu) {
      const idleDelta = currentCpu.idle - this.lastCpu.idle;
      const totalDelta = currentCpu.total - this.lastCpu.total;
      if (totalDelta > 0) {
        cpuUsagePercent = Math.max(
          0,
          Math.min(100, Number((((totalDelta - idleDelta) / totalDelta) * 100).toFixed(1))),
        );
      }
    }
    this.lastCpu = currentCpu;

    const cpus = os.cpus();
    const ramTotalBytes = os.totalmem();
    const ramFreeBytes = os.freemem();
    const ramUsedBytes = Math.max(0, ramTotalBytes - ramFreeBytes);
    const ramUsagePercent =
      ramTotalBytes > 0 ? Number(((ramUsedBytes / ramTotalBytes) * 100).toFixed(1)) : 0;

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

    const interfaces: SystemMetrics["networkInterfaces"] = [];
    const netMap = os.networkInterfaces();
    for (const [name, addrs] of Object.entries(netMap)) {
      for (const addr of addrs ?? []) {
        if (addr.family === "IPv4") {
          interfaces.push({ name, address: addr.address, internal: addr.internal });
        }
      }
    }

    return {
      timestamp: new Date().toISOString(),
      platform: process.platform,
      arch: process.arch,
      hostname: os.hostname(),
      uptimeSeconds: Math.floor(os.uptime()),
      cpuModel: cpus[0]?.model ?? null,
      cpuCores: cpus.length,
      cpuUsagePercent,
      ramTotalBytes,
      ramUsedBytes,
      ramUsagePercent,
      storageTotalBytes,
      storageFreeBytes,
      networkInterfaces: interfaces,
      processMemoryRssBytes: process.memoryUsage().rss,
      electronVersion: process.versions["electron"] ?? null,
      nodeVersion: process.version,
    };
  }
}
