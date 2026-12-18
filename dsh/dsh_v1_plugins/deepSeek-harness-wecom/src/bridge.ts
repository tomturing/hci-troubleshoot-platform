import { createHash } from 'node:crypto'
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
} from './group-task.js'
import {
  startRemoteKeepalive,
  startRemoteMetricsServer,
  stopRemoteKeepalive,
  stopRemoteMetricsServer,
} from './remote-region.js'
import type { OutboundFile } from './outbound-file.js'
import { parseQuestionCommand } from './questions.js'
import { chatTarget, SeenMessageIds, truncateUtf8, withTimeout } from './util.js'

const OUTBOUND_TEST_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAMgAAABkCAYAAADDhn8LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAACn0lEQVR4nO3XsZFCQRDEUDIhxA28g1gS4JwrCmQ8QwmoR/vh8Ty74MAN7K2DBzHicAP704FABCKQIxBH4CG4/3HgC+JwPB5HII7AQ3B9QRyBh+B81oGfWKIS1RGII/AQXF8QR+AhOH5iOQIPwf2WA/9BHJsH5wjEEXgIri+II/AQHD+xHIGH4PoP4gg8BOf3DvxJD4yAZR0IJDAClnUgkMAIWNaBQAIjYFkHAgmMgGUdCCQwApZ1IJDACFjWgUACI2BZBwIJjIBlHQgkMAKWdSCQwAhY1oFAAiNgWQcCCYyAZR0IJDAClnUgkMAIWNaBQAIjYFkHAgmMgGUdCCQwApZ1IJDACFjWgUACI2BZBwIJjIBlHQgkMAKWdSCQwAhY1oFAAiNgWQcCCYyAZR0IJDAClnUgkMAIWNaBQAIjYFkHAgmMgGUdCCQwApZ1IJDACFjWgUACI2BZBwIJjIBlHQgkMAKWdSCQwAhY1oFAAiNgWQcCCYyAZR0IJDAClnUgkMAIWNaBQAIjYFkHAgmMgGUdCCQwApZ1IJDACFjWgUACI2BZBwIJjIBlHQgkMAKWdSCQwAhY1oFAAiNgWQcCCYyAZR0IJDAClnUgkMAIWNaBQAIjYFkHAgmMgGUdCCQwAroOBBIYAcs6EEhgBCzrQCCBEbCsA4EERsCyDgQSGAHLOhBIYAQs60AggRGwrAOBBEbAsg4EEhgByzoQSGAELOtAIIERsKwDgQRGwLIOBBIYAcs6EEhgBCzrQCCBEbCsA4EERsCyDgQSGAHLOhBIYAQs6+AFcF3qQZOWm4IAAAAASUVORK5CYII=',
  'base64',
)

const OUTBOUND_TEST_FILE = Buffer.from('DeepSeek Harness WeCom file upload test\n', 'utf8')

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

interface WeComResponseStream {
  isStarted(): boolean
  start(): Promise<void>
  push(textDelta: string): void
  defer(): Promise<void>
  finish(reply: ConversationReply): Promise<void>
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
  updateTicket(sessionId: string, patch: { status?: string; labels?: readonly string[]; nextAction?: string; quality?: string }): Promise<unknown>
}

interface OperationsCardBinding {
  readonly sessionId: string
  readonly chatId: string
  readonly createdAt: number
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
  private readonly operationsCards = new Map<string, OperationsCardBinding>()
  private client: WeComClientPort | undefined
  private conversationsReady: Promise<void> = Promise.resolve()
  private stopping = false

  constructor(
    private readonly ctx: Context,
    private readonly config: Config,
    private readonly clientFactory: WeComClientFactory = options => new WSClient(options) as unknown as WeComClientPort,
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
    this.log = ctx.logger('deepseek-harness-wecom')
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
    this.client?.disconnect()
    await this.conversations.dispose()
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
      plug_version: 'deepseek-harness-wecom/0.1.33',
    })
  }

  private async handleWelcome(frame: WsFrame<EventMessageWith<EnterChatEvent>>): Promise<void> {
    if (!this.config.welcomeText.trim()) return
    try {
      await withTimeout(
        this.requireClient().replyWelcome(frame, {
          msgtype: 'text',
          text: { content: truncateUtf8(this.config.welcomeText, this.config.maxReplyBytes) },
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
    cardDiagnostic(
      `callback received: task_id=${parsed.taskId}, event_key=${parsed.eventKey ?? '(none)'}, selections=${parsed.selections.length}`,
    )
    const from = body.from as typeof body.from & { chat_id?: string }
    const bodyRecord = body as typeof body & { chat_id?: string }
    const chatId = body.chatid ?? bodyRecord.chat_id ?? from.chat_id
    let result: { accepted: boolean; message: string }
    try {
      result = parsed.taskId.startsWith('dsho_')
        ? await this.applyOperationsCard(parsed.taskId, parsed.selections)
        : parsed.taskId.startsWith('dsha_')
        ? (() => {
            const approval = this.conversations.decideApprovalCard(parsed.taskId, parsed.eventKey)
            return approval === undefined
              ? { accepted: false, message: '该审批卡片已失效或不属于当前会话。' }
              : { accepted: true, message: approval.outcome === 'allowed-once' ? '已批准一次，正在继续执行。' : '已拒绝该操作。' }
          })()
        : this.conversations.answerQuestionCard(parsed.taskId, parsed.eventKey, parsed.selections)
    } catch (error) {
      this.log.error('WeCom template-card callback failed: %s', String(error))
      cardDiagnostic(`callback failed: ${errorName(error)}`)
      result = { accepted: false, message: '处理卡片提交时发生错误，请使用文本命令重试。' }
    }
    cardDiagnostic(`callback resolved: accepted=${String(result.accepted)}`)
    try {
      await this.requireClient().updateTemplateCard(frame, {
        card_type: 'text_notice',
        main_title: { title: result.accepted ? '已提交 ✅' : '提交失败' },
        sub_title_text: truncateUtf8(result.message, 112, '…'),
        task_id: parsed.taskId,
      })
      cardDiagnostic('card update succeeded')
    } catch (error) {
      this.log.error('WeCom template-card update failed: %s', String(error))
      cardDiagnostic(`card update failed: ${errorName(error)}`)
    }
    try {
      await this.sendMarkdown(chatId ?? body.from.userid, result.message, 'WeCom template-card result')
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
    if (message === undefined || this.seen.hasOrAdd(message.msgid) || !this.allowed(message)) return
    await this.conversationsReady
    let responseStream: WeComResponseStream | undefined
    try {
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
        await this.sendReply(frame, { text: 'pong — DeepSeek Harness 企微机器人已连接。', images: [] })
        return
      }
      if (command?.name === 'help' || command?.name === 'bot-help') {
        await this.sendReply(frame, { text: this.helpText(), images: [] })
        return
      }
      if (command?.name === 'new' || command?.name === 'reset') {
        await this.conversations.reset(message)
        await this.sendReply(frame, {
          text: message.chattype === 'group' && this.config.groupTaskRouting
            ? '已开启新对话。当前群绑定的日志目录保持不变，旧会话历史仍保留在网页端。'
            : '已开启新对话。下一条消息会使用全新的 Harness 上下文，旧会话历史仍保留在网页端。',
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
          text: '企微长连接正常，DeepSeek Harness 会话按单聊/群聊独立持久化。',
          images: [],
        })
        return
      }
      if (command?.name === 'feedback') {
        await this.sendOperationsCard(message)
        await this.sendReply(frame, { text: '已发送运营反馈卡片，请完成状态、质量和问题标签选择。', images: [] })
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
          card => this.sendTemplateCard(chatTarget(message), card),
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
        ? {
            ...await resolveGroupTaskDirectory(this.config.cwd, parsedTask.task.directory, {
              ...(parsedTask.task.region === undefined ? {} : { requestedRegion: parsedTask.task.region }),
              chatId: chatTarget(message),
              ...(chatName === undefined ? {} : { chatName }),
            }),
            ...(parsedTask.task.rulePackage === undefined ? {} : { rulePackage: parsedTask.task.rulePackage }),
            ...(parsedTask.task.responsiblePerson === undefined ? {} : { responsiblePerson: parsedTask.task.responsiblePerson }),
            ...(parsedTask.task.responsibleGroup === undefined ? {} : { responsibleGroup: parsedTask.task.responsibleGroup }),
            question: parsedTask.task.question,
          }
        : undefined
      const routedMessage = parsedTask.kind === 'task'
        ? {
            ...message,
            text: {
              content: `${groupTaskMessagePrefix(task as NonNullable<typeof task>)}\n${parsedTask.task.question}`,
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
            await this.sendCompletionMention(message)
            await this.sendOperationsCard(message)
          } catch (error) {
            this.log.error('WeCom deferred analysis reply failed: %s', String(error))
          }
        },
        textDelta => responseStream?.push(textDelta),
        () => responseStream?.defer() ?? Promise.resolve(),
        card => this.sendTemplateCard(chatTarget(message), card),
      )
      if (reply !== undefined) {
        await responseStream.finish(reply)
        await this.sendCompletionMention(message)
        await this.sendOperationsCard(message)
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
          await this.sendOperationsCard(message)
        } else await this.sendReply(frame, reply)
      } catch (sendError) {
        this.log.error('WeCom error reply failed: %s', String(sendError))
      }
    }
  }

  private helpText(): string {
    const harnessCommands = [...this.allowedHarnessCommands].map(name => `/${name}`).join('、') || '（未开放）'
    return [
      'DeepSeek Harness 企微机器人',
      '/new — 开启全新的持久会话，旧历史保留',
      '/reset — /new 的别名',
      '/help、/bot-help — 显示本帮助',
      '/bot-ping — 检查连通性',
      '/bot-image-test — 发送一张蓝色图片，检查图片出站链路',
      '/bot-file-test — 发送一个文本附件，检查文件出站链路',
      '/bot-status — 查看当前会话状态',
      '/feedback — 重新发送当前会话的运营反馈卡片',
      '/bot-cancel — 取消当前生成',
      '/approve 123456 — 批准一次待处理工具调用',
      '/reject 123456 — 拒绝一次待处理工具调用',
      '/select、/custom、/skip、/submit — 回答并提交群内交互问题',
      `已开放的 Harness 命令：${harnessCommands}（仅在当前 preset 注册后可用）`,
      ...(this.config.groupTaskRouting
        ? ['群聊首次任务格式：责任人：张三；责任人小组：HCI 二组；目录：Q2026010100001；规则包：hci-diagnosis@1.0.0；问题：请描述需要分析的问题。责任人和规则包可省略。同一群永久绑定一个目录。']
        : []),
      '其他斜杠命令会被插件拒绝，不会送给模型；普通消息会交给当前 Harness 默认模型处理。',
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
    const streamId = generateReqId('dsh')
    const thinking = '当前正在思考分析中，分析完成以后会回复您结果，请稍候...'
    let started = false
    let closed = false
    let streamed = ''
    let queue: Promise<void> = Promise.resolve()

    const final = async (reply: ConversationReply): Promise<void> => {
      if (closed) return
      closed = true
      await queue
      const inline = reply.images.filter(image =>
        (image.mediaType === 'image/png' || image.mediaType === 'image/jpeg') && image.data.byteLength <= 10 * 1024 * 1024,
      ).slice(0, 10)
      const inlineSet = new Set(inline)
      const active = reply.images.filter(image => !inlineSet.has(image))
      const msgItems: ReplyMsgItem[] = inline.map(image => ({
        msgtype: 'image',
        image: {
          base64: Buffer.from(image.data).toString('base64'),
          md5: createHash('md5').update(image.data).digest('hex'),
        },
      }))
      const fallback = reply.images.length > 0 ? '图片回复' : '处理完成。'
      const text = truncateUtf8(reply.text || fallback, this.config.maxReplyBytes)
      await this.retry(async () => withTimeout(
        client.replyStream(frame, streamId, text, true, msgItems),
        this.config.sendTimeoutMs,
        'WeCom stream finish',
      ))
      for (const image of active) {
        const filename = image.name?.trim() || imageFilename(image.mediaType)
        await this.sendMedia(chatTarget(frame.body as BaseMessage), Buffer.from(image.data), 'image', filename, 'WeCom image')
      }
    }

    return {
      isStarted: () => started,
      start: async () => {
        if (started) return
        await this.retry(async () => withTimeout(
          client.replyStream(frame, streamId, thinking, false, undefined, { id: feedbackId }),
          this.config.sendTimeoutMs,
          'WeCom stream start',
        ))
        started = true
      },
      push: (textDelta) => {
        if (!started || closed || !textDelta) return
        streamed += textDelta
        const content = truncateUtf8(streamed, this.config.maxReplyBytes)
        queue = queue.then(async () => {
          if (closed) return
          await client.replyStreamNonBlocking(frame, streamId, content, false)
        }).catch((error: unknown) => {
          this.log.warn('WeCom stream update failed: %s', String(error))
        })
      },
      defer: async () => {
        if (closed) return
        const content = streamed.trim()
          ? `${truncateUtf8(streamed, this.config.maxReplyBytes - 80)}\n\n分析仍在进行，完成后会自动发送最终结果。`
          : '分析仍在进行，完成后会自动发送最终结果。'
        await final({ text: content, images: [] })
      },
      finish: final,
    }
  }

  private async sendReply(frame: WsFrame<BaseMessage>, reply: ConversationReply): Promise<void> {
    const message = frame.body
    if (message === undefined) throw new Error('WeCom reply frame has no message body')
    const inline = reply.images.filter(image =>
      (image.mediaType === 'image/png' || image.mediaType === 'image/jpeg') && image.data.byteLength <= 10 * 1024 * 1024,
    ).slice(0, 10)
    const inlineSet = new Set(inline)
    const active = reply.images.filter(image => !inlineSet.has(image))
    const msgItems: ReplyMsgItem[] = inline.map(image => ({
      msgtype: 'image',
      image: {
        base64: Buffer.from(image.data).toString('base64'),
        md5: createHash('md5').update(image.data).digest('hex'),
      },
    }))
    const fallback = reply.images.length > 0 ? '图片回复' : '处理完成。'
    const text = truncateUtf8(reply.text || fallback, this.config.maxReplyBytes)
    const streamId = generateReqId('dsh')
    await this.retry(async () => withTimeout(
      this.requireClient().replyStream(frame, streamId, text, true, msgItems),
      this.config.sendTimeoutMs,
      'WeCom reply send',
    ))

    for (const image of active) {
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

  private async sendMarkdown(target: string, text: string, operation: string, feedbackId?: string): Promise<void> {
    const content = truncateUtf8(text, this.config.maxReplyBytes)
    await this.retry(async () => withTimeout(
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
  }

  private async sendTemplateCard(target: string, card: TemplateCard): Promise<void> {
    try {
      await this.retry(async () => withTimeout(
        this.requireClient().sendMessage(target, { msgtype: 'template_card', template_card: card }),
        this.config.sendTimeoutMs,
        'WeCom template-card send',
      ))
      cardDiagnostic(`card sent: card_type=${card.card_type}, task_id=${card.task_id ?? '(none)'}`)
    } catch (error) {
      cardDiagnostic(`card send failed: card_type=${card.card_type}, task_id=${card.task_id ?? '(none)'}, error=${errorName(error)}`)
      throw error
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

  private async sendOperationsCard(message: BaseMessage): Promise<void> {
    const runtime = (this.ctx as Context & { get?: (key: string) => unknown }).get?.('sessionOps') as SessionOpsFeedbackRuntime | undefined
    if (runtime === undefined) return
    const taskId = generateReqId('dsho')
    this.operationsCards.set(taskId, {
      sessionId: this.conversations.sessionIdForMessage(message),
      chatId: chatTarget(message),
      createdAt: Date.now(),
    })
    while (this.operationsCards.size > this.config.maxSeenMessageIds) {
      const oldest = this.operationsCards.keys().next().value as string | undefined
      if (oldest === undefined) break
      this.operationsCards.delete(oldest)
    }
    try {
      await this.sendTemplateCard(chatTarget(message), {
        card_type: 'multiple_interaction',
        main_title: { title: '会话运营反馈', desc: '请补充本次分析结果' },
        sub_title_text: '企微右键机器人回复可评价准确性；本卡片用于记录工单闭环和问题标签。',
        select_list: [
          { question_key: 'status', title: '处理状态', option_list: [
            { id: 'o1', text: '已解决' }, { id: 'o2', text: '待验证' }, { id: 'o3', text: '未解决' },
          ] },
          { question_key: 'quality', title: '结果质量', option_list: [
            { id: 'o1', text: '可用' }, { id: 'o2', text: '部分可用' }, { id: 'o3', text: '不可用' },
          ] },
          { question_key: 'tag', title: '主要问题', option_list: [
            { id: 'o1', text: '缺日志' }, { id: 'o2', text: '缺信息' }, { id: 'o3', text: '规则缺陷' },
            { id: 'o4', text: '分析错误' }, { id: 'o5', text: '无明显问题' },
          ] },
        ],
        submit_button: { text: '提交运营反馈', key: 'submit' },
        task_id: taskId,
      })
    } catch (error) {
      this.operationsCards.delete(taskId)
      this.log.warn('WeCom operations card send failed: %s', String(error))
    }
  }

  private async applyOperationsCard(
    taskId: string,
    selections: readonly { questionKey: string; optionIds: string[] }[],
  ): Promise<{ accepted: boolean; message: string }> {
    const binding = this.operationsCards.get(taskId)
    if (binding === undefined) return { accepted: false, message: '该运营反馈卡片已失效，请回复 /feedback 重新获取。' }
    const selected = new Map(selections.map(item => [item.questionKey, item.optionIds[0] ?? '']))
    const status = selected.get('status')
    const quality = selected.get('quality')
    const tag = selected.get('tag')
    if (status === undefined || quality === undefined || tag === undefined || !/^o[1-3]$/u.test(status) || !/^o[1-3]$/u.test(quality) || !/^o[1-5]$/u.test(tag)) {
      return { accepted: false, message: '请完成处理状态、结果质量和主要问题三项选择后再提交。' }
    }
    const runtime = (this.ctx as Context & { get?: (key: string) => unknown }).get?.('sessionOps') as SessionOpsFeedbackRuntime | undefined
    if (runtime === undefined) return { accepted: false, message: '会话运营 BI 当前不可用，请稍后重试。' }
    const ticketStatus = status === 'o1' ? 'resolved' : status === 'o2' ? 'waiting-validation' : 'closed-unresolved'
    const operationalQuality = quality === 'o1' ? 'usable' : quality === 'o2' ? 'partial' : 'unusable'
    const labels = tag === 'o1'
      ? ['LOG_MISSING']
      : tag === 'o2'
        ? ['INFO_MISSING']
        : tag === 'o3'
          ? ['RULE_DEFECT']
          : tag === 'o4' ? ['ANALYSIS_INCORRECT'] : []
    await runtime.updateTicket(binding.sessionId, { status: ticketStatus, quality: operationalQuality, labels })
    this.operationsCards.delete(taskId)
    return { accepted: true, message: '运营反馈已记录，BI 台账已更新。' }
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

/** 兼容提取上游消息体可能透传的群名字段（SDK 基础类型未声明但网关可扩展）。 */
function extractOptionalChatName(message: BaseMessage): string | undefined {
  const record = message as unknown as Record<string, unknown>
  for (const key of ['chatname', 'chat_name', 'chatName']) {
    const val = record[key]
    if (typeof val === 'string' && val.trim()) return val.trim()
  }
  return undefined
}
