import { parseSessionReview, REVIEW_TEXT_FIELDS, REVIEW_ACCURACY_FIELDS, type SessionReview } from './operations.js'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { SessionEvent, SessionHeader } from '@deepseek-ai/dsh-session'
import type { IssueImportRow } from './issue-import.js'
import { ISSUE_LABELS, validIssueLabels, type TicketStatus } from './labels.js'
import {
  applyEvent,
  baseRecord,
  cloneRecord,
  firstWecomSenderId,
  isRecordedSession,
  isWeComGroupSession,
  SESSION_RECORD_VERSION,
  WECOM_GROUP_SESSION_PREFIX,
  WECOM_REPAIR_SESSION_PREFIX,
  type MutableSessionOpsRecord,
  type SessionRegistration,
  type SessionOpsRecord,
  type WeComFeedbackRecord,
  type OperationalQuality,
  type SessionType,
} from './parser.js'

interface FileShape {
  version: 1
  records: SessionOpsRecord[]
}

export interface FilterOptions {
  readonly sessionType?: SessionType
  readonly query?: string
  readonly owner?: string
  readonly group?: string
  readonly directory?: string
  readonly ticketId?: string
  readonly rulePackage?: string
  readonly status?: string
  readonly tag?: string
  readonly from?: number
  readonly to?: number
}

export interface QueryOptions extends FilterOptions {
  readonly limit: number
  readonly offset: number
}

export interface QueryResult {
  readonly generatedAt: number
  readonly total: number
  readonly records: SessionOpsRecord[]
  readonly summary: {
    readonly total: number
    readonly active: number
    readonly completed: number
    readonly cancelled: number
    readonly errors: number
    readonly invalidRegistration: number
    readonly averageDurationMs: number
  }
  readonly analytics: {
    readonly teams: readonly {
      readonly name: string
      readonly sessions: number
      readonly active: number
      readonly completed: number
      readonly errors: number
      readonly completionRate: number
      readonly averageDurationMs: number
    }[]
    readonly trend: readonly { readonly date: string; readonly created: number; readonly completed: number }[]
    readonly efficiencyTrend: readonly {
      readonly date: string
      readonly sessions: number
      readonly completed: number
      readonly averageFirstResponseMs: number
      readonly averageDurationMs: number
      readonly completionRate: number
    }[]
    readonly efficiency: {
      readonly averageFirstResponseMs: number
      readonly averageDurationMs: number
      readonly completionRate: number
      readonly registeredRate: number
    }
    readonly feedback: {
      readonly total: number
      readonly accurate: number
      readonly inaccurate: number
      readonly cancelled: number
      readonly accuracyRate: number
    }
    readonly labelCounts: readonly { readonly key: string; readonly count: number }[]
  }
}

export class SessionOpsStore {
  private readonly records = new Map<string, MutableSessionOpsRecord>()
  private writeSequence = 0
  private archive?: DatabaseSync
  private readonly dirty = new Set<string>()
  private readonly removed = new Set<string>()
  private pendingWrite?: Promise<void>
  private revision = 0
  private migrating = false
  private lastJsonWrite = -Infinity
  /**
   * Two DSH processes can briefly share one home volume (rolling update with
   * `maxSurge`, hostPath/PVC mounted twice). A fixed `${file}.tmp` name made
   * both writers race on the same temp file: the loser's rename fails with
   * ENOENT. Suffix every write with a per-instance token instead.
   */
  private readonly tempSuffix = `${process.pid}-${randomBytes(6).toString('hex')}`
  private readonly filePath: string

  constructor(filePath: string, private readonly maxRecords: number, private readonly legacyFilePath?: string) {
    this.filePath = resolve(filePath)
  }

  async initialize(): Promise<void> {
    this.migrating = true
    try {
      const parsed = JSON.parse(await readFile(this.filePath, 'utf8')) as Partial<FileShape>
      if (parsed.version !== 1 || !Array.isArray(parsed.records)) return
      for (const record of parsed.records) {
        if (!isRecord(record)) continue
        if (!isRecordedSession(record.sessionId)) {
          this.removed.add(record.sessionId)
          continue
        }
        this.setRecord(record.sessionId, normalizeRecord(record))
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      if (this.legacyFilePath === undefined || resolve(this.legacyFilePath) === this.filePath) {
        await this.persist()
        this.migrating = false
        return
      }
      try {
        const parsed = JSON.parse(await readFile(this.legacyFilePath, 'utf8')) as Partial<FileShape>
        if (parsed.version !== 1 || !Array.isArray(parsed.records)) return
        for (const record of parsed.records) {
          if (!isRecord(record)) continue
          if (!isRecordedSession(record.sessionId)) {
            this.removed.add(record.sessionId)
            continue
          }
          this.setRecord(record.sessionId, normalizeRecord(record))
        }
      } catch (legacyError) {
        if ((legacyError as NodeJS.ErrnoException).code !== 'ENOENT') throw legacyError
      }
    }
    await this.persist()
    this.migrating = false
  }

  private getRecord(sessionId: string): MutableSessionOpsRecord | undefined {
    if (!isRecordedSession(sessionId)) return undefined
    const cached = this.records.get(sessionId)
    if (cached) return cached
    const row = this.archive?.prepare('SELECT record_json FROM session_ops WHERE session_id=?').get(sessionId)
    return row ? normalizeRecord(JSON.parse(String(row.record_json))) : undefined
  }

  private *allRecords(): IterableIterator<MutableSessionOpsRecord> {
    if (this.archive) {
      for (const row of this.archive.prepare('SELECT session_id,record_json FROM session_ops').iterate()) {
        const id = String(row.session_id)
        if (!isRecordedSession(id)) continue
        yield this.records.get(id) ?? normalizeRecord(JSON.parse(String(row.record_json)))
      }
    }
    for (const id of this.dirty) {
      const record = this.records.get(id)
      if (record && !this.archive?.prepare('SELECT 1 FROM session_ops WHERE session_id=?').get(id)) yield record
    }
  }

  private setRecord(sessionId: string, record: MutableSessionOpsRecord): void {
    if (!isRecordedSession(sessionId)) return
    this.records.set(sessionId, record)
    this.dirty.add(sessionId)
  }

  async close(): Promise<void> {
    await this.pendingWrite
    if (!this.archive) return
    this.lastJsonWrite = -Infinity
    await this.persist()
    this.archive?.close()
    this.archive = undefined
  }

  async hydrate(
    sessionId: string,
    header: SessionHeader,
    events: readonly SessionEvent[],
    sync?: { revision?: string; version?: number },
  ): Promise<void> {
    if (!isWeComGroupSession(sessionId)) return
    const previous = this.getRecord(sessionId)
    const record = baseRecord(sessionId, header)
    for (const event of events) applyEvent(record, event)
    if (previous !== undefined) preserveOperationalBindings(record, previous)
    record.hydrationVersion = sync?.version ?? SESSION_RECORD_VERSION
    if (sync?.revision !== undefined) record.hydrationRevision = sync.revision
    else delete record.hydrationRevision
    this.setRecord(sessionId, record)
    await this.persist()
  }

  /**
   * 只登记当前同步基准，不读取会话日志。
   * 用于升级前已入库、但没有同步元数据的旧记录：先接管版本与 revision，
   * 运行态字段由实时事件和详情页按需校验维护，避免启动时全量回放历史会话。
   */
  async recordHydrationCheckpoint(
    sessionId: string,
    checkpoint: { revision?: string; version: number },
    options?: { persist?: boolean },
  ): Promise<void> {
    if (!isWeComGroupSession(sessionId)) return
    const record = this.getRecord(sessionId)
    if (record === undefined) return
    if (record.hydrationVersion === checkpoint.version && record.hydrationRevision === checkpoint.revision) return
    record.hydrationVersion = checkpoint.version
    if (checkpoint.revision !== undefined) record.hydrationRevision = checkpoint.revision
    else delete record.hydrationRevision
    this.setRecord(sessionId, record)
    if (options?.persist !== false) await this.persist()
  }

  async onCreated(sessionId: string, header: SessionHeader): Promise<void> {
    if (!isWeComGroupSession(sessionId)) return
    if (this.getRecord(sessionId)) return
    this.setRecord(sessionId, baseRecord(sessionId, header))
    await this.persist()
  }

  /** 记录平台返修转发会话；返修不是 Harness Agent 会话，但需要在 BI 独立展示。 */
  async recordRepairSession(input: {
    sessionId: string
    ticketId: string
    groupId: string
    remoteSessionId?: string
    actor?: string
    message?: string
    requestId?: string
    output?: string
    eventId?: string
    deliveryStatus?: 'pending' | 'sent' | 'acked' | 'failed' | 'unknown'
    attempts?: number
    status?: 'active' | 'completed' | 'cancelled' | 'error'
    lastError?: string
  }): Promise<SessionOpsRecord | undefined> {
    if (!isRecordedSession(input.sessionId)) return undefined
    const now = Date.now()
    const existing = this.getRecord(input.sessionId)
    const record = existing ?? baseRecord(input.sessionId)
    record.sessionType = 'repair'
    record.repairGroupId = input.groupId
    if (input.remoteSessionId !== undefined) record.repairRemoteSessionId = input.remoteSessionId
    const timeline = [...(record.repairTimeline ?? [])]
    record.directory = input.ticketId
    record.registrationStatus = 'registered'
    record.ticketStatus = 'analyzing'
    record.status = input.status ?? 'active'
    record.updatedAt = now
    record.firstWecomSenderId ??= input.actor
    record.rawFirstMessage ??= input.message
    if (input.message !== undefined) {
      record.userMessages += 1
      record.problemDescription = input.message
      timeline.push({ direction: 'inbound', text: input.message, at: now,
        ...(input.actor === undefined ? {} : { actor: input.actor }),
        ...(input.requestId === undefined ? {} : { requestId: input.requestId }) })
    }
    if (input.output !== undefined) {
      record.assistantMessages += 1
      record.problemDescription = input.output
      record.firstResponseAt ??= now
      timeline.push({ direction: 'outbound', text: input.output, at: now,
        ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
        ...(input.deliveryStatus === undefined ? {} : { deliveryStatus: input.deliveryStatus }),
        ...(input.attempts === undefined ? {} : { attempts: input.attempts }) })
    }
    record.repairTimeline = timeline
    if (input.lastError !== undefined) record.lastError = input.lastError
    this.setRecord(input.sessionId, record)
    await this.persist()
    return cloneRecord(record)
  }

  async onEvent(sessionId: string, event: SessionEvent): Promise<void> {
    if (!isWeComGroupSession(sessionId)) return
    const record = this.getRecord(sessionId) ?? baseRecord(sessionId)
    applyEvent(record, event)
    this.setRecord(sessionId, record)
    await this.persist()
  }

  async onDisposed(sessionId: string): Promise<void> {
    if (!isWeComGroupSession(sessionId)) return
    if (this.getRecord(sessionId) === undefined) return
    // 会话关闭不是会话活动，不能把“最近活动”改成关闭时间；这里只负责把此前的增量刷盘。
    await this.persist()
  }

  /** 删除不再属于日志分析台账的投影（例如历史遗留的子 Agent 会话）。 */
  async remove(sessionId: string, options?: { persist?: boolean }): Promise<void> {
    if (this.getRecord(sessionId) === undefined) return
    this.records.delete(sessionId)
    this.dirty.delete(sessionId)
    this.removed.add(sessionId)
    // 删除必须同步刷新兼容 JSON，避免重启迁移把旧投影重新写回 SQLite。
    this.lastJsonWrite = -Infinity
    if (options?.persist !== false) await this.persist()
  }

  /**
   * 用轻量来源（例如投影缓存里的首条消息）补齐历史记录缺失的工单绑定。
   * 只填空缺字段，不覆盖运营已维护的绑定；完整事件回放仍由 hydrate 负责
   * 刷新状态和计数。
   */
  async backfillRegistration(
    sessionId: string,
    registration: SessionRegistration,
    options?: { persist?: boolean },
  ): Promise<boolean> {
    if (!isWeComGroupSession(sessionId)) return false
    const record = this.getRecord(sessionId)
    if (record === undefined) return false
    let changed = false
    if (record.responsiblePerson === undefined && registration.responsiblePerson !== undefined) {
      record.responsiblePerson = registration.responsiblePerson
      changed = true
    }
    if (record.responsibleGroup === undefined && registration.responsibleGroup !== undefined) {
      record.responsibleGroup = registration.responsibleGroup
      changed = true
    }
    if (record.directory === undefined && registration.directory !== undefined) {
      record.directory = registration.directory
      changed = true
    }
    if (record.problemDescription === undefined && registration.problemDescription !== undefined) {
      record.problemDescription = registration.problemDescription
      changed = true
    }
    if (record.rawFirstMessage === undefined && registration.rawMessage) {
      record.rawFirstMessage = registration.rawMessage
      changed = true
    }
    if (record.firstWecomSenderId === undefined && record.rawFirstMessage !== undefined) {
      const sender = firstWecomSenderId(record.rawFirstMessage)
      if (sender !== undefined) {
        record.firstWecomSenderId = sender
        changed = true
      }
    }
    if (record.directory !== undefined && record.problemDescription !== undefined) {
      if (record.registrationStatus !== 'registered') {
        record.registrationStatus = 'registered'
        changed = true
      }
      if (record.ticketStatus === 'new' || record.ticketStatus === 'waiting-material') {
        record.ticketStatus = 'analyzing'
        changed = true
      }
      if (record.labelSource === 'system' && record.issueLabels.includes('INFO_MISSING')) {
        record.issueLabels = validIssueLabels(record.issueLabels.filter(label => label !== 'INFO_MISSING'))
        changed = true
      }
    }
    if (!changed) return false
    this.setRecord(sessionId, record)
    if (options?.persist !== false) await this.persist()
    return true
  }

  /** 落盘以 `persist: false` 批量累积的台账更新。 */
  async flush(): Promise<void> {
    await this.persist()
  }

  get(sessionId: string): SessionOpsRecord | undefined {
    const record = this.getRecord(sessionId)
    return record === undefined ? undefined : cloneRecord(record)
  }

  countRulePackage(rulePackage: string): number {
    let count = 0
    for (const record of this.allRecords()) if (record.rulePackage === rulePackage) count += 1
    return count
  }

  async bindRulePackage(sessionId: string, rulePackage: string): Promise<void> {
    return this.bindRulePackageWithMaterialization(sessionId, rulePackage)
  }

  async bindRegistration(sessionId: string, registration: { responsiblePerson?: string; responsibleGroup?: string; directory?: string; problemDescription?: string }): Promise<void> {
    if (!isWeComGroupSession(sessionId)) return
    const record = this.getRecord(sessionId) ?? baseRecord(sessionId)
    record.responsiblePerson = registration.responsiblePerson
    record.responsibleGroup = registration.responsibleGroup
    record.directory = registration.directory
    record.problemDescription = registration.problemDescription
    record.registrationStatus = registration.directory && registration.problemDescription ? 'registered' : 'invalid'
    record.ticketStatus = record.registrationStatus === 'registered' ? 'analyzing' : 'waiting-material'
    this.setRecord(sessionId, record)
    await this.persist()
  }

  /** 按问题编号覆盖 Excel 指定字段；Excel 未指定的列不参与台账更新。 */
  async importIssueRows(rows: readonly IssueImportRow[]): Promise<{
    readonly sourceRows: number
    readonly matchedRows: number
    readonly updatedRecords: number
    readonly unmatchedIssueNumbers: readonly string[]
  }> {
    const byIssueNumber = new Map<string, IssueImportRow>()
    for (const row of rows) byIssueNumber.set(normalizeIssueNumber(row.issueNumber), row)
    const matchedIssueNumbers = new Set<string>()
    let updatedRecords = 0
    for (const record of this.allRecords()) {
      if (record.sessionType !== 'log_analysis') continue
      const issueNumber = ticketIdOf(record.directory)
      if (issueNumber === undefined) continue
      const row = byIssueNumber.get(normalizeIssueNumber(issueNumber))
      if (row === undefined) continue
      matchedIssueNumbers.add(normalizeIssueNumber(row.issueNumber))
      const before = JSON.stringify({
        productLine: record.productLine,
        problemStatus: record.problemStatus,
        responsiblePerson: record.responsiblePerson,
        responsibleGroup: record.responsibleGroup,
        handlingDurationRange: record.handlingDurationRange,
        hardwareAssistance: record.hardwareAssistance,
        researchEscalation: record.researchEscalation,
        repair: record.repair,
      })
      overwriteImportedField(record, 'productLine', row.productLine)
      overwriteImportedField(record, 'problemStatus', row.problemStatus)
      overwriteImportedField(record, 'responsiblePerson', row.responsiblePerson)
      overwriteImportedField(record, 'responsibleGroup', row.responsibleGroup)
      overwriteImportedField(record, 'handlingDurationRange', row.handlingDurationRange)
      overwriteImportedField(record, 'hardwareAssistance', row.hardwareAssistance)
      overwriteImportedField(record, 'researchEscalation', row.researchEscalation)
      overwriteImportedField(record, 'repair', row.repair)
      if (before !== JSON.stringify({
        productLine: record.productLine,
        problemStatus: record.problemStatus,
        responsiblePerson: record.responsiblePerson,
        responsibleGroup: record.responsibleGroup,
        handlingDurationRange: record.handlingDurationRange,
        hardwareAssistance: record.hardwareAssistance,
        researchEscalation: record.researchEscalation,
        repair: record.repair,
      })) {
        updatedRecords += 1
        this.setRecord(record.sessionId, record)
      }
    }
    await this.persist()
    return {
      sourceRows: rows.length,
      matchedRows: matchedIssueNumbers.size,
      updatedRecords,
      unmatchedIssueNumbers: rows.filter(row => !matchedIssueNumbers.has(normalizeIssueNumber(row.issueNumber))).map(row => row.issueNumber),
    }
  }

  async bindRulePackageWithMaterialization(
    sessionId: string,
    rulePackage: string,
    materializedPath?: string,
    materializationMode?: string,
  ): Promise<void> {
    if (!isWeComGroupSession(sessionId)) return
    const record = this.getRecord(sessionId) ?? baseRecord(sessionId)
    record.rulePackage = rulePackage
    if (materializedPath !== undefined) (record as MutableSessionOpsRecord & { ruleMaterializedPath?: string }).ruleMaterializedPath = materializedPath
    if (materializationMode !== undefined) (record as MutableSessionOpsRecord & { ruleMaterializationMode?: string }).ruleMaterializationMode = materializationMode
    this.setRecord(sessionId, record)
    await this.persist()
  }

  async updateTicket(
    sessionId: string,
    patch: SessionReview & { status?: TicketStatus; labels?: readonly string[]; nextAction?: string; quality?: OperationalQuality; responsiblePerson?: string; responsibleGroup?: string },
  ): Promise<SessionOpsRecord> {
    const record = this.getRecord(sessionId)
    if (record === undefined) throw new Error(`Session not found: ${sessionId}`)
    const review = parseSessionReview(patch)
    Object.assign(record, review)
    if (patch.status !== undefined) record.ticketStatus = patch.status
    if (patch.labels !== undefined) {
      record.issueLabels = validIssueLabels(patch.labels)
      record.labelSource = 'operator'
    }
    if (patch.nextAction !== undefined) record.nextAction = patch.nextAction.trim() || undefined
    if (patch.quality !== undefined) record.operationalQuality = patch.quality
    if (patch.responsiblePerson !== undefined) record.responsiblePerson = patch.responsiblePerson.trim() || undefined
    if (patch.responsibleGroup !== undefined) record.responsibleGroup = patch.responsibleGroup.trim() || undefined
    const registrationComplete = Boolean(record.directory && record.problemDescription)
    record.registrationStatus = registrationComplete ? 'registered' : 'invalid'
    if (registrationComplete && record.ticketStatus === 'waiting-material') record.ticketStatus = 'analyzing'
    this.setRecord(sessionId, record)
    await this.persist()
    return cloneRecord(record)
  }

  async recordFeedback(sessionId: string, feedback: WeComFeedbackRecord): Promise<SessionOpsRecord> {
    if (!isRecordedSession(sessionId)) throw new Error(`Session not found: ${sessionId}`)
    const record = this.getRecord(sessionId) ?? baseRecord(sessionId)
    record.feedbacks = [...record.feedbacks, {
      ...feedback,
      reasons: [...feedback.reasons],
    }].slice(-100)
    // 日志分析会话的“最近活动”只表示最后一条会话事件；修复会话仍按运营活动推进。
    if (record.sessionType === 'repair') record.updatedAt = Math.max(record.updatedAt, feedback.createdAt)
    this.setRecord(sessionId, record)
    await this.persist()
    return cloneRecord(record)
  }

  /**
   * 用完整会话日志重算台账中的运行态字段。
   * 细节页只在按需读取 zstd 后调用，因此不需要为历史会话常驻回放日志。
   */
  async refreshSessionRuntime(
    sessionId: string,
    header: SessionHeader,
    events: readonly SessionEvent[],
    options?: { readonly live?: boolean },
  ): Promise<boolean> {
    const record = this.getRecord(sessionId)
    if (record === undefined || record.sessionType !== 'log_analysis') return false
    const derived = baseRecord(sessionId, header)
    for (const event of events) applyEvent(derived, event)
    // 实时事件可能已经产生比这份日志快照更新的活动，不能用旧快照回退。
    if (options?.live === true && record.updatedAt > derived.updatedAt) return false
    let changed = false
    if (record.status !== derived.status) {
      record.status = derived.status
      changed = true
    }
    if (record.turns !== derived.turns) {
      record.turns = derived.turns
      changed = true
    }
    if (record.updatedAt !== derived.updatedAt) {
      record.updatedAt = derived.updatedAt
      changed = true
    }
    if (!changed) return false
    this.setRecord(sessionId, record)
    await this.persist()
    return true
  }

  /**
   * 按筛选条件取全量记录（无分页），供 Excel 导出使用。
   * 排序与 query 一致：最近活动倒序，同一时间按写入顺序倒序。
   */
  list(options: FilterOptions): SessionOpsRecord[] {
    const q = options.query?.trim().toLocaleLowerCase()
    const rows: { record: MutableSessionOpsRecord; order: number }[] = []
    let order = 0
    for (const record of this.allRecords()) {
      if (!matches(record, options, q)) continue
      rows.push({ record, order: order++ })
    }
    return rows
      .sort((a, b) => b.record.updatedAt - a.record.updatedAt || b.order - a.order)
      .map(row => cloneRecord(row.record))
  }

  query(options: QueryOptions): QueryResult {
    const q = options.query?.trim().toLocaleLowerCase()
    const self = this
    function *filtered() {
      for (const record of self.allRecords()) if (matches(record, options, q)) yield record
    }
    // 深分页只保留 ID 和排序键，不能把前 offset 条完整记录驻留在堆中。
    const page: { sessionId: string; updatedAt: number; order: number }[] = []
    const keep = options.offset + options.limit
    const rank = (a: (typeof page)[number], b: (typeof page)[number]) => a.updatedAt - b.updatedAt || b.order - a.order
    const summary = { total: 0, active: 0, completed: 0, cancelled: 0, errors: 0, invalidRegistration: 0, averageDurationMs: 0 }
    let durationSum = 0
    let durationCount = 0
    for (const record of filtered()) {
      summary.total += 1
      if (record.status === 'error') summary.errors += 1
      else summary[record.status] += 1
      if (record.registrationStatus === 'invalid') summary.invalidRegistration += 1
      if (record.totalDurationMs !== undefined) { durationSum += record.totalDurationMs; durationCount += 1 }
      const item = { sessionId: record.sessionId, updatedAt: record.updatedAt, order: summary.total }
      if (page.length < keep) {
        page.push(item)
        for (let index = page.length - 1; index > 0;) {
          const parent = Math.floor((index - 1) / 2)
          if (rank(page[parent], page[index]) <= 0) break
          ;[page[parent], page[index]] = [page[index], page[parent]]
          index = parent
        }
      } else if (keep > 0 && rank(item, page[0]) > 0) {
        page[0] = item
        for (let index = 0;;) {
          let child = index * 2 + 1
          if (child >= page.length) break
          if (child + 1 < page.length && rank(page[child + 1], page[child]) < 0) child += 1
          if (rank(page[index], page[child]) <= 0) break
          ;[page[index], page[child]] = [page[child], page[index]]
          index = child
        }
      }
    }
    summary.averageDurationMs = durationCount ? Math.round(durationSum / durationCount) : 0
    return {
      generatedAt: Date.now(),
      total: summary.total,
      records: page.sort((a, b) => -rank(a, b)).slice(options.offset).map(item => cloneRecord(this.getRecord(item.sessionId)!)),
      summary,
      analytics: buildAnalytics(filtered()),
    }
  }

  private persist(): Promise<void> {
    this.revision += 1
    if (this.pendingWrite) return this.pendingWrite
    // 同一批事件共享一次落盘承诺；写入中到达的新事件由下一轮收敛。
    const write = Promise.resolve().then(async () => {
      let written = -1
      while (written !== this.revision) {
        written = this.revision
        await mkdir(dirname(this.filePath), { recursive: true })
        if (!this.archive) {
          this.archive = new DatabaseSync(this.filePath + '.sqlite')
          this.archive.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
            CREATE TABLE IF NOT EXISTS session_ops(session_id TEXT PRIMARY KEY,record_json TEXT NOT NULL,trace_id TEXT NOT NULL DEFAULT '');`)
        }
        this.archive.exec('BEGIN IMMEDIATE')
        try {
          this.archive.exec(`DELETE FROM session_ops WHERE session_id NOT LIKE '${WECOM_GROUP_SESSION_PREFIX}%' AND session_id NOT LIKE '${WECOM_REPAIR_SESSION_PREFIX}%'`)
          const save = this.archive.prepare(this.migrating
            ? 'INSERT OR IGNORE INTO session_ops(session_id,record_json) VALUES(?,?)'
            : 'INSERT INTO session_ops(session_id,record_json) VALUES(?,?) ON CONFLICT(session_id) DO UPDATE SET record_json=excluded.record_json')
          const remove = this.archive.prepare('DELETE FROM session_ops WHERE session_id=?')
          for (const id of this.removed) remove.run(id)
          for (const id of this.dirty) {
            const record = this.records.get(id)
            if (record) save.run(id, JSON.stringify(record))
          }
          this.archive.exec('COMMIT')
          this.dirty.clear()
          this.removed.clear()
          if (this.migrating) {
            for (const id of this.records.keys()) {
              const row = this.archive.prepare('SELECT record_json FROM session_ops WHERE session_id=?').get(id)
              if (row) this.records.set(id, normalizeRecord(JSON.parse(String(row.record_json))))
            }
          }
        } catch (error) { this.archive.exec('ROLLBACK'); throw error }
        if (this.records.size > this.maxRecords) {
          const retained = new Set([...this.records.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, this.maxRecords).map(record => record.sessionId))
          const evicted = this.records.size - retained.size
          for (const id of this.records.keys()) if (!retained.has(id)) this.records.delete(id)
          console.info(JSON.stringify({ event: 'session_bi_cache_evicted', cached_records: this.records.size, evicted }))
        }
        // SQLite 已提交全部变更；兼容 JSON 最多每秒刷新一次，退出时强制刷新。
        if (Date.now() - this.lastJsonWrite < 1000) continue
        const records = [...this.records.values()].sort((a, b) => b.updatedAt - a.updatedAt)
        const tempPath = `${this.filePath}.${this.tempSuffix}.${++this.writeSequence}.tmp`
        try {
          await writeFile(tempPath, JSON.stringify({ version: 1, records: records.map(cloneRecord) }), 'utf8')
          await rename(tempPath, this.filePath)
          this.lastJsonWrite = Date.now()
        } catch (error) { await rm(tempPath, { force: true }).catch(() => undefined); throw error }
      }
    }).finally(() => { this.pendingWrite = undefined })
    this.pendingWrite = write
    return write
  }
}

function preserveOperationalBindings(record: MutableSessionOpsRecord, previous: MutableSessionOpsRecord): void {
  for (const key of [
    'responsiblePerson', 'responsibleGroup', 'productLine', 'problemStatus', 'handlingDurationRange',
    'hardwareAssistance', 'researchEscalation', 'repair', 'directory', 'problemDescription', 'firstWecomSenderId',
    'rulePackage', 'ruleMaterializedPath', 'ruleMaterializationMode',
    'nextAction', 'operationalQuality',
    ...REVIEW_TEXT_FIELDS.map(([key]) => key), ...REVIEW_ACCURACY_FIELDS.map(([key]) => key),
  ] as const) {
    const value = previous[key]
    if (value !== undefined) (record as unknown as Record<string, unknown>)[key] = value
  }
  record.feedbacks = previous.feedbacks.map(feedback => ({ ...feedback, reasons: [...feedback.reasons] }))
  if (previous.registrationStatus === 'registered' && previous.directory && previous.problemDescription) {
    record.registrationStatus = 'registered'
    // 工单状态是运营跟进字段，日志回放只重建运行态，不能覆盖运营维护的结果。
    record.ticketStatus = previous.ticketStatus
    if (record.labelSource === 'system') {
      record.issueLabels = validIssueLabels(record.issueLabels.filter(label => label !== 'INFO_MISSING'))
    }
  }
  if (previous.labelSource === 'operator') {
    record.issueLabels = [...previous.issueLabels]
    record.labelSource = 'operator'
  } else if (previous.labelSource === 'mixed') {
    record.issueLabels = validIssueLabels([...record.issueLabels, ...previous.issueLabels])
    record.labelSource = 'mixed'
  }
}

function buildAnalytics(records: Iterable<MutableSessionOpsRecord>): QueryResult['analytics'] {
  // 只累加统计值，不保留全部会话、反馈或耗时样本。
  const teams = new Map<string, { name: string; sessions: number; active: number; completed: number; errors: number; durationSum: number; durationCount: number }>()
  const days = new Map<string, { created: number; completed: number }>()
  const efficiencyDays = new Map<string, { sessions: number; completed: number; firstSum: number; firstCount: number; durationSum: number; durationCount: number }>()
  const labels = new Map<string, number>(ISSUE_LABELS.map(label => [label.key, 0]))
  const feedback = { total: 0, accurate: 0, inaccurate: 0, cancelled: 0 }
  let total = 0, completed = 0, registered = 0, firstSum = 0, firstCount = 0, durationSum = 0, durationCount = 0
  const trimDays = <T>(map: Map<string, T>) => {
    if (map.size > 30) map.delete([...map.keys()].sort()[0])
  }
  for (const record of records) {
    total += 1
    if (record.status === 'completed') completed += 1
    if (record.registrationStatus === 'registered') registered += 1
    const name = (record.sessionType === 'repair' ? record.repairGroupId : record.responsibleGroup) ?? '未登记'
    const team = teams.get(name) ?? { name, sessions: 0, active: 0, completed: 0, errors: 0, durationSum: 0, durationCount: 0 }
    team.sessions += 1
    if (record.status === 'active') team.active += 1
    if (record.status === 'completed') team.completed += 1
    if (record.status === 'error') team.errors += 1
    const date = new Date(record.createdAt).toISOString().slice(0, 10)
    const day = days.get(date) ?? { created: 0, completed: 0 }
    day.created += 1
    days.set(date, day)
    if (record.completedAt !== undefined) {
      const completedDate = new Date(record.completedAt).toISOString().slice(0, 10)
      const finished = days.get(completedDate) ?? { created: 0, completed: 0 }
      finished.completed += 1
      days.set(completedDate, finished)
    }
    const efficiency = efficiencyDays.get(date) ?? { sessions: 0, completed: 0, firstSum: 0, firstCount: 0, durationSum: 0, durationCount: 0 }
    efficiency.sessions += 1
    if (record.status === 'completed') efficiency.completed += 1
    if (record.firstResponseAt !== undefined) {
      const duration = Math.max(0, record.firstResponseAt - record.createdAt)
      firstSum += duration; firstCount += 1
      efficiency.firstSum += duration; efficiency.firstCount += 1
    }
    if (record.totalDurationMs !== undefined) {
      durationSum += record.totalDurationMs; durationCount += 1
      efficiency.durationSum += record.totalDurationMs; efficiency.durationCount += 1
      team.durationSum += record.totalDurationMs; team.durationCount += 1
    }
    teams.set(name, team)
    efficiencyDays.set(date, efficiency)
    trimDays(days); trimDays(efficiencyDays)
    for (const key of new Set(record.issueLabels)) labels.set(key, (labels.get(key) ?? 0) + 1)
    for (const item of record.feedbacks) {
      feedback.total += 1
      if (item.rating === 'accurate') feedback.accurate += 1
      if (item.rating === 'inaccurate') feedback.inaccurate += 1
      if (item.rating === 'cancelled') feedback.cancelled += 1
    }
  }
  const average = (sum: number, count: number) => count ? Math.round(sum / count) : 0
  const rate = (count: number, size: number) => size ? Math.round(count / size * 1000) / 10 : 0
  return {
    teams: [...teams.values()].map(({ durationSum, durationCount, ...team }) => ({
      ...team, completionRate: rate(team.completed, team.sessions), averageDurationMs: average(durationSum, durationCount),
    })).sort((a, b) => b.sessions - a.sessions),
    trend: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, ...value })),
    efficiencyTrend: [...efficiencyDays].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({
      date, sessions: value.sessions, completed: value.completed,
      averageFirstResponseMs: average(value.firstSum, value.firstCount),
      averageDurationMs: average(value.durationSum, value.durationCount),
      completionRate: rate(value.completed, value.sessions),
    })),
    labelCounts: [...labels].filter(([, count]) => count > 0).map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count),
    efficiency: {
      averageFirstResponseMs: average(firstSum, firstCount), averageDurationMs: average(durationSum, durationCount),
      completionRate: rate(completed, total), registeredRate: rate(registered, total),
    },
    feedback: { ...feedback, accuracyRate: rate(feedback.accurate, feedback.accurate + feedback.inaccurate) },
  }
}

function matches(record: SessionOpsRecord, options: FilterOptions, q: string | undefined): boolean {
  if (options.ticketId !== undefined) {
    const ticket = record.directory?.split(/[\\/]/u).at(-1)?.toLocaleLowerCase() ?? ''
    if (!ticket.includes(options.ticketId.trim().toLocaleLowerCase())) return false
  }
  if (options.sessionType !== undefined && record.sessionType !== options.sessionType) return false
  if (q !== undefined) {
    const haystack = [
      record.sessionId,
      record.responsiblePerson,
      record.responsibleGroup,
      record.directory,
      record.problemDescription,
      record.kbCaseId,
    ].filter(Boolean).join(' ').toLocaleLowerCase()
    if (!haystack.includes(q)) return false
  }
  if (options.owner !== undefined && (record.sessionType === 'repair' ? record.firstWecomSenderId : record.responsiblePerson) !== options.owner) return false
  if (options.group !== undefined && (record.sessionType === 'repair' ? record.repairGroupId : record.responsibleGroup) !== options.group) return false
  if (options.directory !== undefined && record.directory !== options.directory) return false
  if (options.rulePackage !== undefined && record.rulePackage !== options.rulePackage) return false
  if (options.status !== undefined && record.status !== options.status) return false
  if (options.tag !== undefined && !record.issueLabels.includes(options.tag)) return false
  if (options.from !== undefined && record.createdAt < options.from) return false
  if (options.to !== undefined && record.createdAt >= options.to) return false
  return true
}

function isRecord(value: unknown): value is SessionOpsRecord {
  return typeof value === 'object' && value !== null && typeof (value as { sessionId?: unknown }).sessionId === 'string'
}

function normalizeRecord(record: SessionOpsRecord): MutableSessionOpsRecord {
  const value = record as SessionOpsRecord & { sessionType?: unknown; repairTimeline?: unknown; issueLabels?: unknown; ticketStatus?: unknown; labelSource?: unknown; feedbacks?: unknown; operationalQuality?: unknown }
  return {
    ...record,
    sessionType: value.sessionType === 'repair' ? 'repair' : 'log_analysis',
    ...(Array.isArray(value.repairTimeline) ? { repairTimeline: value.repairTimeline.filter(item => typeof item === 'object' && item !== null && typeof (item as { text?: unknown }).text === 'string') as MutableSessionOpsRecord['repairTimeline'] } : {}),
    issueLabels: Array.isArray(value.issueLabels) ? value.issueLabels.filter((item): item is string => typeof item === 'string') : [],
    ticketStatus: typeof value.ticketStatus === 'string' ? value.ticketStatus as MutableSessionOpsRecord['ticketStatus'] : 'new',
    labelSource: value.labelSource === 'operator' || value.labelSource === 'mixed' ? value.labelSource : 'system',
    feedbacks: Array.isArray(value.feedbacks) ? value.feedbacks.flatMap(normalizeFeedback) : [],
    ...(value.operationalQuality === 'usable' || value.operationalQuality === 'partial' || value.operationalQuality === 'unusable'
      ? { operationalQuality: value.operationalQuality }
      : {}),
  }
}

function normalizeFeedback(value: unknown): WeComFeedbackRecord[] {
  if (typeof value !== 'object' || value === null) return []
  const item = value as { id?: unknown; rating?: unknown; content?: unknown; reasons?: unknown; userId?: unknown; createdAt?: unknown }
  if (item.rating !== 'accurate' && item.rating !== 'inaccurate' && item.rating !== 'cancelled' && item.rating !== 'unknown') return []
  return [{
    ...(typeof item.id === 'string' ? { id: item.id } : {}),
    rating: item.rating,
    ...(typeof item.content === 'string' && item.content ? { content: item.content } : {}),
    reasons: Array.isArray(item.reasons) ? item.reasons.filter((reason): reason is string => typeof reason === 'string') : [],
    ...(typeof item.userId === 'string' ? { userId: item.userId } : {}),
    createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
  }]
}

function ticketIdOf(directory: string | undefined): string | undefined {
  if (directory === undefined) return undefined
  const index = Math.max(directory.lastIndexOf('/'), directory.lastIndexOf('\\'))
  return index >= 0 ? directory.slice(index + 1) : directory
}

function normalizeIssueNumber(value: string): string {
  return value.replace(/[\u00a0\u3000]/gu, ' ').trim().toLocaleLowerCase()
}

function overwriteImportedField(
  record: MutableSessionOpsRecord,
  field: 'productLine' | 'problemStatus' | 'responsiblePerson' | 'responsibleGroup' | 'handlingDurationRange' | 'hardwareAssistance' | 'researchEscalation' | 'repair',
  value: string,
): void {
  if (value === '') delete record[field]
  else record[field] = value
}
