import { contextBridge, ipcRenderer } from "electron";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertValidStatePayload<T>(raw: T): T {
  if (!isRecord(raw) || !isRecord(raw["settings"]) || !isRecord(raw["providers"])) {
    throw new Error("ONYX IPC returned an incomplete desktop state payload.");
  }
  if (!isRecord(raw["cachedModels"])) {
    (raw as Record<string, unknown>)["cachedModels"] = {};
  }
  if (!isRecord(raw["vaultStatus"])) {
    (raw as Record<string, unknown>)["vaultStatus"] = {
      encryptionAvailable: false,
      backendName: "OS Keyring",
    };
  }
  return raw;
}

function assertValidLocalRuntimesPayload<T>(raw: T): T {
  if (!isRecord(raw) || !isRecord(raw["ollama"]) || !isRecord(raw["lmstudio"])) {
    throw new Error("ONYX IPC returned an incomplete local runtime diagnostic payload.");
  }
  return raw;
}

async function invokeState(channel: string, arg?: unknown) {
  const res =
    arg === undefined ? await ipcRenderer.invoke(channel) : await ipcRenderer.invoke(channel, arg);
  return assertValidStatePayload(res);
}

const onyxDesktopBridge = {
  getState: () => invokeState("onyx:getState"),
  updateSettings: (patch: unknown) => invokeState("onyx:updateSettings", patch),
  resetSettings: () => invokeState("onyx:resetSettings"),
  updateProvider: (providerId: string, patch: unknown) =>
    invokeState("onyx:updateProvider", { providerId, patch }),
  saveApiKey: (providerId: string, apiKey: string) =>
    ipcRenderer.invoke("onyx:saveApiKey", { providerId, apiKey }),
  deleteApiKey: (providerId: string) => invokeState("onyx:deleteApiKey", providerId),
  testProvider: (providerId: string) => ipcRenderer.invoke("onyx:testProvider", providerId),
  refreshModels: (providerId: string) => ipcRenderer.invoke("onyx:refreshModels", providerId),
  probeLocalRuntimes: async () =>
    assertValidLocalRuntimesPayload(await ipcRenderer.invoke("onyx:probeLocalRuntimes")),
  getOllamaCatalog: () => ipcRenderer.invoke("onyx:getOllamaCatalog"),
  getDiskSpace: () => ipcRenderer.invoke("onyx:getDiskSpace"),
  pullOllamaModel: (modelId: string) => invokeState("onyx:pullOllamaModel", modelId),
  cancelOllamaPull: (modelId: string) => ipcRenderer.invoke("onyx:cancelOllamaPull", modelId),
  onOllamaPullProgress: (cb: (progress: unknown) => void) => {
    const handler = (_e: unknown, data: unknown) => cb(data);
    ipcRenderer.on("onyx:ollamaPullProgress", handler);
    return () => ipcRenderer.removeListener("onyx:ollamaPullProgress", handler);
  },
  createConversation: (title?: string, projectId?: string | null) =>
    ipcRenderer.invoke("onyx:createConversation", { title, projectId }),
  renameConversation: (id: string, title: string) =>
    invokeState("onyx:renameConversation", { id, title }),
  deleteConversation: (id: string) => invokeState("onyx:deleteConversation", id),
  restoreConversation: (id: string) => invokeState("onyx:restoreConversation", id),
  purgeConversation: (id: string) => invokeState("onyx:purgeConversation", id),
  sendChat: async (payload: unknown) => {
    const res = await ipcRenderer.invoke("onyx:sendChat", payload);
    if (isRecord(res) && "state" in res) {
      assertValidStatePayload(res["state"]);
    }
    return res;
  },
  onChatToken: (cb: (data: { conversationId: string; delta: string }) => void) => {
    const handler = (_e: unknown, data: { conversationId: string; delta: string }) => cb(data);
    ipcRenderer.on("onyx:chatToken", handler);
    return () => ipcRenderer.removeListener("onyx:chatToken", handler);
  },
  stopGeneration: (requestId?: string) => ipcRenderer.invoke("onyx:stopGeneration", requestId),
  addMemory: (content: string, category: string, approved = true) =>
    invokeState("onyx:addMemory", { content, category, approved }),
  updateMemory: (id: string, patch: unknown) => invokeState("onyx:updateMemory", { id, patch }),
  deleteMemory: (id: string) => invokeState("onyx:deleteMemory", id),
  knowledgeImportDialog: (folder?: string) => invokeState("onyx:knowledgeImportDialog", folder),
  knowledgeCreateNote: (title: string, content: string, folder?: string) =>
    invokeState("onyx:knowledgeCreateNote", { title, content, folder }),
  knowledgeDelete: (id: string) => invokeState("onyx:knowledgeDelete", id),
  knowledgeSummarize: (id: string) => invokeState("onyx:knowledgeSummarize", id),
  createTask: (payload: unknown) => invokeState("onyx:createTask", payload),
  runTask: (taskId: string) => invokeState("onyx:runTask", taskId),
  pauseTask: (taskId: string) => invokeState("onyx:pauseTask", taskId),
  cancelTask: (taskId: string) => invokeState("onyx:cancelTask", taskId),
  approveTask: (approvalId: string) => invokeState("onyx:approveTask", approvalId),
  rejectApproval: (approvalId: string) => invokeState("onyx:rejectApproval", approvalId),
  createProject: (name: string, category: string, description: string) =>
    invokeState("onyx:createProject", { name, category, description }),
  updateProjectFile: (projectId: string, filePath: string, content: string) =>
    invokeState("onyx:updateProjectFile", { projectId, filePath, content }),
  generateProjectWithAi: (projectId: string, instruction: string) =>
    invokeState("onyx:generateProjectWithAi", { projectId, instruction }),
  runProjectChecks: async (projectId: string) => {
    const res = await ipcRenderer.invoke("onyx:runProjectChecks", projectId);
    if (isRecord(res) && "state" in res) {
      assertValidStatePayload(res["state"]);
    }
    return res;
  },
  restoreProjectSnapshot: (projectId: string, snapshotId: string) =>
    invokeState("onyx:restoreProjectSnapshot", { projectId, snapshotId }),
  exportProjectZip: (projectId: string) => ipcRenderer.invoke("onyx:exportProjectZip", projectId),
  deleteProject: (projectId: string) => invokeState("onyx:deleteProject", projectId),
  restoreDeletedProject: (projectId: string) =>
    invokeState("onyx:restoreDeletedProject", projectId),
  detectIntegrations: () => ipcRenderer.invoke("onyx:detectIntegrations"),
  toggleIntegration: (id: string, enabled: boolean) =>
    ipcRenderer.invoke("onyx:toggleIntegration", { id, enabled }),
  launchIntegration: (id: string, args?: string[]) =>
    ipcRenderer.invoke("onyx:launchIntegration", { id, args }),
  togglePermission: (key: string, enabled?: boolean, requireConfirmation?: boolean) =>
    invokeState("onyx:togglePermission", { key, enabled, requireConfirmation }),
  systemMetrics: () => ipcRenderer.invoke("onyx:systemMetrics"),
  voiceStatus: () => ipcRenderer.invoke("onyx:voiceStatus"),
  voiceSpeak: (text: string) => ipcRenderer.invoke("onyx:voiceSpeak", text),
  voiceStopSpeaking: () => ipcRenderer.invoke("onyx:voiceStopSpeaking"),
  voiceSetMicActive: (active: boolean) => ipcRenderer.invoke("onyx:voiceSetMicActive", active),
  voiceTranscribeWav: (bytes: Uint8Array) =>
    ipcRenderer.invoke("onyx:voiceTranscribeWav", bytes) as Promise<{
      ok: boolean;
      text: string;
      engine: string;
      mode: "local" | "cloud";
      error?: string;
    }>,
  saveSttApiKey: (target: "openai-whisper" | "gemini", apiKey: string) =>
    ipcRenderer.invoke("onyx:saveSttApiKey", { target, apiKey }) as Promise<{
      ok: boolean;
      error?: string;
    }>,
  deleteSttApiKey: (target: "openai-whisper" | "gemini") =>
    ipcRenderer.invoke("onyx:deleteSttApiKey", target),
  listBackups: () => ipcRenderer.invoke("onyx:listBackups"),
  createBackup: (label?: string) => ipcRenderer.invoke("onyx:createBackup", label),
  restoreBackup: (filePath: string) => invokeState("onyx:restoreBackup", filePath),
  checkUpdates: () => ipcRenderer.invoke("onyx:checkUpdates"),
  getUpdateState: () => ipcRenderer.invoke("onyx:getUpdateState"),
  openExternalUrl: (url: string) => ipcRenderer.invoke("onyx:openExternalUrl", url),
  copyClipboard: (text: string) => ipcRenderer.invoke("onyx:copyClipboard", text),
  emergencyStop: () => invokeState("onyx:emergencyStop"),
  quitApp: () => ipcRenderer.invoke("onyx:quitApp"),
};

export type OnyxDesktopBridge = typeof onyxDesktopBridge;

contextBridge.exposeInMainWorld("onyxDesktop", onyxDesktopBridge);
