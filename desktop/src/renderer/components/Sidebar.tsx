import {
  Activity,
  BookOpen,
  Bot,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Home,
  Mic,
  Plug,
  Rocket,
  Settings,
  ShieldAlert,
  Wand2,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { NavSectionId, OperatingMode } from "../../../../shared/types";
import { OnyxLogo } from "./ui/OnyxLogo";

const NAV_ITEMS: Array<{ id: NavSectionId; label: string; icon: typeof Home }> = [
  { id: "home", label: "Home", icon: Home },
  { id: "assistant", label: "Assistant", icon: Bot },
  { id: "mission-control", label: "Mission Control", icon: Rocket },
  { id: "creator-studio", label: "Creator Studio", icon: Wand2 },
  { id: "knowledge-library", label: "Knowledge Library", icon: BookOpen },
  { id: "integrations", label: "Integrations", icon: Plug },
  { id: "ai-models", label: "AI Models", icon: Cpu },
  { id: "system-monitor", label: "System Monitor", icon: Activity },
  { id: "settings", label: "Settings", icon: Settings },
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

  return (
    <aside
      aria-label="Primary navigation"
      className={`flex h-full shrink-0 flex-col border-r border-[#262A33] transition-all duration-200 ${
        privateMode ? "bg-[#0B0714]" : "bg-[#0F1014]"
      } ${collapsed ? "w-16" : "w-60"}`}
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

      <nav className="flex-1 space-y-1 overflow-y-auto p-2.5">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              aria-current={isActive ? "page" : undefined}
              title={collapsed ? label : undefined}
              className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium whitespace-nowrap transition-colors ${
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
                  className={`absolute top-2 bottom-2 left-0 w-[3px] rounded-r ${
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
              {!collapsed && id === "mission-control" && pendingApprovalsCount > 0 && (
                <span className="rounded bg-[#38BDF8]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#38BDF8] tabular-nums">
                  {pendingApprovalsCount}
                </span>
              )}
            </button>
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
