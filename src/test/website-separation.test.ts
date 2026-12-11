import fs from "node:fs";
import path from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { routeTree } from "@/routeTree.gen";

function collectSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx|html)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe("Website separation & AI-free verification", () => {
  it("contains zero AI API endpoints, SDK imports, or Electron imports in website source", () => {
    const root = process.cwd();
    const websiteFiles = [
      ...collectSourceFiles(path.join(root, "src/components/site")),
      ...collectSourceFiles(path.join(root, "src/routes")),
      ...collectSourceFiles(path.join(root, "website")),
    ];

    const forbiddenPatterns: Array<[RegExp, string]> = [
      [/generativelanguage\.googleapis\.com/i, "Gemini API endpoint"],
      [/openrouter\.ai\/api/i, "OpenRouter API endpoint"],
      [/api\.openai\.com/i, "OpenAI API endpoint"],
      [/(localhost|127\.0\.0\.1):(11434|1234)/i, "Local Ollama or LM Studio inference port"],
      [/from\s+["']@google\/genai["']/i, "Gemini SDK import"],
      [/from\s+["']electron["']/i, "Electron runtime import"],
      [/new\s+WebSocket\(/i, "WebSocket client"],
    ];

    const violations: string[] = [];
    for (const filePath of websiteFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const [pattern, label] of forbiddenPatterns) {
        if (pattern.test(content)) {
          violations.push(`${path.relative(root, filePath)} matched forbidden ${label}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("matches all 14 public informational routes without falling back to root 404", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const paths = [
      "/",
      "/features",
      "/how-it-works",
      "/preview",
      "/screenshots",
      "/docs",
      "/changelog",
      "/about",
      "/support",
      "/download",
      "/login",
      "/signup",
      "/privacy",
      "/terms",
    ];

    for (const routePath of paths) {
      const matches = router.matchRoutes(routePath);
      expect(matches.at(-1)?.routeId, `Route ${routePath} should resolve`).not.toBe(rootRouteId);
    }
  });
});
