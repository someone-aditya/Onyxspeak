import { execFile, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { VoiceEngineStatus, VoiceSettings } from "../../../../shared/types";
import type { LocalDatabase } from "../../database/store";

export {
  applyDictationUtterance,
  matchesWakeWord,
  parseVoiceCommand,
  type DictationUpdate,
  type ParsedVoiceCommand,
} from "../../../../shared/voice-commands";

const execFileAsync = promisify(execFile);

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
