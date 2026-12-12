import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const desktopDir = path.resolve(import.meta.dirname, "..");
const releaseDir = path.join(desktopDir, "release");
const distDir = path.join(desktopDir, "dist");
const distElectronDir = path.join(desktopDir, "dist-electron");
const resourcesDir = path.join(desktopDir, "resources");

const mode = process.argv[2] ?? "bundle";
const arch = process.argv[3] ?? "";

function assertExists(targetPath, label) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`Missing ${label}: ${targetPath}`);
  }
  const stat = fs.statSync(targetPath);
  if (stat.isFile() && stat.size === 0) {
    throw new Error(`Empty ${label}: ${targetPath}`);
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function verifyRendererLeakFree() {
  const assetsDir = path.join(distDir, "assets");
  assertExists(assetsDir, "built renderer assets directory");
  const jsFiles = fs
    .readdirSync(assetsDir)
    .filter((f) => f.endsWith(".js"))
    .map((f) => path.join(assetsDir, f));

  if (jsFiles.length === 0) {
    throw new Error(`No JS bundles found inside ${assetsDir}`);
  }

  const forbiddenPatterns = [
    /__vite-browser-external/g,
    /["']node:child_process["']/g,
    /["']node:util["']/g,
    /["']node:fs["']/g,
    /["']node:os["']/g,
    /["']node:path["']/g,
    /\.promisify\(/g,
  ];

  for (const file of jsFiles) {
    const content = fs.readFileSync(file, "utf8");
    for (const pattern of forbiddenPatterns) {
      if (pattern.test(content)) {
        throw new Error(
          `Forbidden Node/externalized token matched ${pattern} in renderer bundle: ${path.basename(file)}`,
        );
      }
    }
  }
  console.log(`Renderer safety scan PASSED (${jsFiles.length} JS bundle(s), 0 Node leaks).`);
}

function verifyBundle() {
  assertExists(path.join(distDir, "index.html"), "built renderer HTML");
  assertExists(
    path.join(distElectronDir, "desktop/src/main/index.js"),
    "compiled Electron main entry",
  );
  assertExists(
    path.join(distElectronDir, "desktop/src/preload/index.js"),
    "compiled Electron preload script",
  );
  assertExists(path.join(resourcesDir, "icon.png"), "app PNG icon");
  assertExists(path.join(resourcesDir, "icon.ico"), "Windows ICO icon");
  assertExists(path.join(resourcesDir, "entitlements.mac.plist"), "macOS entitlements plist");
  verifyRendererLeakFree();
  console.log("Desktop bundle & resource verification PASSED.");
}

function writeChecksum(artifactPath) {
  const digest = sha256File(artifactPath);
  const name = path.basename(artifactPath);
  fs.writeFileSync(`${artifactPath}.sha256`, `${digest}  ${name}\n`, "utf8");
  console.log(`SHA-256 (${name}): ${digest}`);
}

function verifyWindowsInstaller() {
  assertExists(releaseDir, "release output directory");
  const files = fs.readdirSync(releaseDir);
  const exeName = files.find((f) => /^ONYX-Setup-.*-win-x64\.exe$/i.test(f));
  if (!exeName) {
    throw new Error(`Missing Windows NSIS installer in ${releaseDir}`);
  }
  const exePath = path.join(releaseDir, exeName);
  const stat = fs.statSync(exePath);
  if (stat.size < 10 * 1024 * 1024) {
    throw new Error(`Windows installer unexpectedly small (${stat.size} bytes): ${exePath}`);
  }
  const magic = fs.readFileSync(exePath).subarray(0, 2).toString("ascii");
  if (magic !== "MZ") {
    throw new Error(`Windows installer does not start with MZ PE header: ${exePath}`);
  }

  const unpackedExe = path.join(releaseDir, "win-unpacked", "ONYX.exe");
  const asarPath = path.join(releaseDir, "win-unpacked", "resources", "app.asar");
  assertExists(unpackedExe, "unpacked ONYX.exe");
  assertExists(asarPath, "packaged Windows app.asar");

  const asarContent = fs.readFileSync(asarPath);
  if (
    !asarContent.includes(Buffer.from("dist/index.html")) &&
    !asarContent.includes(Buffer.from("index.html"))
  ) {
    throw new Error("Packaged app.asar appears to be missing renderer HTML.");
  }

  writeChecksum(exePath);
  console.log(`Windows NSIS verification PASSED: ${exeName} (${stat.size} bytes)`);
}

function verifyMacInstaller(targetArch) {
  if (targetArch !== "arm64" && targetArch !== "x64") {
    throw new Error(`Expected mac architecture 'arm64' or 'x64', got "${targetArch}"`);
  }
  assertExists(releaseDir, "release output directory");
  const files = fs.readdirSync(releaseDir);
  const dmgName = files.find((f) => new RegExp(`^ONYX-.*-mac-${targetArch}\\.dmg$`, "i").test(f));
  if (!dmgName) {
    throw new Error(`Missing macOS ${targetArch} DMG in ${releaseDir}`);
  }
  const dmgPath = path.join(releaseDir, dmgName);
  const stat = fs.statSync(dmgPath);
  if (stat.size < 10 * 1024 * 1024) {
    throw new Error(`macOS DMG unexpectedly small (${stat.size} bytes): ${dmgPath}`);
  }

  if (process.platform === "darwin") {
    const mountPoint = fs.mkdtempSync(`/tmp/onyx-dmg-${targetArch}-`);
    try {
      execFileSync(
        "hdiutil",
        ["attach", dmgPath, "-nobrowse", "-readonly", "-mountpoint", mountPoint],
        {
          stdio: "inherit",
        },
      );
      const appBundle = path.join(mountPoint, "ONYX.app");
      const infoPlist = path.join(appBundle, "Contents", "Info.plist");
      const asarPath = path.join(appBundle, "Contents", "Resources", "app.asar");
      const mainBin = path.join(appBundle, "Contents", "MacOS", "ONYX");
      assertExists(appBundle, "ONYX.app inside DMG");
      assertExists(infoPlist, "Info.plist inside ONYX.app");
      assertExists(asarPath, "app.asar inside ONYX.app");
      assertExists(mainBin, "ONYX binary inside ONYX.app");

      const bundleId = execFileSync("defaults", ["read", infoPlist, "CFBundleIdentifier"], {
        encoding: "utf8",
      }).trim();
      if (bundleId !== "com.adityasingh.onyx") {
        throw new Error(`Unexpected CFBundleIdentifier: ${bundleId}`);
      }
      const lipoOut = execFileSync("lipo", ["-archs", mainBin], { encoding: "utf8" }).trim();
      const expectedMachO = targetArch === "arm64" ? "arm64" : "x86_64";
      if (!lipoOut.includes(expectedMachO)) {
        throw new Error(`Binary architectures "${lipoOut}" do not include "${expectedMachO}"`);
      }
    } finally {
      try {
        execFileSync("hdiutil", ["detach", mountPoint, "-quiet"]);
      } catch {
        // Best-effort cleanup
      }
      fs.rmSync(mountPoint, { recursive: true, force: true });
    }
  }

  writeChecksum(dmgPath);
  console.log(`macOS ${targetArch} DMG verification PASSED: ${dmgName} (${stat.size} bytes)`);
}

if (mode === "bundle") {
  verifyBundle();
} else if (mode === "win") {
  verifyBundle();
  verifyWindowsInstaller();
} else if (mode === "mac") {
  verifyBundle();
  verifyMacInstaller(arch);
} else {
  throw new Error(`Unknown verification mode: ${mode}`);
}
