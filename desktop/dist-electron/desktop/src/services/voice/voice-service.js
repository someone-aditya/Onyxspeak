"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.VoiceService = void 0;
exports.applyDictationUtterance = applyDictationUtterance;
exports.parseVoiceCommand = parseVoiceCommand;
exports.matchesWakeWord = matchesWakeWord;
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const node_util_1 = require("node:util");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
/**
 * Parses continuous dictation speech into formatted text or explicit editing commands.
 */
function applyDictationUtterance(currentText, utteranceRaw) {
    const clean = utteranceRaw.trim();
    const lower = clean.toLowerCase().replace(/[.!?]+$/, "");
    if (lower === "pause dictation" || lower === "pause") {
        return { text: currentText, action: "pause" };
    }
    if (lower === "resume dictation" || lower === "resume") {
        return { text: currentText, action: "resume" };
    }
    if (lower === "stop dictation" || lower === "finish dictation" || lower === "finish") {
        return { text: currentText, action: "finish" };
    }
    if (lower === "copy dictation" || lower === "copy") {
        return { text: currentText, action: "copy" };
    }
    if (lower === "new paragraph" || lower === "next paragraph") {
        const trimmed = currentText.trimEnd();
        return {
            text: trimmed ? `${trimmed}\n\n` : "",
            action: "new-paragraph",
        };
    }
    if (lower === "delete last sentence" || lower === "undo last sentence") {
        const trimmed = currentText.trimEnd();
        const match = trimmed.match(/^(.*?)([^.!?\n]+[.!?]*)$/s);
        const updated = match?.[1]?.trimEnd() ?? "";
        return { text: updated ? `${updated} ` : "", action: "delete-last-sentence" };
    }
    let formatted = clean
        .replace(/\bcomma\b/gi, ",")
        .replace(/\bperiod\b/gi, ".")
        .replace(/\bquestion mark\b/gi, "?")
        .replace(/\bexclamation mark\b/gi, "!");
    if (formatted.length > 0) {
        formatted = formatted.charAt(0).toUpperCase() + formatted.slice(1);
        if (!/[.!?]$/.test(formatted)) {
            formatted += ".";
        }
    }
    const sep = !currentText || currentText.endsWith("\n") || currentText.endsWith(" ") ? "" : " ";
    return {
        text: `${currentText}${sep}${formatted}`,
        action: "append",
    };
}
function parseVoiceCommand(transcript) {
    const lower = transcript.trim().toLowerCase();
    if (lower.includes("stop everything") || lower.includes("emergency stop")) {
        return { kind: "emergency-stop", label: "Emergency Stop all active AI and tasks" };
    }
    if (lower.includes("offline mode")) {
        return { kind: "mode", mode: "offline", label: "Switch AI routing to Offline Mode" };
    }
    if (lower.includes("online mode")) {
        return { kind: "mode", mode: "online", label: "Switch AI routing to Online Mode" };
    }
    if (lower.includes("auto mode")) {
        return { kind: "mode", mode: "auto", label: "Switch AI routing to Auto Mode" };
    }
    const navMap = [
        [["open home", "go home", "show home"], "home", "Home"],
        [["open assistant", "open chat", "talk"], "assistant", "Assistant"],
        [["mission control", "open tasks", "show tasks"], "mission-control", "Mission Control"],
        [["creator studio", "open studio", "writing mode"], "creator-studio", "Creator Studio"],
        [
            ["knowledge library", "open library", "show documents"],
            "knowledge-library",
            "Knowledge Library",
        ],
        [["integrations", "open plugins"], "integrations", "Integrations"],
        [["ai models", "providers", "open models"], "ai-models", "AI Models"],
        [["system monitor", "system info", "system health"], "system-monitor", "System Monitor"],
        [["open settings", "preferences"], "settings", "Settings"],
    ];
    for (const [phrases, section, label] of navMap) {
        if (phrases.some((p) => lower.includes(p))) {
            return { kind: "navigate", section, label: `Navigate to ${label}` };
        }
    }
    if (/^(create|build|make)\s+/i.test(lower)) {
        return { kind: "create-project", prompt: transcript.trim() };
    }
    return { kind: "unknown", transcript: transcript.trim() };
}
function matchesWakeWord(transcript, wakeWord) {
    const cleanWake = wakeWord.trim().toLowerCase();
    if (!cleanWake)
        return { matched: false, remainder: transcript };
    const lower = transcript.toLowerCase();
    const idx = lower.indexOf(cleanWake);
    if (idx === -1)
        return { matched: false, remainder: transcript };
    const remainder = transcript
        .slice(idx + cleanWake.length)
        .replace(/^[,:\s]+/, "")
        .trim();
    return { matched: true, remainder };
}
class VoiceService {
    db;
    activeTtsProcess = null;
    speaking = false;
    micActive = false;
    constructor(db) {
        this.db = db;
    }
    setMicActive(active) {
        this.micActive = active;
    }
    resolveWhisperPaths(settings) {
        const modelsDir = node_path_1.default.join(this.db.dataDir, "models", "whisper");
        const binCandidates = [
            settings.whisperBinaryPath,
            node_path_1.default.join(modelsDir, process.platform === "win32" ? "whisper-cli.exe" : "whisper-cli"),
            "whisper-cli",
            "whisper-cpp",
        ].filter(Boolean);
        let binary = null;
        for (const candidate of binCandidates) {
            if (node_path_1.default.isAbsolute(candidate) && node_fs_1.default.existsSync(candidate)) {
                binary = candidate;
                break;
            }
        }
        let model = null;
        if (settings.whisperModelPath && node_fs_1.default.existsSync(settings.whisperModelPath)) {
            model = settings.whisperModelPath;
        }
        else if (node_fs_1.default.existsSync(modelsDir)) {
            const ggml = node_fs_1.default.readdirSync(modelsDir).find((f) => f.endsWith(".bin"));
            if (ggml)
                model = node_path_1.default.join(modelsDir, ggml);
        }
        return { binary, model };
    }
    async getStatus() {
        const snap = this.db.getSnapshot();
        const micPerm = snap.permissions.find((p) => p.key === "microphone")?.enabled
            ? "granted"
            : "prompt";
        const { binary, model } = this.resolveWhisperPaths(snap.settings.voice);
        let binaryOnPath = Boolean(binary);
        if (!binaryOnPath) {
            const cmd = process.platform === "win32" ? "where" : "which";
            for (const name of ["whisper-cli", "whisper-cpp"]) {
                try {
                    await execFileAsync(cmd, [name], { timeout: 1000 });
                    binaryOnPath = true;
                    break;
                }
                catch {
                    // continue
                }
            }
        }
        const sttAvailable = binaryOnPath && Boolean(model);
        let sttMissingReason = null;
        if (!binaryOnPath) {
            sttMissingReason =
                "Local speech-to-text requires whisper.cpp (`whisper-cli`) configured in Voice Settings. Chromium Web Speech API is not relied upon inside Electron.";
        }
        else if (!model) {
            sttMissingReason = `whisper-cli was detected, but no GGML model (.bin) was found in ${node_path_1.default.join(this.db.dataDir, "models", "whisper")}.`;
        }
        let ttsAvailable = false;
        let ttsEngineName = "Unavailable";
        if (process.platform === "darwin") {
            ttsAvailable = true;
            ttsEngineName = "macOS Speech (say)";
        }
        else if (process.platform === "win32") {
            ttsAvailable = true;
            ttsEngineName = "Windows SAPI (System.Speech)";
        }
        else {
            try {
                await execFileAsync("which", ["espeak-ng"], { timeout: 1000 });
                ttsAvailable = true;
                ttsEngineName = "espeak-ng";
            }
            catch {
                ttsAvailable = false;
                ttsEngineName = "Browser/OS Speech Synthesis";
            }
        }
        return {
            micPermission: micPerm,
            micActive: this.micActive,
            speaking: this.speaking,
            sttAvailable,
            sttEngineName: sttAvailable ? "whisper.cpp (Local)" : "Not installed",
            sttMissingReason,
            ttsAvailable,
            ttsEngineName,
            wakeWordActive: snap.settings.voice.wakeWordEnabled && this.micActive,
        };
    }
    async transcribeAudioBuffer(wavBytes) {
        const snap = this.db.getSnapshot();
        const { binary, model } = this.resolveWhisperPaths(snap.settings.voice);
        const exe = binary ?? "whisper-cli";
        if (!model) {
            throw new Error(`No local Whisper GGML model configured. Place a ggml-*.bin model in ${node_path_1.default.join(this.db.dataDir, "models", "whisper")} or set its path in Settings → Voice.`);
        }
        const tmpWav = node_path_1.default.join(node_os_1.default.tmpdir(), `onyx-stt-${Date.now()}.wav`);
        node_fs_1.default.writeFileSync(tmpWav, Buffer.from(wavBytes));
        try {
            const { stdout } = await execFileAsync(exe, ["-m", model, "-f", tmpWav, "-nt"], {
                timeout: 20000,
            });
            return stdout.trim();
        }
        finally {
            node_fs_1.default.rmSync(tmpWav, { force: true });
        }
    }
    async speak(text) {
        this.stopSpeaking();
        const clean = text.replace(/[*_`#]/g, "").trim();
        if (!clean)
            return;
        const rate = this.db.getSnapshot().settings.voice.ttsRate;
        this.speaking = true;
        return new Promise((resolve) => {
            let proc = null;
            if (process.platform === "darwin") {
                const wpm = Math.round(175 * rate);
                proc = (0, node_child_process_1.spawn)("say", ["-r", String(wpm), clean]);
            }
            else if (process.platform === "win32") {
                const sapiRate = Math.max(-10, Math.min(10, Math.round((rate - 1) * 5)));
                const ps = `Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate=${sapiRate}; $s.Speak([Console]::In.ReadToEnd())`;
                proc = (0, node_child_process_1.spawn)("powershell", ["-NoProfile", "-Command", ps]);
                proc.stdin?.write(clean);
                proc.stdin?.end();
            }
            else {
                proc = (0, node_child_process_1.spawn)("espeak-ng", ["-s", String(Math.round(165 * rate)), clean]);
            }
            this.activeTtsProcess = proc;
            proc.on("close", () => {
                if (this.activeTtsProcess === proc) {
                    this.activeTtsProcess = null;
                    this.speaking = false;
                }
                resolve();
            });
            proc.on("error", () => {
                if (this.activeTtsProcess === proc) {
                    this.activeTtsProcess = null;
                    this.speaking = false;
                }
                resolve();
            });
        });
    }
    stopSpeaking() {
        const wasSpeaking = this.speaking || Boolean(this.activeTtsProcess);
        if (this.activeTtsProcess) {
            this.activeTtsProcess.kill("SIGTERM");
            this.activeTtsProcess = null;
        }
        this.speaking = false;
        return wasSpeaking;
    }
}
exports.VoiceService = VoiceService;
