import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, describe, expect, it } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import type { EncryptionBackend } from "../src/main/secrets";

const mockCrypto: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(p, "utf-8"),
  decryptString: (b) => b.toString("utf-8"),
};

const tempDirs: string[] = [];
const openServers: http.Server[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-alpha9-test-"));
  tempDirs.push(dir);
  return dir;
}

async function startMockOpenAIServer(responseContent: string): Promise<string> {
  const server = http.createServer((req, res) => {
    if (req.url === "/models") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ data: [{ id: "mock-model" }] }));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
    const chunk = JSON.stringify({
      choices: [{ delta: { content: responseContent } }],
      usage: { prompt_tokens: 40, completion_tokens: 25, total_tokens: 65 },
    });
    res.end(`data: ${chunk}\n\ndata: [DONE]\n\n`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  openServers.push(server);
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Server bind failed");
  return `http://127.0.0.1:${addr.port}`;
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  await Promise.all(
    openServers.splice(0).map(
      (s) =>
        new Promise<void>((resolve) => {
          s.close(() => resolve());
        }),
    ),
  );
});

describe("ONYX Alpha 9 — Research, Coding Studio, Creator Capabilities, Projects & Outputs", () => {
  it("confines CodingStudio to workspace realpath, supports patch propose -> approve -> revert, and allowlists test runners", async () => {
    const dir = makeTempDir();
    const repoDir = path.join(dir, "repo");
    const secretOutside = path.join(dir, "secret.txt");
    fs.mkdirSync(path.join(repoDir, "src"), { recursive: true });
    fs.writeFileSync(secretOutside, "TOP SECRET", "utf-8");
    const targetFile = path.join(repoDir, "src", "math.ts");
    const originalCode = "export const add = (a: number, b: number) => a + b;\n";
    fs.writeFileSync(targetFile, originalCode, "utf-8");
    fs.writeFileSync(
      path.join(repoDir, "package.json"),
      JSON.stringify({ name: "sample", scripts: { test: "node -v" } }),
      "utf-8",
    );

    // Create symlink escaping repoDir if OS permits
    const outsideDir = path.join(dir, "outside-dir");
    fs.mkdirSync(outsideDir, { recursive: true });
    const symlinkPath = path.join(repoDir, "escape.txt");
    const symlinkDirPath = path.join(repoDir, "escape-dir");
    let symlinkCreated = false;
    try {
      fs.symlinkSync(secretOutside, symlinkPath);
      fs.symlinkSync(outsideDir, symlinkDirPath);
      symlinkCreated = true;
    } catch {
      symlinkCreated = false;
    }

    const patchPayload = JSON.stringify({
      title: "Add subtract helper",
      description: "Adds sub helper to math.ts",
      proposedContent:
        "export const add = (a: number, b: number) => a + b;\nexport const sub = (a: number, b: number) => a - b;\n",
    });
    const endpoint = await startMockOpenAIServer(patchPayload);

    const backend = new OnyxBackend(dir, mockCrypto);
    backend.updateProviderConfig("lmstudio", {
      enabled: true,
      endpoint,
      defaultModel: "mock-coder",
    });
    backend.updateSettings({
      operatingMode: "offline",
      activeProviderId: "lmstudio",
      activeModelId: "mock-coder",
    });
    backend.db.update((draft) => {
      draft.cachedModels.lmstudio = [
        {
          id: "mock-coder",
          name: "Mock Coder",
          providerId: "lmstudio",
          pricing: "local",
          sizeLabel: "7B",
          capabilities: {
            text: true,
            vision: false,
            audio: false,
            streaming: true,
            tools: false,
          },
          available: true,
        },
      ];
    });

    backend.codingStudio.setProjectRoot(repoDir);
    expect(() => backend.codingStudio.readFile("../secret.txt")).toThrow(/escapes/i);
    if (symlinkCreated) {
      expect(() => backend.codingStudio.readFile("escape.txt")).toThrow(/symlink|escapes/i);
      expect(() =>
        backend.codingStudio.saveFile("escape-dir/new-pwn.txt", "should not write outside"),
      ).toThrow(/symlink|escapes/i);
      expect(fs.existsSync(path.join(outsideDir, "new-pwn.txt"))).toBe(false);
    }

    // Propose patch leaves disk untouched until approved
    const patch = await backend.codingStudio.proposePatch({
      relativePath: "src/math.ts",
      instruction: "Add sub helper",
    });
    expect(patch.status).toBe("pending");
    expect(fs.readFileSync(targetFile, "utf-8")).toBe(originalCode);

    // Approve writes proposed content; revert restores original content
    const approved = backend.codingStudio.approvePatch(patch.id);
    expect(approved.status).toBe("approved");
    expect(fs.readFileSync(targetFile, "utf-8")).toContain("export const sub");

    const reverted = backend.codingStudio.revertPatch(patch.id);
    expect(reverted.status).toBe("reverted");
    expect(fs.readFileSync(targetFile, "utf-8")).toBe(originalCode);

    // Test runner detection & strict allowlist enforcement
    const detected = backend.codingStudio.detectTestCommands();
    expect(detected.some((c) => c.id === "npm-test")).toBe(true);
    await expect(backend.codingStudio.runApprovedTestCommand("npm-test", false)).rejects.toThrow(
      /approval/i,
    );
    await expect(
      backend.codingStudio.runApprovedTestCommand("arbitrary-rm-rf", true),
    ).rejects.toThrow(/allowlist/i);
  });

  it("synthesizes citation-grounded local Knowledge research and supports editable reports & notes", async () => {
    const dir = makeTempDir();
    const docPath = path.join(dir, "architecture.md");
    fs.writeFileSync(
      docPath,
      "# ONYX Design\n\nONYX IntelligenceEngine routes local tasks before cloud APIs when Privacy-First is enabled.\n",
      "utf-8",
    );

    const endpoint = await startMockOpenAIServer(
      "ONYX routes local tasks on-device first when privacy policy applies [1].",
    );
    const backend = new OnyxBackend(dir, mockCrypto);
    backend.updateProviderConfig("lmstudio", {
      enabled: true,
      endpoint,
      defaultModel: "mock-researcher",
    });
    backend.updateSettings({
      operatingMode: "offline",
      activeProviderId: "lmstudio",
      activeModelId: "mock-researcher",
    });
    backend.db.update((draft) => {
      draft.cachedModels.lmstudio = [
        {
          id: "mock-researcher",
          name: "Mock Researcher",
          providerId: "lmstudio",
          pricing: "local",
          sizeLabel: "7B",
          capabilities: {
            text: true,
            vision: false,
            audio: false,
            streaming: true,
            tools: false,
          },
          available: true,
        },
      ];
    });

    await backend.knowledgeEngine.importFile(docPath);

    const proj = backend.researchEngine.createProject({
      title: "Routing Privacy Review",
      objective: "How does ONYX IntelligenceEngine handle privacy-first routing?",
      mode: "document",
      depth: "shallow",
      useWebSearch: false,
      useKnowledge: true,
    });

    const finished = await backend.researchEngine.runResearch(proj.id);
    expect(finished.status).toBe("completed");
    expect(finished.sources.length).toBeGreaterThan(0);
    expect(finished.report?.markdown).toContain("[1]");

    const edited = backend.researchEngine.updateReportMarkdown(
      proj.id,
      "# Custom Edited Synthesis\nVerified [1]",
    );
    expect(edited.report?.editedByUser).toBe(true);
    const noted = backend.researchEngine.updateNotes(proj.id, "Follow up on Alpha 10 metrics.");
    expect(noted.notes).toBe("Follow up on Alpha 10 metrics.");
  });

  it("manages ONYX Workspaces, Projects, Tasks, honest Creator capabilities, and validated PDF/DOCX outputs", async () => {
    const dir = makeTempDir();
    const outDir = path.join(dir, "exports");
    const unapprovedOutDir = path.join(dir, "blocked-out");
    fs.mkdirSync(outDir, { recursive: true });
    fs.mkdirSync(unapprovedOutDir, { recursive: true });

    const backend = new OnyxBackend(dir, mockCrypto);
    backend.agentPermissions.addApprovedFolder(outDir);

    // Workspaces & Projects
    const ws = backend.projectEngine.createWorkspace({ name: "Engineering Workspace" });
    expect(ws.name).toBe("Engineering Workspace");

    const proj = backend.projectEngine.createProject({
      name: "Release Alpha 9",
      type: "software",
      linkedCollectionIds: ["default-knowledge"],
      linkedWorkflowIds: ["wf-1"],
    });
    const originalId = proj.id;
    const originalCreatedAt = proj.createdAt;
    const task = backend.projectEngine.addTask(proj.id, { title: "Verify DOCX export" });
    backend.projectEngine.updateTask(proj.id, task.id, { status: "done" });

    // Even if an untyped object includes non-allowlisted keys, immutable properties stay intact
    const patchedProj = backend.projectEngine.updateProject(proj.id, {
      name: "Release Alpha 9 Verified",
      id: "hijacked-id",
      createdAt: "1999-01-01T00:00:00.000Z",
      tasks: [],
    } as never);
    expect(patchedProj.id).toBe(originalId);
    expect(patchedProj.createdAt).toBe(originalCreatedAt);
    expect(patchedProj.tasks.length).toBe(1);
    expect(patchedProj.name).toBe("Release Alpha 9 Verified");

    const summary = backend.projectEngine.getProjectLinkedSummary(proj.id);
    expect(summary.tasksTotal).toBe(1);
    expect(summary.tasksDone).toBe(1);
    expect(summary.workflowsCount).toBe(1);

    // Honest Creator capabilities
    const caps = backend.creator.getMediaCapabilities(false);
    expect(caps.find((c) => c.workspace === "writing")?.supported).toBe(true);
    expect(caps.find((c) => c.workspace === "image")?.unavailableReason).toMatch(/raster/i);
    expect(caps.find((c) => c.workspace === "video")?.supported).toBe(false);

    // OutputManager security boundary
    await expect(
      backend.outputManager.exportOutput({
        title: "Blocked",
        format: "txt",
        content: "test",
        sourceType: "project",
        destinationDir: unapprovedOutDir,
      }),
    ).rejects.toThrow();

    // Valid PDF output
    const pdfRec = await backend.outputManager.exportOutput({
      title: "Release Notes",
      format: "pdf",
      content: "ONYX Release Alpha 9 validated PDF output.",
      sourceType: "project",
      sourceId: proj.id,
      destinationDir: outDir,
    });
    expect(pdfRec.validated).toBe(true);
    const pdfRaw = fs.readFileSync(pdfRec.filePath, "latin1");
    expect(pdfRaw.startsWith("%PDF-1.4")).toBe(true);
    expect(pdfRaw).toContain("xref");
    expect(pdfRaw).toContain("%%EOF");

    // Valid OpenXML DOCX output
    const docxRec = await backend.outputManager.exportOutput({
      title: "Release Spec",
      format: "docx",
      content: "# Architecture\nValid DOCX export content.",
      sourceType: "project",
      sourceId: proj.id,
      destinationDir: outDir,
    });
    expect(docxRec.validated).toBe(true);
    const docxBytes = fs.readFileSync(docxRec.filePath);
    expect(docxBytes.subarray(0, 2).toString("latin1")).toBe("PK");
    const zip = await JSZip.loadAsync(docxBytes);
    const docXml = await zip.file("word/document.xml")?.async("text");
    expect(docXml).toContain("Valid DOCX export content.");
  });
});
