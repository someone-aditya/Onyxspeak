import type { HardwareEstimate, ModelInfo, TaskCategory } from "../../../../shared/types";

export function estimateHardwareFromModelId(
  modelId: string,
  sizeBytes?: number,
  quantizationHint?: string | null,
): HardwareEstimate {
  const lower = modelId.toLowerCase();
  const paramMatch = lower.match(/(?:^|[:\-_/])(\d+(?:\.\d+)?)b(?=$|[:\-_/])/i);
  const parameterBillions = paramMatch && paramMatch[1] ? Number(paramMatch[1]) : null;

  const quantMatch = (quantizationHint ?? lower).match(
    /\b(q[2-8]_[0-9a-z_]+|fp16|bf16|int4|int8)\b/i,
  );
  const quantization = quantMatch && quantMatch[1] ? quantMatch[1].toUpperCase() : null;

  let estimatedRamGb: number | null = null;
  if (typeof sizeBytes === "number" && sizeBytes > 0) {
    const fileGb = sizeBytes / (1024 * 1024 * 1024);
    // Account for KV cache & runtime overhead (~1.35x weights size + 1 GB headroom)
    estimatedRamGb = Number((fileGb * 1.35 + 1.0).toFixed(1));
  } else if (parameterBillions !== null) {
    const bytesPerParam =
      quantization?.startsWith("FP16") || quantization?.startsWith("BF16")
        ? 2.0
        : quantization?.startsWith("Q8")
          ? 1.1
          : 0.65;
    estimatedRamGb = Number((parameterBillions * bytesPerParam * 1.3 + 1.0).toFixed(1));
  }

  let note = "Estimate not available for remote or unlisted weight size.";
  if (estimatedRamGb !== null) {
    note =
      estimatedRamGb <= 6
        ? `Estimated ~${estimatedRamGb} GB RAM/VRAM (runs on 8 GB+ machines).`
        : estimatedRamGb <= 12
          ? `Estimated ~${estimatedRamGb} GB RAM/VRAM (16 GB system recommended).`
          : `Estimated ~${estimatedRamGb} GB RAM/VRAM (24–32 GB+ or dedicated GPU recommended).`;
  }

  return {
    parameterBillions,
    estimatedRamGb,
    quantization,
    note,
  };
}

export function inferRecommendedTasks(
  model: Pick<ModelInfo, "id" | "name" | "capabilities" | "contextWindow">,
): TaskCategory[] {
  const text = `${model.id} ${model.name}`.toLowerCase();
  const tasks = new Set<TaskCategory>(["general", "productivity"]);

  if (/coder|codellama|deepseek-coder|starcoder|devstral|codestral|code/.test(text)) {
    tasks.add("coding");
    tasks.add("reasoning");
  }
  if (/r1|qwq|o1|o3|thinking|reason|pro|70b|72b|32b|14b/.test(text)) {
    tasks.add("reasoning");
    tasks.add("research");
  }
  if ((model.contextWindow ?? 0) >= 32000 || model.capabilities.vision) {
    tasks.add("document-analysis");
    tasks.add("summarization");
  }
  if (/flash|mini|3b|4b|7b|8b|mistral|gemma|llama|claude|sonnet|gpt-4/.test(text)) {
    tasks.add("summarization");
    tasks.add("creative-writing");
  }
  if (tasks.size <= 2) {
    tasks.add("summarization");
  }
  return Array.from(tasks);
}
