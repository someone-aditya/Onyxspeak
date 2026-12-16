import { z } from "zod";

export const ProviderIdSchema = z.enum(["gemini", "openrouter", "custom", "ollama", "lmstudio"]);

export const TaskCategorySchema = z.enum([
  "auto",
  "general",
  "reasoning",
  "coding",
  "research",
  "summarization",
  "document-analysis",
  "creative-writing",
  "productivity",
]);

export const RoutingPreferenceSchema = z.enum([
  "local-first",
  "cloud-first",
  "balanced",
  "privacy-first",
  "performance-first",
  "manual",
]);

export const AgentRoleSchema = z.enum([
  "general",
  "research",
  "coding",
  "document",
  "productivity",
  "computer-operations",
]);

export const AgentPermissionModeSchema = z.enum(["observe", "assist", "execute"]);

export const MemoryCategorySchema = z.enum([
  "user-preference",
  "project-memory",
  "important-instruction",
  "frequent-info",
  "workflow-preference",
  "explicit-fact",
  "preference",
  "project",
  "fact",
  "workflow",
]);

export const AttachmentRefSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(260),
  mimeType: z.string().min(1).max(160),
  sizeBytes: z
    .number()
    .int()
    .min(0)
    .max(50 * 1024 * 1024),
  textExcerpt: z.string().max(100_000).optional(),
  dataUrl: z.string().max(20_000_000).optional(),
});

export const SettingsPatchSchema = z
  .object({
    onboardingCompleted: z.boolean().optional(),
    activeProfileId: z.string().min(1).max(128).optional(),
    operatingMode: z.enum(["online", "offline", "auto"]).optional(),
    autoAllowLocalFallback: z.boolean().optional(),
    activeProviderId: ProviderIdSchema.optional(),
    activeModelId: z.string().max(260).optional(),
    favoriteModelKeys: z.array(z.string().max(300)).max(200).optional(),
    routing: z
      .object({
        preference: RoutingPreferenceSchema.optional(),
        autoRoute: z.boolean().optional(),
        allowCloudFallback: z.boolean().optional(),
        allowCloudForLocalDocs: z.boolean().optional(),
        preferFasterModel: z.boolean().optional(),
        privacySensitiveCategories: z.array(z.string().max(64)).max(20).optional(),
      })
      .strict()
      .optional(),
    taskModelAssignments: z
      .record(
        z.string().max(64),
        z.object({
          providerId: ProviderIdSchema,
          modelId: z.string().min(1).max(260),
        }),
      )
      .optional(),
    memoryEnabled: z.boolean().optional(),
    privateMode: z.boolean().optional(),
    themeAccent: z.enum(["cyan", "violet", "silver"]).optional(),
    faceCustomization: z
      .object({
        accentColor: z.string().max(32).optional(),
        style: z.enum(["neural-mesh", "minimal-orb", "cyber-prism", "halo-ring"]).optional(),
        expressionIntensity: z.number().min(0).max(2).optional(),
        eyeMotionResponsiveness: z.number().min(0).max(2).optional(),
        particleDensity: z.enum(["low", "medium", "high"]).optional(),
        animationSpeed: z.number().min(0.1).max(3).optional(),
      })
      .strict()
      .optional(),
    voice: z
      .object({
        sttProvider: z.enum(["windows-speech", "openai-whisper"]).optional(),
        sttEndpoint: z.string().max(500).optional(),
        sttModel: z.string().max(160).optional(),
        sttLanguage: z.string().max(32).optional(),
        ttsEnabled: z.boolean().optional(),
        ttsVoice: z.string().max(200).optional(),
        ttsRate: z.number().min(-10).max(10).optional(),
        ttsVolume: z.number().min(0).max(100).optional(),
        autoSpeakResponses: z.boolean().optional(),
        pushToTalk: z.boolean().optional(),
        bargeInEnabled: z.boolean().optional(),
        wakeWordEnabled: z.boolean().optional(),
        wakeWordPhrase: z.string().max(64).optional(),
        selectedMicDeviceId: z.string().max(260).nullable().optional(),
      })
      .strict()
      .optional(),
    background: z
      .object({
        launchAtStartup: z.boolean().optional(),
        minimizeToTray: z.boolean().optional(),
        closeToTray: z.boolean().optional(),
        showFloatingFace: z.boolean().optional(),
        floatingAlwaysOnTop: z.boolean().optional(),
        notificationsEnabled: z.boolean().optional(),
      })
      .strict()
      .optional(),
    shortcuts: z
      .object({
        toggleWindow: z.string().max(64).optional(),
        toggleVoice: z.string().max(64).optional(),
        emergencyStop: z.string().max(64).optional(),
      })
      .strict()
      .optional(),
    updates: z
      .object({
        channel: z.enum(["stable", "beta"]).optional(),
        autoCheck: z.boolean().optional(),
        dismissedVersion: z.string().max(64).nullable().optional(),
      })
      .strict()
      .optional(),
    developerMode: z.boolean().optional(),
  })
  .strict();
