import crypto from "node:crypto";
import {
  createDefaultAgentPolicy,
  createDefaultCodingWorkspace,
  createDefaultComputerPermission,
  createDefaultIntelligenceMetrics,
  createDefaultKnowledgeCollection,
  createDefaultLearningSettings,
  createDefaultWorkspace,
  DEFAULT_KNOWLEDGE_COLLECTION_ID,
  DEFAULT_WORKSPACE_ID,
  mapLegacyMemoryCategory,
  normalizeAgentPolicy,
  normalizeCachedModels,
  normalizeCodingWorkspace,
  normalizeComputerPermission,
  normalizeIntelligenceMetrics,
  normalizeLearningSettings,
  normalizeProviders,
  normalizeSettings,
} from "../../../shared/state-normalizer";
import type {
  KnowledgeChunk,
  KnowledgeCollection,
  KnowledgeDocument,
  KnowledgeDocumentMeta,
  KnowledgeIndexingJob,
  MemoryItem,
  MemoryRecord,
} from "../../../shared/types";
import { chunkDocumentText, computeDocumentChecksum } from "../services/knowledge/document-parser";
import type { OnyxDatabaseSchema } from "./store";

export const LATEST_DB_VERSION = 6;

export interface MigrationLogEntry {
  fromVersion: number;
  toVersion: number;
  appliedAt: string;
  description: string;
}

export function migrateV1ToV2(raw: Record<string, unknown>): Record<string, unknown> {
  const providers = normalizeProviders(raw["providers"]);
  const settings = normalizeSettings(raw["settings"], providers);

  // Sync legacy autoAllowLocalFallback into routing preference cleanly if needed
  if (raw["settings"] && typeof raw["settings"] === "object") {
    const legacySettings = raw["settings"] as Record<string, unknown>;
    if (!legacySettings["routing"] && settings.operatingMode === "offline") {
      settings.routing.preference = "local-first";
    }
  }

  return {
    ...raw,
    version: 2,
    settings,
    providers,
    cachedModels: normalizeCachedModels(raw["cachedModels"]),
    routingHistory: Array.isArray(raw["routingHistory"]) ? raw["routingHistory"] : [],
    intelligenceMetrics: raw["intelligenceMetrics"]
      ? normalizeIntelligenceMetrics(raw["intelligenceMetrics"])
      : createDefaultIntelligenceMetrics(),
  };
}

export function migrateV2ToV3(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    ...raw,
    version: 3,
    agentPolicy: raw["agentPolicy"]
      ? normalizeAgentPolicy(raw["agentPolicy"])
      : createDefaultAgentPolicy(),
    agentExecutions: Array.isArray(raw["agentExecutions"]) ? raw["agentExecutions"] : [],
    agentApprovals: Array.isArray(raw["agentApprovals"]) ? raw["agentApprovals"] : [],
    toolExecutions: Array.isArray(raw["toolExecutions"]) ? raw["toolExecutions"] : [],
  };
}

export function migrateV3ToV4(raw: Record<string, unknown>): Record<string, unknown> {
  const legacyMemories = Array.isArray(raw["memories"]) ? (raw["memories"] as MemoryItem[]) : [];
  const existingRecords = Array.isArray(raw["memoryRecords"])
    ? (raw["memoryRecords"] as MemoryRecord[])
    : [];

  const memoryRecords: MemoryRecord[] = [...existingRecords];
  const seenMemoryIds = new Set(memoryRecords.map((m) => m.id));
  for (const m of legacyMemories) {
    if (!m || typeof m.id !== "string" || seenMemoryIds.has(m.id)) continue;
    seenMemoryIds.add(m.id);
    memoryRecords.push({
      id: m.id,
      content: String(m.content ?? ""),
      category: mapLegacyMemoryCategory(m.category ?? "fact"),
      approved: Boolean(m.approved),
      pinned: false,
      importance: 3,
      projectId: null,
      sourceConversationId: null,
      sourceType: "migrated",
      tags: [],
      revisions: [],
      createdAt: m.createdAt ?? new Date().toISOString(),
      updatedAt: m.updatedAt ?? new Date().toISOString(),
      lastAccessedAt: null,
    });
  }

  const existingCollections = Array.isArray(raw["knowledgeCollections"])
    ? (raw["knowledgeCollections"] as KnowledgeCollection[])
    : [];
  const collections: KnowledgeCollection[] = [...existingCollections];
  if (!collections.some((c) => c.id === DEFAULT_KNOWLEDGE_COLLECTION_ID)) {
    collections.unshift(createDefaultKnowledgeCollection());
  }

  const legacyDocs = Array.isArray(raw["knowledge"])
    ? (raw["knowledge"] as KnowledgeDocument[])
    : [];
  const existingChunks = Array.isArray(raw["knowledgeChunks"])
    ? (raw["knowledgeChunks"] as KnowledgeChunk[])
    : [];
  const existingDocMeta =
    raw["knowledgeDocMeta"] &&
    typeof raw["knowledgeDocMeta"] === "object" &&
    !Array.isArray(raw["knowledgeDocMeta"])
      ? { ...(raw["knowledgeDocMeta"] as Record<string, KnowledgeDocumentMeta>) }
      : {};

  const chunks: KnowledgeChunk[] = [...existingChunks];
  const indexedDocIds = new Set(chunks.map((c) => c.documentId));

  for (const doc of legacyDocs) {
    if (!doc || typeof doc.id !== "string") continue;
    let collectionId = DEFAULT_KNOWLEDGE_COLLECTION_ID;
    const folderName = (doc.folder || "General").trim();
    if (folderName && folderName.toLowerCase() !== "general") {
      const match = collections.find((c) => c.name.toLowerCase() === folderName.toLowerCase());
      if (match) {
        collectionId = match.id;
      } else {
        const now = new Date().toISOString();
        const created: KnowledgeCollection = {
          id: `col-${folderName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${collections.length}`,
          name: folderName,
          description: `Migrated from folder "${folderName}"`,
          createdAt: now,
          updatedAt: now,
        };
        collections.push(created);
        collectionId = created.id;
      }
    }

    if (!indexedDocIds.has(doc.id)) {
      const docChunks = chunkDocumentText(doc.content ?? "");
      for (const ch of docChunks) {
        chunks.push({
          id: crypto.randomUUID(),
          documentId: doc.id,
          collectionId,
          chunkIndex: ch.chunkIndex,
          sectionTitle: ch.sectionTitle,
          content: ch.content,
          charStart: ch.charStart,
          charEnd: ch.charEnd,
          tokenEstimate: ch.tokenEstimate,
        });
      }
      existingDocMeta[doc.id] = {
        documentId: doc.id,
        collectionId,
        checksum: computeDocumentChecksum(doc.content ?? ""),
        parserEngine: "migrated-v3",
        chunkCount: docChunks.length,
        indexedAt: doc.updatedAt ?? new Date().toISOString(),
        embeddingMode: "lexical",
        warning: null,
      };
    }
  }

  return {
    ...raw,
    version: 4,
    memoryRecords,
    knowledgeCollections: collections,
    knowledgeChunks: chunks,
    knowledgeDocMeta: existingDocMeta,
    knowledgeIndexingJobs: Array.isArray(raw["knowledgeIndexingJobs"])
      ? (raw["knowledgeIndexingJobs"] as KnowledgeIndexingJob[])
      : [],
  };
}

export function migrateV4ToV5(raw: Record<string, unknown>): Record<string, unknown> {
  const agentPolicy = normalizeAgentPolicy(raw["agentPolicy"]);
  const compPerm = normalizeComputerPermission(raw["computerPermission"]);
  // Keep approved directories/apps synchronized on first migration
  if (compPerm.approvedDirectories.length === 0 && agentPolicy.approvedFolders.length > 0) {
    compPerm.approvedDirectories = [...agentPolicy.approvedFolders];
  }
  return {
    ...raw,
    version: 5,
    computerPermission: compPerm,
    discoveredApps: Array.isArray(raw["discoveredApps"]) ? raw["discoveredApps"] : [],
    visionObservations: Array.isArray(raw["visionObservations"]) ? raw["visionObservations"] : [],
    computerEvents: Array.isArray(raw["computerEvents"]) ? raw["computerEvents"] : [],
    computerExecutions: Array.isArray(raw["computerExecutions"]) ? raw["computerExecutions"] : [],
    computerWorkflows: Array.isArray(raw["computerWorkflows"]) ? raw["computerWorkflows"] : [],
    researchProjects: Array.isArray(raw["researchProjects"]) ? raw["researchProjects"] : [],
    codingWorkspace: normalizeCodingWorkspace(raw["codingWorkspace"]),
    codePatches: Array.isArray(raw["codePatches"]) ? raw["codePatches"] : [],
    testRunLogs: Array.isArray(raw["testRunLogs"]) ? raw["testRunLogs"] : [],
    onyxProjects: Array.isArray(raw["onyxProjects"]) ? raw["onyxProjects"] : [],
    workspaces:
      Array.isArray(raw["workspaces"]) && raw["workspaces"].length > 0
        ? raw["workspaces"]
        : [createDefaultWorkspace()],
    activeWorkspaceId:
      typeof raw["activeWorkspaceId"] === "string" && raw["activeWorkspaceId"].trim()
        ? raw["activeWorkspaceId"]
        : DEFAULT_WORKSPACE_ID,
    generatedOutputs: Array.isArray(raw["generatedOutputs"]) ? raw["generatedOutputs"] : [],
  };
}

export function migrateV5ToV6(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    ...raw,
    version: 6,
    feedbackRecords: Array.isArray(raw["feedbackRecords"]) ? raw["feedbackRecords"] : [],
    adaptiveRoutingStats:
      raw["adaptiveRoutingStats"] &&
      typeof raw["adaptiveRoutingStats"] === "object" &&
      !Array.isArray(raw["adaptiveRoutingStats"])
        ? raw["adaptiveRoutingStats"]
        : {},
    learningSettings: normalizeLearningSettings(raw["learningSettings"]),
    lastHardwareProfile:
      raw["lastHardwareProfile"] &&
      typeof raw["lastHardwareProfile"] === "object" &&
      !Array.isArray(raw["lastHardwareProfile"])
        ? raw["lastHardwareProfile"]
        : null,
  };
}

export function runDatabaseMigrations(
  rawInput: unknown,
  defaults?: OnyxDatabaseSchema,
): { migrated: OnyxDatabaseSchema; changed: boolean } {
  const src: Record<string, unknown> =
    rawInput && typeof rawInput === "object" && !Array.isArray(rawInput)
      ? { ...(rawInput as Record<string, unknown>) }
      : {};

  const initialVersion =
    typeof src["version"] === "number" && Number.isFinite(src["version"]) ? src["version"] : 1;

  let currentVersion = initialVersion;
  let working = src;

  if (currentVersion < 2) {
    working = migrateV1ToV2(working);
    currentVersion = 2;
  }

  if (currentVersion < 3) {
    working = migrateV2ToV3(working);
    currentVersion = 3;
  }

  if (currentVersion < 4) {
    working = migrateV3ToV4(working);
    currentVersion = 4;
  }

  if (currentVersion < 5) {
    working = migrateV4ToV5(working);
    currentVersion = 5;
  }

  if (currentVersion < 6) {
    working = migrateV5ToV6(working);
    currentVersion = 6;
  }

  const providers = normalizeProviders(working["providers"]);
  const settings = normalizeSettings(working["settings"], providers);
  const collections =
    Array.isArray(working["knowledgeCollections"]) && working["knowledgeCollections"].length > 0
      ? (working["knowledgeCollections"] as KnowledgeCollection[])
      : (defaults?.knowledgeCollections ?? [createDefaultKnowledgeCollection()]);

  const migrated: OnyxDatabaseSchema = {
    version: Math.max(LATEST_DB_VERSION, currentVersion),
    settings,
    providers,
    conversations: Array.isArray(working["conversations"])
      ? (working["conversations"] as OnyxDatabaseSchema["conversations"])
      : (defaults?.conversations ?? []),
    memories: Array.isArray(working["memories"])
      ? (working["memories"] as OnyxDatabaseSchema["memories"])
      : (defaults?.memories ?? []),
    knowledge: Array.isArray(working["knowledge"])
      ? (working["knowledge"] as OnyxDatabaseSchema["knowledge"])
      : (defaults?.knowledge ?? []),
    projects: Array.isArray(working["projects"])
      ? (working["projects"] as OnyxDatabaseSchema["projects"])
      : (defaults?.projects ?? []),
    tasks: Array.isArray(working["tasks"])
      ? (working["tasks"] as OnyxDatabaseSchema["tasks"])
      : (defaults?.tasks ?? []),
    approvals: Array.isArray(working["approvals"])
      ? (working["approvals"] as OnyxDatabaseSchema["approvals"])
      : (defaults?.approvals ?? []),
    permissions:
      Array.isArray(working["permissions"]) && working["permissions"].length > 0
        ? (working["permissions"] as OnyxDatabaseSchema["permissions"])
        : (defaults?.permissions ?? []),
    auditLog: Array.isArray(working["auditLog"])
      ? (working["auditLog"] as OnyxDatabaseSchema["auditLog"])
      : (defaults?.auditLog ?? []),
    integrations:
      Array.isArray(working["integrations"]) && working["integrations"].length > 0
        ? (working["integrations"] as OnyxDatabaseSchema["integrations"])
        : (defaults?.integrations ?? []),
    notifications: Array.isArray(working["notifications"])
      ? (working["notifications"] as OnyxDatabaseSchema["notifications"])
      : (defaults?.notifications ?? []),
    cachedModels: normalizeCachedModels(working["cachedModels"]),
    routingHistory: Array.isArray(working["routingHistory"])
      ? (working["routingHistory"] as OnyxDatabaseSchema["routingHistory"])
      : (defaults?.routingHistory ?? []),
    intelligenceMetrics: normalizeIntelligenceMetrics(working["intelligenceMetrics"]),
    agentPolicy: normalizeAgentPolicy(working["agentPolicy"]),
    agentExecutions: Array.isArray(working["agentExecutions"])
      ? (working["agentExecutions"] as OnyxDatabaseSchema["agentExecutions"])
      : (defaults?.agentExecutions ?? []),
    agentApprovals: Array.isArray(working["agentApprovals"])
      ? (working["agentApprovals"] as OnyxDatabaseSchema["agentApprovals"])
      : (defaults?.agentApprovals ?? []),
    toolExecutions: Array.isArray(working["toolExecutions"])
      ? (working["toolExecutions"] as OnyxDatabaseSchema["toolExecutions"])
      : (defaults?.toolExecutions ?? []),
    memoryRecords: Array.isArray(working["memoryRecords"])
      ? (working["memoryRecords"] as OnyxDatabaseSchema["memoryRecords"])
      : (defaults?.memoryRecords ?? []),
    knowledgeCollections: collections,
    knowledgeChunks: Array.isArray(working["knowledgeChunks"])
      ? (working["knowledgeChunks"] as OnyxDatabaseSchema["knowledgeChunks"])
      : (defaults?.knowledgeChunks ?? []),
    knowledgeDocMeta:
      working["knowledgeDocMeta"] &&
      typeof working["knowledgeDocMeta"] === "object" &&
      !Array.isArray(working["knowledgeDocMeta"])
        ? (working["knowledgeDocMeta"] as OnyxDatabaseSchema["knowledgeDocMeta"])
        : (defaults?.knowledgeDocMeta ?? {}),
    knowledgeIndexingJobs: Array.isArray(working["knowledgeIndexingJobs"])
      ? (working["knowledgeIndexingJobs"] as OnyxDatabaseSchema["knowledgeIndexingJobs"])
      : (defaults?.knowledgeIndexingJobs ?? []),
    computerPermission: normalizeComputerPermission(working["computerPermission"]),
    discoveredApps: Array.isArray(working["discoveredApps"])
      ? (working["discoveredApps"] as OnyxDatabaseSchema["discoveredApps"])
      : (defaults?.discoveredApps ?? []),
    visionObservations: Array.isArray(working["visionObservations"])
      ? (working["visionObservations"] as OnyxDatabaseSchema["visionObservations"])
      : (defaults?.visionObservations ?? []),
    computerEvents: Array.isArray(working["computerEvents"])
      ? (working["computerEvents"] as OnyxDatabaseSchema["computerEvents"])
      : (defaults?.computerEvents ?? []),
    computerExecutions: Array.isArray(working["computerExecutions"])
      ? (working["computerExecutions"] as OnyxDatabaseSchema["computerExecutions"])
      : (defaults?.computerExecutions ?? []),
    computerWorkflows: Array.isArray(working["computerWorkflows"])
      ? (working["computerWorkflows"] as OnyxDatabaseSchema["computerWorkflows"])
      : (defaults?.computerWorkflows ?? []),
    researchProjects: Array.isArray(working["researchProjects"])
      ? (working["researchProjects"] as OnyxDatabaseSchema["researchProjects"])
      : (defaults?.researchProjects ?? []),
    codingWorkspace: normalizeCodingWorkspace(working["codingWorkspace"]),
    codePatches: Array.isArray(working["codePatches"])
      ? (working["codePatches"] as OnyxDatabaseSchema["codePatches"])
      : (defaults?.codePatches ?? []),
    testRunLogs: Array.isArray(working["testRunLogs"])
      ? (working["testRunLogs"] as OnyxDatabaseSchema["testRunLogs"])
      : (defaults?.testRunLogs ?? []),
    onyxProjects: Array.isArray(working["onyxProjects"])
      ? (working["onyxProjects"] as OnyxDatabaseSchema["onyxProjects"])
      : (defaults?.onyxProjects ?? []),
    workspaces:
      Array.isArray(working["workspaces"]) && working["workspaces"].length > 0
        ? (working["workspaces"] as OnyxDatabaseSchema["workspaces"])
        : (defaults?.workspaces ?? [createDefaultWorkspace()]),
    activeWorkspaceId:
      typeof working["activeWorkspaceId"] === "string" && working["activeWorkspaceId"].trim()
        ? working["activeWorkspaceId"]
        : (defaults?.activeWorkspaceId ?? DEFAULT_WORKSPACE_ID),
    generatedOutputs: Array.isArray(working["generatedOutputs"])
      ? (working["generatedOutputs"] as OnyxDatabaseSchema["generatedOutputs"])
      : (defaults?.generatedOutputs ?? []),
    feedbackRecords: Array.isArray(working["feedbackRecords"])
      ? (working["feedbackRecords"] as OnyxDatabaseSchema["feedbackRecords"])
      : (defaults?.feedbackRecords ?? []),
    adaptiveRoutingStats:
      working["adaptiveRoutingStats"] &&
      typeof working["adaptiveRoutingStats"] === "object" &&
      !Array.isArray(working["adaptiveRoutingStats"])
        ? (working["adaptiveRoutingStats"] as OnyxDatabaseSchema["adaptiveRoutingStats"])
        : (defaults?.adaptiveRoutingStats ?? {}),
    learningSettings: normalizeLearningSettings(working["learningSettings"]),
    lastHardwareProfile:
      working["lastHardwareProfile"] &&
      typeof working["lastHardwareProfile"] === "object" &&
      !Array.isArray(working["lastHardwareProfile"])
        ? (working["lastHardwareProfile"] as OnyxDatabaseSchema["lastHardwareProfile"])
        : (defaults?.lastHardwareProfile ?? null),
  };

  return { migrated, changed: initialVersion !== migrated.version };
}
