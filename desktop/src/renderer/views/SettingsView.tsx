import { useEffect, useState } from "react";
import {
  ArchiveRestore,
  Bell,
  Brain,
  Check,
  Download,
  ExternalLink,
  FolderArchive,
  Keyboard,
  Lock,
  Mic,
  Palette,
  RotateCcw,
  Save,
  Trash2,
  User,
} from "lucide-react";
import type { AppSettings, NavSectionId, UpdateState, VoiceMode } from "../../../../shared/types";
import type { DesktopAppState } from "../types";

interface SettingsViewProps {
  state: DesktopAppState;
  updateState: UpdateState | null;
  backups: Array<{ fileName: string; filePath: string; sizeBytes: number; createdAt: string }>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onResetSettings: () => Promise<void>;
  onNavigate: (section: NavSectionId) => void;
  onAddMemory: (
    content: string,
    category: "preference" | "project" | "fact" | "workflow",
  ) => Promise<void>;
  onUpdateMemory: (id: string, patch: { approved?: boolean; content?: string }) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onRestoreConversation: (id: string) => Promise<void>;
  onPurgeConversation: (id: string) => Promise<void>;
  onRestoreProject: (id: string) => Promise<void>;
  onCreateBackup: () => Promise<void>;
  onRestoreBackup: (filePath: string) => Promise<void>;
  onCheckUpdates: () => Promise<void>;
  onOpenExternalUrl: (url: string) => Promise<void>;
  onQuitApp: () => Promise<void>;
}

const SECTIONS = [
  { id: "general", label: "General & Profiles", icon: User },
  { id: "appearance", label: "Appearance & Face", icon: Palette },
  { id: "voice", label: "Voice & Whisper", icon: Mic },
  { id: "memory", label: "Memory", icon: Brain },
  { id: "privacy", label: "Privacy & Background", icon: Lock },
  { id: "shortcuts", label: "Shortcuts & Notifications", icon: Keyboard },
  { id: "backup", label: "Backup & Recovery", icon: FolderArchive },
  { id: "updates", label: "Updates & Developer", icon: Download },
] as const;

type SettingsTab = (typeof SECTIONS)[number]["id"];

export function SettingsView({
  state,
  updateState,
  backups,
  onUpdateSettings,
  onResetSettings,
  onNavigate,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onRestoreConversation,
  onPurgeConversation,
  onRestoreProject,
  onCreateBackup,
  onRestoreBackup,
  onCheckUpdates,
  onOpenExternalUrl,
  onQuitApp,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>("general");
  const [newMemory, setNewMemory] = useState("");
  const [memoryCategory, setMemoryCategory] = useState<
    "preference" | "project" | "fact" | "workflow"
  >("preference");
  const [confirmRestorePath, setConfirmRestorePath] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const activeProfile =
    state.settings.profiles.find((p) => p.id === state.settings.activeProfileId) ??
    state.settings.profiles[0];

  const [profileName, setProfileName] = useState(activeProfile?.name ?? "Primary Profile");
  const [assistantName, setAssistantName] = useState(activeProfile?.assistantName ?? "ONYX");
  const [personality, setPersonality] = useState(activeProfile?.personality ?? "balanced");

  useEffect(() => {
    if (activeProfile) {
      setProfileName(activeProfile.name);
      setAssistantName(activeProfile.assistantName);
      setPersonality(activeProfile.personality);
    }
  }, [activeProfile]);

  const deletedConversations = state.conversations.filter((c) => Boolean(c.deletedAt));
  const deletedProjects = state.projects.filter((p) => Boolean(p.deletedAt));

  const saveProfile = async () => {
    if (!activeProfile) return;
    const nextProfiles = state.settings.profiles.map((p) =>
      p.id === activeProfile.id
        ? {
            ...p,
            name: profileName.trim() || p.name,
            assistantName: assistantName.trim() || "ONYX",
            personality,
          }
        : p,
    );
    await onUpdateSettings({ profiles: nextProfiles });
  };

  return (
    <div className="mx-auto max-w-7xl p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#E2E8F0]">Settings</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Manage profiles, digital face styling, voice engines, memory, backups, and desktop
            updates.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onQuitApp()}
          className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20"
        >
          Exit ONYX Desktop
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <div className="space-y-1 rounded-xl border border-[#262A33] bg-[#0F1014] p-2.5 h-fit">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                tab === id
                  ? "bg-[#171A20] font-medium text-[#38BDF8] ring-1 ring-[#38BDF8]/40"
                  : "text-[#94A3B8] hover:bg-[#171A20]/60 hover:text-[#E2E8F0]"
              }`}
            >
              <Icon className="size-4 shrink-0" />
              {label}
            </button>
          ))}
          <div className="border-t border-[#262A33] pt-2">
            <button
              type="button"
              onClick={() => onNavigate("ai-models")}
              className="w-full rounded-lg px-3 py-2 text-left text-xs text-[#94A3B8] hover:bg-[#171A20] hover:text-[#E2E8F0]"
            >
              AI Providers & Models →
            </button>
            <button
              type="button"
              onClick={() => onNavigate("integrations")}
              className="w-full rounded-lg px-3 py-2 text-left text-xs text-[#94A3B8] hover:bg-[#171A20] hover:text-[#E2E8F0]"
            >
              Integrations & Permissions →
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-[#262A33] bg-[#0F1014] p-6 space-y-6">
          {tab === "general" && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-[#E2E8F0]">General & Profile</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">User Profile Name</label>
                  <input
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-sm text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Assistant Name</label>
                  <input
                    value={assistantName}
                    onChange={(e) => setAssistantName(e.target.value)}
                    className="w-full rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-sm text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Personality Style</label>
                  <select
                    value={personality}
                    onChange={(e) =>
                      setPersonality(
                        e.target.value as "balanced" | "concise" | "analytical" | "creative",
                      )
                    }
                    className="w-full rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-sm text-[#E2E8F0]"
                  >
                    <option value="balanced">Balanced</option>
                    <option value="concise">Concise</option>
                    <option value="analytical">Analytical</option>
                    <option value="creative">Creative</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void saveProfile()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#060709]"
              >
                <Save className="size-3.5" /> Save Profile
              </button>
            </div>
          )}

          {tab === "appearance" && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-[#E2E8F0]">Appearance & Digital Face</h2>
              <div className="grid gap-4 sm:grid-cols-2 text-xs">
                <div>
                  <label className="mb-1 block text-[#94A3B8]">Face Color</label>
                  <input
                    type="color"
                    value={state.settings.faceCustomization.faceColor}
                    onChange={(e) =>
                      void onUpdateSettings({
                        faceCustomization: {
                          ...state.settings.faceCustomization,
                          faceColor: e.target.value,
                        },
                      })
                    }
                    className="h-9 w-24 rounded border border-[#262A33] bg-[#060709]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#94A3B8]">Eye Glow Color</label>
                  <input
                    type="color"
                    value={state.settings.faceCustomization.eyeColor}
                    onChange={(e) =>
                      void onUpdateSettings({
                        faceCustomization: {
                          ...state.settings.faceCustomization,
                          eyeColor: e.target.value,
                        },
                      })
                    }
                    className="h-9 w-24 rounded border border-[#262A33] bg-[#060709]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#94A3B8]">Particle Density</label>
                  <select
                    value={state.settings.faceCustomization.particleDensity}
                    onChange={(e) =>
                      void onUpdateSettings({
                        faceCustomization: {
                          ...state.settings.faceCustomization,
                          particleDensity: e.target.value as "low" | "balanced" | "high",
                        },
                      })
                    }
                    className="w-full rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs text-[#E2E8F0]"
                  >
                    <option value="low">Low</option>
                    <option value="balanced">Balanced</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[#94A3B8]">
                    Animation Intensity (
                    {state.settings.faceCustomization.animationIntensity.toFixed(1)})
                  </label>
                  <input
                    type="range"
                    min={0.2}
                    max={1.8}
                    step={0.1}
                    value={state.settings.faceCustomization.animationIntensity}
                    onChange={(e) =>
                      void onUpdateSettings({
                        faceCustomization: {
                          ...state.settings.faceCustomization,
                          animationIntensity: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-[#38BDF8]"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#E2E8F0]">
                <input
                  type="checkbox"
                  checked={state.settings.faceCustomization.visualEffects}
                  onChange={(e) =>
                    void onUpdateSettings({
                      faceCustomization: {
                        ...state.settings.faceCustomization,
                        visualEffects: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#38BDF8]"
                />
                Enable subtle WebGL face lighting & particle field
              </label>
            </div>
          )}

          {tab === "voice" && (
            <div className="space-y-4 text-xs">
              <h2 className="text-base font-semibold text-[#E2E8F0]">Voice & Local Whisper STT</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[#94A3B8]">Default Voice Mode</label>
                  <select
                    value={state.settings.voice.mode}
                    onChange={(e) =>
                      void onUpdateSettings({
                        voice: { ...state.settings.voice, mode: e.target.value as VoiceMode },
                      })
                    }
                    className="w-full rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-[#E2E8F0]"
                  >
                    <option value="conversation">Conversation Mode</option>
                    <option value="dictation">Dictation Mode</option>
                    <option value="command">Command Mode</option>
                    <option value="creation">Creation Mode</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[#94A3B8]">Wake Word</label>
                  <input
                    value={state.settings.voice.wakeWord}
                    onChange={(e) =>
                      void onUpdateSettings({
                        voice: { ...state.settings.voice, wakeWord: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#94A3B8]">
                    whisper-cli Binary Path (optional)
                  </label>
                  <input
                    value={state.settings.voice.whisperBinaryPath}
                    placeholder="whisper-cli (auto-detected on PATH)"
                    onChange={(e) =>
                      void onUpdateSettings({
                        voice: { ...state.settings.voice, whisperBinaryPath: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 font-mono text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#94A3B8]">
                    GGML Whisper Model File Path (.bin)
                  </label>
                  <input
                    value={state.settings.voice.whisperModelPath}
                    placeholder="/path/to/ggml-base.en.bin"
                    onChange={(e) =>
                      void onUpdateSettings({
                        voice: { ...state.settings.voice, whisperModelPath: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 font-mono text-[#E2E8F0]"
                  />
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 pt-2">
                {(
                  [
                    ["ttsEnabled", "Speak assistant responses aloud (OS TTS)"],
                    ["bargeInEnabled", "Allow microphone interruption while speaking (barge-in)"],
                    ["wakeWordEnabled", "Require wake word when listening continuously"],
                    ["continuousListening", "Keep continuous capture active"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-[#E2E8F0]">
                    <input
                      type="checkbox"
                      checked={state.settings.voice[key]}
                      onChange={(e) =>
                        void onUpdateSettings({
                          voice: { ...state.settings.voice, [key]: e.target.checked },
                        })
                      }
                      className="accent-[#38BDF8]"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          )}

          {tab === "memory" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#E2E8F0]">Memory Management</h2>
                <label className="flex items-center gap-2 text-xs text-[#E2E8F0]">
                  <input
                    type="checkbox"
                    checked={state.settings.memoryEnabled}
                    onChange={(e) => void onUpdateSettings({ memoryEnabled: e.target.checked })}
                    className="accent-[#38BDF8]"
                  />
                  Include approved memories in prompts
                </label>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newMemory.trim()) return;
                  void onAddMemory(newMemory.trim(), memoryCategory);
                  setNewMemory("");
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  value={newMemory}
                  onChange={(e) => setNewMemory(e.target.value)}
                  placeholder="Add an approved preference, project fact, or workflow note…"
                  className="flex-1 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs text-[#E2E8F0]"
                />
                <select
                  value={memoryCategory}
                  onChange={(e) =>
                    setMemoryCategory(
                      e.target.value as "preference" | "project" | "fact" | "workflow",
                    )
                  }
                  className="rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs text-[#E2E8F0]"
                >
                  <option value="preference">Preference</option>
                  <option value="project">Project</option>
                  <option value="fact">Fact</option>
                  <option value="workflow">Workflow</option>
                </select>
                <button
                  type="submit"
                  className="rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#060709]"
                >
                  Add Memory
                </button>
              </form>

              <div className="space-y-2">
                {state.memories.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">No stored memories yet.</p>
                ) : (
                  state.memories.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="mr-2 rounded bg-[#171A20] px-1.5 py-0.5 font-mono text-[10px] text-[#38BDF8]">
                          {m.category}
                        </span>
                        <span className="text-[#E2E8F0]">{m.content}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void onUpdateMemory(m.id, { approved: !m.approved })}
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${
                            m.approved
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-[#171A20] text-[#94A3B8]"
                          }`}
                        >
                          <Check className="size-3" /> {m.approved ? "Approved" : "Pending"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteMemory(m.id)}
                          aria-label="Delete memory"
                          className="text-red-300 hover:text-red-200"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === "privacy" && (
            <div className="space-y-4 text-xs">
              <h2 className="text-base font-semibold text-[#E2E8F0]">
                Privacy & Background Behavior
              </h2>
              <label className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#060709] p-3">
                <div>
                  <div className="font-medium text-[#A78BFA]">Private Mode</div>
                  <div className="text-[#94A3B8]">
                    Shifts desktop palette to stealth violet/black and stops injecting saved
                    memories into prompts.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={state.settings.privateMode}
                  onChange={(e) => void onUpdateSettings({ privateMode: e.target.checked })}
                  className="accent-[#A78BFA]"
                />
              </label>

              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ["launchAtStartup", "Launch ONYX at OS login"],
                    ["closeToTray", "Keep running in system tray when window closes"],
                    ["showFloatingFace", "Show compact floating digital face window"],
                    ["floatingAlwaysOnTop", "Keep floating face window always on top"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#060709] p-3 text-[#E2E8F0]"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={state.settings.background[key]}
                      onChange={(e) =>
                        void onUpdateSettings({
                          background: { ...state.settings.background, [key]: e.target.checked },
                        })
                      }
                      className="accent-[#38BDF8]"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {tab === "shortcuts" && (
            <div className="space-y-4 text-xs">
              <h2 className="text-base font-semibold text-[#E2E8F0]">Shortcuts & Notifications</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-[#262A33] bg-[#060709] p-3">
                  <div className="text-[#94A3B8]">Toggle Main Window</div>
                  <div className="mt-1 font-mono text-[#E2E8F0]">
                    {state.settings.shortcuts.toggleWindow}
                  </div>
                </div>
                <div className="rounded-lg border border-[#262A33] bg-[#060709] p-3">
                  <div className="text-[#94A3B8]">Toggle Voice Capture</div>
                  <div className="mt-1 font-mono text-[#E2E8F0]">
                    {state.settings.shortcuts.toggleVoice}
                  </div>
                </div>
                <div className="rounded-lg border border-[#262A33] bg-[#060709] p-3">
                  <div className="text-[#94A3B8]">Emergency Stop</div>
                  <div className="mt-1 font-mono text-red-300">
                    {state.settings.shortcuts.emergencyStop}
                  </div>
                </div>
              </div>
              <label className="flex items-center gap-2 text-[#E2E8F0]">
                <Bell className="size-4 text-[#38BDF8]" />
                <input
                  type="checkbox"
                  checked={state.settings.background.notificationsEnabled}
                  onChange={(e) =>
                    void onUpdateSettings({
                      background: {
                        ...state.settings.background,
                        notificationsEnabled: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#38BDF8]"
                />
                Show desktop activity notifications
              </label>
            </div>
          )}

          {tab === "backup" && (
            <div className="space-y-6 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#E2E8F0]">
                    Backup & Recovery Centre
                  </h2>
                  <p className="text-[#94A3B8]">
                    Create local JSON snapshots or restore soft-deleted conversations and Creator
                    Studio projects.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onCreateBackup()}
                  className="rounded-lg bg-[#38BDF8] px-3.5 py-2 font-semibold text-[#060709]"
                >
                  Create Manual Backup
                </button>
              </div>

              <div className="space-y-2">
                <h3 className="font-semibold text-[#E2E8F0]">Saved Backups</h3>
                {backups.length === 0 ? (
                  <p className="text-[#94A3B8]">No backups created yet.</p>
                ) : (
                  backups.map((b) => (
                    <div
                      key={b.filePath}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#060709] p-3"
                    >
                      <div>
                        <div className="font-mono text-[#E2E8F0]">{b.fileName}</div>
                        <div className="text-[#64748B]">
                          {new Date(b.createdAt).toLocaleString()}
                        </div>
                      </div>
                      {confirmRestorePath === b.filePath ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmRestorePath(null);
                              void onRestoreBackup(b.filePath);
                            }}
                            className="rounded bg-amber-500 px-2.5 py-1 font-semibold text-[#060709]"
                          >
                            Confirm Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRestorePath(null)}
                            className="text-[#94A3B8]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRestorePath(b.filePath)}
                          className="inline-flex items-center gap-1 rounded border border-[#262A33] px-2.5 py-1 text-[#E2E8F0] hover:border-[#38BDF8]/60"
                        >
                          <ArchiveRestore className="size-3.5" /> Restore
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <h3 className="font-semibold text-[#E2E8F0]">Deleted Conversations</h3>
                  {deletedConversations.length === 0 ? (
                    <p className="text-[#94A3B8]">Recovery bin empty.</p>
                  ) : (
                    deletedConversations.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2"
                      >
                        <span className="truncate">{c.title}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void onRestoreConversation(c.id)}
                            className="text-[#38BDF8] hover:underline"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => void onPurgeConversation(c.id)}
                            className="text-red-300 hover:underline"
                          >
                            Purge
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="font-semibold text-[#E2E8F0]">Deleted Projects</h3>
                  {deletedProjects.length === 0 ? (
                    <p className="text-[#94A3B8]">No deleted projects.</p>
                  ) : (
                    deletedProjects.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2"
                      >
                        <span className="truncate">{p.name}</span>
                        <button
                          type="button"
                          onClick={() => void onRestoreProject(p.id)}
                          className="text-[#38BDF8] hover:underline"
                        >
                          Restore
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "updates" && (
            <div className="space-y-5 text-xs">
              <h2 className="text-base font-semibold text-[#E2E8F0]">
                Desktop Updates & Developer
              </h2>
              <div className="rounded-lg border border-[#262A33] bg-[#060709] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-[#E2E8F0]">
                      Installed Version:{" "}
                      <span className="font-mono">{updateState?.currentVersion ?? "1.0.0"}</span>
                    </div>
                    <div className="text-[#94A3B8]">
                      Channel:{" "}
                      <select
                        value={state.settings.updates.channel}
                        onChange={(e) =>
                          void onUpdateSettings({
                            updates: {
                              ...state.settings.updates,
                              channel: e.target.value as "stable" | "beta",
                            },
                          })
                        }
                        className="ml-1 rounded border border-[#262A33] bg-[#0F1014] px-2 py-0.5 text-[#E2E8F0]"
                      >
                        <option value="stable">Stable</option>
                        <option value="beta">Beta</option>
                      </select>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onCheckUpdates()}
                    className="rounded-lg bg-[#38BDF8] px-3.5 py-2 font-semibold text-[#060709]"
                  >
                    Check GitHub Releases
                  </button>
                </div>

                {updateState && (
                  <div className="border-t border-[#262A33] pt-3 space-y-1.5">
                    <div>
                      Status: <span className="font-mono text-[#38BDF8]">{updateState.status}</span>
                      {updateState.latestVersion && ` · Latest: ${updateState.latestVersion}`}
                    </div>
                    {updateState.releaseNotes && (
                      <p className="text-[#94A3B8]">{updateState.releaseNotes}</p>
                    )}
                    {updateState.error && <p className="text-red-300">{updateState.error}</p>}
                    {updateState.releaseUrl && (
                      <button
                        type="button"
                        onClick={() => void onOpenExternalUrl(updateState.releaseUrl!)}
                        className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                      >
                        Open Release Page <ExternalLink className="size-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-[#E2E8F0]">
                <input
                  type="checkbox"
                  checked={state.settings.developerMode}
                  onChange={(e) => void onUpdateSettings({ developerMode: e.target.checked })}
                  className="accent-[#38BDF8]"
                />
                Enable Developer Diagnostics
              </label>

              <div className="border-t border-[#262A33] pt-4">
                {confirmReset ? (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmReset(false);
                        void onResetSettings();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-500 px-3 py-1.5 font-semibold text-white"
                    >
                      Confirm Reset to Defaults
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="text-[#94A3B8]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-1.5 text-red-300 hover:bg-red-500/10"
                  >
                    <RotateCcw className="size-3.5" /> Reset All Settings to Defaults
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
