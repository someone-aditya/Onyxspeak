import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AppSettings,
  AttachmentRef,
  FaceState,
  LocalRuntimeDiagnostic,
  NavSectionId,
  OperatingMode,
  PermissionKey,
  ProviderId,
  SystemMetrics,
  UpdateState,
  VoiceEngineStatus,
} from "../../../shared/types";
import { Sidebar } from "./components/Sidebar";
import { getBridge, type DesktopAppState } from "./types";
import { AiModelsView } from "./views/AiModelsView";
import { AssistantView } from "./views/AssistantView";
import { CreatorStudioView } from "./views/CreatorStudioView";
import { FloatingFaceView } from "./views/FloatingFaceView";
import { HomeView } from "./views/HomeView";
import { IntegrationsView } from "./views/IntegrationsView";
import { KnowledgeLibraryView } from "./views/KnowledgeLibraryView";
import { MissionControlView } from "./views/MissionControlView";
import { SettingsView } from "./views/SettingsView";
import { SystemMonitorView } from "./views/SystemMonitorView";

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
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceEngineStatus | null>(null);
  const [localRuntimes, setLocalRuntimes] = useState<{
    ollama: LocalRuntimeDiagnostic;
    lmstudio: LocalRuntimeDiagnostic;
  } | null>(null);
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

  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recordedChunksRef = useRef<Float32Array[]>([]);
  const rafRef = useRef<number | null>(null);

  const refreshAll = useCallback(async () => {
    const bridge = getBridge();
    const [nextState, nextVoice, nextMetrics, nextUpdates, nextBackups] = await Promise.all([
      bridge.getState(),
      bridge.voiceStatus(),
      bridge.systemMetrics(),
      bridge.getUpdateState(),
      bridge.listBackups(),
    ]);
    const typedState = nextState as DesktopAppState;
    setState(typedState);
    setVoiceStatus(nextVoice);
    setMetrics(nextMetrics);
    setUpdateState(nextUpdates);
    setBackups(nextBackups);

    setActiveConversationId((prev) => {
      const active = typedState.conversations.filter((c) => !c.deletedAt);
      if (prev && active.some((c) => c.id === prev)) return prev;
      return active[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    void refreshAll();
    const bridge = getBridge();
    const offToken = bridge.onChatToken(({ conversationId, delta }) => {
      setFaceState("speaking");
      setStreamingByConversation((prev) => ({
        ...prev,
        [conversationId]: (prev[conversationId] ?? "") + delta,
      }));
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
        setState(res.state);
        setStreamingByConversation((prev) => {
          const next = { ...prev };
          delete next[convId!];
          return next;
        });
        if (state?.settings.voice.ttsEnabled && res.fullText) {
          setFaceState("speaking");
          await bridge.voiceSpeak(res.fullText);
        }
        setFaceState("happy");
        window.setTimeout(() => setFaceState("idle"), 1500);
      } catch (err) {
        setLastError(err instanceof Error ? err.message : "Failed to send message.");
        setFaceState("error");
        const refreshed = await bridge.getState();
        setState(refreshed);
      } finally {
        setIsSending(false);
      }
    },
    [activeConversationId, state?.settings.voice.ttsEnabled],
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

  if (!state) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#060709] text-sm text-[#94A3B8]">
        Initializing ONYX Desktop…
      </div>
    );
  }

  if (isFloatingFace) {
    return (
      <FloatingFaceView
        faceState={state.settings.privateMode ? "private" : faceState}
        speechAmplitude={speechAmplitude}
        customization={state.settings.faceCustomization}
        onClose={() => {
          void getBridge()
            .updateSettings({
              background: { ...state.settings.background, showFloatingFace: false },
            })
            .then(setState);
        }}
      />
    );
  }

  const bridge = getBridge();
  const pendingApprovalsCount = state.approvals.length;

  return (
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
            setState(next);
            setIsSending(false);
            setFaceState("serious");
          });
        }}
      />

      <main className="flex-1 overflow-y-auto">
        {lastError && (
          <div className="mx-6 mt-4 flex items-center justify-between rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
            <span>{lastError}</span>
            <button
              type="button"
              onClick={() => setLastError(null)}
              className="text-red-300 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeNav === "home" && (
          <HomeView
            state={state}
            metrics={metrics}
            voiceStatus={voiceStatus}
            faceState={faceState}
            speechAmplitude={speechAmplitude}
            onNavigate={setActiveNav}
            onQuickPrompt={async (prompt) => {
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
                .then(setState)
            }
            onUpdateFaceCustomization={(faceCustomization) =>
              void bridge.updateSettings({ faceCustomization }).then(setState)
            }
          />
        )}

        {activeNav === "assistant" && (
          <AssistantView
            state={state}
            activeConversationId={activeConversationId}
            streamingText={
              activeConversationId ? (streamingByConversation[activeConversationId] ?? "") : ""
            }
            isGenerating={isSending}
            voiceStatus={voiceStatus}
            onRefreshState={setState}
            onSelectConversation={setActiveConversationId}
            onSendPrompt={handleSendPrompt}
            onStopGeneration={() =>
              void bridge.stopGeneration().then(() => {
                setIsSending(false);
                setFaceState("idle");
              })
            }
            onToggleMic={() => void handleToggleMic()}
            onNavigateCommand={(section) => {
              if (VALID_SECTIONS.has(section as NavSectionId)) {
                setActiveNav(section as NavSectionId);
              }
            }}
          />
        )}

        {activeNav === "mission-control" && (
          <MissionControlView state={state} onRefreshState={setState} />
        )}

        {activeNav === "creator-studio" && (
          <CreatorStudioView state={state} onRefreshState={setState} />
        )}

        {activeNav === "knowledge-library" && (
          <KnowledgeLibraryView state={state} onRefreshState={setState} />
        )}

        {activeNav === "integrations" && (
          <IntegrationsView
            state={state}
            onDetectIntegrations={async () => {
              await bridge.detectIntegrations();
              await refreshAll();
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
            onTogglePermission={async (key: PermissionKey, enabled, requireConfirmation) => {
              const next = await bridge.togglePermission(key, enabled, requireConfirmation);
              setState(next);
            }}
          />
        )}

        {activeNav === "ai-models" && (
          <AiModelsView
            state={state}
            localRuntimes={localRuntimes}
            onUpdateMode={async (operatingMode: OperatingMode, autoAllowLocalFallback) => {
              const next = await bridge.updateSettings({
                operatingMode,
                ...(autoAllowLocalFallback !== undefined ? { autoAllowLocalFallback } : {}),
              });
              setState(next);
            }}
            onUpdateProvider={async (id, patch) => {
              const next = await bridge.updateProvider(id, patch);
              setState(next);
            }}
            onSaveApiKey={async (id, key) => {
              const res = await bridge.saveApiKey(id, key);
              await refreshAll();
              return res;
            }}
            onDeleteApiKey={async (id) => {
              const next = await bridge.deleteApiKey(id);
              setState(next);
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
              setLocalRuntimes(diag);
              await refreshAll();
            }}
            onSetDefaultModel={async (providerId, modelId) => {
              const next = await bridge.updateSettings({
                activeProviderId: providerId,
                activeModelId: modelId,
              });
              setState(next);
            }}
            onToggleFavoriteModel={async (providerId, modelId) => {
              const key = `${providerId}:${modelId}`;
              const exists = state.settings.favoriteModelKeys.includes(key);
              const nextKeys = exists
                ? state.settings.favoriteModelKeys.filter((k) => k !== key)
                : [...state.settings.favoriteModelKeys, key];
              const next = await bridge.updateSettings({ favoriteModelKeys: nextKeys });
              setState(next);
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
              setState(next);
            }}
            onResetSettings={async () => {
              const next = await bridge.resetSettings();
              setState(next);
            }}
            onNavigate={setActiveNav}
            onAddMemory={async (content, category) => {
              const next = await bridge.addMemory(content, category);
              setState(next);
            }}
            onUpdateMemory={async (id, patch) => {
              const next = await bridge.updateMemory(id, patch);
              setState(next);
            }}
            onDeleteMemory={async (id) => {
              const next = await bridge.deleteMemory(id);
              setState(next);
            }}
            onRestoreConversation={async (id) => {
              const next = await bridge.restoreConversation(id);
              setState(next);
            }}
            onPurgeConversation={async (id) => {
              const next = await bridge.purgeConversation(id);
              setState(next);
            }}
            onRestoreProject={async (id) => {
              const next = await bridge.restoreDeletedProject(id);
              setState(next);
            }}
            onCreateBackup={async () => {
              await bridge.createBackup("manual");
              const next = await bridge.listBackups();
              setBackups(next);
            }}
            onRestoreBackup={async (filePath) => {
              const next = await bridge.restoreBackup(filePath);
              setState(next);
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
          />
        )}
      </main>
    </div>
  );
}
