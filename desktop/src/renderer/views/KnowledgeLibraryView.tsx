import { useMemo, useState } from "react";
import { BookOpen, FileUp, FolderOpen, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import {
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Input,
  Select,
  StatusTag,
  Textarea,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

export function KnowledgeLibraryView({
  state,
  onRefreshState,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [folderFilter, setFolderFilter] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string | null>(state.knowledge[0]?.id ?? null);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [folder, setFolder] = useState("General");
  const [summarizing, setSummarizing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);

  const folders = useMemo(() => {
    const set = new Set(state.knowledge.map((d) => d.folder).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [state.knowledge]);

  const filtered = state.knowledge.filter((d) => {
    if (folderFilter !== "all" && d.folder !== folderFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${d.title}\n${d.folder}\n${d.content}`.toLowerCase().includes(q);
  });

  const activeDoc = filtered.find((d) => d.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="grid h-full min-h-0 grid-cols-[320px_minmax(0,1fr)] bg-[#060709]">
      <div className="flex flex-col border-r border-[#262A33] bg-[#0F1014] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h1 className="font-display text-base font-bold text-[#E4E7EC]">Knowledge Library</h1>
            <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
              {filtered.length} of {state.knowledge.length} documents
            </div>
          </div>
          <Button
            size="sm"
            variant="primary"
            onClick={async () => {
              const next = (await getBridge().knowledgeImportDialog(folder)) as DesktopAppState;
              onRefreshState(next);
              onNotify?.("success", "Imported documents to Knowledge Library");
            }}
          >
            <FileUp className="size-3.5" /> Import
          </Button>
        </div>

        <div className="mb-3 space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-[#64748B]" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search local documents..."
              className="pl-8"
            />
          </div>
          <div className="flex items-center gap-2">
            <FolderOpen className="size-3.5 shrink-0 text-[#64748B]" />
            <Select
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
              aria-label="Filter by folder"
              className="w-full"
            >
              <option value="all">All Folders ({state.knowledge.length})</option>
              {folders.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#64748B]">
              No documents match your filter.
            </p>
          ) : (
            filtered.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedId(d.id)}
                className={`w-full rounded-lg border p-2.5 text-left text-xs transition-colors ${
                  activeDoc?.id === d.id
                    ? "border-[#38BDF8]/50 bg-[#171A20] text-[#E4E7EC]"
                    : "border-[#262A33] bg-[#060709] text-[#94A3B8] hover:text-[#E2E8F0]"
                }`}
              >
                <div className="truncate font-medium text-[#E2E8F0]">{d.title}</div>
                <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#38BDF8]">
                  <span>{d.folder}</span>
                  <span className="text-[#64748B]">{d.fileType}</span>
                </div>
              </button>
            ))
          )}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!noteTitle.trim() || !noteBody.trim()) return;
            const next = (await getBridge().knowledgeCreateNote(
              noteTitle,
              noteBody,
              folder,
            )) as DesktopAppState;
            onRefreshState(next);
            setNoteTitle("");
            setNoteBody("");
            onNotify?.("success", "Note saved locally", noteTitle);
          }}
          className="mt-3 space-y-2 border-t border-[#262A33] pt-3"
        >
          <Input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="Folder" />
          <Input
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Quick note title"
          />
          <Textarea
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            rows={2}
            placeholder="Note content..."
          />
          <Button type="submit" className="w-full">
            <Plus className="size-3.5" /> Save Note
          </Button>
        </form>
      </div>

      <div className="flex min-w-0 flex-col p-6">
        {!activeDoc ? (
          <EmptyState
            icon={<BookOpen className="size-5" />}
            title="Your local Knowledge Library is empty"
            description="Import PDFs, text files, code, or create markdown notes. Everything stays in your local ONYX data folder."
          />
        ) : (
          <div className="flex h-full min-h-0 flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262A33] pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#E4E7EC]">
                  {activeDoc.title}
                </h2>
                <div className="mt-1 flex items-center gap-2 font-mono text-xs text-[#94A3B8]">
                  <StatusTag tone="cyan">{activeDoc.folder}</StatusTag>
                  <span className="tabular-nums">{activeDoc.sizeBytes} bytes</span>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  loading={summarizing}
                  onClick={async () => {
                    setSummarizing(true);
                    setErrorMsg(null);
                    try {
                      const next = (await getBridge().knowledgeSummarize(
                        activeDoc.id,
                      )) as DesktopAppState;
                      onRefreshState(next);
                      onNotify?.("success", "Document summary generated");
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : "Summarization failed.");
                    } finally {
                      setSummarizing(false);
                    }
                  }}
                >
                  {!summarizing && <Sparkles className="size-3.5 text-[#38BDF8]" />}
                  {summarizing ? "Summarizing..." : "AI Summarize"}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setConfirmDeleteDocId(activeDoc.id)}
                >
                  <Trash2 className="size-3.5" /> Delete
                </Button>
              </div>
            </div>

            {errorMsg && (
              <InlineAlert tone="error" onDismiss={() => setErrorMsg(null)}>
                {errorMsg}
              </InlineAlert>
            )}

            {activeDoc.summary && (
              <Card variant="highlight" className="p-4 text-xs leading-relaxed text-[#E2E8F0]">
                <div className="mb-1 font-mono text-[10px] uppercase text-[#38BDF8]">Summary</div>
                {activeDoc.summary}
              </Card>
            )}

            <pre className="flex-1 overflow-auto rounded-xl border border-[#262A33] bg-[#0F1014] p-4 font-mono text-xs whitespace-pre-wrap text-[#E2E8F0]">
              {activeDoc.content}
            </pre>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDeleteDocId !== null}
        title="Delete Knowledge document?"
        description="This removes the selected document or note from your local Knowledge Library."
        confirmLabel="Delete Document"
        tone="danger"
        onCancel={() => setConfirmDeleteDocId(null)}
        onConfirm={() => {
          if (!confirmDeleteDocId) return;
          const id = confirmDeleteDocId;
          setConfirmDeleteDocId(null);
          void getBridge()
            .knowledgeDelete(id)
            .then((next) => {
              onRefreshState(next as DesktopAppState);
              onNotify?.("info", "Document deleted");
            });
        }}
      />
    </div>
  );
}
