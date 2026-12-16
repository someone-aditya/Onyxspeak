# ONYX Creator Studio (Alpha 9)

## Overview

`CreatorStudioService` (`desktop/src/services/creator/creator-studio.ts`) powers writing, drafting, script generation, and transparent multimodal capability reporting inside ONYX, connected directly to `OutputManager`.

## Honest Media Capability Reporting

Rather than presenting simulated image, audio, or video generators, `CreatorStudioService.getMediaCapabilities(hasVisionModel)` inspects active local/cloud provider configuration and reports truthful per-workspace availability (`CreatorCapabilityInfo[]`):

- **Writing / Long-form / Scripts (`writing`)**: `supported: true` using any connected text provider through `IntelligenceEngine`.
- **Audio & Voice (`audio`)**: reports availability truthfully based on configured Speech/TTS capabilities.
- **Image Inspection vs. Raster Generation (`image`)**: `supported: false` with explicit `unavailableReason` clarifying that ONYX inspects uploaded/captured images when a vision model is enabled, and does not ship a built-in raster image generator model.
- **Video Generation (`video`)**: `supported: false` with explicit explanation that video synthesis models are not bundled or connected.

## Output Integration

- `desktop/src/renderer/views/CreatorStudioView.tsx` fetches `creatorGetCapabilities()` to show live availability indicators and lets users export drafts straight into **Output Library** (`OutputManager`) as `.pdf`, `.docx`, `.md`, or `.txt`.
- Capability honesty and export paths are verified in `desktop/tests/alpha9-studio-projects.test.ts`.
