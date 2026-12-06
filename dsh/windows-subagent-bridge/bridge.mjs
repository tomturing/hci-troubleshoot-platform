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

export function createBridge({ token, execute, repair, logger, timeoutMs = 60_000 }) {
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

export function agentExecutor(ctx, cwd, repairPreset) {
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
        const workspace = await ctx.workspaceRegistry.create(cwd, '返修任务')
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

function resolveBindAddress(env, publicUrl) {
  const bind = env.HCI_WINDOWS_SUBAGENT_BIND?.trim() || '127.0.0.1'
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
  if (!publicUrl) throw new Error('需要配置 HCI_WINDOWS_SUBAGENT_URL')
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
  let ledger
  let repair
  if (repairPreset) {
    const directory = process.env.DSH_HOME || join(homedir(), '.dsh')
    await mkdir(directory, { recursive: true })
    ledger = new DatabaseSync(join(directory, 'hci-windows-repair.sqlite'))
    ledger.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS repair_receipt (request_id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL UNIQUE,
        trace_id TEXT NOT NULL, received_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'running', result_json TEXT)`)
    const columns = ledger.prepare('PRAGMA table_info(repair_receipt)').all().map(row => row.name)
    if (!columns.includes('status')) ledger.exec("ALTER TABLE repair_receipt ADD COLUMN status TEXT NOT NULL DEFAULT 'interrupted'")
    if (!columns.includes('result_json')) ledger.exec('ALTER TABLE repair_receipt ADD COLUMN result_json TEXT')
    ledger.exec("UPDATE repair_receipt SET status='interrupted' WHERE status='running'")
    const insert = ledger.prepare("INSERT OR IGNORE INTO repair_receipt(request_id,ticket_id,trace_id,received_at,status) VALUES(?,?,?,?,'running')")
    repair = {
      reserve: (id, ticket) => insert.run(id, ticket, id.replaceAll('-', ''), Date.now()).changes === 1,
      execute: agentExecutor(ctx, cwd, repairPreset),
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
  const bridge = createBridge({ token, execute: agentExecutor(ctx, cwd), repair, logger })
  ctx.effect(() => async () => { await bridge.close(); ledger?.close() })
  const listen = once(bridge.server, 'listening')
  bridge.server.listen(3091, bind)
  await listen
  logger.info(`Windows DSH 任务桥接已监听 ${bind}:3091`)
}
