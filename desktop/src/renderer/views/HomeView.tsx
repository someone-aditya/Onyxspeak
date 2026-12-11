import { useState } from "react";
import {
  Activity,
  ArrowRight,
  Bot,
  Cpu,
  FolderKanban,
  Mic,
  MicOff,
  Rocket,
  Send,
  Sparkles,
  Wand2,
} from "lucide-react";
import type {
  FaceState,
  NavSectionId,
  SystemMetrics,
  VoiceEngineStatus,
} from "../../../../shared/types";
import { DesktopFace } from "../components/DesktopFace";
import type { DesktopAppState } from "../types";

interface HomeViewProps {
  state: DesktopAppState;
  metrics: SystemMetrics | null;
  voiceStatus: VoiceEngineStatus | null;
  faceState: FaceState;
  speechAmplitude: number;
  onNavigate: (section: NavSectionId) => void;
  onQuickPrompt: (prompt: string) => void;
  onToggleMic: () => void;
  onToggleFloatingFace: () => void;
  onUpdateFaceCustomization: (next: DesktopAppState["settings"]["faceCustomization"]) => void;
}

export function HomeView({
  state,
  metrics,
  voiceStatus,
  faceState,
  speechAmplitude,
  onNavigate,
  onQuickPrompt,
  onToggleMic,
  onToggleFloatingFace,
  onUpdateFaceCustomization,
}: HomeViewProps) {
  const [prompt, setPrompt] = useState("");
  const profile = state.settings.profiles.find((p) => p.id === state.settings.activeProfileId);
  const activeProvider = state.providers[state.settings.activeProviderId];
  const recentConversations = state.conversations.filter((c) => !c.deletedAt).slice(0, 4);
  const recentProjects = state.projects.filter((p) => !p.deletedAt).slice(0, 4);
  const activeTasks = state.tasks.filter((t) => t.status === "running" || t.status === "queued");
  const unreadNotifications = state.notifications.slice(0, 4);

  const submitQuick = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setPrompt("");
    onQuickPrompt(trimmed);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="font-mono text-xs tracking-widest text-[#38BDF8] uppercase">
            {profile?.assistantName || "ONYX"} Intelligence Workspace
          </div>
          <h1 className="mt-1 text-2xl font-bold text-[#E2E8F0]">
            Welcome back, {profile?.name || "Primary Profile"}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <button
            type="button"
            onClick={() => onNavigate("ai-models")}
            className="rounded-lg border border-[#262A33] bg-[#0F1014] px-3 py-2 text-[#E2E8F0] hover:border-[#38BDF8]/60"
          >
            <span className="text-[#94A3B8]">Provider: </span>
            <span className="font-medium text-[#38BDF8]">{activeProvider?.name}</span>
            <span className="text-[#94A3B8]"> · {state.settings.activeModelId || "none"}</span>
          </button>
          <button
            type="button"
            onClick={onToggleFloatingFace}
            className="rounded-lg border border-[#262A33] bg-[#0F1014] px-3 py-2 text-[#E2E8F0] hover:border-[#38BDF8]/60"
          >
            {state.settings.background.showFloatingFace
              ? "Hide Floating Face"
              : "Float Digital Face"}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="h-[420px] overflow-hidden rounded-xl border border-[#262A33] bg-[#0F1014]">
          <DesktopFace
            state={state.settings.privateMode ? "private" : faceState}
            speechAmplitude={speechAmplitude}
            customization={state.settings.faceCustomization}
            onUpdateCustomization={onUpdateFaceCustomization}
          />
        </div>

        <div className="flex flex-col justify-between gap-5 rounded-xl border border-[#262A33] bg-[#0F1014] p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#E2E8F0]">Quick Assistant Input</h2>
              <button
                type="button"
                onClick={onToggleMic}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                  voiceStatus?.micActive
                    ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                    : "border-[#262A33] bg-[#171A20] text-[#E2E8F0]"
                }`}
              >
                {voiceStatus?.micActive ? (
                  <Mic className="size-3.5" />
                ) : (
                  <MicOff className="size-3.5" />
                )}
                {voiceStatus?.micActive ? "Mic Active" : "Voice Input"}
              </button>
            </div>
            <form onSubmit={submitQuick} className="flex gap-2">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask ONYX, start a project, or run a command..."
                className="flex-1 rounded-lg border border-[#262A33] bg-[#060709] px-3.5 py-2.5 text-sm text-[#E2E8F0] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2.5 text-sm font-semibold text-[#060709] hover:bg-[#38BDF8]/90"
              >
                <Send className="size-4" />
                Send
              </button>
            </form>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[#262A33] bg-[#060709] p-3">
              <div className="text-[11px] text-[#94A3B8]">CPU</div>
              <div className="mt-1 font-mono text-sm text-[#E2E8F0]">
                {metrics?.cpuUsagePercent !== null && metrics?.cpuUsagePercent !== undefined
                  ? `${metrics.cpuUsagePercent}%`
                  : "Sampling…"}
              </div>
            </div>
            <div className="rounded-lg border border-[#262A33] bg-[#060709] p-3">
              <div className="text-[11px] text-[#94A3B8]">RAM</div>
              <div className="mt-1 font-mono text-sm text-[#E2E8F0]">
                {metrics ? `${metrics.ramUsagePercent}%` : "Unavailable"}
              </div>
            </div>
            <div className="rounded-lg border border-[#262A33] bg-[#060709] p-3">
              <div className="text-[11px] text-[#94A3B8]">Active Tasks</div>
              <div className="mt-1 font-mono text-sm text-[#E2E8F0]">{activeTasks.length}</div>
            </div>
            <div className="rounded-lg border border-[#262A33] bg-[#060709] p-3">
              <div className="text-[11px] text-[#94A3B8]">Mode</div>
              <div className="mt-1 font-mono text-sm uppercase text-[#38BDF8]">
                {state.settings.operatingMode}
              </div>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-4">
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
                className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#171A20] px-3 py-2.5 text-xs font-medium text-[#E2E8F0] hover:border-[#38BDF8]/60"
              >
                <span className="flex items-center gap-2">
                  <Icon className="size-3.5 text-[#38BDF8]" />
                  {label}
                </span>
                <ArrowRight className="size-3 text-[#94A3B8]" />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#E2E8F0]">
              <Sparkles className="size-4 text-[#38BDF8]" />
              Recent Conversations
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("assistant")}
              className="text-xs text-[#38BDF8] hover:underline"
            >
              Open
            </button>
          </div>
          {recentConversations.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">No conversations yet.</p>
          ) : (
            <ul className="space-y-2">
              {recentConversations.map((c) => (
                <li
                  key={c.id}
                  className="truncate rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs"
                >
                  {c.title}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#E2E8F0]">
              <FolderKanban className="size-4 text-[#38BDF8]" />
              Recent Projects
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("creator-studio")}
              className="text-xs text-[#38BDF8] hover:underline"
            >
              Studio
            </button>
          </div>
          {recentProjects.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">No Creator Studio projects yet.</p>
          ) : (
            <ul className="space-y-2">
              {recentProjects.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs"
                >
                  <span className="truncate">{p.name}</span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">{p.category}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-[#262A33] bg-[#0F1014] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#E2E8F0]">
              <Cpu className="size-4 text-[#38BDF8]" />
              Notifications
            </h2>
          </div>
          {unreadNotifications.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">No notifications.</p>
          ) : (
            <ul className="space-y-2">
              {unreadNotifications.map((n) => (
                <li
                  key={n.id}
                  className="rounded-lg border border-[#262A33] bg-[#060709] p-2.5 text-xs"
                >
                  <div className="font-medium text-[#E2E8F0]">{n.title}</div>
                  <div className="mt-0.5 text-[#94A3B8]">{n.body}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
