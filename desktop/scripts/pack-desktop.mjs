import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = path.resolve(import.meta.dirname, "..");

export const SIGNING_AND_NOTARIZATION_ENV_KEYS = [
  "CSC_LINK",
  "CSC_KEY_PASSWORD",
  "CSC_INSTALLER_LINK",
  "CSC_INSTALLER_KEY_PASSWORD",
  "CSC_NAME",
  "CSC_KEYCHAIN",
  "WIN_CSC_LINK",
  "WIN_CSC_KEY_PASSWORD",
  "APPLE_ID",
  "APPLE_APP_SPECIFIC_PASSWORD",
  "APPLE_TEAM_ID",
  "APPLE_API_KEY",
  "APPLE_API_KEY_ID",
  "APPLE_API_ISSUER",
  "APPLE_KEYCHAIN",
  "APPLE_KEYCHAIN_PROFILE",
];

/**
 * Sanitizes signing/notarization environment variables so empty strings
 * (such as unset GitHub Actions secrets `${{ secrets.MAC_CSC_LINK }}`)
 * never cause electron-builder's MacPackager to resolve "" to the desktop directory.
 */
export function buildPackagingPlan(target, extraArgs = [], sourceEnv = process.env) {
  const env = { ...sourceEnv };

  for (const key of SIGNING_AND_NOTARIZATION_ENV_KEYS) {
    const val = env[key];
    if (typeof val === "string" && val.trim() === "") {
      delete env[key];
    }
  }

  const builderArgs = [];
  if (target === "win") {
    builderArgs.push("--win", "nsis", "--x64");
  } else if (target === "mac") {
    builderArgs.push("--mac", "dmg", "zip", "--arm64", "--x64");
  } else if (target === "mac:arm64") {
    builderArgs.push("--mac", "dmg", "zip", "--arm64");
  } else if (target === "mac:x64") {
    builderArgs.push("--mac", "dmg", "zip", "--x64");
  } else {
    throw new Error(`Unsupported packaging target: ${target}`);
  }

  const hasMacSigningConfig = Boolean(env.CSC_LINK || env.CSC_NAME || env.CSC_KEYCHAIN);
  const isMacTarget = target.startsWith("mac");

  if (isMacTarget && !hasMacSigningConfig) {
    env.CSC_IDENTITY_AUTO_DISCOVERY = "false";
    builderArgs.push("-c.mac.identity=null");
  } else if (isMacTarget && hasMacSigningConfig) {
    env.CSC_IDENTITY_AUTO_DISCOVERY = env.CSC_IDENTITY_AUTO_DISCOVERY ?? "true";
    // Override default `mac.identity: null` in electron-builder.yml when signing credentials exist.
    builderArgs.push("-c.mac.identity=");
  }

  builderArgs.push("--config", "electron-builder.yml", "--publish", "never", ...extraArgs);

  return { env, builderArgs, hasMacSigningConfig };
}

function runMain() {
  const target = process.argv[2];
  if (!target) {
    console.error("Usage: node scripts/pack-desktop.mjs <win|mac|mac:arm64|mac:x64> [args...]");
    process.exit(1);
  }
  const extraArgs = process.argv.slice(3);
  const { env, builderArgs, hasMacSigningConfig } = buildPackagingPlan(
    target,
    extraArgs,
    process.env,
  );

  if (target.startsWith("mac")) {
    console.log(
      hasMacSigningConfig
        ? "ONYX macOS packaging: signing credentials detected."
        : "ONYX macOS packaging: no Apple signing certificate configured — running clean unsigned build (identity=null, CSC_IDENTITY_AUTO_DISCOVERY=false).",
    );
  }

  const npmExec = process.platform === "win32" ? "npx.cmd" : "npx";
  const result = spawnSync(npmExec, ["electron-builder", ...builderArgs], {
    cwd: desktopDir,
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });

  if (result.error) {
    console.error(result.error);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}

const isEntry =
  process.argv[1] &&
  fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1]);

if (isEntry) {
  runMain();
}
