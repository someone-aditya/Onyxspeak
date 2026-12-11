"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OnyxBackend = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const store_1 = require("../database/store");
const secrets_1 = require("../main/secrets");
const backup_1 = require("../services/backup");
const creator_studio_1 = require("../services/creator-studio");
const integrations_1 = require("../services/integrations");
const knowledge_library_1 = require("../services/knowledge-library");
const mission_control_1 = require("../services/mission-control");
const manager_1 = require("../services/providers/manager");
const system_monitor_1 = require("../services/system-monitor");
const voice_service_1 = require("../services/voice/voice-service");
class OnyxBackend {
    db;
    vault;
    providers;
    voice;
    knowledge;
    creator;
    mission;
    systemMonitor;
    integrations;
    backup;
    constructor(dataDir, encryptionBackend) {
        this.db = new store_1.LocalDatabase(dataDir);
        this.vault = new secrets_1.SecretVault(dataDir, encryptionBackend);
        this.providers = new manager_1.ProviderManager(this.db, this.vault);
        this.providers.syncKeyFlags();
        this.voice = new voice_service_1.VoiceService(this.db);
        this.knowledge = new knowledge_library_1.KnowledgeLibraryService(this.db, this.providers);
        this.creator = new creator_studio_1.CreatorStudioService(this.db, this.providers);
        this.mission = new mission_control_1.MissionControlService(this.db, this.providers, this.knowledge, this.creator);
        this.systemMonitor = new system_monitor_1.SystemMonitorService();
        this.integrations = new integrations_1.IntegrationsService(this.db);
        this.backup = new backup_1.BackupService(this.db);
    }
    getState() {
        const snap = this.db.getSnapshot();
        return {
            ...snap,
            vaultStatus: this.vault.getStatus(),
            cachedModels: this.providers.getCachedModels(),
        };
    }
    updateSettings(patch) {
        return this.db.update((draft) => {
            draft.settings = {
                ...draft.settings,
                ...patch,
                faceCustomization: {
                    ...draft.settings.faceCustomization,
                    ...(patch.faceCustomization ?? {}),
                },
                voice: {
                    ...draft.settings.voice,
                    ...(patch.voice ?? {}),
                },
                background: {
                    ...draft.settings.background,
                    ...(patch.background ?? {}),
                },
                shortcuts: {
                    ...draft.settings.shortcuts,
                    ...(patch.shortcuts ?? {}),
                },
                updates: {
                    ...draft.settings.updates,
                    ...(patch.updates ?? {}),
                },
            };
        });
    }
    resetSettings() {
        const defaults = (0, store_1.createDefaultSettings)();
        return this.db.update((draft) => {
            draft.settings = defaults;
        });
    }
    updateProviderConfig(providerId, patch) {
        return this.db.update((draft) => {
            const target = draft.providers[providerId];
            if (!target)
                return;
            if (typeof patch.enabled === "boolean")
                target.enabled = patch.enabled;
            if (typeof patch.endpoint === "string" && patch.endpoint.trim()) {
                target.endpoint = patch.endpoint.trim();
            }
            if (typeof patch.defaultModel === "string") {
                target.defaultModel = patch.defaultModel.trim();
            }
            target.hasApiKey = target.kind === "cloud" ? this.vault.hasKey(providerId) : false;
        });
    }
    saveProviderApiKey(providerId, apiKey) {
        const res = this.vault.setKey(providerId, apiKey);
        if (res.ok) {
            this.db.update((draft) => {
                draft.providers[providerId].hasApiKey = true;
                draft.providers[providerId].statusMessage =
                    "API key saved encrypted. Click Test Connection.";
            });
            this.db.appendAudit({
                actor: "ProviderManager",
                action: "save_api_key",
                target: providerId,
                approved: true,
                result: "success",
            });
        }
        return res;
    }
    deleteProviderApiKey(providerId) {
        this.vault.deleteKey(providerId);
        this.db.update((draft) => {
            draft.providers[providerId].hasApiKey = false;
            draft.providers[providerId].status = "unconfigured";
            draft.providers[providerId].statusMessage = "API key removed.";
        });
    }
    createConversation(title = "New conversation", projectId = null) {
        const now = new Date().toISOString();
        const conv = {
            id: node_crypto_1.default.randomUUID(),
            title: title.trim() || "New conversation",
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            projectId,
            messages: [],
        };
        this.db.update((draft) => {
            draft.conversations.unshift(conv);
        });
        return conv;
    }
    renameConversation(id, title) {
        this.db.update((draft) => {
            const c = draft.conversations.find((x) => x.id === id);
            if (c) {
                c.title = title.trim() || c.title;
                c.updatedAt = new Date().toISOString();
            }
        });
    }
    softDeleteConversation(id) {
        this.db.update((draft) => {
            const c = draft.conversations.find((x) => x.id === id);
            if (c)
                c.deletedAt = new Date().toISOString();
        });
    }
    restoreConversation(id) {
        this.db.update((draft) => {
            const c = draft.conversations.find((x) => x.id === id);
            if (c)
                c.deletedAt = null;
        });
    }
    purgeConversation(id) {
        this.db.update((draft) => {
            draft.conversations = draft.conversations.filter((x) => x.id !== id);
        });
    }
    async sendChatMessage(params) {
        const snap = this.db.getSnapshot();
        const conv = snap.conversations.find((c) => c.id === params.conversationId);
        if (!conv)
            throw new Error("Conversation not found.");
        const now = new Date().toISOString();
        const userMsgId = node_crypto_1.default.randomUUID();
        this.db.update((draft) => {
            const c = draft.conversations.find((x) => x.id === params.conversationId);
            if (!c)
                return;
            c.messages.push({
                id: userMsgId,
                role: "user",
                content: params.prompt,
                createdAt: now,
                ...(params.attachments ? { attachments: params.attachments } : {}),
            });
            if (c.messages.length === 1 && c.title === "New conversation") {
                c.title = params.prompt.slice(0, 48) || "Conversation";
            }
            c.updatedAt = now;
        });
        const memories = snap.settings.memoryEnabled && !snap.settings.privateMode
            ? snap.memories.filter((m) => m.approved).slice(0, 12)
            : [];
        const profile = snap.settings.profiles.find((p) => p.id === snap.settings.activeProfileId);
        const systemLines = [
            `You are ${profile?.assistantName || "ONYX"}, a voice-first personal AI desktop assistant (${profile?.personality || "balanced"} tone).`,
            "Be honest about what tools or actions have run. Never claim an unverified result.",
        ];
        if (memories.length > 0) {
            systemLines.push("Approved user memories:\n" +
                memories.map((m) => `- [${m.category}] ${m.content}`).join("\n"));
        }
        const updatedConv = this.db
            .getSnapshot()
            .conversations.find((c) => c.id === params.conversationId);
        const apiMessages = [
            { role: "system", content: systemLines.join("\n\n") },
            ...updatedConv.messages.map((m) => ({
                role: m.role,
                content: m.content,
                ...(m.attachments ? { attachments: m.attachments } : {}),
            })),
        ];
        try {
            const execResult = await this.providers.executeChat({
                messages: apiMessages,
                ...(params.overrideProviderId ? { overrideProviderId: params.overrideProviderId } : {}),
                ...(params.overrideModelId ? { overrideModelId: params.overrideModelId } : {}),
                ...(params.requiredCapabilities
                    ? { requiredCapabilities: params.requiredCapabilities }
                    : {}),
                onToken: (delta) => params.onToken(delta),
            });
            this.db.update((draft) => {
                const c = draft.conversations.find((x) => x.id === params.conversationId);
                if (!c)
                    return;
                c.messages.push({
                    id: node_crypto_1.default.randomUUID(),
                    role: "assistant",
                    content: execResult.fullText,
                    createdAt: new Date().toISOString(),
                    ...(execResult.route.providerId ? { providerId: execResult.route.providerId } : {}),
                    ...(execResult.route.modelId ? { modelId: execResult.route.modelId } : {}),
                    modeUsed: execResult.route.modeApplied,
                });
                c.updatedAt = new Date().toISOString();
            });
            return execResult;
        }
        catch (err) {
            const errorMessage = err instanceof Error ? err.message : "AI request failed.";
            this.db.update((draft) => {
                const c = draft.conversations.find((x) => x.id === params.conversationId);
                if (!c)
                    return;
                c.messages.push({
                    id: node_crypto_1.default.randomUUID(),
                    role: "assistant",
                    content: "",
                    error: errorMessage,
                    createdAt: new Date().toISOString(),
                });
                c.updatedAt = new Date().toISOString();
            });
            throw err;
        }
    }
    addMemory(content, category, approved = true) {
        const now = new Date().toISOString();
        const item = {
            id: node_crypto_1.default.randomUUID(),
            content: content.trim(),
            category,
            approved,
            createdAt: now,
            updatedAt: now,
        };
        this.db.update((draft) => {
            draft.memories.unshift(item);
        });
        return item;
    }
    updateMemory(id, patch) {
        this.db.update((draft) => {
            const m = draft.memories.find((x) => x.id === id);
            if (!m)
                return;
            if (patch.content !== undefined)
                m.content = patch.content.trim();
            if (patch.approved !== undefined)
                m.approved = patch.approved;
            if (patch.category !== undefined)
                m.category = patch.category;
            m.updatedAt = new Date().toISOString();
        });
    }
    deleteMemory(id) {
        this.db.update((draft) => {
            draft.memories = draft.memories.filter((x) => x.id !== id);
        });
    }
    createProject(name, category, description) {
        return this.creator.createProject({ name, category, description });
    }
    emergencyStop() {
        this.voice.stopSpeaking();
        this.mission.emergencyStopAll();
    }
}
exports.OnyxBackend = OnyxBackend;
