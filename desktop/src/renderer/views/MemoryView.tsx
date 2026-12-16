import { useMemo, useState } from "react";
import {
  Brain,
  Check,
  Download,
  History,
  Lock,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { MEMORY_CATEGORIES } from "../../../../shared/state-normalizer";
import type { MemoryCategory, MemoryRecord } from "../../../../shared/types";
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

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  "user-preference": "User Preference",
  "project-memory": "Project Memory",
  "important-instruction": "Important Instruction",
  "frequent-info": "Frequent Info",
  "workflow-preference": "Workflow Preference",
  "explicit-fact": "Explicit Fact",
};

export function MemoryView({
  state,
  onRefreshState,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState<MemoryCategory | "all">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "approved" | "pending" | "pinned">(
    "all",
  );
  const [query, setQuery] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newCategory, setNewCategory] = useState<MemoryCategory>("user-preference");
  const [newTags, setNewTags] = useState("");
  const [newImportance, setNewImportance] = useState(3);
  const [newPinned, setNewPinned] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(state.memoryRecords[0]?.id ?? null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editCategory, setEditCategory] = useState<MemoryCategory>("user-preference");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const records = state.memoryRecords;
  const pendingCount = useMemo(() => records.filter((r) => !r.approved).length, [records]);
  const pinnedCount = useMemo(() => records.filter((r) => r.pinned).length, [records]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      if (statusFilter === "approved" && !r.approved) return false;
      if (statusFilter === "pending" && r.approved) return false;
      if (statusFilter === "pinned" && !r.pinned) return false;
      if (!q) return true;
      return `${r.content}\n${r.category}\n${r.tags.join(" ")}`.toLowerCase().includes(q);
    });
  }, [records, categoryFilter, statusFilter, query]);

  const selectedRecord: MemoryRecord | null =
    filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setErrorMsg(null);
    try {
      const tags = newTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const next = (await getBridge().memoryCreateRecord({
        content: newContent,
        category: newCategory,
        approved: true,
        pinned: newPinned,
        importance: newImportance,
        tags,
      })) as DesktopAppState;
      onRefreshState(next);
      setNewContent("");
      setNewTags("");
      setNewPinned(false);
      onNotify?.("success", "Memory saved locally");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save memory.");
    }
  };

  const handleExport = async () => {
    try {
      const data = await getBridge().memoryExportJson();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `onyx-memory-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify?.("info", "Exported memories to JSON");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Export failed.");
    }
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as unknown;
      const res = (await getBridge().memoryImportJson(parsed)) as {
        summary: { imported: number; skippedSensitive: number; skippedDuplicates: number };
        state: DesktopAppState;
      };
      onRefreshState(res.state);
      onNotify?.(
        "success",
        `Imported ${res.summary.imported} memories`,
        res.summary.skippedSensitive > 0
          ? `${res.summary.skippedSensitive} sensitive item(s) blocked automatically`
          : undefined,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Import failed.");
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262A33] pb-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[#E4E7EC]">
            Persistent Memory Center
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-[#94A3B8] tabular-nums">
            <span>{records.length} total</span>
            <span>·</span>
            <span>{pinnedCount} pinned</span>
            <span>·</span>
            <span className={pendingCount > 0 ? "text-[#38BDF8]" : ""}>
              {pendingCount} awaiting approval
            </span>
            <span>·</span>
            <span>
              Injection:{" "}
              {state.settings.privateMode
                ? "Paused (Private Mode)"
                : state.settings.memoryEnabled
                  ? "Enabled"
                  : "Disabled"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => void handleExport()}>
            <Download className="size-3.5" /> Export JSON
          </Button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#262A33] bg-[#171A20] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#38BDF8]/50">
            <Upload className="size-3.5" /> Import JSON
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                void handleImportJson(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>

      {state.settings.privateMode && (
        <InlineAlert tone="info">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="size-3.5 text-[#A78BFA]" />
            Private Mode is active: persistent memory retrieval and candidate extraction are paused.
          </span>
        </InlineAlert>
      )}

      {errorMsg && (
        <InlineAlert tone="error" onDismiss={() => setErrorMsg(null)}>
          {errorMsg}
        </InlineAlert>
      )}

      <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="mb-3 font-display text-sm font-semibold text-[#E4E7EC]">
              Add Persistent Memory
            </h2>
            <form onSubmit={handleCreate} className="space-y-3">
              <Textarea
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                rows={3}
                placeholder="e.g. Prefer TypeScript examples with strict error handling..."
              />
              <div className="grid grid-cols-2 gap-2">
                <Select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                  aria-label="Memory category"
                >
                  {MEMORY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </Select>
                <Select
                  value={String(newImportance)}
                  onChange={(e) => setNewImportance(Number(e.target.value))}
                  aria-label="Memory importance"
                >
                  <option value="5">Importance 5 (Critical)</option>
                  <option value="4">Importance 4 (High)</option>
                  <option value="3">Importance 3 (Normal)</option>
                  <option value="2">Importance 2 (Low)</option>
                  <option value="1">Importance 1 (Hint)</option>
                </Select>
              </div>
              <Input
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="Optional tags (comma separated)"
              />
              <label className="flex items-center gap-2 text-xs text-[#94A3B8]">
                <input
                  type="checkbox"
                  checked={newPinned}
                  onChange={(e) => setNewPinned(e.target.checked)}
                  className="accent-[#38BDF8]"
                />
                Pin to top of relevant prompt retrieval
              </label>
              <Button type="submit" variant="primary" className="w-full">
                <Plus className="size-3.5" /> Save Memory
              </Button>
              <p className="text-[11px] text-[#64748B]">
                Secret protection active: API keys, tokens, private keys, and passwords are blocked
                automatically.
              </p>
            </form>
          </Card>

          <Card className="p-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-[#64748B]" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search memories or tags..."
                className="pl-8"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as MemoryCategory | "all")}
                aria-label="Filter category"
              >
                <option value="all">All Categories</option>
                {MEMORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
              <Select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "all" | "approved" | "pending" | "pinned")
                }
                aria-label="Filter status"
              >
                <option value="all">All Statuses</option>
                <option value="approved">Approved</option>
                <option value="pending">Pending Approval ({pendingCount})</option>
                <option value="pinned">Pinned ({pinnedCount})</option>
              </Select>
            </div>
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-2.5">
            {filtered.length === 0 ? (
              <EmptyState
                icon={<Brain className="size-5" />}
                title="No matching memories"
                description="Add explicit preferences, project facts, or workflow instructions. Candidates extracted from conversations will appear here for approval."
              />
            ) : (
              filtered.map((rec) => (
                <div key={rec.id} onClick={() => setSelectedId(rec.id)} className="cursor-pointer">
                  <Card
                    className={`p-4 transition-colors ${
                      selectedRecord?.id === rec.id
                        ? "border-[#38BDF8]/55 bg-[#171A20]"
                        : "hover:border-[#38BDF8]/30"
                    }`}
                  >
                    {editingId === rec.id ? (
                      <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                        <Textarea
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          rows={2}
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <Select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value as MemoryCategory)}
                          >
                            {MEMORY_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {CATEGORY_LABELS[c]}
                              </option>
                            ))}
                          </Select>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={async () => {
                              try {
                                const next = (await getBridge().memoryUpdateRecord(rec.id, {
                                  content: editContent,
                                  category: editCategory,
                                })) as DesktopAppState;
                                onRefreshState(next);
                                setEditingId(null);
                              } catch (err) {
                                setErrorMsg(err instanceof Error ? err.message : "Update failed.");
                              }
                            }}
                          >
                            Save
                          </Button>
                          <Button size="sm" onClick={() => setEditingId(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm leading-relaxed text-[#E2E8F0]">{rec.content}</p>
                          <div
                            className="flex shrink-0 items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {!rec.approved && (
                              <button
                                type="button"
                                title="Approve memory"
                                aria-label="Approve memory"
                                onClick={async () => {
                                  const next = (await getBridge().memoryUpdateRecord(rec.id, {
                                    approved: true,
                                  })) as DesktopAppState;
                                  onRefreshState(next);
                                  onNotify?.("success", "Memory approved");
                                }}
                                className="rounded p-1.5 text-emerald-400 hover:bg-emerald-500/10"
                              >
                                <Check className="size-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              title={rec.pinned ? "Unpin" : "Pin"}
                              aria-label={rec.pinned ? "Unpin memory" : "Pin memory"}
                              onClick={async () => {
                                const next = (await getBridge().memoryUpdateRecord(rec.id, {
                                  pinned: !rec.pinned,
                                })) as DesktopAppState;
                                onRefreshState(next);
                              }}
                              className={`rounded p-1.5 ${
                                rec.pinned
                                  ? "text-[#38BDF8] bg-[#38BDF8]/10"
                                  : "text-[#64748B] hover:text-[#E2E8F0]"
                              }`}
                            >
                              <Pin className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Edit"
                              aria-label="Edit memory"
                              onClick={() => {
                                setEditingId(rec.id);
                                setEditContent(rec.content);
                                setEditCategory(rec.category);
                              }}
                              className="rounded p-1.5 text-[#64748B] hover:text-[#38BDF8]"
                            >
                              <Pencil className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete"
                              aria-label="Delete memory"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              className="rounded p-1.5 text-[#64748B] hover:text-red-400"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#94A3B8]">
                          <StatusTag tone="cyan">{CATEGORY_LABELS[rec.category]}</StatusTag>
                          {!rec.approved && <StatusTag tone="violet">Pending Approval</StatusTag>}
                          {rec.pinned && <span className="text-[#38BDF8]">Pinned</span>}
                          <span>·</span>
                          <span className="tabular-nums">Importance {rec.importance}/5</span>
                          <span>·</span>
                          <span>{rec.sourceType}</span>
                          {rec.tags.length > 0 && (
                            <>
                              <span>·</span>
                              <span>{rec.tags.join(", ")}</span>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </Card>
                </div>
              ))
            )}
          </div>

          <Card className="p-4 h-fit">
            <div className="mb-3 flex items-center gap-2 border-b border-[#262A33] pb-2">
              <History className="size-4 text-[#38BDF8]" />
              <h3 className="font-display text-sm font-semibold text-[#E4E7EC]">
                Memory Inspector
              </h3>
            </div>
            {!selectedRecord ? (
              <p className="text-xs text-[#64748B]">
                Select a memory item to inspect metadata and revision history.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#64748B]">Category</div>
                  <div className="mt-0.5 text-[#E2E8F0]">
                    {CATEGORY_LABELS[selectedRecord.category]}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-[#94A3B8] tabular-nums">
                  <div>
                    <div className="text-[10px] uppercase text-[#64748B]">Created</div>
                    <div>{new Date(selectedRecord.createdAt).toLocaleDateString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-[#64748B]">Updated</div>
                    <div>{new Date(selectedRecord.updatedAt).toLocaleDateString()}</div>
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 font-mono text-[10px] uppercase text-[#64748B]">
                    Revision History ({selectedRecord.revisions.length})
                  </div>
                  {selectedRecord.revisions.length === 0 ? (
                    <p className="text-[#64748B]">No edits recorded yet.</p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {selectedRecord.revisions.map((rev) => (
                        <div
                          key={rev.id}
                          className="rounded-lg border border-[#262A33] bg-[#060709] p-2.5"
                        >
                          <div className="font-mono text-[10px] text-[#64748B]">
                            {new Date(rev.editedAt).toLocaleString()} · {rev.reason}
                          </div>
                          <div className="mt-1 text-[#CBD5E1]">{rev.content}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Delete persistent memory?"
        description="This permanently removes the selected memory and its revision history from local storage."
        confirmLabel="Delete Memory"
        tone="danger"
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (!confirmDeleteId) return;
          const id = confirmDeleteId;
          setConfirmDeleteId(null);
          void getBridge()
            .memoryDeleteRecord(id)
            .then((next) => {
              onRefreshState(next as DesktopAppState);
              onNotify?.("info", "Memory deleted");
            });
        }}
      />
    </div>
  );
}
