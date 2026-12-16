# ONYX Upgrade Guide (`Alpha` -> `1.0.0-beta.1`)

## 1. Compatibility & User Data Preservation

ONYX Beta 1 (`1.0.0-beta.1`) uses schema version `v6` (`LATEST_DB_VERSION = 6`) and includes automatic forward migration from Alpha schema versions `v1` through `v6`.

Upgrading from any Alpha release (`1.0.0-alpha.1` through `1.0.0-alpha.4` / Alpha 5–10 builds) preserves:
- Conversations, attachments metadata, and trash history
- Categorized persistent memories and approval history
- Knowledge Library documents, collections, and indexed chunks
- Encrypted provider API keys in `vault.enc` (OS `safeStorage`)
- Creator Studio projects, Research projects, Workflows, Workspaces, and Preferences

---

## 2. Recommended Upgrade Steps

1. **Close ONYX Desktop completely** (including the system tray icon via **Exit ONYX** if running in background mode).
2. *(Optional Safety Backup)* Open **Settings -> Data & Backup -> Export Backup** prior to installing, or copy your Electron `userData` folder:
   - **Windows:** `%APPDATA%\ONYX`
   - **macOS:** `~/Library/Application Support/ONYX`
3. Download and run the **ONYX `1.0.0-beta.1`** installer over your existing installation (the Windows NSIS installer preserves user data directories cleanly: `deleteAppDataOnUninstall: false`).
4. Launch ONYX Desktop:
   - Migrations run automatically at boot.
   - Any agent, workflow, research job, or legacy task that was active when the prior version closed is reconciled automatically into `failed` with a clear restart notice rather than hanging in a `"running"` state.
5. Open **System Health & Diagnostics** (`Health Center`) to verify database readiness, vault encryption status, provider configuration, and hardware profile.

---

## 3. Troubleshooting Upgrade Recovery

- If `onyx-db.json` was damaged during an unexpected crash prior to upgrading, Beta 1 automatically restores your data from `onyx-db.json.bak` and saves the unreadable file to `onyx-db.json.corrupt` for inspection.
- If a pre-upgrade task remains in `waiting-approval` and you click **Approve** after restarting into Beta 1, ONYX records the decision and marks that stale execution `failed` so you can cleanly re-run it under the live runtime.
