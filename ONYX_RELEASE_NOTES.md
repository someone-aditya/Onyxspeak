# ONYX Desktop `1.0.0-beta.1` Release Notes

**Release Date:** 2026-12-16  
**Version:** `1.0.0-beta.1`  
**Channel:** Beta (`prerelease`)

---

## Highlights

ONYX `1.0.0-beta.1` brings together the complete ONYX Alpha 5–10 ecosystem — Unified Intelligence Engine, Agent Runtime & Tool Ecosystem, Persistent Memory & Knowledge RAG, Computer Operations & Vision, Research/Coding/Creator/Project Studios, Adaptive Learning, Hardware Intelligence, Activity Center, and System Health — into a stabilized, security-hardened Beta 1 release.

### What's New & Improved in Beta 1
- **Crash & Restart Recovery:** Active agent executions, workflows, research jobs, and mission tasks interrupted by an unexpected close are cleanly reconciled at startup, and expired approvals are transitioned automatically.
- **Database Backup Resilience:** Corrupt or truncated `onyx-db.json` files now automatically recover from `.bak` without overwriting the intact backup copy, while quarantining damaged files to `.corrupt`.
- **Hardened Security Boundaries:** Added `will-navigate` navigation guards to every Electron `BrowserWindow`, strict Zod validation for IPC settings/attachment payloads, HTTPS/HTTP scheme validation on Whisper STT endpoints, strict `.zip` export validation, and decompression/size limits on PDF, DOCX, and workspace reads.
- **Performance & Memory Fixes:** Fixed Three.js articulated eye GPU resource disposal on `DesktopFace` unmount, coalesced event-driven state refreshes, reduced off-tab background telemetry polling, and eliminated 60fps IPC spamming & stale settings state on voice barge-in.
- **UI & Versioning Polish:** Fixed escaped `&amp;` characters in Agent Center and Tool Ecosystem headers and unified all core module registrations under `1.0.0-beta.1`.

---

## Verification Summary
- `79/79` Desktop automated tests across 16 test suites passed.
- `9/9` Website tests across 3 suites passed (`website-separation`, `releases`, `routing`).
- `0` known dependency vulnerabilities (`bun audit`).
- Renderer production scan confirmed `0` Node/Electron API leaks across 33 output JS bundles.

Please review `ONYX_BETA1_KNOWN_LIMITATIONS.md` for full disclosure of platform constraints (unsigned installers by default, OS-scoped voice support, and intentionally bounded computer automation).
