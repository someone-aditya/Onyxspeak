import { useEffect, useState } from "react";
import { Radio, RefreshCw, ShieldAlert, XCircle } from "lucide-react";
import type { GlobalActivityItem } from "../../../../shared/types";
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
  ProgressBar,
  StatusTag,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

export function ActivityCenterView({
  state,
  onRefreshState,
  onNotify,
  onEmergencyStop,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
  onEmergencyStop: () => void;
}) {
  const [items, setItems] = useState<GlobalActivityItem[]>([]);

  const loadActivities = () => {
    void getBridge()
      .activityList()
      .then((list) => setItems(list as GlobalActivityItem[]))
      .catch(() => {});
  };

  useEffect(() => {
    loadActivities();
    const timer = window.setInterval(loadActivities, 2500);
    return () => window.clearInterval(timer);
  }, [state.agentExecutions.length, state.computerWorkflows.length, state.researchProjects.length]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Alpha 10 · Live Operations"
        title="Unified Activity Center"
        description="Monitors active Agent executions, Workflows, Research runs, Ollama pulls, and Knowledge indexing jobs with direct cancellation."
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={loadActivities}>
              <RefreshCw className="size-3.5" /> Refresh
            </Button>
            <Button size="sm" variant="danger" onClick={onEmergencyStop}>
              <ShieldAlert className="size-3.5" /> Emergency Stop All
            </Button>
          </div>
        }
      />

      {items.length === 0 ? (
        <EmptyState
          icon={<Radio className="size-5" />}
          title="No active background operations"
          description="Live Agent executions, Research runs, Workflows, and Model downloads will stream here in real time."
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={`${item.kind}:${item.id}`} className="p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-semibold text-[#E4E7EC] truncate">
                      {item.title}
                    </span>
                    <StatusTag tone="cyan">{item.kind}</StatusTag>
                    <StatusTag
                      tone={
                        item.status === "completed"
                          ? "success"
                          : item.status === "failed"
                            ? "error"
                            : "cyan"
                      }
                    >
                      {item.status}
                    </StatusTag>
                  </div>
                  <p className="text-xs text-[#94A3B8]">{item.detail}</p>
                </div>
                {item.cancellable && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={async () => {
                      const res = (await getBridge().activityCancel(item.kind, item.id)) as {
                        cancelled: boolean;
                        state: DesktopAppState;
                      };
                      onRefreshState(res.state);
                      loadActivities();
                      onNotify?.(
                        res.cancelled ? "warning" : "info",
                        "Cancellation requested",
                        item.title,
                      );
                    }}
                  >
                    <XCircle className="size-3.5" /> Cancel
                  </Button>
                )}
              </div>
              {item.progress !== null && <ProgressBar value={item.progress} />}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
