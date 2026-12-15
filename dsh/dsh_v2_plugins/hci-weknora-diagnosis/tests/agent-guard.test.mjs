import assert from 'node:assert/strict'
import test from 'node:test'
import { apply, TOOL_NAMES } from '../integration/agent-guard.mjs'

test('root can orchestrate while direct children only use HCI read tools', () => {
  assert.ok(!TOOL_NAMES.includes('mcp__hci_weknora__support_vdi_check'))
  assert.ok(TOOL_NAMES.includes('mcp__hci_weknora__support_packet_analyze'))
  assert.ok(TOOL_NAMES.includes('mcp__hci_weknora__support_dump_analyze'))
  assert.ok(TOOL_NAMES.includes('mcp__hci_weknora__support_evtx_analyze'))
  assert.ok(TOOL_NAMES.includes('mcp__hci_weknora__support_etl_analyze'))
  assert.ok(TOOL_NAMES.includes('mcp__hci_weknora__support_procmon_analyze'))
  const guards = []
  const denied = []
  const sections = []
  const prompt = {
    getSectionOrder: name => { assert.equal(name, 'TOOL_WORKFLOW'); return 200 },
    section: value => sections.push(value),
  }
  const listeners = new Map()
  const ctx = { on: (event, listener) => listeners.set(event, listener), systemPrompt: prompt, tools: {
    presentAs: value => assert.equal(value, 'native'),
    schemas: () => [{ name: 'subagent' }, { name: 'workflow' }, { name: 'bash' }],
    restrict: value => denied.push(...value.deny),
    guard: value => guards.push(value),
  } }
  apply(ctx)
  listeners.get('agent/created')({ agent: { ctx: { systemPrompt: prompt } } })
  assert.match(sections.find(section => section.name === 'tool:workflow').text, /独立只读取证/)
  assert.match(sections.find(section => section.name === 'hci:investigation-efficiency').text, /citation_templates/)
  assert.match(sections.find(section => section.name === 'hci:specialized-analysis').text, /VDI_HCI_CHECK\.md.*同步做有界 HCI 底座核查/u)
  assert.match(sections.find(section => section.name === 'hci:specialized-analysis').text, /vdi\/CONNECTION_MODES\.md.*逐段取证/u)
  assert.match(sections.find(section => section.name === 'hci:specialized-analysis').text, /hci\/COLLECTION_MODULES\.md.*other 是独立默认专项/u)
  assert.match(sections.find(section => section.name === 'hci:specialized-analysis').text, /support_evtx_analyze.*support_etl_analyze.*support_procmon_analyze/u)
  assert.match(sections.find(section => section.name === 'vdi:log-reading').text, /support_evtx_analyze、support_etl_analyze、support_procmon_analyze/u)
  assert.deepEqual(denied.sort(), ['bash', 'subagent'])
  assert.equal(guards[0]({ name: 'workflow', agent: { session: { header: {} } } }), undefined)
  assert.match(guards[0]({ name: 'subagent' }), /bounded workflow/)
  const child = { session: { header: { origin: 'subagent', delegationDepth: 1, parentSession: 'root' } } }
  assert.equal(guards[0]({ name: 'mcp__hci_weknora__support_read', agent: child }), undefined)
  assert.equal(guards[0]({ name: 'mcp__hci_weknora__rule_asset_read', agent: child }), undefined)
  assert.equal(guards[0]({ name: 'structured_output', agent: child }), undefined)
  assert.match(guards[0]({ name: 'workflow', agent: child }), /read-only/)
  assert.match(guards[0]({ name: 'hci_finalize', agent: child }), /read-only/)
  assert.match(guards[0]({ name: 'mcp__hci_weknora__support_read', agent: { session: { header: { origin: 'subagent', delegationDepth: 2, parentSession: 'child' } } } }), /direct workflow children/)
  assert.match(guards[0]({ name: 'bash', agent: { session: { header: {} } } }), /support tools/)
  assert.equal(guards.length, 2)
})

test('root must publish a 云小服 and default WeKnora plan before formal evidence', () => {
  const guards = []
  const ctx = { on: () => undefined, tools: {
    presentAs: () => undefined,
    schemas: () => [],
    restrict: () => undefined,
    guard: value => guards.push(value),
  } }
  apply(ctx)
  const events = assistant => [
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '迁移失败，查原因' }] } },
    ...(assistant ? [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: assistant }] } } }] : []),
  ]
  const agent = assistant => ({ session: { header: {}, snapshotEvents: () => events(assistant) } })
  const gate = guards[1]

  assert.equal(gate({ name: 'hci_kb_list_knowledge_bases', agent: agent() }), undefined)
  assert.equal(gate({ name: 'mcp__hci_weknora__support_inventory', agent: agent() }), undefined)
  assert.equal(gate({ name: 'hci_quick_ask', agent: agent() }), undefined)
  assert.match(gate({ name: 'mcp__hci_weknora__support_search', agent: agent() }), /案例候选/)

  const visible = '## 初始排查计划\n### 诊断起点\n- 故障现象：迁移失败\n- 诊断对象：主机 A\n### 云小服 初步推测\n| 可能原因 | 验证目标与区分判据 |\n|---|---|\n| 网络 | 验证目标：读取连接错误 |\n### 案例候选\n| 案例候选 | 验证目标 |\n|---|---|\n| 历史案例 A | 核对适用条件 |'
  assert.equal(gate({ name: 'mcp__hci_weknora__support_search', agent: agent(visible) }), undefined)
  assert.equal(gate({ name: 'mcp__hci_weknora__support_search', agent: agent(visible.replace('## 初始排查计划\n### 诊断起点', '## 诊断起点')) }), undefined)
})

test('explicitly disabled WeKnora search requires only the visible 云小服 plan', () => {
  const guards = []
  const ctx = { on: () => undefined, tools: {
    presentAs: () => undefined,
    schemas: () => [], restrict: () => undefined, guard: value => guards.push(value),
  } }
  apply(ctx)
  const visible = '## 初始排查计划\n### 诊断起点\n- 故障现象：迁移失败\n- 诊断对象：主机 A\n### 云小服 初步推测\n| 可能原因 | 验证目标与区分判据 |\n|---|---|\n| 配置 | 验证目标：核对配置 |\nWeKnora 排查思路检索：已关闭'
  const agent = { session: { header: {}, snapshotEvents: () => [
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'weknora排查思路是否检索：否\n迁移失败，查原因' }] } },
    { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: visible }] } } },
  ] } }
  assert.equal(guards[1]({ name: 'mcp__hci_weknora__support_search', agent }), undefined)
})
