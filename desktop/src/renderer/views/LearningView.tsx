import { useEffect, useState } from "react";
import { GraduationCap, RefreshCw, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import type { FeedbackRecord, LearningInsights } from "../../../../shared/types";
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  PageHeader,
  StatusTag,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

export function LearningView({
  state,
  onRefreshState,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const [insights, setInsights] = useState<LearningInsights | null>(null);

  const loadInsights = () => {
    void getBridge()
      .learningGetInsights()
      .then((res) => setInsights(res as LearningInsights))
      .catch(() => {});
  };

  useEffect(() => {
    loadInsights();
  }, [state.feedbackRecords.length, state.learningSettings]);

  const settings = state.learningSettings;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Alpha 10 · Adaptive Routing & Feedback"
        title="Learning Engine & Preference Insights"
        description="Adapts bounded routing score adjustments [-25, +25] from measured latency, execution outcomes, and your explicit message feedback."
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={loadInsights}>
              <RefreshCw className="size-3.5" /> Refresh Insights
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                const next = (await getBridge().learningReset()) as DesktopAppState;
                onRefreshState(next);
                onNotify?.("warning", "Learning telemetry and feedback reset");
              }}
            >
              <Trash2 className="size-3.5" /> Reset Data
            </Button>
          </div>
        }
      />

      <InlineAlert tone="info" title="Model Weights Unchanged">
        {insights?.trainingNotice ??
          "Adaptive routing adjusts local preference scores only; no neural network weights or foundation models are trained or modified."}
      </InlineAlert>

      <div className="grid gap-4 md:grid-cols-4">
        <Card className="p-4 space-y-2">
          <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
            Adaptive Routing
          </div>
          <Button
            size="sm"
            variant={settings.adaptiveRoutingEnabled ? "primary" : "secondary"}
            onClick={async () => {
              const next = (await getBridge().learningUpdateSettings({
                adaptiveRoutingEnabled: !settings.adaptiveRoutingEnabled,
              })) as DesktopAppState;
              onRefreshState(next);
            }}
          >
            {settings.adaptiveRoutingEnabled ? "Enabled" : "Paused"}
          </Button>
        </Card>

        <Card className="p-4 space-y-2">
          <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
            Measured Telemetry
          </div>
          <Button
            size="sm"
            variant={settings.collectMeasuredTelemetry ? "accent-outline" : "secondary"}
            onClick={async () => {
              const next = (await getBridge().learningUpdateSettings({
                collectMeasuredTelemetry: !settings.collectMeasuredTelemetry,
              })) as DesktopAppState;
              onRefreshState(next);
            }}
          >
            {settings.collectMeasuredTelemetry ? "Recording" : "Disabled"}
          </Button>
        </Card>

        <Card className="p-4 space-y-1">
          <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
            Positive Feedback
          </div>
          <div className="font-display text-2xl font-bold text-emerald-300 tabular-nums">
            {insights?.positiveFeedback ?? 0}
          </div>
        </Card>

        <Card className="p-4 space-y-1">
          <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
            Negative Feedback
          </div>
          <div className="font-display text-2xl font-bold text-amber-300 tabular-nums">
            {insights?.negativeFeedback ?? 0}
          </div>
        </Card>
      </div>

      <Card className="p-4 space-y-3">
        <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
          Model Score Adjustments by Task Category
        </h2>
        {!insights || insights.topPerformingModels.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="size-5" />}
            title="No routing statistics collected yet"
            description="Send prompts in Assistant or mark replies helpful/unhelpful to record measured performance scores."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#262A33] font-mono text-[10px] text-[#94A3B8] uppercase">
                  <th className="py-2 pr-4">Model</th>
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Samples</th>
                  <th className="py-2 pr-4">Avg Latency</th>
                  <th className="py-2 pr-4">Feedback (+/-)</th>
                  <th className="py-2">Adjustment</th>
                </tr>
              </thead>
              <tbody>
                {insights.topPerformingModels.map((stat) => (
                  <tr key={stat.key} className="border-b border-[#262A33]/60 text-[#E2E8F0]">
                    <td className="py-2 pr-4 font-mono">
                      {stat.providerId}/{stat.modelId}
                    </td>
                    <td className="py-2 pr-4">{stat.taskCategory}</td>
                    <td className="py-2 pr-4 font-mono tabular-nums">{stat.samples}</td>
                    <td className="py-2 pr-4 font-mono tabular-nums">{stat.avgLatencyMs}ms</td>
                    <td className="py-2 pr-4 font-mono tabular-nums">
                      +{stat.positiveFeedback} / -{stat.negativeFeedback}
                    </td>
                    <td className="py-2">
                      <StatusTag
                        tone={
                          stat.scoreAdjustment > 0
                            ? "success"
                            : stat.scoreAdjustment < 0
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {stat.scoreAdjustment > 0
                          ? `+${stat.scoreAdjustment}`
                          : stat.scoreAdjustment}
                      </StatusTag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {state.feedbackRecords.length > 0 && (
        <Card className="p-4 space-y-2">
          <h2 className="font-display text-sm font-semibold text-[#E4E7EC]">
            Recent Explicit Feedback ({state.feedbackRecords.length})
          </h2>
          <div className="space-y-1.5">
            {state.feedbackRecords.slice(0, 12).map((fb: FeedbackRecord) => (
              <div
                key={fb.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {fb.rating === "positive" ? (
                    <ThumbsUp className="size-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <ThumbsDown className="size-3.5 shrink-0 text-amber-400" />
                  )}
                  <span className="truncate text-[#E2E8F0]">
                    {fb.responsePreview || fb.targetId}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-[#64748B]">
                  {fb.providerId ?? "auto"} · {fb.taskCategory}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
