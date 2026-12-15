import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type { CommandExecution } from '@deepseek-ai/dsh-commands'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId, type SessionEvent, type SessionHeader } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { AskUserQuestionAnswer } from '@deepseek-ai/dsh-user-questions'
import type {} from '@deepseek-ai/dsh-user-questions/types'
import type { Workspace } from '@deepseek-ai/dsh-workspace'
import type { BaseMessage, TemplateCard } from '@wecom/aibot-node-sdk'
import {
  type ApprovalCommand,
  type ResolvedApproval,
  WeComApprovalRegistry,
} from './approvals.js'
import type { Config } from './config.js'
import {
  type GroupTaskBinding,
  GroupTaskRoutingError,
  groupTaskRequiredMessage,
  recoverGroupTaskDirectory,
  resolveGroupTaskDirectory,
} from './group-task.js'
import { inboundContent, type WeComDownloadPort } from './inbound.js'
import { resolveOutboundFile, type OutboundFile } from './outbound-file.js'
import {
  type CompatibleQuestionRequest,
  type QuestionCommand,
  type QuestionCardSelection,
  type QuestionCommandResult,
  WeComQuestionRegistry,
} from './questions.js'
import { inspectPersistedSession, readListedSessionHeader, readSessionEvents } from './session-events.js'
import { chatTarget, sessionIdFor, withTimeout } from './util.js'
import { prepareSessionWorkspace } from './session-workspace.js'

declare module '@deepseek-ai/dsh-session' {
  interface SessionHeader {
    /** Shared-workspace-relative log directory permanently assigned to one WeCom group. */
    readonly wecomTaskDirectory?: string
    readonly wecomTaskRegion?: 'sz' | 'my'
    /** Canonical absolute task directory captured when the group was bound. */
    readonly wecomTaskAbsoluteDirectory?: string
    /** Session BI's rule-materialized analysis workspace for this task. */
    readonly wecomRuleMaterializedPath?: string
    /** Exact session rule package selected by the operations plugin. */
    readonly wecomRulePackage?: string
    /** Durable operations registration fields used when Session BI rebuilds projections. */
    readonly wecomResponsiblePerson?: string
    readonly wecomResponsibleGroup?: string
    readonly wecomProblemDescription?: string
  }
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'plugin:wecom': { kind: 'plugin:wecom' }
  }
}

interface SessionOpsRuntime {
  prepareSession(sessionId: string, requested?: string, directory?: string, registration?: {
    readonly responsiblePerson?: string
    readonly responsibleGroup?: string
    readonly directory?: string
    readonly problemDescription?: string
  }): Promise<{
    readonly key: string
    readonly prompt: string
    readonly packageId: string
    readonly version: string
    readonly materializedPath?: string
    readonly materializationMode: string
  }>
  sessionRule(sessionId: string): Promise<{
    readonly key: string
    readonly prompt: string
    readonly packageId: string
    readonly version: string
    readonly materializedPath?: string
    readonly materializationMode: string
  } | undefined>
  recordFeedback(sessionId: string, feedback: {
    readonly id: string
    readonly rating: 'accurate' | 'inaccurate' | 'cancelled' | 'unknown'
    readonly content?: string
    readonly reasons: readonly string[]
    readonly userId?: string
    readonly createdAt: number
  }): Promise<unknown>
  updateTicket(sessionId: string, patch: { status?: string; labels?: readonly string[]; nextAction?: string; quality?: string }): Promise<unknown>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Preset service shared by legacy and current Harness profiles. */
    agentPresets: {
      readonly defaultId: string
      mount(ctx: Context, id?: string): Promise<{ readonly id: string }>
    }
    sessionOps?: SessionOpsRuntime
  }
}

/** Completed response from one WeCom-triggered Harness turn. */
export interface ConversationReply {
  text: string
  images: Array<{ data: Uint8Array; mediaType: string; name?: string }>
  /** 计划在企微中作为独立 Markdown 消息发送，不与最终报告混在同一条流里。 */
  plan?: string
}

/** Direct command outcome plus any model reply triggered by that command. */
export interface ConversationCommandReply {
  execution: CommandExecution | undefined
  response: ConversationReply | undefined
}

/** Upload one validated local file to the active WeCom reply target. */
export type ConversationFileSender = (target: string, file: OutboundFile) => Promise<void>

/** Notify the channel after a new durable group-analysis session is ready. */
export type ConversationReadySender = (sessionId: string) => Promise<void>

/** Notify the channel immediately before an accepted message enters Agent analysis. */
export type ConversationStartedSender = () => Promise<void>

/** Deliver a result after the foreground WeCom callback window has elapsed. */
export type ConversationDeferredSender = (reply: ConversationReply) => Promise<void>

/** Publish one model-visible assistant text delta to the channel stream. */
export type ConversationProgressSender = (textDelta: string) => void

/** 在计划送达后放行正文流；参数表示是否丢弃计划阶段缓存。 */
export type ConversationProgressReadySender = (discardBuffered: boolean) => void

/** Deliver the visible initial plan as a durable WeCom message. */
export type ConversationPlanSender = (plan: string) => Promise<void>

/** Close the foreground stream before analysis continues in the background. */
export type ConversationDeferredNotifier = () => Promise<void>

/** Send one native WeCom interaction card to the current conversation. */
export type ConversationCardSender = (card: TemplateCard) => Promise<void>

/** One live agent plus only the lifecycle capability this manager owns. */
interface ConversationAgentBinding {
  agent: Agent
  release(): Promise<void>
}

/**
 * Resolve the preset recorded by both legacy and current Harness sessions.
 *
 * Harness 0.1 stored the creation-time preset in the header and appended an
 * `agent-preset/selected` event when a blank session was switched. Newer
 * Harness releases project the same event through their preset registry, but
 * no longer ship the old `@deepseek-ai/dsh-agent-presets` helper package.
 */
function resolveRecordedAgentPreset(
  header: SessionHeader,
  events: readonly SessionEvent[],
): string | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index] as { type?: unknown; data?: unknown } | undefined
    if (event?.type !== 'agent-preset/selected' || typeof event.data !== 'object' || event.data === null) continue
    const agentPreset = (event.data as { agentPreset?: unknown }).agentPreset
    if (typeof agentPreset === 'string') return agentPreset
  }
  return header.agentPreset
}

/** Owns deterministic WeCom conversation agents and their persisted resume lifecycle. */
export class ConversationManager {
  private readonly bindings = new Map<string, ConversationAgentBinding>()
  private readonly creations = new Map<string, Promise<ConversationAgentBinding>>()
  private readonly queues = new Map<string, Promise<unknown>>()
  private readonly activeTurns = new Map<string, string>()
  private readonly groupTasks = new Map<string, GroupTaskBinding>()
  private readonly ruleBindings = new Map<string, { key: string; prompt: string; packageId: string; version: string; materializedPath?: string }>()
  private readonly generations = new Map<string, number>()
  private readonly approvals: WeComApprovalRegistry
  private readonly questions = new WeComQuestionRegistry()
  private readonly deferred = new Set<Promise<void>>()
  private persistedIds = new Set<string>()
  private readonly workspaces = new Map<string, Workspace>()
  private readonly sessionWorkspaces = new Map<string, string>()
  private readonly lastUsed = new Map<string, number>()
  private readonly releases = new Map<string, Promise<void>>()
  private readonly idleTimer: ReturnType<typeof setInterval>
  private sweepPending: Promise<void> | undefined

  constructor(
    private readonly ctx: Context,
    private readonly config: Config,
    private readonly sendFile: ConversationFileSender,
  ) {
    this.approvals = new WeComApprovalRegistry(config.approvalTimeoutMs)
    this.idleTimer = setInterval(() => { void this.sweepIdle().catch(error => console.warn('WeCom 空闲会话回收失败：%s', String(error))) }, 60000)
    this.idleTimer.unref()
  }

  /** Snapshot persisted identities once before accepting traffic. */
  async initialize(): Promise<void> {
    const listed = await this.ctx.sessionPersistence.list()
    const headers = listed.map(readListedSessionHeader)
    this.persistedIds = new Set(headers.map(header => String(header.id)))
    const registry = this.ctx.workspaceRegistry as typeof this.ctx.workspaceRegistry | undefined
    if (registry === undefined) return
    for (const header of headers) {
      if (!String(header.id).startsWith('wecom-')) continue
      if (typeof header.cwd !== 'string' || !header.cwd) continue
      this.sessionWorkspaces.set(String(header.id), header.cwd)
      // 历史会话只恢复路径索引，首次访问时再创建工作区与加载 Agent。
    }
  }

  /** Process one inbound message after earlier work in the same WeCom conversation. */
  process(
    message: BaseMessage,
    client: WeComDownloadPort,
    sendApprovalPrompt: (text: string) => Promise<void> = () =>
      Promise.reject(new Error('WeCom approval prompt sender is unavailable')),
    requestedTask?: GroupTaskBinding,
    sendReady?: ConversationReadySender,
    sendStarted?: ConversationStartedSender,
    sendDeferred?: ConversationDeferredSender,
    sendProgress?: ConversationProgressSender,
    notifyDeferred?: ConversationDeferredNotifier,
    sendCard?: ConversationCardSender,
    sendPlan?: ConversationPlanSender,
    sendProgressReady?: ConversationProgressReadySender,
  ): Promise<ConversationReply | undefined> {
    const baseId = sessionIdFor(this.config.accountId, message)
    return this.enqueue(baseId, async () => {
      const route = await this.sessionForMessage(baseId, message, requestedTask)
      await this.prepareRuleForSession(route.id, requestedTask, route.created)
      await this.prepareSessionWorkspace(route.id, requestedTask)
      if (route.created || sendStarted !== undefined) {
        await this.getOrCreate(route.id)
        await this.attachWorkspace(route.id)
      }
      if (route.created) {
        await sendReady?.(route.id)
      }
      await sendStarted?.()
      return this.processNow(
        route.id, message, client, sendApprovalPrompt, sendDeferred, sendProgress, notifyDeferred, sendCard, sendPlan,
        sendProgressReady,
      )
    })
  }

  /** End the current WeCom conversation session while retaining its history. */
  async reset(message: BaseMessage): Promise<void> {
    const baseId = sessionIdFor(this.config.accountId, message)
    this.cancel(message)
    await this.enqueue(baseId, async () => {
      const id = this.currentSessionId(baseId)
      const task = await this.taskForSession(id)
      const binding = this.bindings.get(id)
      if (binding !== undefined) {
        this.bindings.delete(id)
        await binding.release()
      }
      this.ruleBindings.delete(id)
      const generation = this.generationFor(baseId)
      if (!Number.isSafeInteger(generation + 1)) throw new Error('WeCom conversation generation is exhausted')
      this.generations.set(baseId, generation + 1)
      const nextId = this.currentSessionId(baseId)
      if (task !== undefined) this.groupTasks.set(nextId, task)
      await this.getOrCreate(nextId)
      await this.attachWorkspace(nextId)
    })
  }

  /** Execute a registered Harness command against the current WeCom session. */
  executeCommand(
    message: BaseMessage,
    line: string,
    sendApprovalPrompt: (text: string) => Promise<void> = () =>
      Promise.reject(new Error('WeCom approval prompt sender is unavailable')),
    sendCard?: ConversationCardSender,
  ): Promise<ConversationCommandReply> {
    const baseId = sessionIdFor(this.config.accountId, message)
    return this.enqueue(baseId, async () => {
      const { id } = await this.sessionForMessage(baseId, message, undefined)
      const binding = await this.getOrCreate(id)
      await this.attachWorkspace(id)
      const agent = binding.agent
      await withTimeout(
        agent.whenIdle(),
        this.config.responseTimeoutMs,
        'DeepSeek Harness conversation availability',
      )
      const start = readSessionEvents(agent.session).length
      const controller = new AbortController()
      const timer = setTimeout(() => {
        controller.abort(new Error(`DeepSeek Harness command timed out after ${this.config.responseTimeoutMs}ms`))
      }, this.config.responseTimeoutMs)
      this.activeTurns.set(id, chatTarget(message))
      const stopApprovalAnswerer = agent.ctx.on(
        'approval/request',
        request => this.approvals.request(id, request, sendApprovalPrompt, sendCard),
        { prepend: true },
      )
      const stopQuestionAnswerer = agent.ctx.on(
        'user-questions/request',
        request => this.askQuestion(id, request as CompatibleQuestionRequest, sendApprovalPrompt, sendCard),
        { prepend: true },
      )
      try {
        const execution = await this.ctx.commands.execute(agent, line, controller.signal)
        if (execution === undefined) return { execution, response: undefined }
        await withTimeout(agent.whenIdle(), this.config.responseTimeoutMs, 'DeepSeek Harness command response')
        const events = readSessionEvents(agent.session).slice(start)
        const response = events.some(event => event.type === 'assistant/message')
          ? await this.collectReply(agent, events, false)
          : undefined
        return { execution, response }
      } finally {
        stopQuestionAnswerer()
        stopApprovalAnswerer()
        clearTimeout(timer)
        this.activeTurns.delete(id)
      }
    })
  }

  /** Cancel active work for one WeCom conversation. */
  cancel(message: BaseMessage): boolean {
    const baseId = sessionIdFor(this.config.accountId, message)
    const id = this.currentSessionId(baseId)
    const interactionCancelled = this.approvals.cancelConversation(id) || this.questions.cancelConversation(id)
    const agent = this.bindings.get(id)?.agent ?? this.ctx.agents.get(SessionId(id))
    if (agent === undefined || agent.status === 'idle') return interactionCancelled
    agent.cancel({ kind: 'user' })
    return true
  }

  /** Resolve a pending approval from its originating WeCom conversation. */
  decideApproval(message: BaseMessage, command: ApprovalCommand): ResolvedApproval | undefined {
    const baseId = sessionIdFor(this.config.accountId, message)
    return this.approvals.decide(this.currentSessionId(baseId), command)
  }

  /** Stage or submit a pending Harness user-question answer from its originating conversation. */
  answerQuestion(message: BaseMessage, command: QuestionCommand): QuestionCommandResult {
    const baseId = sessionIdFor(this.config.accountId, message)
    return this.questions.apply(this.currentSessionId(baseId), command)
  }

  /** Resolve the durable session currently associated with a WeCom message. */
  sessionIdForMessage(message: BaseMessage): string {
    return this.currentSessionId(sessionIdFor(this.config.accountId, message))
  }

  /** 在群会话队列内核对当前会话和工单绑定。 */
  async claimRepair<T>(message: BaseMessage, claim: (sessionId: string, directory: string) => T): Promise<T | undefined> {
    if (message.chattype !== 'group' || !this.config.groupTaskRouting) return undefined
    const baseId = sessionIdFor(this.config.accountId, message)
    return this.enqueue(baseId, async () => {
      const id = this.currentSessionId(baseId)
      const task = await this.taskForSession(id)
      return task === undefined ? undefined : claim(id, task.relativeDirectory)
    })
  }

  /** Submit one native question-card callback from the originating conversation. */
  answerQuestionCard(
    taskId: string,
    eventKey: string | undefined,
    selections: readonly QuestionCardSelection[],
  ): QuestionCommandResult {
    return this.questions.applyCard(taskId, eventKey, selections)
  }

  /** Submit one native tool-approval card callback from the originating conversation. */
  decideApprovalCard(
    taskId: string,
    eventKey: string | undefined,
  ): ResolvedApproval | undefined {
    return this.approvals.decideCard(taskId, eventKey)
  }

  /** Dispose every bridge-owned Agent after queued message work settles. */
  async dispose(): Promise<void> {
    clearInterval(this.idleTimer)
    await Promise.allSettled([this.sweepPending])
    await Promise.allSettled(this.releases.values())
    this.approvals.cancelAll()
    this.questions.cancelAll()
    await Promise.allSettled(this.queues.values())
    await Promise.allSettled([...this.bindings.values()].map(binding => binding.release()))
    await Promise.allSettled(this.deferred)
    this.bindings.clear()
    this.activeTurns.clear()
    this.groupTasks.clear()
    this.workspaces.clear()
    this.sessionWorkspaces.clear()
    this.ruleBindings.clear()
    this.lastUsed.clear()
  }

  private sweepIdle(force = false): Promise<void> {
    if (this.sweepPending) return this.sweepPending
    const sweep = (async () => {
      const entries = [...this.bindings].sort(([a], [b]) => (this.lastUsed.get(a) ?? 0) - (this.lastUsed.get(b) ?? 0))
      for (const [id, binding] of entries) {
        const queued = [...this.queues.keys()].some(base => id === base || id.startsWith(base + '-n'))
        if (queued || this.activeTurns.has(id) || this.creations.has(id) || binding.agent.status !== 'idle') continue
        if (!force && Date.now() - (this.lastUsed.get(id) ?? 0) < (this.config.idleSessionMs ?? 900000)) continue
        this.bindings.delete(id)
        const release = binding.release()
        this.releases.set(id, release)
        try { await release } catch (error) { this.bindings.set(id, binding); throw error } finally { this.releases.delete(id) }
        this.lastUsed.delete(id)
        this.ruleBindings.delete(id)
        const workspacePath = this.sessionWorkspaces.get(id)
        if (workspacePath) this.workspaces.delete(workspacePath)
        console.info(JSON.stringify({ event: 'wecom_idle_session_released', live_sessions: this.bindings.size }))
        if (force && this.bindings.size + this.creations.size < (this.config.maxLiveSessions ?? 64)) break
      }
    })().finally(() => { this.sweepPending = undefined })
    this.sweepPending = sweep
    return sweep
  }

  private enqueue<T>(baseId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(baseId) ?? Promise.resolve()
    const current = previous.catch(() => undefined).then(operation)
    const settled = () => {
      if (this.queues.get(baseId) === tracked) this.queues.delete(baseId)
    }
    const tracked = current.then(settled, settled)
    this.queues.set(baseId, tracked)
    return current
  }

  private currentSessionId(baseId: string): string {
    const generation = this.generationFor(baseId)
    return generation === 0 ? baseId : `${baseId}-n${generation}`
  }

  private generationFor(baseId: string): number {
    const cached = this.generations.get(baseId)
    if (cached !== undefined) return cached
    const prefix = `${baseId}-n`
    let generation = 0
    for (const id of this.persistedIds) {
      if (!id.startsWith(prefix)) continue
      const suffix = id.slice(prefix.length)
      if (!/^[1-9][0-9]*$/u.test(suffix)) continue
      const candidate = Number(suffix)
      if (Number.isSafeInteger(candidate)) generation = Math.max(generation, candidate)
    }
    this.generations.set(baseId, generation)
    return generation
  }

  private sessionExists(id: string): boolean {
    return this.persistedIds.has(id)
      || this.bindings.has(id)
      || this.creations.has(id)
      || this.ctx.agents.get(SessionId(id)) !== undefined
  }

  private async sessionForMessage(
    baseId: string,
    message: BaseMessage,
    requestedTask: GroupTaskBinding | undefined,
  ): Promise<{ id: string; created: boolean }> {
    let id = this.currentSessionId(baseId)
    if (!this.config.groupTaskRouting || message.chattype !== 'group') return { id, created: false }

    const exists = this.sessionExists(id)
    const currentTask = exists ? await this.taskForSession(id) : undefined
    if (currentTask !== undefined) {
      if (requestedTask !== undefined && requestedTask.absoluteDirectory !== currentTask.absoluteDirectory) {
        throw new GroupTaskRoutingError(
          `当前群已绑定目录 ${JSON.stringify(currentTask.relativeDirectory)}，不能切换到 `
          + `${JSON.stringify(requestedTask.relativeDirectory)}。请在对应的其他群中发起任务。`,
        )
      }
      return { id, created: false }
    }
    if (requestedTask === undefined) throw new GroupTaskRoutingError(groupTaskRequiredMessage())

    // A group session created before task routing has no durable binding. Keep
    // its history and create one successor whose header records the directory.
    if (exists) {
      const binding = this.bindings.get(id)
      if (binding !== undefined) {
        this.bindings.delete(id)
        await binding.release()
      }
      const generation = this.generationFor(baseId)
      if (!Number.isSafeInteger(generation + 1)) throw new Error('WeCom conversation generation is exhausted')
      this.generations.set(baseId, generation + 1)
      id = this.currentSessionId(baseId)
    }
    this.groupTasks.set(id, requestedTask)
    return { id, created: true }
  }

  private async taskForSession(id: string): Promise<GroupTaskBinding | undefined> {
    const cached = this.groupTasks.get(id)
    if (cached !== undefined) return cached
    // A bridge-owned live binding created in this process would already carry
    // a task in the map. Its absence therefore means an ordinary unbound
    // single-chat or pre-routing group session, without another storage read.
    if (this.bindings.has(id)) return undefined
    if (!this.persistedIds.has(id)) return undefined
    const inspected = await inspectPersistedSession(this.ctx.sessionPersistence, SessionId(id))
    const relativeDirectory = inspected.meta.wecomTaskDirectory ?? recoverGroupTaskDirectory(inspected.events)
    if (relativeDirectory === undefined) return undefined
    const task = await resolveGroupTaskDirectory(this.config.cwd, relativeDirectory, {
      ...(inspected.meta.wecomTaskRegion === undefined ? {} : { requestedRegion: inspected.meta.wecomTaskRegion }),
    })
    this.groupTasks.set(id, task)
    return task
  }

  private async attachWorkspace(id: string): Promise<void> {
    const path = this.sessionWorkspaces.get(id)
    if (path === undefined) return
    let workspace = this.workspaces.get(path)
    if (workspace === undefined) {
      const registry = this.ctx.workspaceRegistry as typeof this.ctx.workspaceRegistry | undefined
      if (registry === undefined) return
      workspace = await registry.create(path)
      this.workspaces.set(path, workspace)
    }
    const sessionId = SessionId(id)
    if (workspace.sessionIds.includes(sessionId)) return
    await workspace.attachSession(sessionId)
  }

  private async prepareSessionWorkspace(id: string, requestedTask?: GroupTaskBinding): Promise<void> {
    if (this.sessionWorkspaces.has(id)) return
    // 马来远端工单直接使用本地镜像占位目录作为 cwd，由混合执行路由器透明路由至马来 SSH 世界
    if (requestedTask?.region === 'my') {
      this.sessionWorkspaces.set(id, requestedTask.absoluteDirectory)
      return
    }
    const root = this.config.sessionWorkspaceRoot?.trim()
    if (!root) {
      this.sessionWorkspaces.set(id, this.config.cwd)
      return
    }
    const task = requestedTask ?? await this.taskForSession(id)
    if (task?.region === 'my') {
      this.sessionWorkspaces.set(id, task.absoluteDirectory)
      return
    }
    const rule = this.ruleBindings.get(id)?.materializedPath
    const path = await prepareSessionWorkspace({
      root,
      sessionId: id,
      ...(task === undefined ? {} : { ticketDirectory: task.absoluteDirectory }),
      ...(rule === undefined ? {} : { ruleDirectory: rule }),
    })
    this.sessionWorkspaces.set(id, path)
  }

  private askQuestion(
    id: string,
    request: CompatibleQuestionRequest,
    sendPrompt: (text: string) => Promise<void>,
    sendCard?: ConversationCardSender,
  ): Promise<AskUserQuestionAnswer> {
    if (request.questions.every(question => question.intent === undefined)) {
      // 企微补充材料采用“本轮列明缺口、后续自然语言续问”，不悬挂当前轮等待卡片或命令式回答。
      return Promise.resolve({
        answers: request.questions.map(question => ({ id: question.id, selected: [] })),
      })
    }
    return this.questions.request(id, request, sendPrompt, (answer) => {
      const service = this.ctx.userQuestions as typeof this.ctx.userQuestions & {
        answer?: (agent: Agent, callId: string, answer: AskUserQuestionAnswer) => boolean
      }
      if (request.agent === undefined || request.wait?.callId === undefined || service.answer === undefined) return false
      return service.answer(request.agent, request.wait.callId, answer)
    }, sendCard)
  }

  private async processNow(
    id: string,
    message: BaseMessage,
    client: WeComDownloadPort,
    sendApprovalPrompt: (text: string) => Promise<void>,
    sendDeferred: ConversationDeferredSender | undefined,
    sendProgress: ConversationProgressSender | undefined,
    notifyDeferred: ConversationDeferredNotifier | undefined,
    sendCard: ConversationCardSender | undefined,
    sendPlan: ConversationPlanSender | undefined,
    sendProgressReady: ConversationProgressReadySender | undefined,
  ): Promise<ConversationReply | undefined> {
    const binding = await this.getOrCreate(id)
    await this.attachWorkspace(id)
    const agent = binding.agent
    const content = await inboundContent(this.ctx, this.config, client, message, await this.includeImages(agent))
    await agent.whenIdle()
    const start = readSessionEvents(agent.session).length
    const priorUserMessages = readSessionEvents(agent.session).slice(0, start)
      .filter(event => event.type === 'user/message' && (event.data.source?.kind === 'user')).length
    const newIssue = /(?:^|\n)\s*(?:新问题|新的故障|新诊断问题|重新开始诊断)\s*[:：]/u.test(message.text?.content ?? '')
    const formalReport = priorUserMessages === 0 || newIssue
      || /同步结论|完整(?:总结|报告|结论)|总结一下|输出报告/u.test(message.text?.content ?? '')
    const eventPlan = readSessionEvents(agent.session).map(extractPlan).find(plan => plan !== undefined)
    const strictPlan = message.chattype === 'group' && this.groupTasks.has(id)
    const core = ((this.ctx.root ?? this.ctx) as Context & { get?: (key: string) => unknown }).get?.('hciCaseCore') as {
      getDiagnosisState?: (sessionId: string, issueKey: string, key: string) => { status?: string; text?: string } | undefined
      saveDiagnosisState?: (sessionId: string, issueKey: string, key: string, value: unknown) => void
    } | undefined
    if (strictPlan && (!core?.getDiagnosisState || !core.saveDiagnosisState)) {
      throw new GroupTaskRoutingError('初始排查计划状态不可用，已暂停正式诊断。')
    }
    const delivery = core?.getDiagnosisState?.(id, 'initial', 'plan_delivery')
    const previousPlan = eventPlan ?? (delivery?.status === 'pending' ? delivery.text : undefined)
    const planDelivered = () => {
      const state = core?.getDiagnosisState?.(id, 'initial', 'plan_delivery')
      return state?.status === 'delivered' && typeof state.text === 'string' && isDeliverableGroupPlan(state.text)
    }
    const reusePlan = strictPlan ? planDelivered() : previousPlan !== undefined && (message.chattype === 'group' || !newIssue)
    this.activeTurns.set(id, chatTarget(message))
    const stopApprovalAnswerer = agent.ctx.on(
      'approval/request',
      request => this.approvals.request(id, request, sendApprovalPrompt, sendCard),
      { prepend: true },
    )
    const stopQuestionAnswerer = agent.ctx.on(
      'user-questions/request',
      request => this.askQuestion(id, request as CompatibleQuestionRequest, sendApprovalPrompt, sendCard),
      { prepend: true },
    )
    let planSent = false
    let planObserved = false
    let planDeliveryFailed = false
    let progressReadyRequested = false
    let planDelivery: Promise<void> = Promise.resolve()
    const deliverPlan = (plan: string | undefined): void => {
      if (reusePlan || planSent || !sendPlan || plan === undefined || !plan.trim()) return
      if (strictPlan && !isDeliverableGroupPlan(plan)) return
      planSent = true
      planDelivery = planDelivery.then(async () => {
        if (strictPlan) core?.saveDiagnosisState?.(id, 'initial', 'plan_delivery', { status: 'pending', text: plan, createdAt: Date.now() })
        try { await sendPlan(plan) }
        catch (error) {
          planDeliveryFailed = true
          console.warn('WeCom 初始排查计划发送失败：%s', String(error))
          throw new GroupTaskRoutingError('初始排查计划发送失败，已暂停正式诊断。')
        }
        if (strictPlan) core?.saveDiagnosisState?.(id, 'initial', 'plan_delivery', { status: 'delivered', text: plan, deliveredAt: Date.now() })
      })
    }
    const releaseProgress = (): void => {
      if (progressReadyRequested) return
      progressReadyRequested = true
      void planDelivery.then(() => {
        if (!strictPlan && !reusePlan) sendProgressReady?.(planObserved && !planDeliveryFailed)
      }).catch(() => undefined)
    }
    const stopSessionEvents = typeof this.ctx.on === 'function'
      ? this.ctx.on('session/event', (session, event) => {
          if (session !== agent.session) return
          if (event.type === 'assistant/chunk' && sendProgress !== undefined) {
            const chunk = event.data.chunk
            if (chunk.type === 'text-delta' && chunk.text) sendProgress(chunk.text)
          }
          if (event.type === 'assistant/message') {
            const plan = extractPlan(event)
            if (plan !== undefined) {
              planObserved = true
              deliverPlan(plan)
            } else if (!strictPlan || !isPlanDraftMessage(event)) releaseProgress()
          }
        }, { global: true })
      : () => undefined
    let deferred = false
    const cleanup = () => {
      stopSessionEvents()
      stopQuestionAnswerer()
      stopApprovalAnswerer()
      this.activeTurns.delete(id)
    }
    try {
      if (strictPlan && !reusePlan && previousPlan !== undefined) {
        deliverPlan(previousPlan)
        await planDelivery
      }
      agent.followup(createUserMessage({ content, source: { kind: 'user' } }))
      let completion = agent.whenIdle()
      let settled = await settlesWithin(completion, this.config.responseTimeoutMs)
      if (settled && strictPlan && planObserved && planDelivered()
        && !hasSuccessfulFormalEvidence(readSessionEvents(agent.session).slice(start))) {
        agent.followup(createUserMessage({
          content: [{ type: 'text', text: '初始排查计划已经交付。现在按该计划立即开始正式只读取证，不要重复计划，也不要只回复“同步结论”；完成关键证据核对后再给结论。' }],
          source: { kind: 'plugin:wecom' },
        }))
        completion = agent.whenIdle()
        settled = await settlesWithin(completion, this.config.responseTimeoutMs)
      }
      if (!settled) {
        deferred = true
        await notifyDeferred?.()
        const delivery = this.completeDeferred(
          agent, start, completion, sendDeferred, () => planDelivery, deliverPlan, releaseProgress,
          formalReport,
          strictPlan ? planDelivered : undefined,
        )
          .finally(() => {
            cleanup()
            this.deferred.delete(delivery)
          })
        this.deferred.add(delivery)
        return undefined
      }
      const reply = await this.collectReply(agent, readSessionEvents(agent.session).slice(start), formalReport)
      if (reply.plan !== undefined) planObserved = true
      deliverPlan(reply.plan)
      releaseProgress()
      await planDelivery
      if (strictPlan && !planDelivered()) throw new GroupTaskRoutingError('本轮未生成初始排查计划，已暂停正式诊断。')
      return stripPlan(reply)
    } finally {
      if (!deferred) cleanup()
    }
  }

  private async completeDeferred(
    agent: Agent,
    start: number,
    completion: Promise<void>,
    sendDeferred: ConversationDeferredSender | undefined,
    planDelivery: () => Promise<void>,
    deliverPlan: (plan: string | undefined) => void,
    releaseProgress: () => void,
    formalReport: boolean,
    requirePlanDelivered?: () => boolean,
  ): Promise<void> {
    if (sendDeferred === undefined) {
      await completion
      return
    }
    try {
      await completion
      const reply = await this.collectReply(agent, readSessionEvents(agent.session).slice(start), formalReport)
      deliverPlan(reply.plan)
      releaseProgress()
      await planDelivery()
      if (requirePlanDelivered !== undefined && !requirePlanDelivered()) {
        throw new GroupTaskRoutingError('本轮未生成初始排查计划，已暂停正式诊断。')
      }
      await sendDeferred(stripPlan(reply))
    } catch (error) {
      await sendDeferred({ text: error instanceof GroupTaskRoutingError ? error.message : '处理消息时发生错误，请稍后重试。', images: [] })
    }
  }

  private async includeImages(agent: Agent): Promise<boolean> {
    if (this.config.imageInputMode === 'always') return true
    if (this.config.imageInputMode === 'never') return false
    const { provider, model } = agent.options
    if (provider === undefined || model === undefined) return false
    const info = await this.ctx.llm.resolveModelInfo(provider, model)
    return info.inputModalities?.includes('image') ?? false
  }

  private async getOrCreate(id: string): Promise<ConversationAgentBinding> {
    await this.releases.get(id)
    this.lastUsed.set(id, Date.now())
    const sessionId = SessionId(id)
    const existing = this.bindings.get(id)
    if (existing !== undefined && this.ctx.agents.get(sessionId) === existing.agent) return existing
    if (existing !== undefined) {
      this.bindings.delete(id)
      await existing.release()
    }
    const pending = this.creations.get(id)
    if (pending !== undefined) return pending

    if (this.bindings.size + this.creations.size >= (this.config.maxLiveSessions ?? 64)) {
      await this.sweepIdle(true)
      if (this.bindings.size + this.creations.size >= (this.config.maxLiveSessions ?? 64)) throw new Error('WeCom 活动会话已达到容量，请稍后重试')
    }

    const creation = this.createOrResume(id).finally(() => this.creations.delete(id))
    this.creations.set(id, creation)
    const binding = await creation
    this.bindings.set(id, binding)
    return binding
  }

  private async createOrResume(id: string): Promise<ConversationAgentBinding> {
    const sessionId = SessionId(id)
    const live = this.ctx.agents.get(sessionId)
    if (live !== undefined) return this.borrowAgent(live, id)

    const current = this.ctx.agentDefaultModel.currentSelection()
    const agentOptions = { provider: current.provider, model: current.model }
    if (this.persistedIds.has(id)) {
      const inspected = await inspectPersistedSession(this.ctx.sessionPersistence, sessionId)
      if (inspected.meta.wecomTaskDirectory !== undefined && !this.groupTasks.has(id)) {
        this.groupTasks.set(
          id,
          await resolveGroupTaskDirectory(this.config.cwd, inspected.meta.wecomTaskDirectory, {
            ...(inspected.meta.wecomTaskRegion === undefined ? {} : { requestedRegion: inspected.meta.wecomTaskRegion }),
          }),
        )
      }
      const agentPreset = resolveRecordedAgentPreset(inspected.meta, inspected.events)
        ?? this.resolveAgentPreset()
      try {
        return this.ownAgent(await this.ctx.agents.resume({
          resumeSessionId: sessionId,
          agentOptions,
          setup: agentCtx => this.setupAgent(agentCtx, agentPreset, id),
        }))
      } catch (error) {
        const raced = this.ctx.agents.get(sessionId)
        if (raced !== undefined) return this.borrowAgent(raced, id)
        throw error
      }
    }

    const agentPreset = this.resolveAgentPreset()
    const task = this.groupTasks.get(id)
    let handle: AgentHandle
    try {
      handle = await this.ctx.agents.create({
        sessionId,
        meta: {
          cwd: this.sessionWorkspaces.get(id) ?? this.config.cwd,
          agentPreset,
          ...(task?.region === 'my' ? {
            wecomTaskDirectory: task.relativeDirectory,
            wecomTaskRegion: 'my' as const,
          } : {}),
        },
        agentOptions,
        setup: agentCtx => this.setupAgent(agentCtx, agentPreset, id),
      })
    } catch (error) {
      const raced = this.ctx.agents.get(sessionId)
      if (raced !== undefined) return this.borrowAgent(raced, id)
      throw error
    }
    this.persistedIds.add(id)
    return this.ownAgent(handle)
  }

  private ownAgent(handle: AgentHandle): ConversationAgentBinding {
    return { agent: handle.agent, release: () => handle.dispose() }
  }

  private borrowAgent(agent: Agent, id: string): ConversationAgentBinding {
    const disposeInstructions = this.registerWeComInstructions(agent.ctx, id)
    const disposeTool = this.registerFileTool(agent.ctx, id)
    let released = false
    return {
      agent,
      release: async () => {
        if (released) return
        released = true
        disposeTool()
        disposeInstructions()
      },
    }
  }

  private resolveAgentPreset(): string {
    return this.config.agentPreset ?? this.ctx.agentPresets.defaultId
  }

  private async setupAgent(agentCtx: Context, agentPreset: string, id: string): Promise<void> {
    await this.ctx.agentPresets.mount(agentCtx, agentPreset)
    this.registerWeComInstructions(agentCtx, id)
    this.registerFileTool(agentCtx, id)
  }

  private async prepareRuleForSession(id: string, task: GroupTaskBinding | undefined, created: boolean): Promise<void> {
    const runtime = (this.ctx as Context & { get?: (key: string) => SessionOpsRuntime | undefined }).get?.('sessionOps')
    if (runtime === undefined) return
    const binding = created
      ? await runtime.prepareSession(
          id,
          task?.rulePackage,
          task?.absoluteDirectory,
          task === undefined ? undefined : {
            ...(task.responsiblePerson === undefined ? {} : { responsiblePerson: task.responsiblePerson }),
            ...(task.responsibleGroup === undefined ? {} : { responsibleGroup: task.responsibleGroup }),
            directory: task.absoluteDirectory,
            ...(task.question === undefined ? {} : { problemDescription: task.question }),
          },
        )
      : await runtime.sessionRule(id)
    if (binding !== undefined) this.ruleBindings.set(id, binding)
  }

  private registerWeComInstructions(agentCtx: Context, id: string): () => void {
    return agentCtx.systemPrompt.section({
      name: 'channel:wecom',
      order: 190,
      text: () => {
        const rule = this.ruleBindings.get(id)
        if (!this.activeTurns.has(id)) return rule?.prompt ?? ''
        const task = this.groupTasks.get(id)
        const parts = [
          this.config.systemPrompt,
          '企微通道不发送模板卡片。普通补充信息不要调用 ask_user_question；请在本轮最终回复中明确列出所需材料、字段和用途，然后结束本轮。后续人员会用自然语言补充并触发新一轮。若普通问题工具返回空选择，必须按“待补充”处理，不得把空选择解释为用户否认或批准。安全审批仍使用纯文本审批命令。',
          ...(task === undefined ? [] : [`This WeCom group is permanently bound to log directory ${JSON.stringify(task.relativeDirectory)} `
            + `at ${JSON.stringify(task.absoluteDirectory)} under the shared workspace. Keep this group's analysis, `
            + 'commands, and generated artifacts scoped to that directory. Do not switch this group to another log '
            + 'directory. Resolve relative log paths from the shared workspace root.']),
          ...(rule?.materializedPath === undefined ? [] : [`Use the session-specific analysis directory ${JSON.stringify(rule.materializedPath)} as the working directory for this analysis. It contains the selected rule package and symlinks to the source log directory ${JSON.stringify(task?.absoluteDirectory)}.`]),
          ...(rule === undefined ? [] : [rule.prompt]),
        ]
        return parts.join('\n\n')
      },
    })
  }

  private registerFileTool(agentCtx: Context, id: string): () => void {
    return agentCtx.tools.register(defineTool({
      name: 'wecom_send_file',
      description: 'Send one existing regular file from the configured workspace to the user who initiated the current WeCom turn. '
        + 'Use this when the WeCom user asks to receive or download a local file. The path may be absolute or relative to the workspace; '
        + 'paths outside the workspace and files over the configured size limit are rejected. Never use it for credentials or secrets.',
      parameters: {
        path: {
          type: 'string',
          required: true,
          description: 'Absolute path within the configured workspace, or a path relative to that workspace.',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string', required: true },
            bytes: { type: 'number', required: true },
          },
        },
        render: (_args, value) => [{
          type: 'text',
          text: `Sent ${JSON.stringify(value.name)} (${value.bytes} bytes) to the current WeCom conversation.`,
        }],
      },
      execute: async (args, exec) => {
        const target = this.activeTurns.get(id)
        if (target === undefined) {
          throw new Error('wecom_send_file: no active WeCom turn; this tool cannot send files from another channel')
        }
        exec.signal.throwIfAborted()
        const taskRoot = this.groupTasks.get(id)?.absoluteDirectory
        const file = await resolveOutboundFile(
          this.sessionWorkspaces.get(id) ?? this.config.cwd,
          args.path,
          this.config.maxOutboundFileBytes,
          taskRoot === undefined ? [] : [taskRoot],
        )
        exec.signal.throwIfAborted()
        await this.sendFile(target, file)
        return { name: file.name, bytes: file.bytes }
      },
      presentCall: args => ({
        card: 'generic',
        title: `Send file ${args.path}`,
        kind: 'execute',
        rawInput: args.path,
        locations: [{ path: args.path }],
      }),
    }))
  }

  private async collectReply(agent: Agent, events: readonly SessionEvent[], formalReport: boolean): Promise<ConversationReply> {
    const assistantMessages = events.filter(event => event.type === 'assistant/message')
    const hasDeliverableContent = (event: (typeof assistantMessages)[number]) =>
      event.data.message.content.some(block =>
        (block.type === 'text' && block.text.trim()) || block.type === 'image',
      )
    // 计划单独交付；最终回复优先选择最后一条不再调用工具的正文。
    // 若旧版 Agent 没有生成独立收尾消息，才回退到最后一条非计划可交付消息。
    const plan = assistantMessages.map(extractPlan).find(value => value !== undefined)
    const selected = [...assistantMessages].reverse().find(event =>
      hasDeliverableContent(event) && !isPlanDraftMessage(event) && !event.data.message.content.some(block => block.type === 'tool-call'),
    ) ?? [...assistantMessages].reverse().find(event => hasDeliverableContent(event) && !isPlanDraftMessage(event))

    const texts: string[] = []
    const images: ConversationReply['images'] = []
    if (selected !== undefined) {
      for (const block of selected.data.message.content) {
        if (block.type === 'text' && block.text.trim()) texts.push(block.text.trim())
        if (block.type === 'image') {
          const stored = await this.ctx.attachments.readImage(block.attachment)
          images.push({
            data: stored.data,
            mediaType: stored.ref.mediaType,
            ...(stored.ref.name === undefined ? {} : { name: stored.ref.name }),
          })
        }
      }
    }

    const finalTurn = [...events].reverse().find(event => event.type === 'turn/end')
    if (texts.length === 0 && finalTurn?.type === 'turn/end' && finalTurn.data.reason.kind === 'error') {
      return { text: `处理失败（${finalTurn.data.reason.error.code}），请稍后重试。`, images, ...(plan === undefined ? {} : { plan }) }
    }
    if (texts.length === 0 && images.length === 0) {
      return { text: '处理完成，但没有生成可发送的内容。', images, ...(plan === undefined ? {} : { plan }) }
    }
    let text = texts.join('\n\n')
    // 计划复述与报告常混在同一条消息：截取四章节报告正文，避免把"供对照"的计划段一并发出
    if (containsReportSections(text)) {
      const reportStart = firstReportChapterIndex(text)
      if (reportStart > 0) text = text.slice(reportStart).trim()
    }
    return { text: formalReport ? normalizeReportSections(text) : text, images, ...(plan === undefined ? {} : { plan }) }
  }
}

function normalizeReportSections(text: string): string {
  const headings = [...text.matchAll(/^##\s*(?:(?:[一二三四五六七八九十]+)、)?\s*(.+)$/gmu)]
  const titles = headings.map(match => match[1]?.trim() ?? '')
  const customTemplate = titles.some(title =>
    /结论先说|diskchecker|待补齐|get_log_info|脚本逻辑/u.test(title),
  )
  if (customTemplate || (headings.length < 2 && /^\s*\*{0,2}结论(?:：|:)/mu.test(text))) {
    const bodyFor = (index: number) => {
      const start = headings[index]?.index ?? 0
      const end = headings[index + 1]?.index ?? text.length
      return text.slice(start, end).replace(/^##.*$/mu, '').trim()
    }
    const cause = headings.findIndex(match => /结论|判断|原因|现象/u.test(match[1] ?? ''))
    const next = headings.findIndex(match => /下一步|风险|建议|处置|更换|返修|补齐/u.test(match[1] ?? ''))
    const evidence = headings.map((_, index) => index).filter(index => index !== cause && index !== next)
    const fallback = '原始答复未单独列出本节，需结合已提供证据继续核对。'
    const causeText = cause >= 0 ? bodyFor(cause) : text.trim()
    const nextText = next >= 0 ? bodyFor(next) : fallback
    const evidenceText = evidence.length > 0 ? evidence.map(bodyFor).filter(Boolean).join('\n\n') : fallback
    return [
      '## 一、当前原因判断\n\n' + causeText,
      '## 二、下一步与风险\n\n' + nextText,
      '## 三、主要依据\n\n' + evidenceText,
      '## 四、验证过程\n\n' + fallback,
    ].join('\n\n')
  }
  return normalizeCanonicalReportSections(text)
}

function normalizeCanonicalReportSections(text: string): string {
  const headings = [...text.matchAll(/^##\s*[一二三四]、\s*(.+)$/gmu)]
  if (headings.length < 3 || headings[0]?.index !== 0 || /^##\s*[五六七八九十]、/mu.test(text)) return text
  const sections = new Map<string, { heading: string; body: string }>()
  for (const [index, match] of headings.entries()) {
    const title = match[1]?.trim() ?? ''
    const key = /^(?:根本原因|当前原因判断)/u.test(title) ? 'cause'
      : /^下一步与风险/u.test(title) ? 'next'
        : /^主要依据/u.test(title) ? 'evidence'
          : /^验证过程/u.test(title) ? 'verification' : undefined
    if (key === undefined || sections.has(key)) return text
    const end = headings[index + 1]?.index ?? text.length
    sections.set(key, { heading: title, body: text.slice((match.index ?? 0) + match[0].length, end).trim() })
  }
  if (!sections.has('cause') || !sections.has('evidence') || !sections.has('verification')) return text
  return (['cause', 'next', 'evidence', 'verification'] as const)
    .filter(key => sections.has(key))
    .map((key, index) => {
      const section = sections.get(key)!
      return `## ${'一二三四'[index]}、${section.heading}\n\n${section.body}`
    }).join('\n\n')
}

function assistantText(event: SessionEvent): string {
  if (event.type !== 'assistant/message') return ''
  return event.data.message.content
    .flatMap(block => block.type === 'text' && block.text.trim() ? [block.text.trim()] : [])
    .join('\n\n')
}

function isPlanMessage(event: SessionEvent): boolean {
  const text = assistantText(event)
  const heading = planHeading(text)
  if (heading === null || heading.index > 256) return false
  if (/^##\s*初始排查计划/u.test(heading[0])) return true
  return /(?:云小服|Harness)\s*初步推测/u.test(text)
    && /可能原因/u.test(text) && /验证目标/u.test(text)
}

function isPlanDraftMessage(event: SessionEvent): boolean {
  const text = assistantText(event)
  // 报告消息顶部常附带"初始排查计划（供对照）"段；只要含四章节报告正文，就不能整条按计划草稿丢弃
  if (containsReportSections(text)) return false
  return /^#{1,4}\s*(?:初始排查计划|排查计划|诊断起点)(?:\s|$)/mu.test(text)
    || /^###\s*诊断起点(?:\s|$)/mu.test(text)
}

/** 消息是否含四章节报告正文（至少出现"一、"与"二、"两个二级标题）。 */
function containsReportSections(text: string): boolean {
  return /^##\s*一、\s*\S/mu.test(text) && /^##\s*二、\s*\S/mu.test(text)
}

/** 四章节报告正文的起始偏移（第一条"## 一、"标题）；未命中返回 -1。 */
function firstReportChapterIndex(text: string): number {
  return /^##\s*一、\s*\S/mu.exec(text)?.index ?? -1
}

export function hasSuccessfulFormalEvidence(events: readonly SessionEvent[]): boolean {
  const formal = new Set([
    'mcp__hci_weknora__support_search',
    'mcp__hci_weknora__support_read',
    'mcp__hci_weknora__support_sqlite_query',
    'mcp__hci_weknora__support_archive_search',
    'mcp__hci_weknora__support_archive_read',
    'mcp__hci_weknora__support_packet_analyze',
    'mcp__hci_weknora__support_dump_analyze',
    'mcp__hci_weknora__support_evtx_analyze',
    'mcp__hci_weknora__support_etl_analyze',
    'mcp__hci_weknora__support_procmon_analyze',
  ])
  const calls = new Map<string, string>()
  for (const event of events) {
    if (event.type === 'tool/call') {
      const call = event.data as unknown as { callId?: unknown; name?: unknown }
      if (typeof call.callId === 'string' && typeof call.name === 'string') calls.set(call.callId, call.name)
    }
    if (event.type === 'tool/result') {
      const result = event.data as unknown as { message?: { isError?: unknown; toolCallId?: unknown } }
      if (result.message?.isError !== true && typeof result.message?.toolCallId === 'string'
        && formal.has(calls.get(result.message.toolCallId) ?? '')) return true
    }
  }
  return false
}

function extractPlan(event: SessionEvent): string | undefined {
  if (!isPlanMessage(event)) return undefined
  const text = assistantText(event)
  const heading = planHeading(text)
  if (heading?.index === undefined) return undefined
  const plan = text.slice(heading.index)
    .replace(/^##\s*诊断起点(?:\s|$)/u, '## 初始排查计划\n\n### 诊断起点')
    .replace(/^###\s*诊断起点(?:\s|$)/u, '## 初始排查计划\n\n### 诊断起点')
  return plan.replace(/###\s*Harness\s*初步推测/gu, '### 云小服 初步推测').trim()
}

function planHeading(text: string): RegExpExecArray | null {
  return /^##\s*(?:初始排查计划|诊断起点)(?:\s|$)/mu.exec(text)
    ?? /^###\s*诊断起点(?:\s|$)/mu.exec(text)
}

function isDeliverableGroupPlan(text: string): boolean {
  return /^##\s*初始排查计划/u.test(text) && /###\s*诊断起点/u.test(text)
    && /###\s*(?:云小服|Harness)\s*初步推测/u.test(text)
    && /可能原因/u.test(text) && /验证目标/u.test(text)
    && /案例候选|案例检索.*(?:失败|不可用|无命中)|排查思路检索.*(?:关闭|未开启)/u.test(text)
}

function stripPlan(reply: ConversationReply): ConversationReply {
  const { plan: _plan, ...rest } = reply
  return rest
}

async function settlesWithin(completion: Promise<void>, timeoutMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      completion.then(() => true),
      new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), timeoutMs) }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
