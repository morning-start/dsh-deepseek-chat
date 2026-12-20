/**
 * Markdown the website hands us is not always valid Markdown: the model can
 * indent a whole answer by four spaces (which reads as a code block), leave a
 * fence open, or label citations `-1`. The export is a format conversion, so it
 * owns turning that text into a well-formed document.
 *
 * Kept free of DOM and module state: `websiteExportScript` serialises this
 * function with `toString()` and hands it to the guest, so it must not reference
 * anything outside its own body.
 */
export declare function normalizeExportMarkdown(markdown: string): string;
/** The website labels citations `-1`, `-2`; Markdown would read them as negatives. */
export declare function normalizeCitationLabel(text: string): string;
