import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Bot,
  Check,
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
  ThumbsDown,
  ThumbsUp,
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
import { applyDictationUtterance, parseVoiceCommand } from "../../../../shared/voice-commands";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  Select,
  StatusTag,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

interface AssistantViewProps {
  state: DesktopAppState;
  activeConversationId: string | null;
  streamingText: string;
  isGenerating: boolean;
  isTranscribing?: boolean;
  voiceStatus: VoiceEngineStatus | null;
  voiceTranscript?: {
    id: string;
    text: string;
    engine: string;
    mode: "local" | "cloud";
  } | null;
  onRefreshState: (next: DesktopAppState) => void;
  onSelectConversation: (id: string) => void;
  onSendPrompt: (
    prompt: string,
    options?: {
      conversationId?: string;
      overrideProviderId?: ProviderId;
      overrideModelId?: string;
      attachments?: AttachmentRef[];
      useKnowledge?: boolean;
    },
  ) => Promise<void>;
  onStopGeneration: () => void;
  onToggleMic: () => void;
  onOpenVoiceSettings?: () => void;
  onNavigateCommand: (section: string) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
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
  isTranscribing = false,
  voiceStatus,
  voiceTranscript = null,
  onRefreshState,
  onSelectConversation,
  onSendPrompt,
  onStopGeneration,
  onToggleMic,
  onOpenVoiceSettings,
  onNavigateCommand,
  onNotify,
}: AssistantViewProps) {
  const [search, setSearch] = useState("");
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<AttachmentRef[]>([]);
  const [useKnowledge, setUseKnowledge] = useState(false);
  const [dictationText, setDictationText] = useState("");
  const [dictationPaused, setDictationPaused] = useState(false);
  const [dictationDraftPhrase, setDictationDraftPhrase] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedbackByMsg, setFeedbackByMsg] = useState<Record<string, "positive" | "negative">>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [composerNotice, setComposerNotice] = useState<{
    tone: "warning" | "info" | "success" | "error";
    text: string;
  } | null>(null);

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const lastTranscriptIdRef = useRef<string | null>(null);

  const visibleConversations = state.conversations
    .filter((c) => !c.deletedAt)
    .filter((c) => c.title.toLowerCase().includes(search.trim().toLowerCase()));

  const activeConv =
    visibleConversations.find((c) => c.id === activeConversationId) ??
    visibleConversations[0] ??
    null;

  const voiceMode = state.settings.voice.mode;
  const cachedModels = state.cachedModels[state.settings.activeProviderId] ?? [];

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    feedEndRef.current?.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth" });
  }, [activeConv?.messages.length, streamingText, isGenerating]);

  useEffect(() => {
    if (!voiceTranscript || voiceTranscript.id === lastTranscriptIdRef.current) return;
    lastTranscriptIdRef.current = voiceTranscript.id;

    if (voiceMode === "dictation") {
      const res = applyDictationUtterance(dictationText, voiceTranscript.text);
      if (res.action === "pause") setDictationPaused(true);
      else if (res.action === "resume") setDictationPaused(false);
      else if (res.action === "copy") {
        void getBridge().copyClipboard(dictationText);
        onNotify?.("info", "Dictation text copied");
      } else if (res.action === "finish") setDictationPaused(true);
      else if (!dictationPaused) setDictationText(res.text);
      return;
    }

    setInput((prev) => {
      const base = prev.trimEnd();
      return base ? `${base} ${voiceTranscript.text}` : voiceTranscript.text;
    });
    setComposerNotice({
      tone: "info",
      text: `Transcribed via ${voiceTranscript.engine} (${voiceTranscript.mode === "local" ? "local on-device" : "cloud STT"}). Review or edit before sending.`,
    });
    window.setTimeout(() => composerRef.current?.focus(), 0);
  }, [dictationPaused, dictationText, onNotify, voiceMode, voiceTranscript]);

  const handleCopy = (id: string, content: string) => {
    void getBridge().copyClipboard(content);
    setCopiedId(id);
    onNotify?.("info", "Copied to clipboard");
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const handleNewChat = async () => {
    try {
      const conv = await getBridge().createConversation("New conversation");
      const next = (await getBridge().getState()) as DesktopAppState;
      onRefreshState(next);
      onSelectConversation(conv.id);
    } catch (err) {
      onNotify?.(
        "error",
        "Could not create conversation",
        err instanceof Error ? err.message : undefined,
      );
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isGenerating) return;
    setComposerNotice(null);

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
        onNotify?.("info", `Switched to ${cmd.mode.toUpperCase()} mode`);
        return;
      }
      if (cmd.kind === "emergency-stop") {
        setInput("");
        const next = (await getBridge().emergencyStop()) as DesktopAppState;
        onRefreshState(next);
        onNotify?.("warning", "Emergency stop triggered");
        return;
      }
    }

    if (voiceMode === "creation") {
      try {
        const project = await getBridge().createProject(trimmed.slice(0, 40), "website", trimmed);
        const next = (await getBridge().getState()) as DesktopAppState;
        onRefreshState(next);
        setInput("");
        onNotify?.("success", "Creator Studio workspace scaffolded", project.name);
        setComposerNotice({
          tone: "success",
          text: `Created Creator Studio workspace "${project.name}". Open Creator Studio to edit and export.`,
        });
      } catch (err) {
        setComposerNotice({
          tone: "error",
          text: err instanceof Error ? err.message : "Could not scaffold Creator Studio workspace.",
        });
      }
      return;
    }

    const currentAttachments = [...attachments];
    setInput("");
    setAttachments([]);
    try {
      await onSendPrompt(trimmed, {
        ...(activeConv ? { conversationId: activeConv.id } : {}),
        attachments: currentAttachments,
        ...(useKnowledge ? { useKnowledge: true } : {}),
      });
    } catch (err) {
      setInput(trimmed);
      setComposerNotice({
        tone: "warning",
        text: err instanceof Error ? err.message : "Failed to send prompt.",
      });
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
    else if (res.action === "copy") {
      void getBridge().copyClipboard(dictationText);
      onNotify?.("info", "Dictation text copied");
    } else if (res.action === "finish") setDictationPaused(true);
    else if (!dictationPaused) setDictationText(res.text);
    setDictationDraftPhrase("");
  };

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-72 shrink-0 flex-col border-r border-[#262A33] bg-[#0F1014]">
        <div className="space-y-2.5 border-b border-[#262A33] p-3">
          <Button variant="primary" className="w-full" onClick={handleNewChat}>
            <FilePlus2 className="size-4" />
            New Conversation
          </Button>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-[#64748B]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search history..."
              className="pl-8"
            />
          </div>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {visibleConversations.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-[#64748B]">
              No matching conversations.
            </p>
          ) : (
            visibleConversations.map((c) => (
              <div
                key={c.id}
                className={`group flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                  activeConv?.id === c.id
                    ? "bg-[#171A20] text-[#E4E7EC] ring-1 ring-[#38BDF8]/40"
                    : "text-[#94A3B8] hover:bg-[#171A20]/50 hover:text-[#E2E8F0]"
                }`}
              >
                {renamingId === c.id ? (
                  <form
                    className="flex flex-1 gap-1"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const next = (await getBridge().renameConversation(
                          c.id,
                          renameValue,
                        )) as DesktopAppState;
                        onRefreshState(next);
                        setRenamingId(null);
                      } catch (err) {
                        onNotify?.(
                          "error",
                          "Could not rename conversation",
                          err instanceof Error ? err.message : undefined,
                        );
                      }
                    }}
                  >
                    <input
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => setRenamingId(null)}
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
                  aria-label="Rename conversation"
                  onClick={() => {
                    setRenamingId(c.id);
                    setRenameValue(c.title);
                  }}
                  className="rounded p-1 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:text-[#38BDF8]"
                >
                  <Pencil className="size-3" />
                </button>
                <button
                  type="button"
                  aria-label="Move conversation to Recovery Centre"
                  onClick={() => setConfirmDeleteId(c.id)}
                  className="rounded p-1 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:text-red-400"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col bg-[#060709]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262A33] bg-[#0F1014] px-5 py-3">
          <div
            role="tablist"
            aria-label="Assistant mode"
            className="flex flex-wrap items-center gap-1.5"
          >
            {VOICE_MODES.map((m) => (
              <button
                key={m.id}
                role="tab"
                aria-selected={voiceMode === m.id}
                type="button"
                onClick={async () => {
                  const next = (await getBridge().updateSettings({
                    voice: { ...state.settings.voice, mode: m.id },
                  })) as DesktopAppState;
                  onRefreshState(next);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  voiceMode === m.id
                    ? "bg-[#38BDF8] text-[#060709]"
                    : "border border-[#262A33] bg-[#171A20] text-[#E2E8F0] hover:border-[#38BDF8]/50"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Select
              aria-label="Active AI provider"
              value={state.settings.activeProviderId}
              onChange={async (e) => {
                const next = (await getBridge().updateSettings({
                  activeProviderId: e.target.value as ProviderId,
                })) as DesktopAppState;
                onRefreshState(next);
              }}
              className="py-1"
            >
              {Object.values(state.providers).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>

            <input
              list="onyx-active-models"
              aria-label="Active model ID"
              value={state.settings.activeModelId}
              onChange={async (e) => {
                const next = (await getBridge().updateSettings({
                  activeModelId: e.target.value,
                })) as DesktopAppState;
                onRefreshState(next);
              }}
              placeholder="Model ID"
              className="w-44 rounded-lg border border-[#262A33] bg-[#060709] px-2.5 py-1 font-mono text-xs text-[#E2E8F0]"
            />
            <datalist id="onyx-active-models">
              {cachedModels.map((m) => (
                <option key={m.id} value={m.id} />
              ))}
            </datalist>

            <Button
              size="sm"
              variant={state.settings.voice.ttsEnabled ? "accent-outline" : "secondary"}
              onClick={async () => {
                await getBridge().voiceStopSpeaking();
                const next = (await getBridge().updateSettings({
                  voice: { ...state.settings.voice, ttsEnabled: !state.settings.voice.ttsEnabled },
                })) as DesktopAppState;
                onRefreshState(next);
              }}
              title="Toggle spoken replies"
              aria-label="Toggle spoken replies"
            >
              {state.settings.voice.ttsEnabled ? (
                <Volume2 className="size-3.5" />
              ) : (
                <VolumeX className="size-3.5" />
              )}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262A33] bg-[#060709] px-5 py-1.5 text-[11px] text-[#94A3B8]">
          <span>
            Routing:{" "}
            <strong
              className={`font-mono uppercase ${
                state.settings.operatingMode === "offline" ? "text-[#A78BFA]" : "text-[#38BDF8]"
              }`}
            >
              {state.settings.operatingMode}
            </strong>
            {" · "}
            {state.settings.operatingMode === "offline"
              ? "Cloud endpoints blocked (local loopback only)"
              : state.settings.operatingMode === "auto"
                ? `Preferred provider: ${state.providers[state.settings.activeProviderId]?.name ?? state.settings.activeProviderId}`
                : `Cloud active: ${state.providers[state.settings.activeProviderId]?.name ?? state.settings.activeProviderId}`}
          </span>
          {voiceStatus && (
            <div className="flex items-center gap-2 text-[11px]">
              <span
                className={`truncate ${voiceStatus.sttAvailable ? "text-[#94A3B8]" : "text-amber-300"}`}
                title={voiceStatus.sttMissingReason ?? voiceStatus.sttEngineName}
              >
                STT: {voiceStatus.sttEngineName}
                {voiceStatus.sttAvailable
                  ? ` (${voiceStatus.sttMode === "cloud" ? "Cloud" : "Local"})`
                  : ""}
              </span>
              {!voiceStatus.sttAvailable && onOpenVoiceSettings && (
                <button
                  type="button"
                  onClick={onOpenVoiceSettings}
                  className="shrink-0 text-[#38BDF8] hover:underline"
                >
                  Configure Voice
                </button>
              )}
            </div>
          )}
        </div>

        {voiceMode === "dictation" ? (
          <div className="flex flex-1 flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                  Dictation Mode Workspace
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Supports long passages, punctuation, &ldquo;new paragraph&rdquo;, &ldquo;delete
                  last sentence&rdquo;, &ldquo;pause dictation&rdquo;, and &ldquo;resume
                  dictation&rdquo;.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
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
                      ? "Stop & Dictate"
                      : "Dictate Mic"}
                </Button>
                <Button size="sm" onClick={() => setDictationPaused((p) => !p)}>
                  {dictationPaused ? "Resume" : "Pause"}
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    void getBridge().copyClipboard(dictationText);
                    onNotify?.("info", "Dictation text copied");
                  }}
                >
                  Copy
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={async () => {
                    await getBridge().knowledgeCreateNote(
                      `Dictation ${new Date().toLocaleDateString()}`,
                      dictationText,
                      "Dictation",
                    );
                    const next = (await getBridge().getState()) as DesktopAppState;
                    onRefreshState(next);
                    onNotify?.("success", "Saved to Knowledge Library");
                  }}
                >
                  Save to Knowledge Library
                </Button>
              </div>
            </div>
            <textarea
              value={dictationText}
              onChange={(e) => setDictationText(e.target.value)}
              placeholder="Dictated text appears here..."
              className="flex-1 rounded-xl border border-[#262A33] bg-[#0F1014] p-4 text-sm leading-relaxed text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
            />
            <form onSubmit={handleDictationSubmit} className="flex gap-2">
              <Input
                value={dictationDraftPhrase}
                onChange={(e) => setDictationDraftPhrase(e.target.value)}
                placeholder="Type or feed dictated phrase / command (e.g. 'new paragraph', 'delete last sentence')..."
                className="flex-1 bg-[#0F1014]"
              />
              <Button type="submit" variant="secondary">
                Apply Phrase
              </Button>
            </form>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {(!activeConv || activeConv.messages.length === 0) &&
                !streamingText &&
                !isGenerating && (
                  <div className="mx-auto max-w-xl pt-8">
                    <EmptyState
                      icon={<Bot className="size-5" />}
                      title="Start a conversation with ONYX"
                      description={`Active routing: ${state.settings.operatingMode.toUpperCase()} · Provider: ${state.providers[state.settings.activeProviderId]?.name ?? state.settings.activeProviderId}`}
                    />
                  </div>
                )}

              {activeConv?.messages.map((m, idx) => (
                <div
                  key={m.id}
                  className={`mx-auto max-w-3xl rounded-xl border p-4 text-sm onyx-surface-edge ${
                    m.role === "user"
                      ? "border-[#38BDF8]/35 bg-[#171A20]"
                      : "border-[#262A33] bg-[#0F1014]"
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono uppercase font-semibold ${
                          m.role === "user" ? "text-[#38BDF8]" : "text-[#E4E7EC]"
                        }`}
                      >
                        {m.role === "user" ? "You" : "ONYX"}
                      </span>
                      {m.modelId && (
                        <StatusTag tone={m.modeUsed === "offline" ? "violet" : "cyan"}>
                          {m.providerId}/{m.modelId}
                        </StatusTag>
                      )}
                      {m.role === "assistant" && (m.taskCategory || m.latencyMs) && (
                        <span className="hidden font-mono text-[10px] text-[#64748B] tabular-nums sm:inline">
                          {[
                            m.taskCategory ? m.taskCategory : null,
                            m.latencyMs ? `${m.latencyMs}ms` : null,
                            m.usedMemoryIds && m.usedMemoryIds.length > 0
                              ? `${m.usedMemoryIds.length} mem`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[10px] text-[#64748B] tabular-nums">
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {m.content && (
                        <button
                          type="button"
                          onClick={() => handleCopy(m.id, m.content)}
                          className="rounded p-1 hover:text-[#38BDF8]"
                          title="Copy message"
                          aria-label="Copy message"
                        >
                          {copiedId === m.id ? (
                            <Check className="size-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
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
                          className="rounded p-1 hover:text-[#38BDF8]"
                          title="Regenerate reply"
                          aria-label="Regenerate reply"
                        >
                          <RefreshCw className="size-3.5" />
                        </button>
                      )}
                      {m.role === "assistant" && m.content && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = (await getBridge().learningRecordFeedback({
                                  targetType: "chat",
                                  targetId: m.id,
                                  providerId: m.providerId ?? null,
                                  modelId: m.modelId ?? null,
                                  taskCategory: m.taskCategory ?? "general",
                                  rating: "positive",
                                  responsePreview: m.content.slice(0, 180),
                                })) as { state: DesktopAppState };
                                onRefreshState(res.state);
                                setFeedbackByMsg((prev) => ({ ...prev, [m.id]: "positive" }));
                                onNotify?.("success", "Positive feedback recorded");
                              } catch {
                                onNotify?.("error", "Could not save feedback");
                              }
                            }}
                            className={`rounded p-1 transition-colors ${
                              feedbackByMsg[m.id] === "positive"
                                ? "text-emerald-400"
                                : "hover:text-emerald-400"
                            }`}
                            title="Helpful reply"
                            aria-label="Mark reply helpful"
                          >
                            <ThumbsUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = (await getBridge().learningRecordFeedback({
                                  targetType: "chat",
                                  targetId: m.id,
                                  providerId: m.providerId ?? null,
                                  modelId: m.modelId ?? null,
                                  taskCategory: m.taskCategory ?? "general",
                                  rating: "negative",
                                  responsePreview: m.content.slice(0, 180),
                                })) as { state: DesktopAppState };
                                onRefreshState(res.state);
                                setFeedbackByMsg((prev) => ({ ...prev, [m.id]: "negative" }));
                                onNotify?.("info", "Negative feedback recorded");
                              } catch {
                                onNotify?.("error", "Could not save feedback");
                              }
                            }}
                            className={`rounded p-1 transition-colors ${
                              feedbackByMsg[m.id] === "negative"
                                ? "text-amber-400"
                                : "hover:text-amber-400"
                            }`}
                            title="Needs improvement"
                            aria-label="Mark reply needs improvement"
                          >
                            <ThumbsDown className="size-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {m.attachments && m.attachments.length > 0 && (
                    <div className="mb-2.5 flex flex-wrap gap-2">
                      {m.attachments.map((att) =>
                        att.dataUrl ? (
                          <img
                            key={att.id}
                            src={att.dataUrl}
                            alt={att.name}
                            className="max-h-24 rounded-lg border border-[#262A33] object-cover"
                          />
                        ) : (
                          <span
                            key={att.id}
                            className="rounded border border-[#262A33] bg-[#060709] px-2 py-0.5 font-mono text-[10px] text-[#94A3B8]"
                          >
                            {att.name}
                          </span>
                        ),
                      )}
                    </div>
                  )}
                  {m.error ? (
                    <InlineAlert tone="error">{m.error}</InlineAlert>
                  ) : (
                    <>
                      <div className="whitespace-pre-wrap leading-relaxed text-[#E2E8F0]">
                        {m.content}
                      </div>
                      {m.citations && m.citations.length > 0 && (
                        <div className="mt-3 border-t border-[#262A33] pt-2.5 space-y-1.5">
                          <div className="font-mono text-[10px] uppercase text-[#38BDF8]">
                            Verified Local Sources ({m.citations.length})
                          </div>
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {m.citations.map((cit, cIdx) => (
                              <button
                                key={cit.chunkId}
                                type="button"
                                onClick={() => onNavigateCommand("knowledge-library")}
                                className="rounded-lg border border-[#262A33] bg-[#060709] p-2 text-left text-[11px] transition-colors hover:border-[#38BDF8]/50"
                              >
                                <div className="truncate font-mono text-[#38BDF8]">
                                  [{cIdx + 1}] {cit.documentTitle} · {cit.sectionTitle}
                                </div>
                                <div className="mt-0.5 line-clamp-2 text-[#94A3B8]">
                                  {cit.excerpt}
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ))}

              {isGenerating && !streamingText && (
                <div className="mx-auto max-w-3xl rounded-xl border border-[#38BDF8]/35 bg-[#0F1014] p-4 text-sm">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase text-[#38BDF8]">
                    <span>ONYX · Thinking…</span>
                    <span className="text-[#94A3B8]">
                      {state.settings.operatingMode === "offline"
                        ? "Local runtime"
                        : state.providers[state.settings.activeProviderId]?.name}
                    </span>
                  </div>
                </div>
              )}

              {streamingText && (
                <div className="mx-auto max-w-3xl rounded-xl border border-[#38BDF8]/45 bg-[#0F1014] p-4 text-sm">
                  <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[11px] uppercase text-[#38BDF8]">
                    <span>ONYX · Generating</span>
                    <span className="text-[10px] text-[#94A3B8]">Streaming response</span>
                  </div>
                  <div className="whitespace-pre-wrap leading-relaxed text-[#E2E8F0]">
                    {streamingText}
                  </div>
                </div>
              )}
              <div ref={feedEndRef} />
            </div>

            <div className="border-t border-[#262A33] bg-[#0F1014] p-4">
              {(voiceStatus?.micActive || isTranscribing) && (
                <div className="mx-auto mb-2 flex max-w-3xl items-center justify-between rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 py-1.5 text-xs text-[#E2E8F0]">
                  <span className="flex items-center gap-2">
                    <span
                      className={`size-2 rounded-full ${
                        voiceStatus?.micActive
                          ? "animate-pulse bg-red-400"
                          : "animate-pulse bg-[#38BDF8]"
                      }`}
                    />
                    {voiceStatus?.micActive
                      ? "Microphone recording — speak clearly, then click the mic button again to stop & transcribe."
                      : `Transcribing captured speech (${voiceStatus?.sttEngineName ?? "STT"})…`}
                  </span>
                  {voiceStatus?.micActive && (
                    <button
                      type="button"
                      onClick={onToggleMic}
                      className="font-medium text-[#38BDF8] hover:underline"
                    >
                      Stop &amp; Transcribe
                    </button>
                  )}
                </div>
              )}
              {composerNotice && (
                <div className="mx-auto mb-2 max-w-3xl">
                  <InlineAlert tone={composerNotice.tone} onDismiss={() => setComposerNotice(null)}>
                    {composerNotice.text}
                  </InlineAlert>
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
                        aria-label={`Remove ${a.name}`}
                        className="text-[#94A3B8] hover:text-red-400"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <form onSubmit={handleSend} className="mx-auto flex max-w-3xl items-end gap-2">
                <label
                  title="Attach files or images"
                  className="cursor-pointer rounded-lg border border-[#262A33] bg-[#171A20] p-2.5 text-[#94A3B8] transition-colors hover:border-[#38BDF8]/60 hover:text-[#E2E8F0]"
                >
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
                  onClick={() => setUseKnowledge((v) => !v)}
                  aria-pressed={useKnowledge}
                  title="Ground replies in local Knowledge Library documents"
                  className={`rounded-lg border p-2.5 transition-colors ${
                    useKnowledge
                      ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                      : "border-[#262A33] bg-[#171A20] text-[#94A3B8] hover:border-[#38BDF8]/60 hover:text-[#E2E8F0]"
                  }`}
                >
                  <BookOpen className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={onToggleMic}
                  disabled={isTranscribing}
                  aria-label={
                    isTranscribing
                      ? "Transcribing audio"
                      : voiceStatus?.micActive
                        ? "Stop microphone"
                        : "Activate microphone"
                  }
                  title={
                    isTranscribing
                      ? "Transcribing speech..."
                      : voiceStatus?.micActive
                        ? "Stop recording & transcribe"
                        : "Record voice input"
                  }
                  className={`rounded-lg border p-2.5 transition-colors disabled:opacity-60 ${
                    voiceStatus?.micActive
                      ? "border-red-400 bg-red-500/15 text-red-300"
                      : isTranscribing
                        ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                        : "border-[#262A33] bg-[#171A20] text-[#94A3B8] hover:border-[#38BDF8]/60 hover:text-[#E2E8F0]"
                  }`}
                >
                  {voiceStatus?.micActive ? (
                    <Mic className="size-4 animate-pulse" />
                  ) : (
                    <MicOff className="size-4" />
                  )}
                </button>
                <textarea
                  ref={composerRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={
                    voiceMode === "command"
                      ? 'Say or type a command (e.g. "Switch to Offline Mode", "Open Settings")...'
                      : voiceMode === "creation"
                        ? "Describe a project to scaffold in Creator Studio..."
                        : "Message ONYX… (Enter to send, Shift+Enter for newline)"
                  }
                  className="max-h-36 min-h-[42px] flex-1 resize-none rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2.5 text-sm text-[#E2E8F0] placeholder:text-[#64748B] transition-colors focus:border-[#38BDF8] focus:outline-none"
                />
                {isGenerating ? (
                  <Button type="button" variant="danger" size="lg" onClick={onStopGeneration}>
                    <Square className="size-3.5" />
                    Stop
                  </Button>
                ) : (
                  <Button type="submit" variant="primary" size="lg">
                    <Send className="size-4" />
                    Send
                  </Button>
                )}
              </form>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Move conversation to Recovery Centre?"
        description="You can restore or permanently purge this conversation later from Settings → Backup & Recovery."
        confirmLabel="Move to Recovery"
        tone="warning"
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (!confirmDeleteId) return;
          const id = confirmDeleteId;
          setConfirmDeleteId(null);
          void getBridge()
            .deleteConversation(id)
            .then((next) => {
              onRefreshState(next as DesktopAppState);
              onNotify?.("info", "Moved conversation to Recovery Centre");
            });
        }}
      />
    </div>
  );
}
