# ONYX Roadmap & Status

## Completed in this codebase

- **Official Website (`src/`, `website/`)**: Preserved informational website with real GitHub Releases integration (`someone-aditya/Onyxspeak`), separated Windows `.exe` and macOS `.dmg` download targets (Linux/Android deferred), and static GitHub Pages build (`vite.pages.config.ts`).
- **Desktop Application (`desktop/`)**:
  - Electron main + sandboxed preload (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`) + Zod-validated IPC.
  - Persistent atomic local store + OS-encrypted secret vault (`safeStorage`).
  - Online, Offline (strict loopback-only), and Auto routing + Gemini, OpenRouter, Custom OpenAI-compatible, Ollama, and LM Studio adapters.
  - All 9 desktop screens + movable floating digital face window + system tray + Emergency Stop.
  - Local `whisper.cpp` STT integration + OS TTS + barge-in RMS capture + Creator Studio (10 categories + checks + ZIP export) + Mission Control approval queue + Backups & Recovery Bin.
- **CI/CD (`.github/workflows/`)**:
  - `deploy-website.yml` for GitHub Pages.
  - `release-desktop.yml` for Windows `.exe` (`windows-latest`) and macOS `.dmg` (`macos-latest`) installers.

## Remaining owner / CI milestones

- Push repository to GitHub (`someone-aditya/Onyxspeak`), enable **GitHub Pages -> Source: GitHub Actions**, and run `deploy-website.yml`.
- Push a release tag (e.g., `git tag v1.0.0-alpha.1 && git push origin v1.0.0-alpha.1`) to build and publish real Windows `.exe` and macOS `.dmg` installers on GitHub Releases.
- Add code-signing secrets (`WIN_CSC_*`, `MAC_CSC_*`, `APPLE_*`) in GitHub repository settings when ready for signed & notarized public distribution.
- Install `whisper-cli` + a local `.bin` GGML Whisper model (or bundle prebuilt binaries per OS) if offline microphone dictation is desired out of the box.
- Future scope (deferred by specification): Linux and Android clients.
