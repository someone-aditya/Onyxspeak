# ONYX Desktop Installation Guide (`1.0.0-beta.1`)

## System Requirements

- **Windows:** Windows 10 (64-bit) or Windows 11 (`x64`)
- **macOS:** macOS 12 Monterey or newer (Apple Silicon `arm64` or Intel `x64`)
- **Memory & Disk:** 8 GB RAM minimum (16+ GB recommended when running local Ollama / LM Studio models); ~500 MB free disk space for ONYX Desktop plus model storage if using local LLMs.

---

## Option A: Install from GitHub Releases (Recommended for End Users)

1. Visit the ONYX Releases page: `https://github.com/someone-aditya/Onyxspeak/releases`
2. Download the installer matching your machine:
   - **Windows (`x64`):** `ONYX-Setup-1.0.0-beta.1-win-x64.exe`
   - **macOS (Apple Silicon M1/M2/M3/M4):** `ONYX-1.0.0-beta.1-mac-arm64.dmg` (or `.zip`)
   - **macOS (Intel):** `ONYX-1.0.0-beta.1-mac-x64.dmg` (or `.zip`)
3. Optional SHA-256 verification: compare your downloaded installer against `SHA256SUMS.txt` attached to the release.
4. Launch the installer:
   - **Windows (if unsigned):** Windows SmartScreen may appear -> click **More info** -> **Run anyway**.
   - **macOS (if unsigned):** Open the `.dmg`, drag **ONYX** to **Applications**, then **Control-click (Right-click) -> Open** the first time (or allow in **System Settings -> Privacy & Security**).

---

## Option B: Run or Package Locally from Source

### Prerequisites
- Node.js `22.x` (`npm` included)
- Git

### Setup & Development Launch
```bash
git clone https://github.com/someone-aditya/Onyxspeak.git
cd Onyxspeak/desktop
npm ci
npm run build
npm start
```

### Build Platform Installers Locally
- **On Windows (`x64`):**
  ```bash
  npm --prefix desktop run pack:win
  ```
- **On macOS (`arm64` or `x64`):**
  ```bash
  npm --prefix desktop run pack:mac:arm64
  # or
  npm --prefix desktop run pack:mac:x64
  ```

---

## First-Launch Configuration

1. On first open, ONYX launches the Setup Wizard.
2. Choose **Online Mode**, **Offline Mode**, or **Auto Mode**.
3. Configure at least one AI engine in **AI Models**:
   - **Local:** Install Ollama (`http://127.0.0.1:11434`) or LM Studio (`http://127.0.0.1:1234`) and detect local models.
   - **Cloud:** Enter your Gemini or OpenRouter API key (stored encrypted inside the OS credential vault).
4. Review **Agents** and **Computer Control** permissions (defaults to safe `Observe` mode and explicit approved folders).
