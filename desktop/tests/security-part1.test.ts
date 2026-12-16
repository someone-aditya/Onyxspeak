import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import { redactSensitiveText } from "../src/core/logger";
import type { EncryptionBackend } from "../src/main/secrets";
import { evaluateSafeMath } from "../src/services/tools/builtin-tools";

const mockCrypto: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(p, "utf-8"),
  decryptString: (b) => b.toString("utf-8"),
};

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-sec-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("ONYX Part 1 Security & Isolation Verification", () => {
  it("never exposes saved API keys in getState(), vault status, core logs, or persistent memory", () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    const geminiSecret = "AIzaSySuperSecretGeminiKey9876543210";
    const openRouterSecret = "sk-or-v1-supersecret98765432109876543210";

    backend.saveProviderApiKey("gemini", geminiSecret);
    backend.saveProviderApiKey("openrouter", openRouterSecret);
    backend.core.logger.info("SecurityCheck", `Testing header Bearer ${openRouterSecret}`);

    const serializedState = JSON.stringify(backend.getState());
    expect(serializedState).not.toContain(geminiSecret);
    expect(serializedState).not.toContain(openRouterSecret);

    const scrubbed = redactSensitiveText(
      `?key=${geminiSecret} Authorization: Bearer ${openRouterSecret}`,
    );
    expect(scrubbed).not.toContain(geminiSecret);
    expect(scrubbed).not.toContain(openRouterSecret);

    expect(() =>
      backend.memoryEngine.createRecord({
        content: `Backup key: ${geminiSecret}`,
        category: "frequent-info",
      }),
    ).toThrow(/sensitive credential/i);
  });

  it("blocks path traversal, unapproved folders, and sensitive credential files across Agents and Creator Studio", async () => {
    const dir = makeTempDir();
    const outsideDir = makeTempDir();
    const outsideSecret = path.join(outsideDir, "secret.txt");
    fs.writeFileSync(outsideSecret, "sensitive", "utf-8");

    const backend = new OnyxBackend(dir, mockCrypto);

    await expect(
      backend.tools.executeTool({
        toolName: "file-read",
        input: { filePath: outsideSecret },
      }),
    ).rejects.toThrow(/outside approved folders/i);

    await expect(
      backend.tools.executeTool({
        toolName: "file-read",
        input: { filePath: path.join(dir, "vault.enc") },
      }),
    ).rejects.toThrow(/security boundary|protected credential|outside approved/i);

    const project = backend.creator.createProject({
      name: "SafeApp",
      category: "web-app",
      description: "Test",
    });
    expect(() => backend.creator.updateFile(project.id, "../../../../etc/passwd", "x")).toThrow(
      /Unsafe path/i,
    );
  });

  it("rejects JavaScript code injection inside safe calculator tool", () => {
    expect(() => evaluateSafeMath("process.exit(1)")).toThrow();
    expect(() => evaluateSafeMath("globalThis.fetch('http://evil')")).toThrow();
    expect(() => evaluateSafeMath("constructor.constructor('return 1')()")).toThrow();
    expect(evaluateSafeMath("round((10 + 5) * 2 / 3)")).toBe(10);
  });

  it("enforces privacy & offline cloud egress blocks across IntelligenceEngine", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCrypto);
    backend.saveProviderApiKey("gemini", "AIzaSyMockCloudKeyForTest1234567");
    backend.updateProviderConfig("gemini", { enabled: true });

    backend.updateSettings({ operatingMode: "offline" });
    const offlineRoute = await backend.intelligence.previewRoute({
      messages: [{ role: "user", content: "Summarize architecture" }],
    });
    expect(offlineRoute.dataLeavesDevice).toBe(false);
    expect(offlineRoute.providerKind === "cloud").toBe(false);

    backend.updateSettings({ operatingMode: "online", privateMode: true });
    const privateRoute = await backend.intelligence.previewRoute({
      messages: [{ role: "user", content: "Summarize architecture" }],
    });
    expect(privateRoute.privacyBlockedCloud).toBe(true);
    expect(privateRoute.dataLeavesDevice).toBe(false);
  });
});
