import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import type { CreatorCapabilityInfo, CreatorCategory, CreatorProject } from "../../../shared/types";
import type { OnyxCore } from "../core";
import type { LocalDatabase } from "../database/store";
import type { IntelligenceEngine } from "./intelligence";
import type { ProviderManager } from "./providers/manager";

function safeJoinInside(rootDir: string, relPath: string): string {
  const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  const resolved = path.resolve(rootDir, normalized);
  const rootResolved = path.resolve(rootDir);
  if (resolved !== rootResolved && !resolved.startsWith(rootResolved + path.sep)) {
    throw new Error(`Unsafe path outside project root: ${relPath}`);
  }
  return resolved;
}

function buildStarterFiles(
  name: string,
  category: CreatorCategory,
  description: string,
): {
  files: Record<string, string>;
  entryHtmlPath: string | null;
  plan: string[];
} {
  const safeTitle = name.replace(/[<>&"]/g, "");
  const baseCss = `:root { color-scheme: dark; --bg: #060709; --card: #0F1014; --border: #262A33; --text: #E2E8F0; --cyan: #38BDF8; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; background: var(--bg); color: var(--text); padding: 2rem; }
.card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 1.5rem; max-width: 820px; margin: 0 auto; }
h1 { margin-top: 0; color: var(--text); }
.accent { color: var(--cyan); font-size: 0.75rem; letter-spacing: 0.14em; text-transform: uppercase; }`;

  if (category === "website" || category === "web-app" || category === "design") {
    return {
      entryHtmlPath: "index.html",
      plan: [
        "Define responsive layout and design tokens",
        "Implement semantic HTML structure and interactive logic",
        "Validate HTML/CSS/JS syntax and export static bundle",
      ],
      files: {
        "index.html": `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <main class="card">
    <div class="accent">${category}</div>
    <h1>${safeTitle}</h1>
    <p>${description || "Generated in ONYX Creator Studio."}</p>
    <button id="actionBtn" type="button">Run Action</button>
    <p id="status"></p>
  </main>
  <script src="./app.js"></script>
</body>
</html>`,
        "styles.css": `${baseCss}\nbutton { background: #38BDF8; color: #060709; border: 0; padding: 0.65rem 1.1rem; border-radius: 8px; font-weight: 600; cursor: pointer; }`,
        "app.js": `document.getElementById("actionBtn")?.addEventListener("click", () => {
  const el = document.getElementById("status");
  if (el) el.textContent = "Interactive runtime active at " + new Date().toLocaleTimeString();
});`,
      },
    };
  }

  if (category === "game") {
    return {
      entryHtmlPath: "index.html",
      plan: [
        "Initialize 60fps HTML5 Canvas game loop",
        "Implement keyboard controls and collision scoring",
        "Test frame loop and export playable package",
      ],
      files: {
        "index.html": `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>body{margin:0;background:#060709;color:#E2E8F0;display:grid;place-items:center;min-height:100vh;font-family:system-ui}canvas{border:1px solid #262A33;border-radius:10px;background:#0F1014}</style>
</head>
<body>
  <div>
    <div style="margin-bottom:8px;display:flex;justify-content:space-between"><strong>${safeTitle}</strong><span id="score">Score: 0</span></div>
    <canvas id="game" width="560" height="340"></canvas>
  </div>
  <script src="./game.js"></script>
</body>
</html>`,
        "game.js": `const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
let px = 280, py = 290, tx = 140, ty = 60, score = 0;
const keys = new Set();
window.addEventListener("keydown", (e) => keys.add(e.key));
window.addEventListener("keyup", (e) => keys.delete(e.key));
function loop() {
  if (keys.has("ArrowLeft") || keys.has("a")) px -= 4;
  if (keys.has("ArrowRight") || keys.has("d")) px += 4;
  if (keys.has("ArrowUp") || keys.has("w")) py -= 4;
  if (keys.has("ArrowDown") || keys.has("s")) py += 4;
  px = Math.max(16, Math.min(544, px));
  py = Math.max(16, Math.min(324, py));
  if (Math.hypot(px - tx, py - ty) < 24) {
    score += 1;
    scoreEl.textContent = "Score: " + score;
    tx = 30 + Math.random() * 500;
    ty = 30 + Math.random() * 280;
  }
  ctx.clearRect(0, 0, 560, 340);
  ctx.fillStyle = "#38BDF8"; ctx.beginPath(); ctx.arc(tx, ty, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#E2E8F0"; ctx.beginPath(); ctx.arc(px, py, 14, 0, Math.PI * 2); ctx.fill();
  requestAnimationFrame(loop);
}
loop();`,
      },
    };
  }

  if (category === "presentation") {
    return {
      entryHtmlPath: "slides.html",
      plan: [
        "Outline slide sequence and key points",
        "Build keyboard-navigable HTML slide deck",
        "Export self-contained presentation deck",
      ],
      files: {
        "slides.html": `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>${safeTitle}</title><style>${baseCss}.slide{min-height:70vh;display:flex;flex-direction:column;justify-content:center}</style></head>
<body>
  <div class="card slide">
    <div class="accent">Presentation Deck</div>
    <h1 id="slideTitle">${safeTitle}</h1>
    <p id="slideBody">${description || "Use Next / Prev to navigate slides."}</p>
    <div style="margin-top:1.5rem;display:flex;gap:8px"><button onclick="step(-1)">Prev</button><button onclick="step(1)">Next</button><span id="num" style="margin-left:auto;opacity:0.7">1 / 3</span></div>
  </div>
  <script>
    const slides = [
      { t: ${JSON.stringify(safeTitle)}, b: ${JSON.stringify(description || "Overview and objectives.")} },
      { t: "Architecture & Approach", b: "Modular structure, local-first privacy, and measurable deliverables." },
      { t: "Next Milestones", b: "Review outputs, iterate with AI feedback, and export package." }
    ];
    let i = 0;
    function step(d){ i = (i + d + slides.length) % slides.length; document.getElementById("slideTitle").textContent = slides[i].t; document.getElementById("slideBody").textContent = slides[i].b; document.getElementById("num").textContent = (i+1) + " / " + slides.length; }
  </script>
</body>
</html>`,
      },
    };
  }

  if (category === "document") {
    return {
      entryHtmlPath: null,
      plan: ["Structure document sections", "Draft clear content", "Export Markdown / text file"],
      files: {
        "document.md": `# ${safeTitle}\n\n${description || "Document created in ONYX Creator Studio."}\n\n## Overview\n\n- Created: ${new Date().toISOString().slice(0, 10)}\n\n## Details\n\nEdit this document directly or ask ONYX to expand specific sections.\n`,
      },
    };
  }

  if (category === "desktop-app") {
    return {
      entryHtmlPath: "index.html",
      plan: [
        "Scaffold Electron main, preload, and renderer files",
        "Verify package.json and security flags (contextIsolation: true)",
        "Export ZIP source package (Windows/macOS installer requires electron-builder in target OS)",
      ],
      files: {
        "package.json": JSON.stringify(
          {
            name: name.toLowerCase().replace(/[^a-z0-9-]+/g, "-") || "onyx-desktop-project",
            version: "0.1.0",
            main: "main.js",
            scripts: { start: "electron ." },
          },
          null,
          2,
        ),
        "main.js": `const { app, BrowserWindow } = require("electron");
app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile("index.html");
});`,
        "index.html": `<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title><style>${baseCss}</style></head><body><div class="card"><div class="accent">Electron Desktop App</div><h1>${safeTitle}</h1><p>${description || "Ready for Electron runtime."}</p></div></body></html>`,
      },
    };
  }

  if (category === "image") {
    return {
      entryHtmlPath: "artwork.svg",
      plan: ["Generate scalable vector graphic", "Preview SVG output", "Export SVG asset"],
      files: {
        "artwork.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480">
  <rect width="800" height="480" fill="#060709" />
  <circle cx="400" cy="240" r="140" fill="none" stroke="#38BDF8" stroke-width="3" />
  <circle cx="400" cy="240" r="90" fill="none" stroke="#E2E8F0" stroke-opacity="0.5" stroke-width="1.5" />
  <text x="400" y="246" text-anchor="middle" fill="#E2E8F0" font-family="system-ui" font-size="24">${safeTitle}</text>
</svg>`,
      },
    };
  }

  return {
    entryHtmlPath: null,
    plan: [
      "Initialize project files",
      "Implement modular source code",
      "Validate syntax and export archive",
    ],
    files: {
      "README.md": `# ${safeTitle}\n\nCategory: ${category}\n\n${description}\n`,
      "src/index.ts": `export function main(): string {\n  return ${JSON.stringify(`Hello from ${safeTitle}`)};\n}\n`,
    },
  };
}

export class CreatorStudioService {
  private readonly db: LocalDatabase;
  private readonly providers: ProviderManager;
  private readonly intelligence?: IntelligenceEngine;
  private readonly core?: OnyxCore;

  constructor(
    db: LocalDatabase,
    providers: ProviderManager,
    intelligence?: IntelligenceEngine,
    core?: OnyxCore,
  ) {
    this.db = db;
    this.providers = providers;
    this.intelligence = intelligence;
    this.core = core;
    this.core?.modules.register({
      id: "creator-studio",
      name: "CreatorStudioService",
      version: "1.0.0-beta.1",
      status: "ready",
      detail:
        "Web/app/document/SVG project scaffolding, AI generation, snapshot history, and ZIP export",
      capabilities: [
        "writing-and-docs",
        "web-app-scaffold",
        "svg-vector-graphics",
        "honest-media-capabilities",
      ],
    });
  }

  getMediaCapabilities(voiceTtsAvailable = true): CreatorCapabilityInfo[] {
    const snap = this.db.getSnapshot();
    const hasTextProvider = Object.values(snap.providers).some(
      (p) => p.enabled && (p.kind === "local" || p.hasApiKey),
    );
    return [
      {
        workspace: "writing",
        label: "Writing & Documents",
        supported: true,
        providerBacked: hasTextProvider,
        summary: hasTextProvider
          ? "Draft, edit, check, and export Markdown, TXT, PDF, and DOCX documents."
          : "Local document scaffolding & export active (configure an AI provider for AI drafting).",
        unavailableReason: null,
      },
      {
        workspace: "code",
        label: "Web, App & Presentation Builders",
        supported: true,
        providerBacked: hasTextProvider,
        summary:
          "Interactive HTML/CSS/JS websites, games, slides, Electron scaffolds & sandboxed preview.",
        unavailableReason: null,
      },
      {
        workspace: "image",
        label: "Vector SVG Artwork (Raster AI Unavailable)",
        supported: true,
        providerBacked: false,
        summary: "Scalable SVG artwork authoring & live preview are supported.",
        unavailableReason:
          "Photorealistic AI raster image generation (Diffusion/DALL-E/Imagen) is not configured in this build.",
      },
      {
        workspace: "audio",
        label: "Voice Readback (AI Music/Cloning Unavailable)",
        supported: voiceTtsAvailable,
        providerBacked: false,
        summary: voiceTtsAvailable
          ? "OS Speech Synthesis script readback is active."
          : "OS speech synthesis unavailable on this host.",
        unavailableReason:
          "Generative AI music synthesis and voice cloning backends are not configured.",
      },
      {
        workspace: "video",
        label: "Video Generation",
        supported: false,
        providerBacked: false,
        summary: "Video generation backend unavailable.",
        unavailableReason:
          "AI video synthesis is not configured; ONYX never returns fake video renders.",
      },
    ];
  }

  list(includeDeleted = false): CreatorProject[] {
    const all = this.db.getSnapshot().projects;
    return includeDeleted ? all : all.filter((p) => !p.deletedAt);
  }

  private writeFilesToDisk(rootPath: string, files: Record<string, string>): void {
    fs.mkdirSync(rootPath, { recursive: true });
    for (const [relPath, content] of Object.entries(files)) {
      const target = safeJoinInside(rootPath, relPath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content, "utf-8");
    }
  }

  createProject(params: {
    name: string;
    category: CreatorCategory;
    description: string;
  }): CreatorProject {
    const id = crypto.randomUUID();
    const slug =
      params.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "project";
    const rootPath = path.join(this.db.projectsDir, `${slug}-${id.slice(0, 8)}`);
    const starter = buildStarterFiles(params.name, params.category, params.description);
    this.writeFilesToDisk(rootPath, starter.files);

    const now = new Date().toISOString();
    const project: CreatorProject = {
      id,
      name: params.name.trim() || "Untitled Project",
      category: params.category,
      description: params.description.trim(),
      rootPath,
      files: starter.files,
      entryHtmlPath: starter.entryHtmlPath,
      plan: starter.plan,
      lastCheckOutput: null,
      lastCheckPassed: null,
      history: [
        {
          id: crypto.randomUUID(),
          timestamp: now,
          note: "Initial scaffold",
          files: { ...starter.files },
        },
      ],
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    this.db.update((draft) => {
      draft.projects.unshift(project);
    });
    this.db.appendAudit({
      actor: "CreatorStudio",
      action: "create_project",
      target: rootPath,
      approved: true,
      result: "success",
    });
    return project;
  }

  updateFile(
    projectId: string,
    filePath: string,
    content: string,
    note = "Manual edit",
  ): CreatorProject {
    const existing = this.db.getSnapshot().projects.find((p) => p.id === projectId);
    if (!existing) throw new Error("Project not found.");
    const target = safeJoinInside(existing.rootPath, filePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, "utf-8");

    let updated!: CreatorProject;
    this.db.update((draft) => {
      const proj = draft.projects.find((p) => p.id === projectId);
      if (!proj) return;
      proj.files[filePath] = content;
      proj.updatedAt = new Date().toISOString();
      proj.history.unshift({
        id: crypto.randomUUID(),
        timestamp: proj.updatedAt,
        note,
        files: { ...proj.files },
      });
      if (proj.history.length > 25) proj.history = proj.history.slice(0, 25);
      updated = { ...proj };
    });
    return updated;
  }

  restoreSnapshot(projectId: string, snapshotId: string): CreatorProject {
    const existing = this.db.getSnapshot().projects.find((p) => p.id === projectId);
    if (!existing) throw new Error("Project not found.");
    const snap = existing.history.find((h) => h.id === snapshotId);
    if (!snap) throw new Error("Snapshot not found.");
    this.writeFilesToDisk(existing.rootPath, snap.files);

    let updated!: CreatorProject;
    this.db.update((draft) => {
      const proj = draft.projects.find((p) => p.id === projectId);
      if (!proj) return;
      proj.files = { ...snap.files };
      proj.updatedAt = new Date().toISOString();
      updated = { ...proj };
    });
    return updated;
  }

  async generateWithAi(projectId: string, instruction: string): Promise<CreatorProject> {
    const proj = this.db.getSnapshot().projects.find((p) => p.id === projectId);
    if (!proj) throw new Error("Project not found.");

    const fileList = Object.entries(proj.files)
      .map(([k, v]) => `--- ${k} ---\n${v.slice(0, 4000)}`)
      .join("\n\n");

    const messages = [
      {
        role: "system" as const,
        content:
          'You are ONYX Creator Studio. Return ONLY valid JSON with shape {"plan": string[], "files": Record<string, string>} containing complete updated source files for the project. Do not wrap in markdown fences.',
      },
      {
        role: "user" as const,
        content: `Project: ${proj.name} (${proj.category})\nInstruction: ${instruction}\n\nCurrent files:\n${fileList}`,
      },
    ];
    const res = this.intelligence
      ? await this.intelligence.execute({
          messages,
          taskCategory: "coding",
        })
      : await this.providers.executeChat({
          messages,
          onToken: () => {},
        });

    const jsonText = res.fullText
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "");
    let parsed: { plan?: string[]; files?: Record<string, string> };
    try {
      parsed = JSON.parse(jsonText) as { plan?: string[]; files?: Record<string, string> };
    } catch {
      throw new Error("AI response was not valid JSON file output. Existing files were preserved.");
    }

    if (
      !parsed.files ||
      typeof parsed.files !== "object" ||
      Object.keys(parsed.files).length === 0
    ) {
      throw new Error("AI returned no files. Existing project files were preserved.");
    }

    const sanitizedFiles: Record<string, string> = {};
    for (const [rel, body] of Object.entries(parsed.files)) {
      if (typeof body === "string") {
        safeJoinInside(proj.rootPath, rel);
        sanitizedFiles[rel] = body;
      }
    }

    this.writeFilesToDisk(proj.rootPath, sanitizedFiles);
    let updated!: CreatorProject;
    this.db.update((draft) => {
      const target = draft.projects.find((p) => p.id === projectId);
      if (!target) return;
      target.files = { ...target.files, ...sanitizedFiles };
      if (Array.isArray(parsed.plan) && parsed.plan.length > 0) {
        target.plan = parsed.plan;
      }
      target.updatedAt = new Date().toISOString();
      target.history.unshift({
        id: crypto.randomUUID(),
        timestamp: target.updatedAt,
        note: `AI update: ${instruction.slice(0, 60)}`,
        files: { ...target.files },
      });
      updated = { ...target };
    });
    return updated;
  }

  runChecks(projectId: string): { passed: boolean; output: string } {
    const proj = this.db.getSnapshot().projects.find((p) => p.id === projectId);
    if (!proj) throw new Error("Project not found.");
    const issues: string[] = [];

    for (const [filePath, content] of Object.entries(proj.files)) {
      if (filePath.endsWith(".json")) {
        try {
          JSON.parse(content);
        } catch (err) {
          issues.push(
            `${filePath}: Invalid JSON (${err instanceof Error ? err.message : "parse error"})`,
          );
        }
      }
      if (filePath.endsWith(".html") && !content.toLowerCase().includes("<html")) {
        issues.push(`${filePath}: Missing <html> root tag`);
      }
      if (content.trim().length === 0) {
        issues.push(`${filePath}: File is empty`);
      }
    }

    const passed = issues.length === 0;
    const output = passed
      ? `Checked ${Object.keys(proj.files).length} file(s): no syntax or structural issues found.`
      : issues.join("\n");

    this.db.update((draft) => {
      const target = draft.projects.find((p) => p.id === projectId);
      if (target) {
        target.lastCheckPassed = passed;
        target.lastCheckOutput = output;
      }
    });
    return { passed, output };
  }

  async exportZip(projectId: string, destinationPath: string): Promise<string> {
    const cleanDest = destinationPath.trim();
    if (!cleanDest || !cleanDest.toLowerCase().endsWith(".zip")) {
      throw new Error("ZIP export destination must end with .zip.");
    }
    if (fs.existsSync(cleanDest) && fs.statSync(cleanDest).isDirectory()) {
      throw new Error("ZIP export destination cannot be an existing directory.");
    }
    const proj = this.db.getSnapshot().projects.find((p) => p.id === projectId);
    if (!proj) throw new Error("Project not found.");
    const zip = new JSZip();
    for (const [relPath, content] of Object.entries(proj.files)) {
      zip.file(relPath, content);
    }
    const buf = await zip.generateAsync({ type: "nodebuffer" });
    fs.writeFileSync(cleanDest, buf);
    this.db.appendAudit({
      actor: "CreatorStudio",
      action: "export_zip",
      target: cleanDest,
      approved: true,
      result: "success",
    });
    return cleanDest;
  }

  softDelete(projectId: string): void {
    this.db.update((draft) => {
      const p = draft.projects.find((x) => x.id === projectId);
      if (p) p.deletedAt = new Date().toISOString();
    });
  }

  restoreDeleted(projectId: string): void {
    this.db.update((draft) => {
      const p = draft.projects.find((x) => x.id === projectId);
      if (p) p.deletedAt = null;
    });
  }
}
