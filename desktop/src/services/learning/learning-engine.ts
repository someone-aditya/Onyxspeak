import crypto from "node:crypto";
import type {
  AdaptiveRoutingStats,
  FeedbackRating,
  FeedbackRecord,
  LearningInsights,
  LearningSettings,
  ProviderId,
  RoutingDecisionRecord,
  TaskCategory,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import type { LocalDatabase } from "../../database/store";

export const LEARNING_TRAINING_NOTICE =
  "Adaptive routing adjusts local preference scores only; no neural network weights or foundation models are trained or modified.";

function computeBoundedAdjustment(
  stat: Pick<
    AdaptiveRoutingStats,
    "samples" | "successes" | "failures" | "avgLatencyMs" | "positiveFeedback" | "negativeFeedback"
  >,
): number {
  const totalExec = stat.successes + stat.failures;
  const successRate = totalExec > 0 ? stat.successes / totalExec : 0.5;
  const successContrib = totalExec > 0 ? (successRate - 0.5) * 20 : 0; // -10 .. +10
  const latencyContrib =
    totalExec > 0 && stat.avgLatencyMs > 0
      ? Math.max(-5, Math.min(5, (2500 - stat.avgLatencyMs) / 600))
      : 0;
  const fbNet = stat.positiveFeedback - stat.negativeFeedback * 1.5;
  const fbContrib = Math.max(-12, Math.min(12, fbNet * 3));
  const raw = successContrib + latencyContrib + fbContrib;
  return Math.round(Math.max(-25, Math.min(25, raw)));
}

export class LearningEngine {
  private readonly db: LocalDatabase;
  private readonly core: OnyxCore;

  constructor(db: LocalDatabase, core: OnyxCore) {
    this.db = db;
    this.core = core;
    this.core.modules.register({
      id: "learning-engine",
      name: "LearningEngine",
      version: "1.0.0-beta.1",
      status: "ready",
      detail:
        "Feedback ledger, measured latency/success tracking, and bounded adaptive routing scores",
      capabilities: [
        "explicit-user-feedback",
        "measured-routing-telemetry",
        "bounded-score-adaptation",
        "transparent-insights",
      ],
    });
  }

  getSettings(): LearningSettings {
    return this.db.getSnapshot().learningSettings;
  }

  updateSettings(patch: Partial<LearningSettings>): LearningSettings {
    const updated = this.db.update((draft) => {
      draft.learningSettings = { ...draft.learningSettings, ...patch };
    });
    this.core.events.emit("learning:updated", { type: "metric" });
    return updated.learningSettings;
  }

  recordFeedback(params: {
    targetType: FeedbackRecord["targetType"];
    targetId: string;
    providerId?: ProviderId | null;
    modelId?: string | null;
    taskCategory?: TaskCategory;
    rating: FeedbackRating;
    correctionNote?: string;
    promptPreview?: string;
    responsePreview?: string;
  }): FeedbackRecord {
    const now = new Date().toISOString();
    const category: TaskCategory = params.taskCategory ?? "general";
    const record: FeedbackRecord = {
      id: crypto.randomUUID(),
      timestamp: now,
      targetType: params.targetType,
      targetId: params.targetId,
      providerId: params.providerId ?? null,
      modelId: params.modelId ?? null,
      taskCategory: category,
      rating: params.rating,
      correctionNote: (params.correctionNote ?? "").trim().slice(0, 600),
      promptPreview: (params.promptPreview ?? "").trim().slice(0, 180),
      responsePreview: (params.responsePreview ?? "").trim().slice(0, 220),
    };

    this.db.update((draft) => {
      draft.feedbackRecords.unshift(record);
      if (draft.feedbackRecords.length > 300) {
        draft.feedbackRecords = draft.feedbackRecords.slice(0, 300);
      }

      if (record.providerId && record.modelId) {
        const key = `${record.providerId}:${record.modelId}:${category}`;
        const existing = draft.adaptiveRoutingStats[key] ?? {
          key,
          providerId: record.providerId,
          modelId: record.modelId,
          taskCategory: category,
          samples: 0,
          successes: 0,
          failures: 0,
          avgLatencyMs: 0,
          positiveFeedback: 0,
          negativeFeedback: 0,
          scoreAdjustment: 0,
          updatedAt: now,
        };
        if (record.rating === "positive") {
          existing.positiveFeedback += 1;
        } else {
          existing.negativeFeedback += 1;
        }
        existing.scoreAdjustment = computeBoundedAdjustment(existing);
        existing.updatedAt = now;
        draft.adaptiveRoutingStats[key] = existing;
      }
    });

    this.core.events.emit("learning:updated", {
      type: "feedback",
      providerId: record.providerId,
      modelId: record.modelId,
    });
    return record;
  }

  ingestRoutingDecision(record: RoutingDecisionRecord): void {
    const snap = this.db.getSnapshot();
    if (!snap.learningSettings.collectMeasuredTelemetry) return;
    if (!record.providerId || !record.modelId) return;

    const now = new Date().toISOString();
    const key = `${record.providerId}:${record.modelId}:${record.taskCategory}`;
    this.db.update((draft) => {
      const existing = draft.adaptiveRoutingStats[key] ?? {
        key,
        providerId: record.providerId!,
        modelId: record.modelId!,
        taskCategory: record.taskCategory,
        samples: 0,
        successes: 0,
        failures: 0,
        avgLatencyMs: 0,
        positiveFeedback: 0,
        negativeFeedback: 0,
        scoreAdjustment: 0,
        updatedAt: now,
      };
      const prevSamples = existing.samples;
      existing.samples = prevSamples + 1;
      if (record.success) existing.successes += 1;
      else existing.failures += 1;
      existing.avgLatencyMs = Math.round(
        (existing.avgLatencyMs * prevSamples + Math.max(0, record.latencyMs)) / existing.samples,
      );
      existing.scoreAdjustment = computeBoundedAdjustment(existing);
      existing.updatedAt = now;
      draft.adaptiveRoutingStats[key] = existing;
    });

    this.core.events.emit("learning:updated", {
      type: "metric",
      providerId: record.providerId,
      modelId: record.modelId,
    });
  }

  getAdjustmentsForCategory(taskCategory: TaskCategory): Record<string, number> {
    const snap = this.db.getSnapshot();
    if (!snap.learningSettings.adaptiveRoutingEnabled) {
      return {};
    }
    const map: Record<string, number> = {};
    for (const stat of Object.values(snap.adaptiveRoutingStats)) {
      if (stat.taskCategory === taskCategory && stat.scoreAdjustment !== 0) {
        map[`${stat.providerId}:${stat.modelId}`] = stat.scoreAdjustment;
      }
    }
    return map;
  }

  listFeedback(limit = 60): FeedbackRecord[] {
    return this.db.getSnapshot().feedbackRecords.slice(0, limit);
  }

  getInsights(): LearningInsights {
    const snap = this.db.getSnapshot();
    const statsList = Object.values(snap.adaptiveRoutingStats);
    const positiveFeedback = snap.feedbackRecords.filter((f) => f.rating === "positive").length;
    const negativeFeedback = snap.feedbackRecords.filter((f) => f.rating === "negative").length;

    const topPerformingModels = [...statsList]
      .sort((a, b) => b.scoreAdjustment - a.scoreAdjustment || b.samples - a.samples)
      .slice(0, 12);

    const byCategoryMap = new Map<
      TaskCategory,
      { reqs: number; ok: number; totalLatency: number }
    >();
    for (const stat of statsList) {
      const bucket = byCategoryMap.get(stat.taskCategory) ?? {
        reqs: 0,
        ok: 0,
        totalLatency: 0,
      };
      const execCount = stat.successes + stat.failures;
      bucket.reqs += execCount;
      bucket.ok += stat.successes;
      bucket.totalLatency += stat.avgLatencyMs * execCount;
      byCategoryMap.set(stat.taskCategory, bucket);
    }

    const categorySummary = Array.from(byCategoryMap.entries()).map(([category, v]) => ({
      category,
      requests: v.reqs,
      successRatePercent: v.reqs > 0 ? Math.round((v.ok / v.reqs) * 100) : null,
      avgLatencyMs: v.reqs > 0 ? Math.round(v.totalLatency / v.reqs) : null,
    }));

    return {
      adaptiveRoutingEnabled: snap.learningSettings.adaptiveRoutingEnabled,
      totalFeedback: snap.feedbackRecords.length,
      positiveFeedback,
      negativeFeedback,
      topPerformingModels,
      categorySummary,
      trainingNotice: LEARNING_TRAINING_NOTICE,
    };
  }

  resetLearningData(): void {
    this.db.update((draft) => {
      draft.feedbackRecords = [];
      draft.adaptiveRoutingStats = {};
    });
    this.db.appendAudit({
      actor: "LearningEngine",
      action: "reset_learning_data",
      target: "feedbackRecords,adaptiveRoutingStats",
      approved: true,
      result: "success",
    });
    this.core.events.emit("learning:updated", { type: "reset" });
  }
}
