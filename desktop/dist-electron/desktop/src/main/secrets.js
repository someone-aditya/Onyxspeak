"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SecretVault = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
/**
 * Stores API keys encrypted via OS credential protection (Electron safeStorage:
 * Windows DPAPI / macOS Keychain). Never writes plaintext keys to disk and
 * never returns raw secrets back to the renderer process.
 */
class SecretVault {
    vaultPath;
    cryptoBackend;
    records = {};
    constructor(dataDir, cryptoBackend) {
        this.vaultPath = node_path_1.default.join(dataDir, "secrets.vault.json");
        this.cryptoBackend = cryptoBackend;
        node_fs_1.default.mkdirSync(dataDir, { recursive: true });
        this.load();
    }
    getStatus() {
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
    load() {
        if (!node_fs_1.default.existsSync(this.vaultPath)) {
            this.records = {};
            return;
        }
        try {
            const raw = node_fs_1.default.readFileSync(this.vaultPath, "utf-8");
            const parsed = JSON.parse(raw);
            this.records = parsed && typeof parsed === "object" ? parsed : {};
        }
        catch {
            this.records = {};
        }
    }
    save() {
        const tmp = `${this.vaultPath}.tmp`;
        node_fs_1.default.writeFileSync(tmp, JSON.stringify(this.records, null, 2), {
            encoding: "utf-8",
            mode: 0o600,
        });
        node_fs_1.default.renameSync(tmp, this.vaultPath);
    }
    hasKey(providerId) {
        return typeof this.records[providerId] === "string" && this.records[providerId].length > 0;
    }
    setKey(providerId, apiKey) {
        const trimmed = apiKey.trim();
        if (!trimmed) {
            return { ok: false, error: "API key cannot be empty." };
        }
        if (!this.cryptoBackend.isEncryptionAvailable()) {
            return {
                ok: false,
                error: "OS credential encryption (safeStorage) is unavailable in this environment. Refusing to store API key in plaintext.",
            };
        }
        const encrypted = this.cryptoBackend.encryptString(trimmed);
        this.records[providerId] = encrypted.toString("base64");
        this.save();
        return { ok: true };
    }
    getDecryptedKey(providerId) {
        const cipherB64 = this.records[providerId];
        if (!cipherB64)
            return null;
        if (!this.cryptoBackend.isEncryptionAvailable())
            return null;
        try {
            const buf = Buffer.from(cipherB64, "base64");
            return this.cryptoBackend.decryptString(buf);
        }
        catch {
            return null;
        }
    }
    deleteKey(providerId) {
        delete this.records[providerId];
        this.save();
    }
}
exports.SecretVault = SecretVault;
