import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import type { EncryptionBackend } from "../src/main/secrets";
import {
  BrowserAutomationAdapter,
  validateExternalBrowserUrl,
} from "../src/services/computer/adapters";

const mockCrypto: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(p, "utf-8"),
  decryptString: (b) => b.toString("utf-8"),
};

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-alpha8-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("ONYX Alpha 8 — Computer Control, Vision & Workflows", () => {
  it("enforces observe mode, directory sandbox containment, and permission synchronization", async () => {
    const dir = makeTempDir();
    const workFolder = path.join(dir, "workspace");
    const outsideFolder = path.join(dir, "outside");
    fs.mkdirSync(workFolder, { recursive: true });
    fs.mkdirSync(outsideFolder, { recursive: true });
    fs.writeFileSync(path.join(workFolder, "notes.txt"), "hello", "utf-8");

    const backend = new OnyxBackend(dir, mockCrypto);
    backend.agentPermissions.addApprovedFolder(workFolder);

    // Sync check: adding folder reflects in computerPermission.approvedDirectories
    expect(backend.computerEngine.getPermission().approvedDirectories).toContain(
      fs.realpathSync(workFolder),
    );

    // Default / explicit observe mode allows dry-run preview but blocks live file mutation
    backend.computerEngine.updatePermission({ mode: "observe" });
    const dryRes = backend.computerEngine.organizeDirectoryByExtension(workFolder, true);
    expect(dryRes.dryRun).toBe(true);
    expect(dryRes.moved.length).toBe(1);

    expect(() => backend.computerEngine.organizeDirectoryByExtension(workFolder, false)).toThrow(
      /observe mode/i,
    );

    // Outside unapproved folder blocked even for dryRun
    expect(() =>
      backend.computerEngine.organizeDirectoryByExtension(outsideFolder, true),
    ).toThrow();

    // Switch to assist mode: real organization succeeds strictly inside approved directory
    backend.computerEngine.updatePermission({ mode: "assist" });
    const liveRes = backend.computerEngine.organizeDirectoryByExtension(workFolder, false);
    expect(liveRes.moved.length).toBe(1);
    expect(fs.existsSync(path.join(workFolder, "documents", "notes.txt"))).toBe(true);
  });

  it("blocks SSRF localhost/private targets, metadata IPs, and non-HTTP schemes", () => {
    expect(() => validateExternalBrowserUrl("http://127.0.0.1:8080/admin")).toThrow(
      /loopback|blocked|private/i,
    );
    expect(() => validateExternalBrowserUrl("http://localhost:3000")).toThrow(/loopback|blocked/i);
    expect(() => validateExternalBrowserUrl("http://169.254.169.254/latest/meta-data/")).toThrow(
      /private|blocked/i,
    );
    expect(() => validateExternalBrowserUrl("http://10.0.0.5/internal")).toThrow(
      /private|blocked/i,
    );
    expect(() => validateExternalBrowserUrl("file:///etc/passwd")).toThrow(/protocol|http/i);
    expect(() => validateExternalBrowserUrl("https://example.com/docs")).not.toThrow();
  });

  it("blocks HTTP redirects targeting loopback or cloud metadata endpoints and filters unsafe launch args", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    backend.updateSettings({ operatingMode: "online" });
    backend.computerEngine.updatePermission({ allowBrowserInspection: true });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      }),
    );

    try {
      const adapter = new BrowserAutomationAdapter(backend.db);
      await expect(adapter.inspectPage("https://example.com/redirect")).rejects.toThrow(
        /private|loopback|blocked/i,
      );
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      fetchSpy.mockRestore();
    }

    backend.db.update((draft) => {
      const target = draft.integrations.find((i) => i.id === "vscode");
      if (target) {
        target.installed = true;
        target.enabled = true;
      }
      const inputPerm = draft.permissions.find((p) => p.key === "input");
      if (inputPerm) inputPerm.enabled = true;
    });
    const blockedLaunch = backend.integrations.launchApp("vscode", ["--version;whoami"]);
    expect(blockedLaunch.ok).toBe(false);
    expect(blockedLaunch.message).toMatch(/unsafe characters/i);
  });

  it("gates application launches by mode, capability flag, and allowlist", () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);

    // Inject discovered app directly into db snapshot for deterministic offline test
    backend.db.update((draft) => {
      draft.discoveredApps = [
        {
          id: "sample-editor",
          name: "Sample Editor",
          executable: "sample-editor",
          location: "/usr/bin/sample-editor",
          category: "editor",
          installed: true,
          approved: false,
          source: "os-discovery",
          lastLaunchedAt: null,
        },
      ];
    });

    backend.computerEngine.updatePermission({
      mode: "observe",
      allowApplicationLaunch: true,
    });
    const observeAttempt = backend.applicationManager.launchApplication("sample-editor", []);
    expect(observeAttempt.ok).toBe(false);
    expect(observeAttempt.message).toMatch(/observe mode/i);

    backend.computerEngine.updatePermission({
      mode: "assist",
      allowApplicationLaunch: true,
    });
    const unapprovedAttempt = backend.applicationManager.launchApplication("sample-editor", []);
    expect(unapprovedAttempt.ok).toBe(false);
    expect(unapprovedAttempt.message).toMatch(/allowlist/i);

    const unknownAttempt = backend.applicationManager.launchApplication("arbitrary-evil-bin", []);
    expect(unknownAttempt.ok).toBe(false);
    expect(unknownAttempt.message).toMatch(/unknown|unverified/i);
  });

  it("requires explicit screen capture enablement and inspects approved uploaded images safely", async () => {
    const dir = makeTempDir();
    const imgDir = path.join(dir, "screens");
    fs.mkdirSync(imgDir, { recursive: true });
    // Valid 1x1 PNG header + bytes
    const minimalPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );
    const imgPath = path.join(imgDir, "ui-shot.png");
    fs.writeFileSync(imgPath, minimalPng);

    const backend = new OnyxBackend(dir, mockCrypto);
    backend.agentPermissions.addApprovedFolder(imgDir);

    // Screen capture blocked by default
    await expect(backend.computerEngine.inspectScreen({ prompt: "Check screen" })).rejects.toThrow(
      /disabled/i,
    );

    // Attach capture bridge and enable screen capture
    backend.attachDesktopCaptureBridge({
      getDisplays: () => [
        { id: "disp-1", label: "Primary", primary: true, width: 1280, height: 720, scaleFactor: 1 },
      ],
      captureScreen: async () => ({
        displayId: "disp-1",
        width: 1,
        height: 1,
        dataUrl: `data:image/png;base64,${minimalPng.toString("base64")}`,
      }),
    });

    // Privacy check: cloud vision disabled + no local vision provider -> observation records warning/privacy gate cleanly
    backend.computerEngine.updatePermission({
      allowScreenCapture: true,
      allowCloudVision: false,
    });
    const obs = await backend.computerEngine.inspectScreen({ prompt: "Describe UI" });
    expect(obs.width).toBe(1);
    expect(obs.height).toBe(1);

    const fileObs = await backend.computerEngine.inspectImage({
      filePath: imgPath,
      prompt: "Check screenshot",
    });
    expect(fileObs.sourceKind).toBe("workspace-image");
    expect(backend.computerEngine.getEnvironment().displays.length).toBe(1);
  });

  it("creates, gates approval on consequential steps, executes, duplicates, and cancels workflows", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);

    const wf = backend.workflowEngine.createWorkflow({
      name: "System Math Check",
      objective: "Evaluate calculation step with approval gate",
      operationMode: "assist",
      steps: [
        {
          title: "Evaluate arithmetic",
          toolId: "calculator",
          input: { expression: "21 * 2" },
          consequential: true,
        },
      ],
    });

    // Without explicitApproval, consequential workflow waits for approval
    const waiting = await backend.workflowEngine.runWorkflow(wf.id, false);
    expect(waiting.status).toBe("awaiting-approval");

    // With explicit approval, runs real calculator tool via ToolRegistry
    const completed = await backend.workflowEngine.runWorkflow(wf.id, true);
    expect(completed.status).toBe("completed");
    expect(completed.progress).toBe(100);
    expect(completed.steps[0]?.status).toBe("completed");

    const dup = backend.workflowEngine.duplicateWorkflow(wf.id);
    expect(dup.id).not.toBe(wf.id);
    expect(dup.status).toBe("awaiting-approval");

    backend.workflowEngine.cancelWorkflow(dup.id);
    const afterCancel = backend.workflowEngine.listWorkflows().find((w) => w.id === dup.id);
    expect(afterCancel?.status).toBe("cancelled");
  });
});
