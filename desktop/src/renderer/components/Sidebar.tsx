import {
  Activity,
  BookOpen,
  Bot,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Home,
  Plug,
  Rocket,
  Settings,
  ShieldAlert,
  Wand2,
} from "lucide-react";
import type { NavSectionId, OperatingMode } from "../../../../shared/types";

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
  return (
    <aside
      className={`flex h-full shrink-0 flex-col border-r border-[#262A33] transition-all duration-200 ${
        privateMode ? "bg-[#0B0714]" : "bg-[#0F1014]"
      } ${collapsed ? "w-16" : "w-60"}`}
    >
      <div className="flex h-14 items-center justify-between border-b border-[#262A33] px-3.5">
        {!collapsed && (
          <div className="flex items-center gap-2.5">
            <span className="size-2.5 rounded-full bg-[#38BDF8]" />
            <span className="font-semibold tracking-[0.22em] text-[#E2E8F0]">ONYX</span>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="rounded-md border border-[#262A33] p-1.5 text-[#94A3B8] hover:border-[#38BDF8]/60 hover:text-[#E2E8F0]"
        >
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-2.5">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              title={collapsed ? label : undefined}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                isActive
                  ? "bg-[#171A20] text-[#E2E8F0] ring-1 ring-[#38BDF8]/40"
                  : "text-[#94A3B8] hover:bg-[#171A20]/60 hover:text-[#E2E8F0]"
              }`}
            >
              <Icon className={`size-4 shrink-0 ${isActive ? "text-[#38BDF8]" : ""}`} />
              {!collapsed && <span className="flex-1 truncate">{label}</span>}
              {!collapsed && id === "mission-control" && pendingApprovalsCount > 0 && (
                <span className="rounded-full bg-[#38BDF8]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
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
            <span className="text-[#94A3B8]">Mode</span>
            <span
              className={`font-mono uppercase ${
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
            <span className="size-2 rounded-full bg-[#38BDF8]" />
            Microphone active
          </div>
        )}
        <button
          type="button"
          onClick={onEmergencyStop}
          title="Emergency Stop (Ctrl/Cmd+Shift+Esc)"
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/20"
        >
          <ShieldAlert className="size-4 shrink-0" />
          {!collapsed && <span>Emergency Stop</span>}
        </button>
      </div>
    </aside>
  );
}
