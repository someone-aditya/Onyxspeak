import { useEffect, useState } from "react";
import {
  BookOpen,
  FileOutput,
  Globe,
  Play,
  Plus,
  SearchCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  OutputFormat,
  ResearchDepth,
  ResearchMode,
  ResearchProject,
} from "../../../../shared/types";
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Input,
  PageHeader,
  ProgressBar,
  Select,
  StatusTag,
  Textarea,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

export function ResearchView({
  state,
  onRefreshState,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(
    state.researchProjects[0]?.id ?? null,
  );
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [mode, setMode] = useState<ResearchMode>("quick");
  const [depth, setDepth] = useState<ResearchDepth>("standard");
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [useKnowledge, setUseKnowledge] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);

  const active =
    state.researchProjects.find((r) => r.id === selectedId) ?? state.researchProjects[0] ?? null;
  const [reportDraft, setReportDraft] = useState(active?.report?.markdown ?? "");
  const [notesDraft, setNotesDraft] = useState(active?.notes ?? "");

  useEffect(() => {
    setReportDraft(active?.report?.markdown ?? "");
    setNotesDraft(active?.notes ?? "");
  }, [active?.id, active?.report?.markdown, active?.notes]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective.trim()) return;
    const res = (await getBridge().researchCreate({
      title: title.trim() || objective.trim().slice(0, 60),
      objective: objective.trim(),
      mode,
      depth,
      useWebSearch,
      useKnowledge,
    })) as { project: ResearchProject; state: DesktopAppState };
    onRefreshState(res.state);
    setSelectedId(res.project.id);
    setTitle("");
    setObjective("");
    onNotify?.("success", "Research project created", res.project.title);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Alpha 9 · Research Studio"
        title="Grounded Research & Comparative Analysis"
        description="Combines web retrieval and local Knowledge Library RAG into structured, citation-verified Markdown reports."
      />

      <Card className="p-4">
        <form onSubmit={handleCreate} className="grid gap-3 md:grid-cols-6">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (optional)"
            className="md:col-span-2"
          />
          <Input
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="Research objective or comparative question..."
            className="md:col-span-2"
          />
          <Select value={mode} onChange={(e) => setMode(e.target.value as ResearchMode)}>
            <option value="quick">Quick</option>
            <option value="deep">Deep</option>
            <option value="comparative">Comparative</option>
            <option value="document">Document RAG</option>
            <option value="project">Project Linked</option>
          </Select>
          <div className="flex gap-2">
            <Select value={depth} onChange={(e) => setDepth(e.target.value as ResearchDepth)}>
              <option value="shallow">Shallow</option>
              <option value="standard">Standard</option>
              <option value="deep">Deep</option>
            </Select>
            <Button type="submit" variant="primary" disabled={!objective.trim()}>
              <Plus className="size-3.5" /> Create
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#94A3B8] md:col-span-6">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={useWebSearch}
                onChange={(e) => setUseWebSearch(e.target.checked)}
              />
              <Globe className="size-3.5 text-[#38BDF8]" /> Allow Web Retrieval
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={useKnowledge}
                onChange={(e) => setUseKnowledge(e.target.checked)}
              />
              <BookOpen className="size-3.5 text-[#38BDF8]" /> Search Local Knowledge Library
            </label>
          </div>
        </form>
      </Card>

      {state.researchProjects.length === 0 ? (
        <EmptyState
          icon={<SearchCheck className="size-5" />}
          title="No research investigations yet"
          description="Define an objective above, choose Quick/Deep/Comparative/Document mode, and run citation-backed synthesis."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Card className="p-3 space-y-1.5 self-start">
            <div className="px-2 font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
              Investigations ({state.researchProjects.length})
            </div>
            {state.researchProjects.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedId(r.id)}
                className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                  active?.id === r.id
                    ? "border-[#38BDF8]/50 bg-[#171A20] text-[#E4E7EC]"
                    : "border-[#262A33] bg-[#060709] text-[#94A3B8] hover:text-[#E2E8F0]"
                }`}
              >
                <div className="truncate font-medium">{r.title}</div>
                <div className="mt-1 flex items-center justify-between font-mono text-[10px]">
                  <span>{r.mode}</span>
                  <StatusTag
                    tone={
                      r.status === "completed"
                        ? "success"
                        : r.status === "failed"
                          ? "error"
                          : r.status === "draft"
                            ? "neutral"
                            : "cyan"
                    }
                  >
                    {r.status}
                  </StatusTag>
                </div>
              </button>
            ))}
          </Card>

          {active && (
            <div className="space-y-4">
              <Card className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#E4E7EC]">
                      {active.title}
                    </h2>
                    <p className="text-xs text-[#94A3B8]">{active.objective}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      loading={runningId === active.id}
                      onClick={async () => {
                        setRunningId(active.id);
                        try {
                          const res = (await getBridge().researchRun(active.id)) as {
                            project: ResearchProject;
                            state: DesktopAppState;
                          };
                          onRefreshState(res.state);
                          onNotify?.(
                            "success",
                            "Research synthesis finished",
                            `${res.project.sources.length} source(s)`,
                          );
                        } catch (err) {
                          onNotify?.(
                            "error",
                            "Research failed",
                            err instanceof Error ? err.message : undefined,
                          );
                        } finally {
                          setRunningId(null);
                        }
                      }}
                    >
                      <Play className="size-3.5" /> Run Research
                    </Button>
                    {(active.status === "planning" ||
                      active.status === "searching" ||
                      active.status === "analyzing") && (
                      <Button
                        size="sm"
                        onClick={async () => {
                          const next = (await getBridge().researchCancel(
                            active.id,
                          )) as DesktopAppState;
                          onRefreshState(next);
                        }}
                      >
                        <XCircle className="size-3.5" /> Cancel
                      </Button>
                    )}
                    {active.report &&
                      (["pdf", "docx", "md"] as OutputFormat[]).map((fmt) => (
                        <Button
                          key={fmt}
                          size="sm"
                          onClick={async () => {
                            const res = (await getBridge().outputExportDialog({
                              title: active.title,
                              format: fmt,
                              content: reportDraft || active.report!.markdown,
                              sourceType: "research",
                              sourceId: active.id,
                            })) as { record: { filePath: string }; state: DesktopAppState } | null;
                            if (res) {
                              onRefreshState(res.state);
                              onNotify?.(
                                "success",
                                `Exported ${fmt.toUpperCase()}`,
                                res.record.filePath,
                              );
                            }
                          }}
                        >
                          <FileOutput className="size-3" /> {fmt.toUpperCase()}
                        </Button>
                      ))}
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        const next = (await getBridge().researchDelete(
                          active.id,
                        )) as DesktopAppState;
                        onRefreshState(next);
                        setSelectedId(null);
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
                <ProgressBar value={active.progress} />
                {active.error && <InlineAlert tone="error">{active.error}</InlineAlert>}
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] tracking-wider text-[#94A3B8] uppercase">
                      Editable Report (Markdown)
                    </span>
                    <Button
                      size="sm"
                      disabled={!active.report}
                      onClick={async () => {
                        const next = (await getBridge().researchUpdateReport(
                          active.id,
                          reportDraft,
                        )) as DesktopAppState;
                        onRefreshState(next);
                        onNotify?.("success", "Report changes saved");
                      }}
                    >
                      Save Report
                    </Button>
                  </div>
                  <Textarea
                    rows={12}
                    value={reportDraft}
                    onChange={(e) => setReportDraft(e.target.value)}
                    placeholder="Run research to generate cited Markdown synthesis..."
                    className="font-mono"
                  />
                </Card>

                <Card className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] tracking-wider text-[#94A3B8] uppercase">
                      Researcher Notes
                    </span>
                    <Button
                      size="sm"
                      onClick={async () => {
                        const next = (await getBridge().researchUpdateNotes(
                          active.id,
                          notesDraft,
                        )) as DesktopAppState;
                        onRefreshState(next);
                        onNotify?.("success", "Notes saved");
                      }}
                    >
                      Save Notes
                    </Button>
                  </div>
                  <Textarea
                    rows={12}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Private study notes, questions, and annotations..."
                  />
                </Card>
              </div>

              {active.report?.comparisonTable && active.report.comparisonTable.rows.length > 0 && (
                <Card className="p-4 space-y-2 overflow-x-auto">
                  <div className="font-mono text-[11px] tracking-wider text-[#94A3B8] uppercase">
                    Comparative Matrix
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#262A33] text-[#94A3B8]">
                        {active.report.comparisonTable.headers.map((h) => (
                          <th key={h} className="py-2 pr-4 font-mono">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {active.report.comparisonTable.rows.map((row, idx) => (
                        <tr key={idx} className="border-b border-[#262A33]/50 text-[#E2E8F0]">
                          {row.map((cell, ci) => (
                            <td key={ci} className="py-2 pr-4">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              )}

              {active.sources.length > 0 && (
                <Card className="p-4 space-y-2">
                  <div className="font-mono text-[11px] tracking-wider text-[#94A3B8] uppercase">
                    Verified Sources &amp; Passages ({active.sources.length})
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    {active.sources.map((src) => (
                      <div
                        key={src.id}
                        className="rounded-lg border border-[#262A33] bg-[#060709] p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#E2E8F0] truncate">
                            {src.citationId} {src.title}
                          </span>
                          <StatusTag tone="cyan">{src.sourceType}</StatusTag>
                        </div>
                        {src.url && (
                          <div className="truncate font-mono text-[10px] text-[#38BDF8]">
                            {src.url}
                          </div>
                        )}
                        <p className="text-[11px] text-[#94A3B8] line-clamp-3">
                          {src.relevantPassages[0] || src.extractedContent.slice(0, 180)}
                        </p>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
