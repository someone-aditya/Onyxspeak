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

  it("starts with onboardingCompleted = false and persists completion across restart", () => {
    const dir = makeTempDir();
    const firstRun = new OnyxBackend(dir, mockCryptoAvailable);
    expect(firstRun.getState().settings.onboardingCompleted).toBe(false);

    firstRun.updateSettings({ onboardingCompleted: true, operatingMode: "offline" });

    const secondRun = new OnyxBackend(dir, mockCryptoAvailable);
    expect(secondRun.getState().settings.onboardingCompleted).toBe(true);
    expect(secondRun.getState().settings.operatingMode).toBe("offline");
  });

  it("validates disk/catalog/loopback, streams progress, and handles cancellation for Ollama pulls", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCryptoAvailable);

    const catalog = backend.providers.getOllamaCatalog();
    expect(catalog.length).toBeGreaterThanOrEqual(4);
    expect(catalog.some((m) => m.id === "llama3.2:3b")).toBe(true);

    // Reject unknown model IDs outside the curated catalog
    await expect(
      backend.providers.pullLocalOllamaModel("untrusted/unknown-model", () => {}),
    ).rejects.toThrow("not in the curated official Ollama library catalog");

    // Reject non-loopback Ollama endpoint
    backend.updateProviderConfig("ollama", { endpoint: "https://remote.example.com" });
    await expect(backend.providers.pullLocalOllamaModel("llama3.2:1b", () => {})).rejects.toThrow(
      "local loopback URL",
    );

    // Restore localhost endpoint and verify insufficient disk check
    backend.updateProviderConfig("ollama", { endpoint: "http://127.0.0.1:11434" });
    vi.spyOn(fs, "statfsSync").mockReturnValue({
      bavail: 100,
      bsize: 4096,
      blocks: 1000,
    } as unknown as fs.StatsFs);

    await expect(backend.providers.pullLocalOllamaModel("llama3.2:1b", () => {})).rejects.toThrow(
      "Insufficient free disk space",
    );

    // Restore healthy disk space and verify NDJSON progress streaming
    vi.spyOn(fs, "statfsSync").mockReturnValue({
      bavail: 50_000_000,
      bsize: 4096,
      blocks: 100_000_000,
    } as unknown as fs.StatsFs);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/pull")) {
        const ndjson =
          [
            '{"status":"pulling manifest","completed":0,"total":1000}',
            '{"status":"downloading","completed":500,"total":1000}',
            '{"status":"verifying sha256 digest","completed":1000,"total":1000}',
            '{"status":"success","completed":1000,"total":1000}',
          ].join("\n") + "\n";
        return new Response(ndjson, { status: 200 });
      }
      if (url.includes("/api/version")) {
        return new Response(JSON.stringify({ version: "0.6.0" }), { status: 200 });
      }
      if (url.includes("/api/tags")) {
        return new Response(
          JSON.stringify({ models: [{ name: "llama3.2:1b", size: 1_300_000_000 }] }),
          {
            status: 200,
          },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const events: number[] = [];
    await backend.providers.pullLocalOllamaModel("llama3.2:1b", (p) => events.push(p.percent));
    expect(events).toContain(0);
    expect(events).toContain(50);
    expect(events).toContain(100);
    expect(backend.providers.cancelOllamaPull("llama3.2:1b")).toBe(false);
  });

  it("probes LM Studio local server on localhost and detects loaded models", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCryptoAvailable);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("1234/v1/models")) {
        return new Response(JSON.stringify({ data: [{ id: "qwen2.5-7b-instruct" }] }), {
          status: 200,
        });
      }
      throw new Error("Connection refused");
    });

    const runtimes = await backend.providers.probeLocalRuntimes();
    expect(runtimes.lmstudio.connected).toBe(true);
    expect(runtimes.lmstudio.modelReady).toBe(true);
    expect(runtimes.lmstudio.models[0]?.id).toBe("qwen2.5-7b-instruct");
    expect(runtimes.ollama.connected).toBe(false);
  });

  it("sends Gemini API key in x-goog-api-key header (not URL) and scrubs 401 errors", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCryptoAvailable);
    const secret = "AIzaSecretDemoKeyValue987";
    backend.saveProviderApiKey("gemini", secret);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { message: `Invalid key ${secret}` } }), {
        status: 401,
        statusText: "Unauthorized",
      }),
    );

    const res = await backend.providers.testProvider("gemini");
    expect(res.ok).toBe(false);
    expect(res.message).toContain("authentication failed");
    expect(res.message).not.toContain(secret);

    const [calledUrl, calledInit] = fetchSpy.mock.calls[0]!;
    expect(String(calledUrl)).not.toContain(secret);
    expect(String(calledUrl)).not.toContain("key=");
    expect((calledInit?.headers as Record<string, string>)?.["x-goog-api-key"]).toBe(secret);
  });

  it("preserves partial streamed tokens cleanly on emergencyStop without creating a failure bubble", async () => {
    const dir = makeTempDir();
    const backend = new OnyxBackend(dir, mockCryptoAvailable);
    backend.saveProviderApiKey("gemini", "test-gemini-key");

    const encoder = new TextEncoder();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      const signal = init?.signal as AbortSignal | undefined;
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"candidates":[{"content":{"parts":[{"text":"Partial "}]}}]}\n\n',
            ),
          );
          if (signal) {
            signal.addEventListener("abort", () => {
              controller.error(new DOMException("The operation was aborted", "AbortError"));
            });
          }
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    });

    const conv = backend.createConversation("Stop Test");
    const tokens: string[] = [];
    const pending = backend.sendChatMessage({
      conversationId: conv.id,
      prompt: "Stream until stopped",
      onToken: (delta) => {
        tokens.push(delta);
        backend.emergencyStop();
      },
    });

    const result = await pending;
    expect(result.stopped).toBe(true);
    expect(tokens.join("")).toBe("Partial ");

    const savedConv = backend.getState().conversations.find((c) => c.id === conv.id)!;
    const lastMsg = savedConv.messages[savedConv.messages.length - 1]!;
    expect(lastMsg.error).toBeUndefined();
    expect(lastMsg.content).toContain("Partial");
    expect(lastMsg.content).toContain("[Stopped by user]");
  });
});
