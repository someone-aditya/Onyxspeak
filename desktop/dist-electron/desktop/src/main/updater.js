"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UpdateManager = void 0;
const REPO = "someone-aditya/Onyxspeak";
class UpdateManager {
    state;
    constructor(currentVersion) {
        this.state = {
            currentVersion,
            latestVersion: null,
            status: "idle",
            releaseNotes: null,
            releaseUrl: null,
            downloadProgress: 0,
            error: null,
        };
    }
    getState() {
        return { ...this.state };
    }
    async checkForUpdates(channel) {
        this.state = { ...this.state, status: "checking", error: null };
        try {
            const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=15`, {
                headers: { Accept: "application/vnd.github+json" },
                signal: AbortSignal.timeout(5000),
            });
            if (!res.ok) {
                throw new Error(`GitHub Releases returned HTTP ${res.status}`);
            }
            const raw = (await res.json());
            const published = raw.filter((r) => !r.draft && (channel === "beta" || !r.prerelease));
            const latest = published[0];
            if (!latest?.tag_name) {
                this.state = {
                    ...this.state,
                    latestVersion: null,
                    status: "up-to-date",
                    releaseNotes: "No published installers found on GitHub Releases yet.",
                    releaseUrl: `https://github.com/${REPO}/releases`,
                };
                return this.getState();
            }
            const cleanTag = latest.tag_name.replace(/^v/, "");
            const isNewer = cleanTag !== this.state.currentVersion;
            this.state = {
                ...this.state,
                latestVersion: cleanTag,
                status: isNewer ? "available" : "up-to-date",
                releaseNotes: latest.body?.trim() || "No release notes provided.",
                releaseUrl: latest.html_url ?? `https://github.com/${REPO}/releases`,
            };
            return this.getState();
        }
        catch (err) {
            this.state = {
                ...this.state,
                status: "error",
                error: err instanceof Error ? err.message : "Failed to check GitHub Releases.",
            };
            return this.getState();
        }
    }
}
exports.UpdateManager = UpdateManager;
