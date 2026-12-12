import { Context } from '@deepseek-ai/cordis'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, extname, isAbsolute, join, resolve } from 'node:path'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-deepseek-account'
import type {} from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-typert-registry'
import {
  AuthorizationAuthority, PROFILE_CONTEXT_UNAVAILABLE, WEBSITE_PROFILE_PREFIX, type AccountReader,
} from './authorization.js'
import {
  DSH_CHAT_HOST_CONTRIBUTION, authorizationEpochSchema, clientMetadataSchema, exportWorkspaceRequestSchema,
  websiteSessionSchema,
} from './protocol.js'
import type {
  AuthorizationState, DshChatClientMetadata, ExportTargets, ExportWorkspaceRequest, ExportWorkspaceResult, WebsiteSession,
} from './protocol.js'
import {
  validWorkspaceExportText, workspaceExportIgnoreFile, workspaceExportPath,
} from './workspace-export.js'

/** The one workspace-registry shape this plugin needs; nothing else is touched. */
interface WorkspaceEntry { readonly id: string; readonly path: string; readonly title: string }
interface WorkspaceRegistryLike { list(): readonly WorkspaceEntry[] }
import { WebsiteSessionStore, type WebsiteSessionFence } from './website-session-store.js'

/** Independent CHAT website session service scoped to the current DSH profile. */
export class DshChatController extends TypertRemoteService {
  static inject = ['credentials', 'typert']
  readonly authority: AuthorizationAuthority
  private readonly websiteSessions: WebsiteSessionStore
  private legacyAccount: AccountReader | undefined
  /** Kept only to read the optional workspace registry lazily. */
  private readonly host: Context
  constructor(ctx: Context) {
    super(ctx, 'dshDeepseekChat')
    this.host = ctx
    // Public launcher-owned metadata, never a Client-selected path or an account login.
    const profile: unknown = ctx.get('profileContext')
    const dir = profile !== null && typeof profile === 'object' && 'dir' in profile
      ? profile.dir : undefined
    const profileId = typeof dir === 'string' && dir.length <= 16_384 && isAbsolute(dir)
      && !dir.includes('\0')
      ? `${WEBSITE_PROFILE_PREFIX}${createHash('sha256').update(resolve(dir), 'utf8').digest('hex')}`
      : null
    this.authority = new AuthorizationAuthority(profileId)
    this.websiteSessions = new WebsiteSessionStore(ctx.credentials, this.authority, profileId,
      (metadata, signal) => this.legacyAccountId(metadata, signal))
    ctx.typert.register(DSH_CHAT_HOST_CONTRIBUTION)
    // An optional public identity can locate this plugin's one old account-keyed grant.
    // Neither DSH sign-out nor an expired DSH grant changes CHAT availability.
    ctx.inject(['deepseekAccount'], child => {
      const account = child.deepseekAccount
      this.legacyAccount = account
      child.effect(() => () => { if (this.legacyAccount === account) this.legacyAccount = undefined })
    })
    ctx.effect(() => () => { this.authority.dispose() }, 'dsh-deepseek-chat profile session lifetime')
  }

  private async legacyAccountId(metadata: DshChatClientMetadata, signal: AbortSignal): Promise<string | null> {
    const account = this.legacyAccount
    if (!account || signal.aborted) return null
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancelled: (() => void) | undefined
    try {
      return await Promise.race([
        (async () => {
          if ((await account.getState()).status !== 'credential-stored' || signal.aborted) return null
          const profile = await account.getProfile(metadata)
          return !signal.aborted && profile?.status === 'ready' ? profile.value.id : null
        })(),
        new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 1_500) }),
        new Promise<null>(resolve => {
          cancelled = () => resolve(null)
          signal.addEventListener('abort', cancelled, { once: true })
          if (signal.aborted) cancelled()
        }),
      ])
    } catch { return null }
    finally {
      clearTimeout(timer)
      if (cancelled) signal.removeEventListener('abort', cancelled)
    }
  }
  @Remote
  async authorization(metadata: DshChatClientMetadata, signal: AbortSignal): Promise<AuthorizationState> {
    try {
      signal.throwIfAborted()
      const state = await this.authority.refresh(clientMetadataSchema.parse(metadata))
      signal.throwIfAborted()
      return state
    } catch {
      throw new RemoteError('gateway/internal', '无法连接 CHAT 登录保存服务，请检查 DSH 服务。', {})
    }
  }
  @Remote({ mode: 'stream' })
  async *watchAuthorization(metadata: DshChatClientMetadata, signal: AbortSignal): AsyncIterable<AuthorizationState> {
    try { yield* this.authority.watch(clientMetadataSchema.parse(metadata), signal) }
    catch { throw new RemoteError('gateway/internal', '无法连接 CHAT 登录保存服务，请检查 DSH 服务。', {}) }
  }

  private async websiteFence(metadata: DshChatClientMetadata, epoch: string, signal: AbortSignal): Promise<WebsiteSessionFence | null> {
    signal.throwIfAborted()
    const expectedEpoch = authorizationEpochSchema.parse(epoch)
    const state = await this.authority.refresh(clientMetadataSchema.parse(metadata))
    signal.throwIfAborted()
    const current = this.authority.getSnapshot()
    if (state.status !== 'authorized'
      || (state.error !== null && state.error !== PROFILE_CONTEXT_UNAVAILABLE) || !state.accountId
      || state.accountId.length > 512 || state.epoch !== expectedEpoch
      || current.status !== 'authorized' || current.error !== state.error
      || current.accountId !== state.accountId || current.epoch !== expectedEpoch) return null
    return { accountId: state.accountId, epoch: expectedEpoch }
  }

  @Remote
  async loadWebsiteSession(metadata: DshChatClientMetadata, epoch: string, signal: AbortSignal): Promise<WebsiteSession | null> {
    try {
      const revision = this.websiteSessions.captureRevision()
      const fence = await this.websiteFence(metadata, epoch, signal)
      return fence ? await this.websiteSessions.load(fence, signal, metadata, revision) : null
    } catch { throw new RemoteError('gateway/internal', '无法恢复 CHAT 登录，请重试。', {}) }
  }

  @Remote
  async saveWebsiteSession(metadata: DshChatClientMetadata, epoch: string, session: WebsiteSession, signal: AbortSignal): Promise<boolean> {
    try {
      const revision = this.websiteSessions.captureRevision()
      const parsed = websiteSessionSchema.parse(session)
      const fence = await this.websiteFence(metadata, epoch, signal)
      return fence ? await this.websiteSessions.save(fence, parsed, signal, revision) : false
    } catch { throw new RemoteError('gateway/internal', '无法保存 CHAT 登录，请重试。', {}) }
  }

  @Remote
  async clearWebsiteSession(metadata: DshChatClientMetadata, epoch: string, signal: AbortSignal): Promise<boolean> {
    try {
      const fence = await this.websiteFence(metadata, epoch, signal)
      return fence ? await this.websiteSessions.clear(fence, signal) : false
    } catch { throw new RemoteError('gateway/internal', '无法清除 CHAT 登录，请重试。', {}) }
  }

  /** Optional public service; absent on hosts that do not expose workspaces. */
  private workspaceRegistry(): WorkspaceRegistryLike | undefined {
    const registry = this.host.get('workspaceRegistry')
    return registry !== null && typeof registry === 'object' && 'list' in registry
      && typeof (registry as WorkspaceRegistryLike).list === 'function'
      ? registry as WorkspaceRegistryLike : undefined
  }

  /**
   * Landing targets for «export to workspace». Only ids and titles cross to the
   * renderer; absolute workspace paths stay on the Host.
   */
  @Remote
  async exportTargets(metadata: DshChatClientMetadata, signal: AbortSignal): Promise<ExportTargets> {
    clientMetadataSchema.parse(metadata)
    signal.throwIfAborted()
    const registry = this.workspaceRegistry()
    if (!registry) return { workspaces: [] }
    try {
      return {
        workspaces: registry.list().slice(0, 100).map(entry => ({
          id: String(entry.id).slice(0, 200),
          title: String(entry.title ?? '').slice(0, 300),
        })),
      }
    } catch { return { workspaces: [] } }
  }

  /**
   * Write one exported conversation into the chosen workspace, under the plugin's
   * own folder. The path is derived from the registry (never from the renderer)
   * and the file name is re-validated here before anything is written.
   */
  @Remote
  async exportChatToWorkspace(metadata: DshChatClientMetadata, request: ExportWorkspaceRequest,
    signal: AbortSignal): Promise<ExportWorkspaceResult> {
    try { clientMetadataSchema.parse(metadata) } catch { return { ok: false, error: 'invalid' } }
    const parsed = exportWorkspaceRequestSchema.safeParse(request)
    signal.throwIfAborted()
    if (!parsed.success || !validWorkspaceExportText(parsed.data.text)) return { ok: false, error: 'invalid' }
    const registry = this.workspaceRegistry()
    if (!registry) return { ok: false, error: 'unsupported' }
    let workspace: WorkspaceEntry | undefined
    try { workspace = registry.list().find(entry => String(entry.id) === parsed.data.workspaceId) } catch { workspace = undefined }
    if (!workspace) return { ok: false, error: 'invalid' }
    const target = workspaceExportPath(workspace.path, parsed.data.name)
    if (target === null) return { ok: false, error: 'invalid' }
    try {
      await mkdir(dirname(target), { recursive: true })
      // Keep the owned folder out of any repository the workspace belongs to.
      await writeFile(workspaceExportIgnoreFile(workspace.path), '*\n', { encoding: 'utf8', flag: 'wx' })
        .catch(() => undefined)
      const extension = extname(target)
      const stem = target.slice(0, target.length - extension.length)
      for (let attempt = 1; attempt <= 20; attempt++) {
        const candidate = attempt === 1 ? target : `${stem}-${attempt}${extension}`
        try {
          await writeFile(candidate, parsed.data.text, { encoding: 'utf8', flag: 'wx' })
          signal.throwIfAborted()
          return { ok: true, error: null }
        } catch (error) {
          if ((error as NodeJS.ErrnoException)?.code !== 'EEXIST') return { ok: false, error: 'write-failed' }
        }
      }
      return { ok: false, error: 'write-failed' }
    } catch { return { ok: false, error: 'write-failed' } }
  }
}

declare module '@deepseek-ai/cordis' { interface Context { dshDeepseekChat: DshChatController } }
