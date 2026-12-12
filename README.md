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

### Packaging & Releasing Windows (`.exe`) and macOS (`.dmg`) Installers

Installers are built natively in GitHub Actions (`.github/workflows/release-desktop.yml`) on `windows-latest` (`x64` NSIS) and `macos-latest` (`arm64` + `x64` DMG & ZIP) whenever a `v*` tag matching `desktop/package.json` is pushed or `workflow_dispatch` is triggered.

```sh
cd desktop
npm ci
npm run version:check
npm run typecheck
npm run test
npm run build
npm run verify:bundle   # Verifies built HTML, main/preload JS, icons, and zero Node leaks in renderer
```

On native Windows or macOS hosts:

- **Windows:** `npm run pack:win` then `npm run verify:win` (outputs `desktop/release/ONYX-Setup-<version>-win-x64.exe`)
- **macOS (Apple Silicon + Intel):** `npm run pack:mac:arm64` / `npm run pack:mac:x64` and `npm run verify:mac:arm64` / `npm run verify:mac:x64`

#### Optional Code-Signing & Notarization Secrets

- **Windows Authenticode:** `WIN_CSC_LINK` (base64 `.pfx`) and `WIN_CSC_KEY_PASSWORD`
- **macOS Signing & Notarization:** `MAC_CSC_LINK` (base64 Developer ID `.p12`), `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`
- Unsigned builds are marked clearly in release notes and require Windows SmartScreen (**More info -> Run anyway**) or macOS Gatekeeper (**Right-click -> Open**).
