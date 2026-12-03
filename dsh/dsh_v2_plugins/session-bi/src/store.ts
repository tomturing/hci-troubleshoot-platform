import { parseSessionReview, REVIEW_TEXT_FIELDS, REVIEW_ACCURACY_FIELDS, type SessionReview } from './operations.js'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { SessionEvent, SessionHeader } from '@deepseek-ai/dsh-session'
import { ISSUE_LABELS, validIssueLabels, type TicketStatus } from './labels.js'
import {
  applyEvent,
  baseRecord,
  cloneRecord,
  type MutableSessionOpsRecord,
  type SessionOpsRecord,
  type WeComFeedbackRecord,
  type OperationalQuality,
} from './parser.js'

interface FileShape {
  version: 1
  records: SessionOpsRecord[]
}

export interface QueryOptions {
  readonly query?: string
  readonly owner?: string
  readonly group?: string
  readonly directory?: string
  readonly status?: string
  readonly tag?: string
  readonly from?: number
  readonly to?: number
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
  private writeChain: Promise<void> = Promise.resolve()
  private writeSequence = 0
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
    try {
      const parsed = JSON.parse(await readFile(this.filePath, 'utf8')) as Partial<FileShape>
      if (parsed.version !== 1 || !Array.isArray(parsed.records)) return
      for (const record of parsed.records) {
        if (isRecord(record)) this.records.set(record.sessionId, normalizeRecord(record))
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      if (this.legacyFilePath === undefined || resolve(this.legacyFilePath) === this.filePath) return
      try {
        const parsed = JSON.parse(await readFile(this.legacyFilePath, 'utf8')) as Partial<FileShape>
        if (parsed.version !== 1 || !Array.isArray(parsed.records)) return
        for (const record of parsed.records) {
          if (isRecord(record)) this.records.set(record.sessionId, normalizeRecord(record))
        }
        if (this.records.size > 0) await this.persist()
      } catch (legacyError) {
        if ((legacyError as NodeJS.ErrnoException).code !== 'ENOENT') throw legacyError
      }
    }
  }

  async hydrate(sessionId: string, header: SessionHeader, events: readonly SessionEvent[]): Promise<void> {
    const previous = this.records.get(sessionId)
    const record = baseRecord(sessionId, header)
    for (const event of events) applyEvent(record, event)
    if (previous !== undefined) preserveOperationalBindings(record, previous)
    this.records.set(sessionId, record)
    await this.persist()
  }

  async onCreated(sessionId: string, header: SessionHeader): Promise<void> {
    if (this.records.has(sessionId)) return
    this.records.set(sessionId, baseRecord(sessionId, header))
    await this.persist()
  }

  async onEvent(sessionId: string, event: SessionEvent): Promise<void> {
    const record = this.records.get(sessionId) ?? baseRecord(sessionId)
    applyEvent(record, event)
    this.records.set(sessionId, record)
    await this.persist()
  }

  async onDisposed(sessionId: string): Promise<void> {
    const record = this.records.get(sessionId)
    if (record === undefined) return
    record.updatedAt = Date.now()
    await this.persist()
  }

  get(sessionId: string): SessionOpsRecord | undefined {
    const record = this.records.get(sessionId)
    return record === undefined ? undefined : cloneRecord(record)
  }

  countRulePackage(rulePackage: string): number {
    return [...this.records.values()].filter(record => record.rulePackage === rulePackage).length
  }

  async bindRulePackage(sessionId: string, rulePackage: string): Promise<void> {
    return this.bindRulePackageWithMaterialization(sessionId, rulePackage)
  }

  async bindRegistration(sessionId: string, registration: { responsiblePerson?: string; responsibleGroup?: string; directory?: string; problemDescription?: string }): Promise<void> {
    const record = this.records.get(sessionId) ?? baseRecord(sessionId)
    record.responsiblePerson = registration.responsiblePerson
    record.responsibleGroup = registration.responsibleGroup
    record.directory = registration.directory
    record.problemDescription = registration.problemDescription
    record.registrationStatus = registration.directory && registration.problemDescription ? 'registered' : 'invalid'
    record.ticketStatus = record.registrationStatus === 'registered' ? 'analyzing' : 'waiting-material'
    this.records.set(sessionId, record)
    await this.persist()
  }

  async bindRulePackageWithMaterialization(
    sessionId: string,
    rulePackage: string,
    materializedPath?: string,
    materializationMode?: string,
  ): Promise<void> {
    const record = this.records.get(sessionId) ?? baseRecord(sessionId)
    record.rulePackage = rulePackage
    if (materializedPath !== undefined) (record as MutableSessionOpsRecord & { ruleMaterializedPath?: string }).ruleMaterializedPath = materializedPath
    if (materializationMode !== undefined) (record as MutableSessionOpsRecord & { ruleMaterializationMode?: string }).ruleMaterializationMode = materializationMode
    this.records.set(sessionId, record)
    await this.persist()
  }

  async updateTicket(
    sessionId: string,
    patch: SessionReview & { status?: TicketStatus; labels?: readonly string[]; nextAction?: string; quality?: OperationalQuality; responsiblePerson?: string; responsibleGroup?: string },
  ): Promise<SessionOpsRecord> {
    const record = this.records.get(sessionId)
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
    this.records.set(sessionId, record)
    await this.persist()
    return cloneRecord(record)
  }

  async recordFeedback(sessionId: string, feedback: WeComFeedbackRecord): Promise<SessionOpsRecord> {
    const record = this.records.get(sessionId) ?? baseRecord(sessionId)
    record.feedbacks = [...record.feedbacks, {
      ...feedback,
      reasons: [...feedback.reasons],
    }].slice(-100)
    record.updatedAt = Math.max(record.updatedAt, feedback.createdAt)
    this.records.set(sessionId, record)
    await this.persist()
    return cloneRecord(record)
  }

  query(options: QueryOptions): QueryResult {
    const q = options.query?.trim().toLocaleLowerCase()
    const filtered = [...this.records.values()]
      .filter(record => matches(record, options, q))
      .sort((a, b) => b.updatedAt - a.updatedAt)
    const records = filtered.slice(options.offset, options.offset + options.limit).map(cloneRecord)
    const durations = filtered.flatMap(record => record.totalDurationMs === undefined ? [] : [record.totalDurationMs])
    return {
      generatedAt: Date.now(),
      total: filtered.length,
      records,
      summary: {
        total: filtered.length,
        active: filtered.filter(record => record.status === 'active').length,
        completed: filtered.filter(record => record.status === 'completed').length,
        cancelled: filtered.filter(record => record.status === 'cancelled').length,
        errors: filtered.filter(record => record.status === 'error').length,
        invalidRegistration: filtered.filter(record => record.registrationStatus === 'invalid').length,
        averageDurationMs: durations.length === 0 ? 0 : Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length),
      },
      analytics: buildAnalytics(filtered),
    }
  }

  private persist(): Promise<void> {
    // The returned promise still rejects so callers can log/report the failure,
    // but the chain itself is kept healthy: otherwise one failed write makes
    // every later persist() short-circuit with the same stale error forever.
    const write = this.writeChain.then(async () => {
      const records = [...this.records.values()]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, this.maxRecords)
      await mkdir(dirname(this.filePath), { recursive: true })
      const tempPath = `${this.filePath}.${this.tempSuffix}.${++this.writeSequence}.tmp`
      try {
        await writeFile(tempPath, JSON.stringify({ version: 1, records: records.map(cloneRecord) }), 'utf8')
        await rename(tempPath, this.filePath)
      } catch (error) {
        await rm(tempPath, { force: true }).catch(() => undefined)
        throw error
      }
    })
    this.writeChain = write.catch(() => undefined)
    return write
  }
}

function preserveOperationalBindings(record: MutableSessionOpsRecord, previous: MutableSessionOpsRecord): void {
  for (const key of [
    'responsiblePerson', 'responsibleGroup', 'directory', 'problemDescription',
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
    if (record.ticketStatus === 'waiting-material') record.ticketStatus = previous.ticketStatus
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

function buildAnalytics(records: readonly MutableSessionOpsRecord[]): QueryResult['analytics'] {
  const teamMap = new Map<string, MutableSessionOpsRecord[]>()
  for (const record of records) {
    const team = record.responsibleGroup ?? '未登记'
    const bucket = teamMap.get(team) ?? []
    bucket.push(record)
    teamMap.set(team, bucket)
  }
  const teams = [...teamMap.entries()].map(([name, items]) => {
    const durations = items.flatMap(item => item.totalDurationMs === undefined ? [] : [item.totalDurationMs])
    return {
      name,
      sessions: items.length,
      active: items.filter(item => item.status === 'active').length,
      completed: items.filter(item => item.status === 'completed').length,
      errors: items.filter(item => item.status === 'error').length,
      completionRate: items.length === 0 ? 0 : Math.round(items.filter(item => item.status === 'completed').length / items.length * 1000) / 10,
      averageDurationMs: durations.length === 0 ? 0 : Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length),
    }
  }).sort((a, b) => b.sessions - a.sessions)

  const dayMap = new Map<string, { created: number; completed: number }>()
  for (const record of records) {
    const created = new Date(record.createdAt).toISOString().slice(0, 10)
    const createdBucket = dayMap.get(created) ?? { created: 0, completed: 0 }
    createdBucket.created += 1
    dayMap.set(created, createdBucket)
    if (record.completedAt !== undefined) {
      const completed = new Date(record.completedAt).toISOString().slice(0, 10)
      const completedBucket = dayMap.get(completed) ?? { created: 0, completed: 0 }
      completedBucket.completed += 1
      dayMap.set(completed, completedBucket)
    }
  }
  const trend = [...dayMap.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-30).map(([date, value]) => ({ date, ...value }))
  const efficiencyDayMap = new Map<string, { sessions: number; completed: number; firstResponses: number[]; durations: number[] }>()
  for (const record of records) {
    const date = new Date(record.createdAt).toISOString().slice(0, 10)
    const bucket = efficiencyDayMap.get(date) ?? { sessions: 0, completed: 0, firstResponses: [], durations: [] }
    bucket.sessions += 1
    if (record.status === 'completed') bucket.completed += 1
    if (record.firstResponseAt !== undefined) bucket.firstResponses.push(Math.max(0, record.firstResponseAt - record.createdAt))
    if (record.totalDurationMs !== undefined) bucket.durations.push(record.totalDurationMs)
    efficiencyDayMap.set(date, bucket)
  }
  const efficiencyTrend = [...efficiencyDayMap.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-30).map(([date, value]) => ({
    date,
    sessions: value.sessions,
    completed: value.completed,
    averageFirstResponseMs: average(value.firstResponses),
    averageDurationMs: average(value.durations),
    completionRate: value.sessions === 0 ? 0 : Math.round(value.completed / value.sessions * 1000) / 10,
  }))
  const firstResponses = records.flatMap(record => record.firstResponseAt === undefined ? [] : [Math.max(0, record.firstResponseAt - record.createdAt)])
  const durations = records.flatMap(record => record.totalDurationMs === undefined ? [] : [record.totalDurationMs])
  return {
    teams,
    trend,
    efficiencyTrend,
    labelCounts: [...new Set([...ISSUE_LABELS.map(label => label.key), ...records.flatMap(record => record.issueLabels)])].map(key => ({
      key,
      count: records.filter(record => record.issueLabels.includes(key)).length,
    })).filter(item => item.count > 0).sort((a, b) => b.count - a.count),
    efficiency: {
      averageFirstResponseMs: firstResponses.length === 0 ? 0 : Math.round(firstResponses.reduce((sum, value) => sum + value, 0) / firstResponses.length),
      averageDurationMs: durations.length === 0 ? 0 : Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length),
      completionRate: records.length === 0 ? 0 : Math.round(records.filter(record => record.status === 'completed').length / records.length * 1000) / 10,
      registeredRate: records.length === 0 ? 0 : Math.round(records.filter(record => record.registrationStatus === 'registered').length / records.length * 1000) / 10,
    },
    feedback: summarizeFeedback(records),
  }
}

function average(values: readonly number[]): number {
  return values.length === 0 ? 0 : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

function summarizeFeedback(records: readonly MutableSessionOpsRecord[]): QueryResult['analytics']['feedback'] {
  const feedbacks = records.flatMap(record => record.feedbacks)
  const accurate = feedbacks.filter(item => item.rating === 'accurate').length
  const inaccurate = feedbacks.filter(item => item.rating === 'inaccurate').length
  return {
    total: feedbacks.length,
    accurate,
    inaccurate,
    cancelled: feedbacks.filter(item => item.rating === 'cancelled').length,
    accuracyRate: accurate + inaccurate === 0 ? 0 : Math.round(accurate / (accurate + inaccurate) * 1000) / 10,
  }
}

function matches(record: SessionOpsRecord, options: QueryOptions, q: string | undefined): boolean {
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
  if (options.owner !== undefined && record.responsiblePerson !== options.owner) return false
  if (options.group !== undefined && record.responsibleGroup !== options.group) return false
  if (options.directory !== undefined && record.directory !== options.directory) return false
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
  const value = record as SessionOpsRecord & { issueLabels?: unknown; ticketStatus?: unknown; labelSource?: unknown; feedbacks?: unknown; operationalQuality?: unknown }
  return {
    ...record,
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
