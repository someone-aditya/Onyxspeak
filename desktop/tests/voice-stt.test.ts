import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import type { EncryptionBackend } from "../src/main/secrets";
import {
  buildAudioConstraints,
  classifyMicrophoneError,
  downsampleFloat32,
  encodeWavPcm16,
  enumerateAudioInputDevices,
  mergeFloat32Chunks,
} from "../src/renderer/utils/audio-capture";
import { AssistantView } from "../src/renderer/views/AssistantView";
import { SettingsView } from "../src/renderer/views/SettingsView";

const DESKTOP_ROOT = path.resolve(import.meta.dirname, "..");

const fakeEncryption: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(`ENC:${plain}`, "utf8"),
  decryptString: (buf) => buf.toString("utf8").replace(/^ENC:/, ""),
};

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-voice-stt-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("ONYX Alpha 4 Microphone Input & Speech-to-Text Pipeline", () => {
  it("enumerates microphones safely, handles missing/denied devices, and builds default/ideal constraints", async () => {
    vi.stubGlobal("navigator", {
      mediaDevices: {
        enumerateDevices: async () => [
          { kind: "videoinput", deviceId: "cam-1", label: "Webcam" },
          { kind: "audioinput", deviceId: "mic-1", label: "USB Studio Mic" },
          { kind: "audioinput", deviceId: "", label: "" },
        ],
      },
    });

    const enumerated = await enumerateAudioInputDevices();
    expect(enumerated.supported).toBe(true);
    expect(enumerated.devices).toEqual([
      { deviceId: "mic-1", label: "USB Studio Mic" },
      { deviceId: "default", label: "Microphone 2" },
    ]);

    expect(buildAudioConstraints("")).toEqual({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    expect(buildAudioConstraints("mic-1")).toEqual({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        deviceId: { ideal: "mic-1" },
      },
      video: false,
    });

    expect(
      classifyMicrophoneError({ name: "NotAllowedError", message: "Permission denied" }),
    ).toContain("permission was denied");
    expect(
      classifyMicrophoneError({ name: "NotFoundError", message: "Requested device not found" }),
    ).toContain("No microphone was detected");
    expect(classifyMicrophoneError({ name: "NotReadableError", message: "In use" })).toContain(
      "busy or could not be opened",
    );
  });

  it("resamples 48kHz audio down to 16kHz mono PCM16 WAV cleanly for STT engines", () => {
    const chunk1 = new Float32Array(2400).fill(0.25);
    const chunk2 = new Float32Array(2400).fill(-0.25);
    const merged = mergeFloat32Chunks([chunk1, chunk2]);
    expect(merged.length).toBe(4800); // 100ms @ 48kHz

    const resampled = downsampleFloat32(merged, 48000, 16000);
    expect(resampled.length).toBe(1600); // 100ms @ 16kHz

    const wav = encodeWavPcm16(resampled, 16000);
    expect(wav.byteLength).toBe(44 + 1600 * 2);
    const view = new DataView(wav.buffer);
    expect(String.fromCharCode(wav[0]!, wav[1]!, wav[2]!, wav[3]!)).toBe("RIFF");
    expect(String.fromCharCode(wav[8]!, wav[9]!, wav[10]!, wav[11]!)).toBe("WAVE");
    expect(view.getUint32(24, true)).toBe(16000);
  });

  it("transcribes audio using a dedicated encrypted OpenAI-compatible STT key separate from OpenRouter LLM", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, fakeEncryption);

    // Chat uses OpenRouter; STT uses dedicated encrypted OpenAI Whisper key
    backend.saveProviderApiKey("openrouter", "sk-or-chat-secret");
    const sttSave = backend.saveSttApiKey("openai-whisper", "sk-stt-whisper-secret");
    expect(sttSave.ok).toBe(true);
    backend.updateSettings({
      operatingMode: "online",
      activeProviderId: "openrouter",
      activeModelId: "openai/gpt-4o-mini",
      voice: {
        ...backend.getState().settings.voice,
        sttProvider: "openai-whisper",
        sttEndpoint: "https://api.openai.com/v1",
        sttModel: "whisper-1",
        sttLanguage: "en",
      },
    });

    // Ensure decrypted STT secret never leaks in getState()
    expect(JSON.stringify(backend.getState())).not.toContain("sk-stt-whisper-secret");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ text: "Summarize today's engineering notes" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const wav = encodeWavPcm16(new Float32Array(1600).fill(0.1), 16000);
    const result = await backend.voice.transcribeWav(wav);

    expect(result.ok).toBe(true);
    expect(result.text).toBe("Summarize today's engineering notes");
    expect(result.mode).toBe("cloud");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe(
      "Bearer sk-stt-whisper-secret",
    );
  });

  it("blocks cloud STT in Offline Mode while allowing localhost Whisper endpoints", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, fakeEncryption);
    backend.saveSttApiKey("openai-whisper", "sk-stt-secret");
    backend.updateSettings({
      operatingMode: "offline",
      voice: {
        ...backend.getState().settings.voice,
        sttProvider: "openai-whisper",
        sttEndpoint: "https://api.openai.com/v1",
      },
    });

    const wav = encodeWavPcm16(new Float32Array(1600).fill(0.1), 16000);
    const blocked = await backend.voice.transcribeWav(wav);
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toContain("Offline Mode blocked cloud audio transcription");

    // Localhost Whisper server IS allowed in Offline Mode
    backend.updateSettings({
      voice: {
        ...backend.getState().settings.voice,
        sttEndpoint: "http://127.0.0.1:8000/v1",
      },
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ text: "Local whisper server transcript" }), { status: 200 }),
    );
    const localResult = await backend.voice.transcribeWav(wav);
    expect(localResult.ok).toBe(true);
    expect(localResult.mode).toBe("local");
    expect(localResult.text).toBe("Local whisper server transcript");
  });

  it("executes local whisper.cpp binary cleanly and supports repeated recording sessions", async () => {
    const dir = makeTempDir();
    const fakeBin = path.join(dir, "mock-whisper-cli.mjs");
    const fakeModel = path.join(dir, "ggml-base.en.bin");
    fs.writeFileSync(
      fakeBin,
      [
        "#!/usr/bin/env node",
        "console.log('[00:00:00.000 --> 00:00:01.500]  Hello ONYX desktop');",
      ].join("\n"),
      "utf8",
    );
    fs.chmodSync(fakeBin, 0o755);
    fs.writeFileSync(fakeModel, "GGML", "utf8");

    const backend = new OnyxBackend(dir, fakeEncryption);
    backend.updateSettings({
      operatingMode: "offline",
      voice: {
        ...backend.getState().settings.voice,
        sttProvider: "whisper-local",
        whisperBinaryPath: fakeBin,
        whisperModelPath: fakeModel,
      },
    });

    const status = await backend.voice.getStatus();
    expect(status.sttAvailable).toBe(true);
    expect(status.sttMode).toBe("local");

    const wav = encodeWavPcm16(new Float32Array(3200).fill(0.15), 16000);

    // Session 1
    backend.voice.setMicActive(true);
    expect((await backend.voice.getStatus()).micActive).toBe(true);
    backend.voice.setMicActive(false);
    const r1 = await backend.voice.transcribeWav(wav);
    expect(r1.ok).toBe(true);
    expect(r1.text).toBe("Hello ONYX desktop");

    // Session 2 (repeated start/stop/transcribe)
    backend.voice.setMicActive(true);
    expect((await backend.voice.getStatus()).micActive).toBe(true);
    backend.voice.setMicActive(false);
    const r2 = await backend.voice.transcribeWav(wav);
    expect(r2.ok).toBe(true);
    expect(r2.text).toBe("Hello ONYX desktop");
  });

  it("submits an edited voice transcript to OpenRouter and preserves TTS controls", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, fakeEncryption);
    backend.saveProviderApiKey("openrouter", "sk-or-test-key");
    backend.saveSttApiKey("gemini", "AIza-stt-key");
    backend.updateSettings({
      operatingMode: "online",
      activeProviderId: "openrouter",
      activeModelId: "openai/gpt-4o-mini",
      voice: {
        ...backend.getState().settings.voice,
        sttProvider: "gemini",
      },
    });

    const wav = encodeWavPcm16(new Float32Array(1600).fill(0.1), 16000);
    const encoder = new TextEncoder();

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "explain quantum computing" }] } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("openrouter.ai/api/v1/chat/completions")) {
        const sse =
          'data: {"choices":[{"delta":{"content":"Quantum computing uses qubits."}}]}\n\ndata: [DONE]\n\n';
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(encoder.encode(sse));
              c.close();
            },
          }),
          { status: 200, headers: { "Content-Type": "text/event-stream" } },
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const sttRes = await backend.voice.transcribeWav(wav);
    expect(sttRes.ok).toBe(true);
    expect(sttRes.text).toBe("explain quantum computing");

    // User reviews & edits transcript in composer before sending to OpenRouter
    const editedPrompt = `${sttRes.text} in two sentences`;
    const conv = backend.createConversation("Voice Chat");
    const chatRes = await backend.sendChatMessage({
      conversationId: conv.id,
      prompt: editedPrompt,
      onToken: () => {},
    });

    expect(chatRes.route.providerId).toBe("openrouter");
    expect(chatRes.fullText).toBe("Quantum computing uses qubits.");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(backend.voice.stopSpeaking()).toBe(false);
    expect((await backend.voice.getStatus()).ttsEngineName.length).toBeGreaterThan(0);
  });

  it("renders AssistantView recording/transcribing indicators and configures Electron media permission handlers for packaged apps", () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, fakeEncryption);
    const state = backend.getState();

    const recordingHtml = renderToStaticMarkup(
      React.createElement(AssistantView, {
        state,
        activeConversationId: null,
        streamingText: "",
        isGenerating: false,
        isTranscribing: false,
        voiceStatus: {
          micPermission: "granted",
          micActive: true,
          speaking: false,
          sttAvailable: true,
          sttEngineName: "OpenAI-Compatible Whisper (Cloud)",
          sttMissingReason: null,
          sttProvider: "openai-whisper",
          sttMode: "cloud",
          sttHasDedicatedKey: true,
          sttHasOpenAiKey: true,
          sttHasGeminiKey: false,
          windowsSpeechAvailable: false,
          ttsAvailable: true,
          ttsEngineName: "Windows SAPI (System.Speech)",
          wakeWordActive: false,
        },
        onRefreshState: () => {},
        onSelectConversation: () => {},
        onSendPrompt: async () => {},
        onStopGeneration: () => {},
        onToggleMic: () => {},
        onNavigateCommand: () => {},
      }),
    );
    expect(recordingHtml).toContain("Microphone recording");
    expect(recordingHtml).toContain("Stop microphone");

    const settingsHtml = renderToStaticMarkup(
      React.createElement(SettingsView, {
        state,
        updateState: null,
        backups: [],
        onUpdateSettings: async () => {},
        onResetSettings: async () => {},
        onNavigate: () => {},
        onAddMemory: async () => {},
        onUpdateMemory: async () => {},
        onDeleteMemory: async () => {},
        onRestoreConversation: async () => {},
        onPurgeConversation: async () => {},
        onRestoreProject: async () => {},
        onCreateBackup: async () => {},
        onRestoreBackup: async () => {},
        onCheckUpdates: async () => {},
        onOpenExternalUrl: async () => {},
        onQuitApp: async () => {},
      }),
    );
    expect(settingsHtml).toContain("Voice &amp; Speech-to-Text");

    const mainSource = fs.readFileSync(path.join(DESKTOP_ROOT, "src/main/index.ts"), "utf8");
    expect(mainSource).toContain("setPermissionCheckHandler");
    expect(mainSource).toContain("setPermissionRequestHandler");
    expect(mainSource).toContain('permission === "media"');

    const preloadSource = fs.readFileSync(path.join(DESKTOP_ROOT, "src/preload/index.ts"), "utf8");
    expect(preloadSource).toContain("onyx:voiceTranscribeWav");
    expect(preloadSource).toContain("onyx:saveSttApiKey");
    expect(preloadSource).not.toMatch(/from\s+["']\.\.?\//);
  });
});
