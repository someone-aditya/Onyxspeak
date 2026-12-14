import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPackagingPlan } from "../scripts/pack-desktop.mjs";

const DESKTOP_ROOT = path.resolve(import.meta.dirname, "..");
const REPO_ROOT = path.resolve(DESKTOP_ROOT, "..");

describe("ONYX desktop packaging & unsigned macOS configuration", () => {
  it("strips empty GitHub Actions signing env vars so macOS builds never resolve '' to desktop dir", () => {
    const plan = buildPackagingPlan("mac:arm64", [], {
      PATH: "/usr/bin",
      CSC_LINK: "",
      CSC_KEY_PASSWORD: "",
      CSC_NAME: "   ",
      APPLE_ID: "",
      APPLE_APP_SPECIFIC_PASSWORD: "",
      APPLE_TEAM_ID: "",
    });

    expect(plan.hasMacSigningConfig).toBe(false);
    expect(plan.env.CSC_LINK).toBeUndefined();
    expect(plan.env.CSC_KEY_PASSWORD).toBeUndefined();
    expect(plan.env.CSC_NAME).toBeUndefined();
    expect(plan.env.APPLE_ID).toBeUndefined();
    expect(plan.env.CSC_IDENTITY_AUTO_DISCOVERY).toBe("false");
    expect(plan.builderArgs).toContain("-c.mac.identity=null");
    expect(plan.builderArgs).toContain("--arm64");
    expect(plan.builderArgs).toContain("dmg");
    expect(plan.builderArgs).toContain("zip");
  });

  it("enables macOS x64 unsigned packaging with dmg + zip targets", () => {
    const plan = buildPackagingPlan("mac:x64", [], { PATH: "/usr/bin" });
    expect(plan.hasMacSigningConfig).toBe(false);
    expect(plan.env.CSC_IDENTITY_AUTO_DISCOVERY).toBe("false");
    expect(plan.builderArgs).toContain("--x64");
    expect(plan.builderArgs).toContain("dmg");
    expect(plan.builderArgs).toContain("zip");
    expect(plan.builderArgs).toContain("-c.mac.identity=null");
  });

  it("allows signing when a real CSC_LINK certificate is supplied", () => {
    const plan = buildPackagingPlan("mac:arm64", [], {
      PATH: "/usr/bin",
      CSC_LINK: "base64-cert-payload",
      CSC_KEY_PASSWORD: "secret",
    });
    expect(plan.hasMacSigningConfig).toBe(true);
    expect(plan.env.CSC_LINK).toBe("base64-cert-payload");
    expect(plan.env.CSC_IDENTITY_AUTO_DISCOVERY).toBe("true");
    expect(plan.builderArgs).toContain("-c.mac.identity=");
    expect(plan.builderArgs).not.toContain("-c.mac.identity=null");
  });

  it("strips empty WIN_CSC_LINK on Windows builds", () => {
    const plan = buildPackagingPlan("win", [], {
      PATH: "/usr/bin",
      WIN_CSC_LINK: "",
      WIN_CSC_KEY_PASSWORD: "",
    });
    expect(plan.env.WIN_CSC_LINK).toBeUndefined();
    expect(plan.env.WIN_CSC_KEY_PASSWORD).toBeUndefined();
    expect(plan.builderArgs).toEqual([
      "--win",
      "nsis",
      "--x64",
      "--config",
      "electron-builder.yml",
      "--publish",
      "never",
    ]);
  });

  it("configures electron-builder.yml for unsigned macOS + Windows NSIS at version 1.0.0-alpha.2", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(DESKTOP_ROOT, "package.json"), "utf8"));
    expect(pkg.version).toBe("1.0.0-alpha.2");

    const builderYml = fs.readFileSync(path.join(DESKTOP_ROOT, "electron-builder.yml"), "utf8");
    expect(builderYml).toContain("identity: null");
    expect(builderYml).toContain("forceCodeSigning: false");
    expect(builderYml).toContain("entitlements: resources/entitlements.mac.plist");
    expect(builderYml).toContain("artifactName: ONYX-${version}-mac-${arch}.${ext}");
    expect(builderYml).toContain("artifactName: ONYX-Setup-${version}-win-${arch}.${ext}");

    const workflow = fs.readFileSync(
      path.join(REPO_ROOT, ".github/workflows/release-desktop.yml"),
      "utf8",
    );
    expect(workflow).not.toContain("CSC_LINK: ${{ secrets.MAC_CSC_LINK }}");
    expect(workflow).not.toContain("WIN_CSC_LINK: ${{ secrets.WIN_CSC_LINK }}");
  });
});
