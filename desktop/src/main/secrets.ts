import fs from "node:fs";
import path from "node:path";
import type { ProviderId } from "../../../shared/types";

export type SecretKeyId = ProviderId | "stt_openai" | "stt_gemini";

export interface EncryptionBackend {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export interface SecretVaultStatus {
  encryptionAvailable: boolean;
  backendName: string;
}

/**
 * Stores API keys encrypted via OS credential protection (Electron safeStorage:
 * Windows DPAPI / macOS Keychain). Never writes plaintext keys to disk and
 * never returns raw secrets back to the renderer process.
 */
export class SecretVault {
  private readonly vaultPath: string;
  private readonly cryptoBackend: EncryptionBackend;
  private records: Partial<Record<SecretKeyId, string>> = {};

  constructor(dataDir: string, cryptoBackend: EncryptionBackend) {
    this.vaultPath = path.join(dataDir, "secrets.vault.json");
    this.cryptoBackend = cryptoBackend;
    fs.mkdirSync(dataDir, { recursive: true });
    this.load();
  }

  getStatus(): SecretVaultStatus {
    const available = this.cryptoBackend.isEncryptionAvailable();
    return {
      encryptionAvailable: available,
      backendName: available
        ? process.platform === "win32"
          ? "Windows DPAPI (Electron safeStorage)"
          : process.platform === "darwin"
            ? "macOS Keychain (Electron safeStorage)"
            : "OS Keyring (Electron safeStorage)"
        : "Unavailable (OS keyring not active in this environment)",
    };
  }

  private load(): void {
    if (!fs.existsSync(this.vaultPath)) {
      this.records = {};
      return;
    }
    try {
      const raw = fs.readFileSync(this.vaultPath, "utf-8");
      const parsed = JSON.parse(raw) as Partial<Record<SecretKeyId, string>>;
      this.records = parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      this.records = {};
    }
  }

  private save(): void {
    const tmp = `${this.vaultPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.records, null, 2), {
      encoding: "utf-8",
      mode: 0o600,
    });
    fs.renameSync(tmp, this.vaultPath);
  }

  hasKey(providerId: SecretKeyId): boolean {
    return typeof this.records[providerId] === "string" && this.records[providerId]!.length > 0;
  }

  setKey(providerId: SecretKeyId, apiKey: string): { ok: boolean; error?: string } {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      return { ok: false, error: "API key cannot be empty." };
    }
    if (!this.cryptoBackend.isEncryptionAvailable()) {
      return {
        ok: false,
        error:
          "OS credential encryption (safeStorage) is unavailable in this environment. Refusing to store API key in plaintext.",
      };
    }
    const encrypted = this.cryptoBackend.encryptString(trimmed);
    this.records[providerId] = encrypted.toString("base64");
    this.save();
    return { ok: true };
  }

  getDecryptedKey(providerId: SecretKeyId): string | null {
    const cipherB64 = this.records[providerId];
    if (!cipherB64) return null;
    if (!this.cryptoBackend.isEncryptionAvailable()) return null;
    try {
      const buf = Buffer.from(cipherB64, "base64");
      return this.cryptoBackend.decryptString(buf);
    } catch {
      return null;
    }
  }

  deleteKey(providerId: SecretKeyId): void {
    delete this.records[providerId];
    this.save();
  }
}
