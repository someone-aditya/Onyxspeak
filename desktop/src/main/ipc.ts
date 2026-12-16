import fs from "node:fs";
import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from "electron";
import { z } from "zod";
import type { OnyxBackend } from "../backend/onyx-backend";
import type { UpdateManager } from "./updater";

import {
  AgentPermissionModeSchema,
  AgentRoleSchema,
  AttachmentRefSchema,
  MemoryCategorySchema,
  ProviderIdSchema,
  RoutingPreferenceSchema,
  SettingsPatchSchema,
  TaskCategorySchema,
} from "./ipc-schemas";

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
  backend.core.events.on("agent:event", (ev) => {
    const win = windows.getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send("onyx:agentEvent", ev);
    }
  });

  const ecosystemChannels = [
    "computer:event",
    "research:event",
    "coding:event",
    "project:event",
    "output:exported",
    "learning:updated",
    "activity:updated",
  ] as const;

  for (const ch of ecosystemChannels) {
    backend.core.events.on(ch, (payload) => {
      const win = windows.getMainWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send("onyx:ecosystemEvent", { channel: ch, payload });
      }
    });
  }

  ipcMain.handle("onyx:getState", () => backend.getState());

  ipcMain.handle("onyx:updateSettings", (_e, rawPatch) => {
    const patch = SettingsPatchSchema.parse(rawPatch ?? {});
    const next = backend.updateSettings(patch as Record<string, unknown>);
    const bg = patch.background;
    if (bg) {
      if (typeof bg.launchAtStartup === "boolean") {
        try {
          app.setLoginItemSettings({ openAtLogin: bg.launchAtStartup });
        } catch {
          // Unsupported on non-packaged Linux
        }
      }
      if (typeof bg.showFloatingFace === "boolean") {
        windows.toggleFloatingFace(bg.showFloatingFace);
      }
      if (typeof bg.floatingAlwaysOnTop === "boolean") {
        windows.setFloatingAlwaysOnTop(bg.floatingAlwaysOnTop);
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

  ipcMain.handle("onyx:refreshAllModels", async () => {
    await backend.providers.refreshAllEnabledModels();
    return backend.getState();
  });

  ipcMain.handle("onyx:inspectModel", async (_e, raw) => {
    const parsed = z
      .object({ providerId: ProviderIdSchema, modelId: z.string().min(1) })
      .parse(raw);
    return backend.providers.inspectModel(parsed.providerId, parsed.modelId);
  });

  ipcMain.handle("onyx:deleteOllamaModel", async (_e, modelId) => {
    const id = z.string().min(1).parse(modelId);
    await backend.providers.deleteLocalOllamaModel(id);
    return backend.getState();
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

  ipcMain.handle("onyx:intelligencePreviewRoute", async (_e, raw) => {
    const parsed = z
      .object({
        prompt: z.string().default(""),
        taskCategory: TaskCategorySchema.optional(),
        routingPreference: RoutingPreferenceSchema.optional(),
        overrideProviderId: ProviderIdSchema.optional(),
        overrideModelId: z.string().optional(),
        includesLocalDocumentContext: z.boolean().optional(),
        probeLocal: z.boolean().optional(),
      })
      .parse(raw ?? {});
    return backend.intelligence.previewRoute(
      {
        messages: [{ role: "user", content: parsed.prompt }],
        ...(parsed.taskCategory ? { taskCategory: parsed.taskCategory } : {}),
        ...(parsed.routingPreference ? { routingPreference: parsed.routingPreference } : {}),
        ...(parsed.overrideProviderId ? { overrideProviderId: parsed.overrideProviderId } : {}),
        ...(parsed.overrideModelId ? { overrideModelId: parsed.overrideModelId } : {}),
        ...(parsed.includesLocalDocumentContext !== undefined
          ? { includesLocalDocumentContext: parsed.includesLocalDocumentContext }
          : {}),
      },
      Boolean(parsed.probeLocal),
    );
  });

  ipcMain.handle("onyx:intelligenceMetrics", () => backend.intelligence.getMetrics());
  ipcMain.handle("onyx:intelligenceHistory", (_e, limit) =>
    backend.intelligence.getRoutingHistory(typeof limit === "number" ? limit : 50),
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
        taskCategory: TaskCategorySchema.optional(),
        routingPreference: RoutingPreferenceSchema.optional(),
        overrideProviderId: ProviderIdSchema.optional(),
        overrideModelId: z.string().optional(),
        attachments: z.array(AttachmentRefSchema).max(16).optional(),
        useKnowledge: z.boolean().optional(),
      })
      .parse(raw);

    const result = await backend.sendChatMessage({
      conversationId: parsed.conversationId,
      prompt: parsed.prompt,
      ...(parsed.taskCategory ? { taskCategory: parsed.taskCategory } : {}),
      ...(parsed.routingPreference ? { routingPreference: parsed.routingPreference } : {}),
      ...(parsed.overrideProviderId ? { overrideProviderId: parsed.overrideProviderId } : {}),
      ...(parsed.overrideModelId ? { overrideModelId: parsed.overrideModelId } : {}),
      ...(parsed.attachments ? { attachments: parsed.attachments } : {}),
      ...(parsed.useKnowledge !== undefined ? { useKnowledge: parsed.useKnowledge } : {}),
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

  ipcMain.handle("onyx:memoryCreateRecord", (_e, raw) => {
    const parsed = z
      .object({
        content: z.string().min(1).max(2000),
        category: MemoryCategorySchema,
        approved: z.boolean().optional(),
        pinned: z.boolean().optional(),
        importance: z.number().int().min(1).max(5).optional(),
        projectId: z.string().nullable().optional(),
        tags: z.array(z.string()).optional(),
      })
      .parse(raw);
    backend.memoryEngine.createRecord(parsed);
    return backend.getState();
  });

  ipcMain.handle("onyx:memoryUpdateRecord", (_e, raw) => {
    const parsed = z
      .object({
        id: z.string().min(1),
        patch: z.object({
          content: z.string().min(1).max(2000).optional(),
          category: MemoryCategorySchema.optional(),
          approved: z.boolean().optional(),
          pinned: z.boolean().optional(),
          importance: z.number().int().min(1).max(5).optional(),
          tags: z.array(z.string()).optional(),
        }),
        reason: z.string().max(160).optional(),
      })
      .parse(raw);
    backend.memoryEngine.updateRecord(parsed.id, parsed.patch, parsed.reason);
    return backend.getState();
  });

  ipcMain.handle("onyx:memoryDeleteRecord", (_e, id) => {
    backend.memoryEngine.deleteRecord(z.string().min(1).parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:memoryExportJson", () => backend.memoryEngine.exportJson());

  ipcMain.handle("onyx:memoryImportJson", (_e, payload) => {
    const summary = backend.memoryEngine.importJson(payload);
    return { summary, state: backend.getState() };
  });

  ipcMain.handle("onyx:knowledgeImportDialog", async (_e, collectionOrFolder) => {
    const win = windows.getMainWindow();
    const picker = await dialog.showOpenDialog(win ?? undefined!, {
      properties: ["openFile", "multiSelections"],
      filters: [
        {
          name: "Documents & Code",
          extensions: [
            "txt",
            "md",
            "markdown",
            "pdf",
            "docx",
            "json",
            "csv",
            "ts",
            "tsx",
            "js",
            "jsx",
            "py",
            "rs",
            "go",
            "html",
            "css",
            "yaml",
            "yml",
            "sql",
            "log",
          ],
        },
      ],
    });
    if (picker.canceled) return backend.getState();
    for (const filePath of picker.filePaths) {
      await backend.knowledgeEngine.importFile(
        filePath,
        typeof collectionOrFolder === "string" && collectionOrFolder.trim()
          ? collectionOrFolder
          : "default",
      );
    }
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeImportFolderDialog", async (_e, collectionId) => {
    const win = windows.getMainWindow();
    const picker = await dialog.showOpenDialog(win ?? undefined!, {
      properties: ["openDirectory"],
      title: "Select Approved Folder to Index into Knowledge Library",
    });
    if (picker.canceled || !picker.filePaths[0]) {
      return { job: null, state: backend.getState() };
    }
    backend.agentPermissions.addApprovedFolder(picker.filePaths[0]);
    const job = await backend.knowledgeEngine.importApprovedFolder(
      picker.filePaths[0],
      typeof collectionId === "string" && collectionId.trim() ? collectionId : "default",
    );
    return { job, state: backend.getState() };
  });

  ipcMain.handle("onyx:knowledgeCreateNote", async (_e, raw) => {
    const parsed = z
      .object({ title: z.string(), content: z.string(), folder: z.string().optional() })
      .parse(raw);
    await backend.knowledgeEngine.createNote(parsed.title, parsed.content, parsed.folder);
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeDelete", (_e, id) => {
    backend.knowledgeEngine.deleteDocument(z.string().parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeSummarize", async (_e, id) => {
    await backend.knowledge.summarize(z.string().parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeCreateCollection", (_e, raw) => {
    const parsed = z
      .object({ name: z.string().min(1).max(80), description: z.string().max(240).optional() })
      .parse(raw);
    backend.knowledgeEngine.createCollection(parsed.name, parsed.description);
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeDeleteCollection", (_e, collectionId) => {
    backend.knowledgeEngine.deleteCollection(z.string().min(1).parse(collectionId));
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeReindexDoc", async (_e, id) => {
    await backend.knowledgeEngine.reindexDocument(z.string().min(1).parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:knowledgeAnswerQuestion", async (_e, raw) => {
    const parsed = z
      .object({
        question: z.string().min(1).max(2000),
        collectionId: z.string().nullable().optional(),
        documentId: z.string().nullable().optional(),
        maxCitations: z.number().int().min(1).max(10).optional(),
      })
      .parse(raw);
    return backend.knowledgeEngine.answerQuestion(parsed);
  });

  ipcMain.handle("onyx:knowledgeCompareDocs", async (_e, documentIds) => {
    const ids = z.array(z.string().min(1)).min(2).max(4).parse(documentIds);
    return backend.knowledgeEngine.compareDocuments(ids);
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

  ipcMain.handle("onyx:agentListDefinitions", () => backend.agentRuntime.listAgents());

  ipcMain.handle("onyx:agentStart", async (_e, raw) => {
    const parsed = z
      .object({
        agentId: AgentRoleSchema,
        goal: z.string().min(1).max(4000),
        waitForCompletion: z.boolean().optional(),
      })
      .parse(raw);
    const execution = await backend.agentRuntime.startExecution({
      agentId: parsed.agentId,
      goal: parsed.goal,
      waitForCompletion: parsed.waitForCompletion ?? false,
    });
    return { execution, state: backend.getState() };
  });

  ipcMain.handle("onyx:agentCancel", (_e, executionId) => {
    backend.agentRuntime.cancelExecution(z.string().min(1).parse(executionId));
    return backend.getState();
  });

  ipcMain.handle("onyx:agentApprove", async (_e, approvalId) => {
    await backend.agentRuntime.approveAndResume(z.string().min(1).parse(approvalId));
    return backend.getState();
  });

  ipcMain.handle("onyx:agentReject", (_e, approvalId) => {
    backend.agentRuntime.rejectApproval(z.string().min(1).parse(approvalId));
    return backend.getState();
  });

  ipcMain.handle("onyx:agentUpdatePolicy", (_e, raw) => {
    const parsed = z
      .object({
        mode: AgentPermissionModeSchema.optional(),
        allowedAppIds: z.array(z.string()).optional(),
        allowWebSearch: z.boolean().optional(),
        maxSteps: z.number().int().min(1).max(20).optional(),
        maxDurationMs: z.number().int().min(5000).max(600000).optional(),
        maxDelegationDepth: z.number().int().min(0).max(4).optional(),
      })
      .parse(raw ?? {});
    backend.agentPermissions.updatePolicy(parsed);
    return backend.getState();
  });

  ipcMain.handle("onyx:agentAddApprovedFolder", async () => {
    const win = windows.getMainWindow();
    const picker = await dialog.showOpenDialog(win ?? undefined!, {
      properties: ["openDirectory"],
      title: "Select Folder Approved for ONYX Agents",
    });
    if (!picker.canceled && picker.filePaths[0]) {
      backend.agentPermissions.addApprovedFolder(picker.filePaths[0]);
    }
    return backend.getState();
  });

  ipcMain.handle("onyx:agentRemoveApprovedFolder", (_e, folderPath) => {
    backend.agentPermissions.removeApprovedFolder(z.string().min(1).parse(folderPath));
    return backend.getState();
  });

  ipcMain.handle("onyx:toolList", () => backend.tools.listSummaries());

  ipcMain.handle("onyx:toolExecute", async (_e, raw) => {
    const parsed = z
      .object({
        toolName: z.string().min(1),
        input: z.record(z.string(), z.unknown()).optional(),
        directApproval: z.boolean().optional(),
      })
      .parse(raw);
    const result = await backend.tools.executeTool({
      toolName: parsed.toolName,
      input: parsed.input ?? {},
      directApproval: parsed.directApproval ?? false,
    });
    return { ...result, state: backend.getState() };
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

  // --- Alpha 8: Computer Operations, Vision & Workflows ---

  ipcMain.handle("onyx:computerGetEnvironment", () => backend.computerEngine.getEnvironment());

  ipcMain.handle("onyx:computerUpdatePermission", (_e, raw) => {
    const parsed = z
      .object({
        mode: AgentPermissionModeSchema.optional(),
        allowScreenCapture: z.boolean().optional(),
        allowCloudVision: z.boolean().optional(),
        allowApplicationLaunch: z.boolean().optional(),
        allowBrowserInspection: z.boolean().optional(),
        approvedApps: z.array(z.string()).optional(),
        approvedDirectories: z.array(z.string()).optional(),
      })
      .parse(raw ?? {});
    backend.computerEngine.updatePermission(parsed);
    return backend.getState();
  });

  ipcMain.handle("onyx:computerAddApprovedDirDialog", async () => {
    const win = windows.getMainWindow();
    const picker = await dialog.showOpenDialog(win ?? undefined!, {
      properties: ["openDirectory"],
      title: "Select Approved Directory for ONYX Computer Control",
    });
    if (!picker.canceled && picker.filePaths[0]) {
      backend.agentPermissions.addApprovedFolder(picker.filePaths[0]);
    }
    return backend.getState();
  });

  ipcMain.handle("onyx:computerDiscoverApps", () => {
    backend.applicationManager.discoverApplications();
    return backend.getState();
  });

  ipcMain.handle("onyx:computerApproveApp", (_e, raw) => {
    const parsed = z.object({ appId: z.string().min(1), approved: z.boolean() }).parse(raw);
    backend.applicationManager.approveApplication(parsed.appId, parsed.approved);
    return backend.getState();
  });

  ipcMain.handle("onyx:computerLaunchApp", (_e, raw) => {
    const parsed = z
      .object({
        appId: z.string().min(1),
        args: z.array(z.string()).optional(),
        approved: z.boolean().optional(),
      })
      .parse(raw);
    if (parsed.approved === false) {
      return {
        result: { ok: false, message: "Application launch rejected by user." },
        state: backend.getState(),
      };
    }
    const result = backend.applicationManager.launchApplication(parsed.appId, parsed.args ?? []);
    return { result, state: backend.getState() };
  });

  ipcMain.handle("onyx:computerInspectScreen", async (_e, raw) => {
    const parsed = z
      .object({ displayId: z.string().optional(), prompt: z.string().max(1000).optional() })
      .parse(raw ?? {});
    const observation = await backend.computerEngine.inspectScreen(parsed);
    return { observation, state: backend.getState() };
  });

  ipcMain.handle("onyx:computerInspectImageDialog", async (_e, prompt) => {
    const win = windows.getMainWindow();
    const picker = await dialog.showOpenDialog(win ?? undefined!, {
      properties: ["openFile"],
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }],
      title: "Select Image for ONYX Vision Inspection",
    });
    if (picker.canceled || !picker.filePaths[0]) return null;
    backend.agentPermissions.addApprovedFolder(picker.filePaths[0].replace(/[/\\][^/\\]+$/, ""));
    const observation = await backend.computerEngine.inspectImage({
      filePath: picker.filePaths[0],
      prompt: typeof prompt === "string" ? prompt : undefined,
    });
    return { observation, state: backend.getState() };
  });

  ipcMain.handle("onyx:computerInspectImage", async (_e, raw) => {
    const parsed = z
      .object({
        filePath: z.string().optional(),
        dataUrl: z.string().optional(),
        prompt: z.string().max(1000).optional(),
      })
      .parse(raw);
    const observation = await backend.computerEngine.inspectImage(parsed);
    return { observation, state: backend.getState() };
  });

  ipcMain.handle("onyx:computerInspectBrowser", async (_e, url) => {
    const result = await backend.computerEngine.inspectBrowserPage(z.string().url().parse(url));
    return { result, state: backend.getState() };
  });

  ipcMain.handle("onyx:computerOrganizeDir", (_e, raw) => {
    const parsed = z
      .object({ targetDir: z.string().min(1), dryRun: z.boolean().optional() })
      .parse(raw);
    const result = backend.computerEngine.organizeDirectoryByExtension(
      parsed.targetDir,
      parsed.dryRun ?? true,
    );
    return { result, state: backend.getState() };
  });

  ipcMain.handle("onyx:workflowCreate", (_e, raw) => {
    const parsed = z
      .object({
        name: z.string().min(1).max(120),
        objective: z.string().min(1).max(1000),
        description: z.string().max(600).optional(),
        operationMode: AgentPermissionModeSchema.optional(),
        steps: z
          .array(
            z.object({
              title: z.string().min(1),
              description: z.string().optional(),
              toolId: z.string().min(1),
              input: z.record(z.string(), z.unknown()).optional(),
              consequential: z.boolean().optional(),
            }),
          )
          .min(1),
      })
      .parse(raw);
    const workflow = backend.workflowEngine.createWorkflow(parsed);
    return { workflow, state: backend.getState() };
  });

  ipcMain.handle("onyx:workflowRun", async (_e, raw) => {
    const parsed = z
      .object({ workflowId: z.string().min(1), explicitApproval: z.boolean().optional() })
      .parse(raw);
    const workflow = await backend.workflowEngine.runWorkflow(
      parsed.workflowId,
      parsed.explicitApproval ?? false,
    );
    return { workflow, state: backend.getState() };
  });

  ipcMain.handle("onyx:workflowPause", (_e, id) => {
    backend.workflowEngine.pauseWorkflow(z.string().min(1).parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:workflowCancel", (_e, id) => {
    backend.workflowEngine.cancelWorkflow(z.string().min(1).parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:workflowDuplicate", (_e, id) => {
    backend.workflowEngine.duplicateWorkflow(z.string().min(1).parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:workflowDelete", (_e, id) => {
    backend.workflowEngine.deleteWorkflow(z.string().min(1).parse(id));
    return backend.getState();
  });

  // --- Alpha 9: Research, Coding Studio, Creator Expansion, Projects & Outputs ---

  ipcMain.handle("onyx:researchCreate", (_e, raw) => {
    const parsed = z
      .object({
        title: z.string().max(160).default(""),
        objective: z.string().min(1).max(2000),
        mode: z.enum(["quick", "deep", "comparative", "document", "project"]).optional(),
        depth: z.enum(["shallow", "standard", "deep"]).optional(),
        selectedCollectionIds: z.array(z.string()).optional(),
        sourceProjectId: z.string().nullable().optional(),
        useWebSearch: z.boolean().optional(),
        useKnowledge: z.boolean().optional(),
      })
      .parse(raw);
    const project = backend.researchEngine.createProject(parsed);
    return { project, state: backend.getState() };
  });

  ipcMain.handle("onyx:researchRun", async (_e, projectId) => {
    const project = await backend.researchEngine.runResearch(z.string().min(1).parse(projectId));
    return { project, state: backend.getState() };
  });

  ipcMain.handle("onyx:researchCancel", (_e, projectId) => {
    backend.researchEngine.cancelResearch(z.string().min(1).parse(projectId));
    return backend.getState();
  });

  ipcMain.handle("onyx:researchUpdateReport", (_e, raw) => {
    const parsed = z.object({ projectId: z.string().min(1), markdown: z.string() }).parse(raw);
    backend.researchEngine.updateReportMarkdown(parsed.projectId, parsed.markdown);
    return backend.getState();
  });

  ipcMain.handle("onyx:researchUpdateNotes", (_e, raw) => {
    const parsed = z.object({ projectId: z.string().min(1), notes: z.string() }).parse(raw);
    backend.researchEngine.updateNotes(parsed.projectId, parsed.notes);
    return backend.getState();
  });

  ipcMain.handle("onyx:researchDelete", (_e, projectId) => {
    backend.researchEngine.deleteProject(z.string().min(1).parse(projectId));
    return backend.getState();
  });

  ipcMain.handle("onyx:codingSelectRootDialog", async () => {
    const win = windows.getMainWindow();
    const picker = await dialog.showOpenDialog(win ?? undefined!, {
      properties: ["openDirectory"],
      title: "Select Coding Studio Workspace Folder",
    });
    if (picker.canceled || !picker.filePaths[0]) {
      return { selected: false, state: backend.getState() };
    }
    backend.codingStudio.setProjectRoot(picker.filePaths[0]);
    return { selected: true, state: backend.getState() };
  });

  ipcMain.handle("onyx:codingSetRoot", (_e, folderPath) => {
    backend.codingStudio.setProjectRoot(z.string().min(1).parse(folderPath));
    return backend.getState();
  });

  ipcMain.handle("onyx:codingGetTree", (_e, maxDepth) =>
    backend.codingStudio.getFileTree(typeof maxDepth === "number" ? maxDepth : 4),
  );

  ipcMain.handle("onyx:codingReadFile", (_e, relativePath) => {
    const file = backend.codingStudio.readFile(z.string().min(1).parse(relativePath));
    return { file, state: backend.getState() };
  });

  ipcMain.handle("onyx:codingSaveFile", (_e, raw) => {
    const parsed = z.object({ relativePath: z.string().min(1), content: z.string() }).parse(raw);
    const saved = backend.codingStudio.saveFile(parsed.relativePath, parsed.content);
    return { saved, state: backend.getState() };
  });

  ipcMain.handle("onyx:codingCloseFile", (_e, relativePath) => {
    backend.codingStudio.closeFile(z.string().min(1).parse(relativePath));
    return backend.getState();
  });

  ipcMain.handle("onyx:codingSearch", (_e, query) =>
    backend.codingStudio.searchFiles(z.string().min(1).parse(query)),
  );

  ipcMain.handle("onyx:codingExplainFile", async (_e, raw) => {
    const parsed = z
      .object({ relativePath: z.string().min(1), question: z.string().max(1000).default("") })
      .parse(raw);
    return backend.codingStudio.explainOrDebugFile(parsed);
  });

  ipcMain.handle("onyx:codingProposePatch", async (_e, raw) => {
    const parsed = z
      .object({ relativePath: z.string().min(1), instruction: z.string().min(1).max(2000) })
      .parse(raw);
    const patch = await backend.codingStudio.proposePatch(parsed);
    return { patch, state: backend.getState() };
  });

  ipcMain.handle("onyx:codingApprovePatch", (_e, patchId) => {
    const patch = backend.codingStudio.approvePatch(z.string().min(1).parse(patchId));
    return { patch, state: backend.getState() };
  });

  ipcMain.handle("onyx:codingRejectPatch", (_e, patchId) => {
    backend.codingStudio.rejectPatch(z.string().min(1).parse(patchId));
    return backend.getState();
  });

  ipcMain.handle("onyx:codingRevertPatch", (_e, patchId) => {
    const patch = backend.codingStudio.revertPatch(z.string().min(1).parse(patchId));
    return { patch, state: backend.getState() };
  });

  ipcMain.handle("onyx:codingDetectTests", () => backend.codingStudio.detectTestCommands());

  ipcMain.handle("onyx:codingRunTests", async (_e, raw) => {
    const parsed = z.object({ commandId: z.string().min(1), approved: z.boolean() }).parse(raw);
    const record = await backend.codingStudio.runApprovedTestCommand(
      parsed.commandId,
      parsed.approved,
    );
    return { record, state: backend.getState() };
  });

  ipcMain.handle("onyx:creatorGetCapabilities", async () => {
    const voice = await backend.voice.getStatus();
    return backend.creator.getMediaCapabilities(voice.ttsAvailable);
  });

  ipcMain.handle("onyx:projectCreate", (_e, raw) => {
    const parsed = z
      .object({
        name: z.string().min(1).max(120),
        type: z.enum(["software", "research", "content", "study", "personal", "automation"]),
        description: z.string().max(1000).optional(),
        goals: z.array(z.string()).optional(),
        linkedCollectionIds: z.array(z.string()).optional(),
        linkedCodingPath: z.string().nullable().optional(),
      })
      .parse(raw);
    const project = backend.projectEngine.createProject(parsed);
    return { project, state: backend.getState() };
  });

  ipcMain.handle("onyx:projectUpdate", (_e, raw) => {
    const parsed = z
      .object({
        projectId: z.string().min(1),
        patch: z.object({
          name: z.string().min(1).max(120).optional(),
          description: z.string().max(1000).optional(),
          goals: z.array(z.string()).optional(),
          status: z.enum(["active", "paused", "completed", "archived"]).optional(),
          notes: z.string().max(50_000).optional(),
          linkedCollectionIds: z.array(z.string()).optional(),
          linkedMemoryIds: z.array(z.string()).optional(),
          linkedCreatorProjectId: z.string().nullable().optional(),
          linkedResearchIds: z.array(z.string()).optional(),
          linkedWorkflowIds: z.array(z.string()).optional(),
          linkedCodingPath: z.string().nullable().optional(),
          associatedAgents: z.array(AgentRoleSchema).optional(),
        }),
      })
      .parse(raw);
    backend.projectEngine.updateProject(parsed.projectId, parsed.patch);
    return backend.getState();
  });

  ipcMain.handle("onyx:projectDelete", (_e, projectId) => {
    backend.projectEngine.deleteProject(z.string().min(1).parse(projectId));
    return backend.getState();
  });

  ipcMain.handle("onyx:projectAddTask", (_e, raw) => {
    const parsed = z
      .object({
        projectId: z.string().min(1),
        title: z.string().min(1).max(200),
        description: z.string().max(1000).optional(),
        priority: z.enum(["low", "medium", "high"]).optional(),
        assignedAgentId: AgentRoleSchema.nullable().optional(),
      })
      .parse(raw);
    backend.projectEngine.addTask(parsed.projectId, parsed);
    return backend.getState();
  });

  ipcMain.handle("onyx:projectUpdateTask", (_e, raw) => {
    const parsed = z
      .object({
        projectId: z.string().min(1),
        taskId: z.string().min(1),
        patch: z.object({
          title: z.string().optional(),
          description: z.string().optional(),
          status: z.enum(["todo", "in-progress", "done", "blocked"]).optional(),
          priority: z.enum(["low", "medium", "high"]).optional(),
        }),
      })
      .parse(raw);
    backend.projectEngine.updateTask(parsed.projectId, parsed.taskId, parsed.patch);
    return backend.getState();
  });

  ipcMain.handle("onyx:projectDeleteTask", (_e, raw) => {
    const parsed = z.object({ projectId: z.string().min(1), taskId: z.string().min(1) }).parse(raw);
    backend.projectEngine.deleteTask(parsed.projectId, parsed.taskId);
    return backend.getState();
  });

  ipcMain.handle("onyx:workspaceCreate", (_e, raw) => {
    const parsed = z
      .object({ name: z.string().min(1).max(80), description: z.string().optional() })
      .parse(raw);
    backend.projectEngine.createWorkspace(parsed);
    return backend.getState();
  });

  ipcMain.handle("onyx:workspaceSwitch", (_e, id) => {
    backend.projectEngine.switchWorkspace(z.string().min(1).parse(id));
    return backend.getState();
  });

  ipcMain.handle("onyx:workspaceUpdate", (_e, raw) => {
    const parsed = z
      .object({
        workspaceId: z.string().min(1),
        patch: z.object({
          name: z.string().min(1).max(80).optional(),
          description: z.string().max(1000).optional(),
          projectId: z.string().nullable().optional(),
          activeView: z
            .enum([
              "home",
              "assistant",
              "intelligence",
              "agents",
              "tools",
              "computer",
              "research",
              "coding",
              "projects",
              "outputs",
              "mission-control",
              "creator-studio",
              "knowledge-library",
              "memory",
              "integrations",
              "ai-models",
              "learning",
              "hardware",
              "activity",
              "health",
              "system-monitor",
              "settings",
            ])
            .optional(),
          linkedCollectionIds: z.array(z.string()).optional(),
          linkedMemoryIds: z.array(z.string()).optional(),
          codingRootPath: z.string().nullable().optional(),
        }),
      })
      .parse(raw);
    backend.projectEngine.updateWorkspace(parsed.workspaceId, parsed.patch);
    return backend.getState();
  });

  ipcMain.handle("onyx:outputExport", async (_e, raw) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(160),
        content: z.string(),
        format: z.enum(["txt", "md", "pdf", "docx", "csv", "json", "code"]),
        sourceType: z.enum(["research", "coding", "creator", "project", "assistant", "health"]),
        sourceId: z.string().nullable().optional(),
      })
      .parse(raw);
    const record = await backend.outputManager.exportOutput(parsed);
    return { record, state: backend.getState() };
  });

  ipcMain.handle("onyx:outputExportDialog", async (_e, raw) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(160),
        content: z.string(),
        format: z.enum(["txt", "md", "pdf", "docx", "csv", "json", "code"]),
        sourceType: z.enum(["research", "coding", "creator", "project", "assistant", "health"]),
        sourceId: z.string().nullable().optional(),
      })
      .parse(raw);
    const win = windows.getMainWindow();
    const picker = await dialog.showOpenDialog(win ?? undefined!, {
      properties: ["openDirectory", "createDirectory"],
      title: "Choose Export Folder",
    });
    if (picker.canceled || !picker.filePaths[0]) return null;
    backend.agentPermissions.addApprovedFolder(picker.filePaths[0]);
    const record = await backend.outputManager.exportOutput({
      ...parsed,
      destinationDir: picker.filePaths[0],
    });
    return { record, state: backend.getState() };
  });

  ipcMain.handle("onyx:outputDelete", (_e, outputId) => {
    backend.outputManager.deleteOutput(z.string().min(1).parse(outputId));
    return backend.getState();
  });

  // --- Alpha 10: Learning, Hardware Intelligence, Activity & Health ---

  ipcMain.handle("onyx:learningRecordFeedback", (_e, raw) => {
    const parsed = z
      .object({
        targetType: z.enum(["chat", "research", "coding", "agent", "creator"]),
        targetId: z.string().min(1),
        providerId: ProviderIdSchema.nullable().optional(),
        modelId: z.string().nullable().optional(),
        taskCategory: z
          .enum([
            "general",
            "reasoning",
            "coding",
            "research",
            "summarization",
            "document-analysis",
            "creative-writing",
            "productivity",
          ])
          .optional(),
        rating: z.enum(["positive", "negative"]),
        correctionNote: z.string().max(600).optional(),
        promptPreview: z.string().max(180).optional(),
        responsePreview: z.string().max(220).optional(),
      })
      .parse(raw);
    const record = backend.learningEngine.recordFeedback(parsed);
    return { record, insights: backend.learningEngine.getInsights(), state: backend.getState() };
  });

  ipcMain.handle("onyx:learningGetInsights", () => backend.learningEngine.getInsights());

  ipcMain.handle("onyx:learningUpdateSettings", (_e, raw) => {
    const parsed = z
      .object({
        adaptiveRoutingEnabled: z.boolean().optional(),
        collectMeasuredTelemetry: z.boolean().optional(),
      })
      .parse(raw ?? {});
    backend.learningEngine.updateSettings(parsed);
    return backend.getState();
  });

  ipcMain.handle("onyx:learningReset", () => {
    backend.learningEngine.resetLearningData();
    return backend.getState();
  });

  ipcMain.handle("onyx:hardwareInspect", async () => {
    const profile = await backend.hardwareIntelligence.inspectHardware();
    return { profile, state: backend.getState() };
  });

  ipcMain.handle("onyx:hardwareCompatibility", async (_e, forceRefresh) =>
    backend.hardwareIntelligence.listAllCompatibility(Boolean(forceRefresh)),
  );

  ipcMain.handle("onyx:activityList", () => backend.activityCenter.listActivities());

  ipcMain.handle("onyx:activityCancel", (_e, raw) => {
    const parsed = z
      .object({
        kind: z.enum(["agent-execution", "workflow", "research", "model-pull", "knowledge-index"]),
        id: z.string().min(1),
      })
      .parse(raw);
    const cancelled = backend.activityCenter.cancelActivity(parsed.kind, parsed.id);
    return { cancelled, items: backend.activityCenter.listActivities(), state: backend.getState() };
  });

  ipcMain.handle("onyx:healthRunChecks", () => backend.healthCenter.runChecks());

  ipcMain.handle("onyx:healthExportDiagnosticsDialog", async () => {
    const report = await backend.healthCenter.generateDiagnosticReport(app.getVersion());
    const win = windows.getMainWindow();
    const saveRes = await dialog.showSaveDialog(win ?? undefined!, {
      defaultPath: `onyx-diagnostics-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: "JSON Diagnostic Report", extensions: ["json"] }],
    });
    if (saveRes.canceled || !saveRes.filePath) {
      return { savedPath: null, report };
    }
    fs.writeFileSync(saveRes.filePath, JSON.stringify(report, null, 2), "utf-8");
    return { savedPath: saveRes.filePath, report };
  });

  ipcMain.handle("onyx:quitApp", () => {
    windows.quitApp();
  });
}
