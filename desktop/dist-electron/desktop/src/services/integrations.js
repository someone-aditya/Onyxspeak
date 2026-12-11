"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntegrationsService = void 0;
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_util_1 = require("node:util");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
async function checkBinary(executableHint) {
    if (!executableHint)
        return false;
    const cmd = process.platform === "win32" ? "where" : "which";
    try {
        await execFileAsync(cmd, [executableHint], { timeout: 1200 });
        return true;
    }
    catch {
        if (process.platform === "darwin") {
            const macApps = {
                code: "/Applications/Visual Studio Code.app",
                firefox: "/Applications/Firefox.app",
                chrome: "/Applications/Google Chrome.app",
                spotify: "/Applications/Spotify.app",
            };
            const candidate = macApps[executableHint];
            if (candidate && node_fs_1.default.existsSync(candidate))
                return true;
        }
        return false;
    }
}
class IntegrationsService {
    db;
    constructor(db) {
        this.db = db;
    }
    async detectAll() {
        const snap = this.db.getSnapshot();
        const results = await Promise.all(snap.integrations.map(async (item) => {
            const installed = item.id === "explorer" ||
                (item.id === "notepad" &&
                    (process.platform === "win32" || process.platform === "darwin")) ||
                (await checkBinary(item.executableHint));
            return {
                ...item,
                installed,
                status: installed
                    ? item.enabled
                        ? "connected"
                        : "available"
                    : "not-detected",
                lastCheckedAt: new Date().toISOString(),
            };
        }));
        this.db.update((draft) => {
            draft.integrations = results;
        });
        return results;
    }
    toggleEnabled(id, enabled) {
        const updated = this.db.update((draft) => {
            const target = draft.integrations.find((i) => i.id === id);
            if (!target)
                return;
            target.enabled = enabled;
            target.status = target.installed ? (enabled ? "connected" : "available") : "not-detected";
        });
        return updated.integrations;
    }
    launchApp(id, args = []) {
        const snap = this.db.getSnapshot();
        const plugin = snap.integrations.find((i) => i.id === id);
        if (!plugin)
            return { ok: false, message: "Integration not found." };
        if (!plugin.enabled)
            return { ok: false, message: `${plugin.name} is disabled in Integrations.` };
        if (!plugin.installed)
            return { ok: false, message: `${plugin.name} is not installed/detected.` };
        const inputPerm = snap.permissions.find((p) => p.key === "input");
        const filesPerm = snap.permissions.find((p) => p.key === "files");
        if (plugin.permissions.includes("input") && !inputPerm?.enabled) {
            this.db.appendAudit({
                actor: "Integrations",
                action: `launch_${id}`,
                target: args.join(" ") || plugin.executableHint,
                approved: false,
                result: "denied",
                detail: "Application Automation permission is disabled.",
            });
            return {
                ok: false,
                message: "Permission denied: enable Application Automation in Permissions.",
            };
        }
        if (plugin.permissions.includes("files") && !filesPerm?.enabled) {
            return { ok: false, message: "Permission denied: enable File Operations in Permissions." };
        }
        try {
            const child = (0, node_child_process_1.spawn)(plugin.executableHint, args, {
                detached: true,
                stdio: "ignore",
            });
            child.unref();
            this.db.appendAudit({
                actor: "Integrations",
                action: `launch_${id}`,
                target: node_path_1.default.resolve(args[0] ?? ".") || plugin.executableHint,
                approved: true,
                result: "success",
            });
            return { ok: true, message: `Launched ${plugin.name}.` };
        }
        catch (err) {
            return {
                ok: false,
                message: err instanceof Error ? err.message : `Failed to launch ${plugin.name}.`,
            };
        }
    }
}
exports.IntegrationsService = IntegrationsService;
