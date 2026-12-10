import { parseSessionReview, type SessionReview } from './operations.js'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionEvent, SessionHeader, SessionId } from '@deepseek-ai/dsh-session'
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
import { ISSUE_LABELS, validIssueLabels, type TicketStatus } from './labels.js'
import { shouldPrepareWebTask } from './parser.js'
import { TicketOwnerClient } from './ticket-owner.js'
import { prepareSessionWorkspace } from './session-workspace.js'
import { serializeConversationEvent } from './conversation-serialize.js'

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

interface ListedSession {
  readonly header?: SessionHeader
  readonly id?: SessionId
}

interface SessionPersistenceCompat {
  list(): Promise<readonly (SessionHeader | ListedSession)[]>
  inspect?(id: SessionId): Promise<{ meta: SessionHeader; events: readonly SessionEvent[] }>
  open?(id: SessionId, access: 'read'): Promise<{
    readonly header: SessionHeader
    read(): Promise<{ readonly events: readonly SessionEvent[] }>
    close(): Promise<void>
  }>
}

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
  const hydrateStartedAt = Date.now()
  const hydration = await hydratePersistedSessions(store, persistence)
  const hydrateMs = Date.now() - hydrateStartedAt
  startupProbeActive = false
  process.stderr.write(`dsh: Session BI: startup phases store=${storeMs}ms rules=${rulesMs}ms hydrate=${hydrateMs}ms sessions=${hydration.hydrated} skipped=${hydration.skipped} apply=${Date.now() - applyStartedAt}ms uptime_s=${process.uptime().toFixed(1)}\n`)

  ctx.on('session/created', session => {
    void store.onCreated(String(session.id), session.header).catch(error => ctx.logger(name).warn('session create record failed: %s', String(error)))
  }, { global: true })
  ctx.on('session/event', (session, event) => {
    void store.onEvent(String(session.id), event).catch(error => ctx.logger(name).warn('session event record failed: %s', String(error)))
  }, { global: true })
  ctx.on('session/disposed', session => {
    void store.onDisposed(String(session.id)).catch(error => ctx.logger(name).warn('session dispose record failed: %s', String(error)))
  }, { global: true })

  const route = createRecordsRoute(store, API_PATH)
  const disposer = ctx.connection.fetch.register(route)
  ctx.effect(() => disposer, `${name}: records API`)
  const exportDisposer = ctx.connection.fetch.register(createRecordsExportRoute(store))
  ctx.effect(() => exportDisposer, `${name}: records export API`)
  const conversationDisposer = ctx.connection.fetch.register(createConversationRoute(persistence, '/api/session-bi/conversation'))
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

/** 台账与导出共用同一套筛选参数解析，避免面板上与导出的过滤口径漂移。 */
function recordFilterOptions(url: URL): FilterOptions {
  return {
    query: optionalParam(url, 'q'),
    owner: optionalParam(url, 'owner'),
    group: optionalParam(url, 'group'),
    directory: optionalParam(url, 'directory'),
    ticketId: optionalParam(url, 'ticketId'),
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

function exportTimestamp(value: number): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(new Date(value)).replaceAll(/[-: ]/gu, '').replace('T', '')
}

async function hydratePersistedSessions(store: SessionOpsStore, persistence: SessionPersistenceCompat): Promise<{ hydrated: number; skipped: number }> {
  let hydrated = 0
  let skipped = 0
  for (const listed of await persistence.list()) {
    const header = 'header' in listed ? listed.header : listed
    const id = header?.id ?? ('id' in listed ? listed.id : undefined)
    if (header === undefined || id === undefined) {
      skipped += 1
      continue
    }
    try {
      const inspection = await inspectSession(persistence, id)
      await store.hydrate(String(id), inspection.meta, inspection.events)
      hydrated += 1
    } catch {
      // 启动期间列出的会话可能已经消失；实时事件会重建台账。
      skipped += 1
    }
  }
  return { hydrated, skipped }
}

async function inspectSession(
  persistence: SessionPersistenceCompat,
  id: SessionId,
): Promise<{ meta: SessionHeader; events: readonly SessionEvent[] }> {
  if (persistence.inspect !== undefined) return persistence.inspect(id)
  if (persistence.open === undefined) throw new Error('session persistence does not support inspection')
  const handle = await persistence.open(id, 'read')
  try {
    return { meta: handle.header, events: (await handle.read()).events }
  } finally {
    await handle.close()
  }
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
function createConversationRoute(persistence: SessionPersistenceCompat, path: string) {
  return {
    path,
    methods: ['GET'] as const,
    requestBody: 'buffered' as const,
    fetch: async (request: Request): Promise<Response> => {
      const sessionId = new URL(request.url).searchParams.get('sessionId')?.trim()
      if (!sessionId) return new Response('sessionId is required', { status: 400 })
      try {
        const inspection = await inspectSession(persistence, sessionId as SessionId)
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

