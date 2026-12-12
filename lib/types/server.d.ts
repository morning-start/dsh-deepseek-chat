import { Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { AuthorizationAuthority } from './authorization.js';
import type { AuthorizationState, DshChatClientMetadata, ExportTargets, ExportWorkspaceRequest, ExportWorkspaceResult, WebsiteSession } from './protocol.js';
/** Independent CHAT website session service scoped to the current DSH profile. */
export declare class DshChatController extends TypertRemoteService {
    static inject: string[];
    readonly authority: AuthorizationAuthority;
    private readonly websiteSessions;
    private legacyAccount;
    /** Kept only to read the optional workspace registry lazily. */
    private readonly host;
    constructor(ctx: Context);
    private legacyAccountId;
    authorization(metadata: DshChatClientMetadata, signal: AbortSignal): Promise<AuthorizationState>;
    watchAuthorization(metadata: DshChatClientMetadata, signal: AbortSignal): AsyncIterable<AuthorizationState>;
    private websiteFence;
    loadWebsiteSession(metadata: DshChatClientMetadata, epoch: string, signal: AbortSignal): Promise<WebsiteSession | null>;
    saveWebsiteSession(metadata: DshChatClientMetadata, epoch: string, session: WebsiteSession, signal: AbortSignal): Promise<boolean>;
    clearWebsiteSession(metadata: DshChatClientMetadata, epoch: string, signal: AbortSignal): Promise<boolean>;
    /** Optional public service; absent on hosts that do not expose workspaces. */
    private workspaceRegistry;
    /**
     * Landing targets for «export to workspace». Only ids and titles cross to the
     * renderer; absolute workspace paths stay on the Host.
     */
    exportTargets(metadata: DshChatClientMetadata, signal: AbortSignal): Promise<ExportTargets>;
    /**
     * Write one exported conversation into the chosen workspace, under the plugin's
     * own folder. The path is derived from the registry (never from the renderer)
     * and the file name is re-validated here before anything is written.
     */
    exportChatToWorkspace(metadata: DshChatClientMetadata, request: ExportWorkspaceRequest, signal: AbortSignal): Promise<ExportWorkspaceResult>;
}
declare module '@deepseek-ai/cordis' {
    interface Context {
        dshDeepseekChat: DshChatController;
    }
}
