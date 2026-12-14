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

const AiModelsView = lazy(() =>
  import("./views/AiModelsView").then((m) => ({ default: m.AiModelsView })),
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
const KnowledgeLibraryView = lazy(() =>
  import("./views/KnowledgeLibraryView").then((m) => ({ default: m.KnowledgeLibraryView })),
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

function encodeWavPcm16(samples: Float32Array, sampleRate: number): Uint8Array {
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

const VALID_SECTIONS = new Set<NavSectionId>([
  "home",
  "assistant",
  "mission-control",
  "creator-studio",
  "knowledge-library",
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
  const [faceState, setFaceState] = useState<FaceState>("idle");
  const [speechAmplitude, setSpeechAmplitude] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);
  const [initError, setInitError] = useState<string | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recordedChunksRef = useRef<Float32Array[]>([]);
  const rafRef = useRef<number | null>(null);
  const stopRequestedRef = useRef(false);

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

    const interval = window.setInterval(async () => {
      try {
        const [m, v] = await Promise.all([bridge.systemMetrics(), bridge.voiceStatus()]);
        setMetrics(m);
        setVoiceStatus(v);
      } catch {
        // Ignore transient poll errors
      }
    }, 3000);

    return () => {
      offToken();
      offPull();
      window.clearInterval(interval);
    };
  }, [refreshAll]);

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

  const stopMicCaptureAndTranscribe = useCallback(
    async (convId: string | null) => {
      const bridge = getBridge();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const chunks = recordedChunksRef.current;
      recordedChunksRef.current = [];
      const sampleRate = audioCtxRef.current?.sampleRate ?? 16000;

      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      await audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;

      const updatedStatus = await bridge.voiceSetMicActive(false);
      setVoiceStatus(updatedStatus);
      setSpeechAmplitude(0);
      setFaceState("idle");

      if (chunks.length === 0) return;
      const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
      if (totalLen < sampleRate * 0.25) return;
      const merged = new Float32Array(totalLen);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      const wavBytes = encodeWavPcm16(merged, sampleRate);
      const res = await bridge.voiceTranscribeWav(wavBytes);
      if (!res.ok) {
        setLastError(res.error || "Local speech transcription failed.");
        return;
      }
      if (res.text && convId) {
        await handleSendPrompt(res.text, { conversationId: convId });
      }
    },
    [handleSendPrompt],
  );

  const handleToggleMic = async () => {
    const bridge = getBridge();
    if (voiceStatus?.micActive) {
      await stopMicCaptureAndTranscribe(activeConversationId);
      return;
    }

    try {
      setLastError(null);
      if (voiceStatus?.speaking && state?.settings.voice.bargeInEnabled) {
        await bridge.voiceStopSpeaking();
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      recordedChunksRef.current = [];
      processor.onaudioprocess = (e) => {
        const data = e.inputBuffer.getChannelData(0);
        recordedChunksRef.current.push(new Float32Array(data));
      };
      source.connect(processor);
      processor.connect(audioCtx.destination);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const pollLevel = () => {
        analyser.getByteTimeDomainData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i += 1) {
          const v = ((freqData[i] ?? 128) - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / freqData.length);
        setSpeechAmplitude(Math.min(1, rms * 4));
        if (rms > 0.08 && state?.settings.voice.bargeInEnabled) {
          void bridge.voiceStopSpeaking();
        }
        rafRef.current = requestAnimationFrame(pollLevel);
      };
      rafRef.current = requestAnimationFrame(pollLevel);

      const updatedStatus = await bridge.voiceSetMicActive(true);
      setVoiceStatus(updatedStatus);
      setFaceState("listening");
    } catch (err) {
      setLastError(
        err instanceof Error
          ? `Microphone unavailable: ${err.message}`
          : "Microphone access was denied or unavailable.",
      );
      setFaceState("error");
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

  const pendingApprovalsCount = state.approvals.length;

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
            void bridge.emergencyStop().then((next) => {
              setNormalizedState(next);
              setIsSending(false);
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
                      voiceStatus={voiceStatus}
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
                      onNavigateCommand={(section) => {
                        if (VALID_SECTIONS.has(section as NavSectionId)) {
                          setActiveNav(section as NavSectionId);
                        }
                      }}
                      onNotify={pushToast}
                    />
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
                      updateState={updateState}
                      backups={backups}
                      onUpdateSettings={async (patch: Partial<AppSettings>) => {
                        const next = await bridge.updateSettings(patch);
                        setNormalizedState(next);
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
