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
