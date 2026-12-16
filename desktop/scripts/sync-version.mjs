import fs from "node:fs";
import path from "node:path";

const desktopDir = path.resolve(import.meta.dirname, "..");
const pkgPath = path.join(desktopDir, "package.json");
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const args = process.argv.slice(2);

function getArgValue(flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
}

const rawTag = getArgValue("--tag");
const checkOnly = args.includes("--check");
const writeSummary = process.env["GITHUB_OUTPUT"];

if (!SEMVER_RE.test(pkg.version)) {
  console.error(`Invalid SemVer in desktop/package.json: "${pkg.version}"`);
  process.exit(1);
}

const isPrerelease = pkg.version.includes("-");

if (rawTag) {
  const normalizedTag = rawTag.replace(/^refs\/tags\//, "").replace(/^v/, "");
  if (!SEMVER_RE.test(normalizedTag)) {
    console.error(
      `Release tag "${rawTag}" does not match SemVer (expected vX.Y.Z, vX.Y.Z-alpha.N, or vX.Y.Z-beta.N).`,
    );
    process.exit(1);
  }
  if (normalizedTag !== pkg.version) {
    console.error(
      `Version mismatch: tag "${rawTag}" (${normalizedTag}) !== desktop/package.json (${pkg.version}).`,
    );
    process.exit(1);
  }
  console.log(`Verified release tag ${rawTag} matches desktop/package.json v${pkg.version}.`);
} else if (checkOnly) {
  console.log(`Verified desktop/package.json version: ${pkg.version} (prerelease=${isPrerelease})`);
}

if (writeSummary) {
  fs.appendFileSync(writeSummary, `version=${pkg.version}\n`, "utf8");
  fs.appendFileSync(writeSummary, `prerelease=${isPrerelease ? "true" : "false"}\n`, "utf8");
}
