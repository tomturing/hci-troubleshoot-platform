import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { repairClient, ticketFromDirectory, ticketPattern } from './windows-repair.mjs'

export const name = 'hci-case-core'
export const inject = ['connection']

const now = () => Date.now()
const json = value => JSON.stringify(value ?? null)
const boundedJson = (value, limit = 65536) => {
  const text = json(value)
  return text.length <= limit ? text : json({ truncated: true, prefix: text.slice(0, limit) })
}

export class HciCaseCore {
  constructor(path, dispatchRepair) {
    this.dispatchRepair = dispatchRepair
    mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS case_session (
        session_id TEXT PRIMARY KEY, ticket_directory TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS run (
        run_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, status TEXT NOT NULL,
        started_at INTEGER NOT NULL, completed_at INTEGER,
        FOREIGN KEY(session_id) REFERENCES case_session(session_id)
      );
      CREATE TABLE IF NOT EXISTS tool_query (
        id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, tool_name TEXT NOT NULL,
        arguments_json TEXT NOT NULL, result_json TEXT, is_error INTEGER NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS evidence (
        citation_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, path TEXT, lines_json TEXT,
        observed_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS knowledge_read (
        session_id TEXT NOT NULL, knowledge_id TEXT NOT NULL, title TEXT, original_id TEXT, original_url TEXT,
        read_at INTEGER NOT NULL, PRIMARY KEY(session_id, knowledge_id)
      );
      CREATE TABLE IF NOT EXISTS report_revision (
        report_id TEXT NOT NULL, revision INTEGER NOT NULL, session_id TEXT NOT NULL,
        root_cause_status TEXT NOT NULL, summary TEXT NOT NULL, validation_json TEXT NOT NULL,
        created_at INTEGER NOT NULL, PRIMARY KEY(report_id, revision)
      );
      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY, report_id TEXT NOT NULL, revision INTEGER NOT NULL, channel TEXT NOT NULL,
        status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, created_at INTEGER NOT NULL,
        UNIQUE(report_id, revision, channel)
      );
      CREATE INDEX IF NOT EXISTS idx_tool_query_session ON tool_query(session_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_report_session ON report_revision(session_id, created_at);
      CREATE TABLE IF NOT EXISTS diagnosis_state (
        session_id TEXT NOT NULL, issue_key TEXT NOT NULL, state_key TEXT NOT NULL,
        state_json TEXT NOT NULL, updated_at INTEGER NOT NULL,
        trace_id TEXT NOT NULL DEFAULT '',
        PRIMARY KEY(session_id,issue_key,state_key)
      );
      CREATE TABLE IF NOT EXISTS windows_repair (
        ticket_id TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, session_id TEXT NOT NULL,
        report_id TEXT NOT NULL, revision INTEGER NOT NULL, actor TEXT NOT NULL, confirmation_id TEXT NOT NULL,
        trace_id TEXT NOT NULL, status TEXT NOT NULL, reason TEXT, remote_session_id TEXT,
        started_at INTEGER NOT NULL, finished_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS case_evidence (
        citation_id TEXT NOT NULL, session_id TEXT NOT NULL, path TEXT, lines_json TEXT,
        observed_at INTEGER NOT NULL, trace_id TEXT NOT NULL DEFAULT '', PRIMARY KEY(session_id,citation_id)
      );
      INSERT OR IGNORE INTO case_evidence(citation_id,session_id,path,lines_json,observed_at)
        SELECT citation_id,session_id,path,lines_json,observed_at FROM evidence;
    `)
  }

  getDiagnosisState(sessionId, issueKey, key) {
    const row = this.db.prepare('SELECT state_json FROM diagnosis_state WHERE session_id=? AND issue_key=? AND state_key=?')
      .get(sessionId, issueKey, key)
    return row ? JSON.parse(row.state_json) : undefined
  }

  saveDiagnosisState(sessionId, issueKey, key, value) {
    // 恢复状态不能使用 boundedJson 截断，否则落盘成功却不能恢复原证据。
    this.db.prepare(`INSERT INTO diagnosis_state(session_id,issue_key,state_key,state_json,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(session_id,issue_key,state_key) DO UPDATE SET state_json=excluded.state_json,updated_at=excluded.updated_at`)
      .run(sessionId, issueKey, key, json(value), now())
  }

  ensureCase(sessionId, ticketDirectory, activate = true) {
    const timestamp = now()
    this.db.prepare(`INSERT INTO case_session(session_id,ticket_directory,created_at,updated_at)
      VALUES(?,?,?,?) ON CONFLICT(session_id) DO UPDATE SET
      ticket_directory=COALESCE(excluded.ticket_directory,case_session.ticket_directory),updated_at=excluded.updated_at`)
      .run(sessionId, ticketDirectory || null, timestamp, timestamp)
    const existing = this.db.prepare('SELECT run_id FROM run WHERE session_id=? AND status=? ORDER BY started_at DESC LIMIT 1').get(sessionId, 'active')
    if (existing?.run_id) return existing.run_id
    if (!activate) return undefined
    const runId = `run-${randomUUID()}`
    this.db.prepare('INSERT INTO run(run_id,session_id,status,started_at) VALUES(?,?,?,?)').run(runId, sessionId, 'active', timestamp)
    return runId
  }

  recordTool(sessionId, toolName, args, result, isError, ticketDirectory) {
    this.ensureCase(sessionId, ticketDirectory, toolName !== 'hci_finalize')
    this.db.prepare('INSERT INTO tool_query(session_id,tool_name,arguments_json,result_json,is_error,created_at) VALUES(?,?,?,?,?,?)')
      .run(sessionId, toolName, boundedJson(args), boundedJson(result), isError ? 1 : 0, now())
  }

  recordEvidence(sessionId, payload, ticketDirectory) {
    this.ensureCase(sessionId, ticketDirectory)
    this.db.prepare(`INSERT INTO case_evidence(citation_id,session_id,path,lines_json,observed_at) VALUES(?,?,?,?,?)
      ON CONFLICT(session_id,citation_id) DO UPDATE SET path=excluded.path,lines_json=excluded.lines_json,observed_at=excluded.observed_at`)
      .run(payload.citation_id, sessionId, payload.path ?? null, boundedJson(payload.lines), now())
  }

  recordKnowledge(sessionId, document, ticketDirectory) {
    this.ensureCase(sessionId, ticketDirectory)
    this.db.prepare(`INSERT INTO knowledge_read(session_id,knowledge_id,title,original_id,original_url,read_at)
      VALUES(?,?,?,?,?,?) ON CONFLICT(session_id,knowledge_id) DO UPDATE SET
      title=excluded.title,original_id=excluded.original_id,original_url=excluded.original_url,read_at=excluded.read_at`)
      .run(sessionId, document.knowledge_id, document.title ?? null, document.original_id ?? null, document.original_url ?? null, now())
  }

  publishReport(sessionId, summary, rootCauseStatus, validation, ticketDirectory) {
    const channel = sessionId.startsWith('wecom-') ? 'wecom' : 'web'
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const previous = this.db.prepare('SELECT * FROM report_revision WHERE session_id=? ORDER BY revision DESC LIMIT 1').get(sessionId)
      const lastRepair = previous && this.getDiagnosisState(sessionId, previous.report_id, 'repair_recommendation')
      if (previous?.summary === summary && previous.root_cause_status === rootCauseStatus
        && lastRepair?.ticket === validation?.repair_ticket && (!lastRepair || lastRepair.issueKey === validation?.issue_key)) {
        this.db.exec('COMMIT')
        return { report_id: previous.report_id, revision: previous.revision, outbox_channel: channel }
      }
      const runId = this.ensureCase(sessionId, ticketDirectory)
      const existing = this.db.prepare('SELECT report_id,MAX(revision) revision FROM report_revision WHERE session_id=?').get(sessionId)
      const reportId = existing?.report_id || `report-${randomUUID()}`
      const revision = Number(existing?.revision ?? 0) + 1
      const timestamp = now()
      this.db.prepare('INSERT INTO report_revision(report_id,revision,session_id,root_cause_status,summary,validation_json,created_at) VALUES(?,?,?,?,?,?,?)')
        .run(reportId, revision, sessionId, rootCauseStatus, summary, boundedJson(validation), timestamp)
      this.db.prepare('UPDATE run SET status=?,completed_at=? WHERE run_id=?').run('completed', timestamp, runId)
      this.db.prepare('INSERT OR IGNORE INTO outbox(id,report_id,revision,channel,status,created_at) VALUES(?,?,?,?,?,?)')
        .run(`outbox-${randomUUID()}`, reportId, revision, channel, 'pending', timestamp)
      this.saveDiagnosisState(sessionId, reportId, 'repair_recommendation', validation?.repair_ticket
        ? { ticket: validation.repair_ticket, issueKey: validation.issue_key, revision } : null)
      this.db.exec('COMMIT')
      return { report_id: reportId, revision, outbox_channel: channel }
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
  }

  listCases(limit = 100) {
    return this.db.prepare(`SELECT c.session_id,c.ticket_directory,c.created_at,c.updated_at,
      (SELECT status FROM run WHERE session_id=c.session_id ORDER BY started_at DESC LIMIT 1) run_status,
      (SELECT report_id FROM report_revision WHERE session_id=c.session_id ORDER BY revision DESC LIMIT 1) report_id
      FROM case_session c ORDER BY c.updated_at DESC LIMIT ?`).all(limit)
  }

  getCase(sessionId) {
    const session = this.db.prepare('SELECT * FROM case_session WHERE session_id=?').get(sessionId)
    if (!session) return undefined
    return {
      session,
      runs: this.db.prepare('SELECT * FROM run WHERE session_id=? ORDER BY started_at').all(sessionId),
      queries: this.db.prepare('SELECT id,tool_name,arguments_json,is_error,created_at FROM tool_query WHERE session_id=? ORDER BY id').all(sessionId),
      evidence: this.db.prepare('SELECT * FROM case_evidence WHERE session_id=? ORDER BY observed_at').all(sessionId),
      knowledge: this.db.prepare('SELECT * FROM knowledge_read WHERE session_id=? ORDER BY read_at').all(sessionId),
      reports: this.db.prepare('SELECT * FROM report_revision WHERE session_id=? ORDER BY revision').all(sessionId),
    }
  }

  listOutbox(status = 'pending', limit = 100) {
    return this.db.prepare(`SELECT o.*,r.session_id,r.summary FROM outbox o
      JOIN report_revision r ON r.report_id=o.report_id AND r.revision=o.revision
      WHERE o.status=? ORDER BY o.created_at LIMIT ?`).all(status, limit)
  }

  markDeliveredBySummary(sessionId, summary) {
    const report = this.db.prepare('SELECT report_id,revision,summary FROM report_revision WHERE session_id=? ORDER BY revision DESC LIMIT 1').get(sessionId)
    if (!report || report.summary !== summary) return false
    this.db.prepare('UPDATE outbox SET status=?,attempts=attempts+1,last_error=NULL WHERE report_id=? AND revision=?')
      .run('delivered', report.report_id, report.revision)
    if (sessionId.startsWith('wecom-v2-group-')) {
      this.saveDiagnosisState(sessionId, report.report_id, 'wecom_delivered_revision', report.revision)
    }
    return true
  }

  claimRepair({ sessionId, directory, requestedTicket, actor, confirmationId }) {
    if (!this.dispatchRepair) return { status: 'disabled' }
    const ticket = ticketFromDirectory(directory)
    if (!sessionId.startsWith('wecom-v2-group-') || !ticket || (requestedTicket && requestedTicket !== ticket)) {
      return { status: 'ticket_mismatch' }
    }
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = this.claimBoundRepair(sessionId, ticket, actor, confirmationId)
      this.db.exec('COMMIT')
      return result
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
  }

  claimBoundRepair(sessionId, ticket, actor, confirmationId) {
    const existing = this.db.prepare('SELECT * FROM windows_repair WHERE ticket_id=?').get(ticket)
    if (existing) {
      if (existing.session_id !== sessionId) return { status: 'claimed_elsewhere', ticket }
      const pending = existing.status === 'running' || existing.status === 'dispatching'
      return { status: pending ? 'running' : existing.status, ticket, id: existing.id,
        reason: existing.reason, sessionId: existing.remote_session_id }
    }
    const id = randomUUID()
    const confirmationReportId = `wecom-confirmation-${id}`
    this.db.prepare(`INSERT INTO windows_repair
      (ticket_id,id,session_id,report_id,revision,actor,confirmation_id,trace_id,status,started_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`)
      .run(ticket, id, sessionId, confirmationReportId, 0, actor, confirmationId, id.replaceAll('-', ''), 'running', now())
    return { status: 'accepted', ticket, id }
  }

  async runRepair(id, ticket, signal) {
    if (!ticketPattern.test(ticket)) throw new Error('返修工单号无效')
    const job = this.db.prepare("UPDATE windows_repair SET status='dispatching' WHERE id=? AND ticket_id=? AND status IN ('running','dispatching') RETURNING *").get(id, ticket)
    if (!job) throw new Error('返修任务未登记或已派发')
    let outcome
    try { outcome = await this.dispatchRepair(job, signal) }
    catch { outcome = { status: 'abnormal', reason: 'dispatch_error' } }
    if (outcome.reason === 'interrupted' && signal.aborted) {
      // 本地进程退出只停止轮询，Windows 任务仍由同一 ID 继续执行。
      return { status: 'running', ticket, id }
    }
    return this.finishRepair(job, outcome)
  }

  finishRepair(job, outcome) {
    this.db.prepare("UPDATE windows_repair SET status=?,reason=?,remote_session_id=?,finished_at=? WHERE id=? AND status IN ('running','dispatching')")
      .run(outcome.status, outcome.reason ?? null, outcome.sessionId ?? null, now(), job.id)
    const saved = this.db.prepare('SELECT status,reason,remote_session_id FROM windows_repair WHERE id=?').get(job.id)
    return { status: saved.status, reason: saved.reason, sessionId: saved.remote_session_id, ticket: job.ticket_id }
  }

  markOutbox(id, status, error) {
    if (!['delivered', 'failed', 'pending'].includes(status)) throw new Error('invalid outbox status')
    this.db.prepare('UPDATE outbox SET status=?,attempts=attempts+1,last_error=? WHERE id=?').run(status, error || null, id)
  }
}

export function apply(ctx, config = {}) {
  let dispatchRepair
  try {
    dispatchRepair = repairClient()
  } catch (error) {
    ctx.logger(name).warn(`Windows DSH 返修配置无效，已禁用返修派发：${String(error)}`)
  }
  const core = new HciCaseCore(config.dbPath || '/home/dsh/.dsh/hci-cases/cases.db', dispatchRepair)
  ctx.provide('hciCaseCore', core)
  const listDisposer = ctx.connection.fetch.register({
    path: '/api/hci-cases', methods: ['GET'], requestBody: 'buffered',
    fetch: request => {
      const limit = Math.min(500, Math.max(1, Number(new URL(request.url).searchParams.get('limit') ?? 100)))
      return new Response(JSON.stringify(core.listCases(limit)), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
    },
  })
  const detailDisposer = ctx.connection.fetch.register({
    path: '/api/hci-cases/detail', methods: ['GET'], requestBody: 'buffered',
    fetch: request => {
      const sessionId = new URL(request.url).searchParams.get('sessionId') ?? ''
      const value = core.getCase(sessionId)
      return value === undefined ? new Response('case not found', { status: 404 })
        : new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
    },
  })
  const outboxDisposer = ctx.connection.fetch.register({
    path: '/api/hci-cases/outbox', methods: ['GET', 'POST'], requestBody: 'buffered',
    fetch: async request => {
      if (request.method === 'GET') {
        const url = new URL(request.url)
        const status = url.searchParams.get('status') ?? 'pending'
        const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') ?? 100)))
        return new Response(JSON.stringify(core.listOutbox(status, limit)), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
      }
      const body = await request.json()
      if (typeof body.id !== 'string' || typeof body.status !== 'string') return new Response('id and status are required', { status: 400 })
      try { core.markOutbox(body.id, body.status, typeof body.error === 'string' ? body.error : undefined) } catch (error) { return new Response(String(error), { status: 400 }) }
      return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json; charset=utf-8' } })
    },
  })
  // 消息生成不代表企微送达；由渠道发送成功回执推进 outbox。
  ctx.effect(() => () => { listDisposer(); detailDisposer(); outboxDisposer(); core.db.close() }, `${name}: routes and database`)
}
