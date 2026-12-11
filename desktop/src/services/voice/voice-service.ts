import { execFile, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type {
  NavSectionId,
  OperatingMode,
  VoiceEngineStatus,
  VoiceSettings,
} from "../../../../shared/types";
import type { LocalDatabase } from "../../database/store";

const execFileAsync = promisify(execFile);

export interface DictationUpdate {
  text: string;
  action:
    "append" | "new-paragraph" | "delete-last-sentence" | "pause" | "resume" | "finish" | "copy";
}

/**
 * Parses continuous dictation speech into formatted text or explicit editing commands.
 */
export function applyDictationUtterance(
  currentText: string,
  utteranceRaw: string,
): DictationUpdate {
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

export type ParsedVoiceCommand =
  | { kind: "navigate"; section: NavSectionId; label: string }
  | { kind: "mode"; mode: OperatingMode; label: string }
  | { kind: "emergency-stop"; label: string }
  | { kind: "show-system"; label: string }
  | { kind: "create-project"; prompt: string }
  | { kind: "unknown"; transcript: string };

export function parseVoiceCommand(transcript: string): ParsedVoiceCommand {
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

  const navMap: Array<[string[], NavSectionId, string]> = [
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

export function matchesWakeWord(
  transcript: string,
  wakeWord: string,
): { matched: boolean; remainder: string } {
  const cleanWake = wakeWord.trim().toLowerCase();
  if (!cleanWake) return { matched: false, remainder: transcript };
  const lower = transcript.toLowerCase();
  const idx = lower.indexOf(cleanWake);
  if (idx === -1) return { matched: false, remainder: transcript };
  const remainder = transcript
    .slice(idx + cleanWake.length)
    .replace(/^[,:\s]+/, "")
    .trim();
  return { matched: true, remainder };
}

export class VoiceService {
  private readonly db: LocalDatabase;
  private activeTtsProcess: ChildProcess | null = null;
  private speaking = false;
  private micActive = false;

  constructor(db: LocalDatabase) {
    this.db = db;
  }

  setMicActive(active: boolean): void {
    this.micActive = active;
  }

  private resolveWhisperPaths(settings: VoiceSettings): {
    binary: string | null;
    model: string | null;
  } {
    const modelsDir = path.join(this.db.dataDir, "models", "whisper");
    const binCandidates = [
      settings.whisperBinaryPath,
      path.join(modelsDir, process.platform === "win32" ? "whisper-cli.exe" : "whisper-cli"),
      "whisper-cli",
      "whisper-cpp",
    ].filter(Boolean);

    let binary: string | null = null;
    for (const candidate of binCandidates) {
      if (path.isAbsolute(candidate) && fs.existsSync(candidate)) {
        binary = candidate;
        break;
      }
    }

    let model: string | null = null;
    if (settings.whisperModelPath && fs.existsSync(settings.whisperModelPath)) {
      model = settings.whisperModelPath;
    } else if (fs.existsSync(modelsDir)) {
      const ggml = fs.readdirSync(modelsDir).find((f) => f.endsWith(".bin"));
      if (ggml) model = path.join(modelsDir, ggml);
    }

    return { binary, model };
  }

  async getStatus(): Promise<VoiceEngineStatus> {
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
        } catch {
          // continue
        }
      }
    }

    const sttAvailable = binaryOnPath && Boolean(model);
    let sttMissingReason: string | null = null;
    if (!binaryOnPath) {
      sttMissingReason =
        "Local speech-to-text requires whisper.cpp (`whisper-cli`) configured in Voice Settings. Chromium Web Speech API is not relied upon inside Electron.";
    } else if (!model) {
      sttMissingReason = `whisper-cli was detected, but no GGML model (.bin) was found in ${path.join(this.db.dataDir, "models", "whisper")}.`;
    }

    let ttsAvailable = false;
    let ttsEngineName = "Unavailable";
    if (process.platform === "darwin") {
      ttsAvailable = true;
      ttsEngineName = "macOS Speech (say)";
    } else if (process.platform === "win32") {
      ttsAvailable = true;
      ttsEngineName = "Windows SAPI (System.Speech)";
    } else {
      try {
        await execFileAsync("which", ["espeak-ng"], { timeout: 1000 });
        ttsAvailable = true;
        ttsEngineName = "espeak-ng";
      } catch {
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

  async transcribeAudioBuffer(wavBytes: Uint8Array): Promise<string> {
    const snap = this.db.getSnapshot();
    const { binary, model } = this.resolveWhisperPaths(snap.settings.voice);
    const exe = binary ?? "whisper-cli";
    if (!model) {
      throw new Error(
        `No local Whisper GGML model configured. Place a ggml-*.bin model in ${path.join(this.db.dataDir, "models", "whisper")} or set its path in Settings → Voice.`,
      );
    }

    const tmpWav = path.join(os.tmpdir(), `onyx-stt-${Date.now()}.wav`);
    fs.writeFileSync(tmpWav, Buffer.from(wavBytes));
    try {
      const { stdout } = await execFileAsync(exe, ["-m", model, "-f", tmpWav, "-nt"], {
        timeout: 20000,
      });
      return stdout.trim();
    } finally {
      fs.rmSync(tmpWav, { force: true });
    }
  }

  async speak(text: string): Promise<void> {
    this.stopSpeaking();
    const clean = text.replace(/[*_`#]/g, "").trim();
    if (!clean) return;

    const rate = this.db.getSnapshot().settings.voice.ttsRate;
    this.speaking = true;

    return new Promise((resolve) => {
      let proc: ChildProcess | null = null;
      if (process.platform === "darwin") {
        const wpm = Math.round(175 * rate);
        proc = spawn("say", ["-r", String(wpm), clean]);
      } else if (process.platform === "win32") {
        const sapiRate = Math.max(-10, Math.min(10, Math.round((rate - 1) * 5)));
        const ps = `Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate=${sapiRate}; $s.Speak([Console]::In.ReadToEnd())`;
        proc = spawn("powershell", ["-NoProfile", "-Command", ps]);
        proc.stdin?.write(clean);
        proc.stdin?.end();
      } else {
        proc = spawn("espeak-ng", ["-s", String(Math.round(165 * rate)), clean]);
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

  stopSpeaking(): boolean {
    const wasSpeaking = this.speaking || Boolean(this.activeTtsProcess);
    if (this.activeTtsProcess) {
      this.activeTtsProcess.kill("SIGTERM");
      this.activeTtsProcess = null;
    }
    this.speaking = false;
    return wasSpeaking;
  }
}
