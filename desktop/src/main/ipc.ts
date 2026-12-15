import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from "electron";
import { z } from "zod";
import type { OnyxBackend } from "../backend/onyx-backend";
import type { UpdateManager } from "./updater";

const ProviderIdSchema = z.enum(["gemini", "openrouter", "custom", "ollama", "lmstudio"]);

export interface WindowCallbacks {
  getMainWindow: () => BrowserWindow | null;
  toggleFloatingFace: (visible?: boolean) => void;
  setFloatingAlwaysOnTop: (alwaysOnTop: boolean) => void;
  quitApp: () => void;
}

export function registerIpcHandlers(
  backend: OnyxBackend,
  updater: UpdateManager,
  windows: WindowCallbacks,
): void {
  ipcMain.handle("onyx:getState", () => backend.getState());

  ipcMain.handle("onyx:updateSettings", (_e, rawPatch) => {
    const patch =
      rawPatch && typeof rawPatch === "object" && !Array.isArray(rawPatch)
        ? (rawPatch as Record<string, unknown>)
        : {};
    const next = backend.updateSettings(patch);
    const bg = patch["background"];
    if (bg && typeof bg === "object" && !Array.isArray(bg)) {
      const bgRec = bg as Record<string, unknown>;
      if (typeof bgRec["launchAtStartup"] === "boolean") {
        try {
          app.setLoginItemSettings({ openAtLogin: bgRec["launchAtStartup"] });
        } catch {
          // Unsupported on non-packaged Linux
        }
      }
      if (typeof bgRec["showFloatingFace"] === "boolean") {
        windows.toggleFloatingFace(bgRec["showFloatingFace"]);
      }
      if (typeof bgRec["floatingAlwaysOnTop"] === "boolean") {
        windows.setFloatingAlwaysOnTop(bgRec["floatingAlwaysOnTop"]);
      }
    }
    return next;
  });

  ipcMain.handle("onyx:resetSettings", () => backend.resetSettings());

  ipcMain.handle("onyx:updateProvider", (_e, raw) => {
    const parsed = z
      .object({
        providerId: ProviderIdSchema,
        patch: z.object({
          enabled: z.boolean().optional(),
          endpoint: z.string().optional(),
          defaultModel: z.string().optional(),
        }),
      })
      .parse(raw);
    return backend.updateProviderConfig(parsed.providerId, parsed.patch);
  });

  ipcMain.handle("onyx:saveApiKey", (_e, raw) => {
    const parsed = z.object({ providerId: ProviderIdSchema, apiKey: z.string() }).parse(raw);
    return backend.saveProviderApiKey(parsed.providerId, parsed.apiKey);
  });

  ipcMain.handle("onyx:deleteApiKey", (_e, providerId) => {
    const id = ProviderIdSchema.parse(providerId);
    backend.deleteProviderApiKey(id);
    return backend.getState();
  });

  ipcMain.handle("onyx:testProvider", async (_e, providerId) => {
    const id = ProviderIdSchema.parse(providerId);
    return backend.providers.testProvider(id);
  });

  ipcMain.handle("onyx:refreshModels", async (_e, providerId) => {
    const id = ProviderIdSchema.parse(providerId);
    return backend.providers.refreshModels(id);
  });

  ipcMain.handle("onyx:probeLocalRuntimes", () => backend.providers.probeLocalRuntimes());

  ipcMain.handle("onyx:getOllamaCatalog", () => backend.providers.getOllamaCatalog());
  ipcMain.handle("onyx:getDiskSpace", () => backend.providers.getDiskSpace());
  ipcMain.handle("onyx:pullOllamaModel", async (event, modelId) => {
    const id = z.string().min(1).parse(modelId);
    await backend.providers.pullLocalOllamaModel(id, (progress) => {
      event.sender.send("onyx:ollamaPullProgress", progress);
    });
    return backend.getState();
  });
  ipcMain.handle("onyx:cancelOllamaPull", (_e, modelId) =>
    backend.providers.cancelOllamaPull(z.string().min(1).parse(modelId)),
  );

  ipcMain.handle("onyx:createConversation", (_e, raw) => {
    const parsed = z
      .object({ title: z.string().optional(), projectId: z.string().nullable().optional() })
      .parse(raw ?? {});
    return backend.createConversation(parsed.title, parsed.projectId ?? null);
  });

  ipcMain.handle("onyx:renameConversation", (_e, raw) => {
    const parsed = z.object({ id: z.string(), title: z.string() }).parse(raw);
    backend.renameConversation(parsed.id, parsed.title);
    return backend.getState();
  });

  ipcMain.handle("onyx:deleteConversation", (_e, id) => {
    backend.softDeleteConversation(z.string().parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:restoreConversation", (_e, id) => {
    backend.restoreConversation(z.string().parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:purgeConversation", (_e, id) => {
    backend.purgeConversation(z.string().parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:sendChat", async (event, raw) => {
    const parsed = z
      .object({
        conversationId: z.string(),
        prompt: z.string().min(1),
        overrideProviderId: ProviderIdSchema.optional(),
        overrideModelId: z.string().optional(),
        attachments: z.array(z.any()).optional(),
      })
      .parse(raw);

    const result = await backend.sendChatMessage({
      conversationId: parsed.conversationId,
      prompt: parsed.prompt,
      ...(parsed.overrideProviderId ? { overrideProviderId: parsed.overrideProviderId } : {}),
      ...(parsed.overrideModelId ? { overrideModelId: parsed.overrideModelId } : {}),
      ...(parsed.attachments ? { attachments: parsed.attachments } : {}),
      onToken: (delta) => {
        event.sender.send("onyx:chatToken", { conversationId: parsed.conversationId, delta });
      },
    });
    return { ...result, state: backend.getState() };
  });

  ipcMain.handle("onyx:stopGeneration", (_e, requestId) => {
    if (typeof requestId === "string" && requestId) {
      return backend.providers.stopGeneration(requestId);
    }
    backend.providers.abortAll();
    return true;
  });

  ipcMain.handle("onyx:addMemory", (_e, raw) => {
    const parsed = z
      .object({
        content: z.string().min(1),
        category: z.enum(["preference", "project", "fact", "workflow"]),
        approved: z.boolean().optional(),
      })
      .parse(raw);
    backend.addMemory(parsed.content, parsed.category, parsed.approved ?? true);
    return backend.getState();
  });

  ipcMain.handle("onyx:updateMemory", (_e, raw) => {
    const parsed = z
      .object({
        id: z.string(),
        patch: z.object({
          content: z.string().optional(),
          approved: z.boolean().optional(),
          category: z.enum(["preference", "project", "fact", "workflow"]).optional(),
        }),
      })
      .parse(raw);
    backend.updateMemory(parsed.id, parsed.patch);
    return backend.getState();
  });

  ipcMain.handle("onyx:deleteMemory", (_e, id) => {
    backend.deleteMemory(z.string().parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeImportDialog", async (_e, folder) => {
    const win = windows.getMainWindow();
    const picker = await dialog.showOpenDialog(win ?? undefined!, {
      properties: ["openFile", "multiSelections"],
      filters: [
        {
          name: "Documents & Code",
          extensions: ["txt", "md", "pdf", "json", "csv", "ts", "tsx", "js", "py"],
        },
      ],
    });
    if (picker.canceled) return backend.getState();
    for (const filePath of picker.filePaths) {
      backend.knowledge.importFromFile(filePath, typeof folder === "string" ? folder : "General");
    }
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeCreateNote", (_e, raw) => {
    const parsed = z
      .object({ title: z.string(), content: z.string(), folder: z.string().optional() })
      .parse(raw);
    backend.knowledge.createNote(parsed.title, parsed.content, parsed.folder);
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeDelete", (_e, id) => {
    backend.knowledge.delete(z.string().parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeSummarize", async (_e, id) => {
    await backend.knowledge.summarize(z.string().parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:createTask", (_e, raw) => {
    const parsed = z
      .object({
        title: z.string(),
        prompt: z.string(),
        agent: z.enum([
          "research",
          "coding",
          "design",
          "testing",
          "file-management",
          "planning",
          "deployment",
        ]),
        requiresApproval: z.boolean().optional(),
      })
      .parse(raw);
    const task = backend.mission.createTask(parsed);
    if (!task.requiresApproval) {
      void backend.mission.runTask(task.id);
    }
    return backend.getState();
  });

  ipcMain.handle("onyx:runTask", async (_e, taskId) => {
    await backend.mission.runTask(z.string().parse(taskId));
    return backend.getState();
  });

  ipcMain.handle("onyx:pauseTask", (_e, taskId) => {
    backend.mission.pauseTask(z.string().parse(taskId));
    return backend.getState();
  });

  ipcMain.handle("onyx:cancelTask", (_e, taskId) => {
    backend.mission.cancelTask(z.string().parse(taskId));
    return backend.getState();
  });

  ipcMain.handle("onyx:approveTask", (_e, approvalId) => {
    backend.mission.approveTask(z.string().parse(approvalId));
    return backend.getState();
  });

  ipcMain.handle("onyx:rejectApproval", (_e, approvalId) => {
    backend.mission.rejectApproval(z.string().parse(approvalId));
    return backend.getState();
  });

  ipcMain.handle("onyx:createProject", (_e, raw) => {
    const parsed = z
      .object({
        name: z.string(),
        category: z.enum([
          "website",
          "web-app",
          "desktop-app",
          "mobile-app",
          "game",
          "document",
          "presentation",
          "design",
          "code-project",
          "image",
        ]),
        description: z.string(),
      })
      .parse(raw);
    backend.creator.createProject(parsed);
    return backend.getState();
  });

  ipcMain.handle("onyx:updateProjectFile", (_e, raw) => {
    const parsed = z
      .object({ projectId: z.string(), filePath: z.string(), content: z.string() })
      .parse(raw);
    backend.creator.updateFile(parsed.projectId, parsed.filePath, parsed.content);
    return backend.getState();
  });

  ipcMain.handle("onyx:generateProjectWithAi", async (_e, raw) => {
    const parsed = z.object({ projectId: z.string(), instruction: z.string() }).parse(raw);
    await backend.creator.generateWithAi(parsed.projectId, parsed.instruction);
    return backend.getState();
  });

  ipcMain.handle("onyx:runProjectChecks", (_e, projectId) => {
    const result = backend.creator.runChecks(z.string().parse(projectId));
    return { result, state: backend.getState() };
  });

  ipcMain.handle("onyx:restoreProjectSnapshot", (_e, raw) => {
    const parsed = z.object({ projectId: z.string(), snapshotId: z.string() }).parse(raw);
    backend.creator.restoreSnapshot(parsed.projectId, parsed.snapshotId);
    return backend.getState();
  });

  ipcMain.handle("onyx:exportProjectZip", async (_e, projectId) => {
    const id = z.string().parse(projectId);
    const proj = backend.creator.list(true).find((p) => p.id === id);
    if (!proj) throw new Error("Project not found.");
    const win = windows.getMainWindow();
    const saveRes = await dialog.showSaveDialog(win ?? undefined!, {
      defaultPath: `${proj.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "onyx-project"}.zip`,
      filters: [{ name: "ZIP Archive", extensions: ["zip"] }],
    });
    if (saveRes.canceled || !saveRes.filePath) return null;
    return backend.creator.exportZip(id, saveRes.filePath);
  });

  ipcMain.handle("onyx:deleteProject", (_e, projectId) => {
    backend.creator.softDelete(z.string().parse(projectId));
    return backend.getState();
  });

  ipcMain.handle("onyx:restoreDeletedProject", (_e, projectId) => {
    backend.creator.restoreDeleted(z.string().parse(projectId));
    return backend.getState();
  });

  ipcMain.handle("onyx:detectIntegrations", () => backend.integrations.detectAll());

  ipcMain.handle("onyx:toggleIntegration", (_e, raw) => {
    const parsed = z.object({ id: z.string(), enabled: z.boolean() }).parse(raw);
    return backend.integrations.toggleEnabled(parsed.id, parsed.enabled);
  });

  ipcMain.handle("onyx:launchIntegration", (_e, raw) => {
    const parsed = z.object({ id: z.string(), args: z.array(z.string()).optional() }).parse(raw);
    return backend.integrations.launchApp(parsed.id, parsed.args ?? []);
  });

  ipcMain.handle("onyx:togglePermission", (_e, raw) => {
    const parsed = z
      .object({
        key: z.enum([
          "screen",
          "input",
          "files",
          "clipboard",
          "browser",
          "microphone",
          "notifications",
        ]),
        enabled: z.boolean().optional(),
        requireConfirmation: z.boolean().optional(),
      })
      .parse(raw);
    backend.db.update((draft) => {
      const target = draft.permissions.find((p) => p.key === parsed.key);
      if (!target) return;
      if (parsed.enabled !== undefined) target.enabled = parsed.enabled;
      if (parsed.requireConfirmation !== undefined)
        target.requireConfirmation = parsed.requireConfirmation;
    });
    return backend.getState();
  });

  ipcMain.handle("onyx:systemMetrics", () => backend.systemMonitor.sample(backend.db.dataDir));

  ipcMain.handle("onyx:voiceStatus", () => backend.voice.getStatus());
  ipcMain.handle("onyx:voiceSpeak", (_e, text) => backend.voice.speak(z.string().parse(text)));
  ipcMain.handle("onyx:voiceStopSpeaking", () => backend.voice.stopSpeaking());
  ipcMain.handle("onyx:voiceSetMicActive", (_e, active) => {
    backend.voice.setMicActive(z.boolean().parse(active));
    return backend.voice.getStatus();
  });
  ipcMain.handle("onyx:voiceTranscribeWav", (_e, bytes) => {
    let audioBytes: Uint8Array;
    if (bytes instanceof Uint8Array) {
      audioBytes = bytes;
    } else if (bytes instanceof ArrayBuffer) {
      audioBytes = new Uint8Array(bytes);
    } else {
      throw new Error("Expected audio Uint8Array or ArrayBuffer.");
    }
    return backend.voice.transcribeWav(audioBytes);
  });
  ipcMain.handle("onyx:saveSttApiKey", (_e, raw) => {
    const parsed = z
      .object({
        target: z.enum(["openai-whisper", "gemini"]),
        apiKey: z.string(),
      })
      .parse(raw);
    return backend.saveSttApiKey(parsed.target, parsed.apiKey);
  });
  ipcMain.handle("onyx:deleteSttApiKey", async (_e, rawTarget) => {
    const target = z.enum(["openai-whisper", "gemini"]).parse(rawTarget);
    backend.deleteSttApiKey(target);
    return backend.voice.getStatus();
  });

  ipcMain.handle("onyx:listBackups", () => backend.backup.listBackups());
  ipcMain.handle("onyx:createBackup", (_e, label) =>
    backend.backup.createBackup(typeof label === "string" ? label : "manual"),
  );
  ipcMain.handle("onyx:restoreBackup", (_e, filePath) => {
    backend.backup.restoreBackup(z.string().parse(filePath));
    return backend.getState();
  });

  ipcMain.handle("onyx:checkUpdates", () => {
    const channel = backend.db.getSnapshot().settings.updates.channel;
    return updater.checkForUpdates(channel);
  });
  ipcMain.handle("onyx:getUpdateState", () => updater.getState());

  ipcMain.handle("onyx:openExternalUrl", async (_e, rawUrl) => {
    const url = z.string().url().parse(rawUrl);
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      throw new Error("Only HTTPS external URLs may be opened.");
    }
    await shell.openExternal(url);
    return true;
  });

  ipcMain.handle("onyx:copyClipboard", (_e, text) => {
    clipboard.writeText(z.string().parse(text));
    return true;
  });

  ipcMain.handle("onyx:emergencyStop", () => {
    backend.emergencyStop();
    return backend.getState();
  });

  ipcMain.handle("onyx:quitApp", () => {
    windows.quitApp();
  });
}
