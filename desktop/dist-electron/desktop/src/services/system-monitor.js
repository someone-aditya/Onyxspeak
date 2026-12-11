"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SystemMonitorService = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
function readCpuSnapshot() {
    const cpus = node_os_1.default.cpus();
    let idle = 0;
    let total = 0;
    for (const cpu of cpus) {
        idle += cpu.times.idle;
        total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
    }
    return { idle, total };
}
class SystemMonitorService {
    lastCpu = null;
    sample(dataDir) {
        const currentCpu = readCpuSnapshot();
        let cpuUsagePercent = null;
        if (this.lastCpu) {
            const idleDelta = currentCpu.idle - this.lastCpu.idle;
            const totalDelta = currentCpu.total - this.lastCpu.total;
            if (totalDelta > 0) {
                cpuUsagePercent = Math.max(0, Math.min(100, Number((((totalDelta - idleDelta) / totalDelta) * 100).toFixed(1))));
            }
        }
        this.lastCpu = currentCpu;
        const cpus = node_os_1.default.cpus();
        const ramTotalBytes = node_os_1.default.totalmem();
        const ramFreeBytes = node_os_1.default.freemem();
        const ramUsedBytes = Math.max(0, ramTotalBytes - ramFreeBytes);
        const ramUsagePercent = ramTotalBytes > 0 ? Number(((ramUsedBytes / ramTotalBytes) * 100).toFixed(1)) : 0;
        let storageTotalBytes = null;
        let storageFreeBytes = null;
        try {
            const stats = node_fs_1.default.statfsSync(dataDir);
            storageTotalBytes = stats.blocks * stats.bsize;
            storageFreeBytes = stats.bavail * stats.bsize;
        }
        catch {
            storageTotalBytes = null;
            storageFreeBytes = null;
        }
        const interfaces = [];
        const netMap = node_os_1.default.networkInterfaces();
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
            hostname: node_os_1.default.hostname(),
            uptimeSeconds: Math.floor(node_os_1.default.uptime()),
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
exports.SystemMonitorService = SystemMonitorService;
