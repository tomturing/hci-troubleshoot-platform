import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { HciCaseCore } from '../integration/case-core.mjs'

test('case core persists evidence, knowledge, report revisions and outbox identity', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-case-core-'))
  try {
    const core = new HciCaseCore(resolve(root, 'cases.db'))
    core.recordTool('session-web', 'support_search', { query: 'error' }, { matches: [] }, false, '/tickets/Q1')
    core.recordEvidence('session-web', { citation_id: 'E:1', path: 'a.log', lines: [{ line: 1, text: 'error' }] }, '/tickets/Q1')
    core.recordKnowledge('session-web', { knowledge_id: 'K1', title: '案例', original_id: '1', original_url: 'https://example.test/1' }, '/tickets/Q1')
    const first = core.publishReport('session-web', '# report', 'confirmed', { valid: true }, '/tickets/Q1')
    const second = core.publishReport('session-web', '# report 2', 'confirmed', { valid: true }, '/tickets/Q1')
    assert.equal(first.report_id, second.report_id)
    assert.equal(second.revision, 2)
    const stored = core.getCase('session-web')
    assert.equal(stored.session.ticket_directory, '/tickets/Q1')
    assert.equal(stored.evidence[0].citation_id, 'E:1')
    assert.equal(stored.knowledge[0].original_url, 'https://example.test/1')
    assert.equal(stored.reports.length, 2)
    assert.equal(core.listCases()[0].run_status, 'completed')
    assert.equal(core.listOutbox('pending').length, 2)
    assert.equal(core.markDeliveredBySummary('session-web', '# report 2'), true)
    assert.equal(core.listOutbox('delivered').length, 1)
    const retry = core.publishReport('session-web', '# report 2', 'confirmed', { valid: true }, '/tickets/Q1')
    assert.equal(retry.revision, 2)
    assert.equal(core.getCase('session-web').reports.length, 2)
    core.recordTool('session-web', 'hci_finalize', {}, { validated: true }, false, '/tickets/Q1')
    assert.equal(core.listCases()[0].run_status, 'completed')
    core.recordEvidence('another-session', { citation_id: 'E:1', path: 'a.log', lines: [{ line: 1, text: 'error' }] }, '/tickets/Q1')
    assert.equal(core.getCase('another-session').evidence.length, 1)
    assert.equal(core.getCase('session-web').evidence.length, 1)
    core.db.close()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('企微确认即可原子登记返修，并对同一工单保持幂等', async () => {
  const ticket = 'Q2026120400001'
  const sessionId = 'wecom-v2-group-test'
  const input = { sessionId, directory: ticket, actor: 'operator', confirmationId: 'message-1' }
  let calls = 0
  const core = new HciCaseCore(':memory:', async job => {
    calls += 1
    assert.equal(job.ticket_id, ticket)
    return { status: 'abnormal', reason: 'interaction' }
  })
  try {
    assert.equal(core.claimRepair({ ...input, requestedTicket: 'Q2026120400002' }).status, 'ticket_mismatch')
    const job = core.claimRepair(input)
    assert.equal(job.status, 'accepted')
    assert.equal(core.claimRepair({ ...input, confirmationId: 'message-2' }).status, 'running')
    assert.equal(core.claimRepair({ ...input, sessionId: 'wecom-v2-group-other' }).status, 'claimed_elsewhere')
    assert.equal((await core.runRepair(job.id, ticket, AbortSignal.timeout(1000))).reason, 'interaction')
    await assert.rejects(core.runRepair(job.id, ticket, AbortSignal.timeout(1000)), /已派发/u)
    assert.equal(core.claimRepair(input).status, 'abnormal')
    assert.equal(calls, 1)
  } finally { core.db.close() }
})

test('新版返修按工单复用唯一 Windows 会话，实际建单由 Windows 回显决定', async () => {
  const calls = []
  const core = new HciCaseCore(':memory:', async input => {
    calls.push(input)
    return { status: 'accepted', sessionId: 'windows-session-1', text: input.message === '设备 A、B' ? '已创建 FW1001、FW1002' : '已接收补充' }
  })
  try {
    const first = await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400001', actor: 'zhang', requestId: 'm1',
      message: '设备 A、B', signal: new AbortController().signal, create: true,
    })
    const second = await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400001', actor: 'li', requestId: 'm2',
      message: '补充序列号', signal: new AbortController().signal,
    })
    const otherTicket = await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400002', actor: 'li', requestId: 'm3',
      message: '另一工单', signal: new AbortController().signal, create: true,
    })
    const missing = await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400009', actor: 'li', requestId: 'm4',
      message: '不能隐式创建', signal: new AbortController().signal,
    })
    assert.equal(first.repairSessionId, 'wecom-repair-Q2026120400001')
    assert.equal(second.sessionId, first.sessionId)
    assert.equal(otherTicket.repairSessionId, 'wecom-repair-Q2026120400002')
    assert.equal(missing.status, 'not_found')
    assert.deepEqual(calls.map(call => ({ ticket: call.ticketId, existing: call.existing, message: call.message })), [
      { ticket: 'Q2026120400001', existing: false, message: '设备 A、B' },
      { ticket: 'Q2026120400001', existing: true, message: '补充序列号' },
      { ticket: 'Q2026120400002', existing: false, message: '另一工单' },
    ])
    assert.equal(core.getRepairSession('wecom-v2-group-a', 'Q2026120400001').remoteSessionId, 'windows-session-1')
  } finally { core.db.close() }
})

test('新版入口迁移旧返修映射，不为同工单再建 Windows 会话', async () => {
  const calls = []
  const core = new HciCaseCore(':memory:', async input => {
    calls.push(input)
    return { status: 'accepted', sessionId: 'new-remote' }
  })
  try {
    const legacy = core.claimRepair({ sessionId: 'wecom-v2-group-a', directory: 'Q2026120400007', actor: 'old', confirmationId: 'old-1' })
    await core.runRepair(legacy.id, 'Q2026120400007', new AbortController().signal)
    const result = await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400007', actor: 'new', requestId: 'new-1',
      message: '继续原工单', signal: new AbortController().signal, create: true,
    })
    assert.equal(result.status, 'accepted')
    assert.equal(calls.length, 2)
    assert.equal(core.db.prepare('SELECT COUNT(*) AS count FROM windows_repair_session').get().count, 1)
  } finally { core.db.close() }
})

test('返修暂停通知状态持久化，重启恢复不会重复通知', async () => {
  let remoteStatus = 'paused'
  const dispatch = async () => ({ status: 'accepted', sessionId: 'windows-session-pause' })
  dispatch.status = async () => ({ status: remoteStatus, sessionId: 'windows-session-pause' })
  const core = new HciCaseCore(':memory:', dispatch)
  try {
    await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', chatId: 'chat-a', ticket: 'Q2026120400030', actor: 'operator', requestId: 'pause-1',
      message: '返修 Q2026120400030', signal: new AbortController().signal, create: true,
    })
    const paused = await core.repairStatus({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400030', signal: new AbortController().signal })
    assert.equal(paused.status, 'paused')
    assert.equal(paused.pauseNotifiedAt, null)
    assert.equal(core.markRepairPauseNotified({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400030' }), true)
    const persisted = await core.repairStatus({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400030', signal: new AbortController().signal })
    assert.equal(typeof persisted.pauseNotifiedAt, 'number')
    assert.equal(core.markRepairPauseNotified({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400030' }), false)
    await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400030', actor: 'operator', requestId: 'pause-2',
      message: '补充定位信息', signal: new AbortController().signal,
    })
    const resumedRound = await core.repairStatus({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400030', signal: new AbortController().signal })
    assert.equal(resumedRound.pauseNotifiedAt, null)
    remoteStatus = 'idle'
    const idle = await core.repairStatus({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400030', signal: new AbortController().signal })
    assert.equal(idle.pauseNotifiedAt, null)
    remoteStatus = 'paused'
    const pausedAgain = await core.repairStatus({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400030', signal: new AbortController().signal })
    assert.equal(pausedAgain.pauseNotifiedAt, null)
  } finally { core.db.close() }
})

test('Windows 回显事件投递账本在 ACK 前后保持幂等', () => {
  const core = new HciCaseCore(':memory:')
  try {
    assert.equal(core.getRepairDelivery({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400031', eventId: 'w1:1' }), undefined)
    core.db.prepare(`INSERT INTO windows_repair_session(ticket_id,session_id,chat_id,actor,status,created_at,updated_at,trace_id)
      VALUES(?,?,?,?,?,?,?,?)`).run('Q2026120400031', 'wecom-v2-group-a', 'chat-a', 'operator', 'connected', Date.now(), Date.now(), 'trace')
    assert.equal(core.markRepairDeliverySent({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400031', eventId: 'w1:1' }).status, 'sent')
    assert.equal(core.markRepairDeliverySent({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400031', eventId: 'w1:1' }).attempts, 2)
    assert.equal(core.markRepairDeliveryAcked({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400031', eventId: 'w1:1' }).status, 'acked')
    assert.equal(core.getRepairDelivery({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400031', eventId: 'w1:1' }).status, 'acked')
  } finally { core.db.close() }
})

test('返修会话带 R 编号并支持按编号补充、结束与历史查询', async () => {
  const calls = []
  const core = new HciCaseCore(':memory:', async input => {
    calls.push(input)
    return { status: 'accepted', sessionId: 'windows-session-no' }
  })
  try {
    const created = await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400060', actor: '张工', requestId: 'm-1',
      message: '返修 Q2026120400060', signal: new AbortController().signal, create: true,
    })
    assert.match(created.repairNo, /^R[A-Z0-9]{4}$/u)
    const found = core.findRepairSession({ sessionId: 'wecom-v2-group-a', repairNo: created.repairNo })
    assert.equal(found.ticket, 'Q2026120400060')
    assert.equal(found.endedAt, null)
    const list = core.listRepairSessions('wecom-v2-group-a')
    assert.equal(list[0].repairNo, created.repairNo)
    assert.equal(list[0].actor, '张工')

    const ended = core.endRepairSession({ sessionId: 'wecom-v2-group-a', repairNo: created.repairNo })
    assert.equal(ended.status, 'ended')
    assert.equal(typeof ended.endedAt, 'number')
    const afterEnd = await core.repairStatus({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400060', signal: new AbortController().signal })
    assert.equal(afterEnd.status, 'ended')
    assert.equal(afterEnd.repairNo, created.repairNo)

    const blocked = await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400060', actor: '张工', requestId: 'm-2',
      message: '补充材料', signal: new AbortController().signal,
    })
    assert.equal(blocked.status, 'ended')
    assert.equal(calls.length, 1)

    const reopened = await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400060', actor: '张工', requestId: 'm-3',
      message: '返修 Q2026120400060', signal: new AbortController().signal, create: true,
    })
    assert.equal(reopened.status, 'accepted')
    assert.equal(reopened.repairNo, created.repairNo)
    assert.equal(core.findRepairSession({ sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400060' }).endedAt, null)
  } finally { core.db.close() }
})

test('企微 requestId 复用但正文或工单不一致时拒绝静默幂等', async () => {
  const calls = []
  const core = new HciCaseCore(':memory:', async input => {
    calls.push(input)
    return { status: 'accepted', sessionId: 'windows-session-conflict' }
  })
  try {
    const first = await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400032', actor: 'operator', requestId: 'same-request',
      message: '第一条材料', signal: new AbortController().signal, create: true,
    })
    const conflict = await core.forwardRepair({
      sessionId: 'wecom-v2-group-a', ticket: 'Q2026120400032', actor: 'operator', requestId: 'same-request',
      message: '被篡改的材料', signal: new AbortController().signal,
    })
    assert.equal(first.status, 'accepted')
    assert.equal(conflict.status, 'request_conflict')
    assert.equal(calls.length, 1)
  } finally { core.db.close() }
})
