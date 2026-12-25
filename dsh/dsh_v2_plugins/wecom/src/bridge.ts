import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import {
  generateReqId,
  WSAuthFailureError,
  WSClient,
  WSReconnectExhaustedError,
  type BaseMessage,
  type EnterChatEvent,
  type EventMessage,
  type EventMessageWith,
  type FeedbackEventData,
  type Logger,
  type ReplyMsgItem,
  type SendMsgBody,
  type TemplateCard,
  type TemplateCardEventData,
  type UploadMediaOptions,
  type WSClientOptions,
  type WeComMediaType,
  type WsFrame,
  type WsFrameHeaders,
} from '@wecom/aibot-node-sdk'
import { parseApprovalCommand } from './approvals.js'
import type { Config } from './config.js'
import {
  ConversationManager,
  type ConversationCommandReply,
  type ConversationReply,
} from './conversations.js'
import type { WeComDownloadPort } from './inbound.js'
import {
  GroupTaskRoutingError,
  groupTaskMessagePrefix,
  parseGroupTaskEnvelope,
  resolveGroupTaskDirectory,
  stripLeadingBotMention,
  type GroupTaskBinding,
  type GroupTaskRequest,
} from './group-task.js'
import {
  startRemoteKeepalive,
  startRemoteMetricsServer,
  stopRemoteKeepalive,
  stopRemoteMetricsServer,
} from './remote-region.js'
import type { OutboundFile } from './outbound-file.js'
import { parseQuestionCommand } from './questions.js'
import { PendingInboundQueue } from './inbound-queue.js'
import {
  formatTicketSyncAccepted,
  formatTicketSyncClassificationFailure,
  formatTicketSyncProgress,
  formatTicketSyncTerminal,
  inspectTicketDirectory,
  isMissingTicketDirectoryError,
  isTicketId,
  syncTicketAndWait,
} from './ticket-sync.js'
import { chatTarget, sanitizeWeComText, SeenMessageIds, truncateUtf8, withTimeout } from './util.js'

class TicketDirectoryIncompleteError extends Error {}

const OUTBOUND_TEST_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAMgAAABkCAYAAADDhn8LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAACn0lEQVR4nO3XsZFCQRDEUDIhxA28g1gS4JwrCmQ8QwmoR/vh8Ty74MAN7K2DBzHicAP704FABCKQIxBH4CG4/3HgC+JwPB5HII7AQ3B9QRyBh+B81oGfWKIS1RGII/AQXF8QR+AhOH5iOQIPwf2WA/9BHJsH5wjEEXgIri+II/AQHD+xHIGH4PoP4gg8BOf3DvxJD4yAZR0IJDAClnUgkMAIWNaBQAIjYFkHAgmMgGUdCCQwApZ1IJDACFjWgUACI2BZBwIJjIBlHQgkMAKWdSCQwAhY1oFAAiNgWQcCCYyAZR0IJDAClnUgkMAIWNaBQAIjYFkHAgmMgGUdCCQwApZ1IJDACFjWgUACI2BZBwIJjIBlHQgkMAKWdSCQwAhY1oFAAiNgWQcCCYyAZR0IJDAClnUgkMAIWNaBQAIjYFkHAgmMgGUdCCQwApZ1IJDACFjWgUACI2BZBwIJjIBlHQgkMAKWdSCQwAhY1oFAAiNgWQcCCYyAZR0IJDAClnUgkMAIWNaBQAIjYFkHAgmMgGUdCCQwApZ1IJDACFjWgUACI2BZBwIJjIBlHQgkMAKWdSCQwAhY1oFAAiNgWQcCCYyAZR0IJDAClnUgkMAIWNaBQAIjYFkHAgmMgGUdCCQwAroOBBIYAcs6EEhgBCzrQCCBEbCsA4EERsCyDgQSGAHLOhBIYAQs60AggRGwrAOBBEbAsg4EEhgByzoQSGAELOtAIIERsKwDgQRGwLIOBBIYAcs6EEhgBCzrQCCBEbCsA4EERsCyDgQSGAHLOhBIYAQs6+AFcF3qQZOWm4IAAAAASUVORK5CYII=',
  'base64',
)

const OUTBOUND_TEST_FILE = Buffer.from('WeCom file upload test\n', 'utf8')

/** 返修列表单条消息最多展示的记录数，避免历史较长的群把正文撑到渠道上限。 */
const REPAIR_LIST_LIMIT = 20

interface WeComClientPort extends WeComDownloadPort {
  readonly isConnected: boolean
  on(event: 'connected' | 'authenticated', handler: () => void): this
  on(event: 'disconnected', handler: (reason: string) => void): this
  on(event: 'reconnecting', handler: (attempt: number) => void): this
  on(event: 'error', handler: (error: Error) => void): this
  on(event: 'message', handler: (frame: WsFrame<BaseMessage>) => void | Promise<void>): this
  on(event: 'event', handler: (frame: WsFrame<EventMessage>) => void | Promise<void>): this
  on(
    event: 'event.enter_chat',
    handler: (frame: WsFrame<EventMessageWith<EnterChatEvent>>) => void | Promise<void>,
  ): this
  on(
    event: 'event.template_card_event',
    handler: (frame: WsFrame<EventMessageWith<TemplateCardEventData>>) => void | Promise<void>,
  ): this
  on(
    event: 'event.feedback_event',
    handler: (frame: WsFrame<EventMessageWith<FeedbackEventData>>) => void | Promise<void>,
  ): this
  on(event: 'event.disconnected_event', handler: () => void): this
  connect(): this
  disconnect(): void
  replyStream(
    frame: WsFrameHeaders,
    streamId: string,
    content: string,
    finish?: boolean,
    msgItem?: ReplyMsgItem[],
    feedback?: { id: string },
  ): Promise<unknown>
  replyStreamNonBlocking(
    frame: WsFrameHeaders,
    streamId: string,
    content: string,
    finish?: boolean,
    msgItem?: ReplyMsgItem[],
    feedback?: { id: string },
  ): Promise<unknown>
  replyWelcome(
    frame: WsFrameHeaders,
    body: { msgtype: 'text'; text: { content: string } },
  ): Promise<unknown>
  uploadMedia(
    fileBuffer: Buffer,
    options: UploadMediaOptions,
  ): Promise<{ media_id: string }>
  sendMediaMessage(chatid: string, mediaType: WeComMediaType, mediaId: string): Promise<unknown>
  sendMessage(chatid: string, body: SendMsgBody): Promise<unknown>
  updateTemplateCard(
    frame: WsFrameHeaders,
    templateCard: TemplateCard,
    userids?: string[],
  ): Promise<unknown>
}

interface WeComSlashCommand {
  name: string
  line: string
}

interface RepairResult {
  status: string
  ticket?: string
  id?: string
  reason?: string
  sessionId?: string
  repairSessionId?: string
  repairNo?: string
  text?: string
  stopReason?: string
  messages?: Array<{ id: string; text: string }>
  pauseNotifiedAt?: number | null
}

interface RepairTarget {
  readonly ticket?: string
  readonly repairNo?: string
}

interface RepairForwardAction extends RepairTarget {
  readonly kind: 'create' | 'followup'
  readonly body: string
}

interface RepairManagementAction extends RepairTarget {
  readonly kind: 'list' | 'status' | 'end' | 'help' | 'invalid'
  readonly history?: boolean
  /** 命中返修管理语法但当前不支持的子命令说明。 */
  readonly reason?: string
}

interface RepairSessionRow {
  readonly ticket: string
  readonly repairNo?: string
  readonly actor?: string
  readonly status: string
  readonly remoteSessionId?: string
  readonly updatedAt?: number
  readonly endedAt?: number | null
}

interface RepairRuntime {
  claimRepair(args: { sessionId: string; directory: string; requestedTicket?: string; actor: string; confirmationId: string }): RepairResult
  runRepair(id: string, ticket: string, signal: AbortSignal): Promise<RepairResult>
  forwardRepair(args: { sessionId: string; chatId?: string; ticket: string; actor: string; requestId: string; message: string; signal: AbortSignal; create?: boolean }): Promise<RepairResult>
  listRepairSessions?(sessionId: string): RepairSessionRow[]
  listAllRepairSessions?(): Array<{ ticket: string; sessionId: string; chatId: string; actor: string; status: string }>
  findRepairSession?(args: { sessionId: string; ticket?: string; repairNo?: string }): RepairSessionRow | undefined
  endRepairSession?(args: { sessionId: string; ticket?: string; repairNo?: string }): RepairSessionRow | undefined
  repairStatus?(args: { sessionId: string; ticket: string; signal: AbortSignal }): Promise<RepairResult>
  markRepairPauseNotified?(args: { sessionId: string; ticket: string }): boolean
  repairAck?(args: { sessionId: string; ticket: string; ids: string[]; signal: AbortSignal }): Promise<RepairResult>
  getRepairDelivery?(args: { sessionId: string; ticket: string; eventId: string }): { status: string; attempts?: number } | undefined
  markRepairDeliverySent?(args: { sessionId: string; ticket: string; eventId: string }): { status: string; attempts?: number } | undefined
  markRepairDeliveryAcked?(args: { sessionId: string; ticket: string; eventId: string }): { status: string; attempts?: number } | undefined
}

interface RepairSessionBiRuntime {
  recordRepairSession(input: { sessionId: string; ticketId: string; groupId: string; remoteSessionId?: string; actor?: string; message?: string; requestId?: string; output?: string; eventId?: string; deliveryStatus?: 'pending' | 'sent' | 'acked' | 'failed' | 'unknown'; attempts?: number; status?: 'active' | 'completed' | 'cancelled' | 'error'; lastError?: string }): Promise<unknown>
}

function repairReply(result: RepairResult): string {
  const ticket = result.ticket ?? '当前工单'
  switch (result.status) {
    case 'succeeded': return `${ticket} 返修成功。`
    case 'failed': return `${ticket} 返修失败，Windows DSH 已明确返回失败，请人工核对。`
    case 'running': return `${ticket} 的返修已登记，请等待执行结果。`
    case 'disabled': return '当前实例未启用 Windows DSH 返修。'
    case 'ticket_mismatch': return '确认消息中的工单与本群绑定工单不一致。'
    case 'claimed_elsewhere': return `${ticket} 已在另一会话登记返修，请人工核对。`
    case 'no_recommendation': return `${ticket} 当前没有可登记的返修任务。`
    default: {
      const reason = result.reason === 'interaction' ? 'Windows DSH 请求人工交互'
        : result.reason === 'unconfirmed_result' ? 'Windows DSH 未明确返回成功或失败'
          : ['transport_acceptance_unknown', 'transport'].includes(result.reason ?? '') ? '无法连接 Windows DSH 或未收到受理回执'
          : 'Windows DSH 执行结束状态未确认'
      return `${ticket} 返修异常。${reason}，请人工核对。${result.sessionId ? ` Windows 会话 ID ${result.sessionId}` : ''}`
    }
  }
}

/** 返修命令较多，群内提供一条独立帮助，避免用户翻通用 /help。 */
function repairHelpText(): string {
  return [
    '【返修帮助｜Windows DSH】',
    '新建：返修 Q2026120400001（可换行继续写材料；同一工单复用原 Windows 会话）',
    '补充：补充 R7K2 要补充的内容（也可以引用返修回显后直接发送）',
    '查询：返修列表（进行中，最近 20 条）；返修列表 历史；返修列表 Q2026120400001；返修状态 R7K2',
    '结束：结束返修 R7K2（历史保留；再发「返修 Q…」可重新打开）',
    '帮助：返修帮助（也可发送 help 返修 或 /help 返修）',
    '说明：附件暂不转发；实际返修单数量与结果以 Windows DSH 回显为准。',
  ].join('\n')
}

interface WeComResponseStream {
  isStarted(): boolean
  isClosed(): boolean
  start(): Promise<void>
  /** 计划发送完成后放行正文；成功发送计划时丢弃此前缓存的计划/草稿。 */
  allowProgress(discardBuffered: boolean): void
  push(textDelta: string): void
  defer(): Promise<void>
  /** 发送最终正文；attachFeedback 为真时在消息体附带反馈 id。 */
  finish(reply: ConversationReply, attachFeedback?: boolean): Promise<void>
}

interface FeedbackBinding {
  readonly sessionId: string
  readonly chatId: string
  readonly userId: string
  readonly createdAt: number
}

interface FeedbackRecord {
  readonly id: string
  readonly rating: 'accurate' | 'inaccurate' | 'cancelled' | 'unknown'
  readonly content?: string
  readonly reasons: readonly string[]
  readonly userId?: string
  readonly createdAt: number
}

interface SessionOpsFeedbackRuntime {
  recordFeedback(sessionId: string, feedback: FeedbackRecord): Promise<unknown>
}

export type WeComClientFactory = (options: WSClientOptions) => WeComClientPort

/** Live WeCom WebSocket ↔ DeepSeek Harness bridge. */
export class WeComHarnessBridge {
  private readonly log
  private readonly conversations: ConversationManager
  private readonly seen: SeenMessageIds
  private readonly seenCardEvents: SeenMessageIds
  private readonly allowedHarnessCommands: ReadonlySet<string>
  private readonly feedbackBindings = new Map<string, FeedbackBinding>()
  private readonly repairOutputMessageTickets = new Map<string, string>()
  private client: WeComClientPort | undefined
  private conversationsReady: Promise<void> = Promise.resolve()
  private stopping = false
  private readonly repairShutdown = new AbortController()
  private readonly repairs = new Set<Promise<void>>()
  private readonly activeRepairIds = new Set<string>()
  private readonly activeRepairTickets = new Set<string>()
  private readonly pendingInbound = new PendingInboundQueue()

  constructor(
    private readonly ctx: Context,
    private readonly config: Config,
    private readonly clientFactory: WeComClientFactory = options => new WSClient(options),
  ) {
    if (!isAbsolute(config.cwd)) throw new Error(`wecom-channel: cwd must be absolute, got ${JSON.stringify(config.cwd)}`)
    if (!isAbsolute(config.inboundFileDirectory)) {
      throw new Error(
        `wecom-channel: inboundFileDirectory must be absolute, got ${JSON.stringify(config.inboundFileDirectory)}`,
      )
    }
    if (config.approvalTimeoutMs >= config.responseTimeoutMs) {
      throw new Error('wecom-channel: approvalTimeoutMs must be less than responseTimeoutMs')
    }
    this.log = ctx.logger('wecom')
    this.conversations = new ConversationManager(ctx, config, (target, file) => this.sendLocalFile(target, file))
    this.seen = new SeenMessageIds(config.maxSeenMessageIds)
    this.seenCardEvents = new SeenMessageIds(config.maxSeenMessageIds)
    this.allowedHarnessCommands = new Set(config.allowedHarnessCommands)
  }

  /** Stay dormant without credentials, or authenticate and wait for WeCom readiness. */
  async start(): Promise<void> {
    wecomDiagnostic(`start invoked: bot_id=${this.config.botId.trim() ? 'present' : 'missing'}, secret_ref=${this.config.secretRef.trim() ? 'present' : 'missing'}`)
    if (!this.config.botId.trim()) {
      this.log.info('WeCom channel is inactive: configure botId or WECOM_BOT_ID to enable it')
      return
    }
    if (!this.config.secretRef.trim()) {
      this.log.warn('WeCom channel is inactive: secretRef is empty')
      return
    }
    const resolved = await this.ctx.credentials.resolve(credentialRef(this.config.secretRef))
    const secret = resolved?.value.trim()
    wecomDiagnostic(`credential resolved: ${secret ? 'present' : 'missing'}`)
    if (!secret) {
      this.log.warn(
        'WeCom channel is inactive: credential %s is not configured',
        JSON.stringify(this.config.secretRef),
      )
      return
    }
    wecomDiagnostic('initializing conversation manager')
    startRemoteKeepalive()
    startRemoteMetricsServer()
    await this.pendingInbound.initialize()
    const conversationsReady = this.conversations.initialize()
    this.conversationsReady = conversationsReady
    const client = this.createClient(secret)
    this.client = client
    const ready = Promise.withResolvers<void>()
    let readySettled = false
    const resolveReady = (): void => {
      if (readySettled) return
      readySettled = true
      ready.resolve()
    }
    const rejectReady = (error: Error): void => {
      if (readySettled) return
      readySettled = true
      ready.reject(error)
    }

    client.on('connected', () => { wecomDiagnostic('WebSocket connected; authenticating'); this.log.info('WeCom WebSocket connected; authenticating') })
    client.on('authenticated', () => { wecomDiagnostic('AI Bot authenticated'); resolveReady() })
    client.on('disconnected', reason => {
      if (!this.stopping) this.log.warn('WeCom WebSocket disconnected: %s', reason)
    })
    client.on('reconnecting', attempt => this.log.warn('WeCom WebSocket reconnect attempt %d', attempt))
    client.on('error', error => {
      if (error instanceof WSAuthFailureError || error instanceof WSReconnectExhaustedError) {
        rejectReady(error)
      }
      wecomDiagnostic(`WebSocket error: ${error.message}`)
      if (!this.stopping) this.log.error('WeCom WebSocket error: %s', error.message)
    })
    client.on('event.disconnected_event', () => {
      if (!this.stopping) this.log.error('WeCom connection was replaced by another client for this Bot ID')
    })
    client.on('message', async frame => this.handleMessage(frame))
    client.on('event', async (frame) => {
      const event = frame.body?.event as { eventtype?: string; event_type?: string } | undefined
      const eventType = event?.eventtype ?? event?.event_type ?? '(unknown)'
      cardDiagnostic(`event received: eventtype=${eventType}`)
      if (eventType === 'template_card_event') {
        await this.handleTemplateCard(frame as WsFrame<EventMessageWith<TemplateCardEventData>>)
      }
    })
    client.on('event.enter_chat', async frame => this.handleWelcome(frame))
    client.on('event.template_card_event', async frame => this.handleTemplateCard(frame))
    client.on('event.feedback_event', async frame => this.handleFeedback(frame as WsFrame<EventMessageWith<FeedbackEventData>>))

    try {
      client.connect()
      await withTimeout(ready.promise, this.config.startupTimeoutMs, 'WeCom authentication')
      this.log.info('WeCom AI Bot authenticated for Bot ID %s', this.config.botId)
      await withTimeout(conversationsReady, this.config.startupTimeoutMs, 'WeCom conversation initialization')
      wecomDiagnostic('conversation manager initialized')
      void this.replayPendingMessages()
      void this.recoverRepairTrackers()
    } catch (error) {
      wecomDiagnostic(`start failed: ${formatDiagnosticError(error)}`)
      await this.stop()
      throw error
    }
  }

  /** Stop ingress and drain owned conversations. */
  async stop(): Promise<void> {
    if (this.stopping) return
    this.stopping = true
    stopRemoteKeepalive()
    stopRemoteMetricsServer()
    this.repairShutdown.abort()
    this.client?.disconnect()
    await Promise.all([this.conversations.dispose(), ...this.repairs])
  }

  private createClient(secret: string): WeComClientPort {
    const sdkLogger: Logger = {
      debug: (message, ...args) => this.log.debug(message, ...args),
      info: (message, ...args) => this.log.info(message, ...args),
      warn: (message, ...args) => this.log.warn(message, ...args),
      error: (message, ...args) => this.log.error(message, ...args),
    }
    return this.clientFactory({
      botId: this.config.botId,
      secret,
      wsUrl: this.config.websocketUrl,
      scene: this.config.scene,
      logger: sdkLogger,
      reconnectInterval: this.config.reconnectIntervalMs,
      maxReconnectAttempts: this.config.maxReconnectAttempts,
      maxAuthFailureAttempts: this.config.maxAuthFailureAttempts,
      requestTimeout: this.config.sendTimeoutMs,
      plug_version: 'wecom/0.1.33',
    })
  }

  private async handleWelcome(frame: WsFrame<EventMessageWith<EnterChatEvent>>): Promise<void> {
    if (!this.config.welcomeText.trim()) return
    try {
      await withTimeout(
        this.requireClient().replyWelcome(frame, {
          msgtype: 'text',
          text: { content: truncateUtf8(sanitizeWeComText(this.config.welcomeText), this.config.maxReplyBytes) },
        }),
        this.config.sendTimeoutMs,
        'WeCom welcome reply',
      )
    } catch (error) {
      this.log.error('WeCom welcome reply failed: %s', String(error))
    }
  }

  private async handleTemplateCard(
    frame: WsFrame<EventMessageWith<TemplateCardEventData>>,
  ): Promise<void> {
    const body = frame.body
    if (body === undefined) {
      cardDiagnostic('callback ignored: body is missing')
      return
    }
    const parsed = parseTemplateCardCallback(body)
    if (parsed === undefined) {
      cardDiagnostic(`callback ignored: task_id is missing; event_keys=${recordKeys(body.event)}`)
      return
    }
    if (this.seenCardEvents.hasOrAdd(body.msgid)) {
      cardDiagnostic('callback ignored: duplicate msgid')
      return
    }
    cardDiagnostic(`callback ignored: template cards are disabled; task_id=${parsed.taskId}`)
    const from = body.from as typeof body.from & { chat_id?: string }
    const bodyRecord = body as typeof body & { chat_id?: string }
    const chatId = body.chatid ?? bodyRecord.chat_id ?? from.chat_id
    try {
      await this.sendMarkdown(
        chatId ?? body.from.userid,
        '企微卡片交互已关闭。请直接发送自然语言补充；工具审批请使用消息中给出的 `/approve` 或 `/reject` 命令。',
        'WeCom disabled template-card notice',
      )
      cardDiagnostic('result message succeeded')
    } catch (error) {
      this.log.error('WeCom template-card result message failed: %s', String(error))
      cardDiagnostic(`result message failed: ${errorName(error)}`)
    }
  }

  private async handleFeedback(frame: WsFrame<EventMessageWith<FeedbackEventData>>): Promise<void> {
    const body = frame.body
    if (body === undefined) return
    const feedback = parseFeedbackEvent(body)
    if (feedback === undefined) {
      this.log.warn('WeCom feedback event ignored: missing feedback id')
      return
    }
    const binding = this.feedbackBindings.get(feedback.id)
    if (binding === undefined) {
      this.log.warn('WeCom feedback event ignored: unknown feedback id %s', feedback.id)
      return
    }
    const runtime = (this.ctx as Context & { get?: (key: string) => unknown }).get?.('sessionOps') as SessionOpsFeedbackRuntime | undefined
    if (runtime === undefined) {
      this.log.warn('WeCom feedback received but session BI runtime is unavailable')
      return
    }
    try {
      await runtime.recordFeedback(binding.sessionId, {
        ...feedback,
        userId: feedback.userId ?? binding.userId,
        createdAt: Date.now(),
      })
      this.log.info('WeCom feedback recorded: session=%s rating=%s', binding.sessionId, feedback.rating)
    } catch (error) {
      this.log.error('WeCom feedback record failed: %s', String(error))
    }
  }

  private async handleMessage(frame: WsFrame<BaseMessage>): Promise<void> {
    const message = frame.body
    if (this.stopping || message === undefined) return
    const allowed = this.allowed(message)
    // 入站消息只记录元数据，用于区分「未送达机器人」与「已收到但被过滤」；
    // ctx logger 的 info 在容器里不输出到 stdout/stderr，必须走诊断通道。
    wecomDiagnostic(
      `inbound msgid=${message.msgid} chattype=${message.chattype ?? ''} `
      + `msgtype=${message.msgtype ?? ''} allowed=${String(allowed)}`,
    )
    if (!allowed) return
    if (!await this.pendingInbound.enqueue(frame)) return
    try {
      await this.processMessage(frame)
      await this.pendingInbound.remove(message.msgid)
    } catch (error) {
      this.log.error('WeCom message %s processing failed and remains queued: %s', message.msgid, String(error))
    }
  }

  private async replayPendingMessages(): Promise<void> {
    for (const frame of this.pendingInbound.frames()) {
      if (this.stopping) return
      await this.processMessage(frame).then(
        () => this.pendingInbound.remove(frame.body?.msgid ?? ''),
        error => { this.log.error('WeCom pending message replay failed: %s', String(error)) },
      )
    }
  }

  private async processMessage(frame: WsFrame<BaseMessage>): Promise<void> {
    const message = frame.body
    if (this.stopping || message === undefined || this.seen.hasOrAdd(message.msgid) || !this.allowed(message)) return
    await this.conversationsReady
    let responseStream: WeComResponseStream | undefined
    try {
      const forwardedRepair = parseRepairForwardCommand(message)
      if (forwardedRepair !== undefined) {
        await this.handleRepairForward(frame, message, forwardedRepair)
        return
      }
      const quotedRepair = this.parseTrustedRepairQuote(message)
      if (quotedRepair !== undefined) {
        await this.handleRepairForward(frame, message, quotedRepair)
        return
      }
      const repairManagement = parseRepairManagementCommand(message)
      if (repairManagement !== undefined) {
        await this.handleRepairManagement(frame, message, repairManagement)
        return
      }
      if (looksLikeRepairCommand(message)) {
        await this.sendReply(frame, { text: '返修命令格式不正确。请使用“返修 Q工单号”或“补充 Q工单号 内容”。', images: [] })
        return
      }
      const repair = repairCommand(message)
      if (repair !== null) {
        await this.handleRepair(frame, message, repair || undefined)
        return
      }
      const command = slashCommand(message)
      const questionCommand = parseQuestionCommand(messageText(message) ?? '')
      if (questionCommand === 'invalid') {
        await this.sendReply(frame, {
          text: '交互命令格式不正确。请按问题消息中的 /select、/custom、/skip 或 /submit 示例回复。',
          images: [],
        })
        return
      }
      if (questionCommand !== undefined) {
        const result = this.conversations.answerQuestion(message, questionCommand)
        await this.sendReply(frame, { text: result.message, images: [] })
        return
      }
      const approvalCommand = parseApprovalCommand(command?.line ?? '')
      if (approvalCommand === 'invalid') {
        await this.sendReply(frame, {
          text: '审批命令格式不正确。请回复 /approve 123456 或 /reject 123456。',
          images: [],
        })
        return
      }
      if (approvalCommand !== undefined) {
        const resolved = this.conversations.decideApproval(message, approvalCommand)
        const text = resolved === undefined
          ? '没有找到待处理的审批 ' + approvalCommand.code + '；它可能已完成、取消或超时。'
          : resolved.outcome === 'allowed-once'
            ? '已批准 ' + resolved.toolName + '（' + resolved.code + '），正在继续执行。'
            : '已拒绝 ' + resolved.toolName + '（' + resolved.code + '）。'
        await this.sendReply(frame, { text, images: [] })
        return
      }
      if (command?.name === 'bot-ping') {
        await this.sendReply(frame, { text: 'pong — 企微机器人已连接。', images: [] })
        return
      }
      if (command?.name === 'help' || command?.name === 'bot-help') {
        await this.sendReply(frame, { text: this.helpText(), images: [] })
        return
      }
      if (command?.name === 'new' || command?.name === 'reset') {
        if (message.chattype === 'group') {
          await this.sendReply(frame, { text: '企微群沿用首轮排查计划与会话。请直接补充或追问当前工单。', images: [] })
          return
        }
        await this.conversations.reset(message)
        await this.sendReply(frame, {
          text: '已开启新对话。下一条消息会使用全新的会话上下文，旧会话历史仍保留在网页端。',
          images: [],
        })
        return
      }
      if (command?.name === 'bot-image-test') {
        await this.sendReply(frame, {
          text: '蓝色测试图片发送成功。',
          images: [{ data: OUTBOUND_TEST_PNG, mediaType: 'image/png', name: 'wecom-image-test.png' }],
        })
        return
      }
      if (command?.name === 'bot-file-test') {
        await this.sendMedia(
          chatTarget(message),
          OUTBOUND_TEST_FILE,
          'file',
          'wecom-file-test.txt',
          'WeCom file',
        )
        await this.sendReply(frame, { text: '文本附件发送成功。', images: [] })
        return
      }
      if (command?.name === 'bot-cancel') {
        const cancelled = this.conversations.cancel(message)
        await this.sendReply(frame, {
          text: cancelled ? '已请求取消当前生成。' : '当前没有正在生成的回复。',
          images: [],
        })
        return
      }
      if (command?.name === 'bot-status') {
        await this.sendReply(frame, {
          text: '企微长连接正常，分析会话按单聊/群聊独立持久化。',
          images: [],
        })
        return
      }
      if (command?.name === 'feedback') {
        await this.sendReply(frame, {
          text: '企微运营卡片已关闭。请直接在群内补充处理状态、结果质量和主要问题，后续人员可据此继续分析；结构化运营状态请在 Session BI 页面维护。',
          images: [],
        })
        return
      }
      if (command?.name === 'export') {
        await this.sendReply(frame, {
          text: '/export 依赖网页下载界面，企微暂不支持。会话内容没有发送给模型。',
          images: [],
        })
        return
      }
      if (command !== undefined && this.allowedHarnessCommands.has(command.name)) {
        const outcome = await this.conversations.executeCommand(
          message,
          command.line,
          text => this.sendReply(frame, { text, images: [] }),
        )
        await this.sendReply(frame, this.commandReply(command.name, outcome))
        return
      }
      if (command !== undefined) {
        await this.sendReply(frame, {
          text: `未知或未开放的命令 /${command.name}。该内容没有发送给模型；发送 /help 查看可用命令。`,
          images: [],
        })
        return
      }

      const parsedTask = message.chattype === 'group' && this.config.groupTaskRouting
        ? parseGroupTaskEnvelope(messageText(message))
        : { kind: 'none' as const }
      if (parsedTask.kind === 'invalid') {
        await this.sendReply(frame, { text: parsedTask.message, images: [] })
        return
      }
      const chatName = extractOptionalChatName(message)
      const task = parsedTask.kind === 'task'
        ? await this.resolveGroupTaskOrSync(frame, parsedTask.task, chatName)
        : undefined
      if (parsedTask.kind === 'task' && task === undefined) return
      const routedMessage = parsedTask.kind === 'task'
        ? {
            ...message,
            text: {
              content: `${groupTaskMessagePrefix(task as NonNullable<typeof task>)}\n${
                parsedTask.task.weknoraInvestigationKbSearch === undefined
                  ? ''
                  : `weknora排查思路是否检索：${parsedTask.task.weknoraInvestigationKbSearch ? '是' : '否'}\n`
              }${parsedTask.task.question}`,
            },
          }
        : message
      const feedbackId = generateReqId('dshfb')
      this.rememberFeedback(feedbackId, {
        sessionId: this.conversations.sessionIdForMessage(message),
        chatId: chatTarget(message),
        userId: message.from.userid,
        createdAt: Date.now(),
      })
      responseStream = this.createResponseStream(frame, feedbackId)
      const reply = await this.conversations.process(
        routedMessage,
        this.requireClient(),
        text => this.sendMarkdown(chatTarget(message), text, 'WeCom interaction prompt'),
        task,
        parsedTask.kind === 'task'
          ? async (sessionId) => {
              try {
                await this.sendMarkdown(
                  chatTarget(message),
                  `分析会话已经建立，会话ID：${sessionId}`,
                  'WeCom analysis-session acknowledgement',
                )
              } catch (error) {
                this.log.warn('WeCom analysis-session acknowledgement failed: %s', String(error))
              }
            }
          : undefined,
        () => responseStream?.start() ?? Promise.resolve(),
        async (deferredReply) => {
          try {
            await this.sendActiveReply(chatTarget(message), deferredReply, feedbackId)
            this.confirmReportDelivery(message, deferredReply)
            await this.sendCompletionMention(message)
          } catch (error) {
            this.log.error('WeCom deferred analysis reply failed: %s', String(error))
          }
        },
        textDelta => responseStream?.push(textDelta),
        () => responseStream?.defer() ?? Promise.resolve(),
        undefined,
        async plan => {
          await responseStream?.finish({ text: plan, images: [] })
        },
        discardBuffered => responseStream?.allowProgress(discardBuffered),
      )
      if (reply !== undefined) {
        if (responseStream.isClosed()) await this.sendActiveReply(chatTarget(message), reply, feedbackId)
        else await responseStream.finish(reply, true)
        this.confirmReportDelivery(message, reply)
        await this.sendCompletionMention(message)
      }
    } catch (error) {
      this.log.error('WeCom message %s failed: %s', message.msgid, String(error))
      try {
        const visibleError = error instanceof GroupTaskRoutingError
          ? error.message
          : error instanceof Error && error.message.startsWith('规则包')
            ? error.message
            : '处理消息时发生错误，请稍后重试。'
        const reply = {
          text: visibleError,
          images: [],
        }
        if (responseStream?.isStarted()) {
          await responseStream.finish(reply)
          await this.sendCompletionMention(message)
        } else await this.sendReply(frame, reply)
      } catch (sendError) {
        this.log.error('WeCom error reply failed: %s', String(sendError))
      }
    }
  }

  /** 目录缺失或尚无材料时沿用手动同步接口，完成事件优先于排障启动。 */
  private async resolveGroupTaskOrSync(
    frame: WsFrame<BaseMessage>,
    request: GroupTaskRequest,
    chatName: string | undefined,
  ): Promise<GroupTaskBinding | undefined> {
    const options = {
      ...(request.region === undefined ? {} : { requestedRegion: request.region }),
      chatId: chatTarget(frame.body as BaseMessage),
      ...(chatName === undefined ? {} : { chatName }),
    }
    const buildTask = async () => ({
      ...await resolveGroupTaskDirectory(this.config.cwd, request.directory, options),
      ...(request.rulePackage === undefined ? {} : { rulePackage: request.rulePackage }),
      ...(request.responsiblePerson === undefined ? {} : { responsiblePerson: request.responsiblePerson }),
      ...(request.responsibleGroup === undefined ? {} : { responsibleGroup: request.responsibleGroup }),
      question: request.question,
    })
    const checkMaterials = async (task: GroupTaskBinding) => {
      if (!isTicketId(request.directory) || task.region === 'my') return true
      const state = await inspectTicketDirectory(task.absoluteDirectory)
      if (state.kind === 'classification-required') {
        throw new GroupTaskRoutingError(
          formatTicketSyncClassificationFailure(request.directory, state.classification),
        )
      }
      return state.kind !== 'empty'
    }
    try {
      const task = await buildTask()
      if (!await checkMaterials(task)) throw new TicketDirectoryIncompleteError(request.directory)
      return task
    } catch (error) {
      const syncable = isMissingTicketDirectoryError(error, request.directory)
        || error instanceof TicketDirectoryIncompleteError
      if (!syncable || !isTicketId(request.directory)) throw error
      let ready: boolean
      try {
        ready = await syncTicketAndWait(this.config.ticketSyncUrl, request.directory, {
          onAccepted: async (snapshot, created) => {
            await this.sendReply(frame, { text: formatTicketSyncAccepted(snapshot, created), images: [] })
          },
          onProgress: async snapshot => {
            await this.sendReply(frame, { text: formatTicketSyncProgress(snapshot), images: [] })
          },
          onTerminal: async snapshot => {
            await this.sendReply(frame, { text: formatTicketSyncTerminal(snapshot), images: [] })
          },
        })
      } catch (syncError) {
        this.log.error('自动触发 ticket-sync 失败 ticket=%s: %s', request.directory, String(syncError))
        await this.sendReply(frame, {
          text: `【日志同步触发失败：${request.directory}\n${syncError instanceof Error ? syncError.message : String(syncError)}\n本次未开始排障分析，请稍后重试。】`,
          images: [],
        })
        return undefined
      }
      if (!ready) return undefined
      // 同步终态消息已经发送完毕；现在才重新解析目录并进入正常排障链路。
      const task = await buildTask()
      if (!await checkMaterials(task)) {
        await this.sendReply(frame, {
          text: `【日志同步未完成：${request.directory}\n原因：工单目录中仍没有可用的 HCI 或 VDI 日志材料\n本次未开始排障分析，请确认日志已上传后重试。】`,
          images: [],
        })
        return undefined
      }
      return task
    }
  }

  private helpText(): string {
    const harnessCommands = [...this.allowedHarnessCommands].map(name => `/${name}`).join('、') || '（未开放）'
    return [
      '企微机器人',
      '/new — 单聊开启全新的持久会话，旧历史保留',
      '/reset — 单聊中 /new 的别名',
      '/help、/bot-help — 显示本帮助',
      '/bot-ping — 检查连通性',
      '/bot-image-test — 发送一张蓝色图片，检查图片出站链路',
      '/bot-file-test — 发送一个文本附件，检查文件出站链路',
      '/bot-status — 查看当前会话状态',
      '/feedback — 说明如何补充运营反馈（企微不发送卡片）',
      '/bot-cancel — 取消当前生成',
      '/approve 123456 — 批准一次待处理工具调用',
      '/reject 123456 — 拒绝一次待处理工具调用',
      '/select、/custom、/skip、/submit — 回答并提交群内交互问题',
      `已开放的命令：${harnessCommands}（仅在当前 preset 注册后可用）`,
      ...(this.config.groupTaskRouting
        ? ['群聊首次任务完整格式：目录：{工单号}；问题：{需要分析的问题}。目录须是日志目录下已有 HCI 或 VDI 资料的工单目录。同一群永久绑定一个目录。']
        : []),
      '返修用法：返修 Qxxxxxxxx / 补充 Rxxxx 内容 / 返修列表 / 返修状态 Rxxxx / 结束返修 Rxxxx；发送“返修帮助”（或 help 返修、/help 返修）查看完整说明。',
      '其他斜杠命令会被插件拒绝，不会送给模型；普通消息会交给当前默认模型处理。',
    ].join('\n')
  }

  private commandReply(name: string, outcome: ConversationCommandReply): ConversationReply {
    if (outcome.execution === undefined) {
      return {
        text: `当前会话的 agent preset 没有注册 /${name}。该内容没有发送给模型。`,
        images: [],
      }
    }
    const direct = outcome.execution.result.text?.trim()
      || (outcome.execution.result.kind === 'success' ? `/${name} 已执行。` : `/${name} 执行失败。`)
    const text = outcome.response?.text ? `${direct}\n\n${outcome.response.text}` : direct
    return {
      text,
      images: outcome.response?.images ?? [],
    }
  }

  private allowed(message: BaseMessage): boolean {
    const group = message.chattype === 'group'
    const policy = group ? this.config.groupPolicy : this.config.singlePolicy
    const allow = group ? this.config.groupAllowFrom : this.config.singleAllowFrom
    if (policy === 'disabled') return false
    return policy === 'open' || allow.includes(message.from.userid)
  }

  private createResponseStream(frame: WsFrame<BaseMessage>, feedbackId: string): WeComResponseStream {
    const client = this.requireClient()
    const target = chatTarget(frame.body as BaseMessage)
    const thinking = '当前正在思考分析中，分析完成以后会回复您结果，请稍候...'
    let started = false
    let progressAllowed = false
    let closed = false
    let streamed = ''

    const final = async (reply: ConversationReply, attachFeedback = false): Promise<void> => {
      if (closed) return
      const fallback = reply.images.length > 0 ? '图片回复' : '处理完成。'
      const text = truncateUtf8(sanitizeWeComText(reply.text || fallback), this.config.maxReplyBytes)
      await this.retry(async () => withTimeout(
        client.sendMessage(target, {
          msgtype: 'markdown',
          markdown: {
            content: text,
            ...(attachFeedback ? { feedback: { id: feedbackId } } : {}),
          },
        } as SendMsgBody),
        this.config.sendTimeoutMs,
        'WeCom independent message finish',
      ))
      closed = true
      for (const image of reply.images) {
        const filename = image.name?.trim() || imageFilename(image.mediaType)
        await this.sendMedia(chatTarget(frame.body as BaseMessage), Buffer.from(image.data), 'image', filename, 'WeCom image')
      }
    }

    return {
      isStarted: () => started,
      isClosed: () => closed,
      start: async () => {
        if (started) return
        await this.retry(async () => withTimeout(
          client.sendMessage(target, { msgtype: 'markdown', markdown: { content: thinking } } as SendMsgBody),
          this.config.sendTimeoutMs,
          'WeCom independent thinking message',
        ))
        started = true
      },
      allowProgress: (discardBuffered) => {
        if (closed || progressAllowed) return
        if (discardBuffered) streamed = ''
        progressAllowed = true
      },
      push: (textDelta) => {
        if (closed || !textDelta) return
        streamed += textDelta
      },
      defer: async () => {
        if (closed) return
        if (!progressAllowed) {
          await final({ text: '分析仍在进行，完成后会自动发送最终结果。', images: [] })
          return
        }
        const content = streamed.trim()
          ? `${truncateUtf8(streamed, this.config.maxReplyBytes - 80)}\n\n分析仍在进行，完成后会自动发送最终结果。`
          : '分析仍在进行，完成后会自动发送最终结果。'
        await final({ text: content, images: [] })
      },
      finish: final,
    }
  }

  private confirmReportDelivery(message: BaseMessage, reply: ConversationReply): void {
    // 仅确认成功发送的完整正文；截断或仅生成消息均不能视为完整报告送达。
    if (Buffer.byteLength(reply.text, 'utf8') > this.config.maxReplyBytes) return
    const core = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('hciCaseCore') as
      { markDeliveredBySummary(sessionId: string, summary: string): boolean } | undefined
    try { core?.markDeliveredBySummary(this.conversations.sessionIdForMessage(message), reply.text) }
    catch (error) { this.log.warn('WeCom 报告已发送但送达状态写回失败：%s', String(error)) }
  }

  private async handleRepair(frame: WsFrame<BaseMessage>, message: BaseMessage, requestedTicket?: string): Promise<void> {
    const core = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('hciCaseCore') as RepairRuntime | undefined
    if (!core?.claimRepair) {
      await this.sendReply(frame, { text: repairReply({ status: 'disabled' }), images: [] })
      return
    }
    const result = await this.conversations.claimRepair(message, (sessionId, directory) => this.stopping ? undefined : core.claimRepair({
      sessionId, directory, ...(requestedTicket === undefined ? {} : { requestedTicket }),
      actor: message.from.userid, confirmationId: message.msgid,
    }))
    if (!['accepted', 'running'].includes(result?.status ?? '') || !result?.id || !result.ticket) {
      await this.sendReply(frame, { text: result ? repairReply(result) : '请在已绑定工单且排查结束的原群确认返修。', images: [] })
      return
    }
    const { id, ticket } = result
    if (this.activeRepairIds.has(id)) {
      await this.sendReply(frame, { text: `${ticket} 的返修仍在进行，完成后会通知本群。`, images: [] })
      return
    }
    this.activeRepairIds.add(id)
    const traceId = id.replaceAll('-', '')
    const job = (async () => {
      try {
        await this.sendReply(frame, { text: result.status === 'accepted'
          ? `已确认 ${ticket}，返修任务已登记，正在连接 Windows DSH。完成后会通知本群。`
          : `${ticket} 的返修仍在进行，正在查询 Windows DSH 结果。`, images: [] })
      } catch {
        this.log.warn('trace_id=%s 返修确认回执发送失败', traceId)
      }
      const outcome = await core.runRepair(id, ticket, this.repairShutdown.signal)
      this.log.info('trace_id=%s 返修状态 %s', traceId, outcome.status)
      if (!this.stopping) await this.sendMarkdown(chatTarget(message), repairReply(outcome), 'WeCom repair result')
    })().catch(() => this.log.error('trace_id=%s 返修结果处理失败', traceId))
    this.repairs.add(job)
    void job.finally(() => { this.repairs.delete(job); this.activeRepairIds.delete(id) })
  }

  /** 将企微返修消息原样路由到工单唯一的 Windows DSH 会话。 */
  private async handleRepairForward(
    frame: WsFrame<BaseMessage>,
    message: BaseMessage,
    action: RepairForwardAction,
  ): Promise<void> {
    if (message.chattype !== 'group') {
      await this.sendReply(frame, { text: '返修仅支持企微群聊，请在群内发送。', images: [] })
      return
    }
    const core = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('hciCaseCore') as RepairRuntime | undefined
    if (core?.forwardRepair === undefined) {
      await this.sendReply(frame, { text: '当前实例未启用 Windows DSH 返修转发。', images: [] })
      return
    }
    const target = this.resolveRepairTarget(message, action)
    if (target === undefined) {
      await this.sendReply(frame, {
        text: this.repairNotFoundText(action),
        images: [],
      })
      return
    }
    const ticket = target.ticket
    this.log.info('trace_id=%s wecom_repair_received ticket=%s repair_no=%s kind=%s msgid=%s chatid=%s', message.msgid.replaceAll('-', ''), ticket, target.repairNo ?? '', action.kind, message.msgid, chatTarget(message))
    if (repairAttachmentPresent(message)) {
      await this.sendReply(frame, { text: `【返修｜${ticket}】本条包含图片、文件或视频，但 Windows DSH 附件转发协议尚未启用；本批材料未提交。请先发送文本，或联系平台升级附件桥接。`, images: [] })
      return
    }
    const payload = repairForwardPayload(message, action.body)
    const result = await core.forwardRepair({
      sessionId: this.conversations.sessionIdForMessage(message),
      chatId: chatTarget(message),
      ticket,
      actor: message.from.userid,
      requestId: message.msgid,
      message: payload,
      signal: this.repairShutdown.signal,
      create: action.kind === 'create',
    })
    const bi = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('sessionOps') as RepairSessionBiRuntime | undefined
    if (result.repairSessionId !== undefined && !['not_found', 'claimed_elsewhere', 'invalid_request', 'ended'].includes(result.status)) {
      try {
        await bi?.recordRepairSession({
          sessionId: result.repairSessionId,
          ticketId: ticket,
          groupId: chatTarget(message),
          ...(result.sessionId === undefined ? {} : { remoteSessionId: result.sessionId }),
          actor: message.from.userid,
          message: payload,
          requestId: message.msgid,
          status: result.status === 'accepted' ? 'active' : 'error',
          ...(result.reason === undefined ? {} : { lastError: result.reason }),
        })
      } catch (error) {
        this.log.warn('返修会话 BI 记录写入失败：%s', String(error))
      }
      if (typeof result.text === 'string' && result.text.trim()) {
        try {
          await bi?.recordRepairSession({ sessionId: result.repairSessionId, ticketId: ticket, groupId: chatTarget(message), ...(result.sessionId === undefined ? {} : { remoteSessionId: result.sessionId }), output: result.text, status: result.status === 'accepted' ? 'active' : 'error' })
        } catch (error) {
          this.log.warn('返修 Windows 回显 BI 写入失败：%s', String(error))
        }
      }
    }
    const text = repairForwardReply(ticket, action.kind, result)
    await this.sendReply(frame, { text, images: [] })
    if (typeof result.text === 'string' && result.text.trim() && result.text.trim() !== text.trim() && !this.stopping) {
      await this.sendRepairOutput(chatTarget(message), ticket, result.text)
    }
    if (result.status === 'accepted' && !this.stopping) this.trackRepairSession(message, ticket, result.text)
  }

  /** 把 R 返修编号或 Q 工单号解析为本群返修记录。 */
  private resolveRepairTarget(message: BaseMessage, target: RepairTarget): { ticket: string; repairNo?: string } | undefined {
    if (target.repairNo === undefined) return target.ticket === undefined ? undefined : { ticket: target.ticket }
    const core = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('hciCaseCore') as RepairRuntime | undefined
    const found = core?.findRepairSession?.({
      sessionId: this.conversations.sessionIdForMessage(message),
      repairNo: target.repairNo,
    })
    if (found === undefined) return undefined
    return { ticket: found.ticket, ...(found.repairNo === undefined ? {} : { repairNo: found.repairNo }) }
  }

  private repairNotFoundText(target: RepairTarget): string {
    const label = target.repairNo ?? target.ticket ?? '当前返修'
    return `【返修｜${label}｜平台通知】本群没有找到该返修编号，请先发送「返修列表」核对可用编号。`
  }

  private trackRepairSession(message: BaseMessage, ticket: string, initialText?: string, initialStatus = 'idle'): void {
    if (this.activeRepairTickets.has(ticket)) return
    const core = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('hciCaseCore') as RepairRuntime | undefined
    if (core?.repairStatus === undefined) return
    this.activeRepairTickets.add(ticket)
    const job = (async () => {
      let lastText = initialText?.trim() ?? ''
      let lastStatus = initialStatus
      const deadline = Date.now() + 24 * 60 * 60 * 1000
      while (!this.stopping && !this.repairShutdown.signal.aborted && Date.now() < deadline) {
        const state = await core.repairStatus?.({ sessionId: this.conversations.sessionIdForMessage(message), ticket, signal: this.repairShutdown.signal })
        if (state?.status === 'not_found') break
        if (typeof state?.status === 'string') {
          const statusChanged = state.status !== lastStatus
          if (statusChanged) lastStatus = state.status
          if (state.status === 'paused' && (statusChanged || state.pauseNotifiedAt === null || state.pauseNotifiedAt === undefined)) {
            if (state.pauseNotifiedAt === null || state.pauseNotifiedAt === undefined) {
              try {
                await this.sendMarkdown(chatTarget(message), `【返修｜${ticket}｜平台通知】Windows DSH 会话已暂停，当前未继续执行；恢复后平台会继续轮询该会话。`, 'WeCom repair paused notification', undefined, ticket)
                core.markRepairPauseNotified?.({ sessionId: this.conversations.sessionIdForMessage(message), ticket })
              } catch (error) {
                this.log.warn('返修暂停通知发送失败：%s', String(error))
              }
            }
          } else if (statusChanged && state.status === 'error') {
            const detail = state.reason === 'interaction_unsupported'
              ? 'Windows DSH 请求交互，但当前返修通道只支持文本消息，请联系技术支持。'
              : 'Windows DSH 会话状态异常，请核对 Windows 会话。'
            await this.sendMarkdown(chatTarget(message), `【返修｜${ticket}｜平台通知】${detail}`, 'WeCom repair state notification', undefined, ticket).catch(error => this.log.warn('返修异常通知发送失败：%s', String(error)))
          }
        }
        let deliveryFailed = false
        if (Array.isArray(state?.messages) && state.messages.length > 0) {
          for (const item of state.messages) {
            try {
              const localSessionId = this.conversations.sessionIdForMessage(message)
              const delivery = core.getRepairDelivery?.({ sessionId: localSessionId, ticket, eventId: item.id })
              if (delivery?.status !== 'sent' && delivery?.status !== 'acked') {
                await this.sendRepairOutput(chatTarget(message), ticket, item.text, { core, sessionId: localSessionId, eventId: item.id })
                core.markRepairDeliverySent?.({ sessionId: localSessionId, ticket, eventId: item.id })
              }
              const ack = await core.repairAck?.({ sessionId: localSessionId, ticket, ids: [item.id], signal: this.repairShutdown.signal })
              if (ack !== undefined && ack.status !== 'accepted') throw new Error(`远端回显 ACK 未确认：${ack.status}`)
              const deliveryAfter = core.markRepairDeliveryAcked?.({ sessionId: localSessionId, ticket, eventId: item.id })
              try {
                const bi = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('sessionOps') as RepairSessionBiRuntime | undefined
                await bi?.recordRepairSession({
                  sessionId: `wecom-repair-${ticket}`,
                  ticketId: ticket,
                  groupId: chatTarget(message),
                  ...(state?.sessionId === undefined ? {} : { remoteSessionId: state.sessionId }),
                  output: item.text,
                  eventId: item.id,
                  deliveryStatus: 'acked',
                  ...(deliveryAfter?.attempts === undefined ? {} : { attempts: deliveryAfter.attempts }),
                  status: 'active',
                })
              } catch (error) {
                this.log.warn('返修 Windows 回显 BI 写入失败：%s', String(error))
              }
            } catch (error) {
              this.log.warn('返修分段回显送达或确认失败：%s', String(error))
              deliveryFailed = true
              break
            }
          }
          lastText = state.text?.trim() ?? state.messages.at(-1)?.text?.trim() ?? lastText
        }
        // 新版桥接始终返回 messages；messages=[] 代表没有新的未确认回显。
        // status.text 只是最近一次历史回显，不能在重启恢复时再次转发。
        // 仅对不返回 messages 的旧桥接保留 text 兼容兜底。
        if (!Array.isArray(state?.messages) && typeof state?.text === 'string' && state.text.trim() && state.text.trim() !== lastText) {
          lastText = state.text.trim()
          try {
            await this.sendRepairOutput(chatTarget(message), ticket, lastText)
          } catch (error) {
            this.log.warn('返修 Windows 回显企微送达失败：%s', String(error))
          }
          try {
            const bi = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('sessionOps') as RepairSessionBiRuntime | undefined
            await bi?.recordRepairSession({ sessionId: `wecom-repair-${ticket}`, ticketId: ticket, groupId: chatTarget(message), ...(state?.sessionId === undefined ? {} : { remoteSessionId: state.sessionId }), output: lastText, status: 'active' })
          } catch (error) {
            this.log.warn('返修 Windows 回显 BI 写入失败：%s', String(error))
          }
        }
        // paused 不是返修轮询的终态：Windows DSH 可能在平台观察到暂停后恢复，
        // 也可能在暂停状态下才补写本轮回显。此时必须保留跟踪器，避免把后续
        // 回显留在桥接端 pending 队列而没有机会转发；error 才表示当前跟踪器终止。
        if (!deliveryFailed && (state?.status === 'idle' || state?.status === 'error' || state?.status === 'ended')) break
        await new Promise<void>(resolve => {
          const timer = setTimeout(resolve, repairPollIntervalMs())
          const stop = () => { clearTimeout(timer); this.repairShutdown.signal.removeEventListener('abort', stop); resolve() }
          this.repairShutdown.signal.addEventListener('abort', stop, { once: true })
        })
      }
    })().catch(error => this.log.warn('返修会话回显跟踪失败：%s', String(error)))
    this.repairs.add(job)
    void job.finally(() => { this.repairs.delete(job); this.activeRepairTickets.delete(ticket) })
  }

  private async recoverRepairTrackers(): Promise<void> {
    const core = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('hciCaseCore') as RepairRuntime | undefined
    const rows = core?.listAllRepairSessions?.() ?? []
    for (const row of rows) {
      if (!row.chatId || row.status === 'error') continue
      const synthetic = { msgid: `repair-recovery-${row.ticket}`, aibotid: this.config.botId, chattype: 'group', chatid: row.chatId, from: { userid: row.actor }, msgtype: 'text', text: { content: '' } } as unknown as BaseMessage
      this.trackRepairSession(synthetic, row.ticket, undefined, row.status)
    }
  }
  private parseTrustedRepairQuote(message: BaseMessage): RepairForwardAction | undefined {
    if (message.chattype !== 'group' || message.quote === undefined) return undefined
    const quoteId = typeof (message.quote as BaseMessage & { msgid?: unknown }).msgid === 'string'
      ? String((message.quote as BaseMessage & { msgid: string }).msgid) : undefined
    const ticket = (quoteId === undefined ? undefined : this.repairOutputMessageTickets.get(quoteId))
      ?? quotedRepairTicket(message.quote)
    if (ticket === undefined) return undefined
    return { kind: 'followup', ticket, body: messageText(message)?.trim() ?? '' }
  }

  private async sendRepairOutput(target: string, ticket: string, text: string, delivery?: { core: RepairRuntime; sessionId: string; eventId: string }): Promise<void> {
    const prefix = `【返修｜${ticket}｜Windows DSH】\n`
    const chunks = chunkUtf8(text, Math.max(256, this.config.maxReplyBytes - Buffer.byteLength(prefix) - 24))
    for (const [index, chunk] of chunks.entries()) {
      const chunkId = delivery === undefined ? undefined : `${delivery.eventId}#chunk-${index + 1}`
      if (delivery !== undefined && ['sent', 'acked'].includes(delivery.core.getRepairDelivery?.({ sessionId: delivery.sessionId, ticket, eventId: chunkId! })?.status ?? '')) continue
      const marker = chunks.length > 1 ? `（第 ${index + 1}/${chunks.length} 段）\n` : ''
      await this.sendMarkdown(target, `${prefix}${marker}${chunk}`, 'WeCom forwarded repair output', undefined, ticket)
      if (delivery !== undefined) delivery.core.markRepairDeliverySent?.({ sessionId: delivery.sessionId, ticket, eventId: chunkId! })
    }
  }

  private async handleRepairManagement(frame: WsFrame<BaseMessage>, message: BaseMessage, action: RepairManagementAction): Promise<void> {
    if (action.kind === 'help') {
      await this.sendReply(frame, { text: repairHelpText(), images: [] })
      return
    }
    const core = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('hciCaseCore') as RepairRuntime | undefined
    if (action.kind === 'invalid' || core === undefined) {
      await this.sendReply(frame, {
        text: action.kind === 'invalid'
          ? action.reason ?? '返修命令格式不正确。请使用“返修 Q工单号”或“补充 Q工单号 内容”。'
          : '当前实例未启用 Windows DSH 返修。',
        images: [],
      })
      return
    }
    const groupSessionId = this.conversations.sessionIdForMessage(message)
    if (action.kind === 'list') {
      const rows = [...(core.listRepairSessions?.(groupSessionId) ?? [])]
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      const filtered = action.ticket !== undefined
        ? rows.filter(row => row.ticket === action.ticket)
        : action.history === true
          ? rows.filter(row => row.endedAt !== null && row.endedAt !== undefined)
          : rows.filter(row => row.endedAt === null || row.endedAt === undefined)
      if (filtered.length === 0) {
        const empty = action.ticket !== undefined
          ? `当前群没有 ${action.ticket} 的返修会话。`
          : action.history === true ? '当前群没有已结束的返修记录。' : '当前群没有进行中的返修会话。'
        await this.sendReply(frame, { text: empty, images: [] })
        return
      }
      const shown = filtered.slice(0, REPAIR_LIST_LIMIT)
      const title = action.ticket !== undefined
        ? `【返修会话列表｜本群｜${action.ticket}】`
        : action.history === true ? '【返修历史｜本群】' : '【返修会话列表｜本群】'
      const lines = [
        title,
        ...shown.map(row => `${row.repairNo ?? '—'}｜${row.ticket}｜${row.status}｜负责人：${row.actor?.trim() || '未知'}｜最近活动 ${row.updatedAt ? new Date(row.updatedAt).toLocaleString('zh-CN') : '未知'}`),
      ]
      if (filtered.length > shown.length) {
        lines.push(`共 ${filtered.length} 条，仅显示最近 ${shown.length} 条；历史工单请用「返修列表 Q工单号」筛选。`)
      }
      await this.sendReply(frame, { text: lines.join('\n'), images: [] })
      return
    }
    const target = this.resolveRepairTarget(message, action)
    if (target === undefined) {
      await this.sendReply(frame, { text: this.repairNotFoundText(action), images: [] })
      return
    }
    if (action.kind === 'end') {
      if (core.endRepairSession === undefined) {
        await this.sendReply(frame, { text: '当前实例暂不支持结束返修。', images: [] })
        return
      }
      const ended = core.endRepairSession({ sessionId: groupSessionId, ticket: target.ticket })
      if (ended === undefined) {
        await this.sendReply(frame, { text: this.repairNotFoundText(action), images: [] })
        return
      }
      const label = ended.repairNo ?? target.repairNo
      const header = label === undefined
        ? `【返修｜${target.ticket}｜平台通知】`
        : `【返修 ${label}｜${target.ticket}｜平台通知】`
      await this.sendReply(frame, { text: `${header}已结束本群返修跟踪，历史记录保留。`, images: [] })
      return
    }
    if (core.repairStatus === undefined) {
      await this.sendReply(frame, { text: '当前实例暂不支持返修状态查询。', images: [] })
      return
    }
    const result = await core.repairStatus({ sessionId: groupSessionId, ticket: target.ticket, signal: this.repairShutdown.signal })
    if (result.status === 'not_found') {
      await this.sendReply(frame, { text: `【返修｜${target.ticket}】当前群没有该工单的返修会话。`, images: [] })
      return
    }
    const label = result.repairNo ?? target.repairNo
    const header = label === undefined
      ? `【返修｜${target.ticket}】`
      : `【返修 ${label}｜${target.ticket}】`
    await this.sendReply(frame, { text: `${header}会话状态：${result.status}。实际返修单数量和业务结果请查看 Windows DSH 原始回显。`, images: [] })
  }

  private async sendReply(frame: WsFrame<BaseMessage>, reply: ConversationReply): Promise<void> {
    const message = frame.body
    if (message === undefined) throw new Error('WeCom reply frame has no message body')
    const fallback = reply.images.length > 0 ? '图片回复' : '处理完成。'
    const text = truncateUtf8(sanitizeWeComText(reply.text || fallback), this.config.maxReplyBytes)
    await this.retry(async () => withTimeout(
      this.requireClient().sendMessage(chatTarget(message), { msgtype: 'markdown', markdown: { content: text } } as SendMsgBody),
      this.config.sendTimeoutMs,
      'WeCom independent message send',
    ))

    for (const image of reply.images) {
      const filename = image.name?.trim() || imageFilename(image.mediaType)
      await this.sendMedia(chatTarget(message), Buffer.from(image.data), 'image', filename, 'WeCom image')
    }
  }

  private async sendLocalFile(target: string, file: OutboundFile): Promise<void> {
    const data = await readFile(file.path)
    if (data.byteLength > this.config.maxOutboundFileBytes) {
      throw new Error(
        `wecom_send_file: file is ${data.byteLength} bytes; configured limit is ${this.config.maxOutboundFileBytes} bytes`,
      )
    }
    await this.sendMedia(target, data, 'file', file.name, 'WeCom file')
  }

  private async sendMarkdown(target: string, text: string, operation: string, feedbackId?: string, repairTicket?: string): Promise<void> {
    const content = truncateUtf8(sanitizeWeComText(text), this.config.maxReplyBytes)
    const sent = await this.retry(async () => withTimeout(
      this.requireClient().sendMessage(target, {
        msgtype: 'markdown',
        markdown: {
          content,
          ...(feedbackId === undefined ? {} : { feedback: { id: feedbackId } }),
        },
      } as SendMsgBody),
      this.config.sendTimeoutMs,
      operation,
    ))
    if (repairTicket !== undefined) {
      const messageId = extractSentMessageId(sent)
      if (messageId !== undefined) {
        this.repairOutputMessageTickets.set(messageId, repairTicket)
        while (this.repairOutputMessageTickets.size > this.config.maxSeenMessageIds) {
          const oldest = this.repairOutputMessageTickets.keys().next().value as string | undefined
          if (oldest === undefined) break
          this.repairOutputMessageTickets.delete(oldest)
        }
      }
    }
  }

  private async sendActiveReply(target: string, reply: ConversationReply, feedbackId?: string): Promise<void> {
    const fallback = reply.images.length > 0 ? '图片回复' : '处理完成。'
    await this.sendMarkdown(target, reply.text || fallback, 'WeCom deferred analysis reply', feedbackId)
    for (const image of reply.images) {
      const filename = image.name?.trim() || imageFilename(image.mediaType)
      await this.sendMedia(target, Buffer.from(image.data), 'image', filename, 'WeCom deferred image')
    }
  }

  private async sendCompletionMention(message: BaseMessage): Promise<void> {
    if (!this.config.mentionOriginalSender || message.chattype !== 'group' || !message.from.userid.trim()) return
    try {
      const mentionUserId = resolveMentionUserId(message.from.userid)
      await this.sendMarkdown(
        chatTarget(message),
        mentionUserId === undefined
          ? '原提问人，分析结果已回复，请查看上方消息。'
          : `<@${mentionUserId}> 分析结果已回复，请查看上方消息。`,
        'WeCom analysis completion mention',
      )
      if (mentionUserId === undefined) wecomDiagnostic('sender userid is not mapped; sent a plain completion notice')
    } catch (error) {
      this.log.warn('WeCom analysis completion mention failed: %s', String(error))
    }
  }

  private rememberFeedback(id: string, binding: FeedbackBinding): void {
    this.feedbackBindings.set(id, binding)
    while (this.feedbackBindings.size > this.config.maxSeenMessageIds) {
      const oldest = this.feedbackBindings.keys().next().value as string | undefined
      if (oldest === undefined) break
      this.feedbackBindings.delete(oldest)
    }
  }

  private async sendMedia(
    target: string,
    data: Buffer,
    mediaType: 'file' | 'image',
    filename: string,
    operation: string,
  ): Promise<void> {
    const uploaded = await this.retry(async () => withTimeout(
      this.requireClient().uploadMedia(data, { type: mediaType, filename }),
      this.config.sendTimeoutMs,
      `${operation} upload`,
    ))
    await this.retry(async () => withTimeout(
      this.requireClient().sendMediaMessage(target, mediaType, uploaded.media_id),
      this.config.sendTimeoutMs,
      `${operation} send`,
    ))
  }

  private async retry<T>(operation: () => Promise<T>): Promise<T> {
    let lastError: unknown
    for (let attempt = 0; attempt <= this.config.sendRetries; attempt += 1) {
      try {
        return await operation()
      } catch (error) {
        lastError = error
        if (attempt < this.config.sendRetries) await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)))
      }
    }
    throw lastError
  }

  private requireClient(): WeComClientPort {
    if (this.client === undefined || !this.client.isConnected) {
      throw new Error('wecom-channel: client is not connected')
    }
    return this.client
  }
}

function quotedRepairTicket(quote: BaseMessage['quote']): string | undefined {
  const text = quotedRepairText(quote)
  const match = typeof text === 'string' ? /^\s*【返修[｜|]\s*(Q\d{8,32})\s*[｜|]/u.exec(text) : null
  return match?.[1]?.toUpperCase()
}

function quotedRepairText(quote: BaseMessage['quote']): string | undefined {
  return quote?.msgtype === 'text' ? quote.text?.content
    : quote?.msgtype === 'mixed' ? (quote.mixed?.msg_item ?? []).filter(item => item.msgtype === 'text').map(item => item.text?.content ?? '').join('')
      : undefined
}

export interface ParsedTemplateCardCallback {
  taskId: string
  eventKey?: string
  selections: Array<{ questionKey: string; optionIds: string[] }>
}

/** Normalize template-card callbacks emitted by different WeCom protocol serializers. */
export function parseTemplateCardCallback(body: unknown): ParsedTemplateCardCallback | undefined {
  if (!isRecord(body)) return undefined
  const eventEnvelope = isRecord(body.event) ? body.event : undefined
  if (eventEnvelope === undefined) return undefined
  const nested = field(eventEnvelope, 'template_card_event', 'templateCardEvent', 'templatecardevent')
  const event = isRecord(nested) ? nested : eventEnvelope
  const taskId = stringField(event, 'task_id', 'taskId', 'taskid')
  if (taskId === undefined) return undefined
  const selected = field(event, 'selected_items', 'selectedItems', 'selecteditems')
    ?? field(body, 'selected_items', 'selectedItems', 'selecteditems')
  const selectedRecord = isRecord(selected) ? selected : undefined
  const rawItems = Array.isArray(selected)
    ? selected
    : field(selectedRecord, 'selected_item', 'selectedItem', 'selecteditem')
  const selections = arrayOf(rawItems).flatMap((raw) => {
    if (!isRecord(raw)) return []
    const questionKey = stringField(raw, 'question_key', 'questionKey', 'questionkey') ?? ''
    const optionContainer = field(raw, 'option_ids', 'optionIds', 'optionids')
    const optionRecord = isRecord(optionContainer) ? optionContainer : undefined
    const rawOptions = Array.isArray(optionContainer) || typeof optionContainer === 'string'
      ? optionContainer
      : field(optionRecord, 'option_id', 'optionId', 'optionid')
    return [{ questionKey, optionIds: arrayOf(rawOptions).filter((value): value is string => typeof value === 'string') }]
  })
  return {
    taskId,
    ...(stringField(event, 'event_key', 'eventKey', 'eventkey') === undefined
      ? {}
      : { eventKey: stringField(event, 'event_key', 'eventKey', 'eventkey') as string }),
    selections,
  }
}

/** Normalize the feedback event variants emitted by different WeCom serializers. */
export function parseFeedbackEvent(body: unknown): FeedbackRecord | undefined {
  if (!isRecord(body)) return undefined
  const envelope = isRecord(body.event) ? body.event : undefined
  const nested = field(envelope, 'feedback_event', 'feedbackEvent', 'feedback')
  const event = isRecord(nested) ? nested : envelope
  if (event === undefined) return undefined
  const id = stringField(event, 'id', 'feedback_id', 'feedbackId')
  if (id === undefined) return undefined
  const rawType = field(event, 'type', 'rating', 'feedback_type', 'feedbackType')
  const rating = rawType === 1 || rawType === '1' || rawType === 'accurate' || rawType === 'correct' || rawType === 'like'
    ? 'accurate' as const
    : rawType === 2 || rawType === '2' || rawType === 'inaccurate' || rawType === 'incorrect' || rawType === 'dislike'
      ? 'inaccurate' as const
      : rawType === 3 || rawType === '3' || rawType === 'cancelled' || rawType === 'cancel'
        ? 'cancelled' as const
        : 'unknown' as const
  const content = field(event, 'content', 'text', 'comment')
  const rawReasons = field(event, 'inaccurate_reason_list', 'inaccurateReasonList', 'reasons')
  const from = isRecord(body.from) ? stringField(body.from, 'userid', 'user_id', 'userId') : undefined
  return {
    id,
    rating,
    ...(typeof content === 'string' && content.trim() ? { content: content.trim() } : {}),
    reasons: arrayOf(rawReasons).map(value => String(value)).filter(Boolean),
    ...(from === undefined ? {} : { userId: from }),
    createdAt: Date.now(),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function field(record: Record<string, unknown> | undefined, ...keys: string[]): unknown {
  return keys.map(key => record?.[key]).find(value => value !== undefined)
}

function stringField(record: Record<string, unknown>, ...keys: string[]): string | undefined {
  const value = field(record, ...keys)
  return typeof value === 'string' && value ? value : undefined
}

function arrayOf(value: unknown): unknown[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

function cardDiagnostic(message: string): void {
  process.stderr.write(`dsh: WeCom card: ${message}\n`)
}

function wecomDiagnostic(message: string): void {
  process.stderr.write(`dsh: WeCom: ${message}\n`)
}

function resolveMentionUserId(sourceUserId: string): string | undefined {
  const raw = process.env.WECOM_MENTION_USER_MAP?.trim()
  if (!raw) return undefined
  try {
    const map = JSON.parse(raw) as Record<string, unknown>
    const value = map[sourceUserId]
    return typeof value === 'string' && value.trim() ? value.trim() : undefined
  } catch {
    wecomDiagnostic('WECOM_MENTION_USER_MAP is not valid JSON')
    return undefined
  }
}

function recordKeys(value: unknown): string {
  return isRecord(value) ? Object.keys(value).sort().join(',') || '(none)' : '(not-an-object)'
}

function extractSentMessageId(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined
  for (const key of ['msgid', 'msg_id', 'message_id', 'messageId']) {
    const candidate = value[key]
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
  }
  return undefined
}

/** Render bounded diagnostics without exposing credential-shaped fields. */
export function formatDiagnosticError(error: unknown): string {
  if (error instanceof Error) {
    const code = 'code' in error ? ` code=${String(error.code)}` : ''
    return truncateUtf8(`${error.name}: ${error.message}${code}`, 2_000, '…')
  }
  if (typeof error !== 'object' || error === null) return truncateUtf8(String(error), 2_000, '…')
  const seen = new WeakSet<object>()
  try {
    const rendered = JSON.stringify(error, (key, value: unknown) => {
      if (/secret|token|authorization|api[-_]?key|password/iu.test(key)) return '<redacted>'
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return '<circular>'
        seen.add(value)
      }
      if (typeof value === 'string' && value.length > 500) return value.slice(0, 500) + '…'
      return value
    })
    return truncateUtf8(rendered || String(error), 2_000, '…')
  } catch {
    return Object.prototype.toString.call(error)
  }
}

function errorName(error: unknown): string {
  return formatDiagnosticError(error)
}

function slashCommand(message: BaseMessage): WeComSlashCommand | undefined {
  const line = messageText(message)?.trim()
  if (line === undefined) return undefined
  const match = /^\/([a-z][a-z0-9_-]*)(?=$|[\t\n\r ])/iu.exec(line)
  if (match === null) return undefined
  const rawName = match[1]
  if (rawName === undefined) return undefined
  const name = rawName.toLowerCase()
  return { name, line: `/${name}${line.slice(match[0].length)}` }
}

function repairCommand(message: BaseMessage): string | null {
  // 企微可能在正文任意位置附加 @ 提及或说明文字，出现确认短语即进入返修入口。
  const text = messageText(message) ?? ''
  if (!text.includes('确认返修')) return null
  // 工单号也可能写在确认短语之前；仍传入现有工单一致性门禁核对。
  return /\bQ\d{8,32}\b/u.exec(text)?.[0] ?? ''
}

/** 识别新版显式返修命令；未命中时由普通消息继续走日志分析。 */
function parseRepairForwardCommand(message: BaseMessage): RepairForwardAction | undefined {
  if (message.chattype !== 'group') return undefined
  const text = messageText(message) ?? ''
  const match = /^(返修|确认返修|补充)\s+(Q\d{8,32}|R[A-Z0-9]{4})(?:[\t ]*\n?([\s\S]*))?$/u.exec(text)
  if (match === null) return undefined
  const verb = match[1]
  const rawTarget = match[2]
  if (verb === undefined || rawTarget === undefined) return undefined
  const repairNo = /^R/u.test(rawTarget) ? rawTarget.toUpperCase() : undefined
  // 新建返修必须用 Q 工单号；R 编号只用于补充已有返修。
  if (repairNo !== undefined && verb !== '补充') return undefined
  const kind = verb === '补充' ? 'followup' : 'create'
  const ticket = repairNo === undefined ? rawTarget.toUpperCase() : undefined
  // 返修命令是用户希望 Windows DSH 看到的原始消息的一部分；只在上游移除 @机器人，保留“返修 Q...”和后续正文。
  return {
    kind,
    ...(ticket === undefined ? {} : { ticket }),
    ...(repairNo === undefined ? {} : { repairNo }),
    body: text,
  }
}

function parseRepairManagementCommand(message: BaseMessage): RepairManagementAction | undefined {
  if (message.chattype !== 'group') return undefined
  const text = messageText(message)?.trim() ?? ''
  if (['返修帮助', '返修help', '返修 help', '返修 /help', 'help 返修', '/help 返修'].includes(text)) {
    return { kind: 'help' }
  }
  if (text === '返修列表') return { kind: 'list' }
  if (text === '返修列表 历史') return { kind: 'list', history: true }
  const listMatch = /^返修列表\s+(Q\d{8,32})$/u.exec(text)
  if (listMatch !== null && listMatch[1] !== undefined) return { kind: 'list', ticket: listMatch[1].toUpperCase() }
  if (/^返修列表(?:[\s　]|$)/u.test(text)) {
    return {
      kind: 'invalid',
      reason: `返修列表仅展示最近 ${REPAIR_LIST_LIMIT} 条记录；历史工单请用「返修列表 Q工单号」筛选。`,
    }
  }
  const statusMatch = /^返修状态\s+(\S+)$/u.exec(text)
  if (statusMatch !== null && statusMatch[1] !== undefined) {
    const target = parseRepairTarget(statusMatch[1])
    return target === undefined ? { kind: 'invalid' } : { kind: 'status', ...target }
  }
  if (text === '返修状态') return { kind: 'invalid' }
  const endMatch = /^结束返修\s+(\S+)$/u.exec(text)
  if (endMatch !== null && endMatch[1] !== undefined) {
    const target = parseRepairTarget(endMatch[1])
    return target === undefined ? { kind: 'invalid' } : { kind: 'end', ...target }
  }
  return undefined
}

function parseRepairTarget(value: string): RepairTarget | undefined {
  const ticket = /^Q\d{8,32}$/u.exec(value)?.[0]
  if (ticket !== undefined) return { ticket }
  const repairNo = /^R[A-Z0-9]{4}$/u.exec(value.toUpperCase())?.[0]
  return repairNo === undefined ? undefined : { repairNo }
}

function looksLikeRepairCommand(message: BaseMessage): boolean {
  if (message.chattype !== 'group') return false
  const text = messageText(message)?.trim() ?? ''
  return /^(?:返修|补充)(?:\s|$)/u.test(text)
}

/** 保留正文和引用正文，路由命令本身不进入 Windows 业务材料。 */
function repairForwardPayload(message: BaseMessage, body: string): string {
  const parts: string[] = []
  if (body) parts.push(body)
  const quote = (message as BaseMessage & { quote?: { msgtype?: string; text?: { content?: string }; mixed?: { msg_item?: Array<{ msgtype?: string; text?: { content?: string } }> } } }).quote
  const quotedText = quotedRepairText(quote)
  const materialText = body.replace(/^(?:返修|确认返修|补充)\s+Q\d{8,32}(?:[\t ]*\n)?/u, '').trim()
  if (quotedText && quotedText.trim() !== materialText) parts.push(`[企微引用原文]\n${quotedText}`)
  if (message.msgtype === 'image' || message.msgtype === 'file' || message.msgtype === 'video') {
    parts.push(`[企微附件消息：${message.msgtype}，请按 Windows DSH 的附件能力处理]`)
  }
  return parts.join('\n\n') || '用户发起返修请求，请按工单上下文继续处理。'
}

function repairAttachmentPresent(message: BaseMessage): boolean {
  if (message.msgtype === 'image' || message.msgtype === 'file' || message.msgtype === 'video') return true
  if (message.msgtype === 'mixed' && ((message.mixed as { msg_item?: Array<{ msgtype?: string }> } | undefined)?.msg_item ?? []).some(item => item.msgtype === 'image')) return true
  const quote = message.quote
  return quote?.msgtype === 'image' || quote?.msgtype === 'file' || quote?.msgtype === 'mixed'
    || quote?.msgtype === 'voice'
}

function repairForwardReply(ticket: string, kind: RepairForwardAction['kind'], result: RepairResult): string {
  const label = result.repairNo === undefined ? `返修｜${ticket}` : `返修 ${result.repairNo}｜${ticket}`
  if (result.status === 'disabled') return `【${label}】当前实例未启用 Windows DSH 返修转发。`
  if (result.status === 'not_found') return `【${label}】尚未建立返修会话，请先发送“返修 ${ticket}”。`
  if (result.status === 'claimed_elsewhere') return `【${label}】该工单已绑定其他群会话，当前群无权转发。`
  if (result.status === 'invalid_request') return `【${label}】工单号或群会话无效，本条未转发。`
  if (result.status === 'request_conflict') return `【${label}】来源消息 ID 与已有消息内容不一致，本条未转发，请重新发送。`
  if (result.status === 'ended') return `【${label}】本群该返修已结束；如需继续请发送“返修 ${ticket}”重新发起。`
  if (result.status !== 'accepted') return `【${label}】转发失败：${result.reason ?? 'Windows DSH 状态未知'}。`
  return kind === 'create'
    ? `【${label}】已建立并复用 Windows DSH 会话，本次消息已转发。`
    : `【${label}】本次补充已转发到原 Windows DSH 会话。`
}

function messageText(message: BaseMessage): string | undefined {
  let text: string
  if (message.msgtype === 'text') {
    text = message.text?.content ?? ''
  } else if (message.msgtype === 'mixed') {
    const mixed = message.mixed as {
      msg_item?: Array<{ msgtype?: string; text?: { content?: string } }>
    } | undefined
    text = (mixed?.msg_item ?? [])
      .filter(item => item.msgtype === 'text')
      .map(item => item.text?.content ?? '')
      .join('')
  } else {
    return undefined
  }
  return message.chattype === 'group' ? stripLeadingBotMention(text) : text
}

function imageFilename(mediaType: string): string {
  if (mediaType === 'image/jpeg') return 'image.jpg'
  if (mediaType === 'image/gif') return 'image.gif'
  if (mediaType === 'image/webp') return 'image.webp'
  return 'image.png'
}

function chunkUtf8(text: string, maxBytes: number): string[] {
  const chunks: string[] = []
  let current = ''
  let bytes = 0
  for (const codePoint of text) {
    const size = Buffer.byteLength(codePoint)
    if (current && bytes + size > maxBytes) {
      chunks.push(current)
      current = ''
      bytes = 0
    }
    current += codePoint
    bytes += size
  }
  if (current) chunks.push(current)
  return chunks.length > 0 ? chunks : ['']
}

function repairPollIntervalMs(): number {
  const parsed = Number(process.env.HCI_WINDOWS_REPAIR_POLL_INTERVAL_MS ?? 10_000)
  return Number.isSafeInteger(parsed) && parsed >= 1_000 && parsed <= 300_000 ? parsed : 10_000
}

/** 兼容提取上游消息体可能透传的群名字段（SDK 基础类型未声明但网关可扩展）。 */
function extractOptionalChatName(message: BaseMessage): string | undefined {
  const record = message as unknown as Record<string, unknown>
  for (const key of ['chatname', 'chat_name', 'chatName']) {
    const val = record[key]
    if (typeof val === 'string' && val.trim()) return val.trim()
  }
  return undefined
}
