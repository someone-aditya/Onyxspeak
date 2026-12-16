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
  refreshAllModels: () => invokeState("onyx:refreshAllModels"),
  inspectModel: (providerId: string, modelId: string) =>
    ipcRenderer.invoke("onyx:inspectModel", { providerId, modelId }),
  deleteOllamaModel: (modelId: string) => invokeState("onyx:deleteOllamaModel", modelId),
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
  intelligencePreviewRoute: (payload: unknown) =>
    ipcRenderer.invoke("onyx:intelligencePreviewRoute", payload),
  intelligenceMetrics: () => ipcRenderer.invoke("onyx:intelligenceMetrics"),
  intelligenceHistory: (limit?: number) => ipcRenderer.invoke("onyx:intelligenceHistory", limit),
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
  memoryCreateRecord: (payload: unknown) => invokeState("onyx:memoryCreateRecord", payload),
  memoryUpdateRecord: (id: string, patch: unknown, reason?: string) =>
    invokeState("onyx:memoryUpdateRecord", { id, patch, reason }),
  memoryDeleteRecord: (id: string) => invokeState("onyx:memoryDeleteRecord", id),
  memoryExportJson: () => ipcRenderer.invoke("onyx:memoryExportJson"),
  memoryImportJson: async (payload: unknown) => {
    const res = await ipcRenderer.invoke("onyx:memoryImportJson", payload);
    if (isRecord(res) && "state" in res) {
      assertValidStatePayload(res["state"]);
    }
    return res;
  },
  knowledgeImportDialog: (folder?: string) => invokeState("onyx:knowledgeImportDialog", folder),
  knowledgeImportFolderDialog: async (collectionId?: string) => {
    const res = await ipcRenderer.invoke("onyx:knowledgeImportFolderDialog", collectionId);
    if (isRecord(res) && "state" in res) {
      assertValidStatePayload(res["state"]);
    }
    return res;
  },
  knowledgeCreateNote: (title: string, content: string, folder?: string) =>
    invokeState("onyx:knowledgeCreateNote", { title, content, folder }),
  knowledgeDelete: (id: string) => invokeState("onyx:knowledgeDelete", id),
  knowledgeSummarize: (id: string) => invokeState("onyx:knowledgeSummarize", id),
  knowledgeCreateCollection: (name: string, description?: string) =>
    invokeState("onyx:knowledgeCreateCollection", { name, description }),
  knowledgeDeleteCollection: (collectionId: string) =>
    invokeState("onyx:knowledgeDeleteCollection", collectionId),
  knowledgeReindexDoc: (id: string) => invokeState("onyx:knowledgeReindexDoc", id),
  knowledgeAnswerQuestion: (payload: {
    question: string;
    collectionId?: string | null;
    documentId?: string | null;
    maxCitations?: number;
  }) => ipcRenderer.invoke("onyx:knowledgeAnswerQuestion", payload),
  knowledgeCompareDocs: (documentIds: string[]) =>
    ipcRenderer.invoke("onyx:knowledgeCompareDocs", documentIds),
  createTask: (payload: unknown) => invokeState("onyx:createTask", payload),
  runTask: (taskId: string) => invokeState("onyx:runTask", taskId),
  pauseTask: (taskId: string) => invokeState("onyx:pauseTask", taskId),
  cancelTask: (taskId: string) => invokeState("onyx:cancelTask", taskId),
  approveTask: (approvalId: string) => invokeState("onyx:approveTask", approvalId),
  rejectApproval: (approvalId: string) => invokeState("onyx:rejectApproval", approvalId),
  agentListDefinitions: () => ipcRenderer.invoke("onyx:agentListDefinitions"),
  agentStart: async (payload: { agentId: string; goal: string; waitForCompletion?: boolean }) => {
    const res = await ipcRenderer.invoke("onyx:agentStart", payload);
    if (isRecord(res) && "state" in res) {
      assertValidStatePayload(res["state"]);
    }
    return res;
  },
  agentCancel: (executionId: string) => invokeState("onyx:agentCancel", executionId),
  agentApprove: (approvalId: string) => invokeState("onyx:agentApprove", approvalId),
  agentReject: (approvalId: string) => invokeState("onyx:agentReject", approvalId),
  agentUpdatePolicy: (patch: unknown) => invokeState("onyx:agentUpdatePolicy", patch),
  agentAddApprovedFolder: () => invokeState("onyx:agentAddApprovedFolder"),
  agentRemoveApprovedFolder: (folderPath: string) =>
    invokeState("onyx:agentRemoveApprovedFolder", folderPath),
  toolList: () => ipcRenderer.invoke("onyx:toolList"),
  toolExecute: async (payload: {
    toolName: string;
    input?: Record<string, unknown>;
    directApproval?: boolean;
  }) => {
    const res = await ipcRenderer.invoke("onyx:toolExecute", payload);
    if (isRecord(res) && "state" in res) {
      assertValidStatePayload(res["state"]);
    }
    return res;
  },
  onAgentEvent: (cb: (event: unknown) => void) => {
    const handler = (_e: unknown, data: unknown) => cb(data);
    ipcRenderer.on("onyx:agentEvent", handler);
    return () => ipcRenderer.removeListener("onyx:agentEvent", handler);
  },
  onEcosystemEvent: (cb: (event: { channel: string; payload: unknown }) => void) => {
    const handler = (_e: unknown, data: { channel: string; payload: unknown }) => cb(data);
    ipcRenderer.on("onyx:ecosystemEvent", handler);
    return () => ipcRenderer.removeListener("onyx:ecosystemEvent", handler);
  },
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
  // Alpha 8
  computerGetEnvironment: () => ipcRenderer.invoke("onyx:computerGetEnvironment"),
  computerUpdatePermission: (patch: unknown) => invokeState("onyx:computerUpdatePermission", patch),
  computerAddApprovedDirDialog: () => invokeState("onyx:computerAddApprovedDirDialog"),
  computerDiscoverApps: () => invokeState("onyx:computerDiscoverApps"),
  computerApproveApp: (appId: string, approved: boolean) =>
    invokeState("onyx:computerApproveApp", { appId, approved }),
  computerLaunchApp: async (appId: string, args?: string[], approved = true) => {
    const res = await ipcRenderer.invoke("onyx:computerLaunchApp", { appId, args, approved });
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  computerInspectScreen: async (payload?: { displayId?: string; prompt?: string }) => {
    const res = await ipcRenderer.invoke("onyx:computerInspectScreen", payload ?? {});
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  computerInspectImageDialog: async (prompt?: string) => {
    const res = await ipcRenderer.invoke("onyx:computerInspectImageDialog", prompt);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  computerInspectImage: async (payload: {
    filePath?: string;
    dataUrl?: string;
    prompt?: string;
  }) => {
    const res = await ipcRenderer.invoke("onyx:computerInspectImage", payload);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  computerInspectBrowser: async (url: string) => {
    const res = await ipcRenderer.invoke("onyx:computerInspectBrowser", url);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  computerOrganizeDir: async (targetDir: string, dryRun = true) => {
    const res = await ipcRenderer.invoke("onyx:computerOrganizeDir", { targetDir, dryRun });
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  workflowCreate: async (payload: unknown) => {
    const res = await ipcRenderer.invoke("onyx:workflowCreate", payload);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  workflowRun: async (workflowId: string, explicitApproval = false) => {
    const res = await ipcRenderer.invoke("onyx:workflowRun", { workflowId, explicitApproval });
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  workflowPause: (workflowId: string) => invokeState("onyx:workflowPause", workflowId),
  workflowCancel: (workflowId: string) => invokeState("onyx:workflowCancel", workflowId),
  workflowDuplicate: (workflowId: string) => invokeState("onyx:workflowDuplicate", workflowId),
  workflowDelete: (workflowId: string) => invokeState("onyx:workflowDelete", workflowId),
  // Alpha 9
  researchCreate: async (payload: unknown) => {
    const res = await ipcRenderer.invoke("onyx:researchCreate", payload);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  researchRun: async (projectId: string) => {
    const res = await ipcRenderer.invoke("onyx:researchRun", projectId);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  researchCancel: (projectId: string) => invokeState("onyx:researchCancel", projectId),
  researchUpdateReport: (projectId: string, markdown: string) =>
    invokeState("onyx:researchUpdateReport", { projectId, markdown }),
  researchUpdateNotes: (projectId: string, notes: string) =>
    invokeState("onyx:researchUpdateNotes", { projectId, notes }),
  researchDelete: (projectId: string) => invokeState("onyx:researchDelete", projectId),
  codingSelectRootDialog: async () => {
    const res = await ipcRenderer.invoke("onyx:codingSelectRootDialog");
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  codingSetRoot: (folderPath: string) => invokeState("onyx:codingSetRoot", folderPath),
  codingGetTree: (maxDepth?: number) => ipcRenderer.invoke("onyx:codingGetTree", maxDepth),
  codingReadFile: async (relativePath: string) => {
    const res = await ipcRenderer.invoke("onyx:codingReadFile", relativePath);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  codingSaveFile: async (relativePath: string, content: string) => {
    const res = await ipcRenderer.invoke("onyx:codingSaveFile", { relativePath, content });
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  codingCloseFile: (relativePath: string) => invokeState("onyx:codingCloseFile", relativePath),
  codingSearch: (query: string) => ipcRenderer.invoke("onyx:codingSearch", query),
  codingExplainFile: (relativePath: string, question: string) =>
    ipcRenderer.invoke("onyx:codingExplainFile", { relativePath, question }),
  codingProposePatch: async (relativePath: string, instruction: string) => {
    const res = await ipcRenderer.invoke("onyx:codingProposePatch", { relativePath, instruction });
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  codingApprovePatch: async (patchId: string) => {
    const res = await ipcRenderer.invoke("onyx:codingApprovePatch", patchId);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  codingRejectPatch: (patchId: string) => invokeState("onyx:codingRejectPatch", patchId),
  codingRevertPatch: async (patchId: string) => {
    const res = await ipcRenderer.invoke("onyx:codingRevertPatch", patchId);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  codingDetectTests: () => ipcRenderer.invoke("onyx:codingDetectTests"),
  codingRunTests: async (commandId: string, approved: boolean) => {
    const res = await ipcRenderer.invoke("onyx:codingRunTests", { commandId, approved });
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  creatorGetCapabilities: () => ipcRenderer.invoke("onyx:creatorGetCapabilities"),
  projectCreate: async (payload: unknown) => {
    const res = await ipcRenderer.invoke("onyx:projectCreate", payload);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  projectUpdate: (projectId: string, patch: unknown) =>
    invokeState("onyx:projectUpdate", { projectId, patch }),
  projectDelete: (projectId: string) => invokeState("onyx:projectDelete", projectId),
  projectAddTask: (payload: unknown) => invokeState("onyx:projectAddTask", payload),
  projectUpdateTask: (projectId: string, taskId: string, patch: unknown) =>
    invokeState("onyx:projectUpdateTask", { projectId, taskId, patch }),
  projectDeleteTask: (projectId: string, taskId: string) =>
    invokeState("onyx:projectDeleteTask", { projectId, taskId }),
  workspaceCreate: (name: string, description?: string) =>
    invokeState("onyx:workspaceCreate", { name, description }),
  workspaceSwitch: (workspaceId: string) => invokeState("onyx:workspaceSwitch", workspaceId),
  workspaceUpdate: (workspaceId: string, patch: unknown) =>
    invokeState("onyx:workspaceUpdate", { workspaceId, patch }),
  outputExport: async (payload: unknown) => {
    const res = await ipcRenderer.invoke("onyx:outputExport", payload);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  outputExportDialog: async (payload: unknown) => {
    const res = await ipcRenderer.invoke("onyx:outputExportDialog", payload);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  outputDelete: (outputId: string) => invokeState("onyx:outputDelete", outputId),
  // Alpha 10
  learningRecordFeedback: async (payload: unknown) => {
    const res = await ipcRenderer.invoke("onyx:learningRecordFeedback", payload);
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  learningGetInsights: () => ipcRenderer.invoke("onyx:learningGetInsights"),
  learningUpdateSettings: (patch: unknown) => invokeState("onyx:learningUpdateSettings", patch),
  learningReset: () => invokeState("onyx:learningReset"),
  hardwareInspect: async () => {
    const res = await ipcRenderer.invoke("onyx:hardwareInspect");
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  hardwareCompatibility: (forceRefresh = false) =>
    ipcRenderer.invoke("onyx:hardwareCompatibility", forceRefresh),
  activityList: () => ipcRenderer.invoke("onyx:activityList"),
  activityCancel: async (kind: string, id: string) => {
    const res = await ipcRenderer.invoke("onyx:activityCancel", { kind, id });
    if (isRecord(res) && "state" in res) assertValidStatePayload(res["state"]);
    return res;
  },
  healthRunChecks: () => ipcRenderer.invoke("onyx:healthRunChecks"),
  healthExportDiagnosticsDialog: () => ipcRenderer.invoke("onyx:healthExportDiagnosticsDialog"),
  quitApp: () => ipcRenderer.invoke("onyx:quitApp"),
};

export type OnyxDesktopBridge = typeof onyxDesktopBridge;

contextBridge.exposeInMainWorld("onyxDesktop", onyxDesktopBridge);
