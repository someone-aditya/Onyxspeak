import { useState } from "react";
import {
  Activity,
  BookOpen,
  Bot,
  Brain,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Cpu,
  FileOutput,
  FolderKanban,
  GitBranch,
  GraduationCap,
  HardDrive,
  HeartPulse,
  Home,
  Mic,
  Monitor,
  Plug,
  Radio,
  Rocket,
  SearchCheck,
  Settings,
  ShieldAlert,
  Sparkles,
  Wand2,
  Wifi,
  WifiOff,
  Wrench,
} from "lucide-react";
import type { NavSectionId, OperatingMode } from "../../../../shared/types";
import { OnyxLogo } from "./ui/OnyxLogo";

interface NavGroup {
  id: string;
  label: string;
  items: Array<{ id: NavSectionId; label: string; icon: typeof Home }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "workspace",
    label: "Workspace",
    items: [
      { id: "home", label: "Home", icon: Home },
      { id: "assistant", label: "Assistant", icon: Bot },
      { id: "projects", label: "Projects", icon: FolderKanban },
    ],
  },
  {
    id: "studios",
    label: "Studios",
    items: [
      { id: "research", label: "Research Studio", icon: SearchCheck },
      { id: "creator-studio", label: "Creator Studio", icon: Wand2 },
      { id: "coding", label: "Coding Studio", icon: Code2 },
      { id: "outputs", label: "Outputs", icon: FileOutput },
    ],
  },
  {
    id: "autonomy",
    label: "Autonomy",
    items: [
      { id: "agents", label: "Agent Center", icon: Sparkles },
      { id: "tools", label: "Tool Ecosystem", icon: Wrench },
      { id: "computer", label: "Computer Control", icon: Monitor },
      { id: "mission-control", label: "Mission Control", icon: Rocket },
    ],
  },
  {
    id: "intelligence-ops",
    label: "Intelligence & Ops",
    items: [
      { id: "intelligence", label: "Intelligence", icon: GitBranch },
      { id: "knowledge-library", label: "Knowledge Library", icon: BookOpen },
      { id: "memory", label: "Memory", icon: Brain },
      { id: "learning", label: "Learning Engine", icon: GraduationCap },
      { id: "ai-models", label: "Model Hub", icon: Cpu },
      { id: "hardware", label: "Hardware Fit", icon: HardDrive },
      { id: "activity", label: "Activity Center", icon: Radio },
      { id: "health", label: "Health Center", icon: HeartPulse },
      { id: "integrations", label: "Integrations", icon: Plug },
      { id: "system-monitor", label: "System Monitor", icon: Activity },
      { id: "settings", label: "Settings", icon: Settings },
    ],
  },
];

interface SidebarProps {
  active: NavSectionId;
  collapsed: boolean;
  mode: OperatingMode;
  privateMode: boolean;
  micActive: boolean;
  pendingApprovalsCount: number;
  onSelect: (id: NavSectionId) => void;
  onToggleCollapse: () => void;
  onEmergencyStop: () => void;
}

export function Sidebar({
  active,
  collapsed,
  mode,
  privateMode,
  micActive,
  pendingApprovalsCount,
  onSelect,
  onToggleCollapse,
  onEmergencyStop,
}: SidebarProps) {
  const accentColor = privateMode ? "#A78BFA" : "#38BDF8";
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (groupId: string) => {
    setClosedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  return (
    <aside
      aria-label="Primary navigation"
      className={`flex h-full shrink-0 flex-col border-r border-[#262A33] transition-all duration-200 ${
        privateMode ? "bg-[#0B0714]" : "bg-[#0F1014]"
      } ${collapsed ? "w-16" : "w-64"}`}
    >
      <div className="flex h-14 items-center justify-between border-b border-[#262A33] px-3.5">
        {!collapsed ? (
          <button
            type="button"
            onClick={() => onSelect("home")}
            className="flex items-center gap-2.5 text-left focus-visible:outline-none"
          >
            <OnyxLogo size={22} accentColor={accentColor} />
            <div>
              <div className="font-display text-sm font-bold leading-none tracking-[0.24em] text-[#E4E7EC]">
                ONYX
              </div>
              <div className="mt-1 font-mono text-[9px] tracking-[0.18em] text-[#64748B] uppercase">
                Desktop Core
              </div>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSelect("home")}
            aria-label="ONYX Home"
            className="mx-auto rounded p-0.5"
          >
            <OnyxLogo size={20} accentColor={accentColor} />
          </button>
        )}
        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="rounded-md border border-[#262A33] bg-[#060709] p-1.5 text-[#94A3B8] transition-colors hover:border-[#38BDF8]/60 hover:text-[#E2E8F0]"
          >
            <ChevronLeft className="size-3.5" />
          </button>
        )}
      </div>

      {collapsed && (
        <div className="flex justify-center border-b border-[#262A33] py-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            className="rounded-md border border-[#262A33] bg-[#060709] p-1.5 text-[#94A3B8] transition-colors hover:border-[#38BDF8]/60 hover:text-[#E2E8F0]"
          >
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      )}

      <nav className="flex-1 space-y-2.5 overflow-y-auto p-2.5">
        {NAV_GROUPS.map((group) => {
          const isGroupClosed = !collapsed && Boolean(closedGroups[group.id]);
          return (
            <div key={group.id} className="space-y-0.5">
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="flex w-full items-center justify-between px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] text-[#64748B] uppercase hover:text-[#94A3B8]"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={`size-3 transition-transform ${isGroupClosed ? "-rotate-90" : ""}`}
                  />
                </button>
              )}
              {!isGroupClosed &&
                group.items.map(({ id, label, icon: Icon }) => {
                  const isActive = active === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelect(id)}
                      aria-current={isActive ? "page" : undefined}
                      title={collapsed ? label : undefined}
                      className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium whitespace-nowrap transition-colors ${
                        isActive
                          ? privateMode
                            ? "bg-[#171225] text-[#E4E7EC] ring-1 ring-[#A78BFA]/45"
                            : "bg-[#171A20] text-[#E4E7EC] ring-1 ring-[#38BDF8]/40 onyx-surface-edge"
                          : "text-[#94A3B8] hover:bg-[#171A20]/60 hover:text-[#E2E8F0]"
                      }`}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className={`absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r ${
                            privateMode ? "bg-[#A78BFA]" : "bg-[#38BDF8]"
                          }`}
                        />
                      )}
                      <Icon
                        className={`size-4 shrink-0 ${
                          isActive ? (privateMode ? "text-[#A78BFA]" : "text-[#38BDF8]") : ""
                        }`}
                      />
                      {!collapsed && <span className="flex-1 truncate">{label}</span>}
                      {!collapsed &&
                        (id === "mission-control" || id === "agents") &&
                        pendingApprovalsCount > 0 && (
                          <span className="rounded bg-[#38BDF8]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#38BDF8] tabular-nums">
                            {pendingApprovalsCount}
                          </span>
                        )}
                    </button>
                  );
                })}
            </div>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-[#262A33] p-2.5">
        {!collapsed && (
          <div className="flex items-center justify-between rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs">
            <span className="flex items-center gap-1.5 text-[#94A3B8]">
              {mode === "offline" ? (
                <WifiOff className="size-3.5 text-[#A78BFA]" />
              ) : (
                <Wifi className="size-3.5 text-[#38BDF8]" />
              )}
              Routing
            </span>
            <span
              className={`font-mono text-[11px] uppercase ${
                mode === "offline"
                  ? "text-[#A78BFA]"
                  : mode === "online"
                    ? "text-[#38BDF8]"
                    : "text-[#E2E8F0]"
              }`}
            >
              {mode}
            </span>
          </div>
        )}
        {micActive && !collapsed && (
          <div className="flex items-center gap-2 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/10 px-3 py-1.5 text-xs text-[#38BDF8]">
            <Mic className="size-3.5 shrink-0" />
            <span className="truncate font-medium">Microphone active</span>
          </div>
        )}
        <button
          type="button"
          onClick={onEmergencyStop}
          title="Emergency Stop (Ctrl/Cmd+Shift+Esc)"
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200 whitespace-nowrap transition-colors hover:bg-red-500/20 hover:border-red-400/60"
        >
          <ShieldAlert className="size-4 shrink-0" />
          {!collapsed && <span>Emergency Stop</span>}
        </button>
      </div>
    </aside>
  );
}
