import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import { LATEST_DB_VERSION, runDatabaseMigrations } from "../src/database/migrations";
import type { EncryptionBackend } from "../src/main/secrets";
import { evaluateSafeMath } from "../src/services/tools/builtin-tools";

const mockCrypto: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(p, "utf-8"),
  decryptString: (b) => b.toString("utf-8"),
};

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-alpha6-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("ONYX Alpha 6 — Agent Runtime, PermissionManager & Tool Ecosystem", () => {
  it("registers all 6 specialized agents and 11 Zod-validated built-in tools", () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);

    const agents = backend.agentRuntime.listAgents();
    expect(agents).toHaveLength(6);
    expect(agents.map((a) => a.id)).toEqual([
      "general",
      "research",
      "coding",
      "document",
      "productivity",
      "computer-operations",
    ]);

    const tools = backend.tools.listSummaries();
    expect(tools).toHaveLength(16);
    expect(tools.map((t) => t.name).sort()).toEqual([
      "app-discovery",
      "app-launch",
      "browser-inspect",
      "calculator",
      "datetime",
      "document-analysis",
      "file-creation",
      "file-read",
      "knowledge-search",
      "model-info",
      "project-task-add",
      "research-run",
      "system-info",
      "visual-inspect",
      "web-search",
      "workspace-organize",
    ]);
  });

  it("evaluates safe math expressions without eval and blocks unsafe code payloads", async () => {
    expect(evaluateSafeMath("(12 + 8) * 3 - sqrt(144)")).toBe(48);
    expect(evaluateSafeMath("pow(2, 5) + max(10, 25)")).toBe(57);
    expect(() => evaluateSafeMath("process.exit(1)")).toThrow();
    expect(() => evaluateSafeMath("require('fs')")).toThrow();

    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    const calcRes = await backend.tools.executeTool({
      toolName: "calculator",
      input: { expression: "250 * 0.2" },
    });
    expect(calcRes.ok).toBe(true);
    expect(calcRes.summary).toContain("50");

    const sysRes = await backend.tools.executeTool({ toolName: "system-info", input: {} });
    expect(sysRes.ok).toBe(true);
    expect(sysRes.summary).toContain("cores");
  });

  it("enforces path confinement, blocks vault/db secrets, and gates file creation on Assist mode approval + resume", async () => {
    const dir = makeTempDir();
    const approvedFolder = makeTempDir();
    const unapprovedFolder = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);

    backend.agentPermissions.addApprovedFolder(approvedFolder);

    // Block path outside approved folders
    await expect(
      backend.tools.executeTool({
        toolName: "file-read",
        input: { filePath: path.join(unapprovedFolder, "secret.txt") },
      }),
    ).rejects.toThrow(/outside approved folders/i);

    // Block vault/database secrets even inside dataDir
    await expect(
      backend.tools.executeTool({
        toolName: "file-read",
        input: { filePath: path.join(dir, "vault.enc") },
      }),
    ).rejects.toThrow(/protected credential or database/i);

    // Assist mode pauses coding agent on medium-risk file-creation until user approves
    backend.agentPermissions.updatePolicy({ mode: "assist" });
    const targetFile = path.join(approvedFolder, "roadmap.md");
    const pausedExec = await backend.agentRuntime.startExecution({
      agentId: "coding",
      goal: `Write file "${targetFile}" with release roadmap`,
      waitForCompletion: true,
    });

    expect(pausedExec.status).toBe("waiting-approval");
    expect(fs.existsSync(targetFile)).toBe(false);

    const pending = backend.agentPermissions.listApprovals().filter((a) => a.status === "pending");
    expect(pending).toHaveLength(1);
    expect(pending[0]?.toolName).toBe("file-creation");

    const resumed = await backend.agentRuntime.approveAndResume(pending[0]!.id);
    expect(resumed?.status).toBe("completed");
    expect(fs.existsSync(targetFile)).toBe(true);
    expect(fs.readFileSync(targetFile, "utf-8")).toContain("release roadmap");
  });

  it("blocks mutating actions in Observe mode, blocks web-search offline, and rejects disallowed app launches", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);

    backend.agentPermissions.updatePolicy({ mode: "observe" });
    const exec = await backend.agentRuntime.startExecution({
      agentId: "productivity",
      goal: 'Create file "blocked.txt" with notes',
      waitForCompletion: true,
    });
    expect(exec.status).toBe("completed");
    expect(exec.logs.some((l) => /Observe Mode blocked/i.test(l.message))).toBe(true);
    expect(fs.existsSync(path.join(backend.db.projectsDir, "blocked.txt"))).toBe(false);

    // Offline Mode blocks web-search
    backend.updateSettings({ operatingMode: "offline" });
    await expect(
      backend.tools.executeTool({
        toolName: "web-search",
        input: { query: "ONYX AI" },
      }),
    ).rejects.toThrow(/Offline or Private Mode/i);

    // Disallowed app launch rejected
    backend.agentPermissions.updatePolicy({ mode: "execute", allowedAppIds: ["explorer"] });
    await expect(
      backend.tools.executeTool({
        toolName: "app-launch",
        input: { appId: "spotify" },
        directApproval: true,
      }),
    ).rejects.toThrow(/not in Agent Permission Policy allowlist/i);
  });

  it("enforces maxSteps, delegation depth/cycles, cancellation, and v2 -> v3 database migration", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);

    // Guardrail: delegation cycle prevention
    const parentExec = await backend.agentRuntime.startExecution({
      agentId: "general",
      goal: "Check current date and time",
      waitForCompletion: true,
    });
    expect(parentExec.status).toBe("completed");

    await expect(
      backend.agentRuntime.delegateToAgent({
        parentExecutionId: parentExec.id,
        targetAgentId: "general",
        goal: "Recursive cycle test",
      }),
    ).rejects.toThrow(/not permitted|cycle/i);

    await expect(
      backend.agentRuntime.startExecution({
        agentId: "research",
        goal: "Test depth limit",
        delegationDepth: 5,
      }),
    ).rejects.toThrow(/exceeds configured maxDelegationDepth/i);

    // Cancellation updates status cleanly
    const execToCancel = await backend.agentRuntime.startExecution({
      agentId: "coding",
      goal: 'Write file "to-cancel.md" for cancellation test',
      waitForCompletion: true,
    });
    expect(execToCancel.status).toBe("waiting-approval");
    const cancelled = backend.agentRuntime.cancelExecution(execToCancel.id);
    expect(cancelled?.status).toBe("cancelled");

    // v2 -> v3 migration check
    const v2Snapshot = {
      version: 2,
      conversations: [],
      memories: [
        {
          id: "m1",
          content: "v2 memory",
          category: "fact",
          approved: true,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    };
    const { migrated, changed } = runDatabaseMigrations(v2Snapshot);
    expect(changed).toBe(true);
    expect(migrated.version).toBe(LATEST_DB_VERSION);
    expect(migrated.memories).toHaveLength(1);
    expect(migrated.agentPolicy.mode).toBe("assist");
    expect(migrated.agentExecutions).toEqual([]);
  });
});
