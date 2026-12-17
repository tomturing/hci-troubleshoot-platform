import { parseSessionReview, type SessionReview } from './operations.js'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'plugin:session-bi': { kind: 'plugin:session-bi' }
  }
}
import { API_PATH, Config, LEGACY_DATA_FILE, type Config as SessionBiConfig } from './config.js'
import { RulePackageStore, type PreparedRulePackage, type SessionOpsRuntime } from './rules.js'
import { SessionOpsStore, type FilterOptions, type QueryOptions } from './store.js'
import { buildSessionLedgerXlsx } from './export-xlsx.js'
import { parseIssueImportWorkbook } from './issue-import.js'
import { ISSUE_LABELS, validIssueLabels, type TicketStatus } from './labels.js'
import { isSubagentSession, isWeComGroupSession, shouldPrepareWebTask } from './parser.js'
import { TicketOwnerClient } from './ticket-owner.js'
import { prepareSessionWorkspace } from './session-workspace.js'
import { serializeConversationEvent } from './conversation-serialize.js'
import {
  inspectSession,
  syncPersistedSessions,
  type ProjectionCacheCompat,
  type SessionPersistenceCompat,
} from './hydration.js'

declare module '@deepseek-ai/cordis' {
  interface Context {
    sessionOps: SessionOpsRuntime
  }
}

export const name = 'session-bi'
export const inject = ['connection', 'sessionPersistence']
export { Config }
export type { SessionBiConfig as ConfigType }
export * from './parser.js'
export { SessionOpsStore } from './store.js'
export { RulePackageStore } from './rules.js'
export type { PreparedRulePackage, RulePackageManifest, RulePackageSummary, SessionOpsRuntime } from './rules.js'

export async function apply(ctx: Context, config: SessionBiConfig): Promise<void> {
  const applyStartedAt = Date.now()
  process.stderr.write(`dsh: Session BI: plugin apply invoked uptime_s=${process.uptime().toFixed(1)}\n`)
  // 启动埋点：只观察根 Fiber 的状态跃迁，用来区分“插件/加载器慢”和“web 启动慢”。
  let startupProbeActive = true
  const statusDisposer = ctx.root.on('internal/status', (fiber, oldState) => {
    if (!startupProbeActive || fiber.uid !== 0) return
    process.stderr.write(`dsh: Session BI: root status ${oldState}->${fiber.state} uptime_s=${process.uptime().toFixed(1)}\n`)
  })
  ctx.effect(() => statusDisposer, `${name}: startup-probe`)
  const store = new SessionOpsStore(config.dataFile, config.maxRecords, LEGACY_DATA_FILE)
  const storeStartedAt = Date.now()
  await store.initialize()
  const storeMs = Date.now() - storeStartedAt
  ctx.effect(() => () => store.close(), `${name}: persistence`)
  const ticketOwner = new TicketOwnerClient({
    appStoreUrl: config.ticketOwnerAppStoreUrl,
    clientId: config.ticketOwnerClientId,
    clientSecret: config.ticketOwnerClientSecret,
    iv: config.ticketOwnerIv,
    icareApp: config.ticketOwnerIcareApp,
    icareSecret: config.ticketOwnerIcareSecret,
    timeoutMs: config.ticketOwnerTimeoutMs,
  })
  const rules = new RulePackageStore(
    config.rulePackageRoot,
    config.ruleSourceRoot,
    config.analysisRoot,
    store,
    ticketOwner.enabled ? ticketOwner : undefined,
    message => ctx.logger(name).warn('%s', message),
  )
  const rulesStartedAt = Date.now()
  await rules.initialize()
  const rulesMs = Date.now() - rulesStartedAt
  ctx.provide('sessionOps', rules)
  const webRuleSections = new WeakMap<object, { text: string }>()
  ctx.root.on('agent/pre-step', async ({ agent, messages, step }, next) => {
    if (!shouldPrepareWebTask(String(agent.id), step)) return next()
    const text = messages.flatMap(message => message.content)
      .filter(part => part.type === 'text').map(part => part.text).join('\n')
    let prepared: PreparedRulePackage | undefined
    try {
      prepared = await rules.prepareWebSession(String(agent.id), text)
    } catch (error) {
      // 台账/规则物化落盘失败不应让用户的一整轮对话失败；任务格式等校验错误仍需回显。
      if (!isRecoverableRulePreparationError(error)) throw error
      ctx.logger(name).warn('session rule preparation failed, continuing without rule prompt: %s', String(error))
      return next()
    }
    let firstUse = false
    let sessionWorkspace: string | undefined
    if (prepared !== undefined) {
      const task = rules.sessionTask(String(agent.id))
      if (config.sessionWorkspaceRoot?.trim() && task !== undefined) {
        sessionWorkspace = await prepareSessionWorkspace({
          root: config.sessionWorkspaceRoot,
          sessionId: String(agent.id),
          ticketDirectory: task.directory,
          ...(task.materializedPath === undefined ? {} : { ruleDirectory: task.materializedPath }),
        })
      }
      const current = webRuleSections.get(agent)
      const prompt = sessionWorkspace === undefined
        ? prepared.prompt
        : `${prepared.prompt}\n\n本会话可写工作区：${sessionWorkspace}。报告、临时文件和发送文件必须写入该目录；原始日志通过其 logs 软链接只读访问。`
      if (current !== undefined) current.text = prompt
      else {
        const section = { text: prompt }
        agent.ctx.systemPrompt.section({ name: 'session-bi:web-rule', order: 190, text: () => section.text })
        webRuleSections.set(agent, section)
        firstUse = true
      }
    }
    const decision = await next()
    if (!firstUse || prepared === undefined || decision.kind !== 'enter') return decision
    return { ...decision, messages: [...decision.messages, createUserMessage({
      content: [{ type: 'text', text: sessionWorkspace === undefined ? prepared.prompt : `${prepared.prompt}\n\n本会话可写工作区：${sessionWorkspace}。` }], source: { kind: 'plugin:session-bi' },
    })] }
  }, { global: true })
  const persistence = ctx.sessionPersistence as unknown as SessionPersistenceCompat
  // 记录当前仍由实时事件推进的会话：历史回放和详情页校验都不能回退它们的新值。
  const liveSessions = new Set<string>()
  const markLive = (sessionId: string) => {
    liveSessions.add(sessionId)
  }
  startupProbeActive = false
  process.stderr.write(`dsh: Session BI: startup phases store=${storeMs}ms rules=${rulesMs}ms apply=${Date.now() - applyStartedAt}ms uptime_s=${process.uptime().toFixed(1)}\n`)

  ctx.on('session/created', session => {
    markLive(String(session.id))
    if (!isWeComGroupSession(String(session.id)) || isSubagentSession(session.header)) return
    void store.onCreated(String(session.id), session.header).catch(error => ctx.logger(name).warn('session create record failed: %s', String(error)))
  }, { global: true })
  ctx.on('session/event', (session, event) => {
    markLive(String(session.id))
    if (!isWeComGroupSession(String(session.id)) || isSubagentSession(session.header)) return
    void store.onEvent(String(session.id), event).catch(error => ctx.logger(name).warn('session event record failed: %s', String(error)))
  }, { global: true })
  ctx.on('session/disposed', session => {
    liveSessions.delete(String(session.id))
    if (!isWeComGroupSession(String(session.id)) || isSubagentSession(session.header)) return
    void store.onDisposed(String(session.id)).catch(error => ctx.logger(name).warn('session dispose record failed: %s', String(error)))
  }, { global: true })

  const route = createRecordsRoute(store, API_PATH)
  const disposer = ctx.connection.fetch.register(route)
  ctx.effect(() => disposer, `${name}: records API`)
  const syncDisposer = ctx.connection.fetch.register(createRecordsSyncRoute(store, persistence, {
    projectionCache: () => projectionCacheOf(ctx),
    isLive: sessionId => liveSessions.has(sessionId),
  }))
  ctx.effect(() => syncDisposer, `${name}: records sync API`)
  const exportDisposer = ctx.connection.fetch.register(createRecordsExportRoute(store))
  ctx.effect(() => exportDisposer, `${name}: records export API`)
  const recordsImportDisposer = ctx.connection.fetch.register(createRecordsImportRoute(store))
  ctx.effect(() => recordsImportDisposer, `${name}: records import API`)
  const conversationDisposer = ctx.connection.fetch.register(createConversationRoute(persistence, '/api/session-bi/conversation', {
    store,
    isLive: sessionId => liveSessions.has(sessionId),
    onRefreshError: error => ctx.logger(name).warn('conversation state refresh failed: %s', String(error)),
  }))
  ctx.effect(() => conversationDisposer, `${name}: conversation API`)
  const rulesDisposer = ctx.connection.fetch.register({
    path: '/api/session-bi/rules',
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: async request => {
      if (request.method === 'GET') return new Response(JSON.stringify(await rules.listRulePackages()), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
      const url = new URL(request.url)
      try {
        const body = request.method === 'POST' ? await request.json() as { action?: unknown; key?: unknown; description?: unknown } : undefined
        if (body?.action === 'delete') {
          const key = (typeof body?.key === 'string' ? body.key : url.searchParams.get('key'))?.trim()
          if (!key) return new Response('key is required', { status: 400 })
          await rules.deleteRulePackage(key)
          return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
        }
        if (body === undefined || typeof body.key !== 'string') return new Response('key is required', { status: 400 })
        return new Response(JSON.stringify(await rules.updateRulePackageDescription(body.key, typeof body.description === 'string' ? body.description : '')), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
      } catch (error) { return new Response(String(error), { status: 400 }) }
    },
  })
  ctx.effect(() => rulesDisposer, `${name}: rules API`)
  const downloadRulesDisposer = ctx.connection.fetch.register({
    path: '/api/session-bi/rules/download',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async request => {
      const key = new URL(request.url).searchParams.get('key')?.trim()
      if (!key) return new Response('key is required', { status: 400 })
      try {
        const archive = await rules.exportRulePackage(key)
        const filename = `${key.replaceAll('@', '-')}.zip`
        return new Response(archive as unknown as BodyInit, { headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${filename}"`, 'cache-control': 'no-store' } })
      } catch (error) { return new Response(String(error), { status: 404 }) }
    },
  })
  ctx.effect(() => downloadRulesDisposer, `${name}: rule download API`)
  const defaultDisposer = ctx.connection.fetch.register({
    path: '/api/session-bi/rules/default',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async request => {
      const body = await request.json() as { key?: unknown }
      if (typeof body.key !== 'string') return new Response('key is required', { status: 400 })
      try {
        return new Response(JSON.stringify(await rules.setDefaultRulePackage(body.key)), {
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      } catch (error) {
        return new Response(String(error), { status: 400 })
      }
    },
  })
  ctx.effect(() => defaultDisposer, `${name}: default rules API`)
  const labelsDisposer = ctx.connection.fetch.register({
    path: '/api/session-bi/labels',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => new Response(JSON.stringify(ISSUE_LABELS), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } }),
  })
  ctx.effect(() => labelsDisposer, `${name}: labels API`)
  const ticketDisposer = ctx.connection.fetch.register(createTicketRoute(store))
  ctx.effect(() => ticketDisposer, `${name}: ticket API`)
  const importDisposer = ctx.connection.fetch.register({
    path: '/api/session-bi/rules/upload',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async request => {
      const form = await request.formData()
      const file = form.get('file')
      const packageId = form.get('packageId')
      const version = form.get('version')
      const description = form.get('description')
      if (!(file instanceof File) || typeof packageId !== 'string' || typeof version !== 'string') return new Response('file, packageId and version are required', { status: 400 })
      try {
        return new Response(JSON.stringify(await rules.importZipRulePackage(packageId, version, new Uint8Array(await file.arrayBuffer()), typeof description === 'string' ? description : undefined)), {
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      } catch (error) {
        return new Response(String(error), { status: 400 })
      }
    },
  })
  ctx.effect(() => importDisposer, `${name}: rules import API`)

  const historyStartedAt = Date.now()
  const historyAbort = new AbortController()
  process.stderr.write('dsh: Session BI: history sync started\n')
  const history = syncPersistedSessions(store, persistence, {
    projectionCache: () => projectionCacheOf(ctx),
    signal: historyAbort.signal,
    isLive: sessionId => liveSessions.has(sessionId),
  }).then(result => {
    process.stderr.write(`dsh: Session BI: history sync finished ms=${Date.now() - historyStartedAt} hydrated=${result.hydrated} skipped=${result.skipped} excluded=${result.excluded} backfilled=${result.backfilled} failed=${result.failed} uptime_s=${process.uptime().toFixed(1)}\n`)
  }).catch(error => {
    if (!historyAbort.signal.aborted) ctx.logger(name).warn('session history sync failed: %s', String(error))
  })
  ctx.effect(() => () => {
    historyAbort.abort()
    return history
  }, `${name}: history sync`)
}

function projectionCacheOf(ctx: Context): ProjectionCacheCompat | undefined {
  try {
    const service = (ctx as unknown as { get?: (name: string) => unknown }).get?.call(ctx, 'sessionProjectionCache')
    if (typeof service === 'object' && service !== null
      && typeof (service as ProjectionCacheCompat).checkpointRowsForHeader === 'function') {
      return service as ProjectionCacheCompat
    }
  } catch {
    // 投影缓存是可选服务，缺失时仍通过 Session 日志同步历史。
  }
  return undefined
}

export function createTicketRoute(store: SessionOpsStore) {
  return {
    path: '/api/session-bi/ticket',
    methods: ['POST'] as const,
    requestBody: 'buffered' as const,
    fetch: async (request: Request): Promise<Response> => {
      const body = await request.json() as SessionReview & { sessionId?: unknown; status?: unknown; labels?: unknown; nextAction?: unknown; quality?: unknown; responsiblePerson?: unknown; responsibleGroup?: unknown }
      if (typeof body.sessionId !== 'string') return new Response('sessionId is required', { status: 400 })
      const status = body.status === undefined ? undefined : String(body.status) as TicketStatus
      const labels = body.labels === undefined ? undefined : Array.isArray(body.labels) ? validIssueLabels(body.labels.filter((item): item is string => typeof item === 'string')) : []
      if (status !== undefined && !['new', 'analyzing', 'waiting-material', 'waiting-validation', 'resolved', 'closed-unresolved'].includes(status)) return new Response('invalid status', { status: 400 })
      const quality = body.quality === undefined ? undefined : String(body.quality) as 'usable' | 'partial' | 'unusable'
      if (quality !== undefined && !['usable', 'partial', 'unusable'].includes(quality)) return new Response('invalid quality', { status: 400 })
      let review: SessionReview
      try { review = parseSessionReview(body) } catch (error) { return new Response(String(error), { status: 400 }) }
      try {
        return new Response(JSON.stringify(await store.updateTicket(body.sessionId, { ...review, status, labels, nextAction: typeof body.nextAction === 'string' ? body.nextAction : undefined, quality, responsiblePerson: typeof body.responsiblePerson === 'string' ? body.responsiblePerson : undefined, responsibleGroup: typeof body.responsibleGroup === 'string' ? body.responsibleGroup : undefined })), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
      } catch (error) { return new Response(String(error), { status: 404 }) }
    },
  }
}

function createRecordsRoute(store: SessionOpsStore, path: string) {
  return {
    path,
    methods: ['GET', 'HEAD'] as const,
    requestBody: 'buffered' as const,
    fetch: async (request: Request): Promise<Response> => {
      const url = new URL(request.url)
      const result = store.query({
        ...recordFilterOptions(url),
        limit: boundedInt(url.searchParams.get('limit'), 100, 1, 500),
        offset: boundedInt(url.searchParams.get('offset'), 0, 0, 100_000),
      } satisfies QueryOptions)
      return new Response(JSON.stringify(result), {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      })
    },
  }
}

/**
 * 手动批量同步接口：按分页窗口从 Session 日志重建台账。
 * 默认强制读取日志；仍会跳过正在接收实时事件的会话，避免旧快照覆盖新值。
 */
export function createRecordsSyncRoute(
  store: SessionOpsStore,
  persistence: SessionPersistenceCompat,
  options: {
    readonly projectionCache?: () => ProjectionCacheCompat | undefined
    readonly isLive?: (sessionId: string) => boolean
  } = {},
) {
  return {
    path: '/api/session-bi/records/sync',
    methods: ['POST'] as const,
    requestBody: 'buffered' as const,
    fetch: async (request: Request): Promise<Response> => {
      let body: { offset?: unknown; limit?: unknown; force?: unknown } = {}
      try {
        body = await request.json() as { offset?: unknown; limit?: unknown; force?: unknown }
      } catch {
        // 空请求体使用默认分页参数。
      }
      const offset = typeof body.offset === 'number' && Number.isFinite(body.offset)
        ? Math.max(0, Math.floor(body.offset)) : 0
      const limit = typeof body.limit === 'number' && Number.isFinite(body.limit)
        ? Math.min(200, Math.max(1, Math.floor(body.limit))) : 20
      const force = body.force !== false
      try {
        const result = await syncPersistedSessions(store, persistence, {
          force,
          offset,
          limit,
          ...(options.projectionCache === undefined ? {} : { projectionCache: options.projectionCache }),
          ...(options.isLive === undefined ? {} : { isLive: options.isLive }),
        })
        return new Response(JSON.stringify(result), {
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      } catch (error) {
        return new Response(JSON.stringify({ error: String(error) }), {
          status: 500,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      }
    },
  }
}

/** 台账与导出共用同一套筛选参数解析，避免面板上与导出的过滤口径漂移。 */
function recordFilterOptions(url: URL): FilterOptions {
  return {
    query: optionalParam(url, 'q'),
    owner: optionalParam(url, 'owner'),
    group: optionalParam(url, 'group'),
    directory: optionalParam(url, 'directory'),
    ticketId: optionalParam(url, 'ticketId'),
    rulePackage: optionalParam(url, 'rulePackage'),
    sessionType: url.searchParams.get('sessionType') === 'repair' ? 'repair' : 'log_analysis',
    status: optionalParam(url, 'status'),
    tag: optionalParam(url, 'tag'),
    from: numberParam(url, 'from'),
    to: numberParam(url, 'to'),
  }
}

/** 单次导出上限：防止误触发导出把内存和响应体撑爆，超出部分按当前排序截断。 */
export const EXPORT_ROW_LIMIT = 20_000

export function createRecordsExportRoute(store: SessionOpsStore, path = `${API_PATH}/export`) {
  return {
    path,
    methods: ['GET'] as const,
    requestBody: 'buffered' as const,
    fetch: async (request: Request): Promise<Response> => {
      const url = new URL(request.url)
      const filters = recordFilterOptions(url)
      const records = store.list(filters).slice(0, EXPORT_ROW_LIMIT)
      const archive = buildSessionLedgerXlsx(records, filters.sessionType === 'repair' ? '返修会话' : '日志分析会话')
      const scope = filters.sessionType === 'repair' ? 'repair' : 'log-analysis'
      const filename = `session-bi-${scope}-${exportTimestamp(Date.now())}.xlsx`
      return new Response(archive as unknown as BodyInit, {
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': `attachment; filename="${filename}"`,
          'content-length': String(archive.byteLength),
          'cache-control': 'no-store',
        },
      })
    },
  }
}

export function createRecordsImportRoute(store: SessionOpsStore, path = `${API_PATH}/import`) {
  return {
    path,
    methods: ['POST'] as const,
    requestBody: 'buffered' as const,
    fetch: async (request: Request): Promise<Response> => {
      try {
        const form = await request.formData()
        const file = form.get('file')
        if (typeof file !== 'object' || file === null || typeof (file as { arrayBuffer?: unknown }).arrayBuffer !== 'function') {
          return new Response(JSON.stringify({ error: '请选择 .xlsx 文件' }), { status: 400, headers: { 'content-type': 'application/json; charset=utf-8' } })
        }
        const bytes = new Uint8Array(await (file as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer())
        const workbook = parseIssueImportWorkbook(bytes)
        const result = await store.importIssueRows(workbook.rows)
        return new Response(JSON.stringify({ ...result, sourceSheet: workbook.sourceSheet }), {
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      } catch (error) {
        return new Response(JSON.stringify({ error: String(error instanceof Error ? error.message : error) }), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        })
      }
    },
  }
}

function exportTimestamp(value: number): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(new Date(value)).replaceAll(/[-: ]/gu, '').replace('T', '')
}

function optionalParam(url: URL, key: string): string | undefined {
  const value = url.searchParams.get(key)?.trim()
  return value || undefined
}

function numberParam(url: URL, key: string): number | undefined {
  const raw = url.searchParams.get(key)
  if (raw === null || raw.trim() === '') return undefined
  const value = Number(raw)
  return Number.isFinite(value) ? value : undefined
}

function boundedInt(value: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
}

/** 仅规则副本落盘失败可降级；目录不存在和越界必须在模型调用前失败。 */
export function isRecoverableRulePreparationError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  return code === 'EACCES' || code === 'EROFS' || code === 'EPERM'
}

export default { name, inject, Config, apply }
export function createConversationRoute(
  persistence: SessionPersistenceCompat,
  path: string,
  options: {
    readonly store?: SessionOpsStore
    readonly isLive?: (sessionId: string) => boolean
    readonly onRefreshError?: (error: unknown) => void
  } = {},
) {
  return {
    path,
    methods: ['GET'] as const,
    requestBody: 'buffered' as const,
    fetch: async (request: Request): Promise<Response> => {
      const sessionId = new URL(request.url).searchParams.get('sessionId')?.trim()
      if (!sessionId) return new Response('sessionId is required', { status: 400 })
      if (!isWeComGroupSession(sessionId)) return new Response('session not found', { status: 404 })
      try {
        const inspection = await inspectSession(persistence, sessionId as SessionId)
        if (options.store !== undefined) {
          try {
            await options.store.refreshSessionRuntime(sessionId, inspection.meta, inspection.events, {
              live: options.isLive?.(sessionId) === true,
            })
          } catch (error) {
            // 详情展示不依赖台账回写成功；回写失败只告警，不把整个会话判为不存在。
            options.onRefreshError?.(error)
          }
        }
        const events = inspection.events.map(event => serializeConversationEvent(event))
        return new Response(JSON.stringify({ sessionId, events }), {
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      } catch {
        return new Response('session not found', { status: 404 })
      }
    },
  }
}
