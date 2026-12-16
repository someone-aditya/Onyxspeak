import type {
  AttachmentRef,
  ModelInfo,
  ProviderConfig,
  ProviderId,
  UsageMetrics,
} from "../../../../shared/types";

export interface ProviderChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
  attachments?: AttachmentRef[];
}

export interface StreamChatOptions {
  config: ProviderConfig;
  apiKey: string | null;
  modelId: string;
  messages: ProviderChatMessage[];
  signal: AbortSignal;
  onToken: (delta: string) => void;
}

export interface StreamChatResult {
  fullText: string;
  modelId: string;
  providerId: ProviderId;
  usage?: UsageMetrics;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  models: ModelInfo[];
  latencyMs: number;
}

export interface AiProviderAdapter {
  readonly id: ProviderId;
  listModels(config: ProviderConfig, apiKey: string | null): Promise<ModelInfo[]>;
  testConnection(config: ProviderConfig, apiKey: string | null): Promise<ConnectionTestResult>;
  streamChat(options: StreamChatOptions): Promise<StreamChatResult>;
}
