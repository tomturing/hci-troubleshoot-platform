import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { isAbsolute, join } from 'node:path'
import { once } from 'node:events'
import { mkdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

export const name = 'hci-windows-subagent-bridge'
export const inject = ['agents', 'agentDefaultModel', 'agentPresets', 'sessionController', 'workspaceRegistry']
const preset = 'hci-windows-readonly'
const basePath = '/v1/tasks'
const taskPath = /^\/v1\/(tasks|repairs)\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/iu
const repairSessionPath = /^\/v1\/repair-sessions\/(Q\d{8,32})$/iu
const repairAckPath = /^\/v1\/repair-sessions\/(Q\d{8,32})\/ack$/iu
const activeLimit = 2
const maxBodyBytes = 8192
const maxQuestionLength = 1000
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]'])

function digest(value) {
  return createHash('sha256').update(value).digest()
}

function send(res, status, value) {
  res.writeHead(status, { 'cache-control': 'no-store', 'content-type': 'application/json' })
  res.end(value === undefined ? undefined : JSON.stringify(value))
}

async function readInput(req, repair) {
  let length = 0
  const chunks = []
  if (Number(req.headers['content-length']) > maxBodyBytes) return { status: 413 }
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > maxBodyBytes) return { status: 413 }
    chunks.push(chunk)
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const field = repair ? 'ticketId' : 'question'
  const value = typeof body?.[field] === 'string' ? body[field].trim() : ''
  if (!value || value.length > maxQuestionLength || Object.keys(body).length !== 1
    || (repair && !/^Q\d{8,32}$/u.test(value))) return { status: 400 }
  return { value }
}

/** 读取按工单持续会话的消息；消息内容必须由平台原样传入。 */
async function readRepairSessionInput(req) {
  let length = 0
  const chunks = []
  if (Number(req.headers['content-length']) > maxBodyBytes * 8) return { status: 413 }
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > maxBodyBytes * 8) return { status: 413 }
    chunks.push(chunk)
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const requestId = typeof body?.requestId === 'string' ? body.requestId.trim() : ''
  const message = typeof body?.message === 'string' ? body.message : ''
  if (!requestId || requestId.length > 200 || !message || message.length > maxBodyBytes * 4
    || Object.keys(body).some(key => !['requestId', 'message'].includes(key))) return { status: 400 }
  return { requestId, message }
}

async function readRepairAckInput(req) {
  let length = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > maxBodyBytes) return { status: 413 }
    chunks.push(chunk)
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const ids = Array.isArray(body?.ids) ? body.ids.filter(id => typeof id === 'string' && id.trim()).map(id => id.trim()) : []
  if (ids.length === 0 || ids.length > 200 || Object.keys(body).some(key => key !== 'ids')) return { status: 400 }
  return { ids }
}

export function createBridge({ token, execute, repair, repairSession, logger, timeoutMs = 60_000 }) {
  const expected = digest(`Bearer ${token}`)
  const jobs = new Map()
  const receipts = new Map()
  let stopping = false
  const server = createServer({ headersTimeout: 5000, requestTimeout: 10_000 }, (req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent && !res.destroyed) send(res, 500, { error: 'bridge_failure' })
    })
  })
  server.maxConnections = 32
  server.timeout = timeoutMs + 10_000

  async function handle(req, res) {
    if (!timingSafeEqual(expected, digest(req.headers.authorization ?? ''))) return send(res, 401)
    if (req.method === 'GET' && req.url === `${basePath}/health`) {
      return send(res, stopping ? 503 : 200, { ok: !stopping })
    }
    if (req.method === 'GET' && req.url === '/v1/repairs/health') {
      return send(res, repair && !stopping ? 200 : 503, { ok: Boolean(repair && !stopping) })
    }
    if (req.method === 'GET' && req.url === '/v1/repair-sessions/health') {
      return send(res, repairSession && !stopping ? 200 : 503, { ok: Boolean(repairSession && !stopping) })
    }
    const repairSessionMatch = repairSessionPath.exec(req.url)
    if (repairSessionMatch) {
      if (!repairSession || stopping) return send(res, stopping ? 503 : 404)
      const ticket = repairSessionMatch[1].toUpperCase()
      if (req.method === 'GET') {
        const state = await repairSession.status(ticket)
        return state ? send(res, 200, state) : send(res, 404)
      }
      if (req.method !== 'PUT' && req.method !== 'POST') return send(res, 405)
      let input
      try { input = await readRepairSessionInput(req) } catch { return send(res, 400) }
      if (input.status) return send(res, input.status)
      const result = await repairSession.send(ticket, input.message, input.requestId)
      return send(res, result.status === 'accepted' ? 202 : 200, result)
    }
    const repairAckMatch = repairAckPath.exec(req.url)
    if (repairAckMatch) {
      if (!repairSession || stopping || req.method !== 'POST') return send(res, stopping ? 503 : 404)
      let input
      try { input = await readRepairAckInput(req) } catch { return send(res, 400) }
      if (input.status) return send(res, input.status)
      return send(res, 200, repairSession.ack(repairAckMatch[1].toUpperCase(), input.ids))
    }
    const match = taskPath.exec(req.url)
    if (!match) return send(res, 404)
    const [, mode, rawId] = match
    const id = rawId.toLowerCase()
    const isRepair = mode === 'repairs'
    if (isRepair && !repair) return send(res, 404)
    const key = `${mode}/${id}`
    if (isRepair && req.method === 'GET') {
      const state = repair.status(id)
      return state ? send(res, 200, state) : send(res, 404)
    }
    if (req.method === 'DELETE') {
      const job = jobs.get(key)
      if (!job) return send(res, receipts.get(key) ?? 404)
      job.controller.abort()
      const result = await job.completion
      return send(res, result.cleanupFailed ? 500 : 204)
    }
    if (req.method !== 'PUT') return send(res, 405)
    if (stopping) return send(res, 503)
    let input
    try { input = await readInput(req, isRepair) } catch { return send(res, 400) }
    if (input.status) return send(res, input.status)
    if (res.destroyed) return
    if (stopping) return send(res, 503)
    if (isRepair && repair.status(id)) return send(res, 200, repair.status(id))
    if (jobs.has(key) || receipts.has(key)) return send(res, 409)
    if (jobs.size >= activeLimit) return send(res, 429)
    if (isRepair && !repair.reserve(id, input.value)) return send(res, 409)

    const controller = new AbortController()
    const deadline = isRepair ? new AbortController().signal : AbortSignal.timeout(timeoutMs)
    const signal = AbortSignal.any([controller.signal, deadline])
    const traceId = id.replaceAll('-', '')
    const disconnect = () => controller.abort()
    if (!isRepair) res.once('close', disconnect)
    const execution = Promise.resolve().then(() => isRepair
      ? repair.execute(`返修工单${input.value}`, signal, id, input.value)
      : execute(input.value, signal))
      .catch(() => ({ stopReason: 'error', text: '', cleanupFailed: true }))
      .then(result => {
        logger.info(`trace_id=${traceId} windows_subagent=${result.stopReason} timeout=${deadline.aborted}`)
        return result
      })
    const completion = isRepair ? execution.then(result => { repair.finish(id, result); return result }) : execution
    jobs.set(key, { controller, completion })
    if (isRepair) {
      // 远端会话独立于本次 HTTP 连接运行；结果由 GET 按任务 ID 查询。
      void completion.catch(() => {
        logger.warn(`trace_id=${traceId} windows_subagent=result_persist_failed`)
      }).finally(() => jobs.delete(key))
      return send(res, 202, { status: 'running', sessionId: id })
    }
    try {
      const { cleanupFailed, ...result } = await completion
      // 确认断线后的清理状态，并拒绝近期完成的任务被代理重放。
      receipts.set(key, cleanupFailed ? 500 : 204)
      if (receipts.size > 512) receipts.delete(receipts.keys().next().value)
      if (!res.destroyed) send(res, cleanupFailed ? 500 : 200, cleanupFailed ? undefined : result)
    } finally {
      jobs.delete(key)
      res.off('close', disconnect)
    }
  }

  let closing
  return {
    server,
    close() {
      closing ??= (async () => {
        stopping = true
        const active = [...jobs.values()]
        for (const { controller } of active) controller.abort()
        const closed = new Promise((resolve, reject) => server.close(error => {
          if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error)
          else resolve()
        }))
        server.closeAllConnections()
        // 等全部会话释放且终态写入后再关闭 SQLite。
        await Promise.all([closed, ...active.map(job => job.completion)])
      })()
      return closing
    },
  }
}

export function sessionResult(events) {
  const reason = events.findLast(event => event.type === 'turn/end')?.data.reason.kind
  if (reason !== 'completed') {
    return { stopReason: reason === 'blocked' ? 'refusal' : ['aborted', 'max-tokens'].includes(reason) ? reason : 'error', text: '' }
  }
  for (const event of events.toReversed()) {
    if (event.type !== 'assistant/message') continue
    const text = event.data.message.content.filter(block => block.type === 'text').map(block => block.text).join('\n').trim()
    if (text) return { stopReason: 'completed', text: text.slice(0, 8000) }
  }
  return { stopReason: 'error', text: '' }
}

function requestsTextInteraction(event) {
  if (event.type !== 'assistant/message') return false
  const text = event.data.message.content.filter(block => block.type === 'text').map(block => block.text).join('\n')
  return /(?:^|[\n。！？])\s*(?:请(?:您|你)?(?:确认|提供|补充|回复|选择|批准|授权)|是否继续|是否执行)/mu.test(text)
}

export function agentExecutor(ctx, cwd, repairPreset, repairWorkspace) {
  return async (question, signal, repairId, ticketId) => {
    let handle
    let agent
    let result
    let interaction = false
    const stopListeners = []
    const abort = () => agent?.cancel({ kind: 'parent' })
    const onInteraction = () => {
      if (interaction) return
      interaction = true
      queueMicrotask(abort)
    }
    const sessionId = repairId ?? randomUUID()
    const selectedPreset = repairId ? repairPreset : preset
    try {
      signal.throwIfAborted()
      if (repairId) {
        const workspace = await (repairWorkspace ?? ctx.workspaceRegistry.create(cwd, '企微返修固定工作区'))
        const created = await ctx.sessionController.create({ workspaceId: workspace.id, sessionId, agentPreset: selectedPreset })
        if (created.sessionId !== sessionId) throw new Error('返修会话 ID 已占用')
        agent = ctx.agents.get(sessionId)
        if (!agent) throw new Error('Windows 返修会话未激活')
        agent.ctx.systemPrompt.section({
          name: 'hci-windows:repair-result', order: 190,
          text: `这是来自企微已确认的单次返修请求。沿用当前预设的业务流程。实际核实已成功提交后，最终消息仅输出「返修成功 ${ticketId}」；明确失败仅输出「返修失败 ${ticketId}」；需补信息、批准或无法核实时如实说明。不可仅凭准备完成或发起操作声称成功。`,
        })
      } else {
        const { provider, model } = ctx.agentDefaultModel.currentSelection()
        handle = await ctx.agents.create({
          sessionId, signal, meta: { cwd, agentPreset: selectedPreset }, agentOptions: { provider, model },
          setup: agentCtx => ctx.agentPresets.mount(agentCtx, selectedPreset),
        })
        agent = handle.agent
      }
      signal.throwIfAborted()
      signal.addEventListener('abort', abort, { once: true })
      if (repairId) {
        stopListeners.push(agent.ctx.on('approval/request', onInteraction, { prepend: true }))
        stopListeners.push(agent.ctx.on('user-questions/request', onInteraction, { prepend: true }))
        stopListeners.push(ctx.on('session/event', (session, event) => {
          if (session === agent.session && requestsTextInteraction(event)) onInteraction()
        }, { global: true }))
      }
      agent.followup({ id: randomUUID(), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: question }] })
      await agent.whenIdle()
      result = sessionResult(agent.session.snapshotEvents())
    } catch { result = { stopReason: 'error', text: '' } }
    finally {
      signal.removeEventListener('abort', abort)
      for (const stop of stopListeners) stop()
      // 普通知识复核释放一次性会话；返修会话由 Desktop Session Controller 持续持有。
      await handle?.dispose()
    }
    if (interaction) return { stopReason: 'aborted', text: '', interaction: true, sessionId }
    if (signal.aborted) result = { stopReason: 'aborted', text: '' }
    return repairId ? { ...result, sessionId } : result
  }
}

/**
 * 管理按工单复用的 Windows DSH 会话。
 * 平台每个工单只对应一个远端会话；会话内部是否创建一张或多张实际返修单，
 * 完全由 Windows 侧预设决定。每个工单的 follow-up 串行，避免同一会话交叉输入。
 */
export function createRepairSessionManager({ ctx, cwd, repairPreset, ledger, logger, workspacePromise }) {
  const sessions = new Map()
  const creating = new Map()
  let sharedWorkspace
  const getSharedWorkspace = () => {
    sharedWorkspace ??= workspacePromise ?? ctx.workspaceRegistry.create(cwd, '企微返修固定工作区')
    return sharedWorkspace
  }
  const ensure = async ticket => {
    const existing = sessions.get(ticket)
    if (existing) return existing
    const pending = creating.get(ticket)
    if (pending) return pending
    const create = (async () => {
    const saved = ledger?.getSession(ticket)
    const sessionId = saved?.sessionId ?? randomUUID()
    let handle
    let agent = ctx.agents.get(sessionId)
    if (!agent && saved && typeof ctx.agents.resume === 'function') {
      const current = ctx.agentDefaultModel.currentSelection()
      handle = await ctx.agents.resume({
        resumeSessionId: sessionId,
        agentOptions: { provider: current.provider, model: current.model },
        setup: agentCtx => ctx.agentPresets.mount(agentCtx, repairPreset),
      })
      agent = handle.agent
    }
    if (!agent) {
      const workspace = await getSharedWorkspace()
      const created = await ctx.sessionController.create({ workspaceId: workspace.id, sessionId, agentPreset: repairPreset })
      if (created.sessionId !== sessionId) throw new Error('返修会话 ID 已占用')
      agent = ctx.agents.get(sessionId)
    }
    if (!agent) throw new Error('Windows 返修会话未激活')
    agent.ctx.systemPrompt.section({
      name: 'hci-windows:repair-forwarding', order: 190,
      text: `这是企微工单 ${ticket} 的持续返修会话。所有企微返修会话共享同一个固定返修工作区；本会话不绑定规则包、日志包目录或日志分析工作区。平台只转发用户消息，不会替你拆分返修单。请在本会话中自行决定创建零张、一张或多张实际返修单，并在用户可见回复中说明实际业务结果。后续材料会继续进入同一会话。`,
    })
    const initialEvents = agent.session.snapshotEvents()
    const savedPending = saved?.pending ?? []
    const state = { ticket, sessionId, agent, handle, queue: Promise.resolve(), pendingRuns: 0, events: initialEvents.length, last: undefined, pending: [...savedPending], results: new Map(), interaction: false, stops: [] }
    const markInteraction = () => {
      state.interaction = true
      // 交互事件本身不支持，但交互之前已经产生的普通文本回显仍必须保留并转发。
      // 不能因为会话进入 error 就清空 pending，否则会静默丢消息。
      try { agent.cancel({ kind: 'parent' }) } catch { /* 交互已由 Desktop 会话自行停止时无需重复取消。 */ }
    }
    if (typeof agent.ctx.on === 'function') {
      state.stops.push(agent.ctx.on('approval/request', markInteraction, { prepend: true }))
      state.stops.push(agent.ctx.on('user-questions/request', markInteraction, { prepend: true }))
    }
    sessions.set(ticket, state)
    ledger?.saveSession(ticket, sessionId)
    return state
    })()
    creating.set(ticket, create)
    void create.then(() => { if (creating.get(ticket) === create) creating.delete(ticket) }, () => { if (creating.get(ticket) === create) creating.delete(ticket) })
    return create
  }
  const visibleText = events => events
    .filter(event => event.type === 'assistant/message')
    .flatMap(event => event.data.message.content
      .filter(block => block.type === 'text' && block.text.trim()).map(block => block.text.trim()))
    .join('\n\n')
  const lifecycleStatus = state => {
    if (state.interaction) return 'error'
    if (state.pendingRuns > 0 || state.agent.status === 'running') return 'running'
    const events = state.agent.session.snapshotEvents()
    const ended = [...events].reverse().find(event => event.type === 'turn/end')
    const kind = ended?.data?.reason?.kind
    if (kind === 'aborted') return 'paused'
    if (kind === 'error') return 'error'
    return 'idle'
  }
  const refreshState = state => {
    const events = state.agent.session.snapshotEvents()
    const newMessages = events.slice(state.events).flatMap((event, index) => {
      if (event.type !== 'assistant/message') return []
      const text = event.data.message.content.filter(block => block.type === 'text' && block.text.trim()).map(block => block.text.trim()).join('\n\n')
      return text ? [{ id: `${state.sessionId}:${state.events + index}`, text }] : []
    })
    for (const item of newMessages) if (!state.pending.some(existing => existing.id === item.id)) state.pending.push(item)
    state.events = events.length
    const text = newMessages.map(item => item.text).join('\n\n')
    if (text) state.last = { text, stopReason: 'completed' }
    return state.last
  }
  return {
    async send(ticket, message, requestId) {
      const state = await ensure(ticket)
      const requestHash = digest(message).toString('hex')
      const savedMeta = ledger?.getMessageMeta?.(requestId)
      if (savedMeta && (savedMeta.ticketId !== ticket || savedMeta.messageHash !== requestHash)) {
        return { status: 'error', reason: 'request_id_reused_with_different_message', sessionId: state.sessionId }
      }
      if (ledger?.seenMessage(requestId)) {
        const savedResult = ledger.getMessage?.(requestId)
        return { status: 'accepted', sessionId: state.sessionId, duplicate: true, ...(state.results.get(requestId) ?? savedResult ?? state.last ?? {}) }
      }
      if (state.results.has(requestId)) return { status: 'accepted', sessionId: state.sessionId, duplicate: true, ...state.results.get(requestId) }
      ledger?.recordMessage(requestId, ticket, message, requestHash)
      state.pendingRuns += 1
      const run = state.queue.then(async () => {
        logger.info?.(`trace_id=${requestId.replaceAll('-', '')} windows_repair_ticket=${ticket} forwarding=started session_id=${state.sessionId}`)
        state.agent.followup({ id: randomUUID(), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: message }] })
        await state.agent.whenIdle()
        refreshState(state)
        logger.info?.(`trace_id=${requestId.replaceAll('-', '')} windows_repair_ticket=${ticket} forwarding=completed session_id=${state.sessionId}`)
        ledger?.finishMessage(requestId, state.last)
        return { status: 'accepted', sessionId: state.sessionId, ...state.last }
      })
      state.queue = run.then(result => { state.results.set(requestId, result); return result }, error => {
        ledger?.finishMessage(requestId, { stopReason: 'error', text: '', reason: String(error) })
        return { status: 'error', sessionId: state.sessionId, reason: String(error) }
      }).finally(() => { state.pendingRuns = Math.max(0, state.pendingRuns - 1) })
      return { status: 'accepted', sessionId: state.sessionId, requestId }
    },
    async status(ticket) {
      let state = sessions.get(ticket)
      const saved = ledger?.getSession(ticket)
      if (!state && !saved) return undefined
      if (!state && saved) state = await ensure(ticket)
      const currentStatus = state ? lifecycleStatus(state) : (saved.status ?? 'recovering')
      const last = state ? refreshState(state) : saved.last
      if (state) {
        ledger?.saveStatus?.(ticket, currentStatus)
        if (last) ledger?.saveLast?.(ticket, last)
        ledger?.savePending?.(ticket, state.pending)
      }
      return {
        status: currentStatus,
        ticketId: ticket,
        sessionId: state?.sessionId ?? saved.sessionId,
        ...(last ?? {}),
        messages: state ? [...state.pending] : (saved.pending ?? []),
        ...(state?.interaction ? { reason: 'interaction_unsupported', text: 'Windows DSH 请求人工交互，当前返修通道只支持文本消息，请联系技术支持。' } : {}),
      }
    },
    ack(ticket, ids) {
      const state = sessions.get(ticket)
      if (!state) return { status: 'accepted', acknowledged: ids.length }
      const wanted = new Set(ids)
      state.pending = state.pending.filter(item => !wanted.has(item.id))
      ledger?.savePending?.(ticket, state.pending)
      return { status: 'accepted', acknowledged: ids.length }
    },
    async close() {
      await Promise.all([...sessions.values()].map(state => state.queue))
      for (const state of sessions.values()) for (const stop of state.stops) stop?.()
      await Promise.all([...sessions.values()].map(state => state.handle?.dispose?.()))
    },
  }
}

function resolveBindAddress(env, publicUrl) {
  const bind = env.HCI_WINDOWS_SUBAGENT_BIND?.trim() || '127.0.0.1'
  if (!publicUrl) return bind
  const url = new URL(publicUrl)
  const directHttp = url.protocol === 'http:' && !loopbackHosts.has(url.hostname)
  if (directHttp && loopbackHosts.has(bind)) {
    throw new Error('HTTP 直连模式需要 HCI_WINDOWS_SUBAGENT_BIND 配置为 Windows 内网地址或 0.0.0.0')
  }
  return bind
}

export async function apply(ctx) {
  const token = process.env.HCI_WINDOWS_SUBAGENT_TOKEN
  if (!token || !/^[A-Za-z0-9_-]{32,}$/.test(token)) throw new Error('需要至少 32 个 URL 安全字符的 HCI_WINDOWS_SUBAGENT_TOKEN')
  const publicUrl = process.env.HCI_WINDOWS_SUBAGENT_URL?.trim()
  const bind = resolveBindAddress(process.env, publicUrl)
  const cwd = process.env.HCI_WINDOWS_SUBAGENT_WORKSPACE
  if (!cwd || !isAbsolute(cwd) || !(await stat(cwd).catch(() => undefined))?.isDirectory()) {
    throw new Error('HCI_WINDOWS_SUBAGENT_WORKSPACE 必须是已存在目录的绝对路径')
  }
  await ctx.effect(() => ctx.agentPresets.register({
    id: preset, name: 'HCI Windows 只读复核', description: '只提供诊断方向和知识复核',
    plugins: [{ id: 'readonly-policy', name: fileURLToPath(new URL('./readonly.mjs', import.meta.url)) }],
  }))
  const logger = ctx.logger(name)
  const repairPreset = process.env.HCI_WINDOWS_REPAIR_PRESET?.trim()
  const repairWorkspace = repairPreset === undefined ? undefined : ctx.workspaceRegistry.create(cwd, '企微返修固定工作区')
  let ledger
  let repair
  if (repairPreset) {
    const directory = process.env.DSH_HOME || join(homedir(), '.dsh')
    await mkdir(directory, { recursive: true })
    ledger = new DatabaseSync(join(directory, 'hci-windows-repair.sqlite'))
    ledger.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS repair_receipt (request_id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL UNIQUE,
        trace_id TEXT NOT NULL, received_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'running', result_json TEXT)`)
    ledger.exec(`CREATE TABLE IF NOT EXISTS repair_session (
      ticket_id TEXT PRIMARY KEY, session_id TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'recovering',
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_json TEXT, pending_json TEXT
    );
    CREATE TABLE IF NOT EXISTS repair_message (
      request_id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL, message TEXT NOT NULL, message_hash TEXT,
      status TEXT NOT NULL, result_json TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );`)
    const repairSessionColumns = ledger.prepare('PRAGMA table_info(repair_session)').all().map(row => row.name)
    if (!repairSessionColumns.includes('status')) ledger.exec("ALTER TABLE repair_session ADD COLUMN status TEXT NOT NULL DEFAULT 'recovering'")
    if (!repairSessionColumns.includes('pending_json')) ledger.exec("ALTER TABLE repair_session ADD COLUMN pending_json TEXT")
    const columns = ledger.prepare('PRAGMA table_info(repair_receipt)').all().map(row => row.name)
    if (!columns.includes('status')) ledger.exec("ALTER TABLE repair_receipt ADD COLUMN status TEXT NOT NULL DEFAULT 'interrupted'")
    if (!columns.includes('result_json')) ledger.exec('ALTER TABLE repair_receipt ADD COLUMN result_json TEXT')
    const repairMessageColumns = ledger.prepare('PRAGMA table_info(repair_message)').all().map(row => row.name)
    if (!repairMessageColumns.includes('message_hash')) ledger.exec('ALTER TABLE repair_message ADD COLUMN message_hash TEXT')
    ledger.exec("UPDATE repair_receipt SET status='interrupted' WHERE status='running'")
    const insert = ledger.prepare("INSERT OR IGNORE INTO repair_receipt(request_id,ticket_id,trace_id,received_at,status) VALUES(?,?,?,?,'running')")
    repair = {
      reserve: (id, ticket) => insert.run(id, ticket, id.replaceAll('-', ''), Date.now()).changes === 1,
      execute: agentExecutor(ctx, cwd, repairPreset, repairWorkspace),
      status: id => {
        const row = ledger.prepare('SELECT status, result_json FROM repair_receipt WHERE request_id=?').get(id)
        return row ? row.result_json ? JSON.parse(row.result_json)
          : row.status === 'interrupted' ? { stopReason: 'error', text: '', sessionId: id, interrupted: true }
            : { status: row.status, sessionId: id } : undefined
      },
      finish: (id, result) => ledger.prepare('UPDATE repair_receipt SET status=?, result_json=? WHERE request_id=?')
        .run('finished', JSON.stringify(result), id),
    }
  }
  const repairSession = repairPreset ? createRepairSessionManager({
    ctx, cwd, repairPreset, logger, workspacePromise: repairWorkspace,
    ledger: ledger === undefined ? undefined : {
      getSession: ticket => ledger.prepare('SELECT session_id AS sessionId,status,last_json AS lastJson,pending_json AS pendingJson FROM repair_session WHERE ticket_id=?').get(ticket)
        ? (() => { const row = ledger.prepare('SELECT session_id AS sessionId,status,last_json AS lastJson,pending_json AS pendingJson FROM repair_session WHERE ticket_id=?').get(ticket); return { sessionId: String(row.sessionId), status: String(row.status), ...(row.lastJson ? { last: JSON.parse(String(row.lastJson)) } : {}), ...(row.pendingJson ? { pending: JSON.parse(String(row.pendingJson)) } : {}) } })()
        : undefined,
      saveSession: (ticket, sessionId) => ledger.prepare(`INSERT INTO repair_session(ticket_id,session_id,status,created_at,updated_at) VALUES(?,?,?,?,?)
        ON CONFLICT(ticket_id) DO UPDATE SET updated_at=excluded.updated_at`).run(ticket, sessionId, 'recovering', Date.now(), Date.now()),
      saveStatus: (ticket, status) => ledger.prepare('UPDATE repair_session SET status=?,updated_at=? WHERE ticket_id=?').run(status, Date.now(), ticket),
      saveLast: (ticket, last) => ledger.prepare('UPDATE repair_session SET last_json=?,updated_at=? WHERE ticket_id=?').run(JSON.stringify(last), Date.now(), ticket),
      savePending: (ticket, pending) => ledger.prepare('UPDATE repair_session SET pending_json=?,updated_at=? WHERE ticket_id=?').run(JSON.stringify(pending), Date.now(), ticket),
      seenMessage: requestId => Boolean(ledger.prepare('SELECT 1 FROM repair_message WHERE request_id=?').get(requestId)),
      getMessageMeta: requestId => {
        const row = ledger.prepare('SELECT ticket_id AS ticketId,message,message_hash AS messageHash FROM repair_message WHERE request_id=?').get(requestId)
        return row ? { ticketId: String(row.ticketId), messageHash: String(row.messageHash ?? digest(String(row.message)).toString('hex')) } : undefined
      },
      getMessage: requestId => {
        const row = ledger.prepare('SELECT result_json FROM repair_message WHERE request_id=?').get(requestId)
        return row?.result_json ? JSON.parse(String(row.result_json)) : undefined
      },
      recordMessage: (requestId, ticket, message, messageHash) => ledger.prepare(`INSERT INTO repair_message(request_id,ticket_id,message,message_hash,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`)
        .run(requestId, ticket, message, messageHash, 'running', Date.now(), Date.now()),
      finishMessage: (requestId, result) => {
        const row = ledger.prepare('SELECT ticket_id FROM repair_message WHERE request_id=?').get(requestId)
        ledger.prepare('UPDATE repair_message SET status=?,result_json=?,updated_at=? WHERE request_id=?')
          .run(result.stopReason === 'error' ? 'error' : 'completed', JSON.stringify(result), Date.now(), requestId)
        if (row) ledger.prepare('UPDATE repair_session SET updated_at=?,last_json=? WHERE ticket_id=?')
          .run(Date.now(), JSON.stringify(result), row.ticket_id)
      },
    },
  }) : undefined
  const bridge = createBridge({ token, execute: agentExecutor(ctx, cwd), repair, repairSession, logger })
  ctx.effect(() => async () => { await repairSession?.close(); await bridge.close(); ledger?.close() })
  const listen = once(bridge.server, 'listening')
  bridge.server.listen(3091, bind)
  await listen
  logger.info(`Windows DSH 任务桥接已监听 ${bind}:3091`)
}
