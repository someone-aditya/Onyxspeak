import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import type { EncryptionBackend } from "../src/main/secrets";
import {
  applyDictationUtterance,
  matchesWakeWord,
  parseVoiceCommand,
} from "../src/services/voice/voice-service";

const mockCrypto: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(p, "utf-8"),
  decryptString: (b) => b.toString("utf-8"),
};

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-backend-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("ONYX Desktop Backend Core Workflows", () => {
  it("persists state atomically across backend restarts and supports soft-delete recovery", () => {
    const dir = makeTempDir();
    const backend1 = new OnyxBackend(dir, mockCrypto);
    const conv = backend1.createConversation("Architecture Notes");
    backend1.addMemory("User prefers concise engineering notes", "preference", true);
    backend1.softDeleteConversation(conv.id);

    const backend2 = new OnyxBackend(dir, mockCrypto);
    const snap = backend2.getState();
    expect(snap.memories).toHaveLength(1);
    expect(snap.conversations[0]?.deletedAt).toBeTruthy();

    backend2.restoreConversation(conv.id);
    expect(backend2.getState().conversations[0]?.deletedAt).toBeNull();
  });

  it("handles voice dictation grammar, commands, and wake-word detection", () => {
    const d1 = applyDictationUtterance("", "hello world comma testing period");
    expect(d1.text).toBe("Hello world , testing .");

    const d2 = applyDictationUtterance(d1.text, "new paragraph");
    expect(d2.action).toBe("new-paragraph");
    expect(d2.text.endsWith("\n\n")).toBe(true);

    expect(parseVoiceCommand("switch to offline mode")).toMatchObject({
      kind: "mode",
      mode: "offline",
    });
    expect(parseVoiceCommand("emergency stop everything")).toMatchObject({
      kind: "emergency-stop",
    });
    expect(matchesWakeWord("Hey ONYX open creator studio", "Hey ONYX")).toEqual({
      matched: true,
      remainder: "open creator studio",
    });
  });

  it("scaffolds Creator Studio projects, blocks path traversal, runs checks, and exports ZIP", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    const project = backend.creator.createProject({
      name: "Nova Portfolio",
      category: "website",
      description: "Minimal dark landing page",
    });

    expect(project.entryHtmlPath).toBe("index.html");
    expect(fs.existsSync(path.join(project.rootPath, "index.html"))).toBe(true);

    expect(() => backend.creator.updateFile(project.id, "../../outside-escape.txt", "bad")).toThrow(
      /Unsafe path/i,
    );

    const check = backend.creator.runChecks(project.id);
    expect(check.passed).toBe(true);

    const zipOut = path.join(dir, "export.zip");
    await backend.creator.exportZip(project.id, zipOut);
    expect(fs.existsSync(zipOut)).toBe(true);
    expect(fs.statSync(zipOut).size).toBeGreaterThan(100);
  });

  it("gates sensitive Mission Control tasks with approval queue and halts on Emergency Stop", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    const task = backend.mission.createTask({
      title: "Organize Workspace",
      prompt: "List files in workspace",
      agent: "file-management",
    });

    expect(task.requiresApproval).toBe(true);
    expect(backend.mission.listApprovals()).toHaveLength(1);

    await expect(backend.mission.runTask(task.id)).rejects.toThrow(/approval/i);

    backend.emergencyStop();
    const updated = backend.mission.listTasks().find((t) => t.id === task.id);
    expect(updated?.status).toBe("cancelled");
    expect(backend.mission.listApprovals()).toHaveLength(0);
  });

  it("samples real OS telemetry and creates/restores manual backups", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    const doc = backend.knowledge.createNote("API Spec", "Endpoints and schemas", "Engineering");
    expect(doc.title).toBe("API Spec");

    const backup = backend.backup.createBackup("pre-edit");
    expect(fs.existsSync(backup.filePath)).toBe(true);

    backend.knowledge.delete(doc.id);
    expect(backend.knowledge.list()).toHaveLength(0);

    backend.backup.restoreBackup(backup.filePath);
    expect(backend.knowledge.list()).toHaveLength(1);

    expect(() => backend.backup.restoreBackup(path.join(dir, "..", "outside.json"))).toThrow(
      /Invalid backup path/i,
    );

    const metrics = backend.systemMonitor.sample(dir);
    expect(metrics.cpuCores).toBeGreaterThan(0);
    expect(metrics.ramTotalBytes).toBeGreaterThan(0);
    expect(metrics.processMemoryRssBytes).toBeGreaterThan(0);
  });
});
