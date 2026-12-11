import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { LocalRuntimeDiagnostic, ProviderConfig } from "../../../../shared/types";
import { OpenAiCompatAdapter } from "./openai-compat";

const execFileAsync = promisify(execFile);

export async function detectLmStudioApp(): Promise<boolean> {
  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    await execFileAsync(cmd, ["lms"], { timeout: 1500 });
    return true;
  } catch {
    const home = os.homedir();
    const candidates =
      process.platform === "win32"
        ? [
            path.join(process.env["LOCALAPPDATA"] ?? "", "Programs", "LM Studio", "LM Studio.exe"),
            path.join(process.env["LOCALAPPDATA"] ?? "", "LM-Studio", "LM Studio.exe"),
          ]
        : process.platform === "darwin"
          ? ["/Applications/LM Studio.app", path.join(home, "Applications", "LM Studio.app")]
          : [path.join(home, ".cache", "lm-studio"), "/opt/LM Studio"];
    return candidates.some((p) => p && fs.existsSync(p));
  }
}

export async function probeLmStudioRuntime(endpoint: string): Promise<LocalRuntimeDiagnostic> {
  const base = endpoint.replace(/\/$/, "");
  const installed = await detectLmStudioApp();
  const adapter = new OpenAiCompatAdapter("lmstudio");

  const config: ProviderConfig = {
    id: "lmstudio",
    name: "LM Studio (Local)",
    kind: "local",
    enabled: true,
    endpoint: base,
    hasApiKey: false,
    defaultModel: "",
    lastTestedAt: null,
    status: "offline",
    statusMessage: "",
  };

  try {
    const models = await adapter.listModels(config, null);
    return {
      providerId: "lmstudio",
      installed: installed || true,
      running: true,
      connected: true,
      modelReady: models.length > 0,
      endpoint: base,
      version: null,
      models,
      error:
        models.length === 0
          ? "LM Studio local server is running, but no model is loaded yet."
          : null,
      downloadUrl: "https://lmstudio.ai/",
    };
  } catch (err) {
    return {
      providerId: "lmstudio",
      installed,
      running: false,
      connected: false,
      modelReady: false,
      endpoint: base,
      version: null,
      models: [],
      error: err instanceof Error ? err.message : "LM Studio local server is not running.",
      downloadUrl: "https://lmstudio.ai/",
    };
  }
}
