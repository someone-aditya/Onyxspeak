import crypto from "node:crypto";
import { z } from "zod";
import type {
  AgentRoleId,
  ToolCategory,
  ToolDefinitionSummary,
  ToolExecutionRecord,
  ToolParameterSpec,
  ToolRiskLevel,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import { redactSensitiveText } from "../../core/logger";
import type { LocalDatabase } from "../../database/store";
import { PendingApprovalError, type PermissionManager } from "../agents/permission-manager";

export interface ToolExecutionContext {
  executionId: string | null;
  agentId: AgentRoleId | null;
  directApproval?: boolean;
  signal: AbortSignal;
}

export interface RegisteredTool<TInput extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  description: string;
  category: ToolCategory;
  riskLevel: ToolRiskLevel;
  timeoutMs: number;
  requiresApprovalByDefault: boolean;
  parameters: ToolParameterSpec[];
  schema: TInput;
  resolveTarget?: (parsedInput: z.infer<TInput>) => string;
  execute: (
    parsedInput: z.infer<TInput>,
    ctx: ToolExecutionContext,
  ) => Promise<{ summary: string; data: unknown }>;
}

export class ToolRegistry {
  private readonly core: OnyxCore;
  private readonly db: LocalDatabase;
  private readonly permissions: PermissionManager;
  private readonly tools = new Map<string, RegisteredTool>();

  constructor(core: OnyxCore, db: LocalDatabase, permissions: PermissionManager) {
    this.core = core;
    this.db = db;
    this.permissions = permissions;

    this.core.modules.register({
      id: "tool-registry",
      name: "ONYX Tool Registry",
      version: "1.0.0-beta.1",
      status: "ready",
      capabilities: ["zod-validated-tools", "permission-gated", "timeout-enforced", "audit-logged"],
    });
  }

  register<TInput extends z.ZodTypeAny>(tool: RegisteredTool<TInput>): void {
    this.tools.set(tool.name, tool as unknown as RegisteredTool);
  }

  get(name: string): RegisteredTool | undefined {
    return this.tools.get(name);
  }

  listSummaries(): ToolDefinitionSummary[] {
    return Array.from(this.tools.values()).map((t) => ({
      name: t.name,
      description: t.description,
      category: t.category,
      riskLevel: t.riskLevel,
      timeoutMs: t.timeoutMs,
      requiresApprovalByDefault: t.requiresApprovalByDefault,
      parameters: t.parameters,
    }));
  }

  listExecutionHistory(limit = 60): ToolExecutionRecord[] {
    return this.db.getSnapshot().toolExecutions.slice(0, Math.max(1, limit));
  }

  private recordExecution(record: ToolExecutionRecord): void {
    this.db.update((draft) => {
      draft.toolExecutions.unshift(record);
      if (draft.toolExecutions.length > 200) {
        draft.toolExecutions = draft.toolExecutions.slice(0, 200);
      }
    });
    this.core.events.emit("tool:executed", {
      toolId: record.toolName,
      ...(record.executionId ? { executionId: record.executionId } : {}),
      success: record.status === "success",
      durationMs: record.durationMs,
    });
  }

  async executeTool(params: {
    toolName: string;
    input: unknown;
    executionId?: string | null;
    agentId?: AgentRoleId | null;
    directApproval?: boolean;
    signal?: AbortSignal;
  }): Promise<{ ok: true; summary: string; data: unknown; durationMs: number }> {
    const tool = this.tools.get(params.toolName);
    if (!tool) {
      throw new Error(`Unknown tool: "${params.toolName}"`);
    }

    const parsed = tool.schema.parse(params.input ?? {}) as z.infer<typeof tool.schema>;
    const inputSummary = redactSensitiveText(JSON.stringify(parsed)).slice(0, 200);
    const target = tool.resolveTarget ? tool.resolveTarget(parsed) : tool.name;

    const startedAt = Date.now();
    try {
      this.permissions.authorizeToolCall({
        toolName: tool.name,
        riskLevel: tool.riskLevel,
        requiresApprovalByDefault: tool.requiresApprovalByDefault,
        agentId: params.agentId ?? null,
        executionId: params.executionId ?? null,
        target,
        inputPreview: inputSummary,
        directApproval: params.directApproval,
      });
    } catch (permErr) {
      if (permErr instanceof PendingApprovalError) {
        throw permErr;
      }
      const msg =
        permErr instanceof Error ? redactSensitiveText(permErr.message) : "Permission denied.";
      this.recordExecution({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        toolName: tool.name,
        executionId: params.executionId ?? null,
        agentId: params.agentId ?? null,
        approved: false,
        status: "denied",
        durationMs: Date.now() - startedAt,
        inputSummary,
        outputSummary: msg,
        error: msg,
      });
      throw permErr;
    }

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => {
      controller.abort(new Error(`Tool "${tool.name}" timed out after ${tool.timeoutMs} ms.`));
    }, tool.timeoutMs);

    const onOuterAbort = () => {
      controller.abort(params.signal?.reason ?? new Error("Aborted"));
    };
    if (params.signal) {
      if (params.signal.aborted) {
        clearTimeout(timeoutHandle);
        throw new Error("Tool execution aborted.");
      }
      params.signal.addEventListener("abort", onOuterAbort, { once: true });
    }

    try {
      const result = await tool.execute(parsed, {
        executionId: params.executionId ?? null,
        agentId: params.agentId ?? null,
        directApproval: params.directApproval,
        signal: controller.signal,
      });
      const durationMs = Date.now() - startedAt;
      const safeSummary = redactSensitiveText(result.summary).slice(0, 300);

      this.recordExecution({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        toolName: tool.name,
        executionId: params.executionId ?? null,
        agentId: params.agentId ?? null,
        approved: true,
        status: "success",
        durationMs,
        inputSummary,
        outputSummary: safeSummary,
      });
      this.db.appendAudit({
        actor: params.agentId ?? "ToolRegistry",
        action: `tool:${tool.name}`,
        target: redactSensitiveText(target).slice(0, 120),
        approved: true,
        result: "success",
      });
      return { ok: true, summary: safeSummary, data: result.data, durationMs };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const msg = err instanceof Error ? redactSensitiveText(err.message) : "Tool failed.";
      const isTimeout = /timed out/i.test(msg);
      this.recordExecution({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        toolName: tool.name,
        executionId: params.executionId ?? null,
        agentId: params.agentId ?? null,
        approved: true,
        status: isTimeout ? "timeout" : "error",
        durationMs,
        inputSummary,
        outputSummary: msg,
        error: msg,
      });
      this.core.logger.warn("ToolRegistry", `Tool ${tool.name} failed: ${msg}`);
      throw err;
    } finally {
      clearTimeout(timeoutHandle);
      if (params.signal) {
        params.signal.removeEventListener("abort", onOuterAbort);
      }
    }
  }
}
