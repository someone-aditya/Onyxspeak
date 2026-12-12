import { describe, expect, it } from "vitest";
import { compareSemVer, isNewerVersion, parseSemVer } from "../src/main/updater";

describe("Desktop update SemVer comparison", () => {
  it("parses release and prerelease tags accurately", () => {
    expect(parseSemVer("v1.0.0-alpha.1")).toEqual({
      major: 1,
      minor: 0,
      patch: 0,
      prerelease: ["alpha", 1],
    });
    expect(parseSemVer("1.2.3")).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: [],
    });
    expect(parseSemVer("invalid")).toBeNull();
  });

  it("ranks prereleases below stable releases and detects newer builds", () => {
    expect(compareSemVer("1.0.0", "1.0.0-alpha.1")).toBeGreaterThan(0);
    expect(compareSemVer("1.0.0-alpha.2", "1.0.0-alpha.1")).toBeGreaterThan(0);
    expect(compareSemVer("1.0.0-beta.1", "1.0.0-alpha.9")).toBeGreaterThan(0);
    expect(compareSemVer("1.0.0-alpha.1", "1.0.0")).toBeLessThan(0);
    expect(isNewerVersion("1.0.0", "1.0.0-alpha.1")).toBe(true);
    expect(isNewerVersion("1.0.0-alpha.1", "1.0.0")).toBe(false);
    expect(isNewerVersion("1.0.0-alpha.1", "1.0.0-alpha.1")).toBe(false);
  });
});
