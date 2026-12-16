import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import type {
  AppSettings,
  AttachmentRef,
  FaceState,
  LocalRuntimeDiagnostic,
  NavSectionId,
  OllamaCatalogEntry,
  OllamaPullProgress,
  OperatingMode,
  PermissionKey,
  ProviderId,
  SystemMetrics,
  UpdateState,
  VoiceEngineStatus,
} from "../../../shared/types";
import { Sidebar } from "./components/Sidebar";
import { InlineAlert, SkeletonBlock } from "./components/ui/Primitives";
import { OnyxLogo } from "./components/ui/OnyxLogo";
import { ToastContainer, type ToastItem } from "./components/ui/ToastContainer";
import { TopBar } from "./components/ui/TopBar";
import {
  getBridge,
  normalizeRendererLocalRuntimes,
  normalizeRendererState,
  type DesktopAppState,
} from "./types";
import {
  buildAudioConstraints,
  calculateRmsAmplitude,
  classifyMicrophoneError,
  downsampleFloat32,
  encodeWavPcm16,
  enumerateAudioInputDevices,
  mergeFloat32Chunks,
  type AudioInputDeviceInfo,
} from "./utils/audio-capture";

const AiModelsView = lazy(() =>
  import("./views/AiModelsView").then((m) => ({ default: m.AiModelsView })),
);
const AgentsView = lazy(() =>
  import("./views/AgentsView").then((m) => ({ default: m.AgentsView })),
);
const AssistantView = lazy(() =>
  import("./views/AssistantView").then((m) => ({ default: m.AssistantView })),
);
const CreatorStudioView = lazy(() =>
  import("./views/CreatorStudioView").then((m) => ({ default: m.CreatorStudioView })),
);
const FloatingFaceView = lazy(() =>
  import("./views/FloatingFaceView").then((m) => ({ default: m.FloatingFaceView })),
);
const HomeView = lazy(() => import("./views/HomeView").then((m) => ({ default: m.HomeView })));
const IntegrationsView = lazy(() =>
  import("./views/IntegrationsView").then((m) => ({ default: m.IntegrationsView })),
);
const IntelligenceView = lazy(() =>
  import("./views/IntelligenceView").then((m) => ({ default: m.IntelligenceView })),
);
const KnowledgeLibraryView = lazy(() =>
  import("./views/KnowledgeLibraryView").then((m) => ({ default: m.KnowledgeLibraryView })),
);
const MemoryView = lazy(() =>
  import("./views/MemoryView").then((m) => ({ default: m.MemoryView })),
);
const MissionControlView = lazy(() =>
  import("./views/MissionControlView").then((m) => ({ default: m.MissionControlView })),
);
const SettingsView = lazy(() =>
  import("./views/SettingsView").then((m) => ({ default: m.SettingsView })),
);
const SetupWizard = lazy(() =>
  import("./views/SetupWizard").then((m) => ({ default: m.SetupWizard })),
);
const SystemMonitorView = lazy(() =>
  import("./views/SystemMonitorView").then((m) => ({ default: m.SystemMonitorView })),
);
const ToolsView = lazy(() => import("./views/ToolsView").then((m) => ({ default: m.ToolsView })));
const ComputerControlView = lazy(() =>
  import("./views/ComputerControlView").then((m) => ({ default: m.ComputerControlView })),
);
const ResearchView = lazy(() =>
  import("./views/ResearchView").then((m) => ({ default: m.ResearchView })),
);
const CodingStudioView = lazy(() =>
  import("./views/CodingStudioView").then((m) => ({ default: m.CodingStudioView })),
);
const ProjectsView = lazy(() =>
  import("./views/ProjectsView").then((m) => ({ default: m.ProjectsView })),
);
const OutputsView = lazy(() =>
  import("./views/OutputsView").then((m) => ({ default: m.OutputsView })),
);
const LearningView = lazy(() =>
  import("./views/LearningView").then((m) => ({ default: m.LearningView })),
);
const HardwareView = lazy(() =>
  import("./views/HardwareView").then((m) => ({ default: m.HardwareView })),
);
const ActivityCenterView = lazy(() =>
  import("./views/ActivityCenterView").then((m) => ({ default: m.ActivityCenterView })),
);
const HealthCenterView = lazy(() =>
  import("./views/HealthCenterView").then((m) => ({ default: m.HealthCenterView })),
);

function WorkspaceSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="space-y-2 border-b border-[#262A33] pb-4">
        <SkeletonBlock className="h-3 w-28 rounded" />
        <SkeletonBlock className="h-7 w-64 rounded-lg" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <SkeletonBlock className="h-72 w-full rounded-xl" />
        <SkeletonBlock className="h-72 w-full rounded-xl" />
      </div>
    </div>
  );
}

const VALID_SECTIONS = new Set<NavSectionId>([
  "home",
  "assistant",
  "intelligence",
  "agents",
  "tools",
  "computer",
  "research",
  "coding",
  "projects",
  "outputs",
  "learning",
  "hardware",
  "activity",
  "health",
  "mission-control",
  "creator-studio",
  "knowledge-library",
  "memory",
  "integrations",
  "ai-models",
  "system-monitor",
  "settings",
]);

export function App() {
  const isFloatingFace = window.location.hash.startsWith("#/floating-face");

  const [state, setState] = useState<DesktopAppState | null>(null);
  const [activeNav, setActiveNav] = useState<NavSectionId>("home");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceEngineStatus | null>(null);
  const [localRuntimes, setLocalRuntimes] = useState<{
    ollama: LocalRuntimeDiagnostic;
    lmstudio: LocalRuntimeDiagnostic;
  } | null>(null);
  const [ollamaCatalog, setOllamaCatalog] = useState<OllamaCatalogEntry[]>([]);
  const [diskSpace, setDiskSpace] = useState<{
    freeBytes: number | null;
    totalBytes: number | null;
  } | null>(null);
  const [pullProgress, setPullProgress] = useState<OllamaPullProgress | null>(null);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [backups, setBackups] = useState<
    Array<{ fileName: string; filePath: string; sizeBytes: number; createdAt: string }>
  >([]);

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [streamingByConversation, setStreamingByConversation] = useState<Record<string, string>>(
    {},
  );
  const [isSending, setIsSending] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [micDevices, setMicDevices] = useState<AudioInputDeviceInfo[]>([]);
  const [voiceTranscript, setVoiceTranscript] = useState<{
    id: string;
    text: string;
    engine: string;
    mode: "local" | "cloud";
  } | null>(null);
  const [faceState, setFaceState] = useState<FaceState>("idle");
  const [speechAmplitude, setSpeechAmplitude] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);
  const [initError, setInitError] = useState<string | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const audioProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const audioGainRef = useRef<GainNode | null>(null);
  const recordedChunksRef = useRef<Float32Array[]>([]);
  const rafRef = useRef<number | null>(null);
  const stopRequestedRef = useRef(false);
  const micSessionLockRef = useRef(false);
  const activeNavRef = useRef<NavSectionId>(activeNav);
  const bargeInEnabledRef = useRef<boolean>(false);
  const voiceSpeakingRef = useRef<boolean>(false);
  const micActiveRef = useRef<boolean>(false);
  const lastBargeInMsRef = useRef<number>(0);

  useEffect(() => {
    activeNavRef.current = activeNav;
  }, [activeNav]);

  useEffect(() => {
    bargeInEnabledRef.current = Boolean(state?.settings.voice.bargeInEnabled);
  }, [state?.settings.voice.bargeInEnabled]);

  useEffect(() => {
    voiceSpeakingRef.current = Boolean(voiceStatus?.speaking);
    micActiveRef.current = Boolean(voiceStatus?.micActive);
  }, [voiceStatus?.speaking, voiceStatus?.micActive]);

  const pushToast = useCallback((tone: ToastItem["tone"], title: string, detail?: string) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-3), { id, tone, title, detail }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const setNormalizedState = useCallback((raw: unknown) => {
    setState(normalizeRendererState(raw));
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const bridge = getBridge();
      const [nextState, nextVoice, nextMetrics, nextUpdates, nextBackups, nextCatalog, nextDisk] =
        await Promise.all([
          bridge.getState(),
          bridge.voiceStatus(),
          bridge.systemMetrics(),
          bridge.getUpdateState(),
          bridge.listBackups(),
          bridge.getOllamaCatalog(),
          bridge.getDiskSpace(),
        ]);
      const typedState = normalizeRendererState(nextState);
      setInitError(null);
      setState(typedState);
      setVoiceStatus(nextVoice);
      setMetrics(nextMetrics);
      setUpdateState(nextUpdates);
      setBackups(nextBackups);
      setOllamaCatalog(nextCatalog as OllamaCatalogEntry[]);
      setDiskSpace(nextDisk);

      setActiveConversationId((prev) => {
        const active = typedState.conversations.filter((c) => !c.deletedAt);
        if (prev && active.some((c) => c.id === prev)) return prev;
        return active[0]?.id ?? null;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to connect to ONYX Desktop backend.";
      console.error("[ONYX Bootstrap Failed]", err);
      setInitError(msg);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    let bridge: ReturnType<typeof getBridge>;
    try {
      bridge = getBridge();
    } catch (err) {
      setInitError(err instanceof Error ? err.message : "ONYX IPC bridge unavailable.");
      return;
    }
    const offToken = bridge.onChatToken(({ conversationId, delta }) => {
      setFaceState("speaking");
      setStreamingByConversation((prev) => ({
        ...prev,
        [conversationId]: (prev[conversationId] ?? "") + delta,
      }));
    });
    const offPull = bridge.onOllamaPullProgress((progress) => {
      setPullProgress(progress as OllamaPullProgress);
    });
    let refreshTimer: number | null = null;
    const scheduleStateRefresh = () => {
      if (refreshTimer !== null) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void bridge
          .getState()
          .then(setNormalizedState)
          .catch(() => {});
      }, 150);
    };

    const offAgentEvent = bridge.onAgentEvent(scheduleStateRefresh);
    const offEcosystemEvent = bridge.onEcosystemEvent(scheduleStateRefresh);

    const handleDeviceChange = () => {
      void enumerateAudioInputDevices().then((res) => {
        if (res.supported) setMicDevices(res.devices);
      });
    };
    handleDeviceChange();
    navigator.mediaDevices?.addEventListener?.("devicechange", handleDeviceChange);

    let tickCount = 0;
    const interval = window.setInterval(async () => {
      if (document.hidden) return;
      tickCount += 1;
      const needsFastMetrics =
        activeNavRef.current === "home" || activeNavRef.current === "system-monitor";
      const needsFastVoice = voiceSpeakingRef.current || micActiveRef.current;
      const shouldFetchMetrics = needsFastMetrics || tickCount % 5 === 0;
      const shouldFetchVoice = needsFastVoice || tickCount % 4 === 0;
      if (!shouldFetchMetrics && !shouldFetchVoice) return;
      try {
        const [m, v] = await Promise.all([
          shouldFetchMetrics ? bridge.systemMetrics() : Promise.resolve(null),
          shouldFetchVoice ? bridge.voiceStatus() : Promise.resolve(null),
        ]);
        if (m) setMetrics(m);
        if (v) setVoiceStatus(v);
      } catch {
        // Ignore transient poll errors
      }
    }, 3000);

    return () => {
      offToken();
      offPull();
      offAgentEvent();
      offEcosystemEvent();
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      navigator.mediaDevices?.removeEventListener?.("devicechange", handleDeviceChange);
      window.clearInterval(interval);
    };
  }, [refreshAll, setNormalizedState]);

  useEffect(() => {
    if (activeNav !== "home" && activeNav !== "system-monitor") return;
    try {
      void getBridge()
        .systemMetrics()
        .then(setMetrics)
        .catch(() => {});
    } catch {
      // Bridge unavailable
    }
  }, [activeNav]);

  useEffect(() => {
    if (!voiceStatus?.speaking) {
      setSpeechAmplitude(0);
      if (!isSending && !voiceStatus?.micActive) {
        setFaceState((prev) => (prev === "speaking" ? "idle" : prev));
      }
      return;
    }
    const timer = window.setInterval(() => {
      setSpeechAmplitude(0.35 + Math.random() * 0.45);
    }, 110);
    return () => window.clearInterval(timer);
  }, [voiceStatus?.speaking, voiceStatus?.micActive, isSending]);

  const handleSendPrompt = useCallback(
    async (
      prompt: string,
      options?: {
        conversationId?: string;
        overrideProviderId?: ProviderId;
        overrideModelId?: string;
        attachments?: AttachmentRef[];
        useKnowledge?: boolean;
      },
    ) => {
      const bridge = getBridge();
      let convId = options?.conversationId ?? activeConversationId;
      if (!convId) {
        const created = await bridge.createConversation(prompt.slice(0, 40));
        convId = created.id;
        setActiveConversationId(convId);
      }

      setLastError(null);
      stopRequestedRef.current = false;
      setIsSending(true);
      setFaceState("thinking");
      setStreamingByConversation((prev) => ({ ...prev, [convId!]: "" }));

      try {
        const res = await bridge.sendChat({
          conversationId: convId,
          prompt,
          attachments: options?.attachments,
          overrideProviderId: options?.overrideProviderId,
          overrideModelId: options?.overrideModelId,
          useKnowledge: options?.useKnowledge,
        });
        setNormalizedState(res.state);
        if (res.stopped || stopRequestedRef.current) {
          setFaceState("idle");
          pushToast("info", "Response stopped");
          return;
        }
        if (state?.settings.voice.ttsEnabled && res.fullText) {
          setFaceState("speaking");
          await bridge.voiceSpeak(res.fullText);
        }
        setFaceState("happy");
        window.setTimeout(() => setFaceState("idle"), 1500);
      } catch (err) {
        if (stopRequestedRef.current) {
          setFaceState("idle");
          pushToast("info", "Response stopped");
        } else {
          const msg = err instanceof Error ? err.message : "Failed to send message.";
          setLastError(msg);
          setFaceState("error");
          pushToast("error", "Request did not complete", msg);
        }
        const refreshed = await bridge.getState().catch(() => null);
        if (refreshed) setNormalizedState(refreshed);
      } finally {
        stopRequestedRef.current = false;
        setStreamingByConversation((prev) => {
          const next = { ...prev };
          delete next[convId!];
          return next;
        });
        setIsSending(false);
      }
    },
    [activeConversationId, pushToast, setNormalizedState, state?.settings.voice.ttsEnabled],
  );

  const refreshMicDevices = useCallback(async () => {
    const res = await enumerateAudioInputDevices();
    if (res.supported) {
      setMicDevices(res.devices);
    }
    return res;
  }, []);

  const cleanupAudioGraph = useCallback(async () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioProcessorRef.current) {
      audioProcessorRef.current.onaudioprocess = null;
      try {
        audioProcessorRef.current.disconnect();
      } catch {
        // already disconnected
      }
      audioProcessorRef.current = null;
    }
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.disconnect();
      } catch {
        // already disconnected
      }
      audioSourceRef.current = null;
    }
    if (audioGainRef.current) {
      try {
        audioGainRef.current.disconnect();
      } catch {
        // already disconnected
      }
      audioGainRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore track stop failures
        }
      });
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      await ctx.close().catch(() => {});
    }
  }, []);

  useEffect(() => {
    return () => {
      void cleanupAudioGraph();
    };
  }, [cleanupAudioGraph]);

  const stopMicCaptureAndTranscribe = useCallback(async () => {
    if (micSessionLockRef.current) return;
    micSessionLockRef.current = true;
    const bridge = getBridge();
    const chunks = recordedChunksRef.current;
    recordedChunksRef.current = [];
    const sampleRate = audioCtxRef.current?.sampleRate ?? 48000;

    try {
      await cleanupAudioGraph();
      const updatedStatus = await bridge.voiceSetMicActive(false).catch(() => null);
      if (updatedStatus) setVoiceStatus(updatedStatus);
      setSpeechAmplitude(0);

      const merged = mergeFloat32Chunks(chunks);
      if (merged.length < Math.floor(sampleRate * 0.2)) {
        setFaceState("idle");
        pushToast(
          "info",
          "Recording too short",
          "Speak for at least half a second while the microphone is active.",
        );
        return;
      }

      setIsTranscribing(true);
      setFaceState("thinking");

      const resampled = downsampleFloat32(merged, sampleRate, 16000);
      const wavBytes = encodeWavPcm16(resampled, 16000);
      const res = await bridge.voiceTranscribeWav(wavBytes);
      if (!res.ok) {
        const errText = res.error || "Speech transcription failed.";
        setLastError(errText);
        setFaceState("error");
        pushToast("error", "Speech transcription failed", errText);
        return;
      }

      const transcript = res.text.trim();
      if (!transcript) {
        setFaceState("idle");
        pushToast(
          "info",
          "No speech detected",
          "Speak clearly into your microphone and try again.",
        );
        return;
      }

      setVoiceTranscript({
        id: crypto.randomUUID(),
        text: transcript,
        engine: res.engine,
        mode: res.mode,
      });
      setFaceState("happy");
      window.setTimeout(() => {
        setFaceState((prev) => (prev === "happy" ? "idle" : prev));
      }, 1200);
      pushToast("success", "Speech transcribed", `${res.engine} · Review or edit before sending.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Speech transcription failed.";
      setLastError(msg);
      setFaceState("error");
      pushToast("error", "Speech transcription failed", msg);
    } finally {
      setIsTranscribing(false);
      micSessionLockRef.current = false;
    }
  }, [cleanupAudioGraph, pushToast]);

  const handleToggleMic = async () => {
    if (micSessionLockRef.current || isTranscribing) return;
    const bridge = getBridge();
    if (voiceStatus?.micActive || micStreamRef.current) {
      await stopMicCaptureAndTranscribe();
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      const msg = "Microphone capture API (navigator.mediaDevices) is unavailable in this window.";
      setLastError(msg);
      setFaceState("error");
      pushToast("error", "Microphone unavailable", msg);
      return;
    }

    try {
      setLastError(null);
      const devCheck = await refreshMicDevices();
      if (devCheck.supported && devCheck.devices.length === 0) {
        const msg =
          "No microphone was detected. Connect a microphone or check Windows Sound input settings and try again.";
        setLastError(msg);
        setFaceState("error");
        pushToast("error", "No microphone connected", msg);
        return;
      }

      if (voiceStatus?.speaking && state?.settings.voice.bargeInEnabled) {
        await bridge.voiceStopSpeaking();
      }

      const preferredDeviceId = state?.settings.voice.micDeviceId;
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(
          buildAudioConstraints(preferredDeviceId),
        );
      } catch (constraintErr) {
        if (
          preferredDeviceId &&
          constraintErr &&
          typeof constraintErr === "object" &&
          "name" in constraintErr &&
          constraintErr.name === "OverconstrainedError"
        ) {
          stream = await navigator.mediaDevices.getUserMedia(buildAudioConstraints());
        } else {
          throw constraintErr;
        }
      }

      micStreamRef.current = stream;
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => {});
      }

      const source = audioCtx.createMediaStreamSource(stream);
      audioSourceRef.current = source;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      audioProcessorRef.current = processor;
      recordedChunksRef.current = [];
      processor.onaudioprocess = (e) => {
        const data = e.inputBuffer.getChannelData(0);
        recordedChunksRef.current.push(new Float32Array(data));
      };

      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      audioGainRef.current = silentGain;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      void refreshMicDevices();

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const pollLevel = () => {
        analyser.getByteTimeDomainData(freqData);
        const rms = calculateRmsAmplitude(freqData);
        setSpeechAmplitude(rms);
        const nowMs = performance.now();
        if (
          rms > 0.08 &&
          bargeInEnabledRef.current &&
          voiceSpeakingRef.current &&
          nowMs - lastBargeInMsRef.current > 600
        ) {
          lastBargeInMsRef.current = nowMs;
          void bridge.voiceStopSpeaking();
        }
        rafRef.current = requestAnimationFrame(pollLevel);
      };
      rafRef.current = requestAnimationFrame(pollLevel);

      const updatedStatus = await bridge.voiceSetMicActive(true);
      setVoiceStatus(updatedStatus);
      setFaceState("listening");
    } catch (err) {
      await cleanupAudioGraph();
      const updatedStatus = await bridge.voiceSetMicActive(false).catch(() => null);
      if (updatedStatus) setVoiceStatus(updatedStatus);
      const msg = classifyMicrophoneError(err);
      setLastError(msg);
      setFaceState("error");
      pushToast("error", "Microphone capture failed", msg);
    }
  };

  if (initError) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#060709] p-6 text-[#E2E8F0]">
        <div className="w-full max-w-lg space-y-4 rounded-2xl border border-red-500/35 bg-[#0F1014] p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <OnyxLogo size={24} accentColor="#EF4444" />
            <div>
              <div className="font-mono text-[11px] uppercase tracking-widest text-red-400">
                Initialization Error
              </div>
              <h1 className="font-display text-base font-semibold text-[#E4E7EC]">
                Unable to Connect to ONYX Desktop Backend
              </h1>
            </div>
          </div>
          <p className="rounded-lg border border-red-500/30 bg-[#060709] p-3 font-mono text-xs text-red-300">
            {initError}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#060709] hover:bg-[#38BDF8]/90"
            >
              Retry Connection
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg border border-[#262A33] bg-[#171A20] px-4 py-2 text-xs text-[#E2E8F0] hover:border-[#38BDF8]/50"
            >
              Reload Window
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-5 bg-[#060709] p-6">
        <div className="flex items-center gap-3">
          <OnyxLogo size={26} />
          <span className="font-display text-lg font-bold tracking-[0.22em] text-[#E4E7EC]">
            ONYX
          </span>
        </div>
        <div className="w-64 space-y-2">
          <SkeletonBlock className="h-3 w-full rounded" />
          <SkeletonBlock className="h-3 w-2/3 mx-auto rounded" />
        </div>
        <p className="font-mono text-xs text-[#94A3B8]">Initializing desktop workspace…</p>
      </div>
    );
  }

  if (isFloatingFace) {
    return (
      <Suspense fallback={<div className="h-screen w-screen bg-[#060709]" />}>
        <FloatingFaceView
          faceState={state.settings.privateMode ? "private" : faceState}
          speechAmplitude={speechAmplitude}
          customization={state.settings.faceCustomization}
          onClose={() => {
            void getBridge()
              .updateSettings({
                background: { ...state.settings.background, showFloatingFace: false },
              })
              .then(setNormalizedState);
          }}
        />
      </Suspense>
    );
  }

  const bridge = getBridge();
  if (!state.settings.onboardingCompleted) {
    return (
      <MotionConfig reducedMotion="user">
        <Suspense fallback={<WorkspaceSkeleton />}>
          <SetupWizard
            state={state}
            localRuntimes={localRuntimes}
            onUpdateSettings={async (patch) => {
              const next = await bridge.updateSettings(patch);
              setNormalizedState(next);
            }}
            onSaveApiKey={async (id, key) => {
              const res = await bridge.saveApiKey(id, key);
              await refreshAll();
              return res;
            }}
            onTestProvider={async (id) => {
              const res = await bridge.testProvider(id);
              await refreshAll();
              return res;
            }}
            onProbeLocalRuntimes={async () => {
              const diag = await bridge.probeLocalRuntimes();
              setLocalRuntimes(normalizeRendererLocalRuntimes(diag));
              await refreshAll();
            }}
            onOpenExternalUrl={async (url) => {
              await bridge.openExternalUrl(url);
            }}
            onComplete={async () => {
              const next = await bridge.updateSettings({ onboardingCompleted: true });
              setNormalizedState(next);
              setActiveNav("home");
              pushToast("success", "ONYX setup complete", "Desktop workspace is ready.");
            }}
            onSkip={async () => {
              const next = await bridge.updateSettings({ onboardingCompleted: true });
              setNormalizedState(next);
              setActiveNav("home");
            }}
          />
        </Suspense>
      </MotionConfig>
    );
  }

  const pendingApprovalsCount =
    state.approvals.length + state.agentApprovals.filter((a) => a.status === "pending").length;

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`flex h-screen w-screen overflow-hidden ${
          state.settings.privateMode ? "bg-[#0B0714]" : "bg-[#060709]"
        } text-[#E2E8F0]`}
      >
        <Sidebar
          active={activeNav}
          collapsed={sidebarCollapsed}
          mode={state.settings.operatingMode}
          privateMode={state.settings.privateMode}
          micActive={Boolean(voiceStatus?.micActive)}
          pendingApprovalsCount={pendingApprovalsCount}
          onSelect={setActiveNav}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onEmergencyStop={() => {
            recordedChunksRef.current = [];
            void cleanupAudioGraph();
            void bridge.emergencyStop().then((next) => {
              setNormalizedState(next);
              setIsSending(false);
              setIsTranscribing(false);
              setFaceState("serious");
              pushToast("warning", "Emergency stop triggered", "Paused active tasks & audio.");
            });
          }}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar
            state={state}
            activeNav={activeNav}
            searchOpen={searchOpen}
            onOpenSearch={() => setSearchOpen(true)}
            onCloseSearch={() => setSearchOpen(false)}
            onNavigate={setActiveNav}
            onSelectConversation={(id) => {
              setActiveConversationId(id);
              setActiveNav("assistant");
            }}
            onTogglePrivateMode={() => {
              const nextPrivate = !state.settings.privateMode;
              void bridge.updateSettings({ privateMode: nextPrivate }).then((next) => {
                setNormalizedState(next);
                pushToast(
                  nextPrivate ? "info" : "success",
                  nextPrivate ? "Private Mode active" : "Private Mode disabled",
                  nextPrivate
                    ? "Stealth palette enabled; memory injection paused."
                    : "Returned to standard workspace theme.",
                );
              });
            }}
          />

          <main className="min-h-0 flex-1 overflow-y-auto">
            {lastError && (
              <div className="mx-6 mt-4">
                <InlineAlert tone="error" onDismiss={() => setLastError(null)}>
                  {lastError}
                </InlineAlert>
              </div>
            )}

            <AnimatePresence mode="wait">
              <motion.div
                key={activeNav}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="h-full"
              >
                <Suspense fallback={<WorkspaceSkeleton />}>
                  {activeNav === "home" && (
                    <HomeView
                      state={state}
                      metrics={metrics}
                      voiceStatus={voiceStatus}
                      isTranscribing={isTranscribing}
                      voiceTranscript={voiceTranscript}
                      faceState={faceState}
                      speechAmplitude={speechAmplitude}
                      isSending={isSending}
                      onNavigate={setActiveNav}
                      onOpenConversation={(id) => {
                        setActiveConversationId(id);
                        setActiveNav("assistant");
                      }}
                      onQuickPrompt={async (prompt) => {
                        if (isSending) return;
                        let convId: string | undefined = activeConversationId ?? undefined;
                        if (!convId) {
                          const conv = await bridge.createConversation(prompt.slice(0, 40));
                          convId = String(conv.id);
                          setActiveConversationId(convId);
                        }
                        setActiveNav("assistant");
                        await handleSendPrompt(prompt, { conversationId: convId });
                      }}
                      onToggleMic={() => void handleToggleMic()}
                      onToggleFloatingFace={() =>
                        void bridge
                          .updateSettings({
                            background: {
                              ...state.settings.background,
                              showFloatingFace: !state.settings.background.showFloatingFace,
                            },
                          })
                          .then(setNormalizedState)
                      }
                      onUpdateFaceCustomization={(faceCustomization) =>
                        void bridge.updateSettings({ faceCustomization }).then(setNormalizedState)
                      }
                    />
                  )}

                  {activeNav === "assistant" && (
                    <AssistantView
                      state={state}
                      activeConversationId={activeConversationId}
                      streamingText={
                        activeConversationId
                          ? (streamingByConversation[activeConversationId] ?? "")
                          : ""
                      }
                      isGenerating={isSending}
                      isTranscribing={isTranscribing}
                      voiceStatus={voiceStatus}
                      voiceTranscript={voiceTranscript}
                      onRefreshState={setNormalizedState}
                      onSelectConversation={setActiveConversationId}
                      onSendPrompt={handleSendPrompt}
                      onStopGeneration={() => {
                        stopRequestedRef.current = true;
                        setFaceState("idle");
                        void bridge.stopGeneration().finally(() => {
                          setIsSending(false);
                        });
                      }}
                      onToggleMic={() => void handleToggleMic()}
                      onOpenVoiceSettings={() => setActiveNav("settings")}
                      onNavigateCommand={(section) => {
                        if (VALID_SECTIONS.has(section as NavSectionId)) {
                          setActiveNav(section as NavSectionId);
                        }
                      }}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "intelligence" && (
                    <IntelligenceView
                      state={state}
                      onUpdateSettings={async (patch) => {
                        const next = await bridge.updateSettings(patch);
                        setNormalizedState(next);
                      }}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "agents" && (
                    <AgentsView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "tools" && (
                    <ToolsView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "computer" && (
                    <ComputerControlView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "research" && (
                    <ResearchView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "coding" && (
                    <CodingStudioView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "projects" && (
                    <ProjectsView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNavigate={setActiveNav}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "outputs" && (
                    <OutputsView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "learning" && (
                    <LearningView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "hardware" && (
                    <HardwareView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "activity" && (
                    <ActivityCenterView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                      onEmergencyStop={() => {
                        void bridge.emergencyStop().then((next) => {
                          setNormalizedState(next);
                          pushToast("warning", "Emergency stop triggered", "Paused active tasks.");
                        });
                      }}
                    />
                  )}

                  {activeNav === "health" && (
                    <HealthCenterView state={state} onNotify={pushToast} />
                  )}

                  {activeNav === "mission-control" && (
                    <MissionControlView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "creator-studio" && (
                    <CreatorStudioView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "knowledge-library" && (
                    <KnowledgeLibraryView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "memory" && (
                    <MemoryView
                      state={state}
                      onRefreshState={setNormalizedState}
                      onNotify={pushToast}
                    />
                  )}

                  {activeNav === "integrations" && (
                    <IntegrationsView
                      state={state}
                      onDetectIntegrations={async () => {
                        await bridge.detectIntegrations();
                        await refreshAll();
                        pushToast("info", "Integration scan complete");
                      }}
                      onToggleIntegration={async (id, enabled) => {
                        await bridge.toggleIntegration(id, enabled);
                        await refreshAll();
                      }}
                      onLaunchIntegration={async (id) => {
                        const res = await bridge.launchIntegration(id);
                        await refreshAll();
                        return res;
                      }}
                      onTogglePermission={async (
                        key: PermissionKey,
                        enabled,
                        requireConfirmation,
                      ) => {
                        const next = await bridge.togglePermission(
                          key,
                          enabled,
                          requireConfirmation,
                        );
                        setNormalizedState(next);
                      }}
                    />
                  )}

                  {activeNav === "ai-models" && (
                    <AiModelsView
                      state={state}
                      localRuntimes={localRuntimes}
                      ollamaCatalog={ollamaCatalog}
                      diskSpace={diskSpace}
                      pullProgress={pullProgress}
                      onUpdateMode={async (
                        operatingMode: OperatingMode,
                        autoAllowLocalFallback,
                      ) => {
                        const next = await bridge.updateSettings({
                          operatingMode,
                          ...(autoAllowLocalFallback !== undefined
                            ? { autoAllowLocalFallback }
                            : {}),
                        });
                        setNormalizedState(next);
                        pushToast("info", `Operating mode set to ${operatingMode.toUpperCase()}`);
                      }}
                      onUpdateSettings={async (patch) => {
                        const next = await bridge.updateSettings(patch);
                        setNormalizedState(next);
                      }}
                      onUpdateProvider={async (id, patch) => {
                        const next = await bridge.updateProvider(id, patch);
                        setNormalizedState(next);
                      }}
                      onSaveApiKey={async (id, key) => {
                        const res = await bridge.saveApiKey(id, key);
                        await refreshAll();
                        return res;
                      }}
                      onDeleteApiKey={async (id) => {
                        const next = await bridge.deleteApiKey(id);
                        setNormalizedState(next);
                        pushToast("info", `API key deleted for ${id}`);
                      }}
                      onTestProvider={async (id) => {
                        const res = await bridge.testProvider(id);
                        await refreshAll();
                        return res;
                      }}
                      onRefreshModels={async (id) => {
                        await bridge.refreshModels(id);
                        await refreshAll();
                      }}
                      onRefreshAllModels={async () => {
                        const next = await bridge.refreshAllModels();
                        setNormalizedState(next);
                      }}
                      onInspectModel={async (providerId, modelId) => {
                        return bridge.inspectModel(providerId, modelId);
                      }}
                      onDeleteOllamaModel={async (modelId) => {
                        const next = await bridge.deleteOllamaModel(modelId);
                        setNormalizedState(next);
                      }}
                      onProbeLocalRuntimes={async () => {
                        const diag = await bridge.probeLocalRuntimes();
                        setLocalRuntimes(normalizeRendererLocalRuntimes(diag));
                        await refreshAll();
                      }}
                      onPullOllamaModel={async (modelId) => {
                        const next = await bridge.pullOllamaModel(modelId);
                        setNormalizedState(next);
                        await refreshAll();
                        pushToast("success", "Ollama model installed", modelId);
                      }}
                      onCancelOllamaPull={async (modelId) => {
                        await bridge.cancelOllamaPull(modelId);
                        pushToast("warning", "Model download cancelled", modelId);
                      }}
                      onSetDefaultModel={async (providerId, modelId) => {
                        const next = await bridge.updateSettings({
                          activeProviderId: providerId,
                          activeModelId: modelId,
                        });
                        setNormalizedState(next);
                        pushToast("success", "Active model updated", `${providerId} / ${modelId}`);
                      }}
                      onToggleFavoriteModel={async (providerId, modelId) => {
                        const key = `${providerId}:${modelId}`;
                        const exists = state.settings.favoriteModelKeys.includes(key);
                        const nextKeys = exists
                          ? state.settings.favoriteModelKeys.filter((k) => k !== key)
                          : [...state.settings.favoriteModelKeys, key];
                        const next = await bridge.updateSettings({ favoriteModelKeys: nextKeys });
                        setNormalizedState(next);
                      }}
                      onOpenExternalUrl={async (url) => {
                        await bridge.openExternalUrl(url);
                      }}
                    />
                  )}

                  {activeNav === "system-monitor" && (
                    <SystemMonitorView
                      state={state}
                      metrics={metrics}
                      voiceStatus={voiceStatus}
                      onRefreshMetrics={async () => {
                        const next = await bridge.systemMetrics();
                        setMetrics(next);
                      }}
                    />
                  )}

                  {activeNav === "settings" && (
                    <SettingsView
                      state={state}
                      voiceStatus={voiceStatus}
                      micDevices={micDevices}
                      updateState={updateState}
                      backups={backups}
                      onUpdateSettings={async (patch: Partial<AppSettings>) => {
                        const next = await bridge.updateSettings(patch);
                        setNormalizedState(next);
                        const v = await bridge.voiceStatus().catch(() => null);
                        if (v) setVoiceStatus(v);
                      }}
                      onRefreshMicDevices={async () => {
                        await refreshMicDevices();
                        const v = await bridge.voiceStatus().catch(() => null);
                        if (v) setVoiceStatus(v);
                      }}
                      onSaveSttApiKey={async (target, apiKey) => {
                        const res = await bridge.saveSttApiKey(target, apiKey);
                        const v = await bridge.voiceStatus().catch(() => null);
                        if (v) setVoiceStatus(v);
                        return res;
                      }}
                      onDeleteSttApiKey={async (target) => {
                        const v = await bridge.deleteSttApiKey(target);
                        setVoiceStatus(v);
                      }}
                      onResetSettings={async () => {
                        const next = await bridge.resetSettings();
                        setNormalizedState(next);
                        pushToast("warning", "Settings reset to defaults");
                      }}
                      onNavigate={setActiveNav}
                      onAddMemory={async (content, category) => {
                        const next = await bridge.addMemory(content, category);
                        setNormalizedState(next);
                      }}
                      onUpdateMemory={async (id, patch) => {
                        const next = await bridge.updateMemory(id, patch);
                        setNormalizedState(next);
                      }}
                      onDeleteMemory={async (id) => {
                        const next = await bridge.deleteMemory(id);
                        setNormalizedState(next);
                      }}
                      onRestoreConversation={async (id) => {
                        const next = await bridge.restoreConversation(id);
                        setNormalizedState(next);
                        pushToast("success", "Conversation restored");
                      }}
                      onPurgeConversation={async (id) => {
                        const next = await bridge.purgeConversation(id);
                        setNormalizedState(next);
                        pushToast("info", "Conversation permanently deleted");
                      }}
                      onRestoreProject={async (id) => {
                        const next = await bridge.restoreDeletedProject(id);
                        setNormalizedState(next);
                        pushToast("success", "Project restored");
                      }}
                      onCreateBackup={async () => {
                        await bridge.createBackup("manual");
                        const next = await bridge.listBackups();
                        setBackups(next);
                        pushToast("success", "Manual backup snapshot created");
                      }}
                      onRestoreBackup={async (filePath) => {
                        const next = await bridge.restoreBackup(filePath);
                        setNormalizedState(next);
                        pushToast("success", "Workspace restored from backup");
                      }}
                      onCheckUpdates={async () => {
                        const next = await bridge.checkUpdates();
                        setUpdateState(next);
                      }}
                      onOpenExternalUrl={async (url) => {
                        await bridge.openExternalUrl(url);
                      }}
                      onQuitApp={async () => {
                        await bridge.quitApp();
                      }}
                      onNotify={pushToast}
                    />
                  )}
                </Suspense>
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </div>
    </MotionConfig>
  );
}
