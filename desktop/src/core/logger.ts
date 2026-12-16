import crypto from "node:crypto";
import type { OnyxLogEntry } from "../../../shared/types";

interface SecretRule {
  pattern: RegExp;
  groups: 0 | 1 | 2;
}

const SECRET_RULES: SecretRule[] = [
  { pattern: /AIza[0-9A-Za-z\-_]{16,}/g, groups: 0 },
  { pattern: /sk-[0-9A-Za-z\-_]{16,}/g, groups: 0 },
  { pattern: /sk-or-v1-[0-9A-Za-z\-_]{16,}/g, groups: 0 },
  { pattern: /ghp_[0-9A-Za-z]{20,}/g, groups: 0 },
  { pattern: /github_pat_[0-9A-Za-z_]{20,}/g, groups: 0 },
  { pattern: /(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, groups: 1 },
  { pattern: /([?&](?:key|api_key|token|secret)=)[^&\s]+/gi, groups: 1 },
  {
    pattern: /("(?:apiKey|api_key|token|password|secret|authorization)"\s*:\s*")[^"]+(")/gi,
    groups: 2,
  },
];

export function redactSensitiveText(input: string, extraSecrets: string[] = []): string {
  let out = input;
  for (const rule of SECRET_RULES) {
    out = out.replace(rule.pattern, (...args: unknown[]) => {
      if (rule.groups === 2) {
        return `${String(args[1] ?? "")}[REDACTED]${String(args[2] ?? "")}`;
      }
      if (rule.groups === 1) {
        return `${String(args[1] ?? "")}[REDACTED]`;
      }
      return "[REDACTED]";
    });
  }
  for (const sec of extraSecrets) {
    if (sec && sec.length >= 6) {
      out = out.split(sec).join("[REDACTED]");
    }
  }
  return out;
}

export class OnyxLogger {
  private readonly entries: OnyxLogEntry[] = [];
  private readonly maxEntries: number;

  constructor(maxEntries = 400) {
    this.maxEntries = maxEntries;
  }

  log(
    level: OnyxLogEntry["level"],
    scope: string,
    message: string,
    metadata?: Record<string, string | number | boolean | null>,
    extraSecrets: string[] = [],
  ): OnyxLogEntry {
    const cleanMetadata: Record<string, string | number | boolean | null> | undefined = metadata
      ? Object.fromEntries(
          Object.entries(metadata).map(([k, v]) => [
            k,
            typeof v === "string" ? redactSensitiveText(v, extraSecrets) : v,
          ]),
        )
      : undefined;

    const entry: OnyxLogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level,
      scope,
      message: redactSensitiveText(message, extraSecrets),
      ...(cleanMetadata ? { metadata: cleanMetadata } : {}),
    };
    this.entries.unshift(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.length = this.maxEntries;
    }
    return entry;
  }

  info(
    scope: string,
    message: string,
    metadata?: Record<string, string | number | boolean | null>,
  ) {
    return this.log("info", scope, message, metadata);
  }

  warn(
    scope: string,
    message: string,
    metadata?: Record<string, string | number | boolean | null>,
  ) {
    return this.log("warn", scope, message, metadata);
  }

  error(
    scope: string,
    message: string,
    metadata?: Record<string, string | number | boolean | null>,
  ) {
    return this.log("error", scope, message, metadata);
  }

  list(limit = 100): OnyxLogEntry[] {
    return this.entries.slice(0, Math.max(1, limit));
  }
}
