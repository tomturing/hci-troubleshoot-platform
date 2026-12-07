import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, mkdir, writeFile, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { HciCaseCore } from '../integration/case-core.mjs'
import { createPlanGate, visiblePlanState } from '../integration/plan-gate.mjs'
import { issueContext, investigationSetting } from '../integration/diagnosis-context.mjs'
import { apply, validateSummary } from '../integration/flow-gate.mjs'
import { validateClaims } from '../integration/claim-validation.mjs'
import { read } from '../integration/evidence-tools.mjs'

const user = (text, id) => ({ type: 'user/message', data: { id, source: { kind: 'user' }, content: [{ type: 'text', text }] } })
const plan = cases => ({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text:
  '## 初始排查计划\n### 诊断起点\n### 云小服 初步推测\n可能原因和验证目标\n' + (cases ? '### 案例候选' : '') }] } } })
const agent = events => ({ session: { header: {}, events } })

test('review, new material, continuation and per-turn switches reuse the accepted issue plan', () => {
  for (const text of ['继续', '你的时间线是不是搞错了', '日志齐了，重新全面排查原因', '那两台是否更早就离线，看看告警日志']) {
    const a = agent([user('故障查原因'), plan(true), user(text)])
    assert.equal(visiblePlanState(a).ready, true)
    assert.equal(createPlanGate()({ name: 'mcp__hci_weknora__support_read', agent: a }), undefined)
  }
  const a = agent([user('weknora排查思路是否检索：否\n故障查原因'), plan(false), user('继续')])
  assert.equal(visiblePlanState(a).ready, true)
  assert.equal(investigationSetting(a), true)
  assert.equal(visiblePlanState(agent([user('故障查原因'), user('继续')])).ready, false)
})

test('new issue has its own plan and preflight allowance without resetting on a repeated task marker', () => {
  const events = [user('[WeCom log task directory: "Q1"]\n故障查原因', 'u1')]
  const a = agent(events)
  const gate = createPlanGate()
  assert.equal(gate({ name: 'hci_quick_ask', agent: a }), undefined)
  events.push(plan(true), user('[WeCom log task directory: "Q1"]\n继续查离线原因', 'u2'))
  assert.equal(visiblePlanState(a).ready, true)
  events.push(user('新问题：虚拟机备份失败，查原因', 'u3'))
  assert.equal(issueContext(a).issueKey, 'u3')
  assert.equal(visiblePlanState(a).ready, false)
  assert.equal(gate({ name: 'hci_quick_ask', agent: a }), undefined)
  assert.match(gate({ name: 'mcp__hci_weknora__support_read', agent: a }), /初始排查计划/)
})

test('one WeCom group keeps the initial plan across every follow-up', () => {
  const a = { ...agent([
    user('eth4 和 eth5 都 down，查原因', 'u1'), plan(true),
    user('新问题：补充 eth5 的时间线', 'u2'),
  ]), id: 'wecom-v2-group-1c30671fcac9bfae73ee85666790ccb9',
  ctx: { get: () => ({ getDiagnosisState: () => ({ status: 'delivered', text: plan(true).data.message.content[0].text }), saveDiagnosisState: () => undefined }) } }
  assert.equal(issueContext(a).issueKey, 'initial')
  assert.equal(visiblePlanState(a).ready, true)
  assert.equal(createPlanGate()({ name: 'mcp__hci_weknora__support_read', agent: a }), undefined)
})

test('企微群后续切换案例检索开关不使已交付计划失效', () => {
  const text = plan(false).data.message.content[0].text + '\nWeKnora 排查思路检索：已关闭'
  const a = { ...agent([
    user('weknora排查思路是否检索：否\n故障查原因', 'u1'), plan(false),
    user('weknora排查思路是否检索：是\n继续', 'u2'),
  ]), id: 'wecom-v2-group-1c30671fcac9bfae73ee85666790ccb9',
  ctx: { get: () => ({ getDiagnosisState: () => ({ status: 'delivered', text }), saveDiagnosisState: () => undefined }) } }
  assert.equal(visiblePlanState(a).ready, true)
})

test('已绑定工单群的“迁移卡住原因”在首轮必须先展示计划', () => {
  const a = { ...agent([user('迁移虚拟机从12.05日10.09开始，今天还没结束，卡在这里，请分析迁移卡住原因', 'u1')]),
    id: 'wecom-v2-group-d76d93cce142b4233ad2a87620bb24ca',
    ctx: { get: () => ({ getDiagnosisState: () => undefined, saveDiagnosisState: () => undefined }) } }
  assert.equal(issueContext(a).diagnosis, false)
  assert.equal(visiblePlanState(a).required, true)
  assert.equal(visiblePlanState(a).ready, false)
  assert.match(createPlanGate()({ name: 'mcp__hci_weknora__support_search', agent: a }), /初始排查计划/)
  assert.match(createPlanGate()({ name: 'future_unregistered_tool', agent: a }), /初始排查计划/)
  a.session.events.push(plan(true))
  assert.equal(visiblePlanState(a).ready, false)
  a.ctx.get = () => ({ getDiagnosisState: () => ({ status: 'delivered', text: plan(true).data.message.content[0].text }), saveDiagnosisState: () => undefined })
  assert.equal(visiblePlanState(a).ready, true)
})

test('plan is recovered after compaction and process restart from a durable issue record', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-resume-'))
  try {
    let core = new HciCaseCore(resolve(root, 'case.db'))
    const ctx = { get: key => key === 'hciCaseCore' ? core : undefined }
    const a = { ...agent([user('故障查原因'), plan(true)]), id: 's1', ctx }
    assert.equal(visiblePlanState(a).ready, true)
    core.db.close()
    core = new HciCaseCore(resolve(root, 'case.db'))
    const resumed = { ...agent([user('继续查离线原因')]), id: 's1', ctx }
    assert.equal(visiblePlanState(resumed).ready, true)
    assert.equal(visiblePlanState({ ...resumed, id: 's2' }).ready, false)
    const nextIssue = { ...a, session: { header: {}, events: [user('新问题：备份失败查原因', 'next-issue'), plan(true)] } }
    assert.equal(visiblePlanState(nextIssue).ready, true)
    const compacted = { ...a, session: { header: {}, events: [user('继续')] } }
    assert.equal(visiblePlanState(compacted).issueKey, 'next-issue')
    assert.equal(visiblePlanState(compacted).ready, true)
    core.db.close()
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('legacy successful tool events restore evidence but summaries and other issues do not', () => {
  const events = [user('故障查原因'),
    { type: 'tool/call', data: { callId: 'read-1', name: 'mcp__hci_weknora__support_read', arguments: '{"path":"a.log"}' } },
    { type: 'tool/result', data: { message: { toolCallId: 'read-1', content: [{ type: 'text', text: JSON.stringify({ citation_id: 'E1', path: 'a.log', lines: [{ line: 1, text: '2026-12-03 node-a was detected offline' }] }) }] } } },
    user('继续核实时间')]
  const a = agent(events)
  const summary = 'a.log\n\x60\x60\x60\n2026-12-03 node-a was detected offline\n\x60\x60\x60'
  assert.equal(validateSummary(a, summary, 'confirmed').valid, true)
  events.push(user('新问题：另外一个故障', 'new'))
  assert.equal(validateSummary(a, summary, 'confirmed').valid, false)
})

test('claims cannot expand two-node observations to four-node confirmed conclusions', () => {
  const records = new Map([['E1', { path: 'node-a/bmc.log', lines: ['node-a power up; node-b power up'] }]])
  const claim = { statement: '四台同时掉电', subjects: ['node-a', 'node-b', 'node-c', 'node-d'], status: 'confirmed',
    level: 'mechanism', time_basis: 'occurrence', evidence_ids: ['E1'], counter_evidence_ids: [], limitations: [] }
  assert.match(validateClaims([claim], records, claim.statement).join('\n'), /node-c.*不能扩大/)
  assert.match(validateClaims([{ ...claim, evidence_ids: ['E-other-case'] }], records, claim.statement).join('\n'), /未回读/)
  assert.match(validateClaims([{ ...claim, subjects: ['node'] }], records, claim.statement).join('\n'), /不能扩大确认范围/)
})

test('durable evidence survives restart, focused answers are validated, changed sources need a new read', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-ledger-resume-'))
  try {
    await mkdir(resolve(root, 'Q1'))
    await writeFile(resolve(root, 'Q1/a.log'), '2026-12-03 node-a was detected offline\n')
    let core = new HciCaseCore(resolve(root, 'case.db'))
    const fixture = () => {
      const tools = new Map()
      let middleware
      apply({ tools: { guard: () => undefined, register: tool => tools.set(tool.name, tool) },
        get: key => key === 'hciCaseCore' ? core : undefined,
        on: (_name, callback) => { middleware = callback } }, { workspaceRoot: root })
      const a = { id: 's1', session: { header: { wecomTaskDirectory: 'Q1' }, events: [user('故障查原因')] },
        ctx: { get: key => key === 'hciCaseCore' ? core : undefined } }
      return { tools, middleware, a }
    }
    let { middleware, a } = fixture()
    const payload = await read({ root: await realpath(resolve(root, 'Q1')) }, { path: 'a.log' })
    await middleware({ name: 'mcp__hci_weknora__support_read', arguments: { path: 'a.log' }, agent: a }, async () => ({ value: payload }))
    core.db.close()
    core = new HciCaseCore(resolve(root, 'case.db'))
    const restored = fixture()
    assert.equal(validateSummary(restored.a, `a.log\n\x60\x60\x60\n${payload.lines[0].text}\n\x60\x60\x60`, 'probable').valid, true)
    const summary = `node-a被检测为离线\na.log\n\x60\x60\x60\n${payload.lines[0].text}\n\x60\x60\x60`
    const args = { output_kind: 'answer', summary, root_cause_status: 'probable', claims: [{
      statement: 'node-a被检测为离线', subjects: ['node-a'], status: 'confirmed', level: 'observation', time_basis: 'detection',
      evidence_ids: [payload.citation_id], counter_evidence_ids: [], limitations: [],
    }] }
    assert.equal((await restored.tools.get('hci_finalize').execute(args, { agent: restored.a })).validated, true)
    assert.equal(core.getCase('s1').reports.length, 0)
    await writeFile(resolve(root, 'Q1/a.log'), '2026-12-03 node-a new material\n')
    const stale = await restored.tools.get('hci_finalize').execute(args, { agent: restored.a })
    assert.equal(stale.validated, false)
    assert.match(stale.errors.join('\n'), /来源已变化/)
    core.db.close()
  } finally { await rm(root, { recursive: true, force: true }) }
})
