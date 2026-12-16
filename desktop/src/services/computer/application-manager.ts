import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { ApplicationInformation } from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import type { LocalDatabase } from "../../database/store";
import type { IntegrationsService } from "../integrations";

const execFileAsync = promisify(execFile);

const KNOWN_DISCOVERY_TARGETS: Array<{
  id: string;
  name: string;
  executable: string;
  category: ApplicationInformation["category"];
}> = [
  { id: "vscode", name: "Visual Studio Code", executable: "code", category: "editor" },
  { id: "git", name: "Git CLI", executable: "git", category: "developer" },
  { id: "node", name: "Node.js", executable: "node", category: "developer" },
  {
    id: "python",
    name: "Python",
    executable: process.platform === "win32" ? "python" : "python3",
    category: "developer",
  },
  { id: "firefox", name: "Mozilla Firefox", executable: "firefox", category: "browser" },
  { id: "chrome", name: "Google Chrome", executable: "chrome", category: "browser" },
  { id: "chromium", name: "Chromium", executable: "chromium", category: "browser" },
  {
    id: "file-manager",
    name:
      process.platform === "win32"
        ? "File Explorer"
        : process.platform === "darwin"
          ? "Finder"
          : "File Manager",
    executable:
      process.platform === "win32"
        ? "explorer"
        : process.platform === "darwin"
          ? "open"
          : "xdg-open",
    category: "system",
  },
];

async function findExecutableLocation(cmdName: string): Promise<string | null> {
  const probe = process.platform === "win32" ? "where" : "which";
  try {
    const { stdout } = await execFileAsync(probe, [cmdName], { timeout: 1500 });
    const first = stdout.trim().split(/\r?\n/)[0]?.trim();
    return first || null;
  } catch {
    if (process.platform === "darwin") {
      const macMap: Record<string, string> = {
        code: "/Applications/Visual Studio Code.app",
        firefox: "/Applications/Firefox.app",
        chrome: "/Applications/Google Chrome.app",
      };
      const candidate = macMap[cmdName];
      if (candidate && fs.existsSync(candidate)) return candidate;
    }
    return null;
  }
}

export class ApplicationManager {
  private readonly db: LocalDatabase;
  private readonly integrations: IntegrationsService;
  private readonly core: OnyxCore;

  constructor(db: LocalDatabase, integrations: IntegrationsService, core: OnyxCore) {
    this.db = db;
    this.integrations = integrations;
    this.core = core;
    this.core.modules.register({
      id: "application-manager",
      name: "ApplicationManager",
      version: "1.0.0-beta.1",
      status: "ready",
      detail: "OS binary & integration discovery and allowlist-gated launcher",
      capabilities: ["os-binary-lookup", "integration-discovery", "allowlist-launch"],
    });
  }

  listApplications(): ApplicationInformation[] {
    return this.db.getSnapshot().discoveredApps;
  }

  async discoverApplications(): Promise<ApplicationInformation[]> {
    const integrations = await this.integrations.detectAll();
    const snap = this.db.getSnapshot();
    const approvedSet = new Set([
      ...snap.agentPolicy.allowedAppIds.map((a) => a.toLowerCase()),
      ...snap.computerPermission.approvedApps.map((a) => a.toLowerCase()),
    ]);

    const discovered = new Map<string, ApplicationInformation>();

    for (const plugin of integrations) {
      if (!plugin.installed) continue;
      const loc = await findExecutableLocation(plugin.executableHint);
      discovered.set(plugin.id, {
        id: plugin.id,
        name: plugin.name,
        executable: plugin.executableHint,
        location: loc,
        category: plugin.category,
        installed: true,
        approved:
          approvedSet.has(plugin.id.toLowerCase()) ||
          approvedSet.has(plugin.executableHint.toLowerCase()),
        source: "integration",
        lastLaunchedAt: null,
      });
    }

    for (const item of KNOWN_DISCOVERY_TARGETS) {
      if (discovered.has(item.id)) continue;
      const loc = await findExecutableLocation(item.executable);
      if (loc) {
        discovered.set(item.id, {
          id: item.id,
          name: item.name,
          executable: item.executable,
          location: loc,
          category: item.category,
          installed: true,
          approved:
            approvedSet.has(item.id.toLowerCase()) ||
            approvedSet.has(item.executable.toLowerCase()),
          source: "os-discovery",
          lastLaunchedAt: null,
        });
      }
    }

    const previousById = new Map(snap.discoveredApps.map((a) => [a.id, a]));
    const list = Array.from(discovered.values()).map((app) => ({
      ...app,
      lastLaunchedAt: previousById.get(app.id)?.lastLaunchedAt ?? null,
    }));

    this.db.update((draft) => {
      draft.discoveredApps = list;
    });

    return list;
  }

  searchApplications(query: string): ApplicationInformation[] {
    const q = query.trim().toLowerCase();
    const list = this.listApplications();
    if (!q) return list;
    return list.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.executable.toLowerCase().includes(q),
    );
  }

  approveApplication(appId: string, approved: boolean): ApplicationInformation[] {
    const updated = this.db.update((draft) => {
      const target = draft.discoveredApps.find((a) => a.id === appId || a.executable === appId);
      const key = target ? target.id : appId;
      const nextSet = new Set([
        ...draft.computerPermission.approvedApps,
        ...draft.agentPolicy.allowedAppIds,
      ]);
      if (approved) nextSet.add(key);
      else nextSet.delete(key);
      draft.computerPermission.approvedApps = Array.from(nextSet);
      draft.agentPolicy.allowedAppIds = Array.from(nextSet);
      if (target) target.approved = approved;
    });
    return updated.discoveredApps;
  }

  launchApplication(appIdOrExec: string, args: string[] = []): { ok: boolean; message: string } {
    const snap = this.db.getSnapshot();
    if (snap.computerPermission.mode === "observe") {
      return { ok: false, message: "Observe mode blocks application launching." };
    }
    if (!snap.computerPermission.allowApplicationLaunch) {
      return {
        ok: false,
        message: "Application launching is disabled in Computer Control permissions.",
      };
    }

    const cleanId = appIdOrExec.trim();
    const known = snap.discoveredApps.find((a) => a.id === cleanId || a.executable === cleanId);
    if (!known) {
      return {
        ok: false,
        message: `Refused to launch unknown/unverified application "${cleanId}". Run Application Discovery first.`,
      };
    }

    const approvedSet = new Set([
      ...snap.agentPolicy.allowedAppIds.map((a) => a.toLowerCase()),
      ...snap.computerPermission.approvedApps.map((a) => a.toLowerCase()),
    ]);
    if (
      !approvedSet.has(known.id.toLowerCase()) &&
      !approvedSet.has(known.executable.toLowerCase())
    ) {
      return {
        ok: false,
        message: `Application "${known.name}" is not in the approved applications allowlist.`,
      };
    }

    const execTarget = known.location || known.executable;
    // Reject unsafe shell metacharacters in args
    const safeArgs = args.filter((a) => typeof a === "string" && !/[|;&$`<>]/.test(a));

    try {
      const child = spawn(execTarget, safeArgs, {
        detached: true,
        stdio: "ignore",
        shell: false,
      });
      child.unref();
      const now = new Date().toISOString();
      this.db.update((draft) => {
        const target = draft.discoveredApps.find((a) => a.id === known.id);
        if (target) target.lastLaunchedAt = now;
      });
      this.db.appendAudit({
        actor: "ApplicationManager",
        action: "launch_application",
        target: path.basename(execTarget),
        approved: true,
        result: "success",
      });
      return { ok: true, message: `Launched ${known.name}.` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to launch ${known.name}.`;
      this.db.appendAudit({
        actor: "ApplicationManager",
        action: "launch_application",
        target: known.id,
        approved: true,
        result: "error",
        detail: msg,
      });
      return { ok: false, message: msg };
    }
  }
}
