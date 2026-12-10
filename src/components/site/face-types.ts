export type FaceState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "happy"
  | "serious"
  | "error"
  | "executing"
  | "private";

export interface FaceCustomization {
  faceColor: string;
  eyeColor: string;
  particleDensity: "low" | "balanced" | "high";
  animationIntensity: number;
  wireframeOpacity: number;
  faceScale: number;
  visualEffects: boolean;
}
