import type { OnyxDesktopBridge } from "../preload/index";
import {
  normalizeDesktopAppState,
  normalizeLocalRuntimes,
  type NormalizedDesktopAppState,
  type NormalizedLocalRuntimes,
} from "../../../shared/state-normalizer";

export type DesktopAppState = NormalizedDesktopAppState;

export function normalizeRendererState(raw: unknown): DesktopAppState {
  return normalizeDesktopAppState(raw);
}

export function normalizeRendererLocalRuntimes(raw: unknown): NormalizedLocalRuntimes {
  return normalizeLocalRuntimes(raw);
}

declare global {
  interface Window {
    onyxDesktop?: OnyxDesktopBridge;
  }
}

export function getBridge(): OnyxDesktopBridge {
  if (!window.onyxDesktop) {
    throw new Error("ONYX Desktop IPC bridge is unavailable outside Electron.");
  }
  return window.onyxDesktop;
}
