import { useEffect, useState } from "react";
import { BRAND, type TargetId } from "./content";

export type OsId = "windows" | "mac" | "linux" | "android";

export interface ReleaseAsset {
  name: string;
  url: string;
  sizeBytes: number;
}

export interface PublishedRelease {
  tag: string;
  name: string;
  publishedAt: string | null;
  prerelease: boolean;
  notes: string;
  pageUrl: string;
  // Every installer file GitHub has finished uploading for this release.
  assets: ReleaseAsset[];
  downloads: Partial<Record<OsId, ReleaseAsset>>;
}

export type ReleaseState =
  { status: "loading" } | { status: "error" } | { status: "ready"; releases: PublishedRelease[] };

const EXTENSIONS: Array<[OsId, RegExp]> = [
  ["windows", /\.exe$/i],
  ["mac", /\.dmg$/i],
  ["linux", /\.(appimage|deb)$/i],
  ["android", /\.apk$/i],
];

const ARM = /arm64|aarch64/i;

// Which uploaded file belongs to which download card. File names come from
// desktop/electron-builder.yml (ONYX-<version>-mac-arm64.dmg and so on).
const TARGET_MATCH: Record<TargetId, (name: string) => boolean> = {
  windows: (n) => /\.exe$/i.test(n),
  "mac-arm": (n) => /\.dmg$/i.test(n) && ARM.test(n),
  "mac-intel": (n) => /\.dmg$/i.test(n) && !ARM.test(n),
  "linux-appimage": (n) => /\.appimage$/i.test(n) && !ARM.test(n),
  "linux-deb": (n) => /\.deb$/i.test(n) && !ARM.test(n),
  android: (n) => /\.apk$/i.test(n),
};

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

// Turns the GitHub Releases API response into the releases the site may show.
// Only assets GitHub has finished uploading count: a download button must never
// point at a file that does not exist.
export function parseReleases(payload: unknown): PublishedRelease[] {
  if (!Array.isArray(payload)) return [];
  const out: PublishedRelease[] = [];
  for (const raw of payload) {
    if (typeof raw !== "object" || raw === null) continue;
    const r = raw as Record<string, unknown>;
    if (r["draft"] === true) continue;
    const tag = str(r["tag_name"]);
    if (!tag) continue;
    const downloads: Partial<Record<OsId, ReleaseAsset>> = {};
    const files: ReleaseAsset[] = [];
    const assets = Array.isArray(r["assets"]) ? r["assets"] : [];
    for (const rawAsset of assets) {
      if (typeof rawAsset !== "object" || rawAsset === null) continue;
      const a = rawAsset as Record<string, unknown>;
      const name = str(a["name"]);
      const url = str(a["browser_download_url"]);
      if (!name || !url.startsWith("https://") || a["state"] !== "uploaded") continue;
      const file: ReleaseAsset = {
        name,
        url,
        sizeBytes: typeof a["size"] === "number" ? a["size"] : 0,
      };
      for (const [os, pattern] of EXTENSIONS) {
        if (!pattern.test(name)) continue;
        if (!files.includes(file)) files.push(file);
        if (!downloads[os]) downloads[os] = file;
      }
    }
    out.push({
      tag,
      name: str(r["name"]) || tag,
      publishedAt: str(r["published_at"]) || null,
      prerelease: r["prerelease"] === true,
      notes: str(r["body"]).trim(),
      pageUrl: str(r["html_url"]) || BRAND.releasesUrl,
      assets: files,
      downloads,
    });
  }
  return out;
}

export interface DownloadChoice {
  asset: ReleaseAsset;
  release: PublishedRelease;
}

// Newest stable release that has an installer for this system; a pre-release
// is offered only when no stable release carries one.
export function pickDownload(releases: PublishedRelease[], os: OsId): DownloadChoice | null {
  const withAsset = releases.filter((r) => r.downloads[os]);
  const release = withAsset.find((r) => !r.prerelease) ?? withAsset[0];
  const asset = release?.downloads[os];
  return release && asset ? { asset, release } : null;
}

// Same rule as pickDownload, for one download card (for example macOS on Apple
// Silicon): the card gets a button only when its own file has been published.
export function pickTargetDownload(
  releases: PublishedRelease[],
  target: TargetId,
): DownloadChoice | null {
  const match = TARGET_MATCH[target];
  const find = (r: PublishedRelease) => r.assets.find((a) => match(a.name));
  const withAsset = releases.filter((r) => find(r));
  const release = withAsset.find((r) => !r.prerelease) ?? withAsset[0];
  const asset = release ? find(release) : undefined;
  return release && asset ? { asset, release } : null;
}

export function latestRelease(releases: PublishedRelease[]): PublishedRelease | null {
  return releases.find((r) => !r.prerelease) ?? releases[0] ?? null;
}

export function detectOs(userAgent: string): OsId {
  if (/android/i.test(userAgent)) return "android";
  if (/windows/i.test(userAgent)) return "windows";
  if (/mac os|macintosh/i.test(userAgent)) return "mac";
  if (/linux/i.test(userAgent)) return "linux";
  return "windows";
}

export function formatSize(bytes: number): string {
  if (bytes <= 0) return "";
  return `${(bytes / 1024 / 1024).toFixed(bytes > 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
}

let pending: Promise<ReleaseState> | null = null;

function load(): Promise<ReleaseState> {
  pending ??= fetch(`https://api.github.com/repos/${BRAND.repo}/releases?per_page=30`, {
    headers: { Accept: "application/vnd.github+json" },
  })
    .then(async (res): Promise<ReleaseState> => {
      if (!res.ok) return { status: "error" };
      return { status: "ready", releases: parseReleases(await res.json()) };
    })
    .catch((): ReleaseState => ({ status: "error" }));
  return pending;
}

// Read in the visitor's browser, not on the server: GitHub's limit for
// anonymous requests is per address, and a server shares one for everybody.
export function useReleases(): ReleaseState {
  const [state, setState] = useState<ReleaseState>({ status: "loading" });
  useEffect(() => {
    let live = true;
    void load().then((next) => {
      if (next.status === "error") pending = null;
      if (live) setState(next);
    });
    return () => {
      live = false;
    };
  }, []);
  return state;
}
