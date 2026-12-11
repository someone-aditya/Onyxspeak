"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerIpcHandlers = registerIpcHandlers;
const electron_1 = require("electron");
const zod_1 = require("zod");
const ProviderIdSchema = zod_1.z.enum(["gemini", "openrouter", "custom", "ollama", "lmstudio"]);
function registerIpcHandlers(backend, updater, windows) {
    electron_1.ipcMain.handle("onyx:getState", () => backend.getState());
    electron_1.ipcMain.handle("onyx:updateSettings", (_e, patch) => {
        const next = backend.updateSettings(patch ?? {});
        if (typeof patch?.background?.launchAtStartup === "boolean") {
            try {
                electron_1.app.setLoginItemSettings({ openAtLogin: patch.background.launchAtStartup });
            }
            catch {
                // Unsupported on non-packaged Linux
            }
        }
        if (typeof patch?.background?.showFloatingFace === "boolean") {
            windows.toggleFloatingFace(patch.background.showFloatingFace);
        }
        if (typeof patch?.background?.floatingAlwaysOnTop === "boolean") {
            windows.setFloatingAlwaysOnTop(patch.background.floatingAlwaysOnTop);
        }
        return next;
    });
    electron_1.ipcMain.handle("onyx:resetSettings", () => backend.resetSettings());
    electron_1.ipcMain.handle("onyx:updateProvider", (_e, raw) => {
        const parsed = zod_1.z
            .object({
            providerId: ProviderIdSchema,
            patch: zod_1.z.object({
                enabled: zod_1.z.boolean().optional(),
                endpoint: zod_1.z.string().optional(),
                defaultModel: zod_1.z.string().optional(),
            }),
        })
            .parse(raw);
        return backend.updateProviderConfig(parsed.providerId, parsed.patch);
    });
    electron_1.ipcMain.handle("onyx:saveApiKey", (_e, raw) => {
        const parsed = zod_1.z.object({ providerId: ProviderIdSchema, apiKey: zod_1.z.string() }).parse(raw);
        return backend.saveProviderApiKey(parsed.providerId, parsed.apiKey);
    });
    electron_1.ipcMain.handle("onyx:deleteApiKey", (_e, providerId) => {
        const id = ProviderIdSchema.parse(providerId);
        backend.deleteProviderApiKey(id);
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:testProvider", async (_e, providerId) => {
        const id = ProviderIdSchema.parse(providerId);
        return backend.providers.testProvider(id);
    });
    electron_1.ipcMain.handle("onyx:refreshModels", async (_e, providerId) => {
        const id = ProviderIdSchema.parse(providerId);
        return backend.providers.refreshModels(id);
    });
    electron_1.ipcMain.handle("onyx:probeLocalRuntimes", () => backend.providers.probeLocalRuntimes());
    electron_1.ipcMain.handle("onyx:createConversation", (_e, raw) => {
        const parsed = zod_1.z
            .object({ title: zod_1.z.string().optional(), projectId: zod_1.z.string().nullable().optional() })
            .parse(raw ?? {});
        return backend.createConversation(parsed.title, parsed.projectId ?? null);
    });
    electron_1.ipcMain.handle("onyx:renameConversation", (_e, raw) => {
        const parsed = zod_1.z.object({ id: zod_1.z.string(), title: zod_1.z.string() }).parse(raw);
        backend.renameConversation(parsed.id, parsed.title);
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:deleteConversation", (_e, id) => {
        backend.softDeleteConversation(zod_1.z.string().parse(id));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:restoreConversation", (_e, id) => {
        backend.restoreConversation(zod_1.z.string().parse(id));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:purgeConversation", (_e, id) => {
        backend.purgeConversation(zod_1.z.string().parse(id));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:sendChat", async (event, raw) => {
        const parsed = zod_1.z
            .object({
            conversationId: zod_1.z.string(),
            prompt: zod_1.z.string().min(1),
            overrideProviderId: ProviderIdSchema.optional(),
            overrideModelId: zod_1.z.string().optional(),
            attachments: zod_1.z.array(zod_1.z.any()).optional(),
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
    electron_1.ipcMain.handle("onyx:stopGeneration", (_e, requestId) => {
        if (typeof requestId === "string" && requestId) {
            return backend.providers.stopGeneration(requestId);
        }
        backend.providers.abortAll();
        return true;
    });
    electron_1.ipcMain.handle("onyx:addMemory", (_e, raw) => {
        const parsed = zod_1.z
            .object({
            content: zod_1.z.string().min(1),
            category: zod_1.z.enum(["preference", "project", "fact", "workflow"]),
            approved: zod_1.z.boolean().optional(),
        })
            .parse(raw);
        backend.addMemory(parsed.content, parsed.category, parsed.approved ?? true);
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:updateMemory", (_e, raw) => {
        const parsed = zod_1.z
            .object({
            id: zod_1.z.string(),
            patch: zod_1.z.object({
                content: zod_1.z.string().optional(),
                approved: zod_1.z.boolean().optional(),
                category: zod_1.z.enum(["preference", "project", "fact", "workflow"]).optional(),
            }),
        })
            .parse(raw);
        backend.updateMemory(parsed.id, parsed.patch);
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:deleteMemory", (_e, id) => {
        backend.deleteMemory(zod_1.z.string().parse(id));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:knowledgeImportDialog", async (_e, folder) => {
        const win = windows.getMainWindow();
        const picker = await electron_1.dialog.showOpenDialog(win ?? undefined, {
            properties: ["openFile", "multiSelections"],
            filters: [
                {
                    name: "Documents & Code",
                    extensions: ["txt", "md", "pdf", "json", "csv", "ts", "tsx", "js", "py"],
                },
            ],
        });
        if (picker.canceled)
            return backend.getState();
        for (const filePath of picker.filePaths) {
            backend.knowledge.importFromFile(filePath, typeof folder === "string" ? folder : "General");
        }
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:knowledgeCreateNote", (_e, raw) => {
        const parsed = zod_1.z
            .object({ title: zod_1.z.string(), content: zod_1.z.string(), folder: zod_1.z.string().optional() })
            .parse(raw);
        backend.knowledge.createNote(parsed.title, parsed.content, parsed.folder);
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:knowledgeDelete", (_e, id) => {
        backend.knowledge.delete(zod_1.z.string().parse(id));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:knowledgeSummarize", async (_e, id) => {
        await backend.knowledge.summarize(zod_1.z.string().parse(id));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:createTask", (_e, raw) => {
        const parsed = zod_1.z
            .object({
            title: zod_1.z.string(),
            prompt: zod_1.z.string(),
            agent: zod_1.z.enum([
                "research",
                "coding",
                "design",
                "testing",
                "file-management",
                "planning",
                "deployment",
            ]),
            requiresApproval: zod_1.z.boolean().optional(),
        })
            .parse(raw);
        const task = backend.mission.createTask(parsed);
        if (!task.requiresApproval) {
            void backend.mission.runTask(task.id);
        }
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:runTask", async (_e, taskId) => {
        await backend.mission.runTask(zod_1.z.string().parse(taskId));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:pauseTask", (_e, taskId) => {
        backend.mission.pauseTask(zod_1.z.string().parse(taskId));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:cancelTask", (_e, taskId) => {
        backend.mission.cancelTask(zod_1.z.string().parse(taskId));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:approveTask", (_e, approvalId) => {
        backend.mission.approveTask(zod_1.z.string().parse(approvalId));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:rejectApproval", (_e, approvalId) => {
        backend.mission.rejectApproval(zod_1.z.string().parse(approvalId));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:createProject", (_e, raw) => {
        const parsed = zod_1.z
            .object({
            name: zod_1.z.string(),
            category: zod_1.z.enum([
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
            description: zod_1.z.string(),
        })
            .parse(raw);
        backend.creator.createProject(parsed);
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:updateProjectFile", (_e, raw) => {
        const parsed = zod_1.z
            .object({ projectId: zod_1.z.string(), filePath: zod_1.z.string(), content: zod_1.z.string() })
            .parse(raw);
        backend.creator.updateFile(parsed.projectId, parsed.filePath, parsed.content);
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:generateProjectWithAi", async (_e, raw) => {
        const parsed = zod_1.z.object({ projectId: zod_1.z.string(), instruction: zod_1.z.string() }).parse(raw);
        await backend.creator.generateWithAi(parsed.projectId, parsed.instruction);
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:runProjectChecks", (_e, projectId) => {
        const result = backend.creator.runChecks(zod_1.z.string().parse(projectId));
        return { result, state: backend.getState() };
    });
    electron_1.ipcMain.handle("onyx:restoreProjectSnapshot", (_e, raw) => {
        const parsed = zod_1.z.object({ projectId: zod_1.z.string(), snapshotId: zod_1.z.string() }).parse(raw);
        backend.creator.restoreSnapshot(parsed.projectId, parsed.snapshotId);
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:exportProjectZip", async (_e, projectId) => {
        const id = zod_1.z.string().parse(projectId);
        const proj = backend.creator.list(true).find((p) => p.id === id);
        if (!proj)
            throw new Error("Project not found.");
        const win = windows.getMainWindow();
        const saveRes = await electron_1.dialog.showSaveDialog(win ?? undefined, {
            defaultPath: `${proj.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "onyx-project"}.zip`,
            filters: [{ name: "ZIP Archive", extensions: ["zip"] }],
        });
        if (saveRes.canceled || !saveRes.filePath)
            return null;
        return backend.creator.exportZip(id, saveRes.filePath);
    });
    electron_1.ipcMain.handle("onyx:deleteProject", (_e, projectId) => {
        backend.creator.softDelete(zod_1.z.string().parse(projectId));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:restoreDeletedProject", (_e, projectId) => {
        backend.creator.restoreDeleted(zod_1.z.string().parse(projectId));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:detectIntegrations", () => backend.integrations.detectAll());
    electron_1.ipcMain.handle("onyx:toggleIntegration", (_e, raw) => {
        const parsed = zod_1.z.object({ id: zod_1.z.string(), enabled: zod_1.z.boolean() }).parse(raw);
        return backend.integrations.toggleEnabled(parsed.id, parsed.enabled);
    });
    electron_1.ipcMain.handle("onyx:launchIntegration", (_e, raw) => {
        const parsed = zod_1.z.object({ id: zod_1.z.string(), args: zod_1.z.array(zod_1.z.string()).optional() }).parse(raw);
        return backend.integrations.launchApp(parsed.id, parsed.args ?? []);
    });
    electron_1.ipcMain.handle("onyx:togglePermission", (_e, raw) => {
        const parsed = zod_1.z
            .object({
            key: zod_1.z.enum([
                "screen",
                "input",
                "files",
                "clipboard",
                "browser",
                "microphone",
                "notifications",
            ]),
            enabled: zod_1.z.boolean().optional(),
            requireConfirmation: zod_1.z.boolean().optional(),
        })
            .parse(raw);
        return backend.db.update((draft) => {
            const target = draft.permissions.find((p) => p.key === parsed.key);
            if (!target)
                return;
            if (parsed.enabled !== undefined)
                target.enabled = parsed.enabled;
            if (parsed.requireConfirmation !== undefined)
                target.requireConfirmation = parsed.requireConfirmation;
        });
    });
    electron_1.ipcMain.handle("onyx:systemMetrics", () => backend.systemMonitor.sample(backend.db.dataDir));
    electron_1.ipcMain.handle("onyx:voiceStatus", () => backend.voice.getStatus());
    electron_1.ipcMain.handle("onyx:voiceSpeak", (_e, text) => backend.voice.speak(zod_1.z.string().parse(text)));
    electron_1.ipcMain.handle("onyx:voiceStopSpeaking", () => backend.voice.stopSpeaking());
    electron_1.ipcMain.handle("onyx:voiceSetMicActive", (_e, active) => {
        backend.voice.setMicActive(zod_1.z.boolean().parse(active));
        return backend.voice.getStatus();
    });
    electron_1.ipcMain.handle("onyx:voiceTranscribeWav", (_e, bytes) => {
        if (!(bytes instanceof Uint8Array))
            throw new Error("Expected audio Uint8Array.");
        return backend.voice.transcribeAudioBuffer(bytes);
    });
    electron_1.ipcMain.handle("onyx:listBackups", () => backend.backup.listBackups());
    electron_1.ipcMain.handle("onyx:createBackup", (_e, label) => backend.backup.createBackup(typeof label === "string" ? label : "manual"));
    electron_1.ipcMain.handle("onyx:restoreBackup", (_e, filePath) => {
        backend.backup.restoreBackup(zod_1.z.string().parse(filePath));
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:checkUpdates", () => {
        const channel = backend.db.getSnapshot().settings.updates.channel;
        return updater.checkForUpdates(channel);
    });
    electron_1.ipcMain.handle("onyx:getUpdateState", () => updater.getState());
    electron_1.ipcMain.handle("onyx:openExternalUrl", async (_e, rawUrl) => {
        const url = zod_1.z.string().url().parse(rawUrl);
        const parsed = new URL(url);
        if (parsed.protocol !== "https:") {
            throw new Error("Only HTTPS external URLs may be opened.");
        }
        await electron_1.shell.openExternal(url);
        return true;
    });
    electron_1.ipcMain.handle("onyx:copyClipboard", (_e, text) => {
        electron_1.clipboard.writeText(zod_1.z.string().parse(text));
        return true;
    });
    electron_1.ipcMain.handle("onyx:emergencyStop", () => {
        backend.emergencyStop();
        return backend.getState();
    });
    electron_1.ipcMain.handle("onyx:quitApp", () => {
        windows.quitApp();
    });
}
