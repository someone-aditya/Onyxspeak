import { useMemo, useState } from "react";
import { Download, FileOutput, Trash2 } from "lucide-react";
import type { GeneratedOutputRecord, OutputFormat } from "../../../../shared/types";
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  StatusTag,
  Textarea,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

export function OutputsView({
  state,
  onRefreshState,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const [filterFormat, setFilterFormat] = useState<string>("all");
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState<OutputFormat>("pdf");
  const [content, setContent] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    state.generatedOutputs[0]?.id ?? null,
  );

  const filtered = useMemo(
    () => state.generatedOutputs.filter((o) => filterFormat === "all" || o.format === filterFormat),
    [state.generatedOutputs, filterFormat],
  );
  const active = filtered.find((o) => o.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <PageHeader
        eyebrow="Alpha 9 · Output Manager"
        title="Document & Data Export Archive"
        description="Generates validated PDF, OpenXML DOCX, Markdown, TXT, CSV, JSON, and source code exports on local disk."
        actions={
          <Select value={filterFormat} onChange={(e) => setFilterFormat(e.target.value)}>
            <option value="all">All Formats ({state.generatedOutputs.length})</option>
            {(["pdf", "docx", "md", "txt", "csv", "json", "code"] as OutputFormat[]).map((f) => (
              <option key={f} value={f}>
                .{f}
              </option>
            ))}
          </Select>
        }
      />

      <Card className="p-4 space-y-3">
        <div className="font-mono text-[11px] tracking-wider text-[#94A3B8] uppercase">
          Quick Export Document / Table
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Output title"
            className="flex-1 min-w-[200px]"
          />
          <Select value={format} onChange={(e) => setFormat(e.target.value as OutputFormat)}>
            <option value="pdf">PDF (.pdf)</option>
            <option value="docx">Word (.docx)</option>
            <option value="md">Markdown (.md)</option>
            <option value="txt">Plain Text (.txt)</option>
            <option value="csv">CSV (.csv)</option>
            <option value="json">JSON (.json)</option>
          </Select>
          <Button
            variant="primary"
            disabled={!title.trim() || !content.trim()}
            onClick={async () => {
              const res = (await getBridge().outputExportDialog({
                title: title.trim(),
                format,
                content,
                sourceType: "assistant",
              })) as { record: GeneratedOutputRecord; state: DesktopAppState } | null;
              if (res) {
                onRefreshState(res.state);
                setSelectedId(res.record.id);
                setTitle("");
                setContent("");
                onNotify?.("success", `Exported ${format.toUpperCase()}`, res.record.filePath);
              }
            }}
          >
            <Download className="size-3.5" /> Export with Folder Picker
          </Button>
        </div>
        <Textarea
          rows={4}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Paste Markdown, prose, JSON, or CSV content to generate a real validated file..."
        />
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FileOutput className="size-5" />}
          title="No exported files yet"
          description="Exports created from Research Studio, Creator Studio, Projects, or above will be tracked here."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          <Card className="p-3 space-y-1.5 self-start max-h-96 overflow-y-auto">
            {filtered.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setSelectedId(o.id)}
                className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                  active?.id === o.id
                    ? "border-[#38BDF8]/50 bg-[#171A20] text-[#E4E7EC]"
                    : "border-[#262A33] bg-[#060709] text-[#94A3B8] hover:text-[#E2E8F0]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{o.title}</span>
                  <StatusTag tone="cyan">.{o.format}</StatusTag>
                </div>
                <div className="mt-1 truncate font-mono text-[10px] text-[#64748B]">
                  {o.sizeBytes} B · {o.sourceType}
                </div>
              </button>
            ))}
          </Card>

          {active && (
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-semibold text-[#E4E7EC] truncate">
                    {active.title}
                  </h2>
                  <p className="truncate font-mono text-[11px] text-[#38BDF8]">{active.filePath}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusTag tone={active.validated ? "success" : "warning"}>
                    {active.validated ? "Validated Header" : "Unverified"}
                  </StatusTag>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={async () => {
                      const next = (await getBridge().outputDelete(active.id)) as DesktopAppState;
                      onRefreshState(next);
                      setSelectedId(null);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg border border-[#262A33] bg-[#060709] p-3 font-mono text-xs text-[#94A3B8] whitespace-pre-wrap">
                {active.contentPreview}
              </pre>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
