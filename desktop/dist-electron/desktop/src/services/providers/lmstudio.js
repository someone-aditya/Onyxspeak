"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.detectLmStudioApp = detectLmStudioApp;
exports.probeLmStudioRuntime = probeLmStudioRuntime;
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const node_util_1 = require("node:util");
const openai_compat_1 = require("./openai-compat");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
async function detectLmStudioApp() {
    const cmd = process.platform === "win32" ? "where" : "which";
    try {
        await execFileAsync(cmd, ["lms"], { timeout: 1500 });
        return true;
    }
    catch {
        const home = node_os_1.default.homedir();
        const candidates = process.platform === "win32"
            ? [
                node_path_1.default.join(process.env["LOCALAPPDATA"] ?? "", "Programs", "LM Studio", "LM Studio.exe"),
                node_path_1.default.join(process.env["LOCALAPPDATA"] ?? "", "LM-Studio", "LM Studio.exe"),
            ]
            : process.platform === "darwin"
                ? ["/Applications/LM Studio.app", node_path_1.default.join(home, "Applications", "LM Studio.app")]
                : [node_path_1.default.join(home, ".cache", "lm-studio"), "/opt/LM Studio"];
        return candidates.some((p) => p && node_fs_1.default.existsSync(p));
    }
}
async function probeLmStudioRuntime(endpoint) {
    const base = endpoint.replace(/\/$/, "");
    const installed = await detectLmStudioApp();
    const adapter = new openai_compat_1.OpenAiCompatAdapter("lmstudio");
    const config = {
        id: "lmstudio",
        name: "LM Studio (Local)",
        kind: "local",
        enabled: true,
        endpoint: base,
        hasApiKey: false,
        defaultModel: "",
        lastTestedAt: null,
        status: "offline",
        statusMessage: "",
    };
    try {
        const models = await adapter.listModels(config, null);
        return {
            providerId: "lmstudio",
            installed: installed || true,
            running: true,
            connected: true,
            modelReady: models.length > 0,
            endpoint: base,
            version: null,
            models,
            error: models.length === 0
                ? "LM Studio local server is running, but no model is loaded yet."
                : null,
            downloadUrl: "https://lmstudio.ai/",
        };
    }
    catch (err) {
        return {
            providerId: "lmstudio",
            installed,
            running: false,
            connected: false,
            modelReady: false,
            endpoint: base,
            version: null,
            models: [],
            error: err instanceof Error ? err.message : "LM Studio local server is not running.",
            downloadUrl: "https://lmstudio.ai/",
        };
    }
}
