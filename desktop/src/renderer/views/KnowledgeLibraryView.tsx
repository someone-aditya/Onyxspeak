import { useMemo, useState } from "react";
import {
  BookOpen,
  FileUp,
  FolderPlus,
  GitCompare,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { KnowledgeCitation, KnowledgeRagResult } from "../../../../shared/types";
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
  const [collectionFilter, setCollectionFilter] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string | null>(state.knowledge[0]?.id ?? null);
  const [rightTab, setRightTab] = useState<"document" | "chunks" | "ask">("document");

  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [newCollectionName, setNewCollectionName] = useState("");
  const [showNewCollection, setShowNewCollection] = useState(false);

  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [ragResult, setRagResult] = useState<KnowledgeRagResult | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const [summarizing, setSummarizing] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);

  const collections = state.knowledgeCollections;

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.knowledge.filter((doc) => {
      const meta = state.knowledgeDocMeta[doc.id];
      const docColId = meta?.collectionId ?? "default";
      if (collectionFilter !== "all" && docColId !== collectionFilter) return false;
      if (!q) return true;
      return `${doc.title}\n${doc.folder}\n${doc.content}`.toLowerCase().includes(q);
    });
  }, [state.knowledge, state.knowledgeDocMeta, collectionFilter, query]);

  const activeDoc = filteredDocs.find((d) => d.id === selectedId) ?? filteredDocs[0] ?? null;
  const activeMeta = activeDoc ? state.knowledgeDocMeta[activeDoc.id] : undefined;
  const activeChunks = useMemo(() => {
    if (!activeDoc) return [];
    return state.knowledgeChunks
      .filter((c) => c.documentId === activeDoc.id)
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
  }, [activeDoc, state.knowledgeChunks]);

  const targetImportCollection = collectionFilter === "all" ? "default" : collectionFilter;

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || asking) return;
    setAsking(true);
    setErrorMsg(null);
    try {
      const res = (await getBridge().knowledgeAnswerQuestion({
        question,
        collectionId: collectionFilter === "all" ? null : collectionFilter,
      })) as KnowledgeRagResult;
      setRagResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "RAG query failed.");
    } finally {
      setAsking(false);
    }
  };

  const handleCompare = async () => {
    if (compareIds.length < 2) return;
    setAsking(true);
    setErrorMsg(null);
    setRightTab("ask");
    try {
      const res = (await getBridge().knowledgeCompareDocs(compareIds)) as KnowledgeRagResult;
      setRagResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Document comparison failed.");
    } finally {
      setAsking(false);
    }
  };

  const jumpToCitation = (cit: KnowledgeCitation) => {
    setSelectedId(cit.documentId);
    setRightTab("chunks");
  };

  return (
    <div className="grid h-full min-h-0 grid-cols-[340px_minmax(0,1fr)] bg-[#060709]">
      <div className="flex flex-col border-r border-[#262A33] bg-[#0F1014] p-4 min-h-0">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-base font-bold text-[#E4E7EC]">Knowledge Library</h1>
            <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
              {state.knowledge.length} docs · {state.knowledgeChunks.length} chunks
            </div>
          </div>
          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                setErrorMsg(null);
                try {
                  const next = (await getBridge().knowledgeImportDialog(
                    targetImportCollection,
                  )) as DesktopAppState;
                  onRefreshState(next);
                  onNotify?.("success", "Imported & indexed document(s)");
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : "Import failed.");
                }
              }}
            >
              <FileUp className="size-3.5" /> Files
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                setErrorMsg(null);
                try {
                  const res = (await getBridge().knowledgeImportFolderDialog(
                    targetImportCollection,
                  )) as {
                    job: { filesProcessed: number; chunksCreated: number } | null;
                    state: DesktopAppState;
                  };
                  onRefreshState(res.state);
                  if (res.job) {
                    onNotify?.(
                      "success",
                      `Indexed ${res.job.filesProcessed} file(s)`,
                      `${res.job.chunksCreated} chunks created`,
                    );
                  }
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : "Folder indexing failed.");
                }
              }}
              title="Approve & index a local folder"
            >
              <FolderPlus className="size-3.5" />
            </Button>
          </div>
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
          <div className="flex items-center gap-1.5">
            <Select
              value={collectionFilter}
              onChange={(e) => setCollectionFilter(e.target.value)}
              aria-label="Filter by collection"
              className="flex-1"
            >
              <option value="all">All Collections ({state.knowledge.length})</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              onClick={() => setShowNewCollection((v) => !v)}
              title="New collection"
            >
              <Plus className="size-3.5" />
            </Button>
          </div>

          {showNewCollection && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCollectionName.trim()) return;
                const next = (await getBridge().knowledgeCreateCollection(
                  newCollectionName,
                )) as DesktopAppState;
                onRefreshState(next);
                setNewCollectionName("");
                setShowNewCollection(false);
                onNotify?.("success", "Collection created");
              }}
              className="flex gap-1.5"
            >
              <Input
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="Collection name..."
                className="flex-1"
              />
              <Button type="submit" size="sm" variant="primary">
                Add
              </Button>
            </form>
          )}
        </div>

        {compareIds.length >= 2 && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2.5 py-1.5 text-xs">
            <span className="font-mono text-[11px] text-[#38BDF8] tabular-nums">
              {compareIds.length} selected
            </span>
            <div className="flex gap-1.5">
              <Button size="sm" variant="primary" onClick={() => void handleCompare()}>
                <GitCompare className="size-3" /> Compare
              </Button>
              <Button size="sm" onClick={() => setCompareIds([])}>
                Clear
              </Button>
            </div>
          </div>
        )}

        <div className="flex-1 space-y-1.5 overflow-y-auto">
          {filteredDocs.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#64748B]">
              No documents match your filter.
            </p>
          ) : (
            filteredDocs.map((d) => {
              const meta = state.knowledgeDocMeta[d.id];
              const isChecked = compareIds.includes(d.id);
              return (
                <div
                  key={d.id}
                  className={`flex items-start gap-2 rounded-lg border p-2.5 text-left text-xs transition-colors ${
                    activeDoc?.id === d.id
                      ? "border-[#38BDF8]/50 bg-[#171A20] text-[#E4E7EC]"
                      : "border-[#262A33] bg-[#060709] text-[#94A3B8] hover:text-[#E2E8F0]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    aria-label={`Select ${d.title} for comparison`}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setCompareIds((prev) => [...prev.slice(-3), d.id]);
                      } else {
                        setCompareIds((prev) => prev.filter((id) => id !== d.id));
                      }
                    }}
                    className="mt-1 accent-[#38BDF8]"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedId(d.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate font-medium text-[#E2E8F0]">{d.title}</div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#38BDF8]">
                      <span className="truncate">{d.folder}</span>
                      <span className="text-[#64748B] tabular-nums">
                        {d.fileType} · {meta?.chunkCount ?? 0}ch
                      </span>
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!noteTitle.trim() || !noteBody.trim()) return;
            const next = (await getBridge().knowledgeCreateNote(
              noteTitle,
              noteBody,
              targetImportCollection,
            )) as DesktopAppState;
            onRefreshState(next);
            setNoteTitle("");
            setNoteBody("");
            onNotify?.("success", "Note indexed locally", noteTitle);
          }}
          className="mt-3 space-y-2 border-t border-[#262A33] pt-3"
        >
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
            <Plus className="size-3.5" /> Save & Index Note
          </Button>
        </form>
      </div>

      <div className="flex min-w-0 flex-col p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#262A33] pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRightTab("document")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                rightTab === "document"
                  ? "bg-[#38BDF8] text-[#060709]"
                  : "border border-[#262A33] bg-[#171A20] text-[#E2E8F0]"
              }`}
            >
              Document Reader
            </button>
            <button
              type="button"
              onClick={() => setRightTab("chunks")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                rightTab === "chunks"
                  ? "bg-[#38BDF8] text-[#060709]"
                  : "border border-[#262A33] bg-[#171A20] text-[#E2E8F0]"
              }`}
            >
              Chunks ({activeChunks.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab("ask")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                rightTab === "ask"
                  ? "bg-[#38BDF8] text-[#060709]"
                  : "border border-[#262A33] bg-[#171A20] text-[#E2E8F0]"
              }`}
            >
              Ask & Compare (RAG)
            </button>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#94A3B8]">
            <Shield className="size-3.5 text-[#A78BFA]" />
            <span>
              {state.settings.routing.allowCloudDocumentContext
                ? "Cloud doc context allowed"
                : "Local-only doc privacy"}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4">
            <InlineAlert tone="error" onDismiss={() => setErrorMsg(null)}>
              {errorMsg}
            </InlineAlert>
          </div>
        )}

        {rightTab === "ask" ? (
          <div className="flex min-h-0 flex-1 flex-col gap-4">
            <form onSubmit={handleAsk} className="flex gap-2">
              <Input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a grounded question across your local Knowledge Library..."
                className="flex-1 bg-[#0F1014]"
              />
              <Button type="submit" variant="primary" loading={asking}>
                <Sparkles className="size-3.5" /> Ask Knowledge
              </Button>
            </form>

            {ragResult ? (
              <div className="flex-1 space-y-4 overflow-y-auto">
                <Card variant="highlight" className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#94A3B8]">
                    <span className="text-[#38BDF8] uppercase">
                      {ragResult.grounded ? "Grounded Answer" : "No Evidence Matched"}
                    </span>
                    <span>
                      {ragResult.providerId
                        ? `${ragResult.providerId}/${ragResult.modelId} · `
                        : ""}
                      Retrieval: {ragResult.mode}
                    </span>
                  </div>
                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#E2E8F0]">
                    {ragResult.answer}
                  </div>
                  <div className="text-[11px] text-[#64748B]">{ragResult.privacyNote}</div>
                </Card>

                {ragResult.citations.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-mono text-xs uppercase text-[#94A3B8]">
                      Verified Source Citations ({ragResult.citations.length})
                    </h3>
                    {ragResult.citations.map((cit, idx) => (
                      <button
                        key={cit.chunkId}
                        type="button"
                        onClick={() => jumpToCitation(cit)}
                        className="w-full text-left"
                      >
                        <Card className="p-3 transition-colors hover:border-[#38BDF8]/50">
                          <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                            <span className="font-semibold text-[#38BDF8]">
                              [{idx + 1}] {cit.documentTitle} · {cit.sectionTitle}
                            </span>
                            <span className="text-[#64748B] tabular-nums">
                              Chunk #{cit.chunkIndex + 1} · score {cit.score}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-[#CBD5E1]">
                            {cit.excerpt}
                          </p>
                        </Card>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                icon={<Layers className="size-5" />}
                title="Grounded Knowledge Q&A"
                description="Ask questions across PDFs, DOCX files, notes, and code. Every answer shows verified chunk citations from local documents."
              />
            )}
          </div>
        ) : !activeDoc ? (
          <EmptyState
            icon={<BookOpen className="size-5" />}
            title="Your local Knowledge Library is empty"
            description="Import PDFs, DOCX files, Markdown, CSV, code, or index an approved folder. Everything stays in your local ONYX data folder."
          />
        ) : (
          <div className="flex h-full min-h-0 flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262A33] pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#E4E7EC]">
                  {activeDoc.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-[#94A3B8]">
                  <StatusTag tone="cyan">{activeDoc.folder}</StatusTag>
                  <span className="tabular-nums">{activeDoc.sizeBytes} bytes</span>
                  {activeMeta && (
                    <>
                      <span>·</span>
                      <span>{activeMeta.parserEngine}</span>
                      <span>·</span>
                      <span className="tabular-nums">{activeMeta.chunkCount} chunks</span>
                      <span>·</span>
                      <span>{activeMeta.embeddingMode}</span>
                    </>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  loading={reindexing}
                  onClick={async () => {
                    setReindexing(true);
                    setErrorMsg(null);
                    try {
                      const next = (await getBridge().knowledgeReindexDoc(
                        activeDoc.id,
                      )) as DesktopAppState;
                      onRefreshState(next);
                      onNotify?.("success", "Document re-indexed");
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : "Re-index failed.");
                    } finally {
                      setReindexing(false);
                    }
                  }}
                >
                  <RefreshCw className="size-3.5" /> Re-index
                </Button>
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

            {activeMeta?.warning && <InlineAlert tone="warning">{activeMeta.warning}</InlineAlert>}

            {rightTab === "chunks" ? (
              <div className="flex-1 space-y-2.5 overflow-y-auto">
                {activeChunks.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    No chunks indexed yet. Click Re-index above to build chunks.
                  </p>
                ) : (
                  activeChunks.map((ch) => (
                    <Card key={ch.id} className="p-3.5">
                      <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-[#38BDF8]">
                        <span>
                          Chunk #{ch.chunkIndex + 1} · {ch.sectionTitle}
                        </span>
                        <span className="text-[#64748B] tabular-nums">
                          ~{ch.tokenEstimate} tokens
                        </span>
                      </div>
                      <pre className="whitespace-pre-wrap font-mono text-xs text-[#CBD5E1]">
                        {ch.content}
                      </pre>
                    </Card>
                  ))
                )}
              </div>
            ) : (
              <>
                {activeDoc.summary && (
                  <Card variant="highlight" className="p-4 text-xs leading-relaxed text-[#E2E8F0]">
                    <div className="mb-1 font-mono text-[10px] uppercase text-[#38BDF8]">
                      Summary
                    </div>
                    {activeDoc.summary}
                  </Card>
                )}

                <pre className="flex-1 overflow-auto rounded-xl border border-[#262A33] bg-[#0F1014] p-4 font-mono text-xs whitespace-pre-wrap text-[#E2E8F0]">
                  {activeDoc.content}
                </pre>
              </>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDeleteDocId !== null}
        title="Delete Knowledge document?"
        description="This removes the selected document and its indexed chunks from your local Knowledge Library."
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
