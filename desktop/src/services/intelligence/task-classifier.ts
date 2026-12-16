import type { AIRequest, TaskCategory } from "../../../../shared/types";

const CODING_RE =
  /\b(code|typescript|javascript|python|rust|react|function|class|refactor|debug|stack trace|compile|sql|api|regex|bug|unit test|vitest|algorithm|html|css|electron)\b/i;
const DOC_ANALYSIS_RE =
  /\b(document|pdf|docx|contract|spreadsheet|csv|extract|parse|attached file|knowledge library|citation|clause)\b/i;
const SUMMARIZE_RE =
  /\b(summarize|summary|tldr|tl;dr|condense|key takeaways|bullet points|recap)\b/i;
const RESEARCH_RE =
  /\b(research|compare|investigate|literature|sources|cite|benchmark|evaluate|deep dive|state of)\b/i;
const REASONING_RE =
  /\b(prove|theorem|logic|puzzle|architecture|trade-?off|step by step|why does|root cause|math|calculate|derive)\b/i;
const CREATIVE_RE =
  /\b(story|poem|narrative|creative|screenplay|copywriting|tagline|tone|essay|brainstorm names|metaphor)\b/i;
const PRODUCTIVITY_RE =
  /\b(email|schedule|agenda|checklist|action items|meeting notes|roadmap|plan my|draft a memo|task list|workflow)\b/i;

export function classifyTaskCategory(
  request: Pick<AIRequest, "messages" | "taskCategory" | "includesLocalDocumentContext">,
): TaskCategory {
  if (request.taskCategory && request.taskCategory !== "auto") {
    return request.taskCategory;
  }

  const userTexts = request.messages
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .slice(-3)
    .join("\n");

  const hasAttachments = request.messages.some((m) => (m.attachments?.length ?? 0) > 0);
  if (request.includesLocalDocumentContext || hasAttachments || DOC_ANALYSIS_RE.test(userTexts)) {
    if (SUMMARIZE_RE.test(userTexts)) return "summarization";
    return "document-analysis";
  }
  if (CODING_RE.test(userTexts)) return "coding";
  if (SUMMARIZE_RE.test(userTexts)) return "summarization";
  if (RESEARCH_RE.test(userTexts)) return "research";
  if (REASONING_RE.test(userTexts)) return "reasoning";
  if (PRODUCTIVITY_RE.test(userTexts)) return "productivity";
  if (CREATIVE_RE.test(userTexts)) return "creative-writing";
  return "general";
}
