import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Bell,
  Bot,
  FolderKanban,
  Mic,
  MicOff,
  Rocket,
  Send,
  Sparkles,
  Wand2,
  Wifi,
  WifiOff,
} from "lucide-react";
import type {
  FaceState,
  NavSectionId,
  SystemMetrics,
  VoiceEngineStatus,
} from "../../../../shared/types";
import { LazyDesktopFace } from "../components/LazyDesktopFace";
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  ProgressBar,
  StatusTag,
} from "../components/ui/Primitives";
import type { DesktopAppState } from "../types";

interface HomeViewProps {
  state: DesktopAppState;
  metrics: SystemMetrics | null;
  voiceStatus: VoiceEngineStatus | null;
  isTranscribing?: boolean;
  voiceTranscript?: {
    id: string;
    text: string;
    engine: string;
    mode: "local" | "cloud";
  } | null;
  faceState: FaceState;
  speechAmplitude: number;
  isSending?: boolean;
  onNavigate: (section: NavSectionId) => void;
  onOpenConversation: (id: string) => void;
  onQuickPrompt: (prompt: string) => void;
  onToggleMic: () => void;
  onToggleFloatingFace: () => void;
  onUpdateFaceCustomization: (next: DesktopAppState["settings"]["faceCustomization"]) => void;
}

export function HomeView({
  state,
  metrics,
  voiceStatus,
  isTranscribing = false,
  voiceTranscript = null,
  faceState,
  speechAmplitude,
  isSending = false,
  onNavigate,
  onOpenConversation,
  onQuickPrompt,
  onToggleMic,
  onToggleFloatingFace,
  onUpdateFaceCustomization,
}: HomeViewProps) {
  const [prompt, setPrompt] = useState("");
  const lastTranscriptIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!voiceTranscript || voiceTranscript.id === lastTranscriptIdRef.current) return;
    lastTranscriptIdRef.current = voiceTranscript.id;
    setPrompt((prev) => {
      const base = prev.trimEnd();
      return base ? `${base} ${voiceTranscript.text}` : voiceTranscript.text;
    });
  }, [voiceTranscript]);
  const profile = state.settings.profiles.find((p) => p.id === state.settings.activeProfileId);
  const activeProvider = state.providers[state.settings.activeProviderId];
  const recentConversations = state.conversations.filter((c) => !c.deletedAt).slice(0, 4);
  const recentProjects = state.projects.filter((p) => !p.deletedAt).slice(0, 4);
  const activeTasks = state.tasks.filter((t) => t.status === "running" || t.status === "queued");
  const unreadNotifications = state.notifications.slice(0, 4);

  const submitQuick = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isSending) return;
    setPrompt("");
    onQuickPrompt(trimmed);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow={`${profile?.assistantName || "ONYX"} Intelligence Workspace`}
        title={`Welcome back, ${profile?.name || "Primary Profile"}`}
        description="Command console, live digital presence, and local desktop orchestration."
        actions={
          <>
            <Button variant="secondary" onClick={() => onNavigate("ai-models")}>
              {state.settings.operatingMode === "offline" ? (
                <WifiOff className="size-3.5 text-[#A78BFA]" />
              ) : (
                <Wifi className="size-3.5 text-[#38BDF8]" />
              )}
              <span className="text-[#94A3B8]">Provider:</span>
              <span className="font-semibold text-[#38BDF8]">{activeProvider?.name}</span>
              <span className="font-mono text-[#94A3B8]">
                · {state.settings.activeModelId || "unset"}
              </span>
            </Button>
            <Button variant="secondary" onClick={onToggleFloatingFace}>
              {state.settings.background.showFloatingFace
                ? "Hide Floating Face"
                : "Float Digital Face"}
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1.25fr)]">
        <Card className="h-[440px] overflow-hidden">
          <LazyDesktopFace
            state={state.settings.privateMode ? "private" : faceState}
            speechAmplitude={speechAmplitude}
            customization={state.settings.faceCustomization}
            onUpdateCustomization={onUpdateFaceCustomization}
          />
        </Card>

        <Card className="flex flex-col justify-between gap-5 p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
                  Command Console
                </h2>
                <p className="text-[11px] text-[#94A3B8]">
                  Routes via{" "}
                  <span className="font-mono text-[#E2E8F0]">
                    {state.settings.operatingMode.toUpperCase()}
                  </span>{" "}
                  · {activeProvider?.name ?? state.settings.activeProviderId}
                </p>
              </div>
              <Button
                size="sm"
                variant={voiceStatus?.micActive ? "accent-outline" : "secondary"}
                disabled={isTranscribing}
                onClick={onToggleMic}
              >
                {voiceStatus?.micActive ? (
                  <Mic className="size-3.5 animate-pulse" />
                ) : (
                  <MicOff className="size-3.5" />
                )}
                {isTranscribing
                  ? "Transcribing…"
                  : voiceStatus?.micActive
                    ? "Stop & Transcribe"
                    : "Voice Input"}
              </Button>
            </div>
            <form onSubmit={submitQuick} className="flex gap-2">
              <Input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask ONYX, start a project, or run a command..."
                className="flex-1 py-2.5 text-sm"
              />
              <Button type="submit" variant="primary" size="lg" disabled={isSending}>
                <Send className="size-4" />
                {isSending ? "Sending…" : "Send"}
              </Button>
            </form>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card variant="inset" className="p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                <span>CPU</span>
                <span className="font-mono text-[#E4E7EC] tabular-nums">
                  {metrics?.cpuUsagePercent !== null && metrics?.cpuUsagePercent !== undefined
                    ? `${metrics.cpuUsagePercent}%`
                    : "Sampling"}
                </span>
              </div>
              <ProgressBar value={metrics?.cpuUsagePercent ?? 0} label="CPU usage" />
            </Card>
            <Card variant="inset" className="p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                <span>RAM</span>
                <span className="font-mono text-[#E4E7EC] tabular-nums">
                  {metrics ? `${metrics.ramUsagePercent}%` : "N/A"}
                </span>
              </div>
              <ProgressBar value={metrics?.ramUsagePercent ?? 0} label="RAM usage" />
            </Card>
            <Card variant="inset" className="p-3">
              <div className="text-[11px] text-[#94A3B8]">Active Tasks</div>
              <div className="mt-1.5 font-mono text-base font-semibold text-[#E4E7EC] tabular-nums">
                {activeTasks.length}
              </div>
            </Card>
            <Card variant="inset" className="p-3">
              <div className="text-[11px] text-[#94A3B8]">Routing Mode</div>
              <div className="mt-1.5">
                <StatusTag tone={state.settings.operatingMode === "offline" ? "violet" : "cyan"}>
                  {state.settings.operatingMode}
                </StatusTag>
              </div>
            </Card>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { id: "assistant" as const, label: "Assistant", icon: Bot },
              { id: "creator-studio" as const, label: "Creator Studio", icon: Wand2 },
              { id: "mission-control" as const, label: "Mission Control", icon: Rocket },
              { id: "system-monitor" as const, label: "System Monitor", icon: Activity },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#171A20] px-3 py-2.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#38BDF8]/60 hover:bg-[#1E222A]"
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon className="size-3.5 shrink-0 text-[#38BDF8]" />
                  <span className="truncate">{label}</span>
                </span>
                <ArrowRight className="size-3 shrink-0 text-[#94A3B8]" />
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="p-5 flex flex-col">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-[#E4E7EC]">
              <Sparkles className="size-4 text-[#38BDF8]" />
              Recent Conversations
            </h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("assistant")}>
              Open
            </Button>
          </div>
          {recentConversations.length === 0 ? (
            <EmptyState
              icon={<Bot className="size-4" />}
              title="No conversations yet"
              description="Send a message above or open Assistant to start a thread."
            />
          ) : (
            <ul className="space-y-2">
              {recentConversations.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onOpenConversation(c.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-left text-xs transition-colors hover:border-[#38BDF8]/50"
                  >
                    <span className="truncate text-[#E2E8F0]">{c.title}</span>
                    <span className="shrink-0 font-mono text-[10px] text-[#64748B] tabular-nums">
                      {c.messages.length} msgs
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5 flex flex-col">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-[#E4E7EC]">
              <FolderKanban className="size-4 text-[#38BDF8]" />
              Recent Projects
            </h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("creator-studio")}>
              Studio
            </Button>
          </div>
          {recentProjects.length === 0 ? (
            <EmptyState
              icon={<Wand2 className="size-4" />}
              title="No Creator Studio projects"
              description="Build websites, apps, games, or documents locally."
            />
          ) : (
            <ul className="space-y-2">
              {recentProjects.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate("creator-studio")}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-left text-xs transition-colors hover:border-[#38BDF8]/50"
                  >
                    <span className="truncate text-[#E2E8F0]">{p.name}</span>
                    <span className="shrink-0 font-mono text-[10px] text-[#94A3B8]">
                      {p.category}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5 flex flex-col">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-[#E4E7EC]">
              <Bell className="size-4 text-[#38BDF8]" />
              Activity Feed
            </h2>
          </div>
          {unreadNotifications.length === 0 ? (
            <EmptyState
              icon={<Bell className="size-4" />}
              title="All clear"
              description="System and task updates appear here."
            />
          ) : (
            <ul className="space-y-2">
              {unreadNotifications.map((n) => (
                <li
                  key={n.id}
                  className="rounded-lg border border-[#262A33] bg-[#060709] p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#E2E8F0] truncate">{n.title}</span>
                    <span className="shrink-0 font-mono text-[10px] text-[#64748B] tabular-nums">
                      {new Date(n.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[#94A3B8]">{n.body}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
