import { useState } from "react";
import {
  Copy,
  FilePlus2,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  AttachmentRef,
  ProviderId,
  VoiceEngineStatus,
  VoiceMode,
} from "../../../../shared/types";
import { applyDictationUtterance, parseVoiceCommand } from "../../services/voice/voice-service";
import { getBridge, type DesktopAppState } from "../types";

interface AssistantViewProps {
  state: DesktopAppState;
  activeConversationId: string | null;
  streamingText: string;
  isGenerating: boolean;
  voiceStatus: VoiceEngineStatus | null;
  onRefreshState: (next: DesktopAppState) => void;
  onSelectConversation: (id: string) => void;
  onSendPrompt: (
    prompt: string,
    options?: {
      conversationId?: string;
      overrideProviderId?: ProviderId;
      overrideModelId?: string;
      attachments?: AttachmentRef[];
    },
  ) => Promise<void>;
  onStopGeneration: () => void;
  onToggleMic: () => void;
  onNavigateCommand: (section: string) => void;
}

const VOICE_MODES: Array<{ id: VoiceMode; label: string }> = [
  { id: "conversation", label: "Conversation" },
  { id: "dictation", label: "Dictation" },
  { id: "command", label: "Command" },
  { id: "creation", label: "Creation" },
];

export function AssistantView({
  state,
  activeConversationId,
  streamingText,
  isGenerating,
  voiceStatus,
  onRefreshState,
  onSelectConversation,
  onSendPrompt,
  onStopGeneration,
  onToggleMic,
  onNavigateCommand,
}: AssistantViewProps) {
  const [search, setSearch] = useState("");
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<AttachmentRef[]>([]);
  const [dictationText, setDictationText] = useState("");
  const [dictationPaused, setDictationPaused] = useState(false);
  const [dictationDraftPhrase, setDictationDraftPhrase] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const visibleConversations = state.conversations
    .filter((c) => !c.deletedAt)
    .filter((c) => c.title.toLowerCase().includes(search.trim().toLowerCase()));

  const activeConv =
    visibleConversations.find((c) => c.id === activeConversationId) ??
    visibleConversations[0] ??
    null;

  const voiceMode = state.settings.voice.mode;
  const cachedModels = state.cachedModels[state.settings.activeProviderId] ?? [];

  const handleNewChat = async () => {
    const conv = await getBridge().createConversation("New conversation");
    const next = (await getBridge().getState()) as DesktopAppState;
    onRefreshState(next);
    onSelectConversation(conv.id);
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isGenerating) return;
    setErrorBanner(null);

    if (voiceMode === "command") {
      const cmd = parseVoiceCommand(trimmed);
      if (cmd.kind === "navigate") {
        setInput("");
        onNavigateCommand(cmd.section);
        return;
      }
      if (cmd.kind === "mode") {
        setInput("");
        const next = (await getBridge().updateSettings({
          operatingMode: cmd.mode,
        })) as DesktopAppState;
        onRefreshState(next);
        return;
      }
      if (cmd.kind === "emergency-stop") {
        setInput("");
        const next = (await getBridge().emergencyStop()) as DesktopAppState;
        onRefreshState(next);
        return;
      }
    }

    if (voiceMode === "creation") {
      const project = await getBridge().createProject(trimmed.slice(0, 40), "website", trimmed);
      const next = (await getBridge().getState()) as DesktopAppState;
      onRefreshState(next);
      setInput("");
      setErrorBanner(
        `Created Creator Studio workspace "${project.name}". Open Creator Studio to edit/export.`,
      );
      return;
    }

    const currentAttachments = [...attachments];
    setInput("");
    setAttachments([]);
    try {
      await onSendPrompt(trimmed, {
        ...(activeConv ? { conversationId: activeConv.id } : {}),
        attachments: currentAttachments,
      });
    } catch (err) {
      setInput(trimmed);
      setErrorBanner(err instanceof Error ? err.message : "Failed to send prompt.");
    }
  };

  const handleAttach = async (files: FileList | null) => {
    if (!files) return;
    const list: AttachmentRef[] = [];
    for (const file of Array.from(files).slice(0, 4)) {
      if (file.type.startsWith("image/")) {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ""));
          reader.readAsDataURL(file);
        });
        list.push({
          id: crypto.randomUUID(),
          name: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          dataUrl,
        });
      } else {
        const text = await file.text();
        list.push({
          id: crypto.randomUUID(),
          name: file.name,
          mimeType: file.type || "text/plain",
          sizeBytes: file.size,
          textExcerpt: text.slice(0, 8000),
        });
      }
    }
    setAttachments((prev) => [...prev, ...list]);
  };

  const handleDictationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dictationDraftPhrase.trim()) return;
    const res = applyDictationUtterance(dictationText, dictationDraftPhrase);
    if (res.action === "pause") setDictationPaused(true);
    else if (res.action === "resume") setDictationPaused(false);
    else if (res.action === "copy") void getBridge().copyClipboard(dictationText);
    else if (res.action === "finish") setDictationPaused(true);
    else if (!dictationPaused) setDictationText(res.text);
    setDictationDraftPhrase("");
  };

  return (
    <div className="flex h-full">
      <div className="flex w-72 shrink-0 flex-col border-r border-[#262A33] bg-[#0F1014]">
        <div className="space-y-2 border-b border-[#262A33] p-3">
          <button
            type="button"
            onClick={handleNewChat}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#38BDF8] px-3 py-2 text-xs font-semibold text-[#060709] hover:bg-[#38BDF8]/90"
          >
            <FilePlus2 className="size-4" />
            New Conversation
          </button>
          <div className="relative">
            <Search className="absolute top-2.5 left-2.5 size-3.5 text-[#64748B]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search history..."
              className="w-full rounded-lg border border-[#262A33] bg-[#060709] py-2 pr-3 pl-8 text-xs text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {visibleConversations.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs ${
                activeConv?.id === c.id
                  ? "bg-[#171A20] text-[#E2E8F0] ring-1 ring-[#38BDF8]/40"
                  : "text-[#94A3B8] hover:bg-[#171A20]/50 hover:text-[#E2E8F0]"
              }`}
            >
              {renamingId === c.id ? (
                <form
                  className="flex flex-1 gap-1"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const next = (await getBridge().renameConversation(
                      c.id,
                      renameValue,
                    )) as DesktopAppState;
                    onRefreshState(next);
                    setRenamingId(null);
                  }}
                >
                  <input
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    autoFocus
                    className="w-full rounded border border-[#38BDF8] bg-[#060709] px-1.5 py-0.5 text-xs text-[#E2E8F0]"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectConversation(c.id)}
                  className="flex-1 truncate text-left"
                >
                  {c.title}
                </button>
              )}
              <button
                type="button"
                aria-label="Rename"
                onClick={() => {
                  setRenamingId(c.id);
                  setRenameValue(c.title);
                }}
                className="opacity-0 group-hover:opacity-100 hover:text-[#38BDF8]"
              >
                <Pencil className="size-3" />
              </button>
              <button
                type="button"
                aria-label="Move to Recovery Centre"
                onClick={async () => {
                  const next = (await getBridge().deleteConversation(c.id)) as DesktopAppState;
                  onRefreshState(next);
                }}
                className="opacity-0 group-hover:opacity-100 hover:text-red-400"
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col bg-[#060709]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262A33] bg-[#0F1014] px-5 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {VOICE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={async () => {
                  const next = (await getBridge().updateSettings({
                    voice: { ...state.settings.voice, mode: m.id },
                  })) as DesktopAppState;
                  onRefreshState(next);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  voiceMode === m.id
                    ? "bg-[#38BDF8] text-[#060709]"
                    : "border border-[#262A33] bg-[#171A20] text-[#E2E8F0]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={state.settings.activeProviderId}
              onChange={async (e) => {
                const next = (await getBridge().updateSettings({
                  activeProviderId: e.target.value as ProviderId,
                })) as DesktopAppState;
                onRefreshState(next);
              }}
              className="rounded-md border border-[#262A33] bg-[#171A20] px-2.5 py-1 text-[#E2E8F0]"
            >
              {Object.values(state.providers).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <input
              list="onyx-active-models"
              value={state.settings.activeModelId}
              onChange={async (e) => {
                const next = (await getBridge().updateSettings({
                  activeModelId: e.target.value,
                })) as DesktopAppState;
                onRefreshState(next);
              }}
              placeholder="Model ID"
              className="w-44 rounded-md border border-[#262A33] bg-[#171A20] px-2.5 py-1 text-[#E2E8F0]"
            />
            <datalist id="onyx-active-models">
              {cachedModels.map((m) => (
                <option key={m.id} value={m.id} />
              ))}
            </datalist>

            <button
              type="button"
              onClick={async () => {
                await getBridge().voiceStopSpeaking();
                const next = (await getBridge().updateSettings({
                  voice: { ...state.settings.voice, ttsEnabled: !state.settings.voice.ttsEnabled },
                })) as DesktopAppState;
                onRefreshState(next);
              }}
              title="Toggle spoken replies"
              className="rounded-md border border-[#262A33] bg-[#171A20] p-1.5 text-[#E2E8F0]"
            >
              {state.settings.voice.ttsEnabled ? (
                <Volume2 className="size-3.5 text-[#38BDF8]" />
              ) : (
                <VolumeX className="size-3.5 text-[#94A3B8]" />
              )}
            </button>
          </div>
        </div>

        {voiceStatus && !voiceStatus.sttAvailable && (
          <div className="border-b border-[#262A33] bg-[#171A20]/60 px-5 py-2 text-xs text-[#94A3B8]">
            Speech-to-Text engine: {voiceStatus.sttMissingReason}
          </div>
        )}

        {voiceMode === "dictation" ? (
          <div className="flex flex-1 flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#E2E8F0]">Dictation Mode Workspace</h2>
                <p className="text-xs text-[#94A3B8]">
                  Supports long passages, automatic punctuation, &ldquo;new paragraph&rdquo;,
                  &ldquo;delete last sentence&rdquo;, &ldquo;pause dictation&rdquo;, &ldquo;resume
                  dictation&rdquo;.
                </p>
              </div>
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setDictationPaused((p) => !p)}
                  className="rounded-lg border border-[#262A33] bg-[#0F1014] px-3 py-1.5 text-[#E2E8F0]"
                >
                  {dictationPaused ? "Resume" : "Pause"}
                </button>
                <button
                  type="button"
                  onClick={() => void getBridge().copyClipboard(dictationText)}
                  className="rounded-lg border border-[#262A33] bg-[#0F1014] px-3 py-1.5 text-[#E2E8F0]"
                >
                  Copy
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await getBridge().knowledgeCreateNote(
                      `Dictation ${new Date().toLocaleDateString()}`,
                      dictationText,
                      "Dictation",
                    );
                    const next = (await getBridge().getState()) as DesktopAppState;
                    onRefreshState(next);
                  }}
                  className="rounded-lg bg-[#38BDF8] px-3 py-1.5 font-semibold text-[#060709]"
                >
                  Save to Knowledge Library
                </button>
              </div>
            </div>
            <textarea
              value={dictationText}
              onChange={(e) => setDictationText(e.target.value)}
              placeholder="Dictated text appears here..."
              className="flex-1 rounded-xl border border-[#262A33] bg-[#0F1014] p-4 text-sm leading-relaxed text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
            />
            <form onSubmit={handleDictationSubmit} className="flex gap-2">
              <input
                value={dictationDraftPhrase}
                onChange={(e) => setDictationDraftPhrase(e.target.value)}
                placeholder="Type or feed dictated phrase / command (e.g. 'new paragraph', 'delete last sentence')..."
                className="flex-1 rounded-lg border border-[#262A33] bg-[#0F1014] px-3.5 py-2 text-sm text-[#E2E8F0]"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#171A20] px-4 py-2 text-xs font-medium text-[#E2E8F0] ring-1 ring-[#262A33]"
              >
                Apply Phrase
              </button>
            </form>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {(!activeConv || activeConv.messages.length === 0) && !streamingText && (
                <div className="mx-auto max-w-xl rounded-xl border border-[#262A33] bg-[#0F1014] p-6 text-center">
                  <div className="text-sm font-semibold text-[#E2E8F0]">
                    Start a conversation with ONYX
                  </div>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Active mode:{" "}
                    <span className="font-mono uppercase text-[#38BDF8]">
                      {state.settings.operatingMode}
                    </span>{" "}
                    · Provider: {state.providers[state.settings.activeProviderId]?.name}
                  </p>
                </div>
              )}

              {activeConv?.messages.map((m, idx) => (
                <div
                  key={m.id}
                  className={`mx-auto max-w-3xl rounded-xl border p-4 text-sm ${
                    m.role === "user"
                      ? "border-[#38BDF8]/30 bg-[#171A20]"
                      : "border-[#262A33] bg-[#0F1014]"
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#94A3B8]">
                    <span className="font-mono uppercase">
                      {m.role === "user"
                        ? "You"
                        : `ONYX${m.modelId ? ` · ${m.providerId}/${m.modelId}` : ""}`}
                    </span>
                    <div className="flex items-center gap-2">
                      {m.content && (
                        <button
                          type="button"
                          onClick={() => void getBridge().copyClipboard(m.content)}
                          className="hover:text-[#38BDF8]"
                          title="Copy"
                        >
                          <Copy className="size-3.5" />
                        </button>
                      )}
                      {m.role === "assistant" && idx === activeConv.messages.length - 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const lastUser = [...activeConv.messages]
                              .reverse()
                              .find((x) => x.role === "user");
                            if (lastUser)
                              void onSendPrompt(lastUser.content, {
                                conversationId: activeConv.id,
                              });
                          }}
                          className="hover:text-[#38BDF8]"
                          title="Regenerate"
                        >
                          <RefreshCw className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {m.error ? (
                    <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                      {m.error}
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap leading-relaxed text-[#E2E8F0]">
                      {m.content}
                    </div>
                  )}
                </div>
              ))}

              {streamingText && (
                <div className="mx-auto max-w-3xl rounded-xl border border-[#38BDF8]/40 bg-[#0F1014] p-4 text-sm">
                  <div className="mb-1 font-mono text-[11px] uppercase text-[#38BDF8]">
                    ONYX · Streaming
                  </div>
                  <div className="whitespace-pre-wrap leading-relaxed text-[#E2E8F0]">
                    {streamingText}
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-[#262A33] bg-[#0F1014] p-4">
              {errorBanner && (
                <div className="mx-auto mb-2 max-w-3xl rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  {errorBanner}
                </div>
              )}
              {attachments.length > 0 && (
                <div className="mx-auto mb-2 flex max-w-3xl flex-wrap gap-2">
                  {attachments.map((a) => (
                    <span
                      key={a.id}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#262A33] bg-[#171A20] px-2.5 py-1 text-xs text-[#E2E8F0]"
                    >
                      {a.name}
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                        className="text-[#94A3B8] hover:text-red-400"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <form onSubmit={handleSend} className="mx-auto flex max-w-3xl items-center gap-2">
                <label className="cursor-pointer rounded-lg border border-[#262A33] bg-[#171A20] p-2.5 text-[#94A3B8] hover:border-[#38BDF8]/60 hover:text-[#E2E8F0]">
                  <Paperclip className="size-4" />
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleAttach(e.target.files)}
                  />
                </label>
                <button
                  type="button"
                  onClick={onToggleMic}
                  className={`rounded-lg border p-2.5 ${
                    voiceStatus?.micActive
                      ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                      : "border-[#262A33] bg-[#171A20] text-[#94A3B8]"
                  }`}
                >
                  {voiceStatus?.micActive ? (
                    <Mic className="size-4" />
                  ) : (
                    <MicOff className="size-4" />
                  )}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    voiceMode === "command"
                      ? 'Say or type a command (e.g. "Switch to Offline Mode", "Open Settings")...'
                      : voiceMode === "creation"
                        ? "Describe a project to scaffold in Creator Studio..."
                        : "Message ONYX..."
                  }
                  className="flex-1 rounded-lg border border-[#262A33] bg-[#060709] px-3.5 py-2.5 text-sm text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
                />
                {isGenerating ? (
                  <button
                    type="button"
                    onClick={onStopGeneration}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-4 py-2.5 text-xs font-semibold text-red-300"
                  >
                    <Square className="size-3.5" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2.5 text-sm font-semibold text-[#060709] hover:bg-[#38BDF8]/90"
                  >
                    <Send className="size-4" />
                    Send
                  </button>
                )}
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
