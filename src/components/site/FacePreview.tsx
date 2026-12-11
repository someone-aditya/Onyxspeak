import { lazy, Suspense, useEffect, useState } from "react";
import type { FaceCustomization, FaceState } from "./face-types";

// The 3D face needs a browser, so it loads only after the page is on screen.
const DigitalHumanFace = lazy(() =>
  import("./DigitalHumanFace").then((m) => ({ default: m.DigitalHumanFace })),
);

const LOOK: FaceCustomization = {
  faceColor: "#E2E8F0",
  eyeColor: "#38BDF8",
  particleDensity: "balanced",
  animationIntensity: 1,
  wireframeOpacity: 0.36,
  faceScale: 1.02,
  visualEffects: true,
};

const STATES: FaceState[] = ["idle", "listening", "thinking", "speaking"];

export function FacePreview() {
  const [mounted, setMounted] = useState(false);
  const [state, setState] = useState<FaceState>("idle");
  const [amplitude, setAmplitude] = useState(0);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (state !== "speaking") {
      setAmplitude(0);
      return;
    }
    let phase = 0;
    const timer = window.setInterval(() => {
      phase += 0.45;
      setAmplitude(0.35 + Math.abs(Math.sin(phase)) * 0.45);
    }, 120);
    return () => window.clearInterval(timer);
  }, [state]);

  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="ml-3 font-mono text-[11px] tracking-widest text-muted-foreground">
            ONYX · VISUAL PRODUCT PREVIEW
          </span>
        </div>
        <span className="text-[11px] text-muted-foreground">Shader only · No AI in browser</span>
      </div>
      <div className="relative min-h-[340px] flex-1">
        {mounted ? (
          <Suspense fallback={<FaceLoading />}>
            <DigitalHumanFace
              state={state}
              speechAmplitude={amplitude}
              customization={LOOK}
              interactiveControls={false}
            />
          </Suspense>
        ) : (
          <FaceLoading />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background px-4 py-3">
        <span className="text-xs text-muted-foreground">Visual preview states</span>
        <div className="flex flex-wrap gap-1.5">
          {STATES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setState(s)}
              aria-pressed={state === s}
              className={`rounded px-2.5 py-1 text-xs capitalize transition-colors ${
                state === s
                  ? "bg-cyan font-semibold text-background"
                  : "bg-muted text-foreground hover:bg-border"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function FaceLoading() {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="size-40 animate-pulse rounded-full border border-border bg-muted/40" />
    </div>
  );
}
