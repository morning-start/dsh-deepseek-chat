/**
 * Conversation export: the only path that reads message text. It runs only for
 * an explicit user export gesture, only inside the approved guest, and returns
 * one bounded text payload that the Client hands to the official file saver; the
 * text never enters a view snapshot, a log or a persistent store.
 *
 * The guest half is serialized with `Function#toString`, so every helper it needs
 * lives inside the function itself.
 */
export declare const WEBSITE_EXPORT_MAX_BYTES: number;
export declare const WEBSITE_EXPORT_MAX_TURNS = 400;
export declare const WEBSITE_EXPORT_BUDGET_MS = 12000;
export type WebsiteExportFormat = 'markdown' | 'json';
export type WebsiteExportReason = 'loading' | 'structure' | 'no-messages' | 'busy' | 'too-large' | 'unstable' | 'timeout' | 'empty-selection';
export type WebsiteExport = {
    readonly kind: 'file';
    readonly format: WebsiteExportFormat;
    readonly text: string;
    readonly turns: number;
    /** Only present when the export asked for reasoning. */
    readonly features?: {
        readonly reasoning: 'included' | 'none';
    };
} | {
    readonly kind: 'failed';
    readonly reason: WebsiteExportReason;
    readonly detail?: string;
};
/** Only the three fields the official saver needs; nothing else leaves this module. */
export interface WebsiteExportFile {
    readonly name: string;
    readonly mediaType: string;
    readonly text: string;
}
export declare function utf8Length(text: string): number;
/** Treat guest output as untrusted: only a bounded, well-formed payload converts. */
export declare function parseWebsiteExport(value: unknown): WebsiteExport | null;
/** A save-ready file name; the conversation title is the only user text involved. */
export declare function sanitizeWebsiteExportName(title: string | null | undefined, format: WebsiteExportFormat, at?: Date): string;
export declare function websiteExportFile(result: WebsiteExport, title: string | null | undefined, at?: Date): WebsiteExportFile | null;
/** Re-check everything the host produced before bytes reach the native saver. */
export declare function parseWebsiteExportFile(value: unknown): WebsiteExportFile | null;
/**
 * Runs entirely in our guest. Recognition is strict: two stable public class
 * hooks decide the role of a message, the virtual list is walked to its ends,
 * and any ambiguity fails closed instead of guessing a transcript.
 */
export declare function collectWebsiteExport(doc: Document, origin: string, format: string, title: string, maxBytes: number, maxTurns: number, budgetMs: number, selectionOnly: boolean, reasoning: boolean, normalizeMarkdown?: (markdown: string) => string, normalizeCitation?: (label: string) => string): Promise<unknown>;
export declare function websiteExportScript(format: WebsiteExportFormat, title: string, maxBytes?: number, maxTurns?: number, budgetMs?: number, selectionOnly?: boolean, reasoning?: boolean): string;
