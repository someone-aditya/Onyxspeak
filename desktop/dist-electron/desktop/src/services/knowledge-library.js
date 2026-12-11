"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.KnowledgeLibraryService = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
function extractPdfPrintableText(buffer) {
    // Lightweight pure-JS text stream extraction for uncompressed PDF text operators;
    // reports clearly if the PDF uses compressed streams or scanned images.
    const latin = buffer.toString("latin1");
    const matches = latin.match(/\(([^()]{2,200})\)\s*Tj/g) ?? [];
    const extracted = matches
        .map((m) => m
        .replace(/^\(/, "")
        .replace(/\)\s*Tj$/, "")
        .replace(/\\([()\\])/g, "$1"))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
    if (extracted.length > 20)
        return extracted;
    return "[PDF imported: compressed or image-based PDF detected. Plaintext extraction requires text-layer PDFs or external OCR.]";
}
class KnowledgeLibraryService {
    db;
    providers;
    constructor(db, providers) {
        this.db = db;
        this.providers = providers;
    }
    list() {
        return this.db.getSnapshot().knowledge;
    }
    importFromFile(filePath, folder = "General") {
        const stat = node_fs_1.default.statSync(filePath);
        const ext = node_path_1.default.extname(filePath).toLowerCase();
        const rawBuf = node_fs_1.default.readFileSync(filePath);
        const content = ext === ".pdf" ? extractPdfPrintableText(rawBuf) : rawBuf.toString("utf-8");
        const doc = {
            id: node_crypto_1.default.randomUUID(),
            title: node_path_1.default.basename(filePath),
            folder: folder.trim() || "General",
            sourcePath: filePath,
            fileType: ext.replace(/^\./, "") || "txt",
            sizeBytes: stat.size,
            content,
            summary: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };
        this.db.update((draft) => {
            draft.knowledge.unshift(doc);
        });
        this.db.appendAudit({
            actor: "KnowledgeLibrary",
            action: "import_file",
            target: filePath,
            approved: true,
            result: "success",
        });
        return doc;
    }
    createNote(title, content, folder = "Notes") {
        const doc = {
            id: node_crypto_1.default.randomUUID(),
            title: title.trim() || "Untitled Note",
            folder: folder.trim() || "Notes",
            sourcePath: null,
            fileType: "md",
            sizeBytes: Buffer.byteLength(content, "utf-8"),
            content,
            summary: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };
        this.db.update((draft) => {
            draft.knowledge.unshift(doc);
        });
        return doc;
    }
    rename(id, title, folder) {
        this.db.update((draft) => {
            const target = draft.knowledge.find((d) => d.id === id);
            if (!target)
                return;
            target.title = title.trim() || target.title;
            if (folder !== undefined)
                target.folder = folder.trim() || target.folder;
            target.updatedAt = new Date().toISOString();
        });
    }
    delete(id) {
        this.db.update((draft) => {
            draft.knowledge = draft.knowledge.filter((d) => d.id !== id);
        });
    }
    search(query, limit = 8) {
        const q = query.trim().toLowerCase();
        const docs = this.db.getSnapshot().knowledge;
        if (!q)
            return docs.slice(0, limit);
        const terms = q.split(/\s+/).filter(Boolean);
        return docs
            .map((doc) => {
            const hay = `${doc.title}\n${doc.folder}\n${doc.content}`.toLowerCase();
            let score = 0;
            for (const t of terms) {
                if (doc.title.toLowerCase().includes(t))
                    score += 5;
                if (hay.includes(t))
                    score += 2;
            }
            return { doc, score };
        })
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, limit)
            .map((x) => x.doc);
    }
    exportToFile(id, destinationPath) {
        const doc = this.db.getSnapshot().knowledge.find((d) => d.id === id);
        if (!doc)
            throw new Error("Document not found.");
        node_fs_1.default.writeFileSync(destinationPath, doc.content, "utf-8");
    }
    async summarize(id) {
        const doc = this.db.getSnapshot().knowledge.find((d) => d.id === id);
        if (!doc)
            throw new Error("Document not found.");
        const snippet = doc.content.slice(0, 12000);
        const res = await this.providers.executeChat({
            messages: [
                {
                    role: "system",
                    content: "Summarize the provided local document clearly with key takeaways and action items.",
                },
                {
                    role: "user",
                    content: `Title: ${doc.title}\n\n${snippet}`,
                },
            ],
            onToken: () => { },
        });
        let updatedDoc = doc;
        this.db.update((draft) => {
            const target = draft.knowledge.find((d) => d.id === id);
            if (target) {
                target.summary = res.fullText;
                target.updatedAt = new Date().toISOString();
                updatedDoc = { ...target };
            }
        });
        return updatedDoc;
    }
}
exports.KnowledgeLibraryService = KnowledgeLibraryService;
