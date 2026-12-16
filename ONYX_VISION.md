# ONYX Vision Subsystem (Alpha 8)

## Overview

`OnyxVisionService` (`desktop/src/services/computer/vision-service.ts`) handles single-shot screen capture and uploaded/workspace image inspection through multimodal providers managed by `IntelligenceEngine`.

## Key Capabilities & Privacy Controls

1. **Explicit Screen Capture Gate**
   - `inspectScreen` requires `computerPermission.allowScreenCapture === true` and relies on Electron's `desktopCapturer` + `screen.getAllDisplays()` bridge wired from `desktop/src/main/index.ts`.
   - No continuous background screen recording or hidden frame buffer polling exists; captures occur only on explicit user/tool invocation.
2. **Workspace & Uploaded Image Inspection**
   - `inspectImage` validates local file paths against `PermissionManager` approved folders using canonical `fs.realpathSync` containment checks and verified image extensions before reading binary bytes.
3. **Cloud Vision Privacy Gate**
   - When `allowCloudVision === false`, `OnyxVisionService` restricts inference to local vision-capable runtimes (e.g., Ollama / LM Studio models reporting `capabilities.vision: true`) and records an explicit privacy note rather than leaking screenshots to cloud APIs.
4. **Observation Ledger**
   - Captures dimension metadata (`width`, `height`), `sourceKind` (`"screen"` | `"workspace-image"`), model route used, and concise structured observations persisted in `LocalDatabase` (`visionObservations`).

## Renderer Integration

- Accessible via **Computer & Vision** (`desktop/src/renderer/views/ComputerControlView.tsx`), displaying detected displays, single-shot capture controls, local image picker, and timestamped observation history.
- Verified by `desktop/tests/alpha8-computer-vision.test.ts`.
