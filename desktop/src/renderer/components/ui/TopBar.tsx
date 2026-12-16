import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  BookOpen,
  Bot,
  Command,
  Cpu,
  FolderKanban,
  Lock,
  Search,
  User,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import type { NavSectionId } from "../../../../../shared/types";
import type { DesktopAppState } from "../../types";

const NAV_LABELS: Record<NavSectionId, { title: string; subtitle: string }> = {
  home: { title: "Home", subtitle: "Command hub & digital presence" },
  assistant: { title: "Assistant", subtitle: "Voice, conversation, dictation & commands" },
  intelligence: {
    title: "Intelligence Engine",
    subtitle: "Task routing, privacy policies & execution telemetry",
  },
  agents: {
    title: "Agent Center",
    subtitle: "6 specialized agents, approval gates & sandboxing",
  },
  tools: {
    title: "Tool Ecosystem",
    subtitle: "16 Zod-validated tools, risk policies & audit log",
  },
  computer: {
    title: "Computer Control",
    subtitle: "Permissioned automation, screen vision & workflow builder",
  },
  research: {
    title: "Research Studio",
    subtitle: "Multi-mode web & local RAG synthesis with citations",
  },
  coding: {
    title: "Coding Studio",
    subtitle: "Confined workspace tree, AI patches & allowlisted tests",
  },
  projects: {
    title: "ONYX Projects",
    subtitle: "Unified workspaces, milestones & linked resources",
  },
  outputs: {
    title: "Output Manager",
    subtitle: "Generated PDF, DOCX, Markdown & CSV export archive",
  },
  learning: {
    title: "Learning Engine",
    subtitle: "Feedback ledger & bounded adaptive routing preferences",
  },
  hardware: {
    title: "Hardware Intelligence",
    subtitle: "CPU/RAM/GPU inspection & honest model fit compatibility",
  },
  activity: {
    title: "Activity Center",
    subtitle: "Live agents, workflows, research runs & model downloads",
  },
  health: {
    title: "Health Center",
    subtitle: "Subsystem probes, registered modules & redacted diagnostics",
  },
  "mission-control": { title: "Mission Control", subtitle: "Agents, queues & approval gates" },
  "creator-studio": { title: "Creator Studio", subtitle: "Build, preview & export workspaces" },
  "knowledge-library": {
    title: "Knowledge Library",
    subtitle: "Collections, chunked docs & verified RAG",
  },
  memory: {
    title: "Memory Center",
    subtitle: "Persistent memories, approvals & revision history",
  },
  integrations: { title: "Integrations", subtitle: "Local apps, permissions & security log" },
  "ai-models": { title: "Model Hub", subtitle: "Providers, local runtimes & model catalog" },
  "system-monitor": { title: "System Monitor", subtitle: "Live hardware & runtime telemetry" },
  settings: { title: "Settings", subtitle: "Profiles, voice, privacy & backups" },
};

interface TopBarProps {
  state: DesktopAppState;
  activeNav: NavSectionId;
  searchOpen: boolean;
  onOpenSearch: () => void;
  onCloseSearch: () => void;
  onNavigate: (section: NavSectionId) => void;
  onSelectConversation: (conversationId: string) => void;
  onTogglePrivateMode: () => void;
}

export function TopBar({
  state,
  activeNav,
  searchOpen,
  onOpenSearch,
  onCloseSearch,
  onNavigate,
  onSelectConversation,
  onTogglePrivateMode,
}: TopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (searchOpen) onCloseSearch();
        else onOpenSearch();
      } else if (e.key === "Escape") {
        if (notifOpen) setNotifOpen(false);
        if (searchOpen) onCloseSearch();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen, notifOpen, onOpenSearch, onCloseSearch]);

  const activeProfile =
    state.settings.profiles.find((p) => p.id === state.settings.activeProfileId) ??
    state.settings.profiles[0];
  const activeProvider = state.providers[state.settings.activeProviderId];
  const currentMeta = NAV_LABELS[activeNav] ?? NAV_LABELS.home;
  const recentNotifications = state.notifications.slice(0, 8);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sections = (Object.keys(NAV_LABELS) as NavSectionId[])
      .map((id) => ({ id, ...NAV_LABELS[id] }))
      .filter((s) => !q || `${s.title} ${s.subtitle}`.toLowerCase().includes(q));

    const conversations = state.conversations
      .filter((c) => !c.deletedAt)
      .filter((c) => !q || c.title.toLowerCase().includes(q))
      .slice(0, 5);

    const projects = state.projects
      .filter((p) => !p.deletedAt)
      .filter((p) => !q || `${p.name} ${p.category}`.toLowerCase().includes(q))
      .slice(0, 5);

    const docs = state.knowledge
      .filter((d) => !q || `${d.title} ${d.folder}`.toLowerCase().includes(q))
      .slice(0, 4);

    const onyxProjects = state.onyxProjects
      .filter((p) => !q || `${p.name} ${p.type}`.toLowerCase().includes(q))
      .slice(0, 4);

    const researchRuns = state.researchProjects
      .filter((r) => !q || `${r.title} ${r.objective}`.toLowerCase().includes(q))
      .slice(0, 4);

    return { sections, conversations, projects, docs, onyxProjects, researchRuns };
  }, [
    query,
    state.conversations,
    state.projects,
    state.knowledge,
    state.onyxProjects,
    state.researchProjects,
  ]);

  return (
    <>
      <header
        className={`relative z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#262A33] px-5 ${
          state.settings.privateMode ? "bg-[#0B0714]" : "bg-[#0F1014]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="hidden font-mono text-[11px] tracking-[0.16em] text-[#64748B] uppercase md:inline">
            ONYX
          </span>
          <span className="hidden text-[#262A33] md:inline">/</span>
          <span className="font-display text-sm font-semibold text-[#E4E7EC] truncate">
            {currentMeta.title}
          </span>
          <span className="hidden text-[#262A33] sm:inline">/</span>
          <span className="hidden truncate text-xs text-[#94A3B8] sm:inline">
            {currentMeta.subtitle}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-3 text-xs text-[#94A3B8] transition-colors hover:border-[#38BDF8]/55 hover:text-[#E2E8F0] whitespace-nowrap shrink-0"
          >
            <Search className="size-3.5 text-[#38BDF8]" />
            <span className="hidden sm:inline">Quick Jump</span>
            <kbd className="hidden rounded border border-[#262A33] bg-[#171A20] px-1.5 py-0.5 font-mono text-[10px] text-[#94A3B8] md:inline-flex items-center gap-0.5">
              <Command className="size-2.5" />K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("ai-models")}
            title="Active AI mode & model"
            className="hidden h-8 items-center gap-2 rounded-lg border border-[#262A33] bg-[#060709] px-2.5 text-xs transition-colors hover:border-[#38BDF8]/55 md:inline-flex whitespace-nowrap shrink-0"
          >
            {state.settings.operatingMode === "offline" ? (
              <WifiOff className="size-3.5 text-[#A78BFA]" />
            ) : (
              <Wifi className="size-3.5 text-[#38BDF8]" />
            )}
            <span
              className={`font-mono text-[11px] uppercase ${
                state.settings.operatingMode === "offline" ? "text-[#A78BFA]" : "text-[#38BDF8]"
              }`}
            >
              {state.settings.operatingMode}
            </span>
            <span className="text-[#64748B]">·</span>
            <span className="max-w-[140px] truncate font-mono text-[11px] text-[#E2E8F0]">
              {state.settings.activeModelId || activeProvider?.name || "Unset"}
            </span>
          </button>

          <button
            type="button"
            onClick={onTogglePrivateMode}
            aria-pressed={state.settings.privateMode}
            title="Toggle Private Mode (stealth violet theme & pause memory injection)"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
              state.settings.privateMode
                ? "border-[#A78BFA]/60 bg-[#A78BFA]/15 text-[#A78BFA]"
                : "border-[#262A33] bg-[#060709] text-[#94A3B8] hover:border-[#A78BFA]/50 hover:text-[#E2E8F0]"
            }`}
          >
            <Lock className="size-3.5" />
            <span className="hidden lg:inline">
              {state.settings.privateMode ? "Private On" : "Private"}
            </span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Toggle notifications"
              aria-expanded={notifOpen}
              className="relative inline-flex size-8 items-center justify-center rounded-lg border border-[#262A33] bg-[#060709] text-[#94A3B8] transition-colors hover:border-[#38BDF8]/55 hover:text-[#E2E8F0]"
            >
              <Bell className="size-3.5" />
              {recentNotifications.length > 0 && (
                <span className="absolute -top-1 -right-1 flex min-w-4 h-4 items-center justify-center rounded-full bg-[#38BDF8] px-1 font-mono text-[9px] font-bold text-[#060709] tabular-nums">
                  {recentNotifications.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[#262A33] bg-[#0F1014] p-3 shadow-2xl onyx-surface-edge">
                <div className="mb-2 flex items-center justify-between border-b border-[#262A33] pb-2">
                  <span className="font-display text-xs font-semibold text-[#E4E7EC]">
                    Recent Activity
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="rounded p-0.5 text-[#94A3B8] hover:text-[#E2E8F0]"
                    aria-label="Close activity panel"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                {recentNotifications.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#94A3B8]">No desktop alerts yet.</p>
                ) : (
                  <ul className="max-h-72 space-y-1.5 overflow-y-auto">
                    {recentNotifications.map((n) => (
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
                        <div className="mt-0.5 text-[#94A3B8] leading-snug">{n.body}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate("settings")}
            title="Profile & Settings"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#262A33] bg-[#060709] px-2.5 text-xs text-[#E2E8F0] transition-colors hover:border-[#38BDF8]/55 whitespace-nowrap shrink-0"
          >
            <User className="size-3.5 text-[#38BDF8]" />
            <span className="hidden max-w-[100px] truncate sm:inline">
              {activeProfile?.name || "Profile"}
            </span>
          </button>
        </div>
      </header>

      <AnimatePresence>
        {searchOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="fixed inset-0 z-50 flex items-start justify-center bg-[#060709]/80 pt-20 p-4 backdrop-blur-xs"
            onClick={onCloseSearch}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Global workspace search"
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl overflow-hidden rounded-xl border border-[#262A33] bg-[#0F1014] shadow-2xl onyx-surface-edge"
            >
              <div className="flex items-center gap-2.5 border-b border-[#262A33] px-4 py-3">
                <Search className="size-4 text-[#38BDF8]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  autoFocus
                  placeholder="Jump to screens, conversations, projects, or Knowledge Library…"
                  className="flex-1 bg-transparent text-sm text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={onCloseSearch}
                  className="rounded border border-[#262A33] px-1.5 py-0.5 font-mono text-[10px] text-[#94A3B8] hover:text-[#E2E8F0]"
                >
                  ESC
                </button>
              </div>

              <div className="max-h-96 space-y-4 overflow-y-auto p-3 text-xs">
                {searchResults.sections.length > 0 && (
                  <div className="space-y-1">
                    <div className="px-2 font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                      Screens
                    </div>
                    {searchResults.sections.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          onNavigate(s.id);
                          onCloseSearch();
                          setQuery("");
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-[#171A20]"
                      >
                        <span className="flex items-center gap-2 font-medium text-[#E2E8F0]">
                          <Cpu className="size-3.5 text-[#38BDF8]" />
                          {s.title}
                        </span>
                        <span className="text-[#94A3B8]">{s.subtitle}</span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.conversations.length > 0 && (
                  <div className="space-y-1">
                    <div className="px-2 font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                      Conversations
                    </div>
                    {searchResults.conversations.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          onSelectConversation(c.id);
                          onNavigate("assistant");
                          onCloseSearch();
                          setQuery("");
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-[#171A20]"
                      >
                        <span className="flex items-center gap-2 truncate text-[#E2E8F0]">
                          <Bot className="size-3.5 shrink-0 text-[#38BDF8]" />
                          <span className="truncate">{c.title}</span>
                        </span>
                        <span className="font-mono text-[10px] text-[#64748B] tabular-nums">
                          {c.messages.length} msgs
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.projects.length > 0 && (
                  <div className="space-y-1">
                    <div className="px-2 font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                      Creator Studio Projects
                    </div>
                    {searchResults.projects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onNavigate("creator-studio");
                          onCloseSearch();
                          setQuery("");
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-[#171A20]"
                      >
                        <span className="flex items-center gap-2 truncate text-[#E2E8F0]">
                          <FolderKanban className="size-3.5 shrink-0 text-[#38BDF8]" />
                          <span className="truncate">{p.name}</span>
                        </span>
                        <span className="font-mono text-[10px] text-[#94A3B8]">{p.category}</span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.docs.length > 0 && (
                  <div className="space-y-1">
                    <div className="px-2 font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                      Knowledge Library
                    </div>
                    {searchResults.docs.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          onNavigate("knowledge-library");
                          onCloseSearch();
                          setQuery("");
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-[#171A20]"
                      >
                        <span className="flex items-center gap-2 truncate text-[#E2E8F0]">
                          <BookOpen className="size-3.5 shrink-0 text-[#38BDF8]" />
                          <span className="truncate">{d.title}</span>
                        </span>
                        <span className="font-mono text-[10px] text-[#94A3B8]">{d.folder}</span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.onyxProjects.length > 0 && (
                  <div className="space-y-1">
                    <div className="px-2 font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                      ONYX Projects
                    </div>
                    {searchResults.onyxProjects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onNavigate("projects");
                          onCloseSearch();
                          setQuery("");
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-[#171A20]"
                      >
                        <span className="flex items-center gap-2 truncate text-[#E2E8F0]">
                          <FolderKanban className="size-3.5 shrink-0 text-[#38BDF8]" />
                          <span className="truncate">{p.name}</span>
                        </span>
                        <span className="font-mono text-[10px] text-[#94A3B8]">{p.type}</span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.researchRuns.length > 0 && (
                  <div className="space-y-1">
                    <div className="px-2 font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                      Research Studio
                    </div>
                    {searchResults.researchRuns.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          onNavigate("research");
                          onCloseSearch();
                          setQuery("");
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-[#171A20]"
                      >
                        <span className="flex items-center gap-2 truncate text-[#E2E8F0]">
                          <Search className="size-3.5 shrink-0 text-[#38BDF8]" />
                          <span className="truncate">{r.title}</span>
                        </span>
                        <span className="font-mono text-[10px] text-[#94A3B8]">{r.mode}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
