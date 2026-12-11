# ONYX — Beyond Commands. Beyond Ordinary.

**Creator:** Aditya Singh  
**Repository:** [https://github.com/someone-aditya/Onyxspeak](https://github.com/someone-aditya/Onyxspeak)  
**Official Website:** [https://someone-aditya.github.io/Onyxspeak/](https://someone-aditya.github.io/Onyxspeak/)

ONYX is a separated two-product AI ecosystem:

1. **Official ONYX Website** (`src/` & `website/`): Informational landing, documentation, interactive 3D digital face preview, and verified GitHub Releases installer links. Never runs a browser-based assistant or fakes installer downloads.
2. **ONYX Desktop Application** (`desktop/`): Installable Electron + React + TypeScript + local Node.js backend for **Windows (`.exe`)** and **macOS (`.dmg`)** featuring:
   - Encrypted OS Keychain / Windows DPAPI secret storage (`safeStorage`)
   - **Online / Offline / Auto** routing (`shared/mode-router.ts`) with strict Offline loopback enforcement and opt-in local fallback disabled by default
   - Cloud adapters (**Google Gemini**, **OpenRouter**, **Custom OpenAI-compatible**) and local offline runtimes (**Ollama**, **LM Studio**)
   - **Voice System**: Local `whisper.cpp` (`whisper-cli`) offline transcription + OS TTS + WebAudio RMS voice activity & barge-in interruption
   - **9 Workspace Screens**: Home (3D Digital Face), Assistant, Mission Control (7 Agents + Approval Queue + Emergency Stop), Creator Studio (10 project types + live preview + checks + ZIP export), Knowledge Library, Integrations & Permissions + Audit Log, AI Models, System Monitor, and Settings (Backups, Recovery Bin, Updates)

## Repository Layout

- `src/` — Official ONYX TanStack Start / React website
- `website/` — Static hash-routed entry for GitHub Pages (`vite.pages.config.ts` -> `dist-pages/`)
- `shared/` — Shared TypeScript domain contracts & deterministic Online/Offline/Auto mode router
- `desktop/` — Electron desktop application (`src/main`, `src/preload`, `src/backend`, `src/database`, `src/services`, `src/renderer`, `tests`)
- `.github/workflows/` — GitHub Pages deployment (`deploy-website.yml`) & Windows/macOS installer releases (`release-desktop.yml`)

## Website Development & Static Build

```sh
bun install
bun run dev           # Local web preview on port 3000
bun run test          # Website unit tests
bun run build:pages   # Builds static GitHub Pages bundle into dist-pages/
```

## Desktop Application Development

```sh
cd desktop
npm install
npm run typecheck
npm run test
npm run build
npm run start
```

### Offline AI & Local Voice Setup (User Machine)

- **Ollama:** Install from [https://ollama.com/download](https://ollama.com/download) and pull a model (e.g., `ollama pull llama3.2`).
- **LM Studio:** Install from [https://lmstudio.ai/](https://lmstudio.ai/), load a model, and start the local server (`http://127.0.0.1:1234`).
- **Offline Speech-to-Text (`whisper.cpp`):** Install `whisper-cli` (from `whisper.cpp`) and download a GGML `.bin` model, then set both paths in **Settings -> Voice & Whisper**.

### Packaging Windows & macOS Installers

Installers are built natively on GitHub Actions (`windows-latest` for `.exe` NSIS and `macos-latest` for `.dmg` `arm64`/`x64`) whenever a `v*` tag is pushed or `workflow_dispatch` is triggered.

- **macOS Gatekeeper Note:** Unsigned macOS `.dmg` builds require right-click -> **Open** (or configuring Apple Developer signing secrets `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` in GitHub repository secrets for full notarization).
