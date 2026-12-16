import crypto from "node:crypto";

export interface OnyxEventPayloadMap {
  "core:module-registered": { id: string; name: string; version: string };
  "core:module-status": { id: string; status: "ready" | "degraded" | "error"; detail?: string };
  "intelligence:routed": {
    requestId: string;
    taskCategory: string;
    routingPreference: string;
    providerId: string | null;
    modelId: string | null;
    allowed: boolean;
    reason: string;
  };
  "intelligence:completed": {
    requestId: string;
    providerId: string;
    modelId: string;
    latencyMs: number;
    success: boolean;
    fallbackUsed: boolean;
  };
  "agent:event": {
    executionId: string;
    agentRole: string;
    type: string;
    message: string;
    timestamp: string;
  };
  "tool:executed": {
    toolId: string;
    executionId?: string;
    success: boolean;
    durationMs: number;
  };
  "memory:changed": {
    action: "create" | "update" | "delete" | "import";
    memoryId?: string;
    count?: number;
  };
  "knowledge:indexed": {
    documentId: string;
    title: string;
    chunksCount: number;
    status: string;
  };
  "computer:event": {
    type: string;
    message: string;
    workflowId?: string;
  };
  "research:event": {
    type: string;
    projectId: string;
    title?: string;
    sources?: number;
    error?: string;
  };
  "coding:event": {
    type: string;
    relativePath?: string;
    message: string;
  };
  "project:event": {
    type: string;
    projectId: string;
    message: string;
  };
  "output:exported": {
    outputId: string;
    format: string;
    title: string;
  };
  "learning:updated": {
    type: "metric" | "feedback" | "reset";
    providerId?: string | null;
    modelId?: string | null;
  };
  "activity:updated": {
    kind: string;
    id: string;
    status: string;
  };
}

export type OnyxEventName = keyof OnyxEventPayloadMap;

export interface OnyxEventEnvelope<K extends OnyxEventName = OnyxEventName> {
  id: string;
  event: K;
  timestamp: string;
  payload: OnyxEventPayloadMap[K];
}

type Listener<K extends OnyxEventName> = (envelope: OnyxEventEnvelope<K>) => void;

export class OnyxEventBus {
  private readonly listeners = new Map<OnyxEventName, Set<Listener<OnyxEventName>>>();
  private readonly recent: OnyxEventEnvelope[] = [];
  private readonly maxHistory: number;

  constructor(maxHistory = 250) {
    this.maxHistory = maxHistory;
  }

  on<K extends OnyxEventName>(event: K, listener: Listener<K>): () => void {
    let bucket = this.listeners.get(event);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(event, bucket);
    }
    const wrapped = listener as Listener<OnyxEventName>;
    bucket.add(wrapped);
    return () => {
      bucket?.delete(wrapped);
    };
  }

  emit<K extends OnyxEventName>(event: K, payload: OnyxEventPayloadMap[K]): OnyxEventEnvelope<K> {
    const envelope: OnyxEventEnvelope<K> = {
      id: crypto.randomUUID(),
      event,
      timestamp: new Date().toISOString(),
      payload,
    };
    this.recent.unshift(envelope);
    if (this.recent.length > this.maxHistory) {
      this.recent.length = this.maxHistory;
    }
    const bucket = this.listeners.get(event);
    if (bucket) {
      for (const fn of bucket) {
        try {
          fn(envelope);
        } catch {
          // Never allow subscriber errors to crash core event bus
        }
      }
    }
    return envelope;
  }

  getRecent(limit = 50): OnyxEventEnvelope[] {
    return this.recent.slice(0, Math.max(1, limit));
  }
}
