import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  ComputerCapability,
  ComputerEnvironment,
  ComputerEvent,
  ComputerExecution,
  ComputerPermission,
  VisionObservation,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import { redactSensitiveText } from "../../core/logger";
import type { LocalDatabase } from "../../database/store";
import type { PermissionManager } from "../agents/permission-manager";
import type {
  BrowserAutomationAdapter,
  ElectronDesktopAdapter,
  OsAccessibilityAdapter,
} from "./adapters";
import type { ApplicationManager } from "./application-manager";
import type { OnyxVisionService } from "./vision";

export class ComputerEngine {
  private readonly db: LocalDatabase;
  private readonly permissions: PermissionManager;
  private readonly apps: ApplicationManager;
  private readonly desktopAdapter: ElectronDesktopAdapter;
  private readonly accessibilityAdapter: OsAccessibilityAdapter;
  private readonly browserAdapter: BrowserAutomationAdapter;
  private readonly vision: OnyxVisionService;
  private readonly core: OnyxCore;

  constructor(params: {
    db: LocalDatabase;
    permissions: PermissionManager;
    apps: ApplicationManager;
    desktopAdapter: ElectronDesktopAdapter;
    accessibilityAdapter: OsAccessibilityAdapter;
    browserAdapter: BrowserAutomationAdapter;
    vision: OnyxVisionService;
    core: OnyxCore;
  }) {
    this.db = params.db;
    this.permissions = params.permissions;
    this.apps = params.apps;
    this.desktopAdapter = params.desktopAdapter;
    this.accessibilityAdapter = params.accessibilityAdapter;
    this.browserAdapter = params.browserAdapter;
    this.vision = params.vision;
    this.core = params.core;
    this.core.modules.register({
      id: "computer-engine",
      name: "ComputerEngine",
      version: "1.0.0-beta.1",
      status: "ready",
      detail: "Environment discovery, adapters, restricted workspace file ops, and vision control",
      capabilities: [
        "display-and-adapter-discovery",
        "safe-browser-inspection",
        "path-confined-workspace-ops",
        "explicit-vision-capture",
      ],
    });
  }

  getPermission(): ComputerPermission {
    return this.db.getSnapshot().computerPermission;
  }

  updatePermission(patch: Partial<ComputerPermission>): ComputerPermission {
    const updated = this.db.update((draft) => {
      draft.computerPermission = { ...draft.computerPermission, ...patch };
      if (patch.mode) {
        draft.agentPolicy.mode = patch.mode;
      }
      if (patch.approvedDirectories) {
        draft.agentPolicy.approvedFolders = [...patch.approvedDirectories];
      }
      if (patch.approvedApps) {
        draft.agentPolicy.allowedAppIds = [...patch.approvedApps];
      }
    });
    this.db.appendAudit({
      actor: "ComputerEngine",
      action: "update_computer_permission",
      target: `mode=${updated.computerPermission.mode}`,
      approved: true,
      result: "success",
    });
    return updated.computerPermission;
  }

  emitEvent(type: ComputerEvent["type"], message: string, workflowId?: string): void {
    const evt: ComputerEvent = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      type,
      message: redactSensitiveText(message),
      ...(workflowId ? { workflowId } : {}),
    };
    this.db.update((draft) => {
      draft.computerEvents.unshift(evt);
      if (draft.computerEvents.length > 200) {
        draft.computerEvents = draft.computerEvents.slice(0, 200);
      }
    });
    this.core.events.emit("computer:event", evt);
  }

  logExecution(entry: Omit<ComputerExecution, "id" | "timestamp">): void {
    const rec: ComputerExecution = {
      ...entry,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    };
    this.db.update((draft) => {
      draft.computerExecutions.unshift(rec);
      if (draft.computerExecutions.length > 200) {
        draft.computerExecutions = draft.computerExecutions.slice(0, 200);
      }
    });
  }

  getEnvironment(): ComputerEnvironment {
    const snap = this.db.getSnapshot();
    const displays = this.desktopAdapter.getDisplays();
    const electronDesc = this.desktopAdapter.getDescriptor();
    const accDesc = this.accessibilityAdapter.getDescriptor();
    const browserDesc = this.browserAdapter.getDescriptor();
    const appCount = snap.discoveredApps.length;

    const adapters = [
      electronDesc,
      accDesc,
      browserDesc,
      {
        id: "application-manager",
        name: "Application Discovery & Allowlist Launcher",
        kind: "application" as const,
        supportedOs: ["win32" as const, "darwin" as const, "linux" as const],
        supportedActions: ["discover-apps", "launch-approved-app"],
        requiredPermissions: ["input" as const],
        dependencies: ["os-binary-lookup"],
        available: true,
        unavailableReason: null,
        knownLimitations: ["Launches only allowlisted discovered apps."],
      },
      {
        id: "onyx-vision",
        name: "Screen & Image Vision Analyzer",
        kind: "vision" as const,
        supportedOs: ["win32" as const, "darwin" as const, "linux" as const],
        supportedActions: ["capture-display", "inspect-image", "analyze-layout"],
        requiredPermissions: ["screen" as const],
        dependencies: ["electron-desktop", "vision-capable-model"],
        available: electronDesc.available && snap.computerPermission.allowScreenCapture,
        unavailableReason: !electronDesc.available
          ? electronDesc.unavailableReason
          : !snap.computerPermission.allowScreenCapture
            ? "Screen capture toggle is off (uploaded image inspection still available)."
            : null,
        knownLimitations: ["Explicit capture only; continuous surveillance is disabled."],
      },
    ];

    const capabilities: ComputerCapability[] = [
      {
        id: "app-discovery",
        name: "Installed Application Discovery",
        supported: true,
        adapterId: "application-manager",
        requiresPermission: null,
        detail: `${appCount} installed tool(s)/app(s) cataloged.`,
      },
      {
        id: "app-launch",
        name: "Allowlisted App Launch",
        supported:
          snap.computerPermission.allowApplicationLaunch &&
          snap.computerPermission.mode !== "observe",
        adapterId: "application-manager",
        requiresPermission: "input",
        detail:
          snap.computerPermission.mode === "observe"
            ? "Paused by Observe mode."
            : snap.computerPermission.allowApplicationLaunch
              ? "Allowed for approved apps only."
              : "Disabled in Computer Control settings.",
      },
      {
        id: "screen-vision",
        name: "Explicit Screen Capture & Vision",
        supported: electronDesc.available && snap.computerPermission.allowScreenCapture,
        adapterId: "onyx-vision",
        requiresPermission: "screen",
        detail: electronDesc.available
          ? `${displays.length} display(s) ready`
          : "Screen capture requires Electron runtime; uploaded image analysis remains active.",
      },
      {
        id: "browser-inspection",
        name: "Safe Browser Page Inspection",
        supported: browserDesc.available,
        adapterId: "browser-automation",
        requiresPermission: "browser",
        detail: browserDesc.available
          ? "HTTPS page extraction active with SSRF guard."
          : (browserDesc.unavailableReason ?? "Unavailable"),
      },
      {
        id: "workspace-files",
        name: "Approved Workspace File Operations",
        supported: true,
        adapterId: "electron-desktop",
        requiresPermission: "files",
        detail: `${snap.agentPolicy.approvedFolders.length} approved root directory(ies).`,
      },
    ];

    return {
      platform: process.platform,
      arch: process.arch,
      hostname: os.hostname(),
      displays,
      capabilities,
      adapters,
      captureActive: false,
      lastCapturedAt: snap.visionObservations[0]?.capturedAt ?? null,
      sampledAt: new Date().toISOString(),
    };
  }

  async inspectScreen(params: { displayId?: string; prompt?: string }): Promise<VisionObservation> {
    const start = Date.now();
    try {
      const obs = await this.vision.captureAndAnalyze(params);
      this.emitEvent(
        "vision-analyzed",
        `Captured display ${obs.displayId} (${obs.width}x${obs.height})`,
      );
      this.logExecution({
        workflowId: null,
        workflowName: "Direct Vision Check",
        actionType: "analyze-screen",
        toolId: "visual-inspect",
        target: obs.displayId,
        permissionDecision: "allowed",
        status: "success",
        summary: obs.layoutSummary.slice(0, 200),
        error: obs.warning,
        durationMs: Date.now() - start,
      });
      return obs;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Vision capture failed.";
      this.logExecution({
        workflowId: null,
        workflowName: "Direct Vision Check",
        actionType: "analyze-screen",
        toolId: "visual-inspect",
        target: params.displayId ?? "primary",
        permissionDecision: "denied",
        status: "failed",
        summary: "Screen capture failed",
        error: msg,
        durationMs: Date.now() - start,
      });
      throw err;
    }
  }

  async inspectImage(params: {
    filePath?: string;
    dataUrl?: string;
    prompt?: string;
  }): Promise<VisionObservation> {
    const start = Date.now();
    const obs = await this.vision.analyzeImage(params);
    this.emitEvent(
      "vision-analyzed",
      `Analyzed visual asset (${obs.sourceKind}: ${obs.displayId})`,
    );
    this.logExecution({
      workflowId: null,
      workflowName: "Image Inspection",
      actionType: "analyze-image",
      toolId: "visual-inspect",
      target: obs.displayId,
      permissionDecision: "allowed",
      status: "success",
      summary: obs.layoutSummary.slice(0, 200),
      error: obs.warning,
      durationMs: Date.now() - start,
    });
    return obs;
  }

  async inspectBrowserPage(url: string) {
    const start = Date.now();
    const res = await this.browserAdapter.inspectPage(url);
    this.emitEvent("browser-inspected", `Inspected ${res.domain}`);
    this.logExecution({
      workflowId: null,
      workflowName: "Browser Inspection",
      actionType: "browser-inspect",
      toolId: "browser-inspect",
      target: res.url,
      permissionDecision: "allowed",
      status: "success",
      summary: `${res.title} (${res.excerpt.length} chars extracted)`,
      error: null,
      durationMs: Date.now() - start,
    });
    return res;
  }

  createApprovedFolder(folderPath: string): { path: string } {
    const safe = this.permissions.assertPathAllowed(folderPath, "write");
    fs.mkdirSync(safe, { recursive: true });
    this.logExecution({
      workflowId: null,
      workflowName: "Workspace File Ops",
      actionType: "create-folder",
      toolId: "workspace-organize",
      target: safe,
      permissionDecision: "allowed",
      status: "success",
      summary: `Ensured folder ${safe}`,
      error: null,
      durationMs: 1,
    });
    return { path: safe };
  }

  organizeDirectoryByExtension(
    targetDir: string,
    dryRun = true,
  ): {
    directory: string;
    moved: Array<{ from: string; to: string }>;
    dryRun: boolean;
  } {
    const snap = this.db.getSnapshot();
    if (!dryRun && snap.computerPermission.mode === "observe") {
      throw new Error("Observe mode blocks mutating directory organization (dryRun preview only).");
    }
    const safeDir = this.permissions.assertPathAllowed(targetDir, dryRun ? "read" : "write");
    if (!fs.existsSync(safeDir) || !fs.statSync(safeDir).isDirectory()) {
      throw new Error(`Target is not an existing directory: ${safeDir}`);
    }
    const entries = fs.readdirSync(safeDir, { withFileTypes: true }).filter((e) => e.isFile());
    const moved: Array<{ from: string; to: string }> = [];

    for (const entry of entries) {
      const ext = path.extname(entry.name).toLowerCase();
      const bucket = [".md", ".txt", ".pdf", ".docx"].includes(ext)
        ? "documents"
        : [".ts", ".tsx", ".js", ".json", ".py", ".css", ".html"].includes(ext)
          ? "code"
          : [".csv", ".xlsx"].includes(ext)
            ? "data"
            : "other";
      const destDir = path.join(safeDir, bucket);
      const srcFile = path.join(safeDir, entry.name);
      const destFile = path.join(destDir, entry.name);
      if (!dryRun) {
        fs.mkdirSync(destDir, { recursive: true });
        if (!fs.existsSync(destFile)) {
          fs.renameSync(srcFile, destFile);
          moved.push({ from: srcFile, to: destFile });
        }
      } else {
        moved.push({ from: srcFile, to: destFile });
      }
    }

    if (!dryRun && moved.length > 0) {
      this.emitEvent(
        "workspace-files",
        `Organized ${moved.length} file(s) in ${path.basename(safeDir)}`,
      );
    }

    return { directory: safeDir, moved, dryRun };
  }

  listAppSummary() {
    return this.apps.listApplications();
  }
}
