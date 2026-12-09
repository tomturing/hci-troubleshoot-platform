// 会话事件的前端展示模型：分类、label、长文本截断与按轮次分组。
// 与 React 渲染解耦，便于用 vitest 直接覆盖；不读取任何后端源码（前端门禁为稀疏检出）。

export interface ConversationBlock {
  type: string
  text?: string
  name?: string
  arguments?: string
}

export interface ConversationEventRow {
  type: string
  time?: number
  turn?: number
  step?: number
  callId?: string
  isError?: boolean
  errorReason?: string
  reason?: string
  blocks: ConversationBlock[]
}

export type EventKind = 'user' | 'assistant' | 'tool' | 'error' | 'lifecycle' | 'turn'

export type EventFilter = 'all' | 'user' | 'assistant' | 'tool' | 'error'

// 生命周期/元事件：默认折叠，避免 57 个 step/start + 57 个 step/end 淹没真实对话。
export const LIFECYCLE_TYPES = new Set([
  'step/start', 'step/end', 'permission/preset', 'sandbox/mode', 'approval/policy',
  'agent/inbox/spliced', 'compaction/prune', 'request/header', 'request/context',
  'session/title', 'session/title-llm-request', 'session/end-seed', 'developer/message',
])

// 这些事件没有正文，仅作为时间锚点存在；折叠后仍可按时间定位。
export function isLifecycle(event: ConversationEventRow): boolean {
  return LIFECYCLE_TYPES.has(event.type)
}

export function eventKind(event: ConversationEventRow): EventKind {
  if (event.isError) return 'error'
  if (event.type === 'user/message') return 'user'
  if (event.type === 'assistant/message') return 'assistant'
  if (event.type === 'tool/call' || event.type === 'tool/result') return 'tool'
  if (event.type === 'turn/start' || event.type === 'turn/end') return 'turn'
  return 'lifecycle'
}

export function eventLabel(event: ConversationEventRow): string {
  switch (event.type) {
    case 'user/message': return '用户消息'
    case 'assistant/message': return event.blocks.some(block => block.type === 'reasoning') ? '思考与回复' : '模型回复'
    case 'tool/call': return '工具调用'
    case 'tool/result': return event.isError ? '工具错误' : '工具结果'
    case 'turn/end': return '本轮结束' + (event.reason ? '：' + event.reason : '')
    case 'turn/start': return '本轮开始'
    case 'step/start': return '步骤开始'
    case 'step/end': return '步骤结束'
    case 'system/message': return '系统设定'
    default: return event.type
  }
}

// 供搜索使用的可检索文本：工具调用拼上工具名与参数，正文块拼上文本。
export function searchableText(event: ConversationEventRow): string {
  const parts: string[] = [eventLabel(event), event.errorReason ?? '', event.reason ?? '']
  for (const block of event.blocks) {
    if (block.text) parts.push(block.text)
    if (block.name) parts.push(block.name)
    if (block.arguments) parts.push(block.arguments)
  }
  return parts.join(' ').toLowerCase()
}

export function matchesFilter(event: ConversationEventRow, filter: EventFilter, query: string): boolean {
  const kind = eventKind(event)
  if (filter === 'user' && kind !== 'user') return false
  if (filter === 'assistant' && kind !== 'assistant') return false
  if (filter === 'tool' && kind !== 'tool' && kind !== 'error') return false
  if (filter === 'error' && kind !== 'error') return false
  const needle = query.trim().toLowerCase()
  if (needle && !searchableText(event).includes(needle)) return false
  return true
}

export interface TextPreview {
  text: string
  truncated: boolean
  fullLength: number
}

// 长文本默认只展示前段并保持逐字原文；超出部分由用户按需展开，避免 12000 字系统提示撑爆面板。
export function previewText(text: string | undefined, limit: number): TextPreview {
  const value = text ?? ''
  if (value.length <= limit) return { text: value, truncated: false, fullLength: value.length }
  return { text: value.slice(0, limit), truncated: true, fullLength: value.length }
}

// 工具参数是模型产出的 JSON 字符串，格式化后可读性显著提升；非 JSON 保持原文。
export function formatArguments(raw: string | undefined): string {
  if (!raw) return ''
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed !== null && typeof parsed === 'object') return JSON.stringify(parsed, null, 2)
  } catch {
    // 非 JSON 参数直接原文展示
  }
  return raw
}

export interface TurnGroup {
  key: string
  turn?: number
  events: ConversationEventRow[]
}

// 按 turn 连续分组；缺少 turn 的事件落到前一组（通常是会话初始化阶段），保持时间顺序。
export function groupByTurn(events: ConversationEventRow[]): TurnGroup[] {
  const groups: TurnGroup[] = []
  for (const event of events) {
    const last = groups[groups.length - 1]
    if (typeof event.turn === 'number' && last?.turn === event.turn) {
      last.events.push(event)
      continue
    }
    if (typeof event.turn === 'number' || last === undefined) {
      groups.push({ key: `turn-${event.turn ?? 'init'}-${groups.length}`, turn: event.turn, events: [event] })
    } else {
      last.events.push(event)
    }
  }
  return groups
}

export interface EventCounts {
  all: number
  user: number
  assistant: number
  tool: number
  error: number
}

export function countEvents(events: ConversationEventRow[]): EventCounts {
  const counts: EventCounts = { all: events.length, user: 0, assistant: 0, tool: 0, error: 0 }
  for (const event of events) {
    const kind = eventKind(event)
    if (kind === 'user') counts.user += 1
    else if (kind === 'assistant') counts.assistant += 1
    else if (kind === 'error') counts.error += 1
    else if (kind === 'tool') counts.tool += 1
  }
  return counts
}

export interface DialogTurn {
  role: 'user' | 'assistant'
  time?: number
  text: string
}

const WCOM_USER_PREFIX = '[WeCom group message from WeCom user'
const WCOM_ENV_PREFIXES = ['[WeCom group message from WeCom user', '[WeCom log task directory:']

// 企微交互只保留两类内容：企微群真实发来的用户消息、不含工具调用的模型回复。
// system-reminder / runtime context / 时间采样是运行时注入，不属于「来回对话」，必须排除。
function isGenuineUserMessage(event: ConversationEventRow): boolean {
  if (event.type !== 'user/message') return false
  return event.blocks.some(block => block.type === 'text' && (block.text ?? '').startsWith(WCOM_USER_PREFIX))
}

function stripEnvelope(text: string): string {
  return text.split('\n').filter(line => !WCOM_ENV_PREFIXES.some(prefix => line.startsWith(prefix))).join('\n').trim()
}

export function dialogTurns(events: ConversationEventRow[]): DialogTurn[] {
  const turns: DialogTurn[] = []
  for (const event of events) {
    if (isGenuineUserMessage(event)) {
      const raw = event.blocks.find(block => block.type === 'text')?.text ?? ''
      const text = stripEnvelope(raw)
      if (text) turns.push({ role: 'user', time: event.time, text })
      continue
    }
    if (event.type !== 'assistant/message') continue
    if (event.blocks.some(block => block.type === 'tool-call')) continue
    // 思考块与回复块共存时，取正文（markdown 报告）；只有思考块时取思考块。
    const visible = event.blocks.filter(block => block.type === 'text' && (block.text ?? '').trim())
    const report = visible[visible.length - 1]?.text
    if (report) turns.push({ role: 'assistant', time: event.time, text: report.trim() })
  }
  return turns
}
