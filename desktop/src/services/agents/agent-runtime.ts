import crypto from "node:crypto";
import { AGENT_DEFINITIONS } from "../../../../shared/state-normalizer";
import type {
  AgentApprovalRequest,
  AgentDefinition,
  AgentExecution,
  AgentPlanStep,
  AgentRoleId,
  ProviderId,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import { redactSensitiveText } from "../../core/logger";
import type { LocalDatabase } from "../../database/store";
import type { IntelligenceEngine } from "../intelligence";
import type { ToolRegistry } from "../tools/tool-registry";
import { PendingApprovalError, type PermissionManager } from "./permission-manager";

interface PlannedStep {
  id: string;
  title: string;
  toolName?: string;
  input?: Record<string, unknown>;
}

interface ExecutionRuntimeState {
  controller: AbortController;
  plannedSteps: PlannedStep[];
  observations: Array<{ stepTitle: string; toolName?: string; summary: string; data?: unknown }>;
  visitedAgents: AgentRoleId[];
  startedAtMs: number;
  running: boolean;
}

function extractJsonArrayOrObject(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : raw)?.trim() ?? "";
  const start = candidate.search(/[{[]/);
  if (start === -1) return null;
  try {
    return JSON.parse(candidate.slice(start));
  } catch {
    return null;
  }
}

export class AgentRuntime {
  private readonly core: OnyxCore;
  private readonly db: LocalDatabase;
  private readonly intelligence: IntelligenceEngine;
  private readonly permissions: PermissionManager;
  private readonly tools: ToolRegistry;
  private readonly runtimeMap = new Map<string, ExecutionRuntimeState>();

  constructor(
    core: OnyxCore,
    db: LocalDatabase,
    intelligence: IntelligenceEngine,
    permissions: PermissionManager,
    tools: ToolRegistry,
  ) {
    this.core = core;
    this.db = db;
    this.intelligence = intelligence;
    this.permissions = permissions;
    this.tools = tools;

    this.core.modules.register({
      id: "agent-runtime",
      name: "ONYX Agent Runtime",
      version: "1.0.0-beta.1",
      status: "ready",
      capabilities: [
        "6-specialized-agents",
        "multi-step-planner",
        "approval-pause-resume",
        "loop-and-depth-guardrails",
        "delegation-cycle-prevention",
      ],
    });
  }

  recoverInterruptedExecutions(): number {
    const now = new Date().toISOString();
    const nowMs = Date.now();
    let recoveredCount = 0;

    this.db.update((draft) => {
      for (const exec of draft.agentExecutions) {
        if (
          (exec.status === "planning" || exec.status === "running") &&
          !this.runtimeMap.has(exec.id)
        ) {
          recoveredCount += 1;
          exec.status = "failed";
          exec.error = "Interrupted by application restart before completion.";
          exec.completedAt = now;
          exec.updatedAt = now;
          for (const step of exec.plan) {
            if (step.status === "running") {
              step.status = "failed";
              step.error = "Interrupted by application restart.";
            }
          }
          exec.logs.push({
            timestamp: now,
            level: "warn",
            message: "Execution marked failed during startup recovery after unexpected shutdown.",
          });
        }
      }

      for (const approval of draft.agentApprovals) {
        if (approval.status === "pending" && new Date(approval.expiresAt).getTime() <= nowMs) {
          approval.status = "expired";
        }
      }
    });

    return recoveredCount;
  }

  listAgents(): AgentDefinition[] {
    return [...AGENT_DEFINITIONS];
  }

  getAgentDefinition(agentId: AgentRoleId): AgentDefinition {
    const found = AGENT_DEFINITIONS.find((a) => a.id === agentId);
    if (!found) throw new Error(`Unknown agent role: "${agentId}"`);
    return found;
  }

  listExecutions(limit = 40): AgentExecution[] {
    return this.db.getSnapshot().agentExecutions.slice(0, Math.max(1, limit));
  }

  getExecution(executionId: string): AgentExecution | undefined {
    return this.db.getSnapshot().agentExecutions.find((e) => e.id === executionId);
  }

  private emitUpdated(executionId: string, message = "Execution updated"): void {
    const exec = this.getExecution(executionId);
    this.core.events.emit("agent:event", {
      executionId,
      agentRole: exec?.agentId ?? "general",
      type: "execution:updated",
      message,
      timestamp: new Date().toISOString(),
    });
  }

  private appendLog(
    executionId: string,
    level: "info" | "warn" | "error" | "action",
    message: string,
  ): void {
    const safeMsg = redactSensitiveText(message);
    this.db.update((draft) => {
      const exec = draft.agentExecutions.find((e) => e.id === executionId);
      if (!exec) return;
      exec.logs.push({
        timestamp: new Date().toISOString(),
        level,
        message: safeMsg,
      });
      exec.updatedAt = new Date().toISOString();
    });
  }

  private buildDeterministicPlan(agent: AgentDefinition, goal: string): PlannedStep[] {
    const lower = goal.toLowerCase();
    const steps: PlannedStep[] = [];
    const allowed = new Set(agent.allowedTools);

    // Explicit file write/read intent
    const writeMatch = goal.match(
      /(?:write|create|save)\s+(?:file\s+|to\s+)?["']?([^\s"']+\.[a-z0-9]{1,8})["']?/i,
    );
    const readMatch = goal.match(
      /(?:read|inspect|open)\s+(?:file\s+)?["']?([^\s"']+\.[a-z0-9]{1,8})["']?/i,
    );
    const launchMatch = goal.match(
      /launch\s+(vscode|explorer|chrome|firefox|notepad|spotify|github)/i,
    );
    const calcMatch = goal.match(/(?:calculate|compute|eval)\s+([0-9+\-*/().%\s^a-z]+)/i);

    if (calcMatch && allowed.has("calculator")) {
      steps.push({
        id: crypto.randomUUID(),
        title: "Evaluate calculation",
        toolName: "calculator",
        input: { expression: calcMatch[1]!.trim() },
      });
    }

    if (readMatch && allowed.has("file-read")) {
      steps.push({
        id: crypto.randomUUID(),
        title: `Read file ${readMatch[1]}`,
        toolName: "file-read",
        input: { filePath: readMatch[1]! },
      });
    }

    if (
      allowed.has("knowledge-search") &&
      /(knowledge|doc|note|project|library|find|search|spec)/i.test(lower)
    ) {
      steps.push({
        id: crypto.randomUUID(),
        title: "Search Knowledge Library",
        toolName: "knowledge-search",
        input: { query: goal.slice(0, 100), limit: 5 },
      });
    }

    if (
      allowed.has("web-search") &&
      /(search web|latest|online|web|news|research|look up)/i.test(lower)
    ) {
      steps.push({
        id: crypto.randomUUID(),
        title: "Search external web sources",
        toolName: "web-search",
        input: { query: goal.slice(0, 120), maxResults: 4 },
      });
    }

    if (
      allowed.has("system-info") &&
      (agent.id === "computer-operations" || /(system|cpu|ram|memory|disk|hardware)/i.test(lower))
    ) {
      steps.push({
        id: crypto.randomUUID(),
        title: "Inspect host system telemetry",
        toolName: "system-info",
        input: {},
      });
    }

    if (allowed.has("model-info") && /(model|provider|ollama|gemini|routing)/i.test(lower)) {
      steps.push({
        id: crypto.randomUUID(),
        title: "Inspect configured AI models & routing",
        toolName: "model-info",
        input: {},
      });
    }

    if (
      allowed.has("app-discovery") &&
      (agent.id === "computer-operations" || /(app|discover|installed|editor|vscode)/i.test(lower))
    ) {
      steps.push({
        id: crypto.randomUUID(),
        title: "Discover installed local applications",
        toolName: "app-discovery",
        input: {},
      });
    }

    if (allowed.has("datetime") && /(time|date|today|schedule|timezone|deadline)/i.test(lower)) {
      steps.push({
        id: crypto.randomUUID(),
        title: "Resolve current date and time",
        toolName: "datetime",
        input: {},
      });
    }

    if (writeMatch && allowed.has("file-creation")) {
      steps.push({
        id: crypto.randomUUID(),
        title: `Create file ${writeMatch[1]}`,
        toolName: "file-creation",
        input: {
          filePath: writeMatch[1]!,
          content: `# Generated by ONYX ${agent.name}\n\nGoal: ${goal}\nGeneratedAt: ${new Date().toISOString()}\n`,
          overwrite: true,
        },
      });
    }

    if (launchMatch && allowed.has("app-launch")) {
      steps.push({
        id: crypto.randomUUID(),
        title: `Launch ${launchMatch[1]!.toLowerCase()}`,
        toolName: "app-launch",
        input: { appId: launchMatch[1]!.toLowerCase() },
      });
    }

    if (steps.length === 0) {
      if (allowed.has("knowledge-search")) {
        steps.push({
          id: crypto.randomUUID(),
          title: "Check local Knowledge Library context",
          toolName: "knowledge-search",
          input: { query: goal.slice(0, 100), limit: 4 },
        });
      }
      if (allowed.has("datetime")) {
        steps.push({
          id: crypto.randomUUID(),
          title: "Capture execution timestamp context",
          toolName: "datetime",
          input: {},
        });
      }
    }

    steps.push({
      id: crypto.randomUUID(),
      title: "Synthesize verified findings and response",
    });

    return steps;
  }

  private async tryLlmPlan(
    agent: AgentDefinition,
    goal: string,
    signal: AbortSignal,
  ): Promise<{
    steps: PlannedStep[];
    providerId: ProviderId | null;
    modelId: string | null;
  } | null> {
    const route = await this.intelligence.previewRoute(
      {
        messages: [{ role: "user", content: goal }],
        taskCategory: agent.defaultTaskCategory,
      },
      false,
    );
    if (!route.allowed || !route.providerId || !route.modelId) {
      return null;
    }
    if (signal.aborted) return null;

    const toolList = this.tools
      .listSummaries()
      .filter((t) => agent.allowedTools.includes(t.name))
      .map((t) => `- ${t.name} (${t.riskLevel}): ${t.description}`)
      .join("\n");

    try {
      const res = await this.intelligence.execute({
        taskCategory: agent.defaultTaskCategory,
        maxRetries: 0,
        timeoutMs: 12000,
        messages: [
          {
            role: "system",
            content:
              `You are the planner for ONYX "${agent.name}". Create a concise JSON plan using ONLY these tools:\n${toolList}\n` +
              'Return JSON strictly matching {"steps":[{"title":"...","toolName":"optional_tool","input":{}}]}. Max 4 tool steps plus final synthesis step (omit toolName for synthesis).',
          },
          { role: "user", content: goal },
        ],
      });

      const parsed = extractJsonArrayOrObject(res.fullText);
      if (
        parsed &&
        typeof parsed === "object" &&
        "steps" in parsed &&
        Array.isArray((parsed as { steps: unknown }).steps)
      ) {
        const allowedSet = new Set(agent.allowedTools);
        const mapped: PlannedStep[] = [];
        for (const rawStep of (parsed as { steps: unknown[] }).steps.slice(0, 6)) {
          if (!rawStep || typeof rawStep !== "object") continue;
          const s = rawStep as Record<string, unknown>;
          const title =
            typeof s["title"] === "string" && s["title"].trim()
              ? s["title"].trim()
              : "Execute step";
          const toolName =
            typeof s["toolName"] === "string" && allowedSet.has(s["toolName"])
              ? s["toolName"]
              : undefined;
          const input =
            s["input"] && typeof s["input"] === "object" && !Array.isArray(s["input"])
              ? (s["input"] as Record<string, unknown>)
              : {};
          mapped.push({
            id: crypto.randomUUID(),
            title,
            ...(toolName ? { toolName, input } : {}),
          });
        }
        if (mapped.length > 0) {
          return {
            steps: mapped,
            providerId: res.route.providerId,
            modelId: res.route.modelId,
          };
        }
      }
      return {
        steps: this.buildDeterministicPlan(agent, goal),
        providerId: route.providerId,
        modelId: route.modelId,
      };
    } catch {
      return null;
    }
  }

  async startExecution(params: {
    agentId: AgentRoleId;
    goal: string;
    delegationDepth?: number;
    parentExecutionId?: string | null;
    visitedAgents?: AgentRoleId[];
    waitForCompletion?: boolean;
  }): Promise<AgentExecution> {
    if (this.permissions.isEmergencyStopped()) {
      this.permissions.clearEmergencyStop();
    }

    const goal = params.goal.trim();
    if (!goal) {
      throw new Error("Agent task goal cannot be empty.");
    }

    const agent = this.getAgentDefinition(params.agentId);
    const policy = this.permissions.getPolicy();
    const depth = params.delegationDepth ?? 0;
    const visited = params.visitedAgents ?? [];

    if (depth > policy.maxDelegationDepth) {
      throw new Error(
        `Delegation depth (${depth}) exceeds configured maxDelegationDepth (${policy.maxDelegationDepth}).`,
      );
    }
    if (visited.includes(params.agentId)) {
      throw new Error(`Delegation cycle detected involving agent "${params.agentId}".`);
    }

    const now = new Date().toISOString();
    const executionId = crypto.randomUUID();
    const execution: AgentExecution = {
      id: executionId,
      agentId: params.agentId,
      goal,
      status: "planning",
      plan: [],
      output: "",
      error: null,
      stepCount: 0,
      delegationDepth: depth,
      parentExecutionId: params.parentExecutionId ?? null,
      toolsUsed: [],
      providerId: null,
      modelId: null,
      startedAt: now,
      updatedAt: now,
      completedAt: null,
      logs: [
        {
          timestamp: now,
          level: "info",
          message: `Initialized ${agent.name} (mode=${policy.mode}, depth=${depth}).`,
        },
      ],
    };

    this.db.update((draft) => {
      draft.agentExecutions.unshift(execution);
      if (draft.agentExecutions.length > 80) {
        draft.agentExecutions = draft.agentExecutions.slice(0, 80);
      }
    });

    const controller = new AbortController();
    const rtState: ExecutionRuntimeState = {
      controller,
      plannedSteps: [],
      observations: [],
      visitedAgents: [...visited, params.agentId],
      startedAtMs: Date.now(),
      running: true,
    };
    this.runtimeMap.set(executionId, rtState);
    this.emitUpdated(executionId);

    // Plan steps
    const llmPlanned = await this.tryLlmPlan(agent, goal, controller.signal);
    const plannedSteps = llmPlanned?.steps ?? this.buildDeterministicPlan(agent, goal);
    rtState.plannedSteps = plannedSteps;

    const uiPlan: AgentPlanStep[] = plannedSteps.map((s, idx) => ({
      id: s.id,
      index: idx,
      title: s.title,
      ...(s.toolName ? { toolName: s.toolName } : {}),
      status: "pending",
    }));

    this.db.update((draft) => {
      const target = draft.agentExecutions.find((e) => e.id === executionId);
      if (!target) return;
      target.plan = uiPlan;
      target.providerId = llmPlanned?.providerId ?? null;
      target.modelId = llmPlanned?.modelId ?? null;
      target.status = "running";
      target.updatedAt = new Date().toISOString();
    });
    this.appendLog(executionId, "info", `Generated ${uiPlan.length}-step execution plan.`);
    this.emitUpdated(executionId);

    const runPromise = this.runLoop(executionId);
    if (params.waitForCompletion !== false) {
      await runPromise;
    } else {
      void runPromise;
    }

    return this.getExecution(executionId)!;
  }

  async delegateToAgent(params: {
    parentExecutionId: string;
    targetAgentId: AgentRoleId;
    goal: string;
  }): Promise<AgentExecution> {
    const parent = this.getExecution(params.parentExecutionId);
    if (!parent) throw new Error(`Parent execution ${params.parentExecutionId} not found.`);
    const parentDef = this.getAgentDefinition(parent.agentId);
    if (!parentDef.canDelegateTo.includes(params.targetAgentId)) {
      throw new Error(
        `Agent "${parent.agentId}" is not permitted to delegate to "${params.targetAgentId}".`,
      );
    }
    const parentRt = this.runtimeMap.get(parent.id);
    return this.startExecution({
      agentId: params.targetAgentId,
      goal: params.goal,
      delegationDepth: parent.delegationDepth + 1,
      parentExecutionId: parent.id,
      visitedAgents: parentRt?.visitedAgents ?? [parent.agentId],
      waitForCompletion: true,
    });
  }

  private async runLoop(executionId: string): Promise<void> {
    const rt = this.runtimeMap.get(executionId);
    const snap = this.db.getSnapshot();
    const exec = snap.agentExecutions.find((e) => e.id === executionId);
    if (!rt || !exec) return;

    const agent = this.getAgentDefinition(exec.agentId);
    const policy = this.permissions.getPolicy();
    rt.running = true;

    try {
      for (const stepSpec of rt.plannedSteps) {
        const currentExec = this.getExecution(executionId);
        if (!currentExec || currentExec.status === "cancelled" || rt.controller.signal.aborted) {
          this.appendLog(executionId, "warn", "Execution cancelled.");
          rt.running = false;
          return;
        }

        const uiStep = currentExec.plan.find((s) => s.id === stepSpec.id);
        if (!uiStep || uiStep.status === "completed" || uiStep.status === "skipped") {
          continue;
        }

        if (currentExec.stepCount >= policy.maxSteps) {
          this.appendLog(
            executionId,
            "warn",
            `Reached maxSteps guardrail (${policy.maxSteps}); finalizing with current observations.`,
          );
          break;
        }

        if (Date.now() - rt.startedAtMs > policy.maxDurationMs) {
          throw new Error(`Agent execution exceeded maxDurationMs (${policy.maxDurationMs} ms).`);
        }

        this.db.update((draft) => {
          const e = draft.agentExecutions.find((x) => x.id === executionId);
          const s = e?.plan.find((p) => p.id === stepSpec.id);
          if (e && s) {
            e.status = "running";
            s.status = "running";
            e.updatedAt = new Date().toISOString();
          }
        });
        this.emitUpdated(executionId);

        if (stepSpec.toolName) {
          if (!agent.allowedTools.includes(stepSpec.toolName)) {
            const denyMsg = `Role policy blocked tool "${stepSpec.toolName}" for ${agent.name}.`;
            this.db.update((draft) => {
              const e = draft.agentExecutions.find((x) => x.id === executionId);
              const s = e?.plan.find((p) => p.id === stepSpec.id);
              if (s) {
                s.status = "failed";
                s.error = denyMsg;
              }
            });
            this.appendLog(executionId, "warn", denyMsg);
            continue;
          }

          try {
            const toolMeta = this.tools.get(stepSpec.toolName);
            let toolRes: { summary: string; data: unknown };
            try {
              toolRes = await this.tools.executeTool({
                toolName: stepSpec.toolName,
                input: stepSpec.input ?? {},
                executionId,
                agentId: exec.agentId,
                signal: rt.controller.signal,
              });
            } catch (firstErr) {
              if (
                firstErr instanceof PendingApprovalError ||
                toolMeta?.riskLevel !== "low" ||
                rt.controller.signal.aborted
              ) {
                throw firstErr;
              }
              // Single retry for transient low-risk tool failures
              this.appendLog(
                executionId,
                "warn",
                `Retrying ${stepSpec.toolName} after transient error: ${firstErr instanceof Error ? firstErr.message : "error"}`,
              );
              toolRes = await this.tools.executeTool({
                toolName: stepSpec.toolName,
                input: stepSpec.input ?? {},
                executionId,
                agentId: exec.agentId,
                signal: rt.controller.signal,
              });
            }

            rt.observations.push({
              stepTitle: stepSpec.title,
              toolName: stepSpec.toolName,
              summary: toolRes.summary,
              data: toolRes.data,
            });

            this.db.update((draft) => {
              const e = draft.agentExecutions.find((x) => x.id === executionId);
              const s = e?.plan.find((p) => p.id === stepSpec.id);
              if (e && s) {
                s.status = "completed";
                s.resultSummary = toolRes.summary;
                e.stepCount += 1;
                if (!e.toolsUsed.includes(stepSpec.toolName!)) {
                  e.toolsUsed.push(stepSpec.toolName!);
                }
                e.updatedAt = new Date().toISOString();
              }
            });
            this.appendLog(executionId, "action", `[${stepSpec.toolName}] ${toolRes.summary}`);
          } catch (err) {
            if (err instanceof PendingApprovalError) {
              this.db.update((draft) => {
                const e = draft.agentExecutions.find((x) => x.id === executionId);
                const s = e?.plan.find((p) => p.id === stepSpec.id);
                if (e && s) {
                  e.status = "waiting-approval";
                  s.status = "waiting-approval";
                  s.resultSummary = `Awaiting approval: ${err.approval.actionSummary}`;
                  e.updatedAt = new Date().toISOString();
                }
              });
              this.appendLog(
                executionId,
                "warn",
                `Paused for user approval (${err.approval.id}): ${err.approval.actionSummary}`,
              );
              this.emitUpdated(executionId);
              rt.running = false;
              return;
            }

            const msg = err instanceof Error ? redactSensitiveText(err.message) : "Step failed.";
            this.db.update((draft) => {
              const e = draft.agentExecutions.find((x) => x.id === executionId);
              const s = e?.plan.find((p) => p.id === stepSpec.id);
              if (s) {
                s.status = "failed";
                s.error = msg;
              }
              if (e) e.stepCount += 1;
            });
            rt.observations.push({
              stepTitle: stepSpec.title,
              toolName: stepSpec.toolName,
              summary: `Failed: ${msg}`,
            });
            this.appendLog(executionId, "error", `[${stepSpec.toolName}] ${msg}`);
          }
        } else {
          // Synthesis step
          const finalText = await this.synthesizeResponse(exec.agentId, exec.goal, rt.observations);
          this.db.update((draft) => {
            const e = draft.agentExecutions.find((x) => x.id === executionId);
            const s = e?.plan.find((p) => p.id === stepSpec.id);
            if (e && s) {
              s.status = "completed";
              s.resultSummary = "Generated final synthesis.";
              e.output = finalText;
              e.stepCount += 1;
              e.updatedAt = new Date().toISOString();
            }
          });
          this.appendLog(executionId, "info", "Completed synthesis step.");
        }

        this.emitUpdated(executionId);
      }

      this.db.update((draft) => {
        const e = draft.agentExecutions.find((x) => x.id === executionId);
        if (!e || e.status === "cancelled" || e.status === "waiting-approval") return;
        if (!e.output) {
          e.output =
            rt.observations.map((o) => `- ${o.stepTitle}: ${o.summary}`).join("\n") ||
            "Completed workflow.";
        }
        e.status = "completed";
        e.completedAt = new Date().toISOString();
        e.updatedAt = e.completedAt;
      });
      this.appendLog(executionId, "info", "Agent execution completed.");
    } catch (err) {
      const msg = err instanceof Error ? redactSensitiveText(err.message) : "Agent failed.";
      this.db.update((draft) => {
        const e = draft.agentExecutions.find((x) => x.id === executionId);
        if (!e) return;
        if (e.status !== "cancelled") {
          e.status = "failed";
          e.error = msg;
          e.completedAt = new Date().toISOString();
          e.updatedAt = e.completedAt;
        }
      });
      this.appendLog(executionId, "error", msg);
    } finally {
      rt.running = false;
      this.emitUpdated(executionId);
    }
  }

  private async synthesizeResponse(
    agentId: AgentRoleId,
    goal: string,
    observations: ExecutionRuntimeState["observations"],
  ): Promise<string> {
    const agent = this.getAgentDefinition(agentId);
    const obsText = observations
      .map((o) => `- ${o.stepTitle}${o.toolName ? ` (${o.toolName})` : ""}: ${o.summary}`)
      .join("\n");

    const route = await this.intelligence.previewRoute(
      {
        messages: [{ role: "user", content: goal }],
        taskCategory: agent.defaultTaskCategory,
      },
      false,
    );

    if (route.allowed && route.providerId && route.modelId) {
      try {
        const res = await this.intelligence.execute({
          taskCategory: agent.defaultTaskCategory,
          maxRetries: 0,
          timeoutMs: 25000,
          includesLocalDocumentContext: observations.some(
            (o) =>
              o.toolName === "knowledge-search" ||
              o.toolName === "document-analysis" ||
              o.toolName === "file-read",
          ),
          messages: [
            {
              role: "system",
              content: `You are ONYX ${agent.name}. Summarize the final result strictly from the verified tool observations below. Never invent actions or tool results that did not run.`,
            },
            {
              role: "user",
              content: `Goal: ${goal}\n\nVerified Tool Observations:\n${obsText || "None"}`,
            },
          ],
        });
        return res.fullText;
      } catch {
        // Fall through to deterministic verified report if AI call fails
      }
    }

    return [
      `${agent.name} completed workflow for: ${goal}`,
      "",
      "Verified execution log:",
      obsText || "- No external tools required.",
    ].join("\n");
  }

  async approveAndResume(approvalId: string): Promise<AgentExecution | null> {
    const approval: AgentApprovalRequest | null = this.permissions.approveRequest(approvalId);
    if (!approval) return null;

    if (!this.runtimeMap.has(approval.executionId)) {
      const now = new Date().toISOString();
      this.db.update((draft) => {
        const exec = draft.agentExecutions.find((e) => e.id === approval.executionId);
        if (!exec) return;
        for (const step of exec.plan) {
          if (step.status === "waiting-approval" || step.status === "running") {
            step.status = "failed";
            step.error = "Execution session closed after application restart.";
          }
        }
        exec.status = "failed";
        exec.error =
          "Approval recorded, but this execution session predates an application restart. Re-run the task to execute.";
        exec.completedAt = now;
        exec.updatedAt = now;
      });
      this.appendLog(
        approval.executionId,
        "warn",
        `Approved ${approval.toolName}, but active runtime session closed after restart. Re-run task to execute.`,
      );
      this.emitUpdated(approval.executionId);
      return this.getExecution(approval.executionId) ?? null;
    }

    this.db.update((draft) => {
      const exec = draft.agentExecutions.find((e) => e.id === approval.executionId);
      if (!exec) return;
      for (const step of exec.plan) {
        if (step.status === "waiting-approval") {
          step.status = "pending";
        }
      }
      exec.status = "running";
      exec.updatedAt = new Date().toISOString();
    });
    this.appendLog(approval.executionId, "action", `User approved ${approval.toolName}; resuming.`);
    await this.runLoop(approval.executionId);
    return this.getExecution(approval.executionId) ?? null;
  }

  rejectApproval(approvalId: string): AgentExecution | null {
    const approval = this.permissions.rejectRequest(approvalId);
    if (!approval) return null;

    const rt = this.runtimeMap.get(approval.executionId);
    rt?.controller.abort(new Error("Approval rejected by user."));

    this.db.update((draft) => {
      const exec = draft.agentExecutions.find((e) => e.id === approval.executionId);
      if (!exec) return;
      for (const step of exec.plan) {
        if (step.status === "waiting-approval") {
          step.status = "failed";
          step.error = "Denied by user.";
        }
      }
      exec.status = "cancelled";
      exec.error = `Action "${approval.toolName}" denied by user.`;
      exec.completedAt = new Date().toISOString();
      exec.updatedAt = exec.completedAt;
    });
    this.appendLog(approval.executionId, "warn", `User rejected ${approval.toolName}.`);
    this.emitUpdated(approval.executionId);
    return this.getExecution(approval.executionId) ?? null;
  }

  cancelExecution(executionId: string): AgentExecution | null {
    const rt = this.runtimeMap.get(executionId);
    rt?.controller.abort(new Error("Cancelled by user."));
    this.db.update((draft) => {
      const exec = draft.agentExecutions.find((e) => e.id === executionId);
      if (!exec) return;
      if (
        exec.status === "planning" ||
        exec.status === "running" ||
        exec.status === "waiting-approval"
      ) {
        exec.status = "cancelled";
        exec.error = "Cancelled by user.";
        exec.completedAt = new Date().toISOString();
        exec.updatedAt = exec.completedAt;
      }
      for (const a of draft.agentApprovals) {
        if (a.executionId === executionId && a.status === "pending") {
          a.status = "rejected";
        }
      }
    });
    this.emitUpdated(executionId);
    return this.getExecution(executionId) ?? null;
  }

  emergencyStopAll(): void {
    this.permissions.triggerEmergencyStop();
    for (const [id, rt] of this.runtimeMap.entries()) {
      rt.controller.abort(new Error("Aborted by Emergency Stop."));
      this.cancelExecution(id);
    }
    this.db.update((draft) => {
      for (const exec of draft.agentExecutions) {
        if (
          exec.status === "planning" ||
          exec.status === "running" ||
          exec.status === "waiting-approval"
        ) {
          exec.status = "cancelled";
          exec.error = "Stopped by Emergency Stop.";
          exec.completedAt = new Date().toISOString();
          exec.updatedAt = exec.completedAt;
        }
      }
    });
  }
}
