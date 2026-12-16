import net from "node:net";
import type { ComputerAdapterDescriptor, DisplayInformation } from "../../../../shared/types";
import type { LocalDatabase } from "../../database/store";

export interface ScreenCaptureResult {
  displayId: string;
  width: number;
  height: number;
  dataUrl: string;
}

export interface DesktopCaptureBridge {
  getDisplays(): DisplayInformation[];
  captureScreen(displayId?: string): Promise<ScreenCaptureResult>;
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower === "::" ||
    lower.endsWith(".local") ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  const normalizedIp = lower.startsWith("::ffff:") ? lower.slice(7) : lower;
  const ipType = net.isIP(normalizedIp);
  if (ipType === 4) {
    const parts = normalizedIp.split(".").map(Number);
    if (parts[0] === 0) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 100 && (parts[1] ?? 0) >= 64 && (parts[1] ?? 0) <= 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && (parts[1] ?? 0) >= 16 && (parts[1] ?? 0) <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  if (
    ipType === 6 &&
    (normalizedIp === "::1" ||
      normalizedIp.startsWith("fe80:") ||
      normalizedIp.startsWith("fc") ||
      normalizedIp.startsWith("fd"))
  ) {
    return true;
  }
  return false;
}

export function validateExternalBrowserUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported URL scheme "${parsed.protocol}": only http/https are allowed.`);
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error(
      `Security boundary: Browser adapter blocked local/private network target (${parsed.hostname}).`,
    );
  }
  return parsed;
}

export function stripHtmlSafely(html: string): { title: string; text: string; links: string[] } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1]!.replace(/\s+/g, " ").trim() : "Untitled Page";

  const links: string[] = [];
  const hrefRegex = /href=["'](https?:\/\/[^"'\s>]+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = hrefRegex.exec(html)) !== null && links.length < 25) {
    if (m[1]) links.push(m[1]);
  }

  const text = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();

  return { title, text, links };
}

export class ElectronDesktopAdapter {
  private bridge: DesktopCaptureBridge | null = null;

  attachBridge(bridge: DesktopCaptureBridge): void {
    this.bridge = bridge;
  }

  getDescriptor(): ComputerAdapterDescriptor {
    return {
      id: "electron-desktop",
      name: "Electron Desktop & Display Adapter",
      kind: "electron",
      supportedOs: ["win32", "darwin", "linux"],
      supportedActions: ["display-enumeration", "screen-capture"],
      requiredPermissions: ["screen"],
      dependencies: ["electron.screen", "electron.desktopCapturer"],
      available: this.bridge !== null,
      unavailableReason: this.bridge
        ? null
        : "Electron desktopCapturer bridge is inactive in headless/test runtime.",
      knownLimitations: ["Wayland Linux desktops may require OS portal permission prompts."],
    };
  }

  getDisplays(): DisplayInformation[] {
    return this.bridge ? this.bridge.getDisplays() : [];
  }

  async captureScreen(displayId?: string): Promise<ScreenCaptureResult> {
    if (!this.bridge) {
      throw new Error(
        "Screen capture is unavailable in the current headless runtime (requires Electron desktopCapturer).",
      );
    }
    return this.bridge.captureScreen(displayId);
  }
}

export class OsAccessibilityAdapter {
  getDescriptor(): ComputerAdapterDescriptor {
    const plat =
      process.platform === "win32" || process.platform === "darwin" ? process.platform : "linux";
    return {
      id: "os-accessibility",
      name: "OS Accessibility & Input Bridge",
      kind: "accessibility",
      supportedOs: ["win32", "darwin", "linux"],
      supportedActions: ["window-tree-inspection"],
      requiredPermissions: ["input", "screen"],
      dependencies:
        plat === "win32"
          ? ["Windows UI Automation"]
          : plat === "darwin"
            ? ["macOS Accessibility API"]
            : ["AT-SPI2"],
      available: false,
      unavailableReason:
        "Direct OS mouse/keyboard synthesis and UI Automation native helper are not bundled; ONYX uses safe application launch and Electron screen capture instead.",
      knownLimitations: [
        "Synthetic pointer/keyboard injection is intentionally disabled for safety.",
      ],
    };
  }
}

export class BrowserAutomationAdapter {
  private readonly db: LocalDatabase;

  constructor(db: LocalDatabase) {
    this.db = db;
  }

  getDescriptor(): ComputerAdapterDescriptor {
    const snap = this.db.getSnapshot();
    const offline = snap.settings.operatingMode === "offline";
    return {
      id: "browser-automation",
      name: "Safe Browser Inspection Adapter",
      kind: "browser",
      supportedOs: ["win32", "darwin", "linux"],
      supportedActions: ["fetch-readable-page", "extract-links"],
      requiredPermissions: ["browser"],
      dependencies: ["node-fetch", "url-ssrf-guard"],
      available: !offline && snap.computerPermission.allowBrowserInspection,
      unavailableReason: offline
        ? "Offline Mode blocks external browser inspection."
        : !snap.computerPermission.allowBrowserInspection
          ? "Browser inspection is disabled in Computer Control settings."
          : null,
      knownLimitations: [
        "All webpage content is treated strictly as untrusted data.",
        "Form submission and external actions require explicit user approval.",
      ],
    };
  }

  async inspectPage(rawUrl: string): Promise<{
    url: string;
    domain: string;
    title: string;
    excerpt: string;
    links: string[];
    retrievedAt: string;
  }> {
    const snap = this.db.getSnapshot();
    if (snap.settings.operatingMode === "offline") {
      throw new Error("Offline Mode blocks external web page inspection.");
    }
    if (!snap.computerPermission.allowBrowserInspection) {
      throw new Error("Browser inspection permission is disabled.");
    }
    let currentUrl = validateExternalBrowserUrl(rawUrl);
    let res: Response | null = null;
    for (let hop = 0; hop <= 3; hop += 1) {
      res = await fetch(currentUrl.toString(), {
        headers: {
          "User-Agent": "ONYX-Desktop-Browser-Inspector/1.0",
          Accept: "text/html,text/plain,application/json",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) {
          throw new Error(`HTTP ${res.status} redirect missing Location header.`);
        }
        const resolvedRedirect = new URL(location, currentUrl).toString();
        currentUrl = validateExternalBrowserUrl(resolvedRedirect);
        continue;
      }
      break;
    }
    if (!res) {
      throw new Error("No response received from browser adapter.");
    }
    if (res.status >= 300 && res.status < 400) {
      throw new Error("Too many HTTP redirects while inspecting page.");
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${currentUrl.hostname}`);
    }
    const html = await res.text();
    const stripped = stripHtmlSafely(html);
    return {
      url: currentUrl.toString(),
      domain: currentUrl.hostname,
      title: stripped.title,
      excerpt: stripped.text.slice(0, 12_000),
      links: stripped.links,
      retrievedAt: new Date().toISOString(),
    };
  }
}
