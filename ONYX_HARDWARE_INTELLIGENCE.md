# ONYX Hardware Intelligence (Alpha 10)

## Overview

`HardwareIntelligenceService` (`desktop/src/services/hardware/hardware-intelligence.ts`) inspects host CPU, memory, disk headroom, and best-effort GPU adapters to score local model compatibility accurately without fabricating metrics.

## Capabilities

- **Host Telemetry Probe (`inspectHardware`)**:
  - Reads OS CPU model/cores and RAM totals/free capacity via Node's `node:os`.
  - Checks free disk space using `fs.statfsSync`.
  - Probes GPU adapter names and VRAM best-effort per OS (`nvidia-smi` / platform queries), setting explicit `gpuDetectionNote` messages whenever hardware counters are unavailable (e.g., virtualized or CPU-only hosts) rather than guessing VRAM.
- **Honest Model Compatibility Scoring (`listAllCompatibility`)**:
  - Maps model size estimates to tiers (`Excellent Fit`, `Good Fit`, `Limited Fit`, `Not Recommended`) when parameter count / quantization metadata is present.
  - Explicitly classifies models with missing or unknown size metadata (e.g., `sizeLabel: "unknown"`) as **`Insufficient Information`**.
- **Intelligence Router Hook**:
  - Exposes compatibility tiers to `IntelligenceEngine` so `resolveUnifiedRoute` can gently penalize unrunnable local weights without overriding user selections.

## UI & Testing

- Rendered in `desktop/src/renderer/views/HardwareView.tsx`.
- Tested in `desktop/tests/alpha10-ecosystem.test.ts`.
