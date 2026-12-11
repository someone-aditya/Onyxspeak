import { contextBridge, ipcRenderer } from "electron";

const onyxDesktopBridge = {
  getState: () => ipcRenderer.invoke("onyx:getState"),
  updateSettings: (patch: unknown) => ipcRenderer.invoke("onyx:updateSettings", patch),
  resetSettings: () => ipcRenderer.invoke("onyx:resetSettings"),
  updateProvider: (providerId: string, patch: unknown) =>
    ipcRenderer.invoke("onyx:updateProvider", { providerId, patch }),
  saveApiKey: (providerId: string, apiKey: string) =>
    ipcRenderer.invoke("onyx:saveApiKey", { providerId, apiKey }),
  deleteApiKey: (providerId: string) => ipcRenderer.invoke("onyx:deleteApiKey", providerId),
  testProvider: (providerId: string) => ipcRenderer.invoke("onyx:testProvider", providerId),
  refreshModels: (providerId: string) => ipcRenderer.invoke("onyx:refreshModels", providerId),
  probeLocalRuntimes: () => ipcRenderer.invoke("onyx:probeLocalRuntimes"),
  getOllamaCatalog: () => ipcRenderer.invoke("onyx:getOllamaCatalog"),
  getDiskSpace: () => ipcRenderer.invoke("onyx:getDiskSpace"),
  pullOllamaModel: (modelId: string) => ipcRenderer.invoke("onyx:pullOllamaModel", modelId),
  cancelOllamaPull: (modelId: string) => ipcRenderer.invoke("onyx:cancelOllamaPull", modelId),
  onOllamaPullProgress: (cb: (progress: unknown) => void) => {
    const handler = (_e: unknown, data: unknown) => cb(data);
    ipcRenderer.on("onyx:ollamaPullProgress", handler);
    return () => ipcRenderer.removeListener("onyx:ollamaPullProgress", handler);
  },
  createConversation: (title?: string, projectId?: string | null) =>
    ipcRenderer.invoke("onyx:createConversation", { title, projectId }),
  renameConversation: (id: string, title: string) =>
    ipcRenderer.invoke("onyx:renameConversation", { id, title }),
  deleteConversation: (id: string) => ipcRenderer.invoke("onyx:deleteConversation", id),
  restoreConversation: (id: string) => ipcRenderer.invoke("onyx:restoreConversation", id),
  purgeConversation: (id: string) => ipcRenderer.invoke("onyx:purgeConversation", id),
  sendChat: (payload: unknown) => ipcRenderer.invoke("onyx:sendChat", payload),
  onChatToken: (cb: (data: { conversationId: string; delta: string }) => void) => {
    const handler = (_e: unknown, data: { conversationId: string; delta: string }) => cb(data);
    ipcRenderer.on("onyx:chatToken", handler);
    return () => ipcRenderer.removeListener("onyx:chatToken", handler);
  },
  stopGeneration: (requestId?: string) => ipcRenderer.invoke("onyx:stopGeneration", requestId),
  addMemory: (content: string, category: string, approved = true) =>
    ipcRenderer.invoke("onyx:addMemory", { content, category, approved }),
  updateMemory: (id: string, patch: unknown) =>
    ipcRenderer.invoke("onyx:updateMemory", { id, patch }),
  deleteMemory: (id: string) => ipcRenderer.invoke("onyx:deleteMemory", id),
  knowledgeImportDialog: (folder?: string) =>
    ipcRenderer.invoke("onyx:knowledgeImportDialog", folder),
  knowledgeCreateNote: (title: string, content: string, folder?: string) =>
    ipcRenderer.invoke("onyx:knowledgeCreateNote", { title, content, folder }),
  knowledgeDelete: (id: string) => ipcRenderer.invoke("onyx:knowledgeDelete", id),
  knowledgeSummarize: (id: string) => ipcRenderer.invoke("onyx:knowledgeSummarize", id),
  createTask: (payload: unknown) => ipcRenderer.invoke("onyx:createTask", payload),
  runTask: (taskId: string) => ipcRenderer.invoke("onyx:runTask", taskId),
  pauseTask: (taskId: string) => ipcRenderer.invoke("onyx:pauseTask", taskId),
  cancelTask: (taskId: string) => ipcRenderer.invoke("onyx:cancelTask", taskId),
  approveTask: (approvalId: string) => ipcRenderer.invoke("onyx:approveTask", approvalId),
  rejectApproval: (approvalId: string) => ipcRenderer.invoke("onyx:rejectApproval", approvalId),
  createProject: (name: string, category: string, description: string) =>
    ipcRenderer.invoke("onyx:createProject", { name, category, description }),
  updateProjectFile: (projectId: string, filePath: string, content: string) =>
    ipcRenderer.invoke("onyx:updateProjectFile", { projectId, filePath, content }),
  generateProjectWithAi: (projectId: string, instruction: string) =>
    ipcRenderer.invoke("onyx:generateProjectWithAi", { projectId, instruction }),
  runProjectChecks: (projectId: string) => ipcRenderer.invoke("onyx:runProjectChecks", projectId),
  restoreProjectSnapshot: (projectId: string, snapshotId: string) =>
    ipcRenderer.invoke("onyx:restoreProjectSnapshot", { projectId, snapshotId }),
  exportProjectZip: (projectId: string) => ipcRenderer.invoke("onyx:exportProjectZip", projectId),
  deleteProject: (projectId: string) => ipcRenderer.invoke("onyx:deleteProject", projectId),
  restoreDeletedProject: (projectId: string) =>
    ipcRenderer.invoke("onyx:restoreDeletedProject", projectId),
  detectIntegrations: () => ipcRenderer.invoke("onyx:detectIntegrations"),
  toggleIntegration: (id: string, enabled: boolean) =>
    ipcRenderer.invoke("onyx:toggleIntegration", { id, enabled }),
  launchIntegration: (id: string, args?: string[]) =>
    ipcRenderer.invoke("onyx:launchIntegration", { id, args }),
  togglePermission: (key: string, enabled?: boolean, requireConfirmation?: boolean) =>
    ipcRenderer.invoke("onyx:togglePermission", { key, enabled, requireConfirmation }),
  systemMetrics: () => ipcRenderer.invoke("onyx:systemMetrics"),
  voiceStatus: () => ipcRenderer.invoke("onyx:voiceStatus"),
  voiceSpeak: (text: string) => ipcRenderer.invoke("onyx:voiceSpeak", text),
  voiceStopSpeaking: () => ipcRenderer.invoke("onyx:voiceStopSpeaking"),
  voiceSetMicActive: (active: boolean) => ipcRenderer.invoke("onyx:voiceSetMicActive", active),
  voiceTranscribeWav: (bytes: Uint8Array) => ipcRenderer.invoke("onyx:voiceTranscribeWav", bytes),
  listBackups: () => ipcRenderer.invoke("onyx:listBackups"),
  createBackup: (label?: string) => ipcRenderer.invoke("onyx:createBackup", label),
  restoreBackup: (filePath: string) => ipcRenderer.invoke("onyx:restoreBackup", filePath),
  checkUpdates: () => ipcRenderer.invoke("onyx:checkUpdates"),
  getUpdateState: () => ipcRenderer.invoke("onyx:getUpdateState"),
  openExternalUrl: (url: string) => ipcRenderer.invoke("onyx:openExternalUrl", url),
  copyClipboard: (text: string) => ipcRenderer.invoke("onyx:copyClipboard", text),
  emergencyStop: () => ipcRenderer.invoke("onyx:emergencyStop"),
  quitApp: () => ipcRenderer.invoke("onyx:quitApp"),
};

export type OnyxDesktopBridge = typeof onyxDesktopBridge;

contextBridge.exposeInMainWorld("onyxDesktop", onyxDesktopBridge);
