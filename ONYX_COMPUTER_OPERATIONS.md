# ONYX Computer Operations Architecture (Alpha 8)

## Overview

`ComputerEngine` (`desktop/src/services/computer/computer-engine.ts`) provides ONYX with controlled desktop visibility, folder operations, application discovery/launching, and web inspection behind explicit safety modes and folder sandboxing.

## Components

- **`ComputerEngine`** (`desktop/src/services/computer/computer-engine.ts`)
  - Synchronization with `PermissionManager`: reading or mutating `approvedDirectories` stays synchronized between `computerPermission` and `agentPermissions`.
  - **Safety Modes**:
    - `observe` (default): permits read-only discovery, environment snapshots, and `dryRun: true` previews; blocks file moves/mutations and app launches.
    - `assist`: permits approved directory actions (e.g., `organizeDirectoryByExtension`) and allowlisted application launches with explicit approval gates.
    - `execute`: reserved for autonomous pre-authorized workflow execution, still bounded by approved directories, SSRF validation, and app allowlists.
- **`ApplicationManager`** (`desktop/src/services/computer/application-manager.ts`)
  - Performs platform-specific discovery of installed applications without invoking arbitrary shell strings (`execFile` / safe path checks).
  - Enforces a per-application `approved` allowlist plus mode and `allowApplicationLaunch` capability flags before spawning any executable.
- **Pluggable Adapters** (`desktop/src/services/computer/adapters.ts`)
  - `ElectronDesktopAdapter`: provides display enumeration and screen capture bridges injected by Electron main (`desktop/src/main/index.ts`).
  - `OsAccessibilityAdapter`: reports platform accessibility bridge support cleanly with honest unsupported status where an OS native automation binary is absent.
  - `BrowserAutomationAdapter`: fetches external HTTP/HTTPS pages for inspection after passing `validateExternalBrowserUrl` (blocks loopback, link-local metadata `169.254.169.254`, private CIDRs, and `file:`/`javascript:`/`data:` protocols) and wraps extracted content in untrusted-content delimiters.

## Security & UI Surface

- Managed through `ComputerControlView` (`desktop/src/renderer/views/ComputerControlView.tsx`), exposing mode toggles, capability checkboxes, discovered applications allowlist switches, safe directory organizer dry-run/apply controls, and SSRF-checked URL inspection.
- Tested in `desktop/tests/alpha8-computer-vision.test.ts`.
