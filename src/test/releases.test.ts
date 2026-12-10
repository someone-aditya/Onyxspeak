import { describe, expect, it } from "vitest";
import { parseReleases, pickDownload } from "@/components/site/releases";

const asset = (name: string, state = "uploaded") => ({
  name,
  state,
  size: 1024,
  browser_download_url: `https://github.com/someone-aditya/OnyxAI/releases/download/v1/${name}`,
});

const release = (tag: string, extra: Record<string, unknown>) => ({
  tag_name: tag,
  name: tag,
  html_url: "https://github.com/someone-aditya/OnyxAI/releases",
  published_at: "2026-12-10T00:00:00Z",
  draft: false,
  prerelease: false,
  body: "",
  assets: [],
  ...extra,
});

describe("download availability", () => {
  it("offers no download when nothing has been published", () => {
    expect(pickDownload(parseReleases([]), "windows")).toBeNull();
    expect(pickDownload(parseReleases({ message: "Not Found" }), "windows")).toBeNull();
  });

  it("offers no download for a system whose installer is not in any release", () => {
    const releases = parseReleases([release("v1.0.0", { assets: [asset("ONYX-Setup-1.0.0-win-x64.exe")] })]);
    expect(pickDownload(releases, "windows")?.asset.name).toBe("ONYX-Setup-1.0.0-win-x64.exe");
    expect(pickDownload(releases, "mac")).toBeNull();
    expect(pickDownload(releases, "android")).toBeNull();
  });

  it("ignores drafts and files that are not fully uploaded", () => {
    const releases = parseReleases([
      release("v2.0.0", { draft: true, assets: [asset("ONYX-2.exe")] }),
      release("v1.5.0", { assets: [asset("ONYX-1.5.exe", "starter")] }),
    ]);
    expect(pickDownload(releases, "windows")).toBeNull();
  });

  it("prefers the newest stable release and falls back to a beta only without one", () => {
    const beta = release("v1.1.0-beta.1", { prerelease: true, assets: [asset("ONYX-beta.exe")] });
    const stable = release("v1.0.0", { assets: [asset("ONYX-stable.exe")] });
    expect(pickDownload(parseReleases([beta, stable]), "windows")?.asset.name).toBe("ONYX-stable.exe");
    expect(pickDownload(parseReleases([beta]), "windows")?.release.prerelease).toBe(true);
  });
});
