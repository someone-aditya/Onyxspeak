import { useMemo, useState } from "react";
import { CheckCircle2, Download, History, Play, Plus, Sparkles, Trash2 } from "lucide-react";
import type { CreatorCategory } from "../../../../shared/types";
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

export function CreatorStudioView({
  state,
  onRefreshState,
}: {
  state: DesktopAppState;
  onRefreshState: (next: DesktopAppState) => void;
}) {
  const activeProjects = state.projects.filter((p) => !p.deletedAt);
  const [selectedId, setSelectedId] = useState<string | null>(activeProjects[0]?.id ?? null);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<CreatorCategory>("website");
  const [newDesc, setNewDesc] = useState("");
  const [aiInstruction, setAiInstruction] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const project = activeProjects.find((p) => p.id === selectedId) ?? activeProjects[0] ?? null;
  const fileNames = useMemo(() => (project ? Object.keys(project.files) : []), [project]);
  const [selectedFile, setSelectedFile] = useState<string>(fileNames[0] ?? "");
  const activeFile =
    selectedFile && project?.files[selectedFile] !== undefined
      ? selectedFile
      : (fileNames[0] ?? "");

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
  };

  return (
    <div className="flex h-full flex-col bg-[#060709]">
      <div className="border-b border-[#262A33] bg-[#0F1014] px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-mono text-xs tracking-widest text-[#38BDF8] uppercase">
              Creator Studio
            </div>
            <h1 className="text-xl font-bold text-[#E2E8F0]">
              Build, Preview, Check & Export Real Projects
            </h1>
          </div>
          <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New project name"
              className="rounded-lg border border-[#262A33] bg-[#060709] px-3 py-1.5 text-xs text-[#E2E8F0]"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as CreatorCategory)}
              className="rounded-lg border border-[#262A33] bg-[#060709] px-2.5 py-1.5 text-xs text-[#E2E8F0]"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Goal / summary"
              className="rounded-lg border border-[#262A33] bg-[#060709] px-3 py-1.5 text-xs text-[#E2E8F0]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-[#060709]"
            >
              <Plus className="size-3.5" /> New Project
            </button>
          </form>
        </div>
        {statusMsg && <div className="mt-2 text-xs text-[#38BDF8]">{statusMsg}</div>}
      </div>

      {!project ? (
        <div className="p-8 text-sm text-[#94A3B8]">
          Create a project above to start coding, previewing, checking, and exporting ZIP bundles.
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[240px_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col border-r border-[#262A33] bg-[#0F1014] p-3">
            <select
              value={project.id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="mb-3 rounded-lg border border-[#262A33] bg-[#060709] px-2.5 py-1.5 text-xs text-[#E2E8F0]"
            >
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.category})
                </option>
              ))}
            </select>

            <div className="mb-2 font-mono text-[10px] tracking-wider text-[#94A3B8] uppercase">
              Files
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto">
              {fileNames.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setSelectedFile(f)}
                  className={`w-full truncate rounded px-2.5 py-1.5 text-left font-mono text-xs ${
                    activeFile === f
                      ? "bg-[#171A20] text-[#38BDF8]"
                      : "text-[#94A3B8] hover:text-[#E2E8F0]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <div className="mt-3 space-y-2 border-t border-[#262A33] pt-3 text-xs">
              <button
                type="button"
                onClick={async () => {
                  const res = (await getBridge().runProjectChecks(project.id)) as {
                    result: { passed: boolean; output: string };
                    state: DesktopAppState;
                  };
                  onRefreshState(res.state);
                  setStatusMsg(res.result.output);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#262A33] bg-[#171A20] px-3 py-1.5 text-[#E2E8F0]"
              >
                <CheckCircle2 className="size-3.5 text-[#38BDF8]" /> Run Checks
              </button>
              <button
                type="button"
                onClick={async () => {
                  const saved = (await getBridge().exportProjectZip(project.id)) as string | null;
                  if (saved) setStatusMsg(`Exported ZIP to ${saved}`);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-3 py-1.5 font-semibold text-[#060709]"
              >
                <Download className="size-3.5" /> Export ZIP
              </button>
              <button
                type="button"
                onClick={async () => {
                  const next = (await getBridge().deleteProject(project.id)) as DesktopAppState;
                  onRefreshState(next);
                  setSelectedId(null);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-red-300"
              >
                <Trash2 className="size-3.5" /> Move to Recovery
              </button>
            </div>
          </div>

          <div className="flex min-w-0 flex-col border-r border-[#262A33]">
            <div className="flex items-center justify-between border-b border-[#262A33] bg-[#0F1014] px-4 py-2 text-xs">
              <span className="font-mono text-[#E2E8F0]">{activeFile || "No file selected"}</span>
              {project.history.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    const prev = project.history[1] ?? project.history[0];
                    if (!prev) return;
                    const next = (await getBridge().restoreProjectSnapshot(
                      project.id,
                      prev.id,
                    )) as DesktopAppState;
                    onRefreshState(next);
                    setStatusMsg(`Restored snapshot: ${prev.note}`);
                  }}
                  className="inline-flex items-center gap-1 text-[#94A3B8] hover:text-[#38BDF8]"
                >
                  <History className="size-3.5" /> Revert Snapshot
                </button>
              )}
            </div>
            <textarea
              value={activeFile ? (project.files[activeFile] ?? "") : ""}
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
                } catch (err) {
                  setStatusMsg(err instanceof Error ? err.message : "AI update failed.");
                } finally {
                  setAiLoading(false);
                }
              }}
              className="flex gap-2 border-t border-[#262A33] bg-[#0F1014] p-3"
            >
              <input
                value={aiInstruction}
                onChange={(e) => setAiInstruction(e.target.value)}
                placeholder="Ask ONYX AI to build or modify this project..."
                className="flex-1 rounded-lg border border-[#262A33] bg-[#060709] px-3 py-1.5 text-xs text-[#E2E8F0]"
              />
              <button
                type="submit"
                disabled={aiLoading}
                className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-[#060709] disabled:opacity-50"
              >
                <Sparkles className="size-3.5" /> {aiLoading ? "Building..." : "AI Build"}
              </button>
            </form>
          </div>

          <div className="flex min-w-0 flex-col bg-[#060709]">
            <div className="flex items-center justify-between border-b border-[#262A33] bg-[#0F1014] px-4 py-2 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[#E2E8F0]">
                <Play className="size-3.5 text-[#38BDF8]" /> Live Sandboxed Preview
              </span>
              <span className="font-mono text-[10px] text-[#94A3B8]">{project.rootPath}</span>
            </div>
            {previewDoc ? (
              <iframe
                title="Creator Studio Preview"
                sandbox="allow-scripts"
                srcDoc={previewDoc}
                className="flex-1 bg-[#060709]"
              />
            ) : (
              <div className="p-6 text-xs text-[#94A3B8]">
                This project category ({project.category}) has no HTML/SVG entry preview. Edit files
                on the left or export ZIP.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
