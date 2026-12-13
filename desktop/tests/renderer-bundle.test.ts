import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const RENDERER_ROOT = path.resolve(import.meta.dirname, "../src/renderer");

function walkTsFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkTsFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe("Electron renderer browser-safety isolation", () => {
  it("never contains non-type runtime imports from Node.js or main/service/backend modules", () => {
    const files = walkTsFiles(RENDERER_ROOT);
    expect(files.length).toBeGreaterThan(5);

    const violations: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? "";
        const isImportLine = /^\s*import\s+/.test(line);
        const isTypeOnlyImport = /^\s*import\s+type\b/.test(line);
        if (isImportLine && !isTypeOnlyImport) {
          if (/(?:node:|\/services\/|\/backend\/|\/database\/|\/main\/|\/preload\/)/.test(line)) {
            violations.push(`${path.relative(RENDERER_ROOT, file)}:${i + 1}: ${line.trim()}`);
          }
        }
        if (
          /\bpromisify\b|\bchild_process\b|\belectron\b/.test(line) &&
          isImportLine &&
          !isTypeOnlyImport
        ) {
          violations.push(`${path.relative(RENDERER_ROOT, file)}:${i + 1}: ${line.trim()}`);
        }
        if (/\/src\/(?:components|routes|lib)\//.test(line)) {
          violations.push(
            `${path.relative(RENDERER_ROOT, file)}:${i + 1}: cross-project import (${line.trim()})`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
