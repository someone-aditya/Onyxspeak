import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import JSZip from "jszip";
import { afterEach, describe, expect, it } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import { LATEST_DB_VERSION, LocalDatabase } from "../src/database/store";
import { AttachmentRefSchema, SettingsPatchSchema } from "../src/main/ipc-schemas";
import { isTrustedNavigationUrl } from "../src/main/navigation-guard";
import type { EncryptionBackend } from "../src/main/secrets";
import { extractDocxText, extractPdfText } from "../src/services/knowledge/document-parser";

const mockCrypto: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(plain, "utf-8"),
  decryptString: (buf) => buf.toString("utf-8"),
};

const tempDirs: string[] = [];
function makeTempDir(prefix = "onyx-beta1-"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("ONYX Beta 1 Stabilization, Recovery & Security Hardening", () => {
  it("reconciles interrupted agent, workflow, research, and mission tasks cleanly on restart", async () => {
    const dir = makeTempDir();
    const firstBoot = new OnyxBackend(dir, mockCrypto);
    const now = new Date().toISOString();
    const expiredAt = new Date(Date.now() - 60_000).toISOString();
    const validExpiry = new Date(Date.now() + 300_000).toISOString();

    const staleExecId = crypto.randomUUID();
    const completedExecId = crypto.randomUUID();
    const waitingExecId = crypto.randomUUID();
    const pendingApprovalId = crypto.randomUUID();
    const expiredApprovalId = crypto.randomUUID();

    const researchRunning = firstBoot.researchEngine.createProject({
      title: "Interrupted Research",
      objective: "Investigate Electron restart resilience",
      mode: "quick",
    });

    const missionTask = firstBoot.mission.createTask({
      title: "Interrupted Mission Task",
      prompt: "Run checks",
      agent: "planning",
    });

    const wf = firstBoot.workflowEngine.createWorkflow({
      name: "Interrupted Workflow",
      objective: "Verify step recovery",
      steps: [{ title: "Step 1", toolId: "system-info", input: {} }],
    });

    firstBoot.db.update((draft) => {
      draft.agentExecutions.unshift(
        {
          id: staleExecId,
          agentId: "general",
          goal: "Interrupted goal",
          status: "running",
          plan: [{ id: "step-1", index: 0, title: "Active step", status: "running" }],
          output: "",
          error: null,
          stepCount: 1,
          delegationDepth: 0,
          parentExecutionId: null,
          toolsUsed: [],
          providerId: null,
          modelId: null,
          startedAt: now,
          updatedAt: now,
          completedAt: null,
          logs: [],
        },
        {
          id: waitingExecId,
          agentId: "general",
          goal: "Pre-restart waiting approval",
          status: "waiting-approval",
          plan: [{ id: "step-w", index: 0, title: "Write file", status: "waiting-approval" }],
          output: "",
          error: null,
          stepCount: 1,
          delegationDepth: 0,
          parentExecutionId: null,
          toolsUsed: [],
          providerId: null,
          modelId: null,
          startedAt: now,
          updatedAt: now,
          completedAt: null,
          logs: [],
        },
        {
          id: completedExecId,
          agentId: "general",
          goal: "Already finished",
          status: "completed",
          plan: [{ id: "step-c", index: 0, title: "Done", status: "completed" }],
          output: "All good",
          error: null,
          stepCount: 1,
          delegationDepth: 0,
          parentExecutionId: null,
          toolsUsed: [],
          providerId: null,
          modelId: null,
          startedAt: now,
          updatedAt: now,
          completedAt: now,
          logs: [],
        },
      );

      draft.agentApprovals.unshift(
        {
          id: pendingApprovalId,
          executionId: waitingExecId,
          agentId: "general",
          toolName: "file-creation",
          riskLevel: "medium",
          actionSummary: "Create summary.md",
          target: "summary.md",
          inputPreview: "{}",
          status: "pending",
          expiresAt: validExpiry,
          createdAt: now,
        },
        {
          id: expiredApprovalId,
          executionId: staleExecId,
          agentId: "general",
          toolName: "file-creation",
          riskLevel: "medium",
          actionSummary: "Old action",
          target: "old.md",
          inputPreview: "{}",
          status: "pending",
          expiresAt: expiredAt,
          createdAt: now,
        },
      );

      const targetWf = draft.computerWorkflows.find((w) => w.id === wf.id);
      if (targetWf) {
        targetWf.status = "running";
        targetWf.steps[0]!.status = "running";
      }

      const targetRes = draft.researchProjects.find((r) => r.id === researchRunning.id);
      if (targetRes) {
        targetRes.status = "searching";
      }

      const targetTask = draft.tasks.find((t) => t.id === missionTask.id);
      if (targetTask) {
        targetTask.status = "running";
      }
    });

    // Simulate application reboot against the same dataDir
    const secondBoot = new OnyxBackend(dir, mockCrypto);
    const snap = secondBoot.db.getSnapshot();

    const recoveredExec = snap.agentExecutions.find((e) => e.id === staleExecId);
    expect(recoveredExec?.status).toBe("failed");
    expect(recoveredExec?.error).toMatch(/restart/i);
    expect(recoveredExec?.plan[0]?.status).toBe("failed");

    const preservedCompleted = snap.agentExecutions.find((e) => e.id === completedExecId);
    expect(preservedCompleted?.status).toBe("completed");
    expect(preservedCompleted?.output).toBe("All good");

    const expiredApproval = snap.agentApprovals.find((a) => a.id === expiredApprovalId);
    expect(expiredApproval?.status).toBe("expired");

    // Approving a pre-restart waiting-approval item must fail cleanly instead of hanging in "running"
    const resumed = await secondBoot.agentRuntime.approveAndResume(pendingApprovalId);
    expect(resumed?.status).toBe("failed");
    expect(resumed?.error).toMatch(/restart/i);

    const recoveredWf = snap.computerWorkflows.find((w) => w.id === wf.id);
    expect(recoveredWf?.status).toBe("failed");
    expect(recoveredWf?.steps[0]?.status).toBe("failed");

    const recoveredRes = snap.researchProjects.find((r) => r.id === researchRunning.id);
    expect(recoveredRes?.status).toBe("failed");

    const recoveredMission = snap.tasks.find((t) => t.id === missionTask.id);
    expect(recoveredMission?.status).toBe("failed");

    // Clean restart without active items produces zero duplicate records or recovery noise
    const countBefore = secondBoot.db.getSnapshot().agentExecutions.length;
    const thirdBoot = new OnyxBackend(dir, mockCrypto);
    expect(thirdBoot.db.getSnapshot().agentExecutions.length).toBe(countBefore);

    // Research cancel handles orphaned active DB states cleanly too
    const stuckRes = thirdBoot.researchEngine.createProject({
      title: "Orphan Cancel Test",
      objective: "Test DB-only cancel",
    });
    thirdBoot.db.update((d) => {
      const p = d.researchProjects.find((x) => x.id === stuckRes.id);
      if (p) p.status = "analyzing";
    });
    expect(thirdBoot.researchEngine.cancelResearch(stuckRes.id)).toBe(true);
    expect(thirdBoot.researchEngine.getProject(stuckRes.id)?.status).toBe("cancelled");
  });

  it("recovers from corrupted and 0-byte onyx-db.json via .bak without overwriting healthy backup", () => {
    const dir = makeTempDir();
    const db1 = new LocalDatabase(dir);
    db1.update((draft) => {
      draft.conversations.push({
        id: "conv-important",
        title: "Critical User Notes",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        deletedAt: null,
        messages: [],
      });
    });
    // Trigger second update so .bak captures the saved state containing conv-important
    db1.update((draft) => {
      draft.settings.activeModelId = "gemini-2.5-flash";
    });

    // Case 1: Truncated/0-byte primary DB
    fs.writeFileSync(db1.dbPath, "", "utf-8");
    const dbRecoveredZero = new LocalDatabase(dir);
    expect(dbRecoveredZero.getSnapshot().conversations.some((c) => c.id === "conv-important")).toBe(
      true,
    );
    expect(fs.existsSync(`${db1.dbPath}.bak`)).toBe(true);
    expect(fs.statSync(`${db1.dbPath}.bak`).size).toBeGreaterThan(100);

    // Case 2: Invalid JSON primary DB -> recovers and writes quarantine .corrupt file
    fs.writeFileSync(db1.dbPath, "{corrupt json!!!", "utf-8");
    const dbRecoveredCorrupt = new LocalDatabase(dir);
    expect(
      dbRecoveredCorrupt.getSnapshot().conversations.some((c) => c.id === "conv-important"),
    ).toBe(true);
    expect(fs.existsSync(`${db1.dbPath}.corrupt`)).toBe(true);
    expect(dbRecoveredCorrupt.getSnapshot().version).toBe(LATEST_DB_VERSION);
  });

  it("enforces PDF FlateDecode output limits, DOCX XML size limits, and 1.5/2 MB file read guards", async () => {
    // 1. Oversized PDF FlateDecode payload (>10 MB inflated zeros) is safely capped/ignored
    const hugeZeros = Buffer.alloc(11 * 1024 * 1024, 0x20);
    const deflatedHuge = zlib.deflateSync(hugeZeros);
    const pdfPayload = Buffer.concat([
      Buffer.from(
        "%PDF-1.4\n1 0 obj\n<< /Length " +
          deflatedHuge.length +
          " /Filter /FlateDecode >>\nstream\n",
      ),
      deflatedHuge,
      Buffer.from("\nendstream\nendobj\n%%EOF"),
    ]);
    const pdfRes = extractPdfText(pdfPayload);
    expect(pdfRes.warning).not.toBeNull();

    // 2. Oversized DOCX word/document.xml rejected cleanly
    const zip = new JSZip();
    const bigXml = `<w:document><w:body><w:p>${"A".repeat(16 * 1024 * 1024)}</w:p></w:body></w:document>`;
    zip.file("word/document.xml", bigXml);
    const docxBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    await expect(extractDocxText(docxBuf)).rejects.toThrow(/15 MB safety limit/i);

    // 3. document-analysis & CodingStudioService reject oversized workspace files
    const dir = makeTempDir();
    const workspace = makeTempDir("onyx-work-");
    const bigFile = path.join(workspace, "large-log.txt");
    fs.writeFileSync(bigFile, Buffer.alloc(2_200_000, 0x61));

    const backend = new OnyxBackend(dir, mockCrypto);
    backend.agentPermissions.updatePolicy({ mode: "execute", approvedFolders: [workspace] });

    await expect(
      backend.tools.executeTool({
        toolName: "document-analysis",
        input: { documentIdOrPath: bigFile },
        directApproval: true,
      }),
    ).rejects.toThrow(/2 MB/i);

    backend.codingStudio.setProjectRoot(workspace);
    await expect(
      backend.codingStudio.explainOrDebugFile({
        relativePath: "large-log.txt",
        question: "Summarize",
      }),
    ).rejects.toThrow(/1\.5 MB/i);
  });

  it("enforces IPC Zod validation, navigation URL origin checks, STT scheme validation, and ZIP export path checks", async () => {
    // 1. Window navigation guard
    expect(isTrustedNavigationUrl("file:///app/dist/index.html")).toBe(true);
    expect(isTrustedNavigationUrl("data:text/html;charset=utf-8,<h1>Error</h1>")).toBe(true);
    expect(isTrustedNavigationUrl("http://localhost:5173/#/home", "http://localhost:5173")).toBe(
      true,
    );
    expect(isTrustedNavigationUrl("https://evil.example/phish")).toBe(false);
    expect(isTrustedNavigationUrl("https://evil.example", "http://localhost:5173")).toBe(false);

    // 2. SettingsPatchSchema rejects unknown keys and accepts valid settings
    expect(() => SettingsPatchSchema.parse({ maliciousKey: true })).toThrow();
    expect(() => SettingsPatchSchema.parse({ background: { launchAtStartup: "yes" } })).toThrow();
    expect(
      SettingsPatchSchema.parse({
        operatingMode: "offline",
        voice: { bargeInEnabled: true },
      }),
    ).toEqual({
      operatingMode: "offline",
      voice: { bargeInEnabled: true },
    });

    // 3. AttachmentRefSchema validates structured attachment shapes
    expect(() => AttachmentRefSchema.parse({ id: "", name: "x.txt" })).toThrow();
    expect(
      AttachmentRefSchema.parse({
        id: "att-1",
        name: "notes.md",
        mimeType: "text/markdown",
        sizeBytes: 120,
      }).name,
    ).toBe("notes.md");

    // 4. VoiceService rejects non-http(s) Whisper endpoints & CreatorStudio rejects non-.zip targets
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    backend.updateSettings({
      voice: {
        ...backend.getState().settings.voice,
        sttProvider: "openai-whisper",
        sttEndpoint: "file:///etc/passwd",
      },
    });
    const sttRes = await backend.voice.transcribeWav(new Uint8Array(64));
    expect(sttRes.ok).toBe(false);
    expect(sttRes.error).toMatch(/http:\/\/ or https:\/\//i);

    const proj = backend.creator.createProject({
      name: "Export Check",
      category: "notes",
      description: "Test ZIP validation",
    });
    await expect(backend.creator.exportZip(proj.id, path.join(dir, "bad-ext.txt"))).rejects.toThrow(
      /\.zip/i,
    );
  });

  it("reports standardized 1.0.0-beta.1 module versions and clean UI/Three.js disposal hygiene", () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    const modules = backend.core.modules.list();
    expect(modules.length).toBeGreaterThanOrEqual(15);
    for (const mod of modules) {
      expect(mod.version).toBe("1.0.0-beta.1");
    }

    const desktopRoot = path.resolve(import.meta.dirname, "..");
    const agentsView = fs.readFileSync(
      path.join(desktopRoot, "src/renderer/views/AgentsView.tsx"),
      "utf-8",
    );
    const toolsView = fs.readFileSync(
      path.join(desktopRoot, "src/renderer/views/ToolsView.tsx"),
      "utf-8",
    );
    expect(agentsView).not.toContain('title="Agent Center &amp;');
    expect(toolsView).not.toContain('title="Tool Ecosystem &amp;');

    const desktopFace = fs.readFileSync(
      path.join(desktopRoot, "src/renderer/components/DesktopFace.tsx"),
      "utf-8",
    );
    expect(desktopFace).toContain("eye.scleraGeo.dispose()");
    expect(desktopFace).toContain("eye.eyelidMat.dispose()");
  });
});
