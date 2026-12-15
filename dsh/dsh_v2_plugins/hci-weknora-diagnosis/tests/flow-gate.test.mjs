import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { copyFile, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { apply, investigationKbSearchEnabled, validateSummary } from '../integration/flow-gate.mjs'
import { etlAnalyze, evtxAnalyze, procmonAnalyze } from '../integration/specialized-tools.mjs'

const windowsToolsRoot = resolve(import.meta.dirname, '../../../offline-tools/windows-log-tools')
const windowsAnalyzerConfig = {
  windowsToolsRoot,
  windowsToolsPythonPath: 'python3',
  windowsToolsExtraPaths: [
    'python_evtx-0.8.0-py3-none-any.whl',
    'hexdump-3.3-py3-none-any.whl',
    'etl_parser-1.0.1-py3-none-any.whl',
    'construct-2.10.70-py3-none-any.whl',
  ].map(name => resolve(windowsToolsRoot, 'vendor', name)),
}
const python3Available = spawnSync('python3', ['--version'], { stdio: 'ignore' }).status === 0

function fixture(overrides = {}) {
  const guards = []
  const middleware = []
  const registered = new Map()
  const ctx = {
    tools: {
      guard: value => guards.push(value),
      register: value => registered.set(value.name, value),
    },
    on: (name, value) => {
      assert.equal(name, 'tools/execute')
      middleware.push(value)
    },
  }
  apply(ctx, {
    caseKnowledgeBaseIds: ['kb-cases'],
    playbookKnowledgeBaseIds: ['kb-playbooks'],
    caseTopN: 3,
    playbookTopN: 2,
    ...overrides,
  })
  return { guards, middleware, registered, ctx }
}

function assertLosslessJson(value, path = '$') {
  if (value === undefined) assert.fail(`${path} must not be undefined`)
  if (typeof value === 'number') assert.ok(Number.isFinite(value), `${path} must be finite`)
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertLosslessJson(item, `${path}[${index}]`))
    return
  }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) assertLosslessJson(item, `${path}.${key}`)
  }
}

test('hci evidence status uses explicit null for optional JSON fields', async () => {
  const { registered } = fixture()
  const status = await registered.get('hci_evidence_status').execute({}, { agent: {} })
  assert.equal(status.evidence_budget_error, null)
  assertLosslessJson(status)
})

test('restoring an over-budget legacy ledger blocks finalization without overwriting its durable original', async () => {
  const { ctx, registered } = fixture()
  const stored = { evidenceRecords: Array.from({ length: 257 }, (_, index) => [`E:${index}`, {
    path: 'a.log', lines: ['legacy evidence'], tool: 'mcp__hci_weknora__support_read', arguments: {},
  }]) }
  let saved = 0
  const core = {
    getDiagnosisState: (_session, _issue, key) => key === 'ledger' ? stored : undefined,
    saveDiagnosisState: () => { saved += 1 },
  }
  ctx.get = name => name === 'hciCaseCore' ? core : undefined
  const agent = { id: 'legacy-budget', ctx }
  const status = await registered.get('hci_evidence_status').execute({}, { agent })
  assert.equal(status.ready, false)
  assert.equal(status.evidence_records.length, 256)
  assert.equal(saved, 0)
  assert.equal(stored.evidenceRecords.length, 257)
  assert.equal(validateSummary(agent, '资料不足', 'undetermined', 'answer').valid, false)
})

test('evidence budget rejects the tool and both conclusion gates without deleting accepted evidence', async () => {
  const { middleware, registered } = fixture()
  const agent = {}
  let result
  for (let index = 0; index <= 256; index += 1) {
    result = await middleware[0]({ agent, name: 'mcp__hci_weknora__support_read', arguments: {} }, async () => ({
      isError: false, value: { citation_id: `E:${index}`, path: 'a.log', lines: [{ text: 'accepted evidence' }] },
    }))
  }
  assert.equal(result.isError, true)
  assert.equal(result.value.error, 'EVIDENCE_BUDGET_EXCEEDED')
  const status = await registered.get('hci_evidence_status').execute({}, { agent })
  assert.equal(status.evidence_records.length, 256)
  assert.equal(status.ready, false)
  assert.equal(validateSummary(agent, '资料不足', 'undetermined', 'answer').valid, false)
})

test('replacing an existing citation is checked against UTF-8 bytes', async () => {
  const { middleware } = fixture()
  const agent = {}
  const execute = text => middleware[0]({ agent, name: 'mcp__hci_weknora__support_read', arguments: {} }, async () => ({
    isError: false, value: { citation_id: 'E:same', path: 'a.log', lines: [{ text }] },
  }))
  assert.equal((await execute('old evidence')).isError, false)
  assert.equal((await execute('中'.repeat(3 * 1024 * 1024))).isError, true)
})

test('search scope is explicit and topN is document-deduplicated', async () => {
  const { guards, middleware } = fixture()
  const agent = {}
  const mixed = { name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-cases', 'kb-playbooks'] }, agent }
  assert.match(guards[0](mixed), /do not mix/)
  const searchExec = { name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-cases'] }, agent }
  assert.equal(guards[0](searchExec), undefined)
  await middleware[0](searchExec, async () => ({ isError: false, value: { results: [
    { knowledge_id: 'case-1' },
    { knowledge_id: 'case-1' },
    { knowledge_id: 'case-2' },
    { knowledge_id: 'case-3' },
    { knowledge_id: 'case-4' },
  ] } }))
  let state = validateSummary(agent, '', 'undetermined')
  assert.deepEqual(state.required, ['case-1', 'case-2', 'case-3'])
  for (const id of state.required) {
    await middleware[0]({ name: 'hci_kb_read_document', arguments: { knowledge_id: id }, agent }, async () => ({ isError: false, value: {
      title: `HCI-${id.slice(-1)} | 案例${id.slice(-1)}`,
      content: `原文链接：https://example.test/cases/${id.slice(-1)}`,
    } }))
  }
  state = validateSummary(agent, [1, 2, 3].map(id => `案例${id}（[原始案例 ID：${id}](https://example.test/cases/${id})）`).join(' '), 'undetermined')
  assert.equal(state.valid, true)
})

test('only adopted or critical excluded candidates persist across further searches', async () => {
  const { middleware, registered } = fixture()
  const agent = {}
  const search = ids => middleware[0]({ name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-cases'] }, agent }, async () => ({ value: { results: ids.map(id => ({ knowledge_id: id, document: id })) } }))
  await search(['old-a', 'old-b', 'old-c'])
  await registered.get('hci_evidence_status').execute({ candidate_decisions: [
    { knowledge_id: 'old-a', disposition: 'adopt', reason: '方案适用前提需回读核对' },
    { knowledge_id: 'old-b', disposition: 'irrelevant', reason: '存储类型与本案不符' },
  ] }, { agent })
  await search(['new-a'])
  const status = await registered.get('hci_evidence_status').execute({}, { agent })
  assert.deepEqual(status.required, ['old-a', 'new-a'])
  assert.equal(status.candidate_decisions.length, 2)
  const focused = await registered.get('hci_evidence_status').execute({ output_kind: 'answer' }, { agent })
  assert.equal(focused.ready, true)
  assert.equal(validateSummary(agent, '当前资料不能确认该节点的掉电时间', 'undetermined', 'answer').valid, true)
})

test('investigation KB search defaults on and supports a per-message override', () => {
  const message = text => ({
    session: { snapshotEvents: () => [{
      type: 'user/message',
      data: { source: { kind: 'user' }, message: { content: [{ type: 'text', text }] } },
    }] },
  })
  assert.equal(investigationKbSearchEnabled(message('请排查故障')), true)
  assert.equal(investigationKbSearchEnabled(message('weknora排查思路是否检索： 否\n请排查故障')), false)
  assert.equal(investigationKbSearchEnabled(message('请排查故障\nweknora排查思路是否检索: yes'), false), true)
  assert.equal(investigationKbSearchEnabled(message('请排查故障'), false), false)
  assert.equal(investigationKbSearchEnabled(message('weknora排查思路是否检索：是'), false), true)

  const nextTurn = { session: { snapshotEvents: () => [
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'weknora排查思路是否检索：否' }] } },
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '新一轮问题' }] } },
    { type: 'user/message', data: { source: { kind: 'runtime-context' }, content: [{ type: 'text', text: 'weknora排查思路是否检索：否' }] } },
  ] } }
  assert.equal(investigationKbSearchEnabled(nextTurn), true)
})

test('disabled investigation search blocks agent retrieval but preserves solution search', () => {
  const { guards } = fixture()
  const agent = { session: { snapshotEvents: () => [{
    type: 'user/message',
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: '问题\nweknora排查思路是否检索：否' }] },
  }] } }
  assert.match(guards[0]({ name: 'hci_quick_ask', arguments: {}, agent }), /已关闭/)
  assert.match(guards[0]({ name: 'hci_reasoning_ask', arguments: {}, agent }), /已关闭/)
  assert.equal(guards[0]({ name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-cases'] }, agent }), undefined)
  assert.equal(guards[0]({ name: 'hci_kb_read_document', arguments: {}, agent }), undefined)
})

test('finalize requires a source path and verbatim excerpt, with IP aliases accepted', async () => {
  const { middleware } = fixture()
  const agent = {}
  await middleware[0]({ name: 'mcp__hci_weknora__support_read', arguments: {}, agent }, async () => ({
    isError: false,
    value: { citation_id: 'E:scope:file:hash:L1-2', path: 'sp_10.129.200.101/sf/log/cdp.log',
      lines: [{ line: 1, text: '2026-11-26 ERROR backup failed for 10.129.200.103' }] },
  }))
  assert.equal(validateSummary(agent, 'diagnosis', 'confirmed').valid, false)
  const report = 'diagnosis <CASE_ROOT>/sp_*.*.*.101#IP0001/sf/log/cdp.log\n```text\n2026-11-26 ERROR backup failed for *.*.*.103#IP0002\n```'
  assert.equal(validateSummary(agent, report, 'confirmed').valid, true)
  assert.equal(validateSummary(agent, 'diagnosis E:scope:file:hash:L1-2', 'confirmed').valid, false)
  assert.equal(validateSummary(agent, report.replace('backup failed', 'backup succeeded'), 'confirmed').valid, false)
})

test('finalize requires the original case name and ID, without exposing knowledge_id', async () => {
  const { middleware } = fixture()
  const agent = {}
  await middleware[0]({ name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-cases'] }, agent }, async () => ({
    isError: false,
    value: { results: [{ knowledge_id: 'case-1', document: 'HCI-44561 | 第三方盘关闭写缓存误报' }] },
  }))
  await middleware[0]({ name: 'hci_kb_read_document', arguments: { knowledge_id: 'case-1' }, agent }, async () => ({
    isError: false,
    value: { title: 'HCI-44561 | 第三方盘关闭写缓存误报', content: '原文链接：https://example.test/cases/44561' },
  }))

  const missingTitle = validateSummary(agent, '案例来源：原始案例 ID：44561', 'undetermined')
  assert.equal(missingTitle.valid, false)
  assert.match(missingTitle.errors.join('\n'), /第三方盘关闭写缓存误报/)

  assert.equal(validateSummary(agent, '案例来源：第三方盘关闭写缓存误报（原始案例 ID：44561）').valid, false)
  const complete = validateSummary(agent, '案例来源：第三方盘关闭写缓存误报（[原始案例 ID：44561](https://example.test/cases/44561)）', 'undetermined')
  assert.equal(complete.valid, true)
  assert.equal(validateSummary(agent, '第三方盘关闭写缓存误报（[原始案例 ID：44561](https://wrong.test/)）').valid, false)
  assert.equal(validateSummary(agent, '第三方盘关闭写缓存误报（[原始案例 ID：44561](https://example.test/cases/44561)）\n再次提及（原始案例 ID：44561）').valid, false)
  assert.equal(validateSummary(agent, '第三方盘关闭写缓存误报（原始案例 ID：44561，knowledge_id: case-1）').valid, false)
})

test('read case body supplies original ID and title when search title lacks them', async () => {
  const { middleware, registered } = fixture()
  const agent = {}
  await middleware[0]({ name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-cases'] }, agent }, async () => ({
    isError: false, value: { results: [{ knowledge_id: 'uuid-1', document: '导入文档' }] },
  }))
  await middleware[0]({ name: 'hci_kb_read_document', arguments: { knowledge_id: 'uuid-1' }, agent }, async () => ({
    isError: false, value: { title: '导入文档', content: '# 原始案例名称\n\n案例ID：44561\n原文链接：https://example.test/cases?category\\_id=44561\n' },
  }))
  const status = await registered.get('hci_evidence_status').execute({}, { agent })
  assert.deepEqual(status.documents, [{ knowledge_id: 'uuid-1', title: '原始案例名称', original_id: '44561', original_url: 'https://example.test/cases?category_id=44561' }])
  assert.equal(validateSummary(agent, '原始案例名称（[原始案例 ID：44561](https://example.test/cases?category_id=44561)）').valid, true)
})

test('preflight supplies verified citation templates and accepts equivalent punctuation', async () => {
  const { middleware, registered } = fixture()
  const agent = {}
  await middleware[0]({ name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-cases'] }, agent }, async () => ({
    isError: false, value: { results: [{ knowledge_id: 'case-1' }] },
  }))
  assert.deepEqual((await registered.get('hci_evidence_status').execute({}, { agent })).citation_templates, [])
  await middleware[0]({ name: 'hci_kb_read_document', arguments: { knowledge_id: 'case-1' }, agent }, async () => ({
    isError: false, value: { title: 'HCI-44561 | 案例名称', content: '原文链接：https://example.test/44561' },
  }))
  const status = await registered.get('hci_evidence_status').execute({}, { agent })
  const report = status.citation_templates[0].markdown
  assert.equal(validateSummary(agent, report).valid, true)
  assert.equal(validateSummary(agent, report.replace('ID：', 'ID :  ')).valid, true)
  assert.equal(validateSummary(agent, report.replace('example.test', 'wrong.test')).valid, false)
  const failed = await registered.get('hci_finalize').execute({ summary: '案例名称（原始案例 ID：44561）', root_cause_status: 'undetermined' }, { agent })
  assert.equal(failed.validated, false)
  assert.deepEqual(failed.citation_templates, status.citation_templates)
})

test('case source links normalize repeated Markdown underscore escapes', async () => {
  const { middleware, registered } = fixture()
  const agent = {}
  await middleware[0]({ name: 'hci_kb_search', agent, arguments: { knowledge_base_ids: ['kb-cases'] } }, async () => ({
    isError: false, value: { results: [{ knowledge_id: 'uuid-escaped', document: '导入文档' }] },
  }))
  await middleware[0]({ name: 'hci_kb_read_document', agent, arguments: { knowledge_id: 'uuid-escaped' } }, async () => ({
    isError: false,
    value: { title: '导入文档', content: '案例ID：29802\n原文链接：https://support.example/cases?product\\\\_id=33&category\\\\_id=29802\n' },
  }))
  const status = await registered.get('hci_evidence_status').execute({}, { agent })
  assert.equal(status.documents[0].original_url, 'https://support.example/cases?product_id=33&category_id=29802')
  assert.equal(validateSummary(agent, '已回读案例号 29802。').valid, false)
  assert.equal(validateSummary(agent, '导入文档（[原始案例 ID：29802](https://support.example/cases?product_id=33&category_id=29802)）').valid, true)
})

test('case source id and URL are read from inline metadata and structured metadata', async () => {
  const { middleware, registered } = fixture()
  const agent = {}
  await middleware[0]({ name: 'hci_kb_search', agent, arguments: { knowledge_base_ids: ['kb-cases'] } }, async () => ({
    isError: false, value: { results: [{ knowledge_id: 'inline', document: '内联案例' }, { knowledge_id: 'metadata', document: '元数据案例' }] },
  }))
  await middleware[0]({ name: 'hci_kb_read_document', agent, arguments: { knowledge_id: 'inline' } }, async () => ({
    isError: false, value: { title: '内联案例', content: '案例ID：29802；产品线：超融合HCI；原文链接：https://support.example/cases?category\\_id=29802\n' },
  }))
  await middleware[0]({ name: 'hci_kb_read_document', agent, arguments: { knowledge_id: 'metadata' } }, async () => ({
    isError: false, value: { title: '元数据案例', content: '', metadata: { case_id: '32050', url: 'https://support.example/cases?category_id=32050' } },
  }))
  const status = await registered.get('hci_evidence_status').execute({}, { agent })
  assert.deepEqual(status.documents.map(item => [item.original_id, item.original_url]), [
    ['29802', 'https://support.example/cases?category_id=29802'],
    ['32050', 'https://support.example/cases?category_id=32050'],
  ])
})

test('imported case 来源 field is accepted as the original URL', async () => {
  const { middleware, registered } = fixture()
  const agent = {}
  await middleware[0]({ name: 'hci_kb_search', agent, arguments: { knowledge_base_ids: ['kb-cases'] } }, async () => ({
    isError: false, value: { results: [{ knowledge_id: 'source-field', document: 'HCI-43328 | 主机拒绝连接' }] },
  }))
  await middleware[0]({ name: 'hci_kb_read_document', agent, arguments: { knowledge_id: 'source-field' } }, async () => ({
    isError: false, value: { title: 'HCI-43328 | 主机拒绝连接', content: '案例ID：43328\n来源：https://support.example/cases?category_id=43328\n' },
  }))
  const status = await registered.get('hci_evidence_status').execute({}, { agent })
  assert.equal(status.ready, true)
  assert.equal(status.documents[0].original_url, 'https://support.example/cases?category_id=43328')
})

test('quick-agent case references require a directly read and verified source link', () => {
  assert.equal(validateSummary({}, '参考案例号 29802。').valid, false)
  assert.equal(validateSummary({}, '参考案例（[原始案例 ID：29802](https://support.example/cases/29802)）').valid, false)
})

test('without a solution hit, a labeled subjective suggestion can be finalized', () => {
  assert.equal(validateSummary({}, '未召回到适用解决方案案例。主观建议（未经案例原文支持，尚未执行）：先补充只读证据。').valid, true)
  assert.equal(validateSummary({}, '参考案例：<kb id="chunk-1">').valid, false)
})

test('read but inapplicable search hits need not appear as solutions', async () => {
  const { middleware } = fixture()
  const agent = {}
  await middleware[0]({ name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-cases'] }, agent }, async () => ({
    isError: false, value: { results: [{ knowledge_id: 'irrelevant', document: 'HCI-44561 | 不适用案例' }] },
  }))
  await middleware[0]({ name: 'hci_kb_read_document', arguments: { knowledge_id: 'irrelevant' }, agent }, async () => ({
    isError: false, value: { title: 'HCI-44561 | 不适用案例' },
  }))
  assert.equal(validateSummary(agent, '未召回到适用解决方案案例。主观建议（未经案例原文支持，尚未执行）：先补证。').valid, true)
})

test('solution search works with one configured test knowledge base', () => {
  const guards = []
  const ctx = {
    tools: { guard: value => guards.push(value), register: () => undefined },
    on: () => undefined,
  }
  apply(ctx, {
    caseKnowledgeBaseIds: ['kb-test'], playbookKnowledgeBaseIds: [], caseTopN: 3,
  })
  assert.equal(guards[0]({ name: 'hci_kb_search', arguments: {} }), undefined)
  assert.equal(guards[0]({ name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-test'] } }), undefined)
})

test('confirmed conclusions cannot pass without current support evidence', () => {
  const agent = {}
  assert.equal(validateSummary(agent, 'KB-only answer', 'undetermined').valid, true)
  assert.equal(validateSummary(agent, 'KB-only answer', 'confirmed').valid, false)
})

test('evidence status reports missing KB reads before report drafting', async () => {
  const { middleware, registered } = fixture()
  const agent = {}
  await middleware[0]({ name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-cases'] }, agent }, async () => ({
    isError: false,
    value: { results: [{ knowledge_id: 'case-1' }, { knowledge_id: 'case-2' }] },
  }))
  const status = await registered.get('hci_evidence_status').execute({}, { agent })
  assert.equal(status.ready, false)
  assert.deepEqual(status.missing, ['case-1', 'case-2'])
})

test('evidence status remains not ready when a read case lacks public citation fields', async () => {
  const { middleware, registered } = fixture()
  const agent = {}
  await middleware[0]({ name: 'hci_kb_search', arguments: { knowledge_base_ids: ['kb-cases'] }, agent }, async () => ({
    isError: false, value: { results: [{ knowledge_id: 'case-1', document: 'HCI-1 | 案例一' }] },
  }))
  await middleware[0]({ name: 'hci_kb_read_document', arguments: { knowledge_id: 'case-1' }, agent }, async () => ({
    isError: false, value: { title: 'HCI-1 | 案例一', content: '案例ID：1' },
  }))
  const status = await registered.get('hci_evidence_status').execute({}, { agent })
  assert.equal(status.ready, false)
  assert.equal(status.citation_missing[0].original_id, '1')
})

test('direct workflow children share root evidence and current-turn search policy', async () => {
  const { middleware, guards, registered } = fixture()
  const root = { session: { header: {}, snapshotEvents: () => [{
    type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'weknora排查思路是否检索：否' }] },
  }] } }
  const child = { session: { header: { origin: 'subagent', delegationDepth: 1, parentSession: 'root' }, snapshotEvents: () => [] },
    ctx: { get: name => name === 'agents' ? { get: id => id === 'root' ? root : undefined } : undefined } }
  assert.match(guards[0]({ name: 'hci_quick_ask', agent: child }), /已关闭/)
  await middleware[0]({ name: 'mcp__hci_weknora__support_read', agent: child, arguments: {} }, async () => ({
    isError: false, value: { citation_id: 'E:root:file:hash:L1-2', path: 'host/sf/log/cdp.log',
      lines: [{ line: 1, text: '2026-11-26 ERROR backup configuration missing' }] },
  }))
  await middleware[0]({ name: 'hci_kb_search', agent: child, arguments: { knowledge_base_ids: ['kb-cases'] } }, async () => ({
    isError: false, value: { results: [{ knowledge_id: 'case-from-child', document: 'HCI-44561 | 已回读案例' }] },
  }))
  assert.deepEqual((await registered.get('hci_evidence_status').execute({}, { agent: root })).missing, ['case-from-child'])
  await middleware[0]({ name: 'hci_kb_read_document', agent: child, arguments: { knowledge_id: 'case-from-child' } }, async () => ({
    isError: false, value: { title: 'HCI-44561 | 已回读案例', content: '原文链接：https://example.test/cases/44561' },
  }))
  assert.deepEqual((await registered.get('hci_evidence_status').execute({}, { agent: root })).evidence, ['E:root:file:hash:L1-2'])
  assert.equal(validateSummary(root, '已回读案例（[原始案例 ID：44561](https://example.test/cases/44561)）\n<CASE_ROOT>/host/sf/log/cdp.log\n```text\n2026-11-26 ERROR backup configuration missing\n```', 'confirmed').valid, true)
})

test('Windows format analyzer citations enter the ledger and are revalidated by hci_finalize', { skip: !python3Available }, async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-flow-windows-'))
  try {
    await copyFile(resolve(windowsToolsRoot, 'tests/fixtures/issue_38.evtx'), resolve(root, 'System.evtx'))
    await copyFile(resolve(windowsToolsRoot, 'tests/fixtures/lxcore_kernel.etl'), resolve(root, 'trace.etl'))
    await writeFile(resolve(root, 'procmon.xml'), `<?xml version="1.0" encoding="utf-8"?>
<procmon><processlist><process><ProcessIndex>0</ProcessIndex><ProcessId>100</ProcessId>
<ProcessName>vdiagent.exe</ProcessName><CompanyName>Sangfor</CompanyName></process></processlist>
<eventlist><event><Time_of_Day>10:30:45.0000000</Time_of_Day><ProcessIndex>0</ProcessIndex><PID>100</PID>
<Process_Name>vdiagent.exe</Process_Name><Operation>CreateFile</Operation><Path>C:\\Windows\\missing.dll</Path>
<Result>NAME NOT FOUND</Result><Detail>Desired Access: Read</Detail></event></eventlist></procmon>`)
    const roots = { root: await realpath(root) }
    const { middleware, registered } = fixture({
      ...windowsAnalyzerConfig,
      allowFallbackSupportRoot: true,
      fallbackSupportRoot: root,
    })
    const evtx = await evtxAnalyze(roots, { path: 'System.evtx', event_ids: [4672] }, windowsAnalyzerConfig)
    const etl = await etlAnalyze(roots, { path: 'trace.etl' }, windowsAnalyzerConfig)
    const procmon = await procmonAnalyze(roots, { path: 'procmon.xml', failed_only: true }, windowsAnalyzerConfig)
    const agent = {}
    for (const [name, argumentsValue, value] of [
      ['mcp__hci_weknora__support_evtx_analyze', { path: 'System.evtx', event_ids: [4672] }, evtx],
      ['mcp__hci_weknora__support_etl_analyze', { path: 'trace.etl' }, etl],
      ['mcp__hci_weknora__support_procmon_analyze', { path: 'procmon.xml', failed_only: true }, procmon],
    ]) {
      await middleware[0]({ agent, name, arguments: argumentsValue }, async () => ({ isError: false, value }))
    }
    const status = await registered.get('hci_evidence_status').execute({}, { agent })
    assert.deepEqual(new Set(status.evidence), new Set([evtx.citation_id, etl.citation_id, procmon.citation_id]))

    const records = [
      { path: 'System.evtx', evidence: evtx, excerpt: evtx.lines.find(line => line.text.includes('top_event_id event_id=4672')).text },
      { path: 'trace.etl', evidence: etl, excerpt: etl.lines.find(line => line.text.includes('session="lxcore_kernel"')).text },
      { path: 'procmon.xml', evidence: procmon, excerpt: procmon.lines.find(line => line.text.includes('operation="CreateFile"')).text },
    ]
    const claims = records.map((item, index) => ({
      statement: `格式 ${index + 1} 返回了可核验的解析事实。`,
      subjects: [item.path],
      level: 'observation',
      status: 'undetermined',
      time_basis: 'unknown',
      evidence_ids: [item.evidence.citation_id],
      counter_evidence_ids: [],
      limitations: ['仅确认解析事实'],
    }))
    const summary = [
      ...claims.map(claim => claim.statement),
      ...records.flatMap(item => [`<CASE_ROOT>/${item.path}`, '```text', item.excerpt, '```']),
    ].join('\n')
    const finalized = await registered.get('hci_finalize').execute({
      summary, root_cause_status: 'undetermined', claims,
    }, { agent })
    assert.equal(finalized.validated, true, finalized.errors?.join('\n'))

    await writeFile(resolve(root, 'System.evtx'), Buffer.from('replaced-evtx'.repeat(600)))
    const stale = await registered.get('hci_finalize').execute({
      summary, root_cause_status: 'undetermined', claims,
    }, { agent })
    assert.equal(stale.validated, false)
    assert.match(stale.errors.join('\n'), /来源已变化|当前无法核验/u)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
