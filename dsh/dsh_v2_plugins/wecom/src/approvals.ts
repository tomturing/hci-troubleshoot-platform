import { randomInt, randomUUID } from 'node:crypto'
import type { ApprovalOutcome, ApprovalRequest } from '@deepseek-ai/dsh-user-approval'
import type { TemplateCard } from '@wecom/aibot-node-sdk'
import { readSessionEvents } from './session-events.js'
import { truncateUtf8 } from './util.js'

/** A one-shot approval decision sent from a WeCom conversation. */
export interface ApprovalCommand {
  code: string
  outcome: Extract<ApprovalOutcome, 'allowed-once' | 'rejected'>
}

/** The pending request resolved by an approval command. */
export interface ResolvedApproval {
  code: string
  outcome: ApprovalCommand['outcome']
  toolName: string
}

interface PendingApproval {
  conversationId: string
  code: string
  taskId?: string
  toolName: string
  finish(outcome: ApprovalOutcome): boolean
}

/** Parse approval and rejection commands without forwarding malformed decisions to the model. */
export function parseApprovalCommand(text: string): ApprovalCommand | 'invalid' | undefined {
  const trimmed = text.trim()
  if (!/^\/(?:approve|reject)(?:\s|$)/iu.test(trimmed)) return undefined
  const match = /^\/(approve|reject)\s+([0-9]{6})$/iu.exec(trimmed)
  if (match === null) return 'invalid'
  return {
    code: match[2] as string,
    outcome: match[1]?.toLowerCase() === 'approve' ? 'allowed-once' : 'rejected',
  }
}

/** Owns requester-bound, expiring approval decisions for the WeCom channel. */
export class WeComApprovalRegistry {
  private readonly pending = new Map<string, PendingApproval>()
  private readonly cards = new Map<string, PendingApproval>()

  constructor(private readonly timeoutMs: number) {}

  /** Send one approval prompt and await its single decision. */
  async request(
    conversationId: string,
    request: ApprovalRequest,
    sendPrompt: (text: string) => Promise<void>,
    sendCard?: (card: TemplateCard) => Promise<void>,
  ): Promise<ApprovalOutcome> {
    if (request.signal?.aborted) return 'cancelled'
    const code = this.createCode(conversationId)
    const key = approvalKey(conversationId, code)
    const decision = Promise.withResolvers<ApprovalOutcome>()
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const onAbort = () => { pending.finish('cancelled') }
    const pending: PendingApproval = {
      conversationId,
      code,
      ...(sendCard === undefined ? {} : { taskId: `dsha_${randomUUID().replaceAll('-', '')}` }),
      toolName: request.toolName,
      finish: (outcome) => {
        if (settled) return false
        settled = true
        this.pending.delete(key)
        if (pending.taskId !== undefined) this.cards.delete(pending.taskId)
        if (timer !== undefined) clearTimeout(timer)
        request.signal?.removeEventListener('abort', onAbort)
        decision.resolve(outcome)
        return true
      },
    }
    this.pending.set(key, pending)
    if (pending.taskId !== undefined) this.cards.set(pending.taskId, pending)
    timer = setTimeout(() => pending.finish('unavailable'), this.timeoutMs)
    request.signal?.addEventListener('abort', onAbort, { once: true })
    try {
      if (pending.taskId !== undefined && sendCard !== undefined) {
        try {
          await sendCard(buildApprovalCard(request, pending.taskId))
        } catch {
          await sendPrompt(formatApprovalPrompt(request, code, this.timeoutMs))
        }
      } else {
        await sendPrompt(formatApprovalPrompt(request, code, this.timeoutMs))
      }
    } catch {
      pending.finish('unavailable')
    }
    return decision.promise
  }

  /** Decide only a request originating from the same WeCom conversation. */
  decide(conversationId: string, command: ApprovalCommand): ResolvedApproval | undefined {
    const pending = this.pending.get(approvalKey(conversationId, command.code))
    if (pending === undefined || !pending.finish(command.outcome)) return undefined
    return {
      code: pending.code,
      outcome: command.outcome,
      toolName: pending.toolName,
    }
  }

  /** Decide a tool approval through one WeCom template-card button. */
  decideCard(taskId: string, eventKey: string | undefined): ResolvedApproval | undefined {
    const pending = this.cards.get(taskId)
    if (pending === undefined) return undefined
    const outcome = eventKey === 'approve' ? 'allowed-once' : eventKey === 'reject' ? 'rejected' : undefined
    if (outcome === undefined || !pending.finish(outcome)) return undefined
    return { code: pending.code, outcome, toolName: pending.toolName }
  }

  /** Cancel every pending request for one conversation. */
  cancelConversation(conversationId: string): boolean {
    let cancelled = false
    for (const pending of [...this.pending.values()]) {
      if (pending.conversationId !== conversationId) continue
      cancelled = pending.finish('cancelled') || cancelled
    }
    return cancelled
  }

  /** Cancel every pending request during channel teardown. */
  cancelAll(): void {
    for (const pending of [...this.pending.values()]) pending.finish('cancelled')
  }

  private createCode(conversationId: string): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const code = String(randomInt(100_000, 1_000_000))
      if (!this.pending.has(approvalKey(conversationId, code))) return code
    }
    throw new Error('wecom-channel: could not allocate a unique approval code')
  }
}

/** Render the structured tool call associated with one Harness approval request. */
export function formatApprovalPrompt(request: ApprovalRequest, code: string, timeoutMs: number): string {
  const toolName = request.toolName.toLowerCase() === 'bash' ? 'Bash' : request.toolName
  return [
    toolName + ' 请求执行：' + approvalDetail(request),
    '回复 /approve ' + code + ' 或 /reject ' + code,
    '该审批将在 ' + Math.ceil(timeoutMs / 1_000) + ' 秒后失效。',
  ].join('\n')
}

/** Render a fixed-choice approval as a native WeCom button card. */
export function buildApprovalCard(request: ApprovalRequest, taskId: string): TemplateCard {
  return {
    card_type: 'button_interaction',
    main_title: { title: `${request.toolName} 请求执行`, desc: '请选择是否允许本次操作' },
    sub_title_text: truncateUtf8(approvalDetail(request), 112, '…'),
    button_list: [
      { text: '允许一次', key: 'approve', style: 1 },
      { text: '拒绝', key: 'reject', style: 2 },
    ],
    task_id: taskId,
  }
}

function approvalDetail(request: ApprovalRequest): string {
  const call = request.callId === undefined
    ? undefined
    : [...readSessionEvents(request.agent.session)].reverse().find(event => event.type === 'tool/call'
        && event.data.callId === request.callId)
  if (call?.type === 'tool/call') {
    try {
      const parsed: unknown = JSON.parse(call.data.arguments)
      if (isRecord(parsed) && typeof parsed.command === 'string' && parsed.command.trim()) {
        return truncateUtf8(parsed.command, 2_000, '\n[命令已截断]')
      }
    } catch {
      // The durable tool call remains authoritative; malformed JSON falls back to its raw arguments.
    }
    if (call.data.arguments.trim()) return truncateUtf8(call.data.arguments, 2_000, '\n[参数已截断]')
  }
  return truncateUtf8(request.reason?.trim() || '未提供操作说明。', 2_000, '\n[说明已截断]')
}

function approvalKey(conversationId: string, code: string): string {
  return conversationId + '\0' + code
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
