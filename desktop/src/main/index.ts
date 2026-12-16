import fs from "node:fs";
import path from "node:path";
import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  Menu,
  nativeImage,
  safeStorage,
  screen,
  session,
  Tray,
} from "electron";
import { OnyxBackend } from "../backend/onyx-backend";
import { registerIpcHandlers } from "./ipc";
import { isTrustedNavigationUrl } from "./navigation-guard";
import { UpdateManager } from "./updater";

let mainWindow: BrowserWindow | null = null;
let floatingWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let backend: OnyxBackend | null = null;

const isSmokeTest = process.argv.includes("--smoke-test") || process.env["ONYX_SMOKE_TEST"] === "1";

function appendStartupLog(level: "INFO" | "WARN" | "ERROR", message: string): void {
  const line = `[${new Date().toISOString()}] [${level}] ${message}\n`;
  if (level === "ERROR") {
    console.error(line.trim());
  } else {
    console.log(line.trim());
  }
  try {
    const logDir = path.join(app.getPath("userData"), "logs");
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, "main.log"), line, "utf8");
  } catch {
    // Logging must never crash main process startup
  }
}

process.on("uncaughtException", (err) => {
  appendStartupLog("ERROR", `uncaughtException: ${err.stack ?? err.message}`);
  if (isSmokeTest) {
    process.exit(1);
  }
});

process.on("unhandledRejection", (reason) => {
  const msg = reason instanceof Error ? (reason.stack ?? reason.message) : String(reason);
  appendStartupLog("ERROR", `unhandledRejection: ${msg}`);
  if (isSmokeTest) {
    process.exit(1);
  }
});

function resolveAppIconPath(): string | undefined {
  const candidates =
    process.platform === "win32"
      ? [
          path.join(app.getAppPath(), "resources/icon.ico"),
          path.join(app.getAppPath(), "resources/icon.png"),
        ]
      : [
          path.join(app.getAppPath(), "resources/icon.png"),
          path.join(app.getAppPath(), "resources/icon.ico"),
        ];
  return candidates.find((p) => fs.existsSync(p));
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildFailureHtml(title: string, detail: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>ONYX — Startup Recovery</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #060709;
        color: #e2e8f0;
        font-family: system-ui, -apple-system, sans-serif;
        padding: 24px;
        box-sizing: border-box;
      }
      .card {
        max-width: 600px;
        width: 100%;
        border: 1px solid rgba(239, 68, 68, 0.35);
        border-radius: 16px;
        background: #0f1014;
        padding: 24px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6);
      }
      .eyebrow {
        font-size: 11px;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: #f87171;
        margin-bottom: 6px;
      }
      h1 {
        font-size: 18px;
        margin: 0 0 12px 0;
        color: #f8fafc;
      }
      pre {
        margin: 12px 0;
        padding: 12px;
        border-radius: 10px;
        border: 1px solid #262a33;
        background: #060709;
        color: #fca5a5;
        font-size: 12px;
        white-space: pre-wrap;
        word-break: break-word;
      }
      button {
        margin-top: 8px;
        border: none;
        border-radius: 8px;
        background: #38bdf8;
        color: #060709;
        font-weight: 600;
        font-size: 12px;
        padding: 9px 14px;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="eyebrow">ONYX Desktop Recovery</div>
      <h1>${escapeHtml(title)}</h1>
      <p style="font-size: 13px; color: #94a3b8; line-height: 1.5; margin: 0 0 10px 0;">
        ONYX prevented a blank screen because the desktop renderer or local backend reported a startup fault.
      </p>
      <pre>${escapeHtml(detail)}</pre>
      <button onclick="location.reload()">Retry Startup</button>
    </div>
  </body>
</html>`;
}

function showDiagnosticWindow(title: string, detail: string): void {
  const icon = resolveAppIconPath();
  const win = new BrowserWindow({
    width: 720,
    height: 460,
    backgroundColor: "#060709",
    title: "ONYX — Startup Recovery",
    ...(icon ? { icon } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  guardWindowNavigation(win);
  void win.loadURL(
    `data:text/html;charset=utf-8,${encodeURIComponent(buildFailureHtml(title, detail))}`,
  );
}

function guardWindowNavigation(win: BrowserWindow): void {
  win.webContents.on("will-navigate", (event, targetUrl) => {
    if (!isTrustedNavigationUrl(targetUrl, process.env["ONYX_RENDERER_URL"])) {
      event.preventDefault();
      appendStartupLog("WARN", `Blocked unexpected window navigation to ${targetUrl}`);
    }
  });
}

function resolveRendererUrl(hashRoute = ""): string {
  const devUrl = process.env["ONYX_RENDERER_URL"];
  if (devUrl) {
    return hashRoute ? `${devUrl}#${hashRoute}` : devUrl;
  }
  const htmlPath = path.join(app.getAppPath(), "dist/index.html");
  return hashRoute ? `file://${htmlPath}#${hashRoute}` : `file://${htmlPath}`;
}

function createMainWindow(): BrowserWindow {
  const icon = resolveAppIconPath();
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: "#060709",
    title: "ONYX",
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  guardWindowNavigation(win);

  let shown = false;
  const revealWindow = () => {
    if (isSmokeTest || shown || win.isDestroyed()) return;
    shown = true;
    win.show();
  };

  win.once("ready-to-show", revealWindow);
  // Guarantee window becomes visible even if GPU/ready-to-show stalls
  const showFallbackTimer = setTimeout(revealWindow, 3000);
  win.on("closed", () => clearTimeout(showFallbackTimer));

  win.webContents.on(
    "did-fail-load",
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame) return;
      const detail = `Failed to load renderer (${errorCode}: ${errorDescription}) at ${validatedURL}`;
      appendStartupLog("ERROR", detail);
      if (isSmokeTest) {
        app.exit(1);
        return;
      }
      revealWindow();
      void win.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(
          buildFailureHtml("Desktop Renderer Failed to Load", detail),
        )}`,
      );
    },
  );

  win.webContents.on("render-process-gone", (_event, details) => {
    const detail = `Renderer process terminated unexpectedly (reason: ${details.reason}, exitCode: ${details.exitCode}).`;
    appendStartupLog("ERROR", detail);
    if (isSmokeTest) {
      app.exit(1);
      return;
    }
    revealWindow();
    void win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(
        buildFailureHtml("Desktop Renderer Crashed", detail),
      )}`,
    );
  });

  const target = resolveRendererUrl();
  if (target.startsWith("http")) {
    void win.loadURL(target);
  } else {
    const htmlPath = path.join(app.getAppPath(), "dist/index.html");
    if (!fs.existsSync(htmlPath)) {
      const detail = `Missing renderer bundle at ${htmlPath}. Rebuild desktop renderer with npm run build.`;
      appendStartupLog("ERROR", detail);
      if (isSmokeTest) {
        app.exit(1);
        return win;
      }
      revealWindow();
      void win.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(
          buildFailureHtml("Missing Renderer Bundle", detail),
        )}`,
      );
      return win;
    }
    void win.loadFile(htmlPath);
  }

  win.on("close", (e) => {
    if (!isQuitting && !isSmokeTest && backend?.db.getSnapshot().settings.background.closeToTray) {
      e.preventDefault();
      win.hide();
    }
  });

  return win;
}

function toggleFloatingFace(visible?: boolean): void {
  const shouldShow = visible ?? !floatingWindow;
  if (!shouldShow) {
    floatingWindow?.close();
    floatingWindow = null;
    return;
  }
  if (floatingWindow) {
    floatingWindow.show();
    return;
  }

  const alwaysOnTop = backend?.db.getSnapshot().settings.background.floatingAlwaysOnTop ?? true;
  const win = new BrowserWindow({
    width: 300,
    height: 340,
    frame: false,
    transparent: false,
    resizable: true,
    alwaysOnTop,
    backgroundColor: "#060709",
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  guardWindowNavigation(win);
  const devUrl = process.env["ONYX_RENDERER_URL"];
  if (devUrl) {
    void win.loadURL(`${devUrl}#/floating-face`);
  } else {
    void win.loadFile(path.join(app.getAppPath(), "dist/index.html"), { hash: "/floating-face" });
  }
  win.on("closed", () => {
    floatingWindow = null;
  });
  floatingWindow = win;
}

function createTray(): void {
  const iconPath = resolveAppIconPath();
  if (!iconPath) return;
  const icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) return;
  tray = new Tray(icon.resize({ width: 18, height: 18 }));
  tray.setToolTip("ONYX — Personal AI Assistant");

  const menu = Menu.buildFromTemplate([
    {
      label: "Open ONYX",
      click: () => {
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    {
      label: "Toggle Floating Face",
      click: () => toggleFloatingFace(),
    },
    { type: "separator" },
    {
      label: "Emergency Stop",
      click: () => backend?.emergencyStop(),
    },
    { type: "separator" },
    {
      label: "Exit ONYX",
      click: () => {
        isQuitting = true;
        backend?.emergencyStop();
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on("double-click", () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
}

async function runSmokeCheck(win: BrowserWindow): Promise<void> {
  const timeout = setTimeout(() => {
    appendStartupLog("ERROR", "Smoke test timed out waiting for renderer mount.");
    app.exit(1);
  }, 20000);

  win.webContents.once("did-finish-load", async () => {
    try {
      // Allow React effect & initial IPC getState() roundtrip to settle
      let mounted = false;
      let lastErrors: string[] = [];
      for (let attempt = 0; attempt < 25; attempt += 1) {
        await new Promise((r) => setTimeout(r, 200));
        const probe = (await win.webContents.executeJavaScript(`(() => {
          const root = document.getElementById("root");
          const placeholder = document.getElementById("onyx-boot-placeholder");
          const hasBridge = typeof window.onyxDesktop === "object" && window.onyxDesktop !== null;
          const bootErrors = Array.isArray(window.__onyxBootErrors) ? window.__onyxBootErrors : [];
          return {
            hasRoot: Boolean(root),
            placeholderCleared: !placeholder,
            textLen: root ? (root.innerText || "").trim().length : 0,
            hasBridge,
            bootErrors,
          };
        })()`)) as {
          hasRoot: boolean;
          placeholderCleared: boolean;
          textLen: number;
          hasBridge: boolean;
          bootErrors: string[];
        };
        lastErrors = probe.bootErrors;
        if (probe.bootErrors.length > 0) {
          throw new Error(`Renderer boot error(s): ${probe.bootErrors.join("; ")}`);
        }
        if (probe.hasRoot && probe.placeholderCleared && probe.hasBridge && probe.textLen > 0) {
          mounted = true;
          break;
        }
      }
      clearTimeout(timeout);
      if (!mounted) {
        throw new Error(
          `Renderer did not mount within timeout. bootErrors=${lastErrors.join("; ")}`,
        );
      }
      appendStartupLog(
        "INFO",
        "Smoke test PASSED: backend, preload IPC, and React UI mounted cleanly.",
      );
      isQuitting = true;
      app.exit(0);
    } catch (err) {
      clearTimeout(timeout);
      appendStartupLog(
        "ERROR",
        `Smoke test FAILED: ${err instanceof Error ? err.message : String(err)}`,
      );
      app.exit(1);
    }
  });
}

const customUserData = process.env["ONYX_USER_DATA_DIR"];
if (customUserData) {
  app.setPath("userData", customUserData);
}

if (process.platform === "win32") {
  app.setAppUserModelId("com.adityasingh.onyx");
}

const gotLock = isSmokeTest ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on("activate", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    } else if (backend && !isSmokeTest) {
      mainWindow = createMainWindow();
    }
  });

  app.whenReady().then(() => {
    try {
      session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
        return permission === "media";
      });
      session.defaultSession.setPermissionRequestHandler(
        (_webContents, permission, callback, details) => {
          if (permission !== "media") {
            callback(false);
            return;
          }
          const mediaTypes = (details as { mediaTypes?: string[] } | undefined)?.mediaTypes;
          const isAudioOnly =
            !Array.isArray(mediaTypes) ||
            mediaTypes.length === 0 ||
            mediaTypes.every((t) => t === "audio");
          callback(isAudioOnly);
        },
      );

      const dataDir = app.getPath("userData");
      backend = new OnyxBackend(dataDir, {
        isEncryptionAvailable: () => safeStorage.isEncryptionAvailable(),
        encryptString: (text) => safeStorage.encryptString(text),
        decryptString: (buf) => safeStorage.decryptString(buf),
      });

      backend.attachDesktopCaptureBridge({
        getDisplays: () => {
          try {
            const primary = screen.getPrimaryDisplay();
            return screen.getAllDisplays().map((d, idx) => ({
              id: String(d.id),
              label: d.label || `Display ${idx + 1}`,
              primary: d.id === primary.id,
              width: d.size.width,
              height: d.size.height,
              scaleFactor: d.scaleFactor,
            }));
          } catch {
            return [];
          }
        },
        captureScreen: async (displayId?: string) => {
          const allDisplays = screen.getAllDisplays();
          const chosen =
            (displayId ? allDisplays.find((d) => String(d.id) === displayId) : undefined) ??
            screen.getPrimaryDisplay();
          const thumbW = Math.min(1600, Math.max(640, chosen.size.width));
          const thumbH = Math.min(1000, Math.max(360, chosen.size.height));
          const sources = await desktopCapturer.getSources({
            types: ["screen"],
            thumbnailSize: { width: thumbW, height: thumbH },
          });
          const match = sources.find((s) => s.display_id === String(chosen.id)) ?? sources[0];
          if (!match) {
            throw new Error("No screen capture source returned by OS/Electron.");
          }
          const size = match.thumbnail.getSize();
          return {
            displayId: String(match.display_id || chosen.id),
            width: size.width,
            height: size.height,
            dataUrl: match.thumbnail.toDataURL(),
          };
        },
      });

      const updater = new UpdateManager(app.getVersion());

      registerIpcHandlers(backend, updater, {
        getMainWindow: () => mainWindow,
        toggleFloatingFace,
        setFloatingAlwaysOnTop: (onTop) => floatingWindow?.setAlwaysOnTop(onTop),
        quitApp: () => {
          isQuitting = true;
          backend?.emergencyStop();
          app.quit();
        },
      });

      mainWindow = createMainWindow();
      if (isSmokeTest) {
        void runSmokeCheck(mainWindow);
        return;
      }

      createTray();

      const shortcuts = backend.db.getSnapshot().settings.shortcuts;
      try {
        globalShortcut.register(shortcuts.toggleWindow, () => {
          if (!mainWindow) return;
          if (mainWindow.isVisible()) mainWindow.hide();
          else {
            mainWindow.show();
            mainWindow.focus();
          }
        });
        globalShortcut.register(shortcuts.emergencyStop, () => {
          backend?.emergencyStop();
        });
      } catch {
        // Ignore shortcut registration collision on host OS
      }
    } catch (err) {
      const msg = err instanceof Error ? (err.stack ?? err.message) : String(err);
      appendStartupLog("ERROR", `whenReady initialization failed: ${msg}`);
      if (isSmokeTest) {
        app.exit(1);
        return;
      }
      dialog.showErrorBox(
        "ONYX Desktop Initialization Error",
        `ONYX could not start its local desktop service:\n\n${err instanceof Error ? err.message : String(err)}`,
      );
      showDiagnosticWindow("ONYX Backend Initialization Failed", msg);
    }
  });

  app.on("before-quit", () => {
    isQuitting = true;
    backend?.emergencyStop();
    globalShortcut.unregisterAll();
    if (floatingWindow && !floatingWindow.isDestroyed()) {
      floatingWindow.close();
      floatingWindow = null;
    }
    if (tray) {
      tray.destroy();
      tray = null;
    }
  });

  app.on("window-all-closed", () => {
    if (
      isSmokeTest ||
      (process.platform !== "darwin" && !backend?.db.getSnapshot().settings.background.closeToTray)
    ) {
      app.quit();
    }
  });
}
