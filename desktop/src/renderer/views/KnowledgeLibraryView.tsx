import { useState } from "react";
import { FileUp, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { getBridge, type DesktopAppState } from "../types";

export function KnowledgeLibraryView({
  state,
  onRefreshState,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
}) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(state.knowledge[0]?.id ?? null);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [folder, setFolder] = useState("General");
  const [summarizing, setSummarizing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = state.knowledge.filter((d) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${d.title}\n${d.folder}\n${d.content}`.toLowerCase().includes(q);
  });

  const activeDoc = filtered.find((d) => d.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="grid h-full grid-cols-[320px_minmax(0,1fr)] bg-[#060709]">
      <div className="flex flex-col border-r border-[#262A33] bg-[#0F1014] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h1 className="text-base font-bold text-[#E2E8F0]">Knowledge Library</h1>
          <button
            type="button"
            onClick={async () => {
              const next = (await getBridge().knowledgeImportDialog(folder)) as DesktopAppState;
              onRefreshState(next);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8] px-2.5 py-1.5 text-xs font-semibold text-[#060709]"
          >
            <FileUp className="size-3.5" /> Import
          </button>
        </div>

        <div className="relative mb-3">
          <Search className="absolute top-2.5 left-2.5 size-3.5 text-[#64748B]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search local documents..."
            className="w-full rounded-lg border border-[#262A33] bg-[#060709] py-2 pr-3 pl-8 text-xs text-[#E2E8F0]"
          />
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto">
          {filtered.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setSelectedId(d.id)}
              className={`w-full rounded-lg border p-2.5 text-left text-xs ${
                activeDoc?.id === d.id
                  ? "border-[#38BDF8]/50 bg-[#171A20] text-[#E2E8F0]"
                  : "border-[#262A33] bg-[#060709] text-[#94A3B8]"
              }`}
            >
              <div className="truncate font-medium text-[#E2E8F0]">{d.title}</div>
              <div className="mt-0.5 font-mono text-[10px] text-[#38BDF8]">
                {d.folder} · {d.fileType}
              </div>
            </button>
          ))}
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
          }}
          className="mt-3 space-y-2 border-t border-[#262A33] pt-3"
        >
          <input
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            placeholder="Folder"
            className="w-full rounded border border-[#262A33] bg-[#060709] px-2.5 py-1.5 text-xs text-[#E2E8F0]"
          />
          <input
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Quick note title"
            className="w-full rounded border border-[#262A33] bg-[#060709] px-2.5 py-1.5 text-xs text-[#E2E8F0]"
          />
          <textarea
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            rows={2}
            placeholder="Note content..."
            className="w-full rounded border border-[#262A33] bg-[#060709] px-2.5 py-1.5 text-xs text-[#E2E8F0]"
          />
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-1 rounded-lg border border-[#262A33] bg-[#171A20] py-1.5 text-xs text-[#E2E8F0]"
          >
            <Plus className="size-3.5" /> Save Note
          </button>
        </form>
      </div>

      <div className="flex flex-col p-6">
        {!activeDoc ? (
          <div className="text-sm text-[#94A3B8]">
            Import PDFs, text files, code, or notes. Everything stays in your local ONYX data
            folder.
          </div>
        ) : (
          <div className="flex h-full flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#E2E8F0]">{activeDoc.title}</h2>
                <div className="font-mono text-xs text-[#94A3B8]">
                  {activeDoc.folder} · {activeDoc.sizeBytes} bytes
                </div>
              </div>
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  disabled={summarizing}
                  onClick={async () => {
                    setSummarizing(true);
                    setErrorMsg(null);
                    try {
                      const next = (await getBridge().knowledgeSummarize(
                        activeDoc.id,
                      )) as DesktopAppState;
                      onRefreshState(next);
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : "Summarization failed.");
                    } finally {
                      setSummarizing(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#262A33] bg-[#0F1014] px-3 py-1.5 text-[#E2E8F0]"
                >
                  <Sparkles className="size-3.5 text-[#38BDF8]" />
                  {summarizing ? "Summarizing..." : "AI Summarize"}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const next = (await getBridge().knowledgeDelete(
                      activeDoc.id,
                    )) as DesktopAppState;
                    onRefreshState(next);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-red-300"
                >
                  <Trash2 className="size-3.5" /> Delete
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            {activeDoc.summary && (
              <div className="rounded-xl border border-[#38BDF8]/30 bg-[#0F1014] p-4 text-xs leading-relaxed text-[#E2E8F0]">
                <div className="mb-1 font-mono text-[10px] uppercase text-[#38BDF8]">Summary</div>
                {activeDoc.summary}
              </div>
            )}

            <pre className="flex-1 overflow-auto rounded-xl border border-[#262A33] bg-[#0F1014] p-4 font-mono text-xs whitespace-pre-wrap text-[#E2E8F0]">
              {activeDoc.content}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
