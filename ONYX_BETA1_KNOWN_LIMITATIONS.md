# ONYX Beta 1 Known Limitations (`1.0.0-beta.1`)

ONYX Beta 1 intentionally operates honestly: unsupported OS actions and missing dependencies report concrete limitations rather than silently simulating results.

1. **No Arbitrary Native GUI Click/Keystroke Injection:**
   - Computer Operations discovers displays, captures screens (when permitted), discovers installed/allowlisted apps, inspects approved web URLs, and organizes approved folders.
   - Arbitrary cross-application coordinate clicking or OS accessibility tree automation across unapproved native Windows/macOS UI elements is not enabled in Beta 1.
2. **Unsigned Desktop Installers (Default CI Behavior):**
   - Unless code-signing secrets are configured in GitHub Actions, generated Windows `.exe` and macOS `.dmg` installers are unsigned and trigger Windows SmartScreen or macOS Gatekeeper prompts on first launch.
3. **Speech-to-Text on macOS & Offline Speech Engines:**
   - Built-in local OS speech recognition uses Windows Speech Recognition (`System.Speech`) on Windows.
   - On macOS or cross-platform setups without Windows Speech, speech transcription relies on an OpenAI-compatible Whisper endpoint (cloud or local loopback server such as `whisper.cpp` / Faster-Whisper on `http://127.0.0.1:...`).
   - Built-in OS Text-to-Speech uses Windows SAPI and macOS `say`; Linux desktop TTS/STT fallback has limited native support.
4. **Wake Word Activation:**
   - Custom wake-word detection is evaluated against active microphone transcriptions rather than an always-on low-power DSP keyword spotter; continuous background mic capture only runs while microphone listening is toggled on.
5. **Scanned / Image-Only PDF Documents:**
   - Built-in PDF parsing extracts direct PDF text operators and FlateDecode text streams without external native binaries. Image-only scanned PDFs or custom font encodings are flagged clearly as requiring external OCR and indexed by metadata only.
6. **Direct Image/Video Media Generation:**
   - Creator Studio generates web apps, TypeScript/JS modules, markdown documents, and editable SVG vector artwork natively. Raster image/video rendering routes through configured providers only when explicitly supported.
7. **Post-Restart Approval Resumption:**
   - If the app shuts down while an agent run is paused in `waiting-approval`, the approval record remains visible for audit/review, but clicking **Approve** after restart closes the stale run cleanly and asks the user to re-run the task rather than resuming stale in-memory execution handles.
8. **Auto-Updater Install Scope on Unsigned Builds:**
   - Update detection queries GitHub Releases reliably, while silent in-place binary replacement may be blocked by OS signature validation on unsigned macOS builds (users can open the downloaded installer directly).
