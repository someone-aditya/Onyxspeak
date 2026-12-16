import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  CodeFileEntry,
  CodePatchHunk,
  CodeSearchMatch,
  CodingWorkspaceConfig,
  DetectedTestCommand,
  TestRunRecord,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import type { LocalDatabase } from "../../database/store";
import type { IntelligenceEngine } from "../intelligence/intelligence-engine";

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "dist-electron",
  "release",
  ".next",
  "__pycache__",
  ".venv",
  "target",
]);

function inferLanguage(ext: string): string {
  switch (ext.toLowerCase()) {
    case ".ts":
    case ".tsx":
      return "typescript";
    case ".js":
    case ".jsx":
    case ".mjs":
    case ".cjs":
      return "javascript";
    case ".py":
      return "python";
    case ".rs":
      return "rust";
    case ".go":
      return "go";
    case ".json":
      return "json";
    case ".md":
      return "markdown";
    case ".css":
      return "css";
    case ".html":
      return "html";
    case ".sql":
      return "sql";
    default:
      return ext.replace(/^\./, "") || "text";
  }
}

function pathExistsOrSymlink(targetPath: string): boolean {
  try {
    fs.lstatSync(targetPath);
    return true;
  } catch {
    return false;
  }
}

function safeResolveInsideRoot(rootDir: string, relPath: string): string {
  const rootResolved = path.resolve(rootDir);
  if (!fs.existsSync(rootResolved) || !fs.statSync(rootResolved).isDirectory()) {
    throw new Error("Selected coding project root does not exist.");
  }
  const rootReal = fs.realpathSync(rootResolved);
  const cleaned = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  const target = path.resolve(rootReal, cleaned);
  if (target !== rootReal && !target.startsWith(rootReal + path.sep)) {
    throw new Error(`Security boundary: Path escapes approved workspace (${relPath}).`);
  }
  let cursor = target;
  while (!pathExistsOrSymlink(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  if (pathExistsOrSymlink(cursor)) {
    const stat = fs.lstatSync(cursor);
    if (stat.isSymbolicLink() && !fs.existsSync(cursor)) {
      throw new Error(`Security boundary: Broken symlink escapes approved workspace (${relPath}).`);
    }
    const realCursor = fs.realpathSync(cursor);
    if (realCursor !== rootReal && !realCursor.startsWith(rootReal + path.sep)) {
      throw new Error(`Security boundary: Symlink escapes approved workspace (${relPath}).`);
    }
  }
  return target;
}

function buildLineDiff(filePath: string, before: string, after: string): string {
  const beforeLines = before.split("\n");
  const afterLines = after.split("\n");
  const lines: string[] = [`--- a/${filePath}`, `+++ b/${filePath}`];
  const max = Math.max(beforeLines.length, afterLines.length);
  let shown = 0;
  for (let i = 0; i < max && shown < 160; i += 1) {
    const a = beforeLines[i];
    const b = afterLines[i];
    if (a === b) continue;
    if (a !== undefined) {
      lines.push(`-${i + 1}: ${a}`);
      shown += 1;
    }
    if (b !== undefined) {
      lines.push(`+${i + 1}: ${b}`);
      shown += 1;
    }
  }
  if (shown >= 160) lines.push("... (diff truncated)");
  return lines.join("\n");
}

export class CodingStudioService {
  private readonly db: LocalDatabase;
  private readonly intelligence: IntelligenceEngine;
  private readonly core: OnyxCore;

  constructor(db: LocalDatabase, intelligence: IntelligenceEngine, core: OnyxCore) {
    this.db = db;
    this.intelligence = intelligence;
    this.core = core;
    this.core.modules.register({
      id: "coding-studio",
      name: "CodingStudioService",
      version: "1.0.0-beta.1",
      status: "ready",
      detail: "Confined code editor, search, approval-gated AI patch proposals, and test runner",
      capabilities: [
        "confined-file-tree",
        "code-search",
        "approval-gated-patches",
        "allowlisted-test-runner",
      ],
    });
  }

  getConfig(): CodingWorkspaceConfig {
    return this.db.getSnapshot().codingWorkspace;
  }

  setProjectRoot(folderPath: string): CodingWorkspaceConfig {
    const resolved = path.resolve(folderPath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new Error(`Selected folder does not exist: ${folderPath}`);
    }
    const realRoot = fs.realpathSync(resolved);
    let updated!: CodingWorkspaceConfig;
    this.db.update((draft) => {
      draft.codingWorkspace.projectRootPath = realRoot;
      draft.codingWorkspace.openFiles = [];
      draft.codingWorkspace.activeFilePath = null;
      updated = { ...draft.codingWorkspace };
    });
    this.db.appendAudit({
      actor: "CodingStudio",
      action: "set_project_root",
      target: realRoot,
      approved: true,
      result: "success",
    });
    this.core.events.emit("coding:event", {
      type: "root-selected",
      message: `Selected workspace root ${realRoot}`,
    });
    return updated;
  }

  updateConfig(
    patch: Partial<Pick<CodingWorkspaceConfig, "fontSize" | "wrapLines" | "activeFilePath">>,
  ): CodingWorkspaceConfig {
    let updated!: CodingWorkspaceConfig;
    this.db.update((draft) => {
      Object.assign(draft.codingWorkspace, patch);
      updated = { ...draft.codingWorkspace };
    });
    return updated;
  }

  private requireRoot(): string {
    const root = this.db.getSnapshot().codingWorkspace.projectRootPath;
    if (!root) {
      throw new Error("No coding project folder selected. Select an approved folder first.");
    }
    return root;
  }

  getFileTree(maxDepth = 4): CodeFileEntry[] {
    const root = this.requireRoot();
    const walk = (dir: string, depth: number): CodeFileEntry[] => {
      if (depth > maxDepth) return [];
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return [];
      }
      entries.sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

      const items: CodeFileEntry[] = [];
      for (const entry of entries) {
        if (entry.name.startsWith(".") && entry.name !== ".env.example") {
          if (entry.isDirectory()) continue;
        }
        if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;
        const abs = path.join(dir, entry.name);
        const rel = path.relative(root, abs).replace(/\\/g, "/");
        if (entry.isDirectory()) {
          items.push({
            relativePath: rel,
            name: entry.name,
            isDirectory: true,
            sizeBytes: 0,
            extension: "",
            language: "folder",
            children: walk(abs, depth + 1),
          });
        } else if (entry.isFile()) {
          let sizeBytes = 0;
          try {
            sizeBytes = fs.statSync(abs).size;
          } catch {
            sizeBytes = 0;
          }
          const ext = path.extname(entry.name);
          items.push({
            relativePath: rel,
            name: entry.name,
            isDirectory: false,
            sizeBytes,
            extension: ext,
            language: inferLanguage(ext),
          });
        }
      }
      return items;
    };
    return walk(root, 0);
  }

  readFile(relPath: string): {
    relativePath: string;
    content: string;
    language: string;
    sizeBytes: number;
  } {
    const root = this.requireRoot();
    const abs = safeResolveInsideRoot(root, relPath);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`File not found: ${relPath}`);
    }
    const stat = fs.statSync(abs);
    if (stat.size > 1_500_000) {
      throw new Error("File exceeds 1.5 MB inline editor limit.");
    }
    const content = fs.readFileSync(abs, "utf-8");
    const normRel = path.relative(root, abs).replace(/\\/g, "/");
    this.db.update((draft) => {
      if (!draft.codingWorkspace.openFiles.includes(normRel)) {
        draft.codingWorkspace.openFiles.push(normRel);
      }
      draft.codingWorkspace.activeFilePath = normRel;
    });
    return {
      relativePath: normRel,
      content,
      language: inferLanguage(path.extname(abs)),
      sizeBytes: stat.size,
    };
  }

  closeFile(relPath: string): CodingWorkspaceConfig {
    let updated!: CodingWorkspaceConfig;
    this.db.update((draft) => {
      draft.codingWorkspace.openFiles = draft.codingWorkspace.openFiles.filter(
        (f) => f !== relPath,
      );
      if (draft.codingWorkspace.activeFilePath === relPath) {
        draft.codingWorkspace.activeFilePath = draft.codingWorkspace.openFiles[0] ?? null;
      }
      updated = { ...draft.codingWorkspace };
    });
    return updated;
  }

  saveFile(relPath: string, content: string): { relativePath: string; sizeBytes: number } {
    const root = this.requireRoot();
    const abs = safeResolveInsideRoot(root, relPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf-8");
    const normRel = path.relative(root, abs).replace(/\\/g, "/");
    this.db.appendAudit({
      actor: "CodingStudio",
      action: "save_file",
      target: normRel,
      approved: true,
      result: "success",
    });
    this.core.events.emit("coding:event", {
      type: "file-saved",
      relativePath: normRel,
      message: `Saved ${normRel}`,
    });
    return { relativePath: normRel, sizeBytes: Buffer.byteLength(content, "utf-8") };
  }

  searchFiles(query: string, maxMatches = 80): CodeSearchMatch[] {
    const root = this.requireRoot();
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    const matches: CodeSearchMatch[] = [];

    const visit = (dir: string) => {
      if (matches.length >= maxMatches) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (matches.length >= maxMatches) break;
        if (entry.isDirectory()) {
          if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
          visit(path.join(dir, entry.name));
        } else if (entry.isFile()) {
          const abs = path.join(dir, entry.name);
          try {
            const stat = fs.statSync(abs);
            if (stat.size > 512_000) continue;
            const text = fs.readFileSync(abs, "utf-8");
            if (text.includes("\u0000")) continue;
            const lines = text.split("\n");
            for (let i = 0; i < lines.length && matches.length < maxMatches; i += 1) {
              const col = lines[i]!.toLowerCase().indexOf(needle);
              if (col !== -1) {
                matches.push({
                  relativePath: path.relative(root, abs).replace(/\\/g, "/"),
                  line: i + 1,
                  column: col + 1,
                  preview: lines[i]!.trim().slice(0, 160),
                });
              }
            }
          } catch {
            // ignore unreadable file
          }
        }
      }
    };
    visit(root);
    return matches;
  }

  listPatches(): CodePatchHunk[] {
    return this.db.getSnapshot().codePatches;
  }

  async explainOrDebugFile(params: { relativePath: string; question: string }): Promise<{
    relativePath: string;
    analysis: string;
    providerId: string | null;
    modelId: string | null;
  }> {
    const root = this.requireRoot();
    const abs = safeResolveInsideRoot(root, params.relativePath);
    const stat = fs.existsSync(abs) ? fs.statSync(abs) : null;
    if (!stat || !stat.isFile()) {
      throw new Error(`File not found: ${params.relativePath}`);
    }
    if (stat.size > 1_500_000) {
      throw new Error("File exceeds 1.5 MB Coding Studio inspection limit.");
    }
    const normRel = path.relative(root, abs).replace(/\\/g, "/");
    const content = fs.readFileSync(abs, "utf-8");

    const aiRes = await this.intelligence.execute({
      taskCategory: "coding",
      includesLocalDocumentContext: true,
      messages: [
        {
          role: "system",
          content:
            "You are ONYX Coding Studio Assistant. Explain, review, or debug the provided file concisely using grounded references to symbols and line numbers visible in the file. Do not claim any code changes were applied.",
        },
        {
          role: "user",
          content: `File: ${normRel}\nQuestion: ${params.question.trim() || "Explain this file and highlight potential bugs or edge cases."}\n\nFile content:\n${content.slice(0, 14_000)}`,
        },
      ],
    });

    return {
      relativePath: normRel,
      analysis: aiRes.fullText,
      providerId: aiRes.route.providerId,
      modelId: aiRes.route.modelId,
    };
  }

  async proposePatch(params: {
    relativePath: string;
    instruction: string;
  }): Promise<CodePatchHunk> {
    const root = this.requireRoot();
    const abs = safeResolveInsideRoot(root, params.relativePath);
    const stat = fs.existsSync(abs) ? fs.statSync(abs) : null;
    const exists = Boolean(stat && stat.isFile());
    if (exists && stat && stat.size > 1_500_000) {
      throw new Error("File exceeds 1.5 MB Coding Studio patch limit.");
    }
    const originalContent = exists ? fs.readFileSync(abs, "utf-8") : "";
    const normRel = path.relative(root, abs).replace(/\\/g, "/");

    const aiRes = await this.intelligence.execute({
      taskCategory: "coding",
      includesLocalDocumentContext: true,
      messages: [
        {
          role: "system",
          content:
            'You are ONYX Coding Studio. Return ONLY valid JSON with shape {"title": string, "description": string, "proposedContent": string} containing the complete updated file content. Never wrap JSON in markdown fences.',
        },
        {
          role: "user",
          content: `File: ${normRel}\nInstruction: ${params.instruction}\n\nCurrent file content:\n${originalContent.slice(0, 14_000)}`,
        },
      ],
    });

    const cleanJson = aiRes.fullText
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "");
    let parsed: { title?: string; description?: string; proposedContent?: string };
    try {
      parsed = JSON.parse(cleanJson) as {
        title?: string;
        description?: string;
        proposedContent?: string;
      };
    } catch {
      throw new Error("AI did not return valid JSON patch output. Existing file left untouched.");
    }
    if (typeof parsed.proposedContent !== "string") {
      throw new Error("AI patch omitted proposedContent. Existing file left untouched.");
    }

    const patch: CodePatchHunk = {
      id: crypto.randomUUID(),
      relativePath: normRel,
      title: parsed.title?.trim() || `Update ${normRel}`,
      description: parsed.description?.trim() || params.instruction.trim(),
      originalContent,
      proposedContent: parsed.proposedContent,
      diffPreview: buildLineDiff(normRel, originalContent, parsed.proposedContent),
      status: "pending",
      providerId: aiRes.route.providerId,
      modelId: aiRes.route.modelId,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    };

    this.db.update((draft) => {
      draft.codePatches.unshift(patch);
      if (draft.codePatches.length > 60) {
        draft.codePatches = draft.codePatches.slice(0, 60);
      }
    });
    this.core.events.emit("coding:event", {
      type: "patch-proposed",
      relativePath: patch.relativePath,
      message: `Proposed patch ${patch.id} for ${patch.relativePath}`,
    });
    return patch;
  }

  approvePatch(patchId: string): CodePatchHunk {
    const patch = this.db.getSnapshot().codePatches.find((p) => p.id === patchId);
    if (!patch) throw new Error("Code patch not found.");
    const root = this.requireRoot();
    const abs = safeResolveInsideRoot(root, patch.relativePath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, patch.proposedContent, "utf-8");

    let updated!: CodePatchHunk;
    this.db.update((draft) => {
      const target = draft.codePatches.find((p) => p.id === patchId);
      if (!target) return;
      target.status = "approved";
      target.resolvedAt = new Date().toISOString();
      updated = { ...target };
    });
    this.db.appendAudit({
      actor: "CodingStudio",
      action: "apply_code_patch",
      target: patch.relativePath,
      approved: true,
      result: "success",
    });
    this.core.events.emit("coding:event", {
      type: "patch-approved",
      relativePath: patch.relativePath,
      message: `Approved patch ${patchId} on ${patch.relativePath}`,
    });
    return updated;
  }

  rejectPatch(patchId: string): CodePatchHunk {
    let rejectedPatch: CodePatchHunk | null = null;
    this.db.update((draft) => {
      const target = draft.codePatches.find((p) => p.id === patchId);
      if (!target) return;
      target.status = "rejected";
      target.resolvedAt = new Date().toISOString();
      rejectedPatch = { ...target };
    });
    const finalPatch = rejectedPatch as CodePatchHunk | null;
    if (!finalPatch) throw new Error("Code patch not found.");
    this.core.events.emit("coding:event", {
      type: "patch-rejected",
      relativePath: finalPatch.relativePath,
      message: `Rejected patch ${patchId}`,
    });
    return finalPatch;
  }

  revertPatch(patchId: string): CodePatchHunk {
    const patch = this.db.getSnapshot().codePatches.find((p) => p.id === patchId);
    if (!patch) throw new Error("Code patch not found.");
    const root = this.requireRoot();
    const abs = safeResolveInsideRoot(root, patch.relativePath);
    fs.writeFileSync(abs, patch.originalContent, "utf-8");

    let updated!: CodePatchHunk;
    this.db.update((draft) => {
      const target = draft.codePatches.find((p) => p.id === patchId);
      if (!target) return;
      target.status = "reverted";
      target.resolvedAt = new Date().toISOString();
      updated = { ...target };
    });
    this.db.appendAudit({
      actor: "CodingStudio",
      action: "revert_code_patch",
      target: patch.relativePath,
      approved: true,
      result: "success",
    });
    this.core.events.emit("coding:event", {
      type: "patch-reverted",
      relativePath: patch.relativePath,
      message: `Reverted patch ${patchId} on ${patch.relativePath}`,
    });
    return updated;
  }

  detectTestCommands(): DetectedTestCommand[] {
    const root = this.requireRoot();
    const detected: DetectedTestCommand[] = [];

    const pkgPath = path.join(root, "package.json");
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8")) as {
          scripts?: Record<string, string>;
        };
        const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
        for (const scriptName of ["test", "typecheck", "lint", "build"]) {
          if (pkg.scripts && typeof pkg.scripts[scriptName] === "string") {
            detected.push({
              id: `npm-${scriptName}`,
              label: `npm run ${scriptName}`,
              runner: "npm",
              command: npmBin,
              args: ["run", scriptName],
              cwd: root,
            });
          }
        }
      } catch {
        // ignore invalid package.json
      }
    }

    if (
      fs.existsSync(path.join(root, "pytest.ini")) ||
      fs.existsSync(path.join(root, "pyproject.toml"))
    ) {
      detected.push({
        id: "pytest",
        label: "pytest",
        runner: "pytest",
        command: "pytest",
        args: [],
        cwd: root,
      });
    }
    if (fs.existsSync(path.join(root, "Cargo.toml"))) {
      detected.push({
        id: "cargo-test",
        label: "cargo test",
        runner: "cargo",
        command: "cargo",
        args: ["test"],
        cwd: root,
      });
    }
    if (fs.existsSync(path.join(root, "go.mod"))) {
      detected.push({
        id: "go-test",
        label: "go test ./...",
        runner: "go",
        command: "go",
        args: ["test", "./..."],
        cwd: root,
      });
    }
    return detected;
  }

  listTestRuns(): TestRunRecord[] {
    return this.db.getSnapshot().testRunLogs;
  }

  async runApprovedTestCommand(commandId: string, approved: boolean): Promise<TestRunRecord> {
    if (!approved) {
      throw new Error(
        "Security boundary: Explicit user approval is required to run test commands.",
      );
    }
    const commands = this.detectTestCommands();
    const cmd = commands.find((c) => c.id === commandId);
    if (!cmd) {
      throw new Error(`Command "${commandId}" is not in detected project allowlist.`);
    }

    const start = Date.now();
    const result = await new Promise<{ exitCode: number | null; stdout: string; stderr: string }>(
      (resolve) => {
        let stdout = "";
        let stderr = "";
        const child = spawn(cmd.command, cmd.args, {
          cwd: cmd.cwd,
          shell: process.platform === "win32" && cmd.command.endsWith(".cmd"),
          windowsHide: true,
        });
        const timer = setTimeout(() => {
          child.kill("SIGTERM");
          stderr += "\nProcess terminated after 60s timeout.";
        }, 60_000);

        child.stdout?.on("data", (d: Buffer) => {
          if (stdout.length < 16_000) stdout += d.toString("utf-8");
        });
        child.stderr?.on("data", (d: Buffer) => {
          if (stderr.length < 16_000) stderr += d.toString("utf-8");
        });
        child.on("error", (err) => {
          clearTimeout(timer);
          resolve({ exitCode: 1, stdout, stderr: err.message });
        });
        child.on("close", (code) => {
          clearTimeout(timer);
          resolve({ exitCode: code, stdout, stderr });
        });
      },
    );

    const record: TestRunRecord = {
      id: crypto.randomUUID(),
      commandLabel: cmd.label,
      command: cmd.command,
      args: cmd.args,
      cwd: cmd.cwd,
      exitCode: result.exitCode,
      stdout: result.stdout.slice(0, 12_000),
      stderr: result.stderr.slice(0, 12_000),
      durationMs: Date.now() - start,
      approved: true,
      timestamp: new Date().toISOString(),
    };

    this.db.update((draft) => {
      draft.testRunLogs.unshift(record);
      if (draft.testRunLogs.length > 40) {
        draft.testRunLogs = draft.testRunLogs.slice(0, 40);
      }
    });
    this.db.appendAudit({
      actor: "CodingStudio",
      action: "run_test_command",
      target: cmd.label,
      approved: true,
      result: result.exitCode === 0 ? "success" : "error",
    });
    this.core.events.emit("coding:event", {
      type: "test-run-completed",
      message: `Command ${cmd.label} exited with code ${result.exitCode ?? "null"}`,
    });
    return record;
  }
}
