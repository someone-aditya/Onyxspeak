# ONYX Learning Engine (Alpha 10)

## Overview

`LearningEngine` (`desktop/src/services/learning/learning-engine.ts`) adapts ONYX routing behavior from explicit user feedback and measured runtime telemetry while keeping local transparency and privacy constraints intact.

## Transparent Design & Bounded Adaptation

- **Explicit Training Boundary (`LEARNING_TRAINING_NOTICE`)**:
  - `LearningEngine` never trains or fine-tunes neural network weights. It adjusts routing selection biases and surfaces statistics transparently.
- **Signals Collected**:
  - **Explicit User Feedback**: Thumbs-up / thumbs-down ratings (`positive` | `negative`) recorded inline from `AssistantView` (`desktop/src/renderer/views/AssistantView.tsx`) or directly via `recordFeedback`.
  - **Measured Routing Telemetry**: Subscribes to `IntelligenceEngine` execution results (`ingestRoutingDecision`) capturing real `success`, `fallbackUsed`, and `latencyMs`.
- **Bounded Adjustment Range**:
  - `getAdjustmentsForCategory` computes a bounded numeric `scoreAdjustment` strictly clamped to **`[-25, 25]`** per `(taskCategory, providerId, modelId)`.
  - Passed into `resolveUnifiedRoute` (`desktop/src/services/intelligence/task-router.ts`) via `IntelligenceEngine.setOptimizationHooks`.
- **Privacy Guarantee**:
  - Privacy mode boundaries (`offline` mode, `privacy-first`, and `allowCloudDocumentContext: false`) always take hard precedence over positive learned scores; cloud providers remain blocked offline regardless of historical score.
- **User Control**:
  - Users can inspect per-model stats, toggle `adaptiveRoutingEnabled`, or wipe all learned stats (`resetLearningData`) in `LearningView` (`desktop/src/renderer/views/LearningView.tsx`).

## Verification

- Bounded `[-25, 25]` score clamping, `LEARNING_TRAINING_NOTICE`, offline privacy overrides, and data reset are tested in `desktop/tests/alpha10-ecosystem.test.ts`.
