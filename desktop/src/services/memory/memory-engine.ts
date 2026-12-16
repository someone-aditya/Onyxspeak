import crypto from "node:crypto";
import {
  MEMORY_CATEGORIES,
  mapLegacyMemoryCategory,
  mapMemoryCategoryToLegacy,
} from "../../../../shared/state-normalizer";
import type {
  MemoryCategory,
  MemoryItem,
  MemoryRecord,
  MemoryRevision,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import type { LocalDatabase } from "../../database/store";

export interface SensitivityCheckResult {
  sensitive: boolean;
  reason?: string;
}

const SENSITIVE_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /AIza[0-9A-Za-z_-]{16,}/, label: "Google/Gemini API key" },
  { pattern: /sk-(?:proj-|ant-|or-v1-)?[0-9A-Za-z_-]{16,}/, label: "API secret key (sk-...)" },
  { pattern: /(?:ghp|gho|ghu|ghs)_[0-9A-Za-z]{20,}/, label: "GitHub personal access token" },
  { pattern: /github_pat_[0-9A-Za-z_]{20,}/, label: "GitHub fine-grained token" },
  { pattern: /AKIA[0-9A-Z]{16}/, label: "AWS access key ID" },
  { pattern: /xox[baprs]-[0-9A-Za-z-]{10,}/, label: "Slack token" },
  { pattern: /Bearer\s+[A-Za-z0-9._-]{16,}/i, label: "Bearer authorization token" },
  {
    pattern: /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
    label: "JWT credential",
  },
  {
    pattern: /-----BEGIN\s+[A-Z0-9 ]*PRIVATE KEY-----/,
    label: "Private key block",
  },
  {
    pattern:
      /(?:password|passphrase|secret|api[_-]?key|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?[^\s"']{6,}/i,
    label: "Password or secret assignment",
  },
];

export function containsSensitiveSecret(text: string): SensitivityCheckResult {
  const sample = text.trim();
  for (const entry of SENSITIVE_PATTERNS) {
    if (entry.pattern.test(sample)) {
      return {
        sensitive: true,
        reason: `Blocked sensitive credential pattern (${entry.label}) from entering persistent memory.`,
      };
    }
  }
  return { sensitive: false };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function toLegacyMemoryItem(rec: MemoryRecord): MemoryItem {
  return {
    id: rec.id,
    content: rec.content,
    category: mapMemoryCategoryToLegacy(rec.category),
    approved: rec.approved,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  };
}

export class MemoryEngine {
  private readonly core: OnyxCore;
  private readonly db: LocalDatabase;

  constructor(core: OnyxCore, db: LocalDatabase) {
    this.core = core;
    this.db = db;

    this.core.modules.register({
      id: "memory-engine",
      name: "ONYX Persistent Memory Engine",
      version: "1.0.0-beta.1",
      status: "ready",
      capabilities: [
        "categorized-memories",
        "secret-exclusion",
        "revision-history",
        "scoped-relevance-retrieval",
        "approval-queue",
        "json-export-import",
      ],
    });
  }

  private syncLegacyMirror(draftRecords: MemoryRecord[]): MemoryItem[] {
    return draftRecords.map(toLegacyMemoryItem);
  }

  listRecords(filter?: {
    category?: MemoryCategory | "all";
    approvedOnly?: boolean;
    pendingOnly?: boolean;
    projectId?: string | null;
    query?: string;
  }): MemoryRecord[] {
    const records = this.db.getSnapshot().memoryRecords;
    const q = filter?.query?.trim().toLowerCase() ?? "";
    return records.filter((r) => {
      if (filter?.category && filter.category !== "all" && r.category !== filter.category) {
        return false;
      }
      if (filter?.approvedOnly && !r.approved) return false;
      if (filter?.pendingOnly && r.approved) return false;
      if (filter?.projectId !== undefined && filter.projectId !== null) {
        if (r.projectId !== null && r.projectId !== filter.projectId) return false;
      }
      if (q) {
        const hay = `${r.content}\n${r.category}\n${r.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  createRecord(input: {
    content: string;
    category: MemoryCategory | MemoryItem["category"];
    approved?: boolean;
    pinned?: boolean;
    importance?: number;
    projectId?: string | null;
    sourceConversationId?: string | null;
    sourceType?: MemoryRecord["sourceType"];
    tags?: string[];
  }): MemoryRecord {
    const content = input.content.trim();
    if (!content) {
      throw new Error("Memory content cannot be empty.");
    }
    const check = containsSensitiveSecret(content);
    if (check.sensitive) {
      this.db.appendAudit({
        actor: "MemoryEngine",
        action: "memory_secret_blocked",
        target: "createRecord",
        approved: false,
        result: "denied",
        detail: check.reason,
      });
      throw new Error(check.reason ?? "Sensitive credentials cannot be stored in memory.");
    }

    const category: MemoryCategory = (MEMORY_CATEGORIES as readonly string[]).includes(
      input.category,
    )
      ? (input.category as MemoryCategory)
      : mapLegacyMemoryCategory(input.category as MemoryItem["category"]);

    const now = new Date().toISOString();
    const record: MemoryRecord = {
      id: crypto.randomUUID(),
      content,
      category,
      approved: input.approved ?? true,
      pinned: input.pinned ?? false,
      importance: Math.max(1, Math.min(5, Math.round(input.importance ?? 3))),
      projectId: input.projectId ?? null,
      sourceConversationId: input.sourceConversationId ?? null,
      sourceType: input.sourceType ?? "manual",
      tags: Array.from(
        new Set((input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)),
      ),
      revisions: [],
      createdAt: now,
      updatedAt: now,
      lastAccessedAt: null,
    };

    this.db.update((draft) => {
      draft.memoryRecords.unshift(record);
      draft.memories = this.syncLegacyMirror(draft.memoryRecords);
    });

    this.core.events.emit("memory:changed", {
      action: "create",
      memoryId: record.id,
      count: this.db.getSnapshot().memoryRecords.length,
    });
    return record;
  }

  updateRecord(
    id: string,
    patch: Partial<{
      content: string;
      category: MemoryCategory | MemoryItem["category"];
      approved: boolean;
      pinned: boolean;
      importance: number;
      projectId: string | null;
      tags: string[];
    }>,
    reason = "User edit",
  ): MemoryRecord | null {
    if (patch.content !== undefined) {
      const trimmed = patch.content.trim();
      if (!trimmed) {
        throw new Error("Memory content cannot be empty.");
      }
      const check = containsSensitiveSecret(trimmed);
      if (check.sensitive) {
        throw new Error(check.reason ?? "Sensitive credentials cannot be stored in memory.");
      }
    }

    let updated: MemoryRecord | null = null;
    this.db.update((draft) => {
      const rec = draft.memoryRecords.find((m) => m.id === id);
      if (!rec) return;

      const resolvedCategory =
        patch.category === undefined
          ? rec.category
          : (MEMORY_CATEGORIES as readonly string[]).includes(patch.category)
            ? (patch.category as MemoryCategory)
            : mapLegacyMemoryCategory(patch.category as MemoryItem["category"]);

      const contentChanged = patch.content !== undefined && patch.content.trim() !== rec.content;
      const categoryChanged = resolvedCategory !== rec.category;

      if (contentChanged || categoryChanged) {
        const rev: MemoryRevision = {
          id: crypto.randomUUID(),
          content: rec.content,
          category: rec.category,
          editedAt: new Date().toISOString(),
          reason,
        };
        rec.revisions.unshift(rev);
        if (rec.revisions.length > 20) {
          rec.revisions = rec.revisions.slice(0, 20);
        }
      }

      if (patch.content !== undefined) rec.content = patch.content.trim();
      rec.category = resolvedCategory;
      if (patch.approved !== undefined) rec.approved = patch.approved;
      if (patch.pinned !== undefined) rec.pinned = patch.pinned;
      if (patch.importance !== undefined) {
        rec.importance = Math.max(1, Math.min(5, Math.round(patch.importance)));
      }
      if (patch.projectId !== undefined) rec.projectId = patch.projectId;
      if (patch.tags !== undefined) {
        rec.tags = Array.from(
          new Set(patch.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)),
        );
      }
      rec.updatedAt = new Date().toISOString();

      draft.memories = this.syncLegacyMirror(draft.memoryRecords);
      updated = structuredClone(rec);
    });

    if (updated) {
      this.core.events.emit("memory:changed", {
        action: "update",
        memoryId: id,
      });
    }
    return updated;
  }

  deleteRecord(id: string): boolean {
    let removed = false;
    this.db.update((draft) => {
      const before = draft.memoryRecords.length;
      draft.memoryRecords = draft.memoryRecords.filter((m) => m.id !== id);
      removed = draft.memoryRecords.length < before;
      draft.memories = this.syncLegacyMirror(draft.memoryRecords);
    });
    if (removed) {
      this.core.events.emit("memory:changed", {
        action: "delete",
        memoryId: id,
      });
    }
    return removed;
  }

  retrieveRelevant(params: {
    query: string;
    projectId?: string | null;
    categories?: MemoryCategory[];
    maxResults?: number;
  }): MemoryRecord[] {
    const snap = this.db.getSnapshot();
    if (!snap.settings.memoryEnabled || snap.settings.privateMode) {
      return [];
    }

    const maxResults = Math.max(1, Math.min(25, params.maxResults ?? 8));
    const queryTokens = new Set(tokenize(params.query));
    const queryLower = params.query.trim().toLowerCase();
    const allowedCategories = params.categories ? new Set(params.categories) : null;
    const now = Date.now();

    const scored = snap.memoryRecords
      .filter((r) => {
        if (!r.approved) return false;
        if (allowedCategories && !allowedCategories.has(r.category)) return false;
        if (params.projectId) {
          return r.projectId === null || r.projectId === params.projectId;
        }
        return r.projectId === null;
      })
      .map((r) => {
        let score = 0;
        if (r.pinned) score += 4.5;
        score += r.importance * 0.5;
        if (r.category === "important-instruction") score += 2.0;
        if (params.projectId && r.projectId === params.projectId) score += 2.2;

        const textTokens = tokenize(`${r.content} ${r.tags.join(" ")}`);
        let overlap = 0;
        for (const t of textTokens) {
          if (queryTokens.has(t)) overlap += 1;
        }
        score += overlap * 2.5;
        if (queryLower.length >= 4 && r.content.toLowerCase().includes(queryLower)) {
          score += 3.0;
        }

        const ageDays = Math.max(0, (now - Date.parse(r.updatedAt)) / (1000 * 60 * 60 * 24));
        score += Math.max(0, 1.2 - ageDays * 0.02);

        return { record: r, score, overlap };
      })
      .filter(
        (item) =>
          item.record.pinned ||
          item.record.category === "important-instruction" ||
          item.overlap > 0 ||
          queryTokens.size === 0,
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, maxResults)
      .map((item) => item.record);

    return scored;
  }

  extractCandidatesFromExchange(params: {
    userPrompt: string;
    conversationId: string;
    projectId?: string | null;
  }): MemoryRecord[] {
    const snap = this.db.getSnapshot();
    if (!snap.settings.memoryEnabled || snap.settings.privateMode) {
      return [];
    }

    const sentences = params.userPrompt
      .split(/(?<=[.!?])\s+|\r?\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 14 && s.length <= 260);

    const created: MemoryRecord[] = [];
    const existingLower = new Set(snap.memoryRecords.map((m) => m.content.toLowerCase()));

    for (const sentence of sentences) {
      if (created.length >= 2) break;
      if (existingLower.has(sentence.toLowerCase())) continue;

      let category: MemoryCategory | null = null;
      if (/\b(i prefer|my preference|i like my|keep responses)\b/i.test(sentence)) {
        category = "user-preference";
      } else if (
        /\b(always|never|important instruction|remember to|make sure you)\b/i.test(sentence)
      ) {
        category = "important-instruction";
      } else if (/\b(this project|our project|our repo|we use|stack is)\b/i.test(sentence)) {
        category = "project-memory";
      } else if (/\b(my workflow|before committing|every morning|whenever i)\b/i.test(sentence)) {
        category = "workflow-preference";
      } else if (/\b(remember that|my name is|i work as|i live in)\b/i.test(sentence)) {
        category = "explicit-fact";
      }

      if (!category) continue;
      if (containsSensitiveSecret(sentence).sensitive) continue;

      existingLower.add(sentence.toLowerCase());
      created.push(
        this.createRecord({
          content: sentence,
          category,
          approved: false,
          pinned: false,
          importance: category === "important-instruction" ? 4 : 3,
          projectId: params.projectId ?? null,
          sourceConversationId: params.conversationId,
          sourceType: "extracted",
          tags: ["auto-extracted"],
        }),
      );
    }

    return created;
  }

  exportJson(): { exportedAt: string; count: number; records: MemoryRecord[] } {
    const records = this.db.getSnapshot().memoryRecords;
    return {
      exportedAt: new Date().toISOString(),
      count: records.length,
      records,
    };
  }

  importJson(payload: unknown): {
    imported: number;
    skippedSensitive: number;
    skippedDuplicates: number;
  } {
    const rawList = Array.isArray(payload)
      ? payload
      : payload &&
          typeof payload === "object" &&
          Array.isArray((payload as { records?: unknown }).records)
        ? (payload as { records: unknown[] }).records
        : null;

    if (!rawList) {
      throw new Error("Invalid memory import format: expected an array or { records: [...] }.");
    }

    const existing = new Set(
      this.db.getSnapshot().memoryRecords.map((m) => m.content.trim().toLowerCase()),
    );

    let imported = 0;
    let skippedSensitive = 0;
    let skippedDuplicates = 0;

    for (const item of rawList) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const content = typeof obj["content"] === "string" ? obj["content"].trim() : "";
      if (!content) continue;
      if (containsSensitiveSecret(content).sensitive) {
        skippedSensitive += 1;
        continue;
      }
      if (existing.has(content.toLowerCase())) {
        skippedDuplicates += 1;
        continue;
      }
      const rawCat = typeof obj["category"] === "string" ? obj["category"] : "explicit-fact";
      const category: MemoryCategory = (MEMORY_CATEGORIES as readonly string[]).includes(rawCat)
        ? (rawCat as MemoryCategory)
        : "explicit-fact";

      this.createRecord({
        content,
        category,
        approved: typeof obj["approved"] === "boolean" ? obj["approved"] : true,
        pinned: typeof obj["pinned"] === "boolean" ? obj["pinned"] : false,
        importance: typeof obj["importance"] === "number" ? obj["importance"] : 3,
        projectId: typeof obj["projectId"] === "string" ? obj["projectId"] : null,
        sourceType: "imported",
        tags: Array.isArray(obj["tags"])
          ? obj["tags"].filter((t): t is string => typeof t === "string")
          : [],
      });
      existing.add(content.toLowerCase());
      imported += 1;
    }

    this.core.events.emit("memory:changed", {
      action: "import",
      count: imported,
    });

    return { imported, skippedSensitive, skippedDuplicates };
  }
}
