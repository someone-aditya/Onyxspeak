import { Suspense, lazy } from "react";
import type { FaceCustomization, FaceState } from "../../../../shared/types";
import { OnyxLogo } from "./ui/OnyxLogo";

const DesktopFaceLazy = lazy(() =>
  import("./DesktopFace").then((mod) => ({ default: mod.DesktopFace })),
);

export interface LazyDesktopFaceProps {
  state: FaceState;
  speechAmplitude: number;
  customization: FaceCustomization;
  onUpdateCustomization?: (next: FaceCustomization) => void;
  compact?: boolean;
  interactiveControls?: boolean;
}

export function LazyDesktopFace(props: LazyDesktopFaceProps) {
  const accent = props.state === "private" ? "#A78BFA" : "#38BDF8";

  return (
    <Suspense
      fallback={
        <div
          className={`flex h-full w-full flex-col items-center justify-center gap-3 ${
            props.state === "private" ? "bg-[#0B0714]" : "bg-[#060709]"
          }`}
        >
          <OnyxLogo size={36} accentColor={accent} />
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#94A3B8]">
            Initializing Presence…
          </span>
        </div>
      }
    >
      <DesktopFaceLazy {...props} />
    </Suspense>
  );
}
