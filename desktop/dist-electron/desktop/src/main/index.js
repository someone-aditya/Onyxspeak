"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const onyx_backend_1 = require("../backend/onyx-backend");
const ipc_1 = require("./ipc");
const updater_1 = require("./updater");
let mainWindow = null;
let floatingWindow = null;
let tray = null;
let isQuitting = false;
let backend = null;
function resolveRendererUrl(hashRoute = "") {
    const devUrl = process.env["ONYX_RENDERER_URL"];
    if (devUrl) {
        return hashRoute ? `${devUrl}#${hashRoute}` : devUrl;
    }
    const htmlPath = node_path_1.default.join(electron_1.app.getAppPath(), "dist/index.html");
    return hashRoute ? `file://${htmlPath}#${hashRoute}` : `file://${htmlPath}`;
}
function createMainWindow() {
    const win = new electron_1.BrowserWindow({
        width: 1360,
        height: 860,
        minWidth: 980,
        minHeight: 640,
        backgroundColor: "#060709",
        title: "ONYX",
        icon: node_path_1.default.join(electron_1.app.getAppPath(), "resources/icon.png"),
        webPreferences: {
            preload: node_path_1.default.join(__dirname, "../preload/index.js"),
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
    }
    else {
        void win.loadFile(node_path_1.default.join(electron_1.app.getAppPath(), "dist/index.html"));
    }
    win.on("close", (e) => {
        if (!isQuitting && backend?.db.getSnapshot().settings.background.closeToTray) {
            e.preventDefault();
            win.hide();
        }
    });
    return win;
}
function toggleFloatingFace(visible) {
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
    const win = new electron_1.BrowserWindow({
        width: 300,
        height: 340,
        frame: false,
        transparent: false,
        resizable: true,
        alwaysOnTop,
        backgroundColor: "#060709",
        webPreferences: {
            preload: node_path_1.default.join(__dirname, "../preload/index.js"),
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
    }
    else {
        void win.loadFile(node_path_1.default.join(electron_1.app.getAppPath(), "dist/index.html"), { hash: "/floating-face" });
    }
    win.on("closed", () => {
        floatingWindow = null;
    });
    floatingWindow = win;
}
function createTray() {
    const icon = electron_1.nativeImage.createFromPath(node_path_1.default.join(electron_1.app.getAppPath(), "resources/icon.png"));
    tray = new electron_1.Tray(icon.resize({ width: 18, height: 18 }));
    tray.setToolTip("ONYX — Personal AI Assistant");
    const menu = electron_1.Menu.buildFromTemplate([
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
                electron_1.app.quit();
            },
        },
    ]);
    tray.setContextMenu(menu);
    tray.on("double-click", () => {
        mainWindow?.show();
        mainWindow?.focus();
    });
}
const gotLock = electron_1.app.requestSingleInstanceLock();
if (!gotLock) {
    electron_1.app.quit();
}
else {
    electron_1.app.on("second-instance", () => {
        if (mainWindow) {
            if (mainWindow.isMinimized())
                mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
        }
    });
    electron_1.app.whenReady().then(() => {
        const dataDir = electron_1.app.getPath("userData");
        backend = new onyx_backend_1.OnyxBackend(dataDir, {
            isEncryptionAvailable: () => electron_1.safeStorage.isEncryptionAvailable(),
            encryptString: (text) => electron_1.safeStorage.encryptString(text),
            decryptString: (buf) => electron_1.safeStorage.decryptString(buf),
        });
        const updater = new updater_1.UpdateManager(electron_1.app.getVersion());
        (0, ipc_1.registerIpcHandlers)(backend, updater, {
            getMainWindow: () => mainWindow,
            toggleFloatingFace,
            setFloatingAlwaysOnTop: (onTop) => floatingWindow?.setAlwaysOnTop(onTop),
            quitApp: () => {
                isQuitting = true;
                backend?.emergencyStop();
                electron_1.app.quit();
            },
        });
        mainWindow = createMainWindow();
        createTray();
        const shortcuts = backend.db.getSnapshot().settings.shortcuts;
        try {
            electron_1.globalShortcut.register(shortcuts.toggleWindow, () => {
                if (!mainWindow)
                    return;
                if (mainWindow.isVisible())
                    mainWindow.hide();
                else {
                    mainWindow.show();
                    mainWindow.focus();
                }
            });
            electron_1.globalShortcut.register(shortcuts.emergencyStop, () => {
                backend?.emergencyStop();
            });
        }
        catch {
            // Ignore shortcut registration collision on host OS
        }
    });
    electron_1.app.on("before-quit", () => {
        isQuitting = true;
        backend?.emergencyStop();
        electron_1.globalShortcut.unregisterAll();
    });
    electron_1.app.on("window-all-closed", () => {
        if (process.platform !== "darwin" &&
            !backend?.db.getSnapshot().settings.background.closeToTray) {
            electron_1.app.quit();
        }
    });
}
