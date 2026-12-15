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
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  User,
} from "lucide-react";
import type {
  AppSettings,
  NavSectionId,
  SttProviderId,
  UpdateState,
  VoiceEngineStatus,
  VoiceMode,
} from "../../../../shared/types";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import {
  Button,
  Card,
  InlineAlert,
  Input,
  PageHeader,
  Select,
  StatusTag,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import type { DesktopAppState } from "../types";
import type { AudioInputDeviceInfo } from "../utils/audio-capture";

interface SettingsViewProps {
  state: DesktopAppState;
  voiceStatus?: VoiceEngineStatus | null;
  micDevices?: AudioInputDeviceInfo[];
  updateState: UpdateState | null;
  backups: Array<{ fileName: string; filePath: string; sizeBytes: number; createdAt: string }>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onRefreshMicDevices?: () => Promise<void>;
  onSaveSttApiKey?: (
    target: "openai-whisper" | "gemini",
    apiKey: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteSttApiKey?: (target: "openai-whisper" | "gemini") => Promise<void>;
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
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}

const SECTIONS = [
  { id: "general", label: "General & Profiles", icon: User },
  { id: "appearance", label: "Appearance & Face", icon: Palette },
  { id: "voice", label: "Voice & Speech-to-Text", icon: Mic },
  { id: "memory", label: "Memory", icon: Brain },
  { id: "privacy", label: "Privacy & Background", icon: Lock },
  { id: "shortcuts", label: "Shortcuts & Notifications", icon: Keyboard },
  { id: "backup", label: "Backup & Recovery", icon: FolderArchive },
  { id: "updates", label: "Updates & Developer", icon: Download },
] as const;

type SettingsTab = (typeof SECTIONS)[number]["id"];

export function SettingsView({
  state,
  voiceStatus = null,
  micDevices = [],
  updateState,
  backups,
  onUpdateSettings,
  onRefreshMicDevices,
  onSaveSttApiKey,
  onDeleteSttApiKey,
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
  onNotify,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>("general");
  const [newMemory, setNewMemory] = useState("");
  const [memoryCategory, setMemoryCategory] = useState<
    "preference" | "project" | "fact" | "workflow"
  >("preference");
  const [confirmRestorePath, setConfirmRestorePath] = useState<string | null>(null);
  const [confirmPurgeConvId, setConfirmPurgeConvId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [sttKeyDraft, setSttKeyDraft] = useState("");
  const [sttKeyNotice, setSttKeyNotice] = useState<string | null>(null);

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
    onNotify?.("success", "Profile saved");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Configuration"
        title="Settings"
        description="Manage profiles, digital face styling, voice engines, memory, backups, and desktop updates."
        actions={
          <Button variant="danger" size="sm" onClick={() => void onQuitApp()}>
            Exit ONYX Desktop
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <Card className="p-2.5 h-fit space-y-1">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={tab === id ? "page" : undefined}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                tab === id
                  ? "bg-[#171A20] font-medium text-[#38BDF8] ring-1 ring-[#38BDF8]/40"
                  : "text-[#94A3B8] hover:bg-[#171A20]/60 hover:text-[#E2E8F0]"
              }`}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
          <div className="border-t border-[#262A33] pt-2 space-y-1">
            <button
              type="button"
              onClick={() => onNavigate("ai-models")}
              className="w-full rounded-lg px-3 py-2 text-left text-xs text-[#94A3B8] hover:bg-[#171A20] hover:text-[#E2E8F0]"
            >
              AI Providers &amp; Models →
            </button>
            <button
              type="button"
              onClick={() => onNavigate("integrations")}
              className="w-full rounded-lg px-3 py-2 text-left text-xs text-[#94A3B8] hover:bg-[#171A20] hover:text-[#E2E8F0]"
            >
              Integrations &amp; Permissions →
            </button>
          </div>
        </Card>

        <Card className="p-6 space-y-6">
          {tab === "general" && (
            <div className="space-y-4">
              <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                General &amp; Profile
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">User Profile Name</label>
                  <Input value={profileName} onChange={(e) => setProfileName(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Assistant Name</label>
                  <Input value={assistantName} onChange={(e) => setAssistantName(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#94A3B8]">Personality Style</label>
                  <Select
                    value={personality}
                    onChange={(e) =>
                      setPersonality(
                        e.target.value as "balanced" | "concise" | "analytical" | "creative",
                      )
                    }
                    className="w-full"
                  >
                    <option value="balanced">Balanced</option>
                    <option value="concise">Concise</option>
                    <option value="analytical">Analytical</option>
                    <option value="creative">Creative</option>
                  </Select>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" onClick={() => void saveProfile()}>
                  <Save className="size-3.5" /> Save Profile
                </Button>
                <Button onClick={() => void onUpdateSettings({ onboardingCompleted: false })}>
                  Re-run First-Time Setup Wizard
                </Button>
              </div>
            </div>
          )}

          {tab === "appearance" && (
            <div className="space-y-4">
              <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                Appearance &amp; Digital Face
              </h2>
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
                  <Select
                    value={state.settings.faceCustomization.particleDensity}
                    onChange={(e) =>
                      void onUpdateSettings({
                        faceCustomization: {
                          ...state.settings.faceCustomization,
                          particleDensity: e.target.value as "low" | "balanced" | "high",
                        },
                      })
                    }
                    className="w-full"
                  >
                    <option value="low">Low</option>
                    <option value="balanced">Balanced</option>
                    <option value="high">High</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-[#94A3B8] tabular-nums">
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
              <label className="flex items-center gap-2 text-xs text-[#E2E8F0] cursor-pointer">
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
                Enable subtle WebGL face lighting &amp; particle field
              </label>
            </div>
          )}

          {tab === "voice" && (
            <div className="space-y-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                    Voice, Microphone &amp; Speech-to-Text
                  </h2>
                  <p className="text-[#94A3B8]">
                    Speech-to-text runs separately from your chat LLM provider (OpenRouter handles
                    chat, not voice recognition).
                  </p>
                </div>
                {voiceStatus && (
                  <StatusTag tone={voiceStatus.sttAvailable ? "success" : "warning"}>
                    {voiceStatus.sttAvailable
                      ? `${voiceStatus.sttEngineName} · ${voiceStatus.sttMode === "cloud" ? "Cloud" : "Local"}`
                      : "STT Not Configured"}
                  </StatusTag>
                )}
              </div>

              {voiceStatus && (
                <InlineAlert tone={voiceStatus.sttAvailable ? "info" : "warning"}>
                  {voiceStatus.sttAvailable
                    ? voiceStatus.sttMode === "cloud"
                      ? `Cloud STT active (${voiceStatus.sttEngineName}): recorded audio is sent only when you stop recording to transcribe your speech.`
                      : `Local on-device STT active (${voiceStatus.sttEngineName}): microphone recordings never leave your computer.`
                    : voiceStatus.sttMissingReason ||
                      "Choose a local or cloud Speech-to-Text engine below to enable microphone transcription."}
                </InlineAlert>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[#94A3B8]">Microphone Input Device</label>
                  <div className="flex gap-2">
                    <Select
                      value={state.settings.voice.micDeviceId}
                      onChange={(e) =>
                        void onUpdateSettings({
                          voice: { ...state.settings.voice, micDeviceId: e.target.value },
                        })
                      }
                      className="flex-1"
                    >
                      <option value="">System Default Microphone</option>
                      {micDevices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label}
                        </option>
                      ))}
                    </Select>
                    {onRefreshMicDevices && (
                      <Button
                        size="sm"
                        title="Refresh connected microphones"
                        onClick={() => void onRefreshMicDevices()}
                      >
                        <RefreshCw className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[#94A3B8]">Speech-to-Text (STT) Provider</label>
                  <Select
                    value={state.settings.voice.sttProvider}
                    onChange={(e) => {
                      const nextProvider = e.target.value as SttProviderId;
                      setSttKeyNotice(null);
                      const nextModel =
                        nextProvider === "gemini"
                          ? "gemini-2.5-flash"
                          : nextProvider === "openai-whisper" &&
                              state.settings.voice.sttModel.startsWith("gemini")
                            ? "whisper-1"
                            : state.settings.voice.sttModel;
                      void onUpdateSettings({
                        voice: {
                          ...state.settings.voice,
                          sttProvider: nextProvider,
                          sttModel: nextModel,
                        },
                      });
                    }}
                    className="w-full"
                  >
                    <option value="auto">
                      Auto (Local Whisper / Configured STT / Windows Speech)
                    </option>
                    <option value="windows-speech">Windows Speech Recognition (Local OS)</option>
                    <option value="whisper-local">whisper.cpp (Local Binary &amp; GGML)</option>
                    <option value="openai-whisper">
                      OpenAI / Groq / Local Whisper API (/audio/transcriptions)
                    </option>
                    <option value="gemini">Google Gemini Audio STT (Cloud)</option>
                  </Select>
                </div>

                <div>
                  <label className="mb-1 block text-[#94A3B8]">Default Voice Mode</label>
                  <Select
                    value={state.settings.voice.mode}
                    onChange={(e) =>
                      void onUpdateSettings({
                        voice: { ...state.settings.voice, mode: e.target.value as VoiceMode },
                      })
                    }
                    className="w-full"
                  >
                    <option value="conversation">Conversation Mode</option>
                    <option value="dictation">Dictation Mode</option>
                    <option value="command">Command Mode</option>
                    <option value="creation">Creation Mode</option>
                  </Select>
                </div>

                <div>
                  <label className="mb-1 block text-[#94A3B8]">
                    Transcription Language (ISO code)
                  </label>
                  <Input
                    value={state.settings.voice.sttLanguage}
                    placeholder="en"
                    onChange={(e) =>
                      void onUpdateSettings({
                        voice: { ...state.settings.voice, sttLanguage: e.target.value },
                      })
                    }
                    className="font-mono"
                  />
                </div>
              </div>

              {(state.settings.voice.sttProvider === "openai-whisper" ||
                state.settings.voice.sttProvider === "gemini" ||
                state.settings.voice.sttProvider === "auto") && (
                <Card variant="inset" className="p-4 space-y-3">
                  <div className="font-medium text-[#E4E7EC]">
                    External / Dedicated Speech-to-Text Credentials
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[#94A3B8]">
                        Whisper API Base Endpoint (OpenAI / Groq / Localhost)
                      </label>
                      <Input
                        value={state.settings.voice.sttEndpoint}
                        placeholder="https://api.openai.com/v1"
                        onChange={(e) =>
                          void onUpdateSettings({
                            voice: { ...state.settings.voice, sttEndpoint: e.target.value },
                          })
                        }
                        className="font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[#94A3B8]">STT Model Identifier</label>
                      <Input
                        value={state.settings.voice.sttModel}
                        placeholder={
                          state.settings.voice.sttProvider === "gemini"
                            ? "gemini-2.5-flash"
                            : "whisper-1"
                        }
                        onChange={(e) =>
                          void onUpdateSettings({
                            voice: { ...state.settings.voice, sttModel: e.target.value },
                          })
                        }
                        className="font-mono"
                      />
                    </div>
                  </div>
                  {onSaveSttApiKey && onDeleteSttApiKey && (
                    <div className="space-y-2">
                      <label className="block text-[#94A3B8]">
                        Encrypted{" "}
                        {state.settings.voice.sttProvider === "gemini"
                          ? "Gemini STT"
                          : "OpenAI / Groq Whisper"}{" "}
                        API Key (stored via OS keyring)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          type="password"
                          value={sttKeyDraft}
                          onChange={(e) => setSttKeyDraft(e.target.value)}
                          placeholder={
                            (
                              state.settings.voice.sttProvider === "gemini"
                                ? voiceStatus?.sttHasGeminiKey
                                : voiceStatus?.sttHasOpenAiKey
                            )
                              ? "STT API key stored encrypted (paste to replace)"
                              : "Paste dedicated STT API key..."
                          }
                          className="flex-1 bg-[#0F1014]"
                        />
                        <Button
                          variant="primary"
                          onClick={async () => {
                            const target =
                              state.settings.voice.sttProvider === "gemini"
                                ? "gemini"
                                : "openai-whisper";
                            const res = await onSaveSttApiKey(target, sttKeyDraft);
                            if (res.ok) {
                              setSttKeyDraft("");
                              setSttKeyNotice("Speech-to-Text API key saved encrypted.");
                            } else {
                              setSttKeyNotice(res.error || "Failed to save STT API key.");
                            }
                          }}
                        >
                          Save STT Key
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={async () => {
                            const target =
                              state.settings.voice.sttProvider === "gemini"
                                ? "gemini"
                                : "openai-whisper";
                            await onDeleteSttApiKey(target);
                            setSttKeyNotice("Dedicated Speech-to-Text key removed.");
                          }}
                        >
                          Clear Key
                        </Button>
                      </div>
                      {sttKeyNotice && <div className="text-[#38BDF8]">{sttKeyNotice}</div>}
                    </div>
                  )}
                </Card>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[#94A3B8]">Wake Word</label>
                  <Input
                    value={state.settings.voice.wakeWord}
                    onChange={(e) =>
                      void onUpdateSettings({
                        voice: { ...state.settings.voice, wakeWord: e.target.value },
                      })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#94A3B8]">
                    whisper-cli Binary Path (optional)
                  </label>
                  <Input
                    value={state.settings.voice.whisperBinaryPath}
                    placeholder="whisper-cli (auto-detected on PATH)"
                    onChange={(e) =>
                      void onUpdateSettings({
                        voice: { ...state.settings.voice, whisperBinaryPath: e.target.value },
                      })
                    }
                    className="font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[#94A3B8]">
                    GGML Whisper Model File Path (.bin)
                  </label>
                  <Input
                    value={state.settings.voice.whisperModelPath}
                    placeholder="/path/to/ggml-base.en.bin"
                    onChange={(e) =>
                      void onUpdateSettings({
                        voice: { ...state.settings.voice, whisperModelPath: e.target.value },
                      })
                    }
                    className="font-mono"
                  />
                </div>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 pt-2">
                {(
                  [
                    ["ttsEnabled", "Speak assistant responses aloud (OS TTS)"],
                    ["bargeInEnabled", "Allow microphone interruption while speaking (barge-in)"],
                    ["wakeWordEnabled", "Require wake word when listening continuously"],
                    ["continuousListening", "Keep continuous capture active"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-2 text-[#E2E8F0] cursor-pointer"
                  >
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
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                  Memory Management
                </h2>
                <label className="flex items-center gap-2 text-xs text-[#E2E8F0] cursor-pointer">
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
                <Input
                  value={newMemory}
                  onChange={(e) => setNewMemory(e.target.value)}
                  placeholder="Add an approved preference, project fact, or workflow note…"
                  className="flex-1"
                />
                <Select
                  value={memoryCategory}
                  onChange={(e) =>
                    setMemoryCategory(
                      e.target.value as "preference" | "project" | "fact" | "workflow",
                    )
                  }
                >
                  <option value="preference">Preference</option>
                  <option value="project">Project</option>
                  <option value="fact">Fact</option>
                  <option value="workflow">Workflow</option>
                </Select>
                <Button type="submit" variant="primary">
                  Add Memory
                </Button>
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
                      <div className="min-w-0 flex-1 flex items-center gap-2">
                        <StatusTag tone="cyan">{m.category}</StatusTag>
                        <span className="truncate text-[#E2E8F0]">{m.content}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant={m.approved ? "accent-outline" : "secondary"}
                          onClick={() => void onUpdateMemory(m.id, { approved: !m.approved })}
                        >
                          <Check className="size-3" /> {m.approved ? "Approved" : "Pending"}
                        </Button>
                        <button
                          type="button"
                          onClick={() => void onDeleteMemory(m.id)}
                          aria-label="Delete memory"
                          className="rounded p-1 text-red-300 hover:bg-red-500/15 hover:text-red-200"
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
              <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                Privacy &amp; Background Behavior
              </h2>
              <label className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#060709] p-3.5 cursor-pointer">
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

              <div className="grid gap-2.5 sm:grid-cols-2">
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
                    className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#060709] p-3 text-[#E2E8F0] cursor-pointer"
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
              <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                Shortcuts &amp; Notifications
              </h2>
              <div className="grid gap-3 sm:grid-cols-4">
                <Card variant="inset" className="p-3">
                  <div className="text-[#94A3B8]">Toggle Main Window</div>
                  <div className="mt-1 font-mono text-[#E2E8F0]">
                    {state.settings.shortcuts.toggleWindow}
                  </div>
                </Card>
                <Card variant="inset" className="p-3">
                  <div className="text-[#94A3B8]">Toggle Voice Capture</div>
                  <div className="mt-1 font-mono text-[#E2E8F0]">
                    {state.settings.shortcuts.toggleVoice}
                  </div>
                </Card>
                <Card variant="inset" className="p-3">
                  <div className="text-[#94A3B8]">Emergency Stop</div>
                  <div className="mt-1 font-mono text-red-300">
                    {state.settings.shortcuts.emergencyStop}
                  </div>
                </Card>
                <Card variant="inset" className="p-3">
                  <div className="text-[#94A3B8]">Quick Jump Search</div>
                  <div className="mt-1 font-mono text-[#38BDF8]">Ctrl/Cmd+K</div>
                </Card>
              </div>
              <label className="flex items-center gap-2 text-[#E2E8F0] cursor-pointer">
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
                  <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                    Backup &amp; Recovery Centre
                  </h2>
                  <p className="text-[#94A3B8]">
                    Create local JSON snapshots or restore soft-deleted conversations and Creator
                    Studio projects.
                  </p>
                </div>
                <Button variant="primary" onClick={() => void onCreateBackup()}>
                  Create Manual Backup
                </Button>
              </div>

              <div className="space-y-2">
                <h3 className="font-display font-semibold text-[#E4E7EC]">Saved Backups</h3>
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
                        <div className="text-[#64748B] tabular-nums">
                          {new Date(b.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <Button size="sm" onClick={() => setConfirmRestorePath(b.filePath)}>
                        <ArchiveRestore className="size-3.5" /> Restore
                      </Button>
                    </div>
                  ))
                )}
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <h3 className="font-display font-semibold text-[#E4E7EC]">
                    Deleted Conversations
                  </h3>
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
                            onClick={() => setConfirmPurgeConvId(c.id)}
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
                  <h3 className="font-display font-semibold text-[#E4E7EC]">Deleted Projects</h3>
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
              <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                Desktop Updates &amp; Developer
              </h2>
              <Card variant="inset" className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="font-medium text-[#E2E8F0]">
                      Installed Version:{" "}
                      <span className="font-mono">{updateState?.currentVersion ?? "1.0.0"}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[#94A3B8]">
                      <span>Channel:</span>
                      <Select
                        value={state.settings.updates.channel}
                        onChange={(e) =>
                          void onUpdateSettings({
                            updates: {
                              ...state.settings.updates,
                              channel: e.target.value as "stable" | "beta",
                            },
                          })
                        }
                        className="py-1"
                      >
                        <option value="stable">Stable</option>
                        <option value="beta">Beta</option>
                      </Select>
                    </div>
                  </div>
                  <Button variant="primary" onClick={() => void onCheckUpdates()}>
                    Check GitHub Releases
                  </Button>
                </div>

                {updateState && (
                  <div className="border-t border-[#262A33] pt-3 space-y-1.5">
                    <div>
                      Status: <StatusTag tone="cyan">{updateState.status}</StatusTag>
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
              </Card>

              <label className="flex items-center gap-2 text-[#E2E8F0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.settings.developerMode}
                  onChange={(e) => void onUpdateSettings({ developerMode: e.target.checked })}
                  className="accent-[#38BDF8]"
                />
                Enable Developer Diagnostics
              </label>

              <div className="border-t border-[#262A33] pt-4">
                <Button variant="danger" onClick={() => setConfirmReset(true)}>
                  <RotateCcw className="size-3.5" /> Reset All Settings to Defaults
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={confirmRestorePath !== null}
        title="Restore workspace from backup?"
        description="Restoring replaces current settings, conversations, memories, and knowledge items with the selected snapshot."
        confirmLabel="Restore Backup"
        tone="warning"
        onCancel={() => setConfirmRestorePath(null)}
        onConfirm={() => {
          if (!confirmRestorePath) return;
          const filePath = confirmRestorePath;
          setConfirmRestorePath(null);
          void onRestoreBackup(filePath);
        }}
      />

      <ConfirmDialog
        open={confirmPurgeConvId !== null}
        title="Permanently delete conversation?"
        description="This permanently erases the conversation from disk and cannot be undone."
        confirmLabel="Purge Forever"
        tone="danger"
        onCancel={() => setConfirmPurgeConvId(null)}
        onConfirm={() => {
          if (!confirmPurgeConvId) return;
          const id = confirmPurgeConvId;
          setConfirmPurgeConvId(null);
          void onPurgeConversation(id);
        }}
      />

      <ConfirmDialog
        open={confirmReset}
        title="Reset all settings to defaults?"
        description="This resets voice, appearance, operating mode, and profile settings back to factory defaults."
        confirmLabel="Reset Settings"
        tone="danger"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          void onResetSettings();
        }}
      />
    </div>
  );
}
