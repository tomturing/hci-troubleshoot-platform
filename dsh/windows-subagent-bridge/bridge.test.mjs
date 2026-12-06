import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { agentExecutor, createBridge } from './bridge.mjs'
import { apply as configureReadonly } from './readonly.mjs'
import { bridgeConfig, createProvider, optionalBridgeConfig } from '../dsh_v2_plugins/hci-weknora-diagnosis/integration/windows-provider.mjs'
import { apply as installConsultTool } from '../dsh_v2_plugins/hci-weknora-diagnosis/integration/windows-consult.mjs'

const token = 'windows-bridge-test-token-000000000001'
const logger = { info() {}, warn() {} }
const successful = { stopReason: 'completed', text: '候选机制与验证点' }
const headers = { authorization: `Bearer ${token}` }

async function startBridge(t, execute, timeoutMs) {
  const bridge = createBridge({ token, execute, logger, timeoutMs })
  const listening = once(bridge.server, 'listening')
  bridge.server.listen(0, '127.0.0.1')
  await listening
  t.after(() => bridge.close())
  const url = `http://127.0.0.1:${bridge.server.address().port}/v1/tasks`
  return { url, provider: createProvider(bridgeConfig({ HCI_WINDOWS_SUBAGENT_URL: url, HCI_WINDOWS_SUBAGENT_TOKEN: token }), logger) }
}

function waitForAbort(signal) {
  if (signal.aborted) return Promise.resolve()
  return new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
}

test('实际 HTTP 往返只传一条问题，并拒绝未授权、额外输入及任务重放', async t => {
  let received
  const { url, provider } = await startBridge(t, async question => {
    received = question
    return successful
  })
  const endpoint = `${url}/${randomUUID()}`
  assert.equal((await fetch(`${url}/health`)).status, 401)
  assert.equal((await fetch(`${url}/health`, { headers })).status, 200)
  assert.equal((await fetch(endpoint, { method: 'PUT', headers, body: JSON.stringify({ question: '复核', cwd: '/secret' }) })).status, 400)
  const run = await provider.start({
    prompt: [{ type: 'text', text: '复核一个现象' }], signal: new AbortController().signal,
    parent: { session: 'secret' }, cwd: '/private',
  })
  assert.deepEqual(await run.result, { stopReason: 'completed', output: [{ type: 'text', text: successful.text }] })
  await run.dispose()
  assert.equal(received, '复核一个现象')
  assert.equal((await fetch(`${url}/${run.id}`, { method: 'PUT', headers, body: JSON.stringify({ question: '重放' }) })).status, 409)
})

test('平台可以使用 Windows 内网 HTTP 直连地址', () => {
  const config = bridgeConfig({
    HCI_WINDOWS_SUBAGENT_URL: 'http://192.168.1.20:3091/v1/tasks',
    HCI_WINDOWS_SUBAGENT_TOKEN: token,
  })
  assert.equal(config.url, 'http://192.168.1.20:3091/v1/tasks')
  assert.equal(config.token, token)
})

test('Windows 配置错误只禁用可选接入', () => {
  assert.equal(optionalBridgeConfig({
    HCI_WINDOWS_SUBAGENT_URL: 'http://192.168.1.20:3091/v1/tasks', HCI_WINDOWS_SUBAGENT_TOKEN: 'bad',
  }), undefined)
})

test('父端取消等待 Windows 任务清理，两次 dispose 共享结果', async t => {
  const started = Promise.withResolvers()
  const cleanup = Promise.withResolvers()
  const { provider } = await startBridge(t, async (_question, signal) => {
    started.resolve()
    await waitForAbort(signal)
    await cleanup.promise
    return { stopReason: 'aborted', text: '' }
  })
  const run = await provider.start({ prompt: [{ type: 'text', text: '复核' }], signal: new AbortController().signal })
  await started.promise
  const disposal = run.dispose()
  assert.equal(run.dispose(), disposal)
  assert.equal((await run.result).stopReason, 'aborted')
  cleanup.resolve()
  await disposal
})

test('Windows 侧超时终止任务并返回失败终态', async t => {
  const { provider } = await startBridge(t, async (_question, signal) => {
    await waitForAbort(signal)
    return { stopReason: 'aborted', text: '' }
  }, 20)
  const run = await provider.start({ prompt: [{ type: 'text', text: '复核' }], signal: new AbortController().signal })
  assert.equal((await run.result).stopReason, 'aborted')
  await run.dispose()
})

test('启用的 Windows 工具从宿主固定选择 provider，并清理 workflow', async () => {
  let tool, request, disposed
  installConsultTool({
    tools: { register: definition => { tool = definition } },
    workflowEngine: { start: value => {
      request = value
      return { result: Promise.resolve({ stopReason: 'completed', value: successful.text }), dispose: async () => { disposed = true } }
    } },
  })
  const parent = {}
  assert.deepEqual(await tool.execute({ question: '复核' }, { agent: parent }), { advice: successful.text })
  assert.equal(request.parent, parent)
  assert.equal(request.subagentProvider, 'windows-dsh')
  assert.equal(request.maxTotalAgents, 1)
  assert.deepEqual(request.args, { question: '复核' })
  assert.equal(disposed, true)
})

test('Windows 会话挂载持久预设，收口后释放独立 Agent', async () => {
  let options, message, disposed, preset
  const agent = {
    followup(value) { message = value },
    whenIdle: async () => {},
    session: { snapshotEvents: () => [
      { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: successful.text }] } } },
      { type: 'turn/end', data: { reason: { kind: 'completed' } } },
    ] },
  }
  const ctx = {
    agentDefaultModel: { currentSelection: () => ({ provider: 'local', model: 'configured' }) },
    agentPresets: { mount: async (_ctx, id) => { preset = id } },
    agents: { create: async value => {
      options = value
      await value.setup({})
      return { agent, dispose: async () => { disposed = true } }
    } },
  }
  assert.deepEqual(await agentExecutor(ctx, 'configured-workspace')('复核', new AbortController().signal), successful)
  assert.equal(preset, options.meta.agentPreset)
  assert.equal(options.meta.cwd, 'configured-workspace')
  assert.equal(message.content[0].text, '复核')
  assert.equal(disposed, true)
  let guard
  configureReadonly({
    tools: { presentAs() {}, schemas: () => [{ name: 'bash' }], restrict: value => assert.deepEqual(value, { allow: [] }), guard: value => { guard = value } },
    systemPrompt: { section() {} },
  })
  for (const name of ['bash', 'write', 'workflow', 'subagent']) assert.ok(guard({ name }))
})

test('返修从 HTTP 接收工单号，并仅向 Windows 发送固定的一条消息', async t => {
  const ticketId = 'Q2026120400001'
  const id = randomUUID()
  let text
  const states = new Map()
  const bridge = createBridge({ token, execute: async () => successful, logger, repair: {
    reserve: (requestId, ticket) => { states.set(requestId, { status: 'running', sessionId: requestId }); return ticket === ticketId },
    status: requestId => states.get(requestId),
    finish: (requestId, result) => states.set(requestId, result),
    execute: async (prompt, _signal, sessionId) => {
      text = prompt
      return { stopReason: 'completed', text: `返修成功 ${ticketId}`, sessionId }
    },
  } })
  const listening = once(bridge.server, 'listening')
  bridge.server.listen(0, '127.0.0.1')
  await listening
  t.after(() => bridge.close())
  const url = `http://127.0.0.1:${bridge.server.address().port}/v1/tasks`
  const { repairClient } = await import('../dsh_v2_plugins/hci-weknora-diagnosis/integration/windows-repair.mjs')
  const result = await repairClient({ url, token }, fetch, 5)({ id, ticket_id: ticketId }, AbortSignal.timeout(1000))
  assert.deepEqual(result, { status: 'succeeded', sessionId: id })
  assert.equal(text, `返修工单${ticketId}`)
  assert.equal((await fetch(`${url.replace('tasks', 'repairs')}/${id}`, { method: 'PUT', headers, body: JSON.stringify({ ticketId }) })).status, 200)
})

test('长任务先受理，状态查询在结束后返回同一会话结果', async t => {
  const id = randomUUID()
  const ticketId = 'Q2026120400002'
  const deferred = Promise.withResolvers()
  const states = new Map()
  const bridge = createBridge({ token, execute: async () => successful, logger, repair: {
    reserve: requestId => { states.set(requestId, { status: 'running', sessionId: requestId }); return true },
    status: requestId => states.get(requestId),
    finish: (requestId, result) => states.set(requestId, result),
    execute: async () => deferred.promise,
  } })
  bridge.server.listen(0, '127.0.0.1')
  await once(bridge.server, 'listening')
  t.after(() => bridge.close())
  const endpoint = `http://127.0.0.1:${bridge.server.address().port}/v1/repairs/${id}`
  const accepted = await fetch(endpoint, { method: 'PUT', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ ticketId }) })
  assert.equal(accepted.status, 202)
  assert.deepEqual(await accepted.json(), { status: 'running', sessionId: id })
  assert.deepEqual(await (await fetch(endpoint, { headers })).json(), { status: 'running', sessionId: id })
  deferred.resolve({ stopReason: 'completed', text: `返修成功 ${ticketId}`, sessionId: id })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal((await (await fetch(endpoint, { headers })).json()).stopReason, 'completed')
})

test('Windows 地址不可达时立即返回异常，不进入长期轮询', async () => {
  const { repairClient } = await import('../dsh_v2_plugins/hci-weknora-diagnosis/integration/windows-repair.mjs')
  const result = await repairClient(
    { url: 'http://windows.invalid:3091/v1/tasks', token },
    async () => { throw new Error('connect failed') },
    5,
  )({ id: randomUUID(), ticket_id: 'Q2026120400003' }, new AbortController().signal)
  assert.deepEqual(result, { status: 'abnormal', reason: 'transport_acceptance_unknown' })
})

test('Windows 返修遇到交互会立即取消并保留 Desktop 会话', async () => {
  const handlers = new Map()
  const waiting = Promise.withResolvers()
  const ticketId = 'Q2026120400001'
  const id = randomUUID()
  let retained = false
  let message
  const agent = {
    ctx: {
      systemPrompt: { section() {} },
      on(event, handler) { handlers.set(event, handler); return () => handlers.delete(event) },
    },
    followup(value) { message = value; handlers.get('user-questions/request')() },
    cancel() { waiting.resolve() },
    whenIdle: () => waiting.promise,
    session: { snapshotEvents: () => [] },
  }
  const ctx = {
    on: () => () => {},
    workspaceRegistry: { create: async path => { assert.equal(path, 'configured-workspace'); return { id: 'repair-workspace' } } },
    sessionController: { create: async options => {
      assert.equal(options.workspaceId, 'repair-workspace')
      assert.equal(options.agentPreset, 'configured-repair')
      retained = true
      return { sessionId: options.sessionId }
    } },
    agents: { get: sessionId => sessionId === id ? agent : undefined },
  }
  const command = `返修工单${ticketId}`
  const result = await agentExecutor(ctx, 'configured-workspace', 'configured-repair')(command, AbortSignal.timeout(1000), id, ticketId)
  assert.equal(message.content[0].text, command)
  assert.deepEqual(result, { stopReason: 'aborted', text: '', interaction: true, sessionId: id })
  assert.equal(handlers.size, 0)
  assert.equal(retained, true)
})

test('返修轮询间隔读取平台配置并拒绝无效值', async () => {
  const { repairPollInterval } = await import('../dsh_v2_plugins/hci-weknora-diagnosis/integration/windows-repair.mjs')
  assert.equal(repairPollInterval({}), 10_000)
  assert.equal(repairPollInterval({ HCI_WINDOWS_REPAIR_POLL_INTERVAL_MS: '30000' }), 30_000)
  assert.throws(() => repairPollInterval({ HCI_WINDOWS_REPAIR_POLL_INTERVAL_MS: '0' }))
  assert.throws(() => repairPollInterval({ HCI_WINDOWS_REPAIR_POLL_INTERVAL_MS: 'abc' }))
})

test('会话结束、疑问、否定语义和工单不匹配均不判为成功', async () => {
  const { classifyRepair } = await import('../dsh_v2_plugins/hci-weknora-diagnosis/integration/windows-repair.mjs')
  const ticket = 'Q2026120400001'
  const sessionId = randomUUID()
  for (const text of ['操作已发起', '返修未成功', '返修成功 Q2026120400002', '请确认硬盘序列号？', '返修成功\n请补信息']) {
    assert.equal(classifyRepair({ stopReason: 'completed', text, sessionId }, ticket).status, 'abnormal')
  }
  assert.equal(classifyRepair({ stopReason: 'completed', text: `返修失败 ${ticket}`, sessionId }, ticket).status, 'failed')
  assert.equal(classifyRepair({ stopReason: 'completed', text: `返修成功 ${ticket}`, sessionId, interaction: true }, ticket).reason, 'interaction')
})
