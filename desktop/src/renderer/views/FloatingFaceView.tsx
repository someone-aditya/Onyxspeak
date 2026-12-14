import { X } from "lucide-react";
import type { FaceCustomization, FaceState } from "../../../../shared/types";
import { LazyDesktopFace } from "../components/LazyDesktopFace";
import { OnyxLogo } from "../components/ui/OnyxLogo";

interface FloatingFaceViewProps {
  faceState: FaceState;
  speechAmplitude: number;
  customization: FaceCustomization;
  onClose: () => void;
}

export function FloatingFaceView({
  faceState,
  speechAmplitude,
  customization,
  onClose,
}: FloatingFaceViewProps) {
  const accent = faceState === "private" ? "#A78BFA" : "#38BDF8";
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden border border-[#262A33] bg-[#060709] text-[#E2E8F0]">
      <div
        className="flex h-9 items-center justify-between border-b border-[#262A33] bg-[#0F1014] px-3"
        style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
      >
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-[#E4E7EC]">
          <OnyxLogo size={14} accentColor={accent} />
          <span>ONYX · {faceState}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide floating face"
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className="rounded p-1 text-[#94A3B8] transition-colors hover:bg-[#171A20] hover:text-[#E2E8F0]"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <LazyDesktopFace
          state={faceState}
          speechAmplitude={speechAmplitude}
          customization={customization}
          compact
          interactiveControls={false}
        />
      </div>
    </div>
  );
}
