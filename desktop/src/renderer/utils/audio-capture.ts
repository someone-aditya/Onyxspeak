export interface AudioInputDeviceInfo {
  deviceId: string;
  label: string;
}

export interface AudioInputEnumerationResult {
  supported: boolean;
  devices: AudioInputDeviceInfo[];
  error?: string;
}

export async function enumerateAudioInputDevices(): Promise<AudioInputEnumerationResult> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== "function"
  ) {
    return {
      supported: false,
      devices: [],
      error: "Browser/Electron mediaDevices API is unavailable in this environment.",
    };
  }

  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    const mics = all
      .filter((d) => d.kind === "audioinput")
      .map((d, idx) => ({
        deviceId: d.deviceId || "default",
        label:
          d.label.trim() || (idx === 0 ? "System Default Microphone" : `Microphone ${idx + 1}`),
      }));
    return { supported: true, devices: mics };
  } catch (err) {
    return {
      supported: true,
      devices: [],
      error: classifyMicrophoneError(err),
    };
  }
}

export function buildAudioConstraints(preferredDeviceId?: string): MediaStreamConstraints {
  const trimmed = preferredDeviceId?.trim();
  const audio: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
  if (trimmed && trimmed !== "default") {
    audio.deviceId = { ideal: trimmed };
  }
  return { audio, video: false };
}

export function classifyMicrophoneError(err: unknown): string {
  if (!err || typeof err !== "object") {
    return "Microphone access failed. Check OS privacy settings and connected audio inputs.";
  }
  const name = "name" in err && typeof err.name === "string" ? err.name : "";
  const msg = "message" in err && typeof err.message === "string" ? err.message : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Microphone permission was denied. Allow microphone access for ONYX in your OS privacy settings and try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone was detected. Connect a microphone or verify your Windows/macOS input device and try again.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Your microphone is busy or could not be opened. Close any other app exclusively using the microphone and retry.";
  }
  if (name === "OverconstrainedError") {
    return "The selected microphone is unavailable. Reset to System Default Microphone in Settings → Voice.";
  }
  if (name === "SecurityError") {
    return "Microphone capture is blocked by security policy in this window context.";
  }
  return msg ? `Microphone unavailable: ${msg}` : "Microphone access failed.";
}

export function mergeFloat32Chunks(chunks: readonly Float32Array[]): Float32Array {
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

export function downsampleFloat32(
  samples: Float32Array,
  sourceRate: number,
  targetRate = 16000,
): Float32Array {
  if (samples.length === 0 || sourceRate <= 0 || targetRate <= 0) {
    return new Float32Array(0);
  }
  if (sourceRate === targetRate) {
    return samples;
  }
  const ratio = sourceRate / targetRate;
  const outputLength = Math.max(1, Math.floor(samples.length / ratio));
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const srcPos = i * ratio;
    const left = Math.floor(srcPos);
    const right = Math.min(samples.length - 1, left + 1);
    const frac = srcPos - left;
    const s0 = samples[left] ?? 0;
    const s1 = samples[right] ?? s0;
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

export function encodeWavPcm16(samples: Float32Array, sampleRate = 16000): Uint8Array {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

export function calculateRmsAmplitude(timeDomainSamples: Uint8Array): number {
  if (timeDomainSamples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < timeDomainSamples.length; i += 1) {
    const v = ((timeDomainSamples[i] ?? 128) - 128) / 128;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / timeDomainSamples.length) * 4);
}
