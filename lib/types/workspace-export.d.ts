/**
 * Host-side landing rules for «export to workspace». Pure path work only, so the
 * risky part (writing inside a user directory) is decided and testable before a
 * single byte is written.
 */
/** Everything this plugin writes lives under one owned folder per workspace. */
export declare const WORKSPACE_EXPORT_ROOT = ".dsh-chat";
export declare const WORKSPACE_EXPORT_SUBDIR = "exports";
/** A save-ready base name produced by the Client; never a path. */
export declare function validWorkspaceExportName(name: unknown): name is string;
/** UTF-8 byte length without TextEncoder (Host and guest share this rule). */
export declare function exportByteLength(text: string): number;
/** Whether the exported text may be written at all. */
export declare function validWorkspaceExportText(text: unknown): text is string;
/**
 * Absolute file path for one export, or null when the workspace path is not a
 * real directory location or the name would escape the owned folder.
 */
export declare function workspaceExportPath(workspacePath: unknown, name: unknown): string | null;
/** The directory an export lands in; also exposed for the ownership marker. */
export declare function workspaceExportDirectory(workspacePath: string): string;
/** Keep the owned folder out of any repository the workspace belongs to. */
export declare function workspaceExportIgnoreFile(workspacePath: string): string;
