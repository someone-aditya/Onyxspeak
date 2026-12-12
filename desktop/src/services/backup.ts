import fs from "node:fs";
import path from "node:path";
import type { LocalDatabase, OnyxDatabaseSchema } from "../database/store";

export interface BackupMetadata {
  fileName: string;
  filePath: string;
  createdAt: string;
  sizeBytes: number;
}

export class BackupService {
  private readonly db: LocalDatabase;

  constructor(db: LocalDatabase) {
    this.db = db;
  }

  listBackups(): BackupMetadata[] {
    if (!fs.existsSync(this.db.backupDir)) return [];
    return fs
      .readdirSync(this.db.backupDir)
      .filter((f) => f.endsWith(".json"))
      .map((fileName) => {
        const filePath = path.join(this.db.backupDir, fileName);
        const stat = fs.statSync(filePath);
        return {
          fileName,
          filePath,
          createdAt: stat.mtime.toISOString(),
          sizeBytes: stat.size,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  createBackup(label = "manual"): BackupMetadata {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const safeLabel = label.replace(/[^a-z0-9-_]/gi, "-").slice(0, 32) || "backup";
    const fileName = `onyx-backup-${safeLabel}-${stamp}.json`;
    const filePath = path.join(this.db.backupDir, fileName);
    const snap = this.db.getSnapshot();
    // Never include API keys (keys live in OS-encrypted secrets.vault.json separately)
    fs.writeFileSync(filePath, JSON.stringify(snap, null, 2), "utf-8");
    const stat = fs.statSync(filePath);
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

  restoreBackup(filePath: string): void {
    const allowedDir = path.resolve(this.db.backupDir);
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(allowedDir + path.sep) || !resolved.endsWith(".json")) {
      throw new Error("Invalid backup path: backups must reside inside the ONYX backups folder.");
    }
    const raw = fs.readFileSync(resolved, "utf-8");
    const parsed = JSON.parse(raw) as OnyxDatabaseSchema;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.version !== "number" ||
      !Array.isArray(parsed.conversations) ||
      !parsed.settings ||
      typeof parsed.settings !== "object"
    ) {
      throw new Error("Invalid ONYX backup file format.");
    }
    this.db.replaceAllForRestore(parsed);
    this.db.appendAudit({
      actor: "BackupService",
      action: "restore_backup",
      target: path.basename(resolved),
      approved: true,
      result: "success",
    });
  }
}
