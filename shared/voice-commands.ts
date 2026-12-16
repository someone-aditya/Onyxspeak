import type { NavSectionId, OperatingMode } from "./types";

export interface DictationUpdate {
  text: string;
  action:
    "append" | "new-paragraph" | "delete-last-sentence" | "pause" | "resume" | "finish" | "copy";
}

/**
 * Pure browser-safe parser for continuous dictation speech into formatted text
 * or explicit editing commands. Safe for both Electron renderer and Node main.
 */
export function applyDictationUtterance(
  currentText: string,
  utteranceRaw: string,
): DictationUpdate {
  const clean = utteranceRaw.trim();
  const lower = clean.toLowerCase().replace(/[.!?]+$/, "");

  if (lower === "pause dictation" || lower === "pause") {
    return { text: currentText, action: "pause" };
  }
  if (lower === "resume dictation" || lower === "resume") {
    return { text: currentText, action: "resume" };
  }
  if (lower === "stop dictation" || lower === "finish dictation" || lower === "finish") {
    return { text: currentText, action: "finish" };
  }
  if (lower === "copy dictation" || lower === "copy") {
    return { text: currentText, action: "copy" };
  }
  if (lower === "new paragraph" || lower === "next paragraph") {
    const trimmed = currentText.trimEnd();
    return {
      text: trimmed ? `${trimmed}\n\n` : "",
      action: "new-paragraph",
    };
  }
  if (lower === "delete last sentence" || lower === "undo last sentence") {
    const trimmed = currentText.trimEnd();
    const match = trimmed.match(/^(.*?)([^.!?\n]+[.!?]*)$/s);
    const updated = match?.[1]?.trimEnd() ?? "";
    return { text: updated ? `${updated} ` : "", action: "delete-last-sentence" };
  }

  let formatted = clean
    .replace(/\bcomma\b/gi, ",")
    .replace(/\bperiod\b/gi, ".")
    .replace(/\bquestion mark\b/gi, "?")
    .replace(/\bexclamation mark\b/gi, "!");

  if (formatted.length > 0) {
    formatted = formatted.charAt(0).toUpperCase() + formatted.slice(1);
    if (!/[.!?]$/.test(formatted)) {
      formatted += ".";
    }
  }

  const sep = !currentText || currentText.endsWith("\n") || currentText.endsWith(" ") ? "" : " ";
  return {
    text: `${currentText}${sep}${formatted}`,
    action: "append",
  };
}

export type ParsedVoiceCommand =
  | { kind: "navigate"; section: NavSectionId; label: string }
  | { kind: "mode"; mode: OperatingMode; label: string }
  | { kind: "emergency-stop"; label: string }
  | { kind: "show-system"; label: string }
  | { kind: "create-project"; prompt: string }
  | { kind: "unknown"; transcript: string };

export function parseVoiceCommand(transcript: string): ParsedVoiceCommand {
  const lower = transcript.trim().toLowerCase();

  if (lower.includes("stop everything") || lower.includes("emergency stop")) {
    return { kind: "emergency-stop", label: "Emergency Stop all active AI and tasks" };
  }
  if (lower.includes("offline mode")) {
    return { kind: "mode", mode: "offline", label: "Switch AI routing to Offline Mode" };
  }
  if (lower.includes("online mode")) {
    return { kind: "mode", mode: "online", label: "Switch AI routing to Online Mode" };
  }
  if (lower.includes("auto mode")) {
    return { kind: "mode", mode: "auto", label: "Switch AI routing to Auto Mode" };
  }

  const navMap: Array<[string[], NavSectionId, string]> = [
    [["open home", "go home", "show home"], "home", "Home"],
    [["open assistant", "open chat", "talk"], "assistant", "Assistant"],
    [["research studio", "open research", "deep research"], "research", "Research Studio"],
    [["coding studio", "open coding", "code editor"], "coding", "Coding Studio"],
    [["project manager", "open projects", "show projects"], "projects", "Projects"],
    [["output library", "open outputs", "show exports"], "outputs", "Output Library"],
    [["open intelligence", "intelligence engine", "routing"], "intelligence", "Intelligence"],
    [["agent center", "open agents", "show agents"], "agents", "Agent Center"],
    [["tool center", "open tools", "show tools"], "tools", "Tool Center"],
    [["computer control", "open computer", "desktop automation"], "computer", "Computer Control"],
    [["memory center", "open memory", "show memories"], "memory", "Memory Center"],
    [["mission control", "open tasks", "show tasks"], "mission-control", "Mission Control"],
    [["creator studio", "open studio", "writing mode"], "creator-studio", "Creator Studio"],
    [
      ["knowledge library", "open library", "show documents"],
      "knowledge-library",
      "Knowledge Library",
    ],
    [["integrations", "open plugins"], "integrations", "Integrations"],
    [["ai models", "providers", "open models", "model hub"], "ai-models", "Model Hub"],
    [["learning center", "open learning", "model performance"], "learning", "Learning Center"],
    [
      ["hardware intelligence", "open hardware", "gpu specs", "hardware check"],
      "hardware",
      "Hardware Intelligence",
    ],
    [["activity center", "open activity", "running tasks"], "activity", "Activity Center"],
    [
      ["system health", "open diagnostics", "diagnostics", "health center"],
      "health",
      "Health & Diagnostics",
    ],
    [["system monitor", "system info"], "system-monitor", "System Monitor"],
    [["open settings", "preferences"], "settings", "Settings"],
  ];

  for (const [phrases, section, label] of navMap) {
    if (phrases.some((p) => lower.includes(p))) {
      return { kind: "navigate", section, label: `Navigate to ${label}` };
    }
  }

  if (/^(create|build|make)\s+/i.test(lower)) {
    return { kind: "create-project", prompt: transcript.trim() };
  }

  return { kind: "unknown", transcript: transcript.trim() };
}

export function matchesWakeWord(
  transcript: string,
  wakeWord: string,
): { matched: boolean; remainder: string } {
  const cleanWake = wakeWord.trim().toLowerCase();
  if (!cleanWake) return { matched: false, remainder: transcript };
  const lower = transcript.toLowerCase();
  const idx = lower.indexOf(cleanWake);
  if (idx === -1) return { matched: false, remainder: transcript };
  const remainder = transcript
    .slice(idx + cleanWake.length)
    .replace(/^[,:\s]+/, "")
    .trim();
  return { matched: true, remainder };
}
