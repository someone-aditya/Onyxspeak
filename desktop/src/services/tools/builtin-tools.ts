import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { LocalDatabase } from "../../database/store";
import type { PermissionManager } from "../agents/permission-manager";
import type { IntegrationsService } from "../integrations";
import type { IntelligenceEngine } from "../intelligence";
import type { KnowledgeLibraryService } from "../knowledge-library";
import type { ProviderManager } from "../providers/manager";
import type { SystemMonitorService } from "../system-monitor";
import type { ToolRegistry } from "./tool-registry";

// Recursive-descent math expression evaluator (NO eval / NO new Function)
export function evaluateSafeMath(expression: string): number {
  const src = expression.trim();
  if (!src || src.length > 240) {
    throw new Error("Expression must be 1–240 characters.");
  }

  let pos = 0;

  const skipWs = () => {
    while (pos < src.length && /\s/.test(src[pos]!)) pos += 1;
  };

  const peek = (): string | undefined => {
    skipWs();
    return src[pos];
  };

  const parseIdentifier = (): string => {
    skipWs();
    const start = pos;
    while (pos < src.length && /[a-zA-Z_]/.test(src[pos]!)) pos += 1;
    return src.slice(start, pos).toLowerCase();
  };

  const parseNumber = (): number => {
    skipWs();
    const start = pos;
    let seenDot = false;
    while (pos < src.length) {
      const ch = src[pos]!;
      if (ch >= "0" && ch <= "9") {
        pos += 1;
      } else if (ch === "." && !seenDot) {
        seenDot = true;
        pos += 1;
      } else {
        break;
      }
    }
    const raw = src.slice(start, pos);
    const val = Number(raw);
    if (!raw || Number.isNaN(val)) {
      throw new Error(`Expected number at position ${start}.`);
    }
    return val;
  };

  const parseExpr = (): number => parseAddSub();

  const parseAddSub = (): number => {
    let left = parseMulDiv();
    while (true) {
      const ch = peek();
      if (ch === "+") {
        pos += 1;
        left += parseMulDiv();
      } else if (ch === "-") {
        pos += 1;
        left -= parseMulDiv();
      } else {
        break;
      }
    }
    return left;
  };

  const parseMulDiv = (): number => {
    let left = parsePower();
    while (true) {
      const ch = peek();
      if (ch === "*") {
        pos += 1;
        left *= parsePower();
      } else if (ch === "/") {
        pos += 1;
        const right = parsePower();
        if (right === 0) throw new Error("Division by zero.");
        left /= right;
      } else if (ch === "%") {
        pos += 1;
        const right = parsePower();
        if (right === 0) throw new Error("Modulo by zero.");
        left %= right;
      } else {
        break;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek() === "^") {
      pos += 1;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    const ch = peek();
    if (ch === "+") {
      pos += 1;
      return parseUnary();
    }
    if (ch === "-") {
      pos += 1;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const ch = peek();
    if (!ch) throw new Error("Unexpected end of expression.");

    if (ch === "(") {
      pos += 1;
      const val = parseExpr();
      if (peek() !== ")") throw new Error("Missing closing parenthesis.");
      pos += 1;
      return val;
    }

    if ((ch >= "0" && ch <= "9") || ch === ".") {
      return parseNumber();
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const ident = parseIdentifier();
      if (ident === "pi") return Math.PI;
      if (ident === "e") return Math.E;

      if (peek() !== "(") {
        throw new Error(`Unknown identifier "${ident}".`);
      }
      pos += 1;
      const args: number[] = [];
      if (peek() !== ")") {
        args.push(parseExpr());
        while (peek() === ",") {
          pos += 1;
          args.push(parseExpr());
        }
      }
      if (peek() !== ")") throw new Error(`Missing closing parenthesis for "${ident}".`);
      pos += 1;

      const a = args[0] ?? 0;
      switch (ident) {
        case "sqrt":
          if (a < 0) throw new Error("Square root of negative number.");
          return Math.sqrt(a);
        case "abs":
          return Math.abs(a);
        case "round":
          return Math.round(a);
        case "floor":
          return Math.floor(a);
        case "ceil":
          return Math.ceil(a);
        case "sin":
          return Math.sin(a);
        case "cos":
          return Math.cos(a);
        case "tan":
          return Math.tan(a);
        case "log":
          if (a <= 0) throw new Error("Logarithm domain error.");
          return Math.log10(a);
        case "ln":
          if (a <= 0) throw new Error("Natural logarithm domain error.");
          return Math.log(a);
        case "min":
          if (args.length === 0) throw new Error("min() requires at least 1 argument.");
          return Math.min(...args);
        case "max":
          if (args.length === 0) throw new Error("max() requires at least 1 argument.");
          return Math.max(...args);
        case "pow":
          if (args.length !== 2) throw new Error("pow() requires 2 arguments.");
          return Math.pow(args[0]!, args[1]!);
        default:
          throw new Error(`Unsupported math function "${ident}".`);
      }
    }

    throw new Error(`Unexpected character "${ch}".`);
  };

  const result = parseExpr();
  skipWs();
  if (pos < src.length) {
    throw new Error(`Unexpected trailing character "${src[pos]}".`);
  }
  if (!Number.isFinite(result)) {
    throw new Error("Expression evaluated to a non-finite number.");
  }
  return result;
}

export interface KnowledgeSearchHook {
  search: (
    query: string,
    limit?: number,
  ) => Array<{
    documentId: string;
    title: string;
    folder: string;
    excerpt: string;
    score?: number;
  }>;
  analyzeDocument?: (docIdOrTitle: string) => {
    id: string;
    title: string;
    fileType: string;
    sizeBytes: number;
    content: string;
    summary: string | null;
  } | null;
}

export interface WebSearchHit {
  title: string;
  snippet: string;
  url: string;
  domain: string;
}

export async function performRealWebSearch(
  query: string,
  maxResults = 5,
  signal?: AbortSignal,
): Promise<WebSearchHit[]> {
  const apiUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const timeoutSignal = AbortSignal.timeout(12000);
  const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  const res = await fetch(apiUrl, {
    signal: combinedSignal,
    redirect: "error",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Web search failed with HTTP ${res.status}.`);
  }
  const json = (await res.json()) as {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
  };
  const parseSafeWebUrl = (rawUrl: string): { url: string; domain: string } | null => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return null;
      }
      return { url: parsed.toString(), domain: parsed.hostname || "duckduckgo.com" };
    } catch {
      return null;
    }
  };
  const items: WebSearchHit[] = [];
  if (json.AbstractText && json.AbstractURL) {
    const safe = parseSafeWebUrl(json.AbstractURL);
    if (safe) {
      items.push({
        title: json.Heading || query,
        snippet: json.AbstractText,
        url: safe.url,
        domain: safe.domain,
      });
    }
  }
  if (Array.isArray(json.RelatedTopics)) {
    for (const t of json.RelatedTopics) {
      if (items.length >= maxResults) break;
      if (t.Text && t.FirstURL) {
        const safe = parseSafeWebUrl(t.FirstURL);
        if (!safe) continue;
        items.push({
          title: t.Text.split(" - ")[0] || "Result",
          snippet: t.Text,
          url: safe.url,
          domain: safe.domain,
        });
      }
    }
  }
  return items;
}

export interface BuiltinToolsDeps {
  db: LocalDatabase;
  permissions: PermissionManager;
  providers: ProviderManager;
  intelligence: IntelligenceEngine;
  knowledge: KnowledgeLibraryService;
  integrations: IntegrationsService;
  systemMonitor: SystemMonitorService;
  knowledgeHook?: KnowledgeSearchHook;
  computerHook?: {
    inspectBrowserPage: (url: string) => Promise<{
      url: string;
      domain: string;
      title: string;
      excerpt: string;
      links: string[];
      retrievedAt: string;
    }>;
    inspectScreen: (params: { displayId?: string; prompt?: string }) => Promise<{
      id: string;
      displayId: string;
      width: number;
      height: number;
      layoutSummary: string;
      warning: string | null;
    }>;
    organizeDirectory: (
      targetDir: string,
      dryRun?: boolean,
    ) => {
      directory: string;
      moved: Array<{ from: string; to: string }>;
      dryRun: boolean;
    };
  };
  researchHook?: {
    runQuick: (objective: string) => Promise<{
      summary: string;
      reportMarkdown: string;
      citations: Array<{ title: string; url?: string; sourcePath?: string }>;
    }>;
  };
  projectHook?: {
    addTask: (
      projectId: string,
      title: string,
      description?: string,
    ) => {
      id: string;
      projectId: string;
      title: string;
    };
  };
}

export function registerBuiltinTools(registry: ToolRegistry, deps: BuiltinToolsDeps): void {
  // 1. Calculator
  registry.register({
    name: "calculator",
    description: "Safely evaluate arithmetic and scientific math expressions without eval.",
    category: "utility",
    riskLevel: "low",
    timeoutMs: 2000,
    requiresApprovalByDefault: false,
    parameters: [
      {
        name: "expression",
        type: "string",
        required: true,
        description: "Math expression such as (1250 * 0.18) + sqrt(144)",
      },
    ],
    schema: z.object({ expression: z.string().min(1) }),
    resolveTarget: (input) => input.expression,
    execute: async (input) => {
      const value = evaluateSafeMath(input.expression);
      return {
        summary: `${input.expression} = ${value}`,
        data: { expression: input.expression, value },
      };
    },
  });

  // 2. Date & Time
  registry.register({
    name: "datetime",
    description: "Get current date/time in any IANA timezone or compute days between two dates.",
    category: "utility",
    riskLevel: "low",
    timeoutMs: 2000,
    requiresApprovalByDefault: false,
    parameters: [
      {
        name: "timeZone",
        type: "string",
        required: false,
        description: "Optional IANA timezone (e.g. America/Los_Angeles)",
      },
      {
        name: "compareIsoDate",
        type: "string",
        required: false,
        description: "Optional ISO date string to diff against today",
      },
    ],
    schema: z.object({
      timeZone: z.string().optional(),
      compareIsoDate: z.string().optional(),
    }),
    execute: async (input) => {
      const now = new Date();
      const tz = input.timeZone?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone;
      const formatted = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        dateStyle: "full",
        timeStyle: "long",
      }).format(now);
      let diffDays: number | null = null;
      if (input.compareIsoDate) {
        const parsed = Date.parse(input.compareIsoDate);
        if (Number.isNaN(parsed)) {
          throw new Error(`Invalid date string: ${input.compareIsoDate}`);
        }
        diffDays = Math.round((parsed - now.getTime()) / (1000 * 60 * 60 * 24));
      }
      return {
        summary:
          diffDays === null
            ? `${formatted} (${tz})`
            : `${formatted} (${tz}) · diff=${diffDays} day(s)`,
        data: {
          isoUtc: now.toISOString(),
          timeZone: tz,
          formatted,
          diffDays,
        },
      };
    },
  });

  // 3. Web Search (DuckDuckGo Instant Answer + HTML fallback over fixed HTTPS domain)
  registry.register({
    name: "web-search",
    description:
      "Perform live web lookup via DuckDuckGo HTTPS endpoints when online and permitted.",
    category: "web",
    riskLevel: "low",
    timeoutMs: 12000,
    requiresApprovalByDefault: false,
    parameters: [
      { name: "query", type: "string", required: true, description: "Search query string" },
      { name: "maxResults", type: "number", required: false, description: "Max results (1-8)" },
    ],
    schema: z.object({
      query: z.string().min(2).max(240),
      maxResults: z.number().int().min(1).max(8).optional(),
    }),
    resolveTarget: (input) => input.query,
    execute: async (input, ctx) => {
      const items = await performRealWebSearch(input.query, input.maxResults ?? 5, ctx.signal);
      return {
        summary: `Web search returned ${items.length} result(s) for "${input.query}".`,
        data: { query: input.query, results: items },
      };
    },
  });

  // 4. File Read (strictly confined to approved folders + workspace projectsDir)
  registry.register({
    name: "file-read",
    description: "Read a UTF-8 text file inside approved folders or ONYX workspace projects.",
    category: "files",
    riskLevel: "low",
    timeoutMs: 5000,
    requiresApprovalByDefault: false,
    parameters: [
      {
        name: "filePath",
        type: "string",
        required: true,
        description: "Absolute or workspace-relative file path",
      },
      {
        name: "maxChars",
        type: "number",
        required: false,
        description: "Max characters to read (default 12000)",
      },
    ],
    schema: z.object({
      filePath: z.string().min(1),
      maxChars: z.number().int().min(100).max(50000).optional(),
    }),
    resolveTarget: (input) => input.filePath,
    execute: async (input) => {
      const resolved = deps.permissions.resolveApprovedPath(input.filePath, "read");
      if (!fs.existsSync(resolved)) {
        throw new Error(`File not found: ${resolved}`);
      }
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) {
        throw new Error(`Target is not a regular file: ${resolved}`);
      }
      if (stat.size > 2 * 1024 * 1024) {
        throw new Error(
          "File exceeds 2 MB direct read limit. Use document-analysis via Knowledge Library.",
        );
      }
      const raw = fs.readFileSync(resolved, "utf-8");
      const maxChars = input.maxChars ?? 12000;
      const truncated = raw.length > maxChars;
      const content = truncated ? raw.slice(0, maxChars) : raw;
      return {
        summary: `Read ${content.length} chars from ${path.basename(resolved)}${truncated ? " (truncated)" : ""}.`,
        data: { path: resolved, sizeBytes: stat.size, truncated, content },
      };
    },
  });

  // 5. File Creation (medium risk, approval-gated in Assist mode, strictly path-confined)
  registry.register({
    name: "file-creation",
    description:
      "Create or update a UTF-8 text file inside an approved folder or ONYX workspace project.",
    category: "files",
    riskLevel: "medium",
    timeoutMs: 5000,
    requiresApprovalByDefault: true,
    parameters: [
      {
        name: "filePath",
        type: "string",
        required: true,
        description: "Target path inside approved folder or project",
      },
      { name: "content", type: "string", required: true, description: "Text content to write" },
      {
        name: "overwrite",
        type: "boolean",
        required: false,
        description: "Allow overwriting an existing file",
      },
    ],
    schema: z.object({
      filePath: z.string().min(1),
      content: z.string(),
      overwrite: z.boolean().optional(),
    }),
    resolveTarget: (input) => input.filePath,
    execute: async (input) => {
      const resolved = deps.permissions.resolveApprovedPath(input.filePath, "write");
      if (fs.existsSync(resolved) && !input.overwrite) {
        throw new Error(`File already exists and overwrite is false: ${resolved}`);
      }
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      fs.writeFileSync(resolved, input.content, "utf-8");
      return {
        summary: `Wrote ${Buffer.byteLength(input.content, "utf-8")} bytes to ${path.basename(resolved)}.`,
        data: { path: resolved, bytesWritten: Buffer.byteLength(input.content, "utf-8") },
      };
    },
  });

  // 6. Document Analysis
  registry.register({
    name: "document-analysis",
    description:
      "Inspect structure, line/word statistics, headings, and excerpts of a Knowledge document or approved file.",
    category: "knowledge",
    riskLevel: "low",
    timeoutMs: 15000,
    requiresApprovalByDefault: false,
    parameters: [
      {
        name: "documentIdOrPath",
        type: "string",
        required: true,
        description: "Knowledge document ID, title, or approved file path",
      },
      {
        name: "question",
        type: "string",
        required: false,
        description: "Optional analysis focus question",
      },
    ],
    schema: z.object({
      documentIdOrPath: z.string().min(1),
      question: z.string().optional(),
    }),
    resolveTarget: (input) => input.documentIdOrPath,
    execute: async (input) => {
      let title = input.documentIdOrPath;
      let content = "";
      const hookDoc = deps.knowledgeHook?.analyzeDocument?.(input.documentIdOrPath);
      if (hookDoc) {
        title = hookDoc.title;
        content = hookDoc.content;
      } else {
        const doc = deps.knowledge
          .list()
          .find(
            (d) =>
              d.id === input.documentIdOrPath ||
              d.title.toLowerCase() === input.documentIdOrPath.toLowerCase(),
          );
        if (doc) {
          title = doc.title;
          content = doc.content;
        } else {
          const resolved = deps.permissions.resolveApprovedPath(input.documentIdOrPath, "read");
          if (!fs.existsSync(resolved)) {
            throw new Error(`Document or file not found: ${input.documentIdOrPath}`);
          }
          const stat = fs.statSync(resolved);
          if (!stat.isFile()) {
            throw new Error(`Target is not a regular file: ${resolved}`);
          }
          if (stat.size > 2 * 1024 * 1024) {
            throw new Error(
              "Document exceeds 2 MB direct analysis limit. Import it into Knowledge Library for chunked parsing.",
            );
          }
          title = path.basename(resolved);
          content = fs.readFileSync(resolved, "utf-8");
        }
      }

      const lines = content.split(/\r?\n/);
      const words = content.trim() ? content.trim().split(/\s+/).length : 0;
      const headings = lines
        .filter((l) => /^#{1,4}\s+/.test(l.trim()))
        .slice(0, 12)
        .map((l) => l.trim());

      return {
        summary: `Analyzed "${title}": ${words} words, ${lines.length} lines, ${headings.length} headings.`,
        data: {
          title,
          charCount: content.length,
          wordCount: words,
          lineCount: lines.length,
          headings,
          excerpt: content.slice(0, 1800),
          question: input.question ?? null,
        },
      };
    },
  });

  // 7. App Discovery
  registry.register({
    name: "app-discovery",
    description: "Scan the host OS to detect installed editors, browsers, and productivity apps.",
    category: "apps",
    riskLevel: "low",
    timeoutMs: 8000,
    requiresApprovalByDefault: false,
    parameters: [],
    schema: z.object({}),
    execute: async () => {
      const plugins = await deps.integrations.detectAll();
      const detected = plugins.filter((p) => p.installed);
      return {
        summary: `Detected ${detected.length} of ${plugins.length} known local applications.`,
        data: {
          installed: detected.map((d) => ({
            id: d.id,
            name: d.name,
            category: d.category,
            enabled: d.enabled,
            status: d.status,
          })),
          allCount: plugins.length,
        },
      };
    },
  });

  // 8. App Launch (HIGH RISK, allowlisted + explicit approval required)
  registry.register({
    name: "app-launch",
    description: "Launch an explicitly allowlisted and installed desktop application.",
    category: "apps",
    riskLevel: "high",
    timeoutMs: 6000,
    requiresApprovalByDefault: true,
    parameters: [
      {
        name: "appId",
        type: "string",
        required: true,
        description: "Integration ID (e.g. vscode, explorer, notepad)",
      },
      {
        name: "targetPath",
        type: "string",
        required: false,
        description: "Optional approved folder/file argument",
      },
    ],
    schema: z.object({
      appId: z.string().min(1),
      targetPath: z.string().optional(),
    }),
    resolveTarget: (input) => input.appId,
    execute: async (input) => {
      const args: string[] = [];
      if (input.targetPath) {
        const resolved = deps.permissions.resolveApprovedPath(input.targetPath, "read");
        args.push(resolved);
      }
      const res = deps.integrations.launchApp(input.appId, args);
      if (!res.ok) {
        throw new Error(res.message);
      }
      return {
        summary: res.message,
        data: { appId: input.appId, args, ok: true },
      };
    },
  });

  // 9. Knowledge Search
  registry.register({
    name: "knowledge-search",
    description: "Search indexed local documents and notes in the ONYX Knowledge Library.",
    category: "knowledge",
    riskLevel: "low",
    timeoutMs: 5000,
    requiresApprovalByDefault: false,
    parameters: [
      { name: "query", type: "string", required: true, description: "Search keywords or topic" },
      {
        name: "limit",
        type: "number",
        required: false,
        description: "Max documents/chunks to return (1-10)",
      },
    ],
    schema: z.object({
      query: z.string().min(1),
      limit: z.number().int().min(1).max(10).optional(),
    }),
    resolveTarget: (input) => input.query,
    execute: async (input) => {
      const limit = input.limit ?? 5;
      if (deps.knowledgeHook) {
        const hits = deps.knowledgeHook.search(input.query, limit);
        return {
          summary: `Found ${hits.length} matching Knowledge entry(s) for "${input.query}".`,
          data: { query: input.query, hits },
        };
      }
      const docs = deps.knowledge.search(input.query, limit);
      return {
        summary: `Found ${docs.length} matching Knowledge document(s) for "${input.query}".`,
        data: {
          query: input.query,
          hits: docs.map((d) => ({
            documentId: d.id,
            title: d.title,
            folder: d.folder,
            excerpt: d.content.slice(0, 360),
          })),
        },
      };
    },
  });

  // 10. Model Info
  registry.register({
    name: "model-info",
    description:
      "Inspect configured AI providers, active default model, routing strategy, and cached hardware estimates.",
    category: "models",
    riskLevel: "low",
    timeoutMs: 3000,
    requiresApprovalByDefault: false,
    parameters: [
      {
        name: "providerId",
        type: "string",
        required: false,
        description: "Optional provider filter",
      },
    ],
    schema: z.object({ providerId: z.string().optional() }),
    execute: async (input) => {
      const snap = deps.db.getSnapshot();
      const cached = deps.providers.getCachedModels();
      const providers = Object.values(snap.providers)
        .filter((p) => !input.providerId || p.id === input.providerId)
        .map((p) => ({
          id: p.id,
          name: p.name,
          kind: p.kind,
          enabled: p.enabled,
          status: p.status,
          defaultModel: p.defaultModel,
          cachedModels: (cached[p.id] ?? []).map((m) => ({
            id: m.id,
            pricing: m.pricing,
            ramGb: m.hardwareEstimate?.estimatedRamGb ?? null,
          })),
        }));
      return {
        summary: `Active: ${snap.settings.activeProviderId}/${snap.settings.activeModelId} · Mode: ${snap.settings.operatingMode} · Strategy: ${snap.settings.routing.preference}`,
        data: {
          operatingMode: snap.settings.operatingMode,
          routingPreference: snap.settings.routing.preference,
          activeProviderId: snap.settings.activeProviderId,
          activeModelId: snap.settings.activeModelId,
          providers,
        },
      };
    },
  });

  // 11. System Info
  registry.register({
    name: "system-info",
    description:
      "Read live host CPU, memory, disk free space, OS platform, and Electron/Node runtime metrics.",
    category: "system",
    riskLevel: "low",
    timeoutMs: 4000,
    requiresApprovalByDefault: false,
    parameters: [],
    schema: z.object({}),
    execute: async () => {
      const metrics = deps.systemMonitor.sample(deps.db.dataDir);
      const totalGb = (metrics.ramTotalBytes / 1024 / 1024 / 1024).toFixed(1);
      const usedGb = (metrics.ramUsedBytes / 1024 / 1024 / 1024).toFixed(1);
      return {
        summary: `${metrics.platform}/${metrics.arch} · ${metrics.cpuCores} cores · RAM ${usedGb}/${totalGb} GB (${metrics.ramUsagePercent}%)`,
        data: metrics,
      };
    },
  });

  // 12. Browser Inspection (Alpha 8 — SSRF guarded, approval-gated in Assist mode)
  registry.register({
    name: "browser-inspect",
    description:
      "Safely fetch and extract readable text & links from an external public HTTPS webpage.",
    category: "web",
    riskLevel: "medium",
    timeoutMs: 12000,
    requiresApprovalByDefault: true,
    parameters: [
      { name: "url", type: "string", required: true, description: "Public HTTP/HTTPS URL" },
    ],
    schema: z.object({ url: z.string().url() }),
    resolveTarget: (input) => input.url,
    execute: async (input) => {
      if (!deps.computerHook) {
        throw new Error("ComputerEngine browser adapter is unavailable in this context.");
      }
      const res = await deps.computerHook.inspectBrowserPage(input.url);
      return {
        summary: `Inspected ${res.domain}: "${res.title}" (${res.excerpt.length} chars, ${res.links.length} links)`,
        data: res,
      };
    },
  });

  // 13. Visual Screen Inspection (Alpha 8 — explicit user-authorized single-shot capture)
  registry.register({
    name: "visual-inspect",
    description:
      "Capture a single explicit display snapshot and analyze visible UI when permitted.",
    category: "system",
    riskLevel: "high",
    timeoutMs: 20000,
    requiresApprovalByDefault: true,
    parameters: [
      { name: "displayId", type: "string", required: false, description: "Optional display ID" },
      {
        name: "prompt",
        type: "string",
        required: false,
        description: "Optional inspection prompt",
      },
    ],
    schema: z.object({
      displayId: z.string().optional(),
      prompt: z.string().optional(),
    }),
    resolveTarget: (input) => input.displayId ?? "primary-display",
    execute: async (input) => {
      if (!deps.computerHook) {
        throw new Error("ComputerEngine vision service is unavailable.");
      }
      const obs = await deps.computerHook.inspectScreen({
        ...(input.displayId ? { displayId: input.displayId } : {}),
        ...(input.prompt ? { prompt: input.prompt } : {}),
      });
      return {
        summary: obs.warning ? `${obs.layoutSummary} (${obs.warning})` : obs.layoutSummary,
        data: obs,
      };
    },
  });

  // 14. Workspace Directory Organizer (Alpha 8 — path-confined, dry-run by default)
  registry.register({
    name: "workspace-organize",
    description:
      "Organize files inside an approved directory into documents/code/data/other subfolders.",
    category: "files",
    riskLevel: "high",
    timeoutMs: 10000,
    requiresApprovalByDefault: true,
    parameters: [
      { name: "targetDir", type: "string", required: true, description: "Approved directory path" },
      {
        name: "dryRun",
        type: "boolean",
        required: false,
        description: "Preview moves without altering files",
      },
    ],
    schema: z.object({
      targetDir: z.string().min(1),
      dryRun: z.boolean().optional(),
    }),
    resolveTarget: (input) => input.targetDir,
    execute: async (input) => {
      if (!deps.computerHook) {
        throw new Error("ComputerEngine workspace helper is unavailable.");
      }
      const res = deps.computerHook.organizeDirectory(input.targetDir, input.dryRun ?? true);
      return {
        summary: `${res.dryRun ? "Dry-run previewed" : "Organized"} ${res.moved.length} file(s) in ${res.directory}.`,
        data: res,
      };
    },
  });

  // 15. Research Run (Alpha 9)
  registry.register({
    name: "research-run",
    description: "Run a quick structured multi-source ONYX Research Engine investigation.",
    category: "web",
    riskLevel: "medium",
    timeoutMs: 45000,
    requiresApprovalByDefault: false,
    parameters: [
      {
        name: "objective",
        type: "string",
        required: true,
        description: "Research objective or question",
      },
    ],
    schema: z.object({ objective: z.string().min(3).max(500) }),
    resolveTarget: (input) => input.objective,
    execute: async (input) => {
      if (!deps.researchHook) {
        throw new Error("ResearchEngine hook is unavailable.");
      }
      const res = await deps.researchHook.runQuick(input.objective);
      return {
        summary: `${res.summary} (${res.citations.length} citations)`,
        data: res,
      };
    },
  });

  // 16. Project Task Add (Alpha 9)
  registry.register({
    name: "project-task-add",
    description: "Create a structured task inside an existing ONYX Project.",
    category: "utility",
    riskLevel: "medium",
    timeoutMs: 3000,
    requiresApprovalByDefault: false,
    parameters: [
      { name: "projectId", type: "string", required: true, description: "Target ONYX project ID" },
      { name: "title", type: "string", required: true, description: "Task title" },
      { name: "description", type: "string", required: false, description: "Task details" },
    ],
    schema: z.object({
      projectId: z.string().min(1),
      title: z.string().min(1),
      description: z.string().optional(),
    }),
    resolveTarget: (input) => `${input.projectId}:${input.title}`,
    execute: async (input) => {
      if (!deps.projectHook) {
        throw new Error("ProjectEngine hook is unavailable.");
      }
      const task = deps.projectHook.addTask(input.projectId, input.title, input.description);
      return {
        summary: `Added project task "${task.title}" (${task.id}).`,
        data: task,
      };
    },
  });
}
