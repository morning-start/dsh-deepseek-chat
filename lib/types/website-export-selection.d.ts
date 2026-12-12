/**
 * Turn picking for export. Like the download bridge, this runs only inside the
 * approved guest: it adds a plugin-owned overlay next to each rendered user turn
 * (never a node inside the site's React subtree), and speaks to the host through
 * one fixed console marker. The overlay is disposable and carries no site data.
 */
export declare const WEBSITE_EXPORT_SELECTION_CHANNEL = "dsh-chat-export-selection:";
export type WebsiteExportSelectionMessage = {
    readonly action: 'export';
    readonly format: 'markdown' | 'json';
} | {
    readonly action: 'cancel';
};
/** Only the plugin's own fixed marker converts; page text can never reach this. */
export declare function parseWebsiteExportSelectionMessage(value: unknown): WebsiteExportSelectionMessage | null;
/**
 * Installs, queries or removes the turn-selection overlay. Returns the selected
 * turn keys (empty array when nothing is installed) so the host can gate on it.
 */
export declare function manageWebsiteExportSelection(doc: Document, origin: string, action: string, language: string): unknown;
export declare function websiteExportSelectionScript(action: 'install' | 'dispose' | 'state', language?: string | null): string;
export interface WebsiteExportSelectionState {
    readonly ok: boolean;
    readonly visible: number;
    readonly selected: readonly string[];
}
/** Guest output is untrusted: only bounded boolean/count/key shapes convert. */
export declare function parseWebsiteExportSelection(value: unknown): WebsiteExportSelectionState | null;
