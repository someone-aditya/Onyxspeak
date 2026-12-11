import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnyxBackend } from "../src/backend/onyx-backend";
import { SecretVault, type EncryptionBackend } from "../src/main/secrets";

const mockCryptoAvailable: EncryptionBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(`ENC:${plain}`, "utf-8"),
  decryptString: (buf) => {
    const raw = buf.toString("utf-8");
    if (!raw.startsWith("ENC:")) throw new Error("Bad cipher");
    return raw.slice(4);
  },
};

const mockCryptoUnavailable: EncryptionBackend = {
  isEncryptionAvailable: () => false,
  encryptString: () => {
    throw new Error("Unavailable");
  },
  decryptString: () => {
    throw new Error("Unavailable");
  },
};

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onyx-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("SecretVault & AI Providers", () => {
  it("refuses plaintext secret storage when OS encryption is unavailable", () => {
    const dir = makeTempDir();
    const vault = new SecretVault(dir, mockCryptoUnavailable);
    const res = vault.setKey("gemini", "AIza-secret-demo-key");
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Refusing to store API key in plaintext");
    expect(vault.hasKey("gemini")).toBe(false);
  });

  it("encrypts keys on disk and never leaks decrypted secrets via getState()", () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCryptoAvailable);
    const saveRes = backend.saveProviderApiKey("gemini", "secret-key-12345");
    expect(saveRes.ok).toBe(true);
    expect(backend.vault.getDecryptedKey("gemini")).toBe("secret-key-12345");

    const serializedState = JSON.stringify(backend.getState());
    expect(serializedState).not.toContain("secret-key-12345");
    expect(backend.getState().providers.gemini.hasApiKey).toBe(true);
  });

  it("streams Gemini SSE responses when Online Mode is active", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCryptoAvailable);
    backend.saveProviderApiKey("gemini", "test-gemini-key");

    const ssePayload = [
      'data: {"candidates":[{"content":{"parts":[{"text":"Hello "}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"from Gemini"}]}}]}\n\n',
    ].join("");

    const encoder = new TextEncoder();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(ssePayload));
            controller.close();
          },
        }),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      ),
    );

    const conv = backend.createConversation("Gemini Test");
    const tokens: string[] = [];
    const result = await backend.sendChatMessage({
      conversationId: conv.id,
      prompt: "Say hello",
      onToken: (d) => tokens.push(d),
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result.fullText).toBe("Hello from Gemini");
    expect(tokens.join("")).toBe("Hello from Gemini");
  });

  it("blocks cloud fetch calls at ProviderManager boundary when Offline Mode is active", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCryptoAvailable);
    backend.saveProviderApiKey("gemini", "test-gemini-key");
    backend.updateSettings({ operatingMode: "offline" });

    const testResult = await backend.providers.testProvider("gemini");
    expect(testResult.ok).toBe(false);
    expect(testResult.message).toContain("Offline Mode");
  });

  it("streams Ollama local NDJSON responses and skips all cloud requests in Offline Mode", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCryptoAvailable);
    backend.updateSettings({
      operatingMode: "offline",
      activeProviderId: "ollama",
      activeModelId: "llama3.2:latest",
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("11434/api/version")) {
        return new Response(JSON.stringify({ version: "0.6.0" }), { status: 200 });
      }
      if (url.includes("11434/api/tags")) {
        return new Response(
          JSON.stringify({ models: [{ name: "llama3.2:latest", size: 2_100_000_000 }] }),
          { status: 200 },
        );
      }
      if (url.includes("11434/api/chat")) {
        const ndjson =
          '{"message":{"content":"Local "},"done":false}\n{"message":{"content":"Ollama OK"},"done":true}\n';
        return new Response(ndjson, { status: 200 });
      }
      if (url.includes("1234")) {
        throw new Error("LM Studio not running");
      }
      throw new Error(`Unexpected external fetch in Offline Mode: ${url}`);
    });

    const conv = backend.createConversation("Offline Ollama Test");
    const result = await backend.sendChatMessage({
      conversationId: conv.id,
      prompt: "Verify local chat",
      onToken: () => {},
    });

    expect(result.route.providerId).toBe("ollama");
    expect(result.fullText).toBe("Local Ollama OK");
  });
});
