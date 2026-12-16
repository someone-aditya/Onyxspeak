import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileOutput,
  History,
  Monitor,
  Play,
  Plus,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Wand2,
} from "lucide-react";
import type {
  CreatorCapabilityInfo,
  CreatorCategory,
  OutputFormat,
} from "../../../../shared/types";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  Select,
  StatusTag,
} from "../components/ui/Primitives";
import type { ToastItem } from "../components/ui/ToastContainer";
import { getBridge, type DesktopAppState } from "../types";

const CATEGORIES: Array<{ id: CreatorCategory; label: string }> = [
  { id: "website", label: "Website" },
  { id: "web-app", label: "Web Application" },
  { id: "desktop-app", label: "Desktop App" },
  { id: "mobile-app", label: "Mobile App" },
  { id: "game", label: "Game" },
  { id: "document", label: "Document" },
  { id: "presentation", label: "Presentation" },
  { id: "design", label: "Graphic Design" },
  { id: "code-project", label: "Code Project" },
  { id: "image", label: "Vector Image" },
];

type PreviewViewport = "desktop" | "tablet" | "mobile";

export function CreatorStudioView({
  state,
  onRefreshState,
  onNotify,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
  onNotify?: (tone: ToastItem["tone"], title: string, detail?: string) => void;
}) {
  const activeProjects = state.projects.filter((p) => !p.deletedAt);
  const [selectedId, setSelectedId] = useState<string | null>(activeProjects[0]?.id ?? null);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<CreatorCategory>("website");
  const [newDesc, setNewDesc] = useState("");
  const [aiInstruction, setAiInstruction] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<PreviewViewport>("desktop");
  const [capabilities, setCapabilities] = useState<CreatorCapabilityInfo[]>([]);

  useEffect(() => {
    void getBridge()
      .creatorGetCapabilities()
      .then((cap) => setCapabilities(cap as CreatorCapabilityInfo[]))
      .catch(() => {});
  }, []);

  const project = activeProjects.find((p) => p.id === selectedId) ?? activeProjects[0] ?? null;
  const fileNames = useMemo(() => (project ? Object.keys(project.files) : []), [project]);
  const [selectedFile, setSelectedFile] = useState<string>(fileNames[0] ?? "");
  const activeFile =
    selectedFile && project?.files[selectedFile] !== undefined
      ? selectedFile
      : (fileNames[0] ?? "");

  const activeContent = activeFile ? (project?.files[activeFile] ?? "") : "";
  const activeLineCount = activeContent ? activeContent.split(/\r?\n/).length : 0;

  const previewDoc = useMemo(() => {
    if (!project || !project.entryHtmlPath) return null;
    const raw = project.files[project.entryHtmlPath];
    if (!raw) return null;
    if (project.entryHtmlPath.endsWith(".svg")) {
      return `<!doctype html><html><body style="margin:0;background:#060709;display:grid;place-items:center;min-height:100vh">${raw}</body></html>`;
    }
    const css = project.files["styles.css"] ? `<style>${project.files["styles.css"]}</style>` : "";
    const js = project.files["app.js"]
      ? `<script>${project.files["app.js"]}</script>`
      : project.files["game.js"]
        ? `<script>${project.files["game.js"]}</script>`
        : "";
    return raw.replace("</head>", `${css}</head>`).replace("</body>", `${js}</body>`);
  }, [project]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const next = (await getBridge().createProject(
      newName,
      newCategory,
      newDesc,
    )) as DesktopAppState;
    onRefreshState(next);
    setSelectedId(next.projects[0]?.id ?? null);
    setNewName("");
    setNewDesc("");
    setStatusMsg("Project scaffolded on disk.");
    onNotify?.("success", "Project created", newName);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#060709]">
      <div className="space-y-3 border-b border-[#262A33] bg-[#0F1014] px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] tracking-[0.18em] text-[#38BDF8] uppercase">
                Creator Studio
              </span>
              <StatusTag tone="neutral">Local Workspace</StatusTag>
            </div>
            <h1 className="font-display text-xl font-bold text-[#E4E7EC]">
              Build, Preview, Check &amp; Export Real Projects
            </h1>
            <p className="text-[11px] text-[#94A3B8]">
              {capabilities.length > 0
                ? capabilities
                    .map((c) => `${c.label}: ${c.supported ? "Ready" : "Unavailable"}`)
                    .join(" · ")
                : "Code, Web, SVG & Document workspaces are powered by your configured AI model. Raster image, audio & video generation backends are not configured."}
            </p>
          </div>
          <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New project name"
              className="w-44"
            />
            <Select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as CreatorCategory)}
              aria-label="Project category"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
            <Input
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Goal / summary"
              className="w-48"
            />
            <Button type="submit" variant="primary" size="md">
              <Plus className="size-3.5" /> New Project
            </Button>
          </form>
        </div>
        {statusMsg && (
          <InlineAlert tone="info" onDismiss={() => setStatusMsg(null)}>
            {statusMsg}
          </InlineAlert>
        )}
      </div>

      {!project ? (
        <div className="p-8">
          <EmptyState
            icon={<Wand2 className="size-5" />}
            title="No Creator Studio project selected"
            description="Create a website, web app, desktop app, game, or document above to inspect files, run checks, preview live output, and export ZIP bundles."
          />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[250px_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col border-r border-[#262A33] bg-[#0F1014] p-3">
            <Select
              value={project.id}
              onChange={(e) => setSelectedId(e.target.value)}
              aria-label="Select active project"
              className="mb-3 w-full"
            >
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.category})
                </option>
              ))}
            </Select>

            <div className="mb-2 flex items-center justify-between font-mono text-[10px] tracking-wider text-[#94A3B8] uppercase">
              <span>Files</span>
              <span className="tabular-nums text-[#E2E8F0]">{fileNames.length}</span>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto">
              {fileNames.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setSelectedFile(f)}
                  className={`w-full truncate rounded-md px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                    activeFile === f
                      ? "bg-[#171A20] text-[#38BDF8] ring-1 ring-[#38BDF8]/35"
                      : "text-[#94A3B8] hover:bg-[#171A20]/50 hover:text-[#E2E8F0]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <div className="mt-3 space-y-2 border-t border-[#262A33] pt-3">
              <Button
                className="w-full"
                onClick={async () => {
                  const res = (await getBridge().runProjectChecks(project.id)) as {
                    result: { passed: boolean; output: string };
                    state: DesktopAppState;
                  };
                  onRefreshState(res.state);
                  setStatusMsg(res.result.output);
                  onNotify?.(
                    res.result.passed ? "success" : "warning",
                    res.result.passed ? "Project checks passed" : "Check reported issues",
                  );
                }}
              >
                <CheckCircle2 className="size-3.5 text-[#38BDF8]" /> Run Checks
              </Button>
              <Button
                variant="primary"
                className="w-full"
                onClick={async () => {
                  const saved = (await getBridge().exportProjectZip(project.id)) as string | null;
                  if (saved) {
                    setStatusMsg(`Exported ZIP to ${saved}`);
                    onNotify?.("success", "ZIP exported", saved);
                  }
                }}
              >
                <Download className="size-3.5" /> Export ZIP
              </Button>
              {activeFile && (
                <div className="grid grid-cols-2 gap-1.5">
                  {(["pdf", "docx", "md", "txt"] as OutputFormat[]).map((fmt) => (
                    <Button
                      key={fmt}
                      size="sm"
                      onClick={async () => {
                        try {
                          const res = (await getBridge().outputExportDialog({
                            title: `${project.name} - ${activeFile}`,
                            format: fmt,
                            content: activeContent,
                            sourceType: "creator",
                            sourceId: project.id,
                          })) as { record: { filePath: string }; state: DesktopAppState } | null;
                          if (!res) return;
                          onRefreshState(res.state);
                          setStatusMsg(`Exported ${fmt.toUpperCase()} to ${res.record.filePath}`);
                          onNotify?.(
                            "success",
                            `Exported ${fmt.toUpperCase()}`,
                            res.record.filePath,
                          );
                        } catch (err) {
                          onNotify?.(
                            "error",
                            "Export failed",
                            err instanceof Error ? err.message : undefined,
                          );
                        }
                      }}
                    >
                      <FileOutput className="size-3" /> {fmt.toUpperCase()}
                    </Button>
                  ))}
                </div>
              )}
              <Button variant="danger" className="w-full" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="size-3.5" /> Move to Recovery
              </Button>
            </div>
          </div>

          <div className="flex min-w-0 flex-col border-r border-[#262A33]">
            <div className="flex items-center justify-between gap-2 border-b border-[#262A33] bg-[#0F1014] px-4 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="truncate font-mono text-[#E2E8F0]">
                  {activeFile || "No file selected"}
                </span>
                {activeFile && (
                  <span className="shrink-0 font-mono text-[10px] text-[#64748B] tabular-nums">
                    {activeLineCount} lines
                  </span>
                )}
              </div>
              {project.history.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const prev = project.history[1] ?? project.history[0];
                    if (!prev) return;
                    const next = (await getBridge().restoreProjectSnapshot(
                      project.id,
                      prev.id,
                    )) as DesktopAppState;
                    onRefreshState(next);
                    setStatusMsg(`Restored snapshot: ${prev.note}`);
                    onNotify?.("info", "Snapshot restored", prev.note);
                  }}
                >
                  <History className="size-3.5" /> Revert Snapshot
                </Button>
              )}
            </div>
            <textarea
              value={activeContent}
              onChange={async (e) => {
                if (!activeFile) return;
                const next = (await getBridge().updateProjectFile(
                  project.id,
                  activeFile,
                  e.target.value,
                )) as DesktopAppState;
                onRefreshState(next);
              }}
              spellCheck={false}
              className="flex-1 resize-none bg-[#060709] p-4 font-mono text-xs leading-relaxed text-[#E2E8F0] focus:outline-none"
            />
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!aiInstruction.trim() || aiLoading) return;
                setAiLoading(true);
                setStatusMsg(null);
                try {
                  const next = (await getBridge().generateProjectWithAi(
                    project.id,
                    aiInstruction,
                  )) as DesktopAppState;
                  onRefreshState(next);
                  setAiInstruction("");
                  setStatusMsg("AI updated project files and created a snapshot.");
                  onNotify?.("success", "AI updated project files");
                } catch (err) {
                  setStatusMsg(err instanceof Error ? err.message : "AI update failed.");
                } finally {
                  setAiLoading(false);
                }
              }}
              className="flex gap-2 border-t border-[#262A33] bg-[#0F1014] p-3"
            >
              <Input
                value={aiInstruction}
                onChange={(e) => setAiInstruction(e.target.value)}
                placeholder="Ask ONYX AI to build or modify this project..."
                className="flex-1"
              />
              <Button type="submit" variant="primary" loading={aiLoading}>
                {!aiLoading && <Sparkles className="size-3.5" />}
                {aiLoading ? "Building..." : "AI Build"}
              </Button>
            </form>
          </div>

          <div className="flex min-w-0 flex-col bg-[#060709]">
            <div className="flex items-center justify-between gap-2 border-b border-[#262A33] bg-[#0F1014] px-4 py-2 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[#E2E8F0] whitespace-nowrap">
                <Play className="size-3.5 text-[#38BDF8]" /> Sandboxed Preview
              </span>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant={previewViewport === "desktop" ? "accent-outline" : "ghost"}
                  onClick={() => setPreviewViewport("desktop")}
                  aria-label="Desktop viewport"
                  title="Desktop viewport (100%)"
                >
                  <Monitor className="size-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant={previewViewport === "tablet" ? "accent-outline" : "ghost"}
                  onClick={() => setPreviewViewport("tablet")}
                  aria-label="Tablet viewport"
                  title="Tablet viewport (768px)"
                >
                  <Tablet className="size-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant={previewViewport === "mobile" ? "accent-outline" : "ghost"}
                  onClick={() => setPreviewViewport("mobile")}
                  aria-label="Mobile viewport"
                  title="Mobile viewport (390px)"
                >
                  <Smartphone className="size-3.5" />
                </Button>
              </div>
              <span className="hidden truncate font-mono text-[10px] text-[#94A3B8] xl:inline">
                {project.rootPath}
              </span>
            </div>
            {previewDoc ? (
              <div className="flex flex-1 items-stretch justify-center overflow-auto bg-[#060709] p-2">
                <iframe
                  title="Creator Studio Preview"
                  sandbox="allow-scripts"
                  srcDoc={previewDoc}
                  className={`h-full rounded-lg border border-[#262A33] bg-[#060709] transition-all duration-200 ${
                    previewViewport === "mobile"
                      ? "w-[390px] max-w-full"
                      : previewViewport === "tablet"
                        ? "w-[768px] max-w-full"
                        : "w-full"
                  }`}
                />
              </div>
            ) : (
              <div className="p-6 text-xs text-[#94A3B8]">
                This project category ({project.category}) has no HTML/SVG entry preview. Edit files
                on the left or export ZIP.
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete && project !== null}
        title="Move project to Recovery Centre?"
        description={
          project
            ? `"${project.name}" will move to Settings → Backup & Recovery where you can restore it anytime.`
            : ""
        }
        confirmLabel="Move to Recovery"
        tone="warning"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          if (!project) return;
          const id = project.id;
          setConfirmDelete(false);
          void getBridge()
            .deleteProject(id)
            .then((next) => {
              onRefreshState(next as DesktopAppState);
              setSelectedId(null);
              onNotify?.("info", "Moved project to Recovery Centre");
            });
        }}
      />
    </div>
  );
}
