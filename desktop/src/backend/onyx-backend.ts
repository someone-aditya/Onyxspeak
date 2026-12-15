import crypto from "node:crypto";
import {
  normalizeDesktopAppState,
  normalizeProviders,
  normalizeSettings,
} from "../../../shared/state-normalizer";
import type {
  AppSettings,
  CapabilityKey,
  Conversation,
  CreatorCategory,
  MemoryItem,
  ProviderConfig,
  ProviderId,
} from "../../../shared/types";
import { LocalDatabase, createDefaultSettings } from "../database/store";
import { SecretVault, type EncryptionBackend } from "../main/secrets";
import { BackupService } from "../services/backup";
import { CreatorStudioService } from "../services/creator-studio";
import { IntegrationsService } from "../services/integrations";
import { KnowledgeLibraryService } from "../services/knowledge-library";
import { MissionControlService } from "../services/mission-control";
import { ProviderManager } from "../services/providers/manager";
import { SystemMonitorService } from "../services/system-monitor";
import { VoiceService } from "../services/voice/voice-service";

export class OnyxBackend {
  readonly db: LocalDatabase;
  readonly vault: SecretVault;
  readonly providers: ProviderManager;
  readonly voice: VoiceService;
  readonly knowledge: KnowledgeLibraryService;
  readonly creator: CreatorStudioService;
  readonly mission: MissionControlService;
  readonly systemMonitor: SystemMonitorService;
  readonly integrations: IntegrationsService;
  readonly backup: BackupService;

  constructor(dataDir: string, encryptionBackend: EncryptionBackend) {
    this.db = new LocalDatabase(dataDir);
    this.vault = new SecretVault(dataDir, encryptionBackend);
    this.providers = new ProviderManager(this.db, this.vault);
    this.providers.syncKeyFlags();
    this.voice = new VoiceService(this.db, this.vault);
    this.knowledge = new KnowledgeLibraryService(this.db, this.providers);
    this.creator = new CreatorStudioService(this.db, this.providers);
    this.mission = new MissionControlService(this.db, this.providers, this.knowledge, this.creator);
    this.systemMonitor = new SystemMonitorService();
    this.integrations = new IntegrationsService(this.db);
    this.backup = new BackupService(this.db);
  }

  getState() {
    const snap = this.db.getSnapshot();
    return normalizeDesktopAppState({
      ...snap,
      vaultStatus: this.vault.getStatus(),
      cachedModels: this.providers.getCachedModels(),
    });
  }

  updateSettings(patch: Partial<AppSettings>) {
    const safePatch =
      patch && typeof patch === "object" && !Array.isArray(patch)
        ? patch
        : ({} as Partial<AppSettings>);
    this.db.update((draft) => {
      draft.providers = normalizeProviders(draft.providers);
      const merged = {
        ...draft.settings,
        ...safePatch,
        faceCustomization: {
          ...draft.settings.faceCustomization,
          ...(safePatch.faceCustomization && typeof safePatch.faceCustomization === "object"
            ? safePatch.faceCustomization
            : {}),
        },
        voice: {
          ...draft.settings.voice,
          ...(safePatch.voice && typeof safePatch.voice === "object" ? safePatch.voice : {}),
        },
        background: {
          ...draft.settings.background,
          ...(safePatch.background && typeof safePatch.background === "object"
            ? safePatch.background
            : {}),
        },
        shortcuts: {
          ...draft.settings.shortcuts,
          ...(safePatch.shortcuts && typeof safePatch.shortcuts === "object"
            ? safePatch.shortcuts
            : {}),
        },
        updates: {
          ...draft.settings.updates,
          ...(safePatch.updates && typeof safePatch.updates === "object" ? safePatch.updates : {}),
        },
      };
      draft.settings = normalizeSettings(merged, draft.providers);
    });
    return this.getState();
  }

  resetSettings() {
    const defaults = createDefaultSettings();
    this.db.update((draft) => {
      draft.settings = defaults;
    });
    return this.getState();
  }

  updateProviderConfig(providerId: ProviderId, patch: Partial<ProviderConfig>) {
    this.db.update((draft) => {
      draft.providers = normalizeProviders(draft.providers);
      const target = draft.providers[providerId];
      if (!target) return;
      if (typeof patch.enabled === "boolean") target.enabled = patch.enabled;
      if (typeof patch.endpoint === "string" && patch.endpoint.trim()) {
        target.endpoint = patch.endpoint.trim();
      }
      if (typeof patch.defaultModel === "string") {
        target.defaultModel = patch.defaultModel.trim();
      }
      target.hasApiKey = target.kind === "cloud" ? this.vault.hasKey(providerId) : false;
    });
    return this.getState();
  }

  saveProviderApiKey(providerId: ProviderId, apiKey: string) {
    const res = this.vault.setKey(providerId, apiKey);
    if (res.ok) {
      this.db.update((draft) => {
        draft.providers = normalizeProviders(draft.providers);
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

  deleteProviderApiKey(providerId: ProviderId) {
    this.vault.deleteKey(providerId);
    this.db.update((draft) => {
      draft.providers = normalizeProviders(draft.providers);
      draft.providers[providerId].hasApiKey = false;
      draft.providers[providerId].status = "unconfigured";
      draft.providers[providerId].statusMessage = "API key removed.";
    });
  }

  saveSttApiKey(target: "openai-whisper" | "gemini", apiKey: string) {
    const keyId = target === "gemini" ? "stt_gemini" : "stt_openai";
    const res = this.vault.setKey(keyId, apiKey);
    if (res.ok) {
      this.db.appendAudit({
        actor: "VoiceService",
        action: "save_stt_api_key",
        target,
        approved: true,
        result: "success",
      });
    }
    return res;
  }

  deleteSttApiKey(target: "openai-whisper" | "gemini") {
    const keyId = target === "gemini" ? "stt_gemini" : "stt_openai";
    this.vault.deleteKey(keyId);
    this.db.appendAudit({
      actor: "VoiceService",
      action: "delete_stt_api_key",
      target,
      approved: true,
      result: "success",
    });
  }

  createConversation(title = "New conversation", projectId: string | null = null): Conversation {
    const now = new Date().toISOString();
    const conv: Conversation = {
      id: crypto.randomUUID(),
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

  renameConversation(id: string, title: string): void {
    this.db.update((draft) => {
      const c = draft.conversations.find((x) => x.id === id);
      if (c) {
        c.title = title.trim() || c.title;
        c.updatedAt = new Date().toISOString();
      }
    });
  }

  softDeleteConversation(id: string): void {
    this.db.update((draft) => {
      const c = draft.conversations.find((x) => x.id === id);
      if (c) c.deletedAt = new Date().toISOString();
    });
  }

  restoreConversation(id: string): void {
    this.db.update((draft) => {
      const c = draft.conversations.find((x) => x.id === id);
      if (c) c.deletedAt = null;
    });
  }

  purgeConversation(id: string): void {
    this.db.update((draft) => {
      draft.conversations = draft.conversations.filter((x) => x.id !== id);
    });
  }

  async sendChatMessage(params: {
    conversationId: string;
    prompt: string;
    overrideProviderId?: ProviderId;
    overrideModelId?: string;
    attachments?: Conversation["messages"][number]["attachments"];
    requiredCapabilities?: CapabilityKey[];
    onToken: (delta: string) => void;
  }) {
    const snap = this.db.getSnapshot();
    const conv = snap.conversations.find((c) => c.id === params.conversationId);
    if (!conv) throw new Error("Conversation not found.");

    const now = new Date().toISOString();
    const userMsgId = crypto.randomUUID();

    this.db.update((draft) => {
      const c = draft.conversations.find((x) => x.id === params.conversationId);
      if (!c) return;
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

    const memories =
      snap.settings.memoryEnabled && !snap.settings.privateMode
        ? snap.memories.filter((m) => m.approved).slice(0, 12)
        : [];
    const profile = snap.settings.profiles.find((p) => p.id === snap.settings.activeProfileId);

    const systemLines = [
      `You are ${profile?.assistantName || "ONYX"}, a voice-first personal AI desktop assistant (${profile?.personality || "balanced"} tone).`,
      "Be honest about what tools or actions have run. Never claim an unverified result.",
    ];
    if (memories.length > 0) {
      systemLines.push(
        "Approved user memories:\n" +
          memories.map((m) => `- [${m.category}] ${m.content}`).join("\n"),
      );
    }

    const updatedConv = this.db
      .getSnapshot()
      .conversations.find((c) => c.id === params.conversationId)!;
    const apiMessages = [
      { role: "system" as const, content: systemLines.join("\n\n") },
      ...updatedConv.messages.map((m) => ({
        role: m.role,
        content: m.content,
        ...(m.attachments ? { attachments: m.attachments } : {}),
      })),
    ];

    let partialText = "";
    try {
      const execResult = await this.providers.executeChat({
        messages: apiMessages,
        ...(params.overrideProviderId ? { overrideProviderId: params.overrideProviderId } : {}),
        ...(params.overrideModelId ? { overrideModelId: params.overrideModelId } : {}),
        ...(params.requiredCapabilities
          ? { requiredCapabilities: params.requiredCapabilities }
          : {}),
        onToken: (delta) => {
          partialText += delta;
          params.onToken(delta);
        },
      });

      this.db.update((draft) => {
        const c = draft.conversations.find((x) => x.id === params.conversationId);
        if (!c) return;
        c.messages.push({
          id: crypto.randomUUID(),
          role: "assistant",
          content: execResult.fullText,
          createdAt: new Date().toISOString(),
          ...(execResult.route.providerId ? { providerId: execResult.route.providerId } : {}),
          ...(execResult.route.modelId ? { modelId: execResult.route.modelId } : {}),
          modeUsed: execResult.route.modeApplied,
        });
        c.updatedAt = new Date().toISOString();
      });

      return { ...execResult, stopped: false };
    } catch (err) {
      const isAbort =
        err instanceof Error && (err.name === "AbortError" || /\baborted\b/i.test(err.message));

      if (isAbort) {
        if (partialText.trim().length > 0) {
          this.db.update((draft) => {
            const c = draft.conversations.find((x) => x.id === params.conversationId);
            if (!c) return;
            c.messages.push({
              id: crypto.randomUUID(),
              role: "assistant",
              content: `${partialText.trimEnd()}\n\n[Stopped by user]`,
              createdAt: new Date().toISOString(),
              modeUsed: snap.settings.operatingMode,
            });
            c.updatedAt = new Date().toISOString();
          });
        }
        return {
          requestId: "stopped",
          route: {
            allowed: true,
            reason: "Response stopped by user.",
            providerId: null,
            modelId: null,
            modeApplied: snap.settings.operatingMode,
          },
          fullText: partialText,
          stopped: true,
        };
      }

      const errorMessage = err instanceof Error ? err.message : "AI request failed.";
      this.db.update((draft) => {
        const c = draft.conversations.find((x) => x.id === params.conversationId);
        if (!c) return;
        c.messages.push({
          id: crypto.randomUUID(),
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

  addMemory(content: string, category: MemoryItem["category"], approved = true): MemoryItem {
    const now = new Date().toISOString();
    const item: MemoryItem = {
      id: crypto.randomUUID(),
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

  updateMemory(
    id: string,
    patch: Partial<Pick<MemoryItem, "content" | "approved" | "category">>,
  ): void {
    this.db.update((draft) => {
      const m = draft.memories.find((x) => x.id === id);
      if (!m) return;
      if (patch.content !== undefined) m.content = patch.content.trim();
      if (patch.approved !== undefined) m.approved = patch.approved;
      if (patch.category !== undefined) m.category = patch.category;
      m.updatedAt = new Date().toISOString();
    });
  }

  deleteMemory(id: string): void {
    this.db.update((draft) => {
      draft.memories = draft.memories.filter((x) => x.id !== id);
    });
  }

  createProject(name: string, category: CreatorCategory, description: string) {
    return this.creator.createProject({ name, category, description });
  }

  emergencyStop() {
    this.providers.abortAll();
    this.voice.stopSpeaking();
    this.voice.setMicActive(false);
    this.mission.emergencyStopAll();
  }
}
