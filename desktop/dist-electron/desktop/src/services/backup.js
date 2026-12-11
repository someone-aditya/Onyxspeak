"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BackupService = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
class BackupService {
    db;
    constructor(db) {
        this.db = db;
    }
    listBackups() {
        if (!node_fs_1.default.existsSync(this.db.backupDir))
            return [];
        return node_fs_1.default
            .readdirSync(this.db.backupDir)
            .filter((f) => f.endsWith(".json"))
            .map((fileName) => {
            const filePath = node_path_1.default.join(this.db.backupDir, fileName);
            const stat = node_fs_1.default.statSync(filePath);
            return {
                fileName,
                filePath,
                createdAt: stat.mtime.toISOString(),
                sizeBytes: stat.size,
            };
        })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    createBackup(label = "manual") {
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        const safeLabel = label.replace(/[^a-z0-9-_]/gi, "-").slice(0, 32) || "backup";
        const fileName = `onyx-backup-${safeLabel}-${stamp}.json`;
        const filePath = node_path_1.default.join(this.db.backupDir, fileName);
        const snap = this.db.getSnapshot();
        // Never include API keys (keys live in OS-encrypted secrets.vault.json separately)
        node_fs_1.default.writeFileSync(filePath, JSON.stringify(snap, null, 2), "utf-8");
        const stat = node_fs_1.default.statSync(filePath);
        this.db.appendAudit({
            actor: "BackupService",
            action: "create_backup",
            target: fileName,
            approved: true,
            result: "success",
        });
        return {
            fileName,
            filePath,
            createdAt: stat.mtime.toISOString(),
            sizeBytes: stat.size,
        };
    }
    restoreBackup(filePath) {
        const raw = node_fs_1.default.readFileSync(filePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || typeof parsed.version !== "number") {
            throw new Error("Invalid ONYX backup file format.");
        }
        this.db.replaceAllForRestore(parsed);
        this.db.appendAudit({
            actor: "BackupService",
            action: "restore_backup",
            target: node_path_1.default.basename(filePath),
            approved: true,
            result: "success",
        });
    }
}
exports.BackupService = BackupService;
