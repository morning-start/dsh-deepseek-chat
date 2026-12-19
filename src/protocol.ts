import * as z from 'zod/mini'
import type {
  InvocationDescriptor, RemoteResult, RemoteStreamHandle, TypertRemoteContribution,
} from '@deepseek-ai/dsh-typert-protocol'
import type { TypertContribution } from '@deepseek-ai/dsh-typert-registry'

/** Credential-free identity of the UI using the plugin's own Host bridge. */
export interface DshChatClientMetadata {
  version: string
  locale: string
  timezoneOffsetSeconds: number
}

/** Host lifetime and profile scope; website login is observed separately in our guest. */
export interface AuthorizationState {
  status: 'pending' | 'authorized' | 'unauthorized' | 'unavailable'
  accountId: string | null
  /** Host-issued generation fence; it is an identifier, never an account credential. */
  epoch: string
  error: string | null
}

/** The website's own login result, transported only by the internal CHAT Client bridge. */
export interface WebsiteSession {
  token: string
  userId: string
  deviceId: string
}

export const WEBSITE_SESSION_ORIGIN = 'https://chat.deepseek.com' as const
/** zod/mini keeps the wire contract identical while bundling ~12x smaller than zod. */
const identifier = z.string().check(z.minLength(1), z.maxLength(512))
export const authorizationEpochSchema = identifier
export const clientMetadataSchema = z.strictObject({
  version: z.string().check(z.minLength(1), z.maxLength(100)),
  locale: z.string().check(z.minLength(1), z.maxLength(100)),
  timezoneOffsetSeconds: z.number().check(z.int(), z.gte(-86_400), z.lte(86_400)),
}) satisfies z.ZodMiniType<DshChatClientMetadata>
export const authorizationSchema = z.strictObject({
  status: z.enum(['pending', 'authorized', 'unauthorized', 'unavailable']),
  accountId: z.nullable(identifier),
  epoch: authorizationEpochSchema,
  error: z.nullable(z.string().check(z.maxLength(100))),
}) satisfies z.ZodMiniType<AuthorizationState>
export const websiteSessionSchema = z.strictObject({
  token: z.string().check(z.minLength(1), z.maxLength(16_384)),
  userId: identifier,
  deviceId: z.uuid(),
}) satisfies z.ZodMiniType<WebsiteSession>

/** Workspace targets carry titles only; absolute paths never reach the renderer. */
export const exportTargetsSchema = z.strictObject({
  workspaces: z.array(z.strictObject({
    id: z.string().check(z.minLength(1), z.maxLength(200)),
    title: z.string().check(z.maxLength(300)),
  })).check(z.maxLength(100)),
}) satisfies z.ZodMiniType<ExportTargets>
export const exportWorkspaceRequestSchema = z.strictObject({
  workspaceId: z.string().check(z.minLength(1), z.maxLength(200)),
  /** Save-ready base name produced by the Client; re-validated on the Host. */
  name: z.string().check(z.minLength(1), z.maxLength(200)),
  text: z.string().check(z.minLength(1)),
}) satisfies z.ZodMiniType<ExportWorkspaceRequest>
export const exportWorkspaceResultSchema = z.strictObject({
  ok: z.boolean(),
  error: z.nullable(z.enum(['unsupported', 'ambiguous', 'invalid', 'write-failed'])),
}) satisfies z.ZodMiniType<ExportWorkspaceResult>

export interface ExportTargets { readonly workspaces: readonly { readonly id: string; readonly title: string }[] }
export interface ExportWorkspaceRequest { readonly workspaceId: string; readonly name: string; readonly text: string }
export interface ExportWorkspaceResult { readonly ok: boolean; readonly error: 'unsupported' | 'ambiguous' | 'invalid' | 'write-failed' | null }

const strict = (name: string, schema: z.ZodMiniType) => ({
  mode: 'strict' as const, typeSymbol: `dsh-deepseek-chat#${name}`, create: () => schema,
})
const metadataParameter = {
  name: 'metadata', wire: 'metadata', source: 'json' as const,
  codec: strict('DshChatClientMetadata', clientMetadataSchema),
}
const epochParameter = {
  name: 'epoch', wire: 'epoch', source: 'json' as const,
  codec: strict('AuthorizationEpoch', authorizationEpochSchema),
}
const descriptor = (method: string, stream = false): InvocationDescriptor => ({
  id: `dsh-deepseek-chat#dshDeepseekChat/${method}`, service: 'dshDeepseekChat', namespace: 'dshDeepseekChat', method,
  invocation: { kind: 'direct' }, parameters: [metadataParameter],
  cancellation: { parameter: 'signal' }, result: strict('AuthorizationState', authorizationSchema),
  ...(stream ? { mode: 'stream' as const } : {}),
})
const websiteDescriptor = (method: string, save = false): InvocationDescriptor => ({
  id: `dsh-deepseek-chat#dshDeepseekChat/${method}`, service: 'dshDeepseekChat', namespace: 'dshDeepseekChat', method,
  invocation: { kind: 'direct' },
  parameters: [metadataParameter, epochParameter, ...(save ? [{
    name: 'session', wire: 'session', source: 'json' as const,
    codec: strict('WebsiteSession', websiteSessionSchema),
  }] : [])],
  cancellation: { parameter: 'signal' },
  result: method === 'loadWebsiteSession'
    ? strict('OptionalWebsiteSession', z.nullable(websiteSessionSchema))
    : strict('WebsiteSessionOperationResult', z.boolean()),
})

/** Explicit strict descriptors use the public registry; no source-mode method discovery. */
export const DSH_CHAT_DESCRIPTORS: readonly InvocationDescriptor[] = [
  descriptor('authorization'), descriptor('watchAuthorization', true),
  websiteDescriptor('loadWebsiteSession'), websiteDescriptor('saveWebsiteSession', true),
  websiteDescriptor('clearWebsiteSession'),
  {
    id: 'dsh-deepseek-chat#dshDeepseekChat/exportTargets', service: 'dshDeepseekChat', namespace: 'dshDeepseekChat',
    method: 'exportTargets', invocation: { kind: 'direct' }, parameters: [metadataParameter],
    cancellation: { parameter: 'signal' },
    result: strict('DshChatExportTargets', exportTargetsSchema),
  },
  {
    id: 'dsh-deepseek-chat#dshDeepseekChat/exportChatToWorkspace', service: 'dshDeepseekChat', namespace: 'dshDeepseekChat',
    method: 'exportChatToWorkspace', invocation: { kind: 'direct' },
    parameters: [metadataParameter, {
      name: 'request', wire: 'request', source: 'json' as const,
      codec: strict('DshChatExportWorkspaceRequest', exportWorkspaceRequestSchema),
    }],
    cancellation: { parameter: 'signal' },
    result: strict('DshChatExportWorkspaceResult', exportWorkspaceResultSchema),
  },
]
export const DSH_CHAT_REMOTE_CONTRIBUTION: TypertRemoteContribution = {
  package: 'dsh-deepseek-chat', descriptors: DSH_CHAT_DESCRIPTORS,
}
export const DSH_CHAT_HOST_CONTRIBUTION: TypertContribution = {
  package: 'dsh-deepseek-chat', face: 'host', schemas: [],
  // Website credentials are never model-callable services or objects.
  model: { services: [], events: [], objects: [] }, invocations: DSH_CHAT_DESCRIPTORS,
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteMap {
    'dshDeepseekChat/authorization': (metadata: DshChatClientMetadata, signal?: AbortSignal) => Promise<RemoteResult<AuthorizationState>>
    'dshDeepseekChat/watchAuthorization': (metadata: DshChatClientMetadata, signal?: AbortSignal) => RemoteStreamHandle<AuthorizationState, never>
    'dshDeepseekChat/loadWebsiteSession': (metadata: DshChatClientMetadata, epoch: string, signal?: AbortSignal) => Promise<RemoteResult<WebsiteSession | null>>
    'dshDeepseekChat/saveWebsiteSession': (metadata: DshChatClientMetadata, epoch: string, session: WebsiteSession, signal?: AbortSignal) => Promise<RemoteResult<boolean>>
    'dshDeepseekChat/clearWebsiteSession': (metadata: DshChatClientMetadata, epoch: string, signal?: AbortSignal) => Promise<RemoteResult<boolean>>
    'dshDeepseekChat/exportTargets': (metadata: DshChatClientMetadata, signal?: AbortSignal) => Promise<RemoteResult<ExportTargets>>
    'dshDeepseekChat/exportChatToWorkspace': (metadata: DshChatClientMetadata, request: ExportWorkspaceRequest, signal?: AbortSignal) => Promise<RemoteResult<ExportWorkspaceResult>>
  }
  interface TypertRemoteNamespaceMap {
    dshDeepseekChat: import('@deepseek-ai/dsh-typert-protocol').TypertRemoteNamespace<'dshDeepseekChat'>
  }
}
