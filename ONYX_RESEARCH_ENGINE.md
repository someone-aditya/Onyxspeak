# ONYX Research Engine (Alpha 9)

## Overview

`ResearchEngine` (`desktop/src/services/research/research-engine.ts`) provides structured, citation-grounded synthesis across web results, the local `KnowledgeEngine` RAG index, and project workspaces.

## Supported Modes & Pipeline

1. **Five Research Modes**:
   - `quick`: fast concise brief with top citations.
   - `deep`: multi-source synthesis combining local and web evidence.
   - `comparative`: structured trade-off and comparison matrix across sources.
   - `document`: grounded exclusively in indexed local `KnowledgeEngine` passages.
   - `project`: links ONYX workspace artifacts and knowledge collections to a goal.
2. **Evidence Retrieval**:
   - **Local RAG**: queries `KnowledgeEngine.retrieveCitations(...)` for passage excerpts and document titles.
   - **Optional Web Search**: fetches public DuckDuckGo results only when `useWebSearch` is enabled and `operatingMode` permits outbound network access (blocked automatically in `offline` mode).
3. **Citation Grounding & Editable Artifacts**:
   - Passes numbered source snippets `[1]`, `[2]`, ... into `IntelligenceEngine.execute(...)` and attaches structured `ResearchSource` references to the resulting `ResearchReport`.
   - Reports support non-destructive user editing (`updateReportMarkdown`, setting `editedByUser: true`), standalone notes (`updateNotes`), and direct export through `OutputManager` (`.md`, `.pdf`, `.docx`, `.txt`).

## UI & Testing

- Managed in `desktop/src/renderer/views/ResearchView.tsx`.
- Tested end-to-end against real `KnowledgeEngine` document imports and mocked OpenAI SSE model endpoints in `desktop/tests/alpha9-studio-projects.test.ts`.
