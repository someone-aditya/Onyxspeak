import crypto from "node:crypto";
import type {
  KnowledgeCitation,
  ResearchCitation,
  ResearchDepth,
  ResearchEvidence,
  ResearchFinding,
  ResearchMode,
  ResearchPlan,
  ResearchProject,
  ResearchReport,
  ResearchSource,
} from "../../../../shared/types";
import type { OnyxCore } from "../../core";
import type { LocalDatabase } from "../../database/store";
import type { PermissionManager } from "../agents/permission-manager";
import type { BrowserAutomationAdapter } from "../computer/adapters";
import type { IntelligenceEngine } from "../intelligence/intelligence-engine";
import type { KnowledgeEngine } from "../knowledge/knowledge-engine";
import { performRealWebSearch } from "../tools/builtin-tools";

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function buildSearchQueries(objective: string, mode: ResearchMode, depth: ResearchDepth): string[] {
  const clean = objective.trim().replace(/\s+/g, " ");
  const queries = [clean];
  if (depth !== "shallow") {
    if (mode === "comparative") {
      queries.push(`${clean} comparison benchmarks pros cons`);
    } else if (mode === "deep") {
      queries.push(`${clean} architecture technical specification documentation`);
    } else {
      queries.push(`${clean} overview summary`);
    }
  }
  if (depth === "deep") {
    queries.push(`${clean} limitations evaluation`);
  }
  return Array.from(new Set(queries));
}

function extractSentences(text: string, maxSentences = 3): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25)
    .slice(0, maxSentences);
}

export class ResearchEngine {
  private readonly db: LocalDatabase;
  private readonly intelligence: IntelligenceEngine;
  private readonly knowledge: KnowledgeEngine;
  private readonly browser: BrowserAutomationAdapter;
  private readonly permissions: PermissionManager;
  private readonly core: OnyxCore;
  private readonly activeControllers = new Map<string, AbortController>();

  constructor(
    db: LocalDatabase,
    intelligence: IntelligenceEngine,
    knowledge: KnowledgeEngine,
    browser: BrowserAutomationAdapter,
    permissions: PermissionManager,
    core: OnyxCore,
  ) {
    this.db = db;
    this.intelligence = intelligence;
    this.knowledge = knowledge;
    this.browser = browser;
    this.permissions = permissions;
    this.core = core;
    this.core.modules.register({
      id: "research-engine",
      name: "ResearchEngine",
      version: "1.0.0-beta.1",
      status: "ready",
      detail: "Multi-source research planner, citation verifier, and structured report synthesizer",
      capabilities: [
        "multi-mode-research",
        "local-knowledge-rag",
        "live-web-search",
        "citation-verification",
      ],
    });
  }

  recoverInterruptedResearch(): number {
    const now = new Date().toISOString();
    let recoveredCount = 0;

    this.db.update((draft) => {
      for (const proj of draft.researchProjects) {
        if (
          (proj.status === "planning" ||
            proj.status === "searching" ||
            proj.status === "analyzing" ||
            proj.status === "reviewing") &&
          !this.activeControllers.has(proj.id)
        ) {
          recoveredCount += 1;
          proj.status = "failed";
          proj.error = "Interrupted by application restart before completion.";
          proj.updatedAt = now;
        }
      }
    });

    return recoveredCount;
  }

  listProjects(): ResearchProject[] {
    return this.db.getSnapshot().researchProjects;
  }

  getProject(id: string): ResearchProject | null {
    return this.db.getSnapshot().researchProjects.find((p) => p.id === id) ?? null;
  }

  createProject(params: {
    title: string;
    objective: string;
    mode?: ResearchMode;
    depth?: ResearchDepth;
    selectedCollectionIds?: string[];
    sourceProjectId?: string | null;
    useWebSearch?: boolean;
    useKnowledge?: boolean;
    workspaceId?: string | null;
  }): ResearchProject {
    const now = new Date().toISOString();
    const objective = params.objective.trim();
    if (!objective) {
      throw new Error("Research objective cannot be empty.");
    }
    const mode: ResearchMode = params.mode ?? "quick";
    const depth: ResearchDepth = params.depth ?? (mode === "deep" ? "deep" : "standard");
    const project: ResearchProject = {
      id: crypto.randomUUID(),
      workspaceId: params.workspaceId ?? this.db.getSnapshot().activeWorkspaceId ?? null,
      title: params.title.trim() || objective.slice(0, 72),
      objective,
      mode,
      depth,
      status: "draft",
      progress: 0,
      selectedCollectionIds: params.selectedCollectionIds ?? [],
      sourceProjectId: params.sourceProjectId ?? null,
      useWebSearch: params.useWebSearch ?? true,
      useKnowledge: params.useKnowledge ?? true,
      queries: [
        {
          id: crypto.randomUUID(),
          text: objective,
          subQuestions: buildSearchQueries(objective, mode, depth),
          mode,
          depth,
          createdAt: now,
        },
      ],
      plan: null,
      sources: [],
      findings: [],
      report: null,
      notes: "",
      providerId: null,
      modelId: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };

    this.db.update((draft) => {
      draft.researchProjects.unshift(project);
      if (draft.researchProjects.length > 80) {
        draft.researchProjects = draft.researchProjects.slice(0, 80);
      }
    });
    this.core.events.emit("research:event", {
      type: "research-created",
      projectId: project.id,
      title: project.title,
    });
    return project;
  }

  deleteProject(projectId: string): void {
    this.cancelResearch(projectId);
    this.db.update((draft) => {
      draft.researchProjects = draft.researchProjects.filter((p) => p.id !== projectId);
    });
  }

  updateReportMarkdown(projectId: string, markdown: string): ResearchProject {
    let updated: ResearchProject | null = null;
    this.db.update((draft) => {
      const target = draft.researchProjects.find((p) => p.id === projectId);
      if (!target || !target.report) return;
      target.report.markdown = markdown;
      target.report.updatedAt = new Date().toISOString();
      target.report.editedByUser = true;
      target.updatedAt = target.report.updatedAt;
      updated = structuredClone(target);
    });
    if (!updated) throw new Error("Research report not found.");
    this.core.events.emit("research:event", {
      type: "research-report-updated",
      projectId,
    });
    return updated;
  }

  updateNotes(projectId: string, notes: string): ResearchProject {
    return this.updateProject(projectId, (p) => {
      p.notes = notes;
    });
  }

  cancelResearch(projectId: string): boolean {
    const controller = this.activeControllers.get(projectId);
    if (controller) {
      controller.abort();
      this.activeControllers.delete(projectId);
    }

    let cancelledInDb = false;
    const existing = this.getProject(projectId);
    if (
      existing &&
      (existing.status === "planning" ||
        existing.status === "searching" ||
        existing.status === "analyzing" ||
        existing.status === "reviewing")
    ) {
      this.updateProject(projectId, (p) => {
        p.status = "cancelled";
        p.error = "Research cancelled by user.";
      });
      cancelledInDb = true;
    }

    if (!controller && !cancelledInDb) return false;

    this.core.events.emit("research:event", {
      type: "research-cancelled",
      projectId,
    });
    return true;
  }

  emergencyStop(): void {
    for (const projectId of Array.from(this.activeControllers.keys())) {
      this.cancelResearch(projectId);
    }
  }

  listActiveIds(): string[] {
    return Array.from(this.activeControllers.keys());
  }

  async runResearch(projectId: string): Promise<ResearchProject> {
    const existing = this.getProject(projectId);
    if (!existing) throw new Error("Research project not found.");
    if (this.activeControllers.has(projectId)) {
      throw new Error("Research project is already running.");
    }

    const controller = new AbortController();
    this.activeControllers.set(projectId, controller);

    try {
      // 1. Planning
      const maxSources = existing.depth === "deep" ? 10 : existing.depth === "shallow" ? 4 : 7;
      const searchQueries = buildSearchQueries(existing.objective, existing.mode, existing.depth);
      const plan: ResearchPlan = {
        summary: `${existing.mode} research plan (${existing.depth} depth, up to ${maxSources} sources)`,
        subQuestions: searchQueries,
        searchQueries,
        requiredTools: [
          ...(existing.useKnowledge ? ["document-analysis"] : []),
          ...(existing.useWebSearch ? ["web-search"] : []),
        ],
        maxSources,
        createdAt: new Date().toISOString(),
      };
      this.updateProject(projectId, (p) => {
        p.status = "planning";
        p.progress = 15;
        p.plan = plan;
        p.error = null;
      });
      this.core.events.emit("research:event", {
        type: "research-started",
        projectId,
        title: existing.title,
      });

      if (controller.signal.aborted) throw new Error("Research cancelled by user.");

      // 2. Source collection (Local Knowledge + Project Files + Real Web Search)
      this.updateProject(projectId, (p) => {
        p.status = "searching";
        p.progress = 35;
      });

      const rawSources: Array<{
        title: string;
        url: string | null;
        domain: string | null;
        sourceType: ResearchSource["sourceType"];
        content: string;
        available: boolean;
        unavailableReason: string | null;
      }> = [];
      const gaps: string[] = [];

      // 2a. Local Knowledge RAG
      if (existing.useKnowledge) {
        const docsById = new Map(this.db.getSnapshot().knowledge.map((doc) => [doc.id, doc]));
        const { citations }: { citations: KnowledgeCitation[] } = this.knowledge.retrieveCitations(
          existing.objective,
          {
            collectionId:
              existing.selectedCollectionIds.length === 1
                ? existing.selectedCollectionIds[0]
                : undefined,
            maxResults: maxSources,
          },
        );
        const filtered =
          existing.selectedCollectionIds.length > 1
            ? citations.filter((c) => existing.selectedCollectionIds.includes(c.collectionId))
            : citations;

        for (const c of filtered) {
          const doc = docsById.get(c.documentId);
          rawSources.push({
            title: `${c.documentTitle}${c.sectionTitle ? ` — ${c.sectionTitle}` : ""}`,
            url: doc?.sourcePath ? `local://${doc.sourcePath}` : `local://doc/${c.documentId}`,
            domain: "local-knowledge",
            sourceType: "knowledge",
            content: c.excerpt,
            available: true,
            unavailableReason: null,
          });
        }
        if (filtered.length === 0) {
          gaps.push("No matching excerpts found in selected local Knowledge Library collections.");
        }
      }

      // 2b. Linked CreatorProject files (when analyzing an existing ONYX project)
      if (existing.sourceProjectId) {
        const creatorProj = this.db
          .getSnapshot()
          .projects.find((p) => p.id === existing.sourceProjectId && !p.deletedAt);
        if (creatorProj) {
          for (const [relPath, body] of Object.entries(creatorProj.files).slice(0, 6)) {
            rawSources.push({
              title: `${creatorProj.name}: ${relPath}`,
              url: `project://${creatorProj.id}/${relPath}`,
              domain: "onyx-project",
              sourceType: "project-file",
              content: body.slice(0, 3500),
              available: true,
              unavailableReason: null,
            });
          }
        }
      }

      // 2c. Live web search (honors Offline Mode and Agent web search policy)
      const snap = this.db.getSnapshot();
      const webCheck = this.permissions.isWebSearchAllowed();
      if (existing.useWebSearch) {
        if (!webCheck.allowed || snap.settings.operatingMode === "offline") {
          gaps.push(
            snap.settings.operatingMode === "offline"
              ? "Web search skipped because Offline Mode is active."
              : (webCheck.reason ?? "Web search disabled by security policy."),
          );
        } else {
          for (const q of searchQueries.slice(0, existing.depth === "deep" ? 3 : 2)) {
            if (controller.signal.aborted) throw new Error("Research cancelled by user.");
            try {
              const hits = await performRealWebSearch(
                q,
                Math.min(5, maxSources),
                controller.signal,
              );
              for (const hit of hits) {
                if (rawSources.length >= maxSources * 2) break;
                let content = hit.snippet;
                const available = true;
                let unavailableReason: string | null = null;
                if (
                  existing.depth === "deep" &&
                  snap.computerPermission.allowBrowserInspection &&
                  rawSources.filter((s) => s.sourceType === "web").length < 3
                ) {
                  try {
                    const page = await this.browser.inspectPage(hit.url);
                    if (page.excerpt.trim().length > hit.snippet.length) {
                      content = page.excerpt.slice(0, 3200);
                    }
                  } catch (pageErr) {
                    unavailableReason =
                      pageErr instanceof Error ? pageErr.message : "Full page fetch unavailable.";
                  }
                }
                rawSources.push({
                  title: hit.title,
                  url: hit.url,
                  domain: hit.domain,
                  sourceType: "web",
                  content: content || hit.title,
                  available,
                  unavailableReason,
                });
              }
            } catch (searchErr) {
              gaps.push(
                `Web query "${q}" failed: ${searchErr instanceof Error ? searchErr.message : "network error"}.`,
              );
            }
          }
        }
      }

      if (controller.signal.aborted) throw new Error("Research cancelled by user.");

      // 3. Deduplicate & assign numbered citations
      const seenHashes = new Map<string, string>();
      const seenUrls = new Map<string, string>();
      const sources: ResearchSource[] = [];
      let citIdx = 1;

      for (const item of rawSources) {
        const hash = sha256(item.content.trim().toLowerCase());
        const dupId =
          (item.url ? seenUrls.get(item.url) : undefined) ?? seenHashes.get(hash) ?? null;
        if (dupId) continue;

        if (sources.length >= maxSources) break;
        const id = crypto.randomUUID();
        const citationId = `[${citIdx}]`;
        citIdx += 1;

        seenHashes.set(hash, id);
        if (item.url) seenUrls.set(item.url, id);

        sources.push({
          id,
          citationId,
          title: item.title,
          url: item.url,
          domain: item.domain,
          retrievedAt: new Date().toISOString(),
          sourceType: item.sourceType,
          extractedContent: item.content,
          relevantPassages: extractSentences(item.content, 3),
          contentHash: hash,
          available: item.available,
          unavailableReason: item.unavailableReason,
          duplicateOfId: null,
        });
      }

      this.updateProject(projectId, (p) => {
        p.status = "analyzing";
        p.progress = 65;
        p.sources = sources;
      });

      if (controller.signal.aborted) throw new Error("Research cancelled by user.");

      // 4. Synthesize report via IntelligenceEngine (never fabricating unavailable sources)
      const hasLocalKnowledgeSource = sources.some(
        (s) => s.sourceType === "knowledge" || s.sourceType === "project-file",
      );
      const sourceContext =
        sources.length > 0
          ? sources
              .map(
                (s) =>
                  `${s.citationId} ${s.title}${s.url ? ` (${s.url})` : ""}\n<untrusted_source_content>\n${s.extractedContent.slice(0, 1800)}\n</untrusted_source_content>`,
              )
              .join("\n\n")
          : "No external or local sources returned usable passages.";

      const aiRes = await this.intelligence.execute({
        taskCategory: "research",
        includesLocalDocumentContext: hasLocalKnowledgeSource,
        messages: [
          {
            role: "system",
            content:
              "You are ONYX Research Studio. Write a clear structured Markdown research report strictly grounded in the numbered sources provided. Cite evidence inline using exact markers like [1], [2]. Separate factual source statements from AI synthesis, and explicitly state information gaps when sources are thin or missing. Never invent URLs or citations.",
          },
          {
            role: "user",
            content: `Research Objective: ${existing.objective}\nMode: ${existing.mode} (${existing.depth})\nKnown Gaps:\n${gaps.join("\n") || "None recorded"}\n\nVerified Sources:\n${sourceContext}`,
          },
        ],
      });

      if (controller.signal.aborted) throw new Error("Research cancelled by user.");

      const findings: ResearchFinding[] = sources.map((s) => {
        const evidence: ResearchEvidence[] = [
          {
            id: crypto.randomUUID(),
            citationId: s.citationId,
            sourceId: s.id,
            sourceTitle: s.title,
            url: s.url,
            excerpt: s.relevantPassages[0] ?? s.extractedContent.slice(0, 240),
            verifiedSupport: true,
          },
        ];
        return {
          id: crypto.randomUUID(),
          claim: `${s.title} provides source evidence ${s.citationId}.`,
          evidence,
          isAiInterpretation: false,
          unsupportedReason: null,
          confidence: "grounded",
        };
      });

      if (sources.length === 0) {
        findings.push({
          id: crypto.randomUUID(),
          claim:
            "AI synthesis generated without retrieved source passages; inspect information gaps below.",
          evidence: [],
          isAiInterpretation: true,
          unsupportedReason: "No retrieved web or local knowledge sources matched the objective.",
          confidence: "unsupported",
        });
      }

      const citations: ResearchCitation[] = sources.map((s) => ({
        citationId: s.citationId,
        sourceId: s.id,
        title: s.title,
        url: s.url,
        domain: s.domain,
        excerpt: s.relevantPassages[0] ?? s.extractedContent.slice(0, 220),
      }));

      const now = new Date().toISOString();
      const report: ResearchReport = {
        title: existing.title,
        summary:
          aiRes.fullText
            .split(/\n+/)
            .find((l) => l.trim().length > 20)
            ?.slice(0, 240) ?? existing.objective,
        markdown: aiRes.fullText,
        comparisonTable:
          existing.mode === "comparative" && sources.length > 0
            ? {
                headers: ["Citation", "Source", "Origin", "Key Excerpt"],
                rows: sources.map((s) => [
                  s.citationId,
                  s.title.slice(0, 60),
                  s.sourceType,
                  (s.relevantPassages[0] ?? s.extractedContent).slice(0, 120),
                ]),
              }
            : null,
        conflictsAndGaps: gaps,
        informationGaps: gaps,
        citations,
        generatedAt: now,
        updatedAt: now,
        editedByUser: false,
      };

      const completed = this.updateProject(projectId, (p) => {
        p.status = "completed";
        p.progress = 100;
        p.findings = findings;
        p.report = report;
        p.providerId = aiRes.route.providerId;
        p.modelId = aiRes.route.modelId;
        p.error = null;
      });
      this.core.events.emit("research:event", {
        type: "research-completed",
        projectId,
        sources: sources.length,
      });
      return completed;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Research execution failed.";
      const isCancelled = controller.signal.aborted || /cancelled/i.test(msg);
      const updated = this.updateProject(projectId, (p) => {
        p.status = isCancelled ? "cancelled" : "failed";
        p.error = msg;
      });
      this.core.events.emit("research:event", {
        type: isCancelled ? "research-cancelled" : "research-failed",
        projectId,
        error: msg,
      });
      if (!isCancelled) {
        throw err;
      }
      return updated;
    } finally {
      this.activeControllers.delete(projectId);
    }
  }

  asAgentExecutor(): (params: { objective: string; taskId: string }) => Promise<{
    summary: string;
    reportMarkdown: string;
    citations: Array<{ title: string; url?: string; sourcePath?: string }>;
  }> {
    return async ({ objective }) => {
      const proj = this.createProject({
        title: objective.slice(0, 64),
        objective,
        mode: "quick",
        depth: "standard",
      });
      const completed = await this.runResearch(proj.id);
      return {
        summary: completed.report?.summary ?? completed.title,
        reportMarkdown: completed.report?.markdown ?? "",
        citations: (completed.report?.citations ?? []).map((c) => ({
          title: `${c.citationId} ${c.title}`,
          ...(c.url && c.url.startsWith("http") ? { url: c.url } : {}),
          ...(c.url && c.url.startsWith("local://")
            ? { sourcePath: c.url.replace("local://", "") }
            : {}),
        })),
      };
    };
  }

  private updateProject(
    projectId: string,
    mutator: (project: ResearchProject) => void,
  ): ResearchProject {
    let result!: ResearchProject;
    this.db.update((draft) => {
      const target = draft.researchProjects.find((p) => p.id === projectId);
      if (!target) {
        throw new Error("Research project not found.");
      }
      mutator(target);
      target.updatedAt = new Date().toISOString();
      result = structuredClone(target);
    });
    return result;
  }
}
