import { execFile, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { isLoopbackEndpoint } from "../../../../shared/mode-router";
import type {
  SttProviderId,
  VoiceEngineStatus,
  VoiceSettings,
  VoiceTranscriptionResult,
} from "../../../../shared/types";
import type { LocalDatabase } from "../../database/store";
import type { SecretVault } from "../../main/secrets";

export {
  applyDictationUtterance,
  matchesWakeWord,
  parseVoiceCommand,
  type DictationUpdate,
  type ParsedVoiceCommand,
} from "../../../../shared/voice-commands";

const execFileAsync = promisify(execFile);

function scrubSecret(message: string, secret: string | null): string {
  if (!secret) return message;
  return message.split(secret).join("[REDACTED]");
}

function stripWhisperTimestamps(output: string): string {
  return output
    .split(/\r?\n/)
    .map((line) => line.replace(/^\[[\d:.]+\s*-->\s*[\d:.]+\]\s*/, "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}

export class VoiceService {
  private readonly db: LocalDatabase;
  private readonly vault: SecretVault | null;
  private activeTtsProcess: ChildProcess | null = null;
  private speaking = false;
  private micActive = false;
  private windowsSpeechCached: boolean | null = null;
  private whisperPathBinaryCached: string | null | undefined = undefined;

  constructor(db: LocalDatabase, vault?: SecretVault) {
    this.db = db;
    this.vault = vault ?? null;
  }

  setMicActive(active: boolean): void {
    this.micActive = active;
  }

  private resolveWhisperPaths(settings: VoiceSettings): {
    binary: string | null;
    model: string | null;
  } {
    const modelsDir = path.join(this.db.dataDir, "models", "whisper");
    const resourcesWhisperDir = process.resourcesPath
      ? path.join(process.resourcesPath, "whisper")
      : null;
    const localAppData = process.env["LOCALAPPDATA"];
    const exeName = process.platform === "win32" ? "whisper-cli.exe" : "whisper-cli";

    const binCandidates = [
      settings.whisperBinaryPath.trim(),
      path.join(modelsDir, exeName),
      ...(resourcesWhisperDir ? [path.join(resourcesWhisperDir, exeName)] : []),
      ...(localAppData ? [path.join(localAppData, "ONYX", "whisper", exeName)] : []),
    ].filter(Boolean);

    let binary: string | null = null;
    for (const candidate of binCandidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        binary = candidate;
        break;
      }
    }

    const modelDirs = [modelsDir, ...(resourcesWhisperDir ? [resourcesWhisperDir] : [])];
    let model: string | null = null;
    if (settings.whisperModelPath.trim() && fs.existsSync(settings.whisperModelPath.trim())) {
      model = settings.whisperModelPath.trim();
    } else {
      for (const dir of modelDirs) {
        if (!fs.existsSync(dir)) continue;
        const ggml = fs.readdirSync(dir).find((f) => f.endsWith(".bin"));
        if (ggml) {
          model = path.join(dir, ggml);
          break;
        }
      }
    }

    return { binary, model };
  }

  private async resolveWhisperBinary(settings: VoiceSettings): Promise<string | null> {
    const { binary } = this.resolveWhisperPaths(settings);
    if (binary) return binary;
    if (this.whisperPathBinaryCached !== undefined) {
      return this.whisperPathBinaryCached;
    }
    const cmd = process.platform === "win32" ? "where" : "which";
    for (const name of ["whisper-cli", "whisper-cpp"]) {
      try {
        const { stdout } = await execFileAsync(cmd, [name], { timeout: 1000 });
        const found =
          stdout
            .split(/\r?\n/)
            .find((line) => line.trim().length > 0)
            ?.trim() ?? null;
        if (found) {
          this.whisperPathBinaryCached = found;
          return found;
        }
      } catch {
        // continue checking candidates
      }
    }
    this.whisperPathBinaryCached = null;
    return null;
  }

  private async checkWindowsSpeechAvailable(): Promise<boolean> {
    if (process.platform !== "win32") return false;
    if (this.windowsSpeechCached !== null) return this.windowsSpeechCached;
    try {
      const { stdout } = await execFileAsync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          "Add-Type -AssemblyName System.Speech; ([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers().Count)",
        ],
        { timeout: 2500 },
      );
      const count = Number.parseInt(stdout.trim(), 10);
      this.windowsSpeechCached = Number.isFinite(count) && count > 0;
    } catch {
      this.windowsSpeechCached = false;
    }
    return this.windowsSpeechCached;
  }

  private getSttKeysState(): {
    hasDedicatedOpenAi: boolean;
    hasDedicatedGemini: boolean;
    hasGeminiProviderKey: boolean;
  } {
    return {
      hasDedicatedOpenAi: Boolean(this.vault?.hasKey("stt_openai")),
      hasDedicatedGemini: Boolean(this.vault?.hasKey("stt_gemini")),
      hasGeminiProviderKey: Boolean(this.vault?.hasKey("gemini")),
    };
  }

  private resolveEffectiveAutoProvider(params: {
    operatingMode: "online" | "offline" | "auto";
    voice: VoiceSettings;
    whisperReady: boolean;
    windowsSpeechAvailable: boolean;
    keys: {
      hasDedicatedOpenAi: boolean;
      hasDedicatedGemini: boolean;
      hasGeminiProviderKey: boolean;
    };
  }): Exclude<SttProviderId, "auto"> | null {
    const { operatingMode, voice, whisperReady, windowsSpeechAvailable, keys } = params;

    if (whisperReady) return "whisper-local";

    const openAiIsLoopback = isLoopbackEndpoint(voice.sttEndpoint);
    if (operatingMode !== "offline") {
      if (keys.hasDedicatedOpenAi || openAiIsLoopback) {
        return "openai-whisper";
      }
      if (keys.hasDedicatedGemini || keys.hasGeminiProviderKey) {
        return "gemini";
      }
    } else if (openAiIsLoopback) {
      return "openai-whisper";
    }

    if (windowsSpeechAvailable) return "windows-speech";
    return null;
  }

  async getStatus(): Promise<VoiceEngineStatus> {
    const snap = this.db.getSnapshot();
    const voice = snap.settings.voice;
    const micPerm = snap.permissions.find((p) => p.key === "microphone")?.enabled
      ? "granted"
      : "prompt";

    const [whisperBin, windowsSpeechAvailable] = await Promise.all([
      this.resolveWhisperBinary(voice),
      this.checkWindowsSpeechAvailable(),
    ]);
    const { model } = this.resolveWhisperPaths(voice);
    const whisperReady = Boolean(whisperBin && model);
    const keys = this.getSttKeysState();
    const openAiLoopback = isLoopbackEndpoint(voice.sttEndpoint);

    let effectiveProvider: Exclude<SttProviderId, "auto"> | null =
      voice.sttProvider === "auto"
        ? this.resolveEffectiveAutoProvider({
            operatingMode: snap.settings.operatingMode,
            voice,
            whisperReady,
            windowsSpeechAvailable,
            keys,
          })
        : voice.sttProvider;

    let sttAvailable = false;
    let sttEngineName = "Not configured";
    let sttMode: VoiceEngineStatus["sttMode"] = "unconfigured";
    let sttMissingReason: string | null = null;

    if (effectiveProvider === "whisper-local") {
      sttAvailable = whisperReady;
      sttEngineName = "whisper.cpp (Local)";
      sttMode = sttAvailable ? "local" : "unconfigured";
      if (!whisperBin) {
        sttMissingReason = "Local whisper.cpp requires whisper-cli configured in Settings → Voice.";
      } else if (!model) {
        sttMissingReason = `whisper-cli found, but no GGML model (.bin) was detected in ${path.join(this.db.dataDir, "models", "whisper")}.`;
      }
    } else if (effectiveProvider === "windows-speech") {
      sttAvailable = windowsSpeechAvailable;
      sttEngineName = "Windows Speech Recognition (Local)";
      sttMode = sttAvailable ? "local" : "unconfigured";
      if (!windowsSpeechAvailable) {
        sttMissingReason =
          process.platform === "win32"
            ? "Windows Speech Recognition language pack is not installed on this PC."
            : "Windows Speech Recognition is only available on Windows.";
      }
    } else if (effectiveProvider === "openai-whisper") {
      const blockedOffline = snap.settings.operatingMode === "offline" && !openAiLoopback;
      sttAvailable = !blockedOffline && (keys.hasDedicatedOpenAi || openAiLoopback);
      sttEngineName = openAiLoopback ? "Local Whisper Server" : "OpenAI-Compatible Whisper (Cloud)";
      sttMode = sttAvailable ? (openAiLoopback ? "local" : "cloud") : "unconfigured";
      if (blockedOffline) {
        sttMissingReason =
          "Offline Mode blocks cloud Whisper endpoints. Use Local whisper.cpp, Windows Speech, or a localhost Whisper server.";
      } else if (!sttAvailable) {
        sttMissingReason = "Add a Speech-to-Text API key in Settings → Voice & Speech-to-Text.";
      }
    } else if (effectiveProvider === "gemini") {
      const blockedOffline = snap.settings.operatingMode === "offline";
      const hasKey = keys.hasDedicatedGemini || keys.hasGeminiProviderKey;
      sttAvailable = !blockedOffline && hasKey;
      sttEngineName = "Google Gemini Audio STT (Cloud)";
      sttMode = sttAvailable ? "cloud" : "unconfigured";
      if (blockedOffline) {
        sttMissingReason = "Offline Mode blocks cloud Gemini transcription.";
      } else if (!hasKey) {
        sttMissingReason =
          "Add a Gemini API key in AI Models or Settings → Voice to enable Gemini STT.";
      }
    } else {
      effectiveProvider = null;
      sttAvailable = false;
      sttEngineName = "Not configured";
      sttMode = "unconfigured";
      sttMissingReason =
        "OpenRouter does not provide speech recognition. Configure Windows Speech, local whisper.cpp, OpenAI Whisper STT, or Gemini STT in Settings → Voice.";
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

    const sttHasDedicatedKey =
      voice.sttProvider === "gemini"
        ? keys.hasDedicatedGemini
        : voice.sttProvider === "openai-whisper"
          ? keys.hasDedicatedOpenAi
          : keys.hasDedicatedOpenAi || keys.hasDedicatedGemini;

    return {
      micPermission: micPerm,
      micActive: this.micActive,
      speaking: this.speaking,
      sttAvailable,
      sttEngineName,
      sttMissingReason,
      sttProvider: voice.sttProvider,
      sttMode,
      sttHasDedicatedKey,
      sttHasOpenAiKey: keys.hasDedicatedOpenAi,
      sttHasGeminiKey: keys.hasDedicatedGemini,
      windowsSpeechAvailable,
      ttsAvailable,
      ttsEngineName,
      wakeWordActive: snap.settings.voice.wakeWordEnabled && this.micActive,
    };
  }

  private async transcribeWithLocalWhisper(
    wavBytes: Uint8Array,
    voice: VoiceSettings,
  ): Promise<VoiceTranscriptionResult> {
    const binary = await this.resolveWhisperBinary(voice);
    const { model } = this.resolveWhisperPaths(voice);
    if (!binary) {
      throw new Error(
        "Local whisper.cpp binary (`whisper-cli`) was not found. Install whisper-cli or choose another Speech-to-Text provider in Settings → Voice.",
      );
    }
    if (!model) {
      throw new Error(
        `No local Whisper GGML model configured. Place a ggml-*.bin model in ${path.join(this.db.dataDir, "models", "whisper")} or set its path in Settings → Voice.`,
      );
    }

    const tmpWav = path.join(
      os.tmpdir(),
      `onyx-stt-${Date.now()}-${Math.random().toString(16).slice(2)}.wav`,
    );
    fs.writeFileSync(tmpWav, Buffer.from(wavBytes));
    try {
      const args = ["-m", model, "-f", tmpWav, "-nt"];
      if (voice.sttLanguage.trim()) {
        args.push("-l", voice.sttLanguage.trim());
      }
      const { stdout } = await execFileAsync(binary, args, { timeout: 30000 });
      const text = stripWhisperTimestamps(stdout);
      return {
        ok: true,
        text,
        engine: "whisper.cpp (Local)",
        mode: "local",
      };
    } finally {
      fs.rmSync(tmpWav, { force: true });
    }
  }

  private async transcribeWithWindowsSpeech(
    wavBytes: Uint8Array,
    voice: VoiceSettings,
  ): Promise<VoiceTranscriptionResult> {
    if (process.platform !== "win32") {
      throw new Error("Windows Speech Recognition is only supported on Windows.");
    }
    const available = await this.checkWindowsSpeechAvailable();
    if (!available) {
      throw new Error(
        "Windows built-in Speech Recognition has no installed desktop recognizer pack. Install Windows Speech Recognition or choose Local Whisper / Cloud STT in Settings → Voice.",
      );
    }

    const tmpWav = path.join(
      os.tmpdir(),
      `onyx-win-stt-${Date.now()}-${Math.random().toString(16).slice(2)}.wav`,
    );
    fs.writeFileSync(tmpWav, Buffer.from(wavBytes));
    try {
      const psScript = [
        "Add-Type -AssemblyName System.Speech",
        "$lang = $env:ONYX_STT_LANG",
        "$recognizers = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()",
        "$chosen = if ($lang) { $recognizers | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq $lang -or $_.Culture.Name -eq $lang } | Select-Object -First 1 } else { $null }",
        "$engine = if ($chosen) { New-Object System.Speech.Recognition.SpeechRecognitionEngine($chosen) } else { New-Object System.Speech.Recognition.SpeechRecognitionEngine }",
        "try {",
        "  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))",
        "  $engine.SetInputToWaveFile($env:ONYX_WAV_PATH)",
        "  $parts = @()",
        "  while ($true) {",
        "    $res = $engine.Recognize()",
        "    if ($null -eq $res) { break }",
        "    if ($res.Text) { $parts += $res.Text }",
        "  }",
        "  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
        "  Write-Output ($parts -join ' ')",
        "} finally {",
        "  $engine.Dispose()",
        "}",
      ].join("; ");

      const { stdout } = await execFileAsync("powershell", ["-NoProfile", "-Command", psScript], {
        timeout: 30000,
        env: {
          ...process.env,
          ONYX_WAV_PATH: tmpWav,
          ONYX_STT_LANG: voice.sttLanguage.trim(),
        },
      });
      return {
        ok: true,
        text: stdout.trim(),
        engine: "Windows Speech Recognition (Local)",
        mode: "local",
      };
    } finally {
      fs.rmSync(tmpWav, { force: true });
    }
  }

  private async transcribeWithOpenAiWhisper(
    wavBytes: Uint8Array,
    voice: VoiceSettings,
    operatingMode: "online" | "offline" | "auto",
  ): Promise<VoiceTranscriptionResult> {
    const endpoint = voice.sttEndpoint.trim().replace(/\/+$/, "") || "https://api.openai.com/v1";
    let parsedEndpoint: URL;
    try {
      parsedEndpoint = new URL(endpoint);
    } catch {
      throw new Error("Invalid Speech-to-Text endpoint URL.");
    }
    if (parsedEndpoint.protocol !== "https:" && parsedEndpoint.protocol !== "http:") {
      throw new Error("Speech-to-Text endpoint must use http:// or https://.");
    }
    const isLocal = isLoopbackEndpoint(endpoint);
    if (operatingMode === "offline" && !isLocal) {
      throw new Error(
        "Offline Mode blocked cloud audio transcription. Switch to Auto/Online Mode or point the Whisper STT endpoint to localhost.",
      );
    }

    const apiKey = this.vault?.getDecryptedKey("stt_openai") ?? null;
    if (!apiKey && !isLocal) {
      throw new Error(
        "No Speech-to-Text API key is configured for OpenAI-compatible Whisper. Add one in Settings → Voice & Speech-to-Text.",
      );
    }

    const url = endpoint.endsWith("/audio/transcriptions")
      ? endpoint
      : `${endpoint}/audio/transcriptions`;
    const form = new FormData();
    const audioCopy = new Uint8Array(wavBytes.byteLength);
    audioCopy.set(wavBytes);
    form.append("file", new Blob([audioCopy], { type: "audio/wav" }), "speech.wav");
    form.append("model", voice.sttModel.trim() || "whisper-1");
    if (voice.sttLanguage.trim()) {
      form.append("language", voice.sttLanguage.trim());
    }

    const headers: Record<string, string> = {};
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const resp = await fetch(url, {
      method: "POST",
      headers,
      body: form,
      signal: AbortSignal.timeout(30000),
    });

    if (!resp.ok) {
      const body = scrubSecret(await resp.text().catch(() => ""), apiKey);
      if (resp.status === 401 || resp.status === 403) {
        throw new Error(
          "Speech-to-Text API authentication failed (401/403). Check your STT API key in Settings → Voice.",
        );
      }
      throw new Error(
        `Speech-to-Text request failed (${resp.status}): ${body.slice(0, 220) || resp.statusText}`,
      );
    }

    const json = (await resp.json()) as { text?: string };
    return {
      ok: true,
      text: (json.text ?? "").trim(),
      engine: isLocal ? "Local Whisper Server" : "OpenAI-Compatible Whisper (Cloud)",
      mode: isLocal ? "local" : "cloud",
    };
  }

  private async transcribeWithGemini(
    wavBytes: Uint8Array,
    voice: VoiceSettings,
    operatingMode: "online" | "offline" | "auto",
  ): Promise<VoiceTranscriptionResult> {
    if (operatingMode === "offline") {
      throw new Error("Offline Mode blocked cloud Gemini speech transcription.");
    }

    const apiKey =
      this.vault?.getDecryptedKey("stt_gemini") ?? this.vault?.getDecryptedKey("gemini") ?? null;
    if (!apiKey) {
      throw new Error(
        "No Gemini API key found for Speech-to-Text. Add a Gemini key in AI Models or Settings → Voice.",
      );
    }

    const snap = this.db.getSnapshot();
    const baseUrl = (
      snap.providers.gemini?.endpoint || "https://generativelanguage.googleapis.com/v1beta"
    ).replace(/\/+$/, "");
    const model = voice.sttModel.trim().startsWith("gemini")
      ? voice.sttModel.trim()
      : "gemini-2.5-flash";

    const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
    const base64Audio = Buffer.from(wavBytes).toString("base64");

    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Transcribe the spoken audio verbatim${voice.sttLanguage.trim() ? ` (primary language: ${voice.sttLanguage.trim()})` : ""}. Return only the exact transcript text with natural punctuation and no commentary. If there is no intelligible speech, return an empty string.`,
              },
              {
                inlineData: {
                  mimeType: "audio/wav",
                  data: base64Audio,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
        },
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!resp.ok) {
      const body = scrubSecret(await resp.text().catch(() => ""), apiKey);
      if (resp.status === 401 || resp.status === 403) {
        throw new Error(
          "Gemini Speech-to-Text authentication failed (401/403). Check your Gemini API key.",
        );
      }
      throw new Error(
        `Gemini Speech-to-Text failed (${resp.status}): ${body.slice(0, 220) || resp.statusText}`,
      );
    }

    const json = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = (json.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? "")
      .join("")
      .trim();

    return {
      ok: true,
      text,
      engine: "Google Gemini Audio STT (Cloud)",
      mode: "cloud",
    };
  }

  async transcribeWav(wavBytes: Uint8Array): Promise<VoiceTranscriptionResult> {
    if (!wavBytes || wavBytes.byteLength < 44) {
      return {
        ok: false,
        text: "",
        engine: "None",
        mode: "local",
        error: "Recorded audio buffer was empty or invalid.",
      };
    }

    const snap = this.db.getSnapshot();
    const voice = snap.settings.voice;
    const operatingMode = snap.settings.operatingMode;

    let target: Exclude<SttProviderId, "auto"> | null;
    if (voice.sttProvider === "auto") {
      const whisperBin = await this.resolveWhisperBinary(voice);
      const { model } = this.resolveWhisperPaths(voice);
      const whisperReady = Boolean(whisperBin && model);
      const windowsSpeechAvailable = await this.checkWindowsSpeechAvailable();
      target = this.resolveEffectiveAutoProvider({
        operatingMode,
        voice,
        whisperReady,
        windowsSpeechAvailable,
        keys: this.getSttKeysState(),
      });
    } else {
      target = voice.sttProvider;
    }

    if (!target) {
      return {
        ok: false,
        text: "",
        engine: "Not configured",
        mode: "local",
        error:
          "Speech-to-text is not configured yet (OpenRouter handles chat, not voice transcription). Open Settings → Voice & Speech-to-Text to configure Local Whisper (whisper-cli), Windows Speech Recognition, OpenAI Whisper API, or Gemini Audio STT.",
      };
    }

    try {
      if (target === "whisper-local") {
        return await this.transcribeWithLocalWhisper(wavBytes, voice);
      }
      if (target === "windows-speech") {
        return await this.transcribeWithWindowsSpeech(wavBytes, voice);
      }
      if (target === "openai-whisper") {
        return await this.transcribeWithOpenAiWhisper(wavBytes, voice, operatingMode);
      }
      return await this.transcribeWithGemini(wavBytes, voice, operatingMode);
    } catch (err) {
      return {
        ok: false,
        text: "",
        engine: target,
        mode:
          target === "gemini" ||
          (target === "openai-whisper" && !isLoopbackEndpoint(voice.sttEndpoint))
            ? "cloud"
            : "local",
        error: err instanceof Error ? err.message : "Speech transcription failed.",
      };
    }
  }

  async transcribeAudioBuffer(wavBytes: Uint8Array): Promise<string> {
    const res = await this.transcribeWav(wavBytes);
    if (!res.ok) {
      throw new Error(res.error || "Speech transcription failed.");
    }
    return res.text;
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
