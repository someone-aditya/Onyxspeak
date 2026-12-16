import { useEffect, useState } from "react";
import {
  Check,
  Code2,
  FolderOpen,
  GitCompare,
  Play,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type {
  CodeFileEntry,
  CodePatchHunk,
  CodeSearchMatch,
  DetectedTestCommand,
} from "../../../../shared/types";
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  StatusTag,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

export function CodingStudioView({
  state,
  onRefreshState,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const rootPath = state.codingWorkspace.projectRootPath;
  const [tree, setTree] = useState<CodeFileEntry[]>([]);
  const [activeRelPath, setActiveRelPath] = useState<string | null>(
    state.codingWorkspace.activeFilePath,
  );
  const [fileContent, setFileContent] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMatches, setSearchMatches] = useState<CodeSearchMatch[]>([]);

  const [aiQuestion, setAiQuestion] = useState("");
  const [analysisText, setAnalysisText] = useState<string | null>(null);
  const [patchInstruction, setPatchInstruction] = useState("");
  const [busy, setBusy] = useState(false);

  const [tests, setTests] = useState<DetectedTestCommand[]>([]);
  const [runningTestId, setRunningTestId] = useState<string | null>(null);

  const refreshTreeAndTests = async () => {
    if (!rootPath) return;
    try {
      const [entries, detected] = await Promise.all([
        getBridge().codingGetTree(3),
        getBridge().codingDetectTests(),
      ]);
      setTree(entries as CodeFileEntry[]);
      setTests(detected as DetectedTestCommand[]);
    } catch {
      // ignore if workspace unavailable
    }
  };

  useEffect(() => {
    void refreshTreeAndTests();
  }, [rootPath]);

  const openFile = async (relPath: string) => {
    try {
      const res = (await getBridge().codingReadFile(relPath)) as {
        file: { relativePath: string; content: string };
        state: DesktopAppState;
      };
      setActiveRelPath(res.file.relativePath);
      setFileContent(res.file.content);
      onRefreshState(res.state);
    } catch (err) {
      onNotify?.("error", "Cannot read file", err instanceof Error ? err.message : undefined);
    }
  };

  const renderTree = (entries: CodeFileEntry[], depth = 0) =>
    entries.map((entry) => (
      <div key={entry.relativePath}>
        {entry.isDirectory ? (
          <div>
            <div
              style={{ paddingLeft: `${depth * 10 + 8}px` }}
              className="py-1 font-mono text-[11px] font-semibold text-[#94A3B8]"
            >
              {entry.name}/
            </div>
            {entry.children && renderTree(entry.children, depth + 1)}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void openFile(entry.relativePath)}
            style={{ paddingLeft: `${depth * 10 + 12}px` }}
            className={`w-full truncate rounded py-1 pr-2 text-left font-mono text-xs transition-colors ${
              activeRelPath === entry.relativePath
                ? "bg-[#171A20] text-[#38BDF8]"
                : "text-[#94A3B8] hover:bg-[#171A20]/50 hover:text-[#E2E8F0]"
            }`}
          >
            {entry.name}
          </button>
        )}
      </div>
    ));

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#060709] p-6 space-y-4">
      <PageHeader
        eyebrow="Alpha 9 · Coding Studio"
        title="Confined Workspace, AI Patch Proposals & Allowlisted Tests"
        description="Realpath-confined file inspection, read-only explain/debug, explicit approval patches with revert, and detected test runners."
        actions={
          <Button
            variant="primary"
            onClick={async () => {
              const res = (await getBridge().codingSelectRootDialog()) as {
                state: DesktopAppState;
              } | null;
              if (res) {
                onRefreshState(res.state);
                onNotify?.("success", "Coding workspace folder selected");
              }
            }}
          >
            <FolderOpen className="size-3.5" /> {rootPath ? "Change Folder" : "Select Folder"}
          </Button>
        }
      />

      {!rootPath ? (
        <EmptyState
          icon={<Code2 className="size-5" />}
          title="No coding workspace folder selected"
          description="Choose a project directory to browse files, run read-only code review, review diff patches before writing, and execute detected project tests."
        />
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)_360px]">
          <Card className="flex min-h-0 flex-col p-3 space-y-3">
            <div className="truncate font-mono text-[10px] text-[#38BDF8]" title={rootPath}>
              {rootPath}
            </div>
            <div className="flex gap-1.5">
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workspace..."
              />
              <Button
                size="sm"
                onClick={async () => {
                  const res = (await getBridge().codingSearch(searchQuery)) as CodeSearchMatch[];
                  setSearchMatches(res);
                }}
              >
                <Search className="size-3.5" />
              </Button>
            </div>

            {searchMatches.length > 0 && (
              <div className="max-h-32 space-y-1 overflow-y-auto border-b border-[#262A33] pb-2">
                {searchMatches.map((m, idx) => (
                  <button
                    key={`${m.relativePath}-${m.line}-${idx}`}
                    type="button"
                    onClick={() => void openFile(m.relativePath)}
                    className="w-full truncate rounded bg-[#060709] px-2 py-1 text-left font-mono text-[10px] text-[#94A3B8] hover:text-[#38BDF8]"
                  >
                    {m.relativePath}:{m.line} — {m.preview}
                  </button>
                ))}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto">{renderTree(tree)}</div>

            <div className="border-t border-[#262A33] pt-2 space-y-1.5">
              <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                Allowlisted Tests ({tests.length})
              </div>
              {tests.map((cmd) => (
                <Button
                  key={cmd.id}
                  size="sm"
                  className="w-full justify-between"
                  loading={runningTestId === cmd.id}
                  onClick={async () => {
                    setRunningTestId(cmd.id);
                    try {
                      const res = (await getBridge().codingRunTests(cmd.id, true)) as {
                        record: { exitCode: number | null; commandLabel: string };
                        state: DesktopAppState;
                      };
                      onRefreshState(res.state);
                      onNotify?.(
                        res.record.exitCode === 0 ? "success" : "warning",
                        `${res.record.commandLabel} exited (${res.record.exitCode ?? "null"})`,
                      );
                    } finally {
                      setRunningTestId(null);
                    }
                  }}
                >
                  <span className="truncate font-mono">{cmd.label}</span>
                  <Play className="size-3" />
                </Button>
              ))}
            </div>
          </Card>

          <Card className="flex min-h-0 flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#262A33] bg-[#0F1014] px-4 py-2 text-xs">
              <span className="font-mono text-[#E2E8F0]">
                {activeRelPath ?? "Select a file from the workspace tree"}
              </span>
              {activeRelPath && (
                <Button
                  size="sm"
                  variant="accent-outline"
                  onClick={async () => {
                    const res = (await getBridge().codingSaveFile(activeRelPath, fileContent)) as {
                      state: DesktopAppState;
                    };
                    onRefreshState(res.state);
                    onNotify?.("success", "Saved file", activeRelPath);
                  }}
                >
                  <Save className="size-3.5" /> Save
                </Button>
              )}
            </div>
            <textarea
              value={fileContent}
              onChange={(e) => setFileContent(e.target.value)}
              spellCheck={false}
              disabled={!activeRelPath}
              className="min-h-0 flex-1 resize-none bg-[#060709] p-4 font-mono text-xs leading-relaxed text-[#E2E8F0] focus:outline-none"
            />
          </Card>

          <Card className="flex min-h-0 flex-col p-3 space-y-3 overflow-y-auto">
            <div className="space-y-2">
              <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                Read-Only Explain / Debug
              </div>
              <div className="flex gap-1.5">
                <Input
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  placeholder="Ask about bugs, architecture, or types..."
                />
                <Button
                  size="sm"
                  loading={busy}
                  disabled={!activeRelPath}
                  onClick={async () => {
                    if (!activeRelPath) return;
                    setBusy(true);
                    try {
                      const res = (await getBridge().codingExplainFile(
                        activeRelPath,
                        aiQuestion,
                      )) as { analysis: string };
                      setAnalysisText(res.analysis);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Sparkles className="size-3.5" />
                </Button>
              </div>
              {analysisText && (
                <div className="max-h-40 overflow-y-auto rounded border border-[#262A33] bg-[#060709] p-2.5 text-[11px] text-[#E2E8F0] whitespace-pre-wrap">
                  {analysisText}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-[#262A33] pt-3">
              <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                Propose Patch (Approval Required)
              </div>
              <div className="flex gap-1.5">
                <Input
                  value={patchInstruction}
                  onChange={(e) => setPatchInstruction(e.target.value)}
                  placeholder="Describe change to propose as patch..."
                />
                <Button
                  size="sm"
                  variant="primary"
                  loading={busy}
                  disabled={!activeRelPath || !patchInstruction.trim()}
                  onClick={async () => {
                    if (!activeRelPath) return;
                    setBusy(true);
                    try {
                      const res = (await getBridge().codingProposePatch(
                        activeRelPath,
                        patchInstruction,
                      )) as { state: DesktopAppState };
                      onRefreshState(res.state);
                      setPatchInstruction("");
                      onNotify?.("info", "Patch proposal created for review");
                    } catch (err) {
                      onNotify?.(
                        "error",
                        "Patch proposal failed",
                        err instanceof Error ? err.message : undefined,
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <GitCompare className="size-3.5" />
                </Button>
              </div>
            </div>

            <div className="space-y-2 border-t border-[#262A33] pt-3">
              <div className="font-mono text-[10px] tracking-wider text-[#64748B] uppercase">
                Patch Queue ({state.codePatches.length})
              </div>
              {state.codePatches.slice(0, 6).map((p: CodePatchHunk) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-[#262A33] bg-[#060709] p-2.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[#E2E8F0]">{p.relativePath}</span>
                    <StatusTag
                      tone={
                        p.status === "approved"
                          ? "success"
                          : p.status === "pending"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {p.status}
                    </StatusTag>
                  </div>
                  <pre className="max-h-28 overflow-auto rounded bg-[#0F1014] p-2 font-mono text-[10px] text-[#94A3B8]">
                    {p.diffPreview}
                  </pre>
                  <div className="flex gap-1.5">
                    {p.status === "pending" && (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={async () => {
                            const res = (await getBridge().codingApprovePatch(p.id)) as {
                              state: DesktopAppState;
                            };
                            onRefreshState(res.state);
                            if (p.relativePath === activeRelPath) void openFile(p.relativePath);
                            onNotify?.("success", "Patch applied");
                          }}
                        >
                          <Check className="size-3" /> Apply
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={async () => {
                            const next = (await getBridge().codingRejectPatch(
                              p.id,
                            )) as DesktopAppState;
                            onRefreshState(next);
                          }}
                        >
                          <X className="size-3" /> Reject
                        </Button>
                      </>
                    )}
                    {p.status === "approved" && (
                      <Button
                        size="sm"
                        onClick={async () => {
                          const res = (await getBridge().codingRevertPatch(p.id)) as {
                            state: DesktopAppState;
                          };
                          onRefreshState(res.state);
                          if (p.relativePath === activeRelPath) void openFile(p.relativePath);
                          onNotify?.("info", "Patch reverted on disk");
                        }}
                      >
                        <RotateCcw className="size-3" /> Revert
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
