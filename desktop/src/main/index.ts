import path from "node:path";
import { app, BrowserWindow, globalShortcut, Menu, nativeImage, safeStorage, Tray } from "electron";
import { OnyxBackend } from "../backend/onyx-backend";
import { registerIpcHandlers } from "./ipc";
import { UpdateManager } from "./updater";

let mainWindow: BrowserWindow | null = null;
let floatingWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let backend: OnyxBackend | null = null;

function resolveRendererUrl(hashRoute = ""): string {
  const devUrl = process.env["ONYX_RENDERER_URL"];
  if (devUrl) {
    return hashRoute ? `${devUrl}#${hashRoute}` : devUrl;
  }
  const htmlPath = path.join(app.getAppPath(), "dist/index.html");
  return hashRoute ? `file://${htmlPath}#${hashRoute}` : `file://${htmlPath}`;
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: "#060709",
    title: "ONYX",
    icon: path.join(app.getAppPath(), "resources/icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  const target = resolveRendererUrl();
  if (target.startsWith("http")) {
    void win.loadURL(target);
  } else {
    void win.loadFile(path.join(app.getAppPath(), "dist/index.html"));
  }

  win.on("close", (e) => {
    if (!isQuitting && backend?.db.getSnapshot().settings.background.closeToTray) {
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
  const icon = nativeImage.createFromPath(path.join(app.getAppPath(), "resources/icon.png"));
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

const gotLock = app.requestSingleInstanceLock();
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

  app.whenReady().then(() => {
    const dataDir = app.getPath("userData");
    backend = new OnyxBackend(dataDir, {
      isEncryptionAvailable: () => safeStorage.isEncryptionAvailable(),
      encryptString: (text) => safeStorage.encryptString(text),
      decryptString: (buf) => safeStorage.decryptString(buf),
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
  });

  app.on("before-quit", () => {
    isQuitting = true;
    backend?.emergencyStop();
    globalShortcut.unregisterAll();
  });

  app.on("window-all-closed", () => {
    if (
      process.platform !== "darwin" &&
      !backend?.db.getSnapshot().settings.background.closeToTray
    ) {
      app.quit();
    }
  });
}
