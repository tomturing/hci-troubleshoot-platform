import type { SessionReview } from './operations.js'
import type { SessionEvent, SessionHeader } from '@deepseek-ai/dsh-session'
import { validIssueLabels } from './labels.js'

export type RegistrationStatus = 'pending' | 'registered' | 'invalid'
export type SessionOpsStatus = 'active' | 'completed' | 'cancelled' | 'error'
export type SessionType = 'log_analysis' | 'repair'
export type WeComFeedbackRating = 'accurate' | 'inaccurate' | 'cancelled' | 'unknown'
export type OperationalQuality = 'usable' | 'partial' | 'unusable'

export interface WeComFeedbackRecord {
  readonly id?: string
  readonly rating: WeComFeedbackRating
  readonly content?: string
  readonly reasons: readonly string[]
  readonly userId?: string
  readonly createdAt: number
}

export interface SessionRegistration {
  readonly responsiblePerson?: string
  readonly responsibleGroup?: string
  readonly directory: string
  readonly problemDescription: string
  readonly rawMessage: string
}

export interface SessionOpsRecord extends SessionReview {
  readonly sessionId: string
  readonly sessionType: SessionType
  readonly repairGroupId?: string
  readonly repairRemoteSessionId?: string
  readonly repairTimeline?: readonly {
    direction: 'inbound' | 'outbound' | 'system'
    text: string
    at: number
    actor?: string
    requestId?: string
    eventId?: string
    deliveryStatus?: 'pending' | 'sent' | 'acked' | 'failed' | 'unknown'
    attempts?: number
  }[]
  readonly createdAt: number
  readonly updatedAt: number
  readonly status: SessionOpsStatus
  readonly registrationStatus: RegistrationStatus
  readonly responsiblePerson?: string
  readonly responsibleGroup?: string
  readonly productLine?: string
  readonly problemStatus?: string
  readonly handlingDurationRange?: string
  readonly hardwareAssistance?: string
  readonly researchEscalation?: string
  readonly repair?: string
  readonly directory?: string
  readonly problemDescription?: string
  readonly rawFirstMessage?: string
  readonly firstWecomSenderId?: string
  readonly firstResponseAt?: number
  readonly completedAt?: number
  readonly lastError?: string
  readonly cwd?: string
  readonly agentPreset?: string
  readonly provider?: string
  readonly model?: string
  readonly rulePackage?: string
  readonly ruleMaterializedPath?: string
  readonly ruleMaterializationMode?: string
  readonly ticketStatus: import('./labels.js').TicketStatus
  readonly operationalQuality?: OperationalQuality
  readonly issueLabels: readonly string[]
  readonly labelSource: 'system' | 'operator' | 'mixed'
  readonly nextAction?: string
  readonly feedbacks: readonly WeComFeedbackRecord[]
  readonly turns: number
  readonly userMessages: number
  readonly assistantMessages: number
  readonly toolCalls: number
  readonly toolErrors: number
  readonly totalDurationMs?: number
  readonly activeTurnStartedAt?: number
  /** 历史同步内部状态：生成上述非运营字段时使用的事件解析器版本。 */
  readonly hydrationVersion?: number
  /** 该记录回放时对应的持久化 revision，用于跳过未变更的会话。 */
  readonly hydrationRevision?: string
}

export type MutableSessionOpsRecord = {
  -readonly [Key in keyof SessionOpsRecord]: SessionOpsRecord[Key]
}

const HEADER_PATTERN = /^\s*责任人\s*[:：]\s*([^\r\n]+)\s*[\r\n]+\s*责任人小组\s*[:：]\s*([^\r\n]+)\s*[\r\n]+\s*目录\s*[:：]\s*([^\r\n]+)\s*[\r\n]+\s*问题描述\s*[:：]\s*([\s\S]+?)\s*$/u
const DIRECTORY_PATTERN = /^Q\d{4}[A-Za-z0-9_-]+$/u
const WECOM_TASK_MARKER = /\[WeCom log task directory:\s*("(?:\\.|[^"\\])*")(?:;\s*absolute path:\s*("(?:\\.|[^"\\])*"))?[^\]\r\n]*\]/u
const TASK_FIELD = /^\s*(责任人|责任人小组|责任小组|目录|规则包|weknora排查思路是否检索)\s*[:：]\s*([^；;\r\n]+)\s*$/iu
const TASK_PROBLEM = /(?:^|[；;])\s*问题(?:描述)?\s*[:：]\s*/iu
const SEARCH_SETTING = /^(?:开启|关闭|true|false|yes|no|on|off|是|否|开|关|1|0)$/iu

/**
 * 事件折叠为台账记录的语义版本。解析规则变更（新增通道标记、计数规则、
 * 状态映射）后必须递增，让已入库的旧记录强制从 Session 日志重建一次。
 */
export const SESSION_RECORD_VERSION = 2

/** 会话运营台账只接收企微群根会话及其同群 successor。 */
export const WECOM_GROUP_SESSION_PREFIX = 'wecom-v2-group-'

/** 返修转发会话不是真实 Harness Agent 会话，BI 以合成 ID 独立记录。 */
export const WECOM_REPAIR_SESSION_PREFIX = 'wecom-repair-'

export function isWeComGroupSession(sessionId: string): boolean {
  return sessionId.startsWith(WECOM_GROUP_SESSION_PREFIX)
}

export function isWeComRepairSession(sessionId: string): boolean {
  return sessionId.startsWith(WECOM_REPAIR_SESSION_PREFIX)
}

/** 台账允许留存的会话 ID：日志分析真实群会话与返修合成会话。 */
export function isRecordedSession(sessionId: string): boolean {
  return isWeComGroupSession(sessionId) || isWeComRepairSession(sessionId)
}

export interface TaskEnvelope {
  readonly directory: string
  readonly problemDescription: string
  readonly rulePackage?: string
  readonly responsiblePerson?: string
  readonly responsibleGroup?: string
}

/** Whether one Agent step can carry a Web first-task envelope. */
export function shouldPrepareWebTask(sessionId: string, step: number): boolean {
  return !sessionId.startsWith('wecom-') && step === 1
}

/** Parse the first-task syntax shared by Web and WeCom. */
export function parseTaskEnvelope(text: string): TaskEnvelope | undefined {
  const problemMatch = TASK_PROBLEM.exec(text)
  if (problemMatch === null) return undefined
  const problemDescription = text.slice(problemMatch.index + problemMatch[0].length).trim()
  const prefix = text.slice(0, problemMatch.index).replace(/[；;]\s*$/u, '')
  const fields = new Map<string, string>()
  for (const segment of prefix.split(/[；;]/u).map(value => value.trim()).filter(Boolean)) {
    const match = TASK_FIELD.exec(segment)
    if (match === null) return undefined
    const name = match[1].toLowerCase()
    const value = match[2].trim()
    const key = name === '责任人小组' ? '责任小组' : name
    if (fields.has(key) || !value) return undefined
    if (key === 'weknora排查思路是否检索' && !SEARCH_SETTING.test(value)) return undefined
    fields.set(key, value)
  }
  const directory = fields.get('目录') ?? ''
  if (!DIRECTORY_PATTERN.test(directory) || !problemDescription) return undefined
  return {
    directory, problemDescription,
    ...(fields.get('责任人') ? { responsiblePerson: fields.get('责任人') } : {}),
    ...(fields.get('责任小组') ? { responsibleGroup: fields.get('责任小组') } : {}),
    ...(fields.get('规则包') ? { rulePackage: fields.get('规则包') } : {}),
  }
}

export function parseSessionRegistration(text: string): SessionRegistration | undefined {
  const match = HEADER_PATTERN.exec(text)
  if (match === null) {
    const task = parseTaskEnvelope(text)
    if (task === undefined) return undefined
    return { responsiblePerson: task.responsiblePerson, responsibleGroup: task.responsibleGroup,
      directory: task.directory, problemDescription: task.problemDescription, rawMessage: text }
  }
  const responsiblePerson = match[1].trim()
  const responsibleGroup = match[2].trim()
  const directory = match[3].trim()
  const problemDescription = match[4].trim()
  if (!responsiblePerson || !responsibleGroup || !problemDescription || !DIRECTORY_PATTERN.test(directory)) return undefined
  return { responsiblePerson, responsibleGroup, directory, problemDescription, rawMessage: text }
}

/** 从企微通道写入会话事件的持久目录标记恢复工单绑定，供历史会话回放补齐台账。 */
export function parseWeComTaskMessage(text: string): SessionRegistration | undefined {
  const match = WECOM_TASK_MARKER.exec(text)
  if (match === null) return undefined
  const relative = decodeJsonString(match[1])
  const absolute = decodeJsonString(match[2])
  const directory = [absolute, relative]
    .find(value => value !== undefined && DIRECTORY_PATTERN.test(value.split(/[\\/]/u).at(-1) ?? ''))
  if (directory === undefined) return undefined
  const problemDescription = text.slice(match.index + match[0].length).trim()
  if (!problemDescription) return undefined
  return { directory, problemDescription, rawMessage: text }
}

/** 企微用户消息中携带的首个发送人 ID。 */
export function firstWecomSenderId(text: string): string | undefined {
  return /^\[WeCom (?:group|private chat) message from WeCom user ([^\]\s]+)\]/u.exec(text)?.[1]
}

function decodeJsonString(encoded: string | undefined): string | undefined {
  if (encoded === undefined) return undefined
  try {
    const value: unknown = JSON.parse(encoded)
    return typeof value === 'string' && value.trim() ? value.trim() : undefined
  } catch {
    return undefined
  }
}

/** 子 Agent 的取证过程归入主会话，不作为独立的日志分析会话进入运营台账。 */
export function isSubagentSession(header: unknown): boolean {
  if (header === undefined || header === null) return false
  const value = header as { origin?: unknown; delegationDepth?: unknown }
  return value.origin === 'subagent'
    || (typeof value.delegationDepth === 'number' && value.delegationDepth > 0)
}

export function eventText(event: SessionEvent): string | undefined {
  if (event.type !== 'user/message') return undefined
  const data = event.data as { content?: unknown; message?: unknown }
  const message = data.message ?? data
  if (typeof message !== 'object' || message === null) return undefined
  const content = (message as { content?: unknown }).content
  if (!Array.isArray(content)) return undefined
  const text = content
    .filter((block): block is { type: 'text'; text: string } => (
      typeof block === 'object' && block !== null
      && (block as { type?: unknown }).type === 'text'
      && typeof (block as { text?: unknown }).text === 'string'
    ))
    .map(block => block.text)
    .join('\n')
    .trim()
  return text || undefined
}

export function isDirectUserMessage(event: SessionEvent): boolean {
  if (event.type !== 'user/message') return false
  const data = event.data as { source?: unknown; message?: unknown }
  const message = data.message ?? data
  if (typeof message !== 'object' || message === null) return false
  const source = (message as { source?: unknown }).source
  return typeof source === 'object' && source !== null && (source as { kind?: unknown }).kind === 'user'
}

function hasAssistantText(event: SessionEvent): boolean {
  if (event.type !== 'assistant/message') return false
  const data = event.data as { message?: unknown; content?: unknown }
  const message = data.message ?? data
  if (typeof message !== 'object' || message === null) return false
  const content = (message as { content?: unknown }).content
  return Array.isArray(content) && content.some(block => (
    typeof block === 'object' && block !== null
    && (block as { type?: unknown }).type === 'text'
    && typeof (block as { text?: unknown }).text === 'string'
    && Boolean((block as { text: string }).text.trim())
  ))
}

export function headerCreatedAt(header: SessionHeader | undefined): number | undefined {
  if (header === undefined) return undefined
  const value = (header as unknown as { createdAt?: unknown }).createdAt
  return toMillis(value)
}

export function toMillis(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? undefined : parsed
  }
  return undefined
}

export function reasonKind(event: SessionEvent): string | undefined {
  if (event.type !== 'turn/end') return undefined
  const reason = (event.data as { reason?: unknown }).reason
  if (typeof reason !== 'object' || reason === null) return undefined
  const kind = (reason as { kind?: unknown }).kind
  return typeof kind === 'string' ? kind : undefined
}

export function reasonMessage(event: SessionEvent): string | undefined {
  if (event.type !== 'turn/end') return undefined
  const reason = (event.data as { reason?: unknown }).reason
  if (typeof reason !== 'object' || reason === null) return undefined
  const error = (reason as { error?: unknown }).error
  if (typeof error === 'object' && error !== null && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message
  }
  return typeof (reason as { message?: unknown }).message === 'string'
    ? (reason as { message: string }).message
    : undefined
}

export function isErrorToolResult(event: SessionEvent): boolean {
  if (event.type !== 'tool/result') return false
  const data = event.data as { message?: { isError?: unknown }; error?: unknown }
  return data.message?.isError === true || data.error !== undefined
}

export function requestModel(event: SessionEvent): { provider?: string; model?: string } | undefined {
  if (event.type !== 'request/header') return undefined
  const header = (event.data as { header?: unknown }).header
  if (typeof header !== 'object' || header === null) return undefined
  const config = (header as { config?: unknown }).config
  if (typeof config !== 'object' || config === null) return undefined
  const provider = (config as { provider?: unknown }).provider
  const model = (config as { model?: unknown }).model
  return {
    ...(typeof provider === 'string' ? { provider } : {}),
    ...(typeof model === 'string' ? { model } : {}),
  }
}

export function headerPreset(header: SessionHeader | undefined): string | undefined {
  const value = (header as unknown as { agentPreset?: unknown } | undefined)?.agentPreset
  return typeof value === 'string' ? value : undefined
}

export function baseRecord(sessionId: string, header?: SessionHeader): MutableSessionOpsRecord {
  const createdAt = headerCreatedAt(header) ?? Date.now()
  const wecom = header as unknown as {
    wecomResponsiblePerson?: unknown
    wecomResponsibleGroup?: unknown
    wecomTaskAbsoluteDirectory?: unknown
    wecomProblemDescription?: unknown
    wecomRulePackage?: unknown
  } | undefined
  const responsiblePerson = typeof wecom?.wecomResponsiblePerson === 'string' ? wecom.wecomResponsiblePerson : undefined
  const responsibleGroup = typeof wecom?.wecomResponsibleGroup === 'string' ? wecom.wecomResponsibleGroup : undefined
  const directory = typeof wecom?.wecomTaskAbsoluteDirectory === 'string' ? wecom.wecomTaskAbsoluteDirectory : undefined
  const problemDescription = typeof wecom?.wecomProblemDescription === 'string' ? wecom.wecomProblemDescription : undefined
  const rulePackage = typeof wecom?.wecomRulePackage === 'string' ? wecom.wecomRulePackage : undefined
  const registered = Boolean(directory && problemDescription)
  return {
    sessionId,
    sessionType: 'log_analysis',
    createdAt,
    updatedAt: createdAt,
    status: 'active',
    registrationStatus: registered ? 'registered' : 'pending',
    ticketStatus: registered ? 'analyzing' : 'new',
    issueLabels: [],
    labelSource: 'system',
    feedbacks: [],
    ...(header?.cwd ? { cwd: header.cwd } : {}),
    ...(headerPreset(header) ? { agentPreset: headerPreset(header) } : {}),
    ...(responsiblePerson === undefined ? {} : { responsiblePerson }),
    ...(responsibleGroup === undefined ? {} : { responsibleGroup }),
    ...(directory === undefined ? {} : { directory }),
    ...(problemDescription === undefined ? {} : { problemDescription }),
    ...(rulePackage === undefined ? {} : { rulePackage }),
    turns: 0,
    userMessages: 0,
    assistantMessages: 0,
    toolCalls: 0,
    toolErrors: 0,
  }
}

export function applyEvent(record: MutableSessionOpsRecord, event: SessionEvent): void {
  record.updatedAt = event.time
  if (event.type === 'turn/start') {
    const turn = (event.data as { turn?: unknown }).turn
    if (typeof turn === 'number' && Number.isSafeInteger(turn)) record.turns = Math.max(record.turns, turn)
    record.status = 'active'
    record.activeTurnStartedAt = event.time
  }
  if (event.type === 'user/message') {
    const direct = isDirectUserMessage(event)
    if (direct) record.userMessages += 1
    if (direct && record.rawFirstMessage === undefined) {
      const text = eventText(event)
      if (text !== undefined) {
        record.rawFirstMessage = text
        const sender = firstWecomSenderId(text)
        if (sender !== undefined) record.firstWecomSenderId = sender
        const registration = parseSessionRegistration(text) ?? parseWeComTaskMessage(text)
        if (registration === undefined) {
          if (record.registrationStatus !== 'registered') {
            record.registrationStatus = 'invalid'
            record.issueLabels = validIssueLabels([...record.issueLabels, 'INFO_MISSING'])
            record.ticketStatus = 'waiting-material'
          }
        }
        else {
          record.registrationStatus = 'registered'
          if (registration.responsiblePerson !== undefined) record.responsiblePerson = registration.responsiblePerson
          if (registration.responsibleGroup !== undefined) record.responsibleGroup = registration.responsibleGroup
          if (record.rulePackage === undefined || record.directory === undefined) record.directory = registration.directory
          record.problemDescription = registration.problemDescription
          record.ticketStatus = 'analyzing'
        }
      }
    }
    record.status = 'active'
  }
  if (hasAssistantText(event)) {
    record.assistantMessages += 1
    record.firstResponseAt ??= event.time
  }
  if (event.type === 'tool/call') record.toolCalls += 1
  if (isErrorToolResult(event)) {
    record.toolErrors += 1
  }
  const model = requestModel(event)
  if (model?.provider !== undefined) record.provider = model.provider
  if (model?.model !== undefined) record.model = model.model
  const eventType: string = event.type
  if (eventType === 'agent-preset/selected') {
    const selected = (event as unknown as { data: { agentPreset?: unknown } }).data.agentPreset
    if (typeof selected === 'string' && selected) record.agentPreset = selected
  }
  const kind = reasonKind(event)
  if (kind === 'error') {
    record.status = 'error'
    record.lastError = reasonMessage(event)
    record.issueLabels = validIssueLabels([...record.issueLabels, 'EXECUTION_FAILURE'])
  } else if (kind === 'cancelled' || kind === 'aborted') record.status = 'cancelled'
  else if (kind === 'success' || kind === 'completed') {
    record.status = 'completed'
    record.completedAt = event.time
    record.lastError = undefined
    if (record.labelSource === 'system') {
      record.issueLabels = validIssueLabels(record.issueLabels.filter(label => label !== 'EXECUTION_FAILURE'))
    }
  }
  if (kind !== undefined && record.activeTurnStartedAt !== undefined) {
    record.totalDurationMs = (record.totalDurationMs ?? 0) + Math.max(0, event.time - record.activeTurnStartedAt)
    record.activeTurnStartedAt = undefined
  }
}

export function cloneRecord(record: MutableSessionOpsRecord): SessionOpsRecord {
  return JSON.parse(JSON.stringify(record)) as SessionOpsRecord
}
