import * as z from 'zod/mini';
import type { InvocationDescriptor, RemoteResult, RemoteStreamHandle, TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol';
import type { TypertContribution } from '@deepseek-ai/dsh-typert-registry';
/** Credential-free identity of the UI using the plugin's own Host bridge. */
export interface DshChatClientMetadata {
    version: string;
    locale: string;
    timezoneOffsetSeconds: number;
}
/** Host lifetime and profile scope; website login is observed separately in our guest. */
export interface AuthorizationState {
    status: 'pending' | 'authorized' | 'unauthorized' | 'unavailable';
    accountId: string | null;
    /** Host-issued generation fence; it is an identifier, never an account credential. */
    epoch: string;
    error: string | null;
}
/** The website's own login result, transported only by the internal CHAT Client bridge. */
export interface WebsiteSession {
    token: string;
    userId: string;
    deviceId: string;
}
export declare const WEBSITE_SESSION_ORIGIN: "https://chat.deepseek.com";
export declare const authorizationEpochSchema: z.ZodMiniString<string>;
export declare const clientMetadataSchema: z.ZodMiniObject<{
    version: z.ZodMiniString<string>;
    locale: z.ZodMiniString<string>;
    timezoneOffsetSeconds: z.ZodMiniNumber<number>;
}, z.core.$strict>;
export declare const authorizationSchema: z.ZodMiniObject<{
    status: z.ZodMiniEnum<{
        pending: "pending";
        authorized: "authorized";
        unauthorized: "unauthorized";
        unavailable: "unavailable";
    }>;
    accountId: z.ZodMiniNullable<z.ZodMiniString<string>>;
    epoch: z.ZodMiniString<string>;
    error: z.ZodMiniNullable<z.ZodMiniString<string>>;
}, z.core.$strict>;
export declare const websiteSessionSchema: z.ZodMiniObject<{
    token: z.ZodMiniString<string>;
    userId: z.ZodMiniString<string>;
    deviceId: z.ZodMiniUUID;
}, z.core.$strict>;
/** Workspace targets carry titles only; absolute paths never reach the renderer. */
export declare const exportTargetsSchema: z.ZodMiniObject<{
    workspaces: z.ZodMiniArray<z.ZodMiniObject<{
        id: z.ZodMiniString<string>;
        title: z.ZodMiniString<string>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const exportWorkspaceRequestSchema: z.ZodMiniObject<{
    workspaceId: z.ZodMiniString<string>;
    name: z.ZodMiniString<string>;
    text: z.ZodMiniString<string>;
}, z.core.$strict>;
export declare const exportWorkspaceResultSchema: z.ZodMiniObject<{
    ok: z.ZodMiniBoolean<boolean>;
    error: z.ZodMiniNullable<z.ZodMiniEnum<{
        unsupported: "unsupported";
        ambiguous: "ambiguous";
        invalid: "invalid";
        "write-failed": "write-failed";
    }>>;
}, z.core.$strict>;
export interface ExportTargets {
    readonly workspaces: readonly {
        readonly id: string;
        readonly title: string;
    }[];
}
export interface ExportWorkspaceRequest {
    readonly workspaceId: string;
    readonly name: string;
    readonly text: string;
}
export interface ExportWorkspaceResult {
    readonly ok: boolean;
    readonly error: 'unsupported' | 'ambiguous' | 'invalid' | 'write-failed' | null;
}
/** Explicit strict descriptors use the public registry; no source-mode method discovery. */
export declare const DSH_CHAT_DESCRIPTORS: readonly InvocationDescriptor[];
export declare const DSH_CHAT_REMOTE_CONTRIBUTION: TypertRemoteContribution;
export declare const DSH_CHAT_HOST_CONTRIBUTION: TypertContribution;
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface TypertRemoteMap {
        'dshDeepseekChat/authorization': (metadata: DshChatClientMetadata, signal?: AbortSignal) => Promise<RemoteResult<AuthorizationState>>;
        'dshDeepseekChat/watchAuthorization': (metadata: DshChatClientMetadata, signal?: AbortSignal) => RemoteStreamHandle<AuthorizationState, never>;
        'dshDeepseekChat/loadWebsiteSession': (metadata: DshChatClientMetadata, epoch: string, signal?: AbortSignal) => Promise<RemoteResult<WebsiteSession | null>>;
        'dshDeepseekChat/saveWebsiteSession': (metadata: DshChatClientMetadata, epoch: string, session: WebsiteSession, signal?: AbortSignal) => Promise<RemoteResult<boolean>>;
        'dshDeepseekChat/clearWebsiteSession': (metadata: DshChatClientMetadata, epoch: string, signal?: AbortSignal) => Promise<RemoteResult<boolean>>;
        'dshDeepseekChat/exportTargets': (metadata: DshChatClientMetadata, signal?: AbortSignal) => Promise<RemoteResult<ExportTargets>>;
        'dshDeepseekChat/exportChatToWorkspace': (metadata: DshChatClientMetadata, request: ExportWorkspaceRequest, signal?: AbortSignal) => Promise<RemoteResult<ExportWorkspaceResult>>;
    }
    interface TypertRemoteNamespaceMap {
        dshDeepseekChat: import('@deepseek-ai/dsh-typert-protocol').TypertRemoteNamespace<'dshDeepseekChat'>;
    }
}
