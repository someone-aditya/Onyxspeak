import type { UpdateState } from "../../../shared/types";

const REPO = "someone-aditya/Onyxspeak";

interface GithubReleaseApi {
  tag_name?: string;
  name?: string;
  html_url?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
}

export interface ParsedSemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: Array<string | number>;
}

export function parseSemVer(version: string): ParsedSemVer | null {
  const cleaned = version.trim().replace(/^v/i, "");
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(cleaned);
  if (!match) return null;
  const prerelease = match[4]
    ? match[4].split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part))
    : [];
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease,
  };
}

export function compareSemVer(a: string, b: string): number {
  const pa = parseSemVer(a);
  const pb = parseSemVer(b);
  if (!pa || !pb) {
    return a.localeCompare(b);
  }
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;

  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    const idA = pa.prerelease[i];
    const idB = pb.prerelease[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    if (idA === idB) continue;
    if (typeof idA === "number" && typeof idB === "number") {
      return idA > idB ? 1 : -1;
    }
    if (typeof idA === "number") return -1;
    if (typeof idB === "number") return 1;
    return idA > idB ? 1 : -1;
  }
  return 0;
}

export function isNewerVersion(candidate: string, current: string): boolean {
  return compareSemVer(candidate, current) > 0;
}

export class UpdateManager {
  private state: UpdateState;

  constructor(currentVersion: string) {
    this.state = {
      currentVersion,
      latestVersion: null,
      status: "idle",
      releaseNotes: null,
      releaseUrl: null,
      downloadProgress: 0,
      error: null,
    };
  }

  getState(): UpdateState {
    return { ...this.state };
  }

  async checkForUpdates(channel: "stable" | "beta"): Promise<UpdateState> {
    this.state = { ...this.state, status: "checking", error: null };
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=15`, {
        headers: { Accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        throw new Error(`GitHub Releases returned HTTP ${res.status}`);
      }
      const raw = (await res.json()) as GithubReleaseApi[];
      const published = raw.filter((r) => !r.draft && (channel === "beta" || !r.prerelease));
      const latest = published[0];
      if (!latest?.tag_name) {
        this.state = {
          ...this.state,
          latestVersion: null,
          status: "up-to-date",
          releaseNotes: "No published installers found on GitHub Releases yet.",
          releaseUrl: `https://github.com/${REPO}/releases`,
        };
        return this.getState();
      }

      const cleanTag = latest.tag_name.replace(/^v/i, "");
      const hasUpdate = isNewerVersion(cleanTag, this.state.currentVersion);
      this.state = {
        ...this.state,
        latestVersion: cleanTag,
        status: hasUpdate ? "available" : "up-to-date",
        releaseNotes: latest.body?.trim() || "No release notes provided.",
        releaseUrl: latest.html_url ?? `https://github.com/${REPO}/releases`,
      };
      return this.getState();
    } catch (err) {
      this.state = {
        ...this.state,
        status: "error",
        error: err instanceof Error ? err.message : "Failed to check GitHub Releases.",
      };
      return this.getState();
    }
  }
}
