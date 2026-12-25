import { describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type {
  BaseMessage,
  ReplyMsgItem,
  SendMsgBody,
  TemplateCard,
  UploadMediaOptions,
  WSClientOptions,
  WeComMediaType,
  WsFrameHeaders,
} from '@wecom/aibot-node-sdk'
import { formatDiagnosticError, parseFeedbackEvent, parseTemplateCardCallback, WeComHarnessBridge } from '../src/bridge.js'
import { testConfig } from './fixtures.js'

interface SentReply {
  content: string
  finish: boolean | undefined
  items: ReplyMsgItem[] | undefined
  feedback?: { id: string }
}

class FakeClient {
  isConnected = false
  readonly replies: SentReply[] = []
  readonly operations: string[] = []
  readonly uploads: Array<{ data: Buffer; type: string; filename: string }> = []
  readonly activeMedia: Array<{ chatid: string; type: WeComMediaType; mediaId: string }> = []
  readonly activeMarkdown: Array<{ chatid: string; content: string }> = []
  readonly activeCards: Array<{ chatid: string; card: TemplateCard }> = []
  readonly updatedCards: TemplateCard[] = []
  readonly welcomes: string[] = []
  sendMessageGate: Promise<void> | undefined
  private readonly handlers = new Map<string, Array<(...args: never[]) => unknown>>()

  on(event: string, handler: (...args: never[]) => unknown): this {
    const entries = this.handlers.get(event) ?? []
    entries.push(handler)
    this.handlers.set(event, entries)
    return this
  }

  connect(): this {
    this.isConnected = true
    queueMicrotask(() => {
      void this.emit('connected')
      void this.emit('authenticated')
    })
    return this
  }

  disconnect(): void { this.isConnected = false }

  async replyStream(
    _frame: WsFrameHeaders,
    _streamId: string,
    content: string,
    finish?: boolean,
    items?: ReplyMsgItem[],
    feedback?: { id: string },
  ): Promise<void> {
    this.operations.push(`stream:${finish === true ? 'finish' : 'update'}:${content}`)
    this.replies.push({ content, finish, items, ...(feedback === undefined ? {} : { feedback }) })
  }

  async replyStreamNonBlocking(
    frame: WsFrameHeaders,
    streamId: string,
    content: string,
    finish?: boolean,
    items?: ReplyMsgItem[],
  ): Promise<void> {
    await this.replyStream(frame, streamId, content, finish, items)
  }

  async replyWelcome(_frame: WsFrameHeaders, body: { text: { content: string } }): Promise<void> {
    this.welcomes.push(body.text.content)
  }

  async uploadMedia(data: Buffer, options: UploadMediaOptions): Promise<{ media_id: string }> {
    this.uploads.push({ data, ...options })
    return { media_id: `media-${this.uploads.length}` }
  }

  async sendMediaMessage(chatid: string, type: WeComMediaType, mediaId: string): Promise<void> {
    this.activeMedia.push({ chatid, type, mediaId })
  }

  async sendMessage(chatid: string, body: SendMsgBody): Promise<never> {
    if (body.msgtype === 'markdown') {
      await this.sendMessageGate
      const content = body.markdown.content
      const feedback = (body.markdown as { feedback?: { id?: string } }).feedback
      this.operations.push(`markdown:${content}`)
      this.activeMarkdown.push({ chatid, content })
      // 主动 markdown 都是完整消息；思考提示不算最终答复。
      const finish = !content.startsWith('当前正在思考分析中')
      this.replies.push({
        content,
        finish,
        items: undefined,
        ...(feedback?.id === undefined ? {} : { feedback: { id: feedback.id } }),
      })
    }
    if (body.msgtype === 'template_card') this.activeCards.push({ chatid, card: body.template_card })
    return {} as never
  }

  async updateTemplateCard(_frame: WsFrameHeaders, card: TemplateCard): Promise<void> {
    this.updatedCards.push(card)
  }

  async downloadFile(): Promise<{ buffer: Buffer }> {
    return { buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }
  }

  async message(body: BaseMessage): Promise<void> {
    await this.emit('message', { headers: { req_id: `req-${body.msgid}` }, body })
  }

  async cardEvent(body: object): Promise<void> {
    await this.emit('event.template_card_event', { headers: { req_id: 'req-card' }, body })
  }

  private async emit(event: string, ...args: unknown[]): Promise<void> {
    for (const handler of this.handlers.get(event) ?? []) await handler(...args as never[])
  }
}

function commandContext(secret: string | undefined): never {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  return {
    on: vi.fn(() => vi.fn()),
    logger: vi.fn(() => logger),
    credentials: { resolve: vi.fn(async () => secret === undefined ? undefined : { value: secret, source: 'test' }) },
    sessionPersistence: { list: vi.fn(async () => []) },
  } as never
}

function agentContext(
  executeCommand = vi.fn(async () => ({
    commandId: 'test-command',
    result: { kind: 'success' as const, text: 'Harness command completed' },
  })),
  intermediateEvents: unknown[] = [],
  finalText = '# Model reply\n\n- first\n- second',
  priorEvents: unknown[] = [],
): never {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  const events: unknown[] = [...priorEvents]
  const sessionHandlers: Array<(session: unknown, event: unknown) => void> = []
  let agentSession: unknown
  const ref = { attachmentId: 'sha256:reply', mediaType: 'image/png', bytes: 3, width: 1, height: 1 }
  const emitSessionEvent = (event: unknown): void => {
    events.push(event)
    for (const handler of sessionHandlers) handler(agentSession, event)
  }
  const agent = {
    status: 'idle',
    options: { provider: 'deepseek', model: 'deepseek-chat' },
    session: { events },
    ctx: { on: vi.fn(() => vi.fn()) },
    followup: vi.fn(() => {
      for (const event of intermediateEvents) emitSessionEvent(event)
      emitSessionEvent({
        type: 'assistant/message',
        data: {
          message: {
            content: [
              { type: 'text', text: finalText },
              { type: 'image', attachment: ref },
            ],
          },
        },
      })
      emitSessionEvent({ type: 'turn/end', data: { reason: { kind: 'completed' } } })
    }),
    whenIdle: vi.fn(async () => undefined),
  }
  agentSession = agent.session
  let live = false
  return {
    on: vi.fn((eventName: string, handler: (session: unknown, event: unknown) => void) => {
      if (eventName !== 'session/event') return vi.fn()
      sessionHandlers.push(handler)
      return () => {
        const index = sessionHandlers.indexOf(handler)
        if (index >= 0) sessionHandlers.splice(index, 1)
      }
    }),
    logger: vi.fn(() => logger),
    credentials: { resolve: vi.fn(async () => ({ value: 'resolved-secret', source: 'test' })) },
    commands: { execute: executeCommand },
    sessionPersistence: { list: vi.fn(async () => []) },
    agentDefaultModel: { currentSelection: vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' })) },
    agentPresets: { defaultId: 'standard', mount: vi.fn(async () => ({ id: 'standard' })) },
    llm: { resolveModelInfo: vi.fn(async () => ({ inputModalities: ['text'] })) },
    agents: {
      create: vi.fn(async (options: { setup?: (ctx: never) => Promise<void> }) => {
        await options.setup?.({
          systemPrompt: { section: vi.fn(() => vi.fn()) },
          tools: { register: vi.fn(() => vi.fn()) },
        } as never)
        live = true
        return { agent, dispose: vi.fn(async () => { live = false }) }
      }),
      get: vi.fn(() => live ? agent : undefined),
    },
    attachments: {
      imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      readImage: vi.fn(async () => ({ ref, data: new Uint8Array([1, 2, 3]) })),
    },
  } as never
}

function textMessage(content: string, msgid = 'm1'): BaseMessage {
  return {
    msgid,
    aibotid: 'test-bot',
    chattype: 'single',
    from: { userid: 'u1' },
    msgtype: 'text',
    text: { content },
  } as never
}

function groupTextMessage(content: string, msgid = 'g1'): BaseMessage {
  return {
    msgid,
    aibotid: 'test-bot',
    chatid: 'group-a',
    chattype: 'group',
    from: { userid: 'u1' },
    msgtype: 'text',
    text: { content },
  } as never
}

describe('WeComHarnessBridge', () => {
  it('resolves the secret, authenticates, and replies to a live command', async () => {
    const client = new FakeClient()
    const factory = vi.fn((options: WSClientOptions) => {
      expect(options.secret).toBe('resolved-secret')
      expect(options.botId).toBe('test-bot')
      expect(options.scene).toBe(1)
      return client as never
    })
    const bridge = new WeComHarnessBridge(commandContext('resolved-secret'), testConfig(), factory)

    await bridge.start()
    await client.message(textMessage('/bot-ping'))

    expect(factory).toHaveBeenCalledOnce()
    expect(client.replies).toHaveLength(1)
    expect(client.replies[0]?.content).toContain('pong')
    expect(client.replies[0]?.finish).toBe(true)
    await bridge.stop()
  })

  it('stays inactive before constructing the SDK client when the credential is absent', async () => {
    const factory = vi.fn()
    const bridge = new WeComHarnessBridge(commandContext(undefined), testConfig(), factory as never)
    await expect(bridge.start()).resolves.toBeUndefined()
    expect(factory).not.toHaveBeenCalled()
    await bridge.stop()
  })

  it('stays inactive without constructing the SDK client when the Bot ID is absent', async () => {
    const factory = vi.fn()
    const bridge = new WeComHarnessBridge(
      commandContext('resolved-secret'),
      testConfig({ botId: '' }),
      factory as never,
    )
    await expect(bridge.start()).resolves.toBeUndefined()
    expect(factory).not.toHaveBeenCalled()
    await bridge.stop()
  })

  it('sends a PNG through the official media API after the text reply', async () => {
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(commandContext('resolved-secret'), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('/bot-image-test', 'm-image'))

    expect(client.replies[0]?.content).toContain('蓝色测试图片发送成功')
    expect(client.uploads).toEqual([expect.objectContaining({ type: 'image', filename: 'wecom-image-test.png' })])
    expect(Buffer.from(client.uploads[0]?.data ?? []).subarray(0, 8))
      .toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    expect(client.activeMedia).toEqual([{ chatid: 'u1', type: 'image', mediaId: 'media-1' }])
    await bridge.stop()
  })

  it('uploads and actively sends a generic file through the official media API', async () => {
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(commandContext('resolved-secret'), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('/bot-file-test', 'm-file'))

    expect(client.uploads).toEqual([expect.objectContaining({
      data: Buffer.from('WeCom file upload test\n', 'utf8'),
      type: 'file',
      filename: 'wecom-file-test.txt',
    })])
    expect(client.activeMedia).toEqual([{ chatid: 'u1', type: 'file', mediaId: 'media-1' }])
    expect(client.replies[0]?.content).toContain('文本附件发送成功')
    await bridge.stop()
  })

  it('runs an ordinary message through Harness and preserves Markdown plus images', async () => {
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(agentContext(), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('hello model', 'm-model'))

    expect(client.replies).toHaveLength(2)
    expect(client.replies[0]).toMatchObject({
      content: '当前正在思考分析中，分析完成以后会回复您结果，请稍候...',
      finish: false,
    })
    expect(client.replies[1]?.content).toBe('# Model reply\n\n- first\n- second')
    expect(client.replies[1]?.finish).toBe(true)
    expect(client.replies[1]?.feedback).toEqual({ id: expect.stringMatching(/^dshfb/u) })
    expect(client.activeMarkdown.map(item => item.content)).toEqual([
      '当前正在思考分析中，分析完成以后会回复您结果，请稍候...',
      '# Model reply\n\n- first\n- second',
    ])
    expect(client.activeCards).toEqual([])
    await bridge.stop()
  })

  it('keeps internal retrieval, runtime and model brand names out of WeCom replies', async () => {
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(
      agentContext(undefined, [], [
        'WeKnora 排查思路检索：是',
        'weknora 排查思路检索：否',
        'DeepSeek Harness 企微机器人',
        '后续由 Harness 使用现场 E 证据求证',
        '### 云小服 初步推测（Harness）',
        '处理建议',
      ].join('\n')),
      testConfig(),
      () => client as never,
    )
    await bridge.start()
    await client.message(textMessage('继续分析', 'm-sanitize'))

    const content = client.replies.at(-1)?.content ?? ''
    expect(content).toContain('排查思路检索：是')
    expect(content).toContain('排查思路检索：否')
    expect(content).not.toMatch(/weknora/iu)
    expect(content).not.toMatch(/harness/iu)
    expect(content).not.toMatch(/deepseek/iu)
    await bridge.stop()
  })

  it('uses the first stream message for the plan and sends the report afterward', async () => {
    const client = new FakeClient()
    const oldReport = '## 一、当前原因判断\n\n原因正文\n\n## 二、主要依据\n\n依据正文\n\n## 三、验证过程\n\n验证正文\n\n## 四、下一步与风险\n\n建议正文'
    const bridge = new WeComHarnessBridge(agentContext(undefined, [{
      type: 'assistant/message',
      data: { message: { content: [
        { type: 'text', text: 'WeKnora 排查思路检索：本轮未指定，按部署默认开启。\n\n## 诊断起点\n- 故障现象：存储异常\n\n### 云小服 初步推测（Harness）\n| 可能原因 | 验证目标 |\n|---|---|\n| 路径超时 | 读取日志 |' },
        { type: 'tool-call', name: 'support_inventory', arguments: '{}' },
      ] } },
    }], oldReport), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('请排查存储异常', 'm-plan'))

    expect(client.replies).toHaveLength(3)
    expect(client.replies[1]?.content).toMatch(/^## 初始排查计划/u)
    expect(client.replies[1]?.content).toContain('### 云小服 初步推测')
    expect(client.replies[1]?.content).not.toContain('Harness 初步推测')
    expect(client.replies[1]?.content).not.toMatch(/harness/iu)
    expect(client.replies[1]?.content).not.toMatch(/weknora/iu)
    expect(client.replies[1]?.finish).toBe(true)
    expect(client.replies.at(-1)?.content).toContain('## 一、当前原因判断')
    expect(client.activeMarkdown.at(-1)?.content).toBe('## 一、当前原因判断\n\n原因正文\n\n## 二、下一步与风险\n\n建议正文\n\n## 三、主要依据\n\n依据正文\n\n## 四、验证过程\n\n验证正文')
    const planIndex = client.operations.findIndex(operation => operation.startsWith('markdown:## 初始排查计划'))
    const reportIndex = client.operations.findIndex(operation => operation.startsWith('markdown:## 一、当前原因判断'))
    expect(reportIndex).toBeGreaterThan(planIndex)
    await bridge.stop()
  })

  it('归一化自定义结论和脚本核算标题为企微既定报告模板', async () => {
    const client = new FakeClient()
    const report = [
      '## 结论先说\n\n5 号盘已不可用，建议更换。',
      '## 一、按 diskchecker.py 逻辑核算\n\nSMART 判据未命中。',
      '## 二、按 get_log_info.py 逻辑核算\n\n卡盘特征命中。',
    ].join('\n\n')
    const bridge = new WeComHarnessBridge(agentContext(undefined, [], report), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('请给出结论', 'm-template-normalize'))
    expect(client.replies.at(-1)?.content).toContain('## 一、当前原因判断')
    expect(client.replies.at(-1)?.content).toContain('## 二、下一步与风险')
    expect(client.replies.at(-1)?.content).toContain('## 三、主要依据')
    expect(client.replies.at(-1)?.content).toContain('## 四、验证过程')
    expect(client.replies.at(-1)?.content).not.toContain('## 结论先说')
    await bridge.stop()
  })

  it('识别带前置说明且从三级诊断起点开始的首轮计划', async () => {
    const client = new FakeClient()
    const plan = '## 排查思路检索：是\n\n已完成一次案例检索。\n\n### 诊断起点\n- 故障现象：存储异常\n\n### 云小服 初步推测\n- 可能原因：路径超时\n- 验证目标：读取日志\n### 案例候选\n- 历史案例'
    const bridge = new WeComHarnessBridge(agentContext(undefined, [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: plan }] } } }], '## 一、当前原因判断\n原因'), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('请排查存储异常', 'm-plan-preface'))
    expect(client.activeMarkdown.some(item => item.content.startsWith('## 初始排查计划'))).toBe(true)
    await bridge.stop()
  })

  it('后续普通追问保留原文，不强制套用正式报告模板', async () => {
    const client = new FakeClient()
    const report = '## 结论先说\n\n当前结论\n\n## 一、按脚本逻辑核算\n\n核算结果'
    const prior = [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '首轮问题' }] } }]
    const bridge = new WeComHarnessBridge(agentContext(undefined, [], report, prior), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('补充一个细节', 'm-followup-format'))
    expect(client.replies.at(-1)?.content).toBe(report)
    await bridge.stop()
  })

  it('reuses the initial plan for follow-ups and starts a plan only for an explicit new issue', async () => {
    const legacy = '## 诊断起点\n\n- 故障现象：eth4 down\n\n### 云小服 初步推测\n| 可能原因 | 验证目标 |\n|---|---|\n| 链路 | 核对日志 |'
    const current = '## 初始排查计划\n\n### 诊断起点\n- 故障现象：eth4 down\n\n### 云小服 初步推测\n| 可能原因 | 验证目标 |\n|---|---|\n| 链路 | 核对日志 |'
    const priorEvents = [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: legacy }] } } }]
    const intermediate = [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: current }] } } }]
    for (const [question, needsPlan] of [
      ['@云小服 eth4 和 eth5 的时间线梳理下', false],
      ['新问题：排查另一台主机的磁盘异常', true],
    ] as const) {
      const client = new FakeClient()
      const bridge = new WeComHarnessBridge(agentContext(undefined, intermediate, '追问结论', priorEvents), testConfig(), () => client as never)
      await bridge.start()
      await client.message(textMessage(question, `m-${needsPlan}`))
      expect(client.replies.some(reply => reply.content.startsWith('## 初始排查计划'))).toBe(needsPlan)
      expect(client.replies.at(-1)?.content).toBe('追问结论')
      await bridge.stop()
    }
  })

  it('keeps one plan per group even when a follow-up says new issue', async () => {
    const plan = '## 初始排查计划\n### 诊断起点\n### 云小服 初步推测\n| 可能原因 | 验证目标 |\n|---|---|\n| 链路 | 核对日志 |'
    const priorEvents = [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: plan }] } } }]
    const intermediate = [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: plan }] } } }]
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(
      agentContext(undefined, intermediate, '继续原工单结论', priorEvents),
      testConfig({ groupTaskRouting: false }), () => client as never,
    )
    await bridge.start()
    await client.message(groupTextMessage('新问题：补充 eth5 的时间线', 'm-group-followup'))
    expect(client.replies.some(reply => reply.content.startsWith('## 初始排查计划'))).toBe(false)
    expect(client.replies.some(reply => reply.content === '继续原工单结论')).toBe(true)
    await client.message(groupTextMessage('/new', 'm-group-new'))
    expect(client.replies.some(reply => reply.content.includes('企微群沿用首轮排查计划'))).toBe(true)
    await bridge.stop()
  })

  it('holds report delivery until the initial plan message is finished', async () => {
    const client = new FakeClient()
    let releasePlan!: () => void
    const planGate = new Promise<void>(resolve => { releasePlan = resolve })
    const send = client.sendMessage.bind(client)
    client.sendMessage = async (chatid, body) => {
      if (body.msgtype === 'markdown' && body.markdown.content.startsWith('## 初始排查计划')) await planGate
      return send(chatid, body)
    }
    const plan = '## 初始排查计划\n\n### 诊断起点\n- 故障现象：存储异常\n\n### 云小服 初步推测\n- 可能原因：路径超时'
    const bridge = new WeComHarnessBridge(agentContext(undefined, [
      { type: 'assistant/chunk', data: { chunk: { type: 'text-delta', text: `${plan}\n\n` } } },
      { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: plan }] } } },
      { type: 'assistant/chunk', data: { chunk: { type: 'text-delta', text: '一、当前原因判断（根因未确认）\n' } } },
    ], '一、当前原因判断（根因未确认）\n\n二、主要依据\n| 来源 | 判断 |'), testConfig(), () => client as never)
    await bridge.start()

    const pending = client.message(textMessage('请排查存储异常', 'm-plan-order'))
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(client.operations.some(operation => operation.includes('一、当前原因判断'))).toBe(false)
    expect(client.operations.some(operation => operation.startsWith('markdown:## 初始排查计划'))).toBe(false)

    releasePlan()
    await pending

    const planIndex = client.operations.findIndex(operation => operation.startsWith('markdown:## 初始排查计划'))
    const reportIndex = client.operations.findIndex(operation => operation.startsWith('markdown:一、当前原因判断'))
    expect(planIndex).toBeGreaterThanOrEqual(0)
    expect(reportIndex).toBeGreaterThan(planIndex)
    expect(client.activeMarkdown.at(-1)?.content).toContain('一、当前原因判断')
    await bridge.stop()
  })

  it.each(['missing', 'send-failed'])('工单群计划 %s 时阻止正式回复并显示原因', async failure => {
    const client = new FakeClient()
    const plan = '## 初始排查计划\n### 诊断起点\n### 云小服 初步推测\n| 可能原因 | 验证目标 |\n|---|---|\n| 待核 | 读取日志 |\n### 案例候选\n检索失败，待补'
    const events = failure === 'send-failed'
      ? [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: plan }] } } }]
      : []
    const states = new Map<string, unknown>()
    const context = Object.assign(agentContext(undefined, events) as object, {
      get: (name: string) => name === 'hciCaseCore' ? {
        getDiagnosisState: (_session: string, _issue: string, key: string) => states.get(key),
        saveDiagnosisState: (_session: string, _issue: string, key: string, value: unknown) => states.set(key, value),
      } : undefined,
    })
    if (failure === 'send-failed') {
      const original = client.sendMessage.bind(client)
      client.sendMessage = async (chatid, body) => {
        if (body.msgtype === 'markdown' && body.markdown.content.startsWith('## 初始排查计划')) throw new Error('channel unavailable')
        return original(chatid, body)
      }
    }
    const bridge = new WeComHarnessBridge(context as never, testConfig({ cwd: process.cwd(), sendRetries: 0 }), () => client as never)
    try {
      await bridge.start()
      await client.message(groupTextMessage('目录：tests；问题：分析日志', 'plan-failure'))
      expect(client.replies.some(reply => reply.content.includes(failure === 'missing' ? '未生成初始排查计划' : '初始排查计划发送失败'))).toBe(true)
      expect(client.activeMarkdown.some(item => item.content.includes('# Model reply'))).toBe(false)
      if (failure === 'send-failed') expect(states.get('plan_delivery')).toMatchObject({ status: 'pending', text: plan })
      else expect(states.get('plan_delivery')).toBeUndefined()
    } finally { await bridge.stop() }
  })

  it('工单群计划被企微接收后才记录交付并发送正式答复', async () => {
    const plan = '## 初始排查计划\n### 诊断起点\n### 云小服 初步推测\n| 可能原因 | 验证目标 |\n|---|---|\n| 待核 | 读取日志 |\n### 案例候选\n检索失败，待补'
    const states = new Map<string, unknown>()
    const context = Object.assign(agentContext(undefined, [
      { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: plan }] } } },
    ]) as object, {
      get: (name: string) => name === 'hciCaseCore' ? {
        getDiagnosisState: (_session: string, _issue: string, key: string) => states.get(key),
        saveDiagnosisState: (_session: string, _issue: string, key: string, value: unknown) => states.set(key, value),
      } : undefined,
    })
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(context as never, testConfig({ cwd: process.cwd() }), () => client as never)
    try {
      await bridge.start()
      await client.message(groupTextMessage('目录：tests；问题：分析日志', 'plan-success'))
      expect(states.get('plan_delivery')).toMatchObject({ status: 'delivered', text: plan })
      const planIndex = client.operations.findIndex(item => item.startsWith('markdown:## 初始排查计划'))
      const replyIndex = client.operations.findIndex(item => item.startsWith('markdown:# Model reply'))
      expect(planIndex).toBeGreaterThanOrEqual(0)
      expect(replyIndex).toBeGreaterThan(planIndex)
    } finally { await bridge.stop() }
  })

  it('confirms report delivery only after successful full channel output', async () => {
    for (const failFinal of [false, true]) {
      const client = new FakeClient()
      const delivered = vi.fn()
      const ctx = Object.assign(agentContext(), { get: (name: string) => name === 'hciCaseCore' ? { markDeliveredBySummary: delivered } : undefined })
      const send = client.sendMessage.bind(client)
      client.sendMessage = async (chatid, body) => {
        if (failFinal && body.msgtype === 'markdown' && body.markdown.content.startsWith('# Model reply')) {
          throw new Error('test delivery failed')
        }
        return send(chatid, body)
      }
      const bridge = new WeComHarnessBridge(ctx, testConfig({ sendRetries: 0 }), () => client as never)
      await bridge.start()
      await client.message(textMessage('hello model', `delivery-${failFinal}`))
      if (failFinal) expect(delivered).not.toHaveBeenCalled()
      else expect(delivered).toHaveBeenCalledWith(expect.any(String), '# Model reply\n\n- first\n- second')
      await bridge.stop()
    }
  })

  it('keeps operations feedback in plain text without sending a card', async () => {
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(agentContext(), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('/feedback', 'm-feedback'))

    expect(client.replies[0]?.content).toContain('企微运营卡片已关闭')
    expect(client.replies[0]?.content).toContain('Session BI 页面维护')
    expect(client.activeCards).toEqual([])
    await bridge.stop()
  })

  it('binds one group to one shared-workspace log directory and rejects a switch', async () => {
    const client = new FakeClient()
    const context = agentContext() as unknown as { agents: { get: () => { followup: ReturnType<typeof vi.fn> } }; get?: (key: string) => unknown }
    context.get = key => key === 'hciCaseCore'
      ? { getDiagnosisState: () => ({ status: 'delivered', text: '## 初始排查计划\n### 诊断起点\n### 云小服 初步推测\n可能原因与验证目标\n### 案例候选' }), saveDiagnosisState: () => undefined }
      : undefined
    const bridge = new WeComHarnessBridge(
      context as never,
      testConfig({ cwd: process.cwd() }),
      () => client as never,
    )
    await bridge.start()
    await client.message(groupTextMessage('@云服务虾兵蟹将 目录：tests；weknora排查思路是否检索：否；问题：分析测试日志', 'm-group-task'))
    await client.message(groupTextMessage('@云服务虾兵蟹将 继续分析', 'm-group-followup'))
    await client.message(groupTextMessage('目录：src；问题：换一个目录', 'm-group-switch'))

    expect(client.replies.filter(reply => reply.content.includes('# Model reply'))).toHaveLength(2)
    expect(client.replies.some(reply => reply.content.includes('不能切换'))).toBe(true)
    expect(JSON.stringify(context.agents.get().followup.mock.calls[0]?.[0])).toContain('weknora排查思路是否检索：否')
    expect(client.activeMarkdown[0]).toEqual({
      chatid: 'group-a',
      content: expect.stringMatching(/^分析会话已经建立，会话ID：wecom-v2-group-/u),
    })
    expect(client.activeMarkdown.filter(item => item.content === '原提问人，分析结果已回复，请查看上方消息。')).toHaveLength(2)
    await bridge.stop()
  })

  it('requires a structured first task in a new group', async () => {
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(
      agentContext(),
      testConfig({ cwd: process.cwd() }),
      () => client as never,
    )
    await bridge.start()
    await client.message(groupTextMessage('请分析日志', 'm-group-unbound'))

    expect(client.replies[0]?.content).toContain('当前群尚未绑定日志目录')
    expect(client.replies[0]?.content).toContain('目录：{工单号}；问题：')
    await bridge.stop()
  })

  it('目录缺失时先触发 ticket-sync，完成消息先于排障消息发送', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'hci-wecom-auto-sync-'))
    const ticket = 'Q2026122400613'
    const client = new FakeClient()
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        await mkdir(join(workspace, ticket, 'hci'), { recursive: true })
        await writeFile(join(workspace, ticket, 'hci', 'log_list.json'), '{}')
        return new Response(JSON.stringify({ ticketId: ticket, phase: 'queued' }), { status: 202 })
      }
      expect(url).toBe(`http://ticket-sync/jobs/${ticket}`)
      return new Response(JSON.stringify({ ticketId: ticket, phase: 'ready', message: '同步完成' }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const bridge = new WeComHarnessBridge(
      agentContext(),
      testConfig({ cwd: workspace, ticketSyncUrl: 'http://ticket-sync' }),
      () => client as never,
    )
    try {
      await bridge.start()
      await client.message(groupTextMessage(`目录：${ticket}；问题：分析日志`, 'm-auto-sync'))
      const syncIndex = client.operations.findIndex(operation => operation.includes('日志同步完成'))
      const thinkingIndex = client.operations.findIndex(operation => operation.includes('当前正在思考分析中'))
      expect(syncIndex).toBeGreaterThanOrEqual(0)
      expect(thinkingIndex).toBeGreaterThan(syncIndex)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      await bridge.stop()
      await rm(workspace, { recursive: true, force: true })
      vi.unstubAllGlobals()
    }
  })

  it('已有归类失败元数据时立即回复异常原因，不进入排障模型', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'hci-wecom-classification-'))
    const ticket = 'Q2026121501095'
    const client = new FakeClient()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await mkdir(join(workspace, ticket), { recursive: true })
    await writeFile(join(workspace, ticket, '.sync-meta.json'), JSON.stringify({
      classificationRequired: {
        reason: '无法为每个 VDI 实例唯一确定 IP',
        component: 'guest',
        os: 'windows',
        roots: ['sangyk-SCSANGYK-Logs'],
        ipCandidates: ['192.168.218.70'],
      },
    }))
    const bridge = new WeComHarnessBridge(
      agentContext(),
      testConfig({ cwd: workspace, ticketSyncUrl: 'http://ticket-sync' }),
      () => client as never,
    )
    try {
      await bridge.start()
      await client.message(groupTextMessage(`目录：${ticket}；问题：分析日志`, 'm-classification-required'))
      expect(fetchMock).not.toHaveBeenCalled()
      expect(client.operations.some(operation => operation.includes('当前正在思考分析中'))).toBe(false)
      expect(client.replies[0]?.content).toContain('归类失败：无法为每个 VDI 实例唯一确定 IP')
      expect(client.replies[0]?.content).toContain('候选 IP：192.168.218.70')
      expect(client.replies[0]?.content).toContain('本次未开始排障分析')
    } finally {
      await bridge.stop()
      await rm(workspace, { recursive: true, force: true })
      vi.unstubAllGlobals()
    }
  })

  it('工单目录为空时也触发同步，完成后再开始排障', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'hci-wecom-empty-dir-'))
    const ticket = 'Q2026122400614'
    const client = new FakeClient()
    await mkdir(join(workspace, ticket))
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        await mkdir(join(workspace, ticket, 'hci'), { recursive: true })
        await writeFile(join(workspace, ticket, 'hci', 'log_list.json'), '{}')
        return new Response(JSON.stringify({ ticketId: ticket, phase: 'queued' }), { status: 202 })
      }
      expect(url).toBe(`http://ticket-sync/jobs/${ticket}`)
      return new Response(JSON.stringify({ ticketId: ticket, phase: 'ready', message: '同步完成' }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const bridge = new WeComHarnessBridge(
      agentContext(),
      testConfig({ cwd: workspace, ticketSyncUrl: 'http://ticket-sync' }),
      () => client as never,
    )
    try {
      await bridge.start()
      await client.message(groupTextMessage(`目录：${ticket}；问题：分析日志`, 'm-empty-dir'))
      const syncIndex = client.operations.findIndex(operation => operation.includes('日志同步完成'))
      const thinkingIndex = client.operations.findIndex(operation => operation.includes('当前正在思考分析中'))
      expect(syncIndex).toBeGreaterThanOrEqual(0)
      expect(thinkingIndex).toBeGreaterThan(syncIndex)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      await bridge.stop()
      await rm(workspace, { recursive: true, force: true })
      vi.unstubAllGlobals()
    }
  })

  it('starts a fresh Harness conversation for /new without sending it to the model', async () => {
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(agentContext(), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('/new', 'm-new'))

    expect(client.replies[0]?.content).toContain('已开启新对话')
    expect(client.replies[0]?.content).not.toContain('无法直接控制')
    await bridge.stop()
  })

  it('executes an allowed Harness slash command and preserves its input', async () => {
    const execute = vi.fn(async () => ({
      commandId: 'test-command',
      result: { kind: 'success' as const, text: '目标已更新。' },
    }))
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(agentContext(execute), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('/GOAL Keep API Names', 'm-goal'))

    expect(execute).toHaveBeenCalledWith(expect.anything(), '/goal Keep API Names', expect.any(AbortSignal))
    expect(client.replies[0]?.content).toBe('目标已更新。')
    await bridge.stop()
  })

  it('rejects a slash command that is not enabled instead of sending it to the model', async () => {
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(commandContext('resolved-secret'), testConfig(), () => client as never)
    await bridge.start()
    await client.message(textMessage('/permission danger-full-access', 'm-permission'))

    expect(client.replies[0]?.content).toContain('未知或未开放的命令 /permission')
    expect(client.replies[0]?.content).toContain('没有发送给模型')
    await bridge.stop()
  })

  it.each([
    '确认返修', '确认返修 @小服', '确认返修@小服', '请帮忙确认返修，谢谢', '请对 Q2026120400001 确认返修',
    '前文确认返修后文', '前文\n确认返修\n后文', '不要确认返修',
  ])('在已绑定工单的原群拦截 %s 并主动回传远端终态', async confirmation => {
    const workspace = await mkdtemp(join(tmpdir(), 'hci-wecom-repair-'))
    const ticket = 'Q2026120400001'
    await mkdir(join(workspace, ticket, 'hci'), { recursive: true })
    await writeFile(join(workspace, ticket, 'hci', 'log_list.json'), '{}')
    const claimRepair = vi.fn(() => ({ status: 'accepted', id: '550e8400-e29b-41d4-a716-446655440000', ticket }))
    const runRepair = vi.fn(async () => ({ status: 'abnormal', reason: 'interaction', ticket }))
    const context = Object.assign(agentContext() as object, {
      get: (name: string) => name === 'hciCaseCore' ? { claimRepair, runRepair } : undefined,
    })
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(context as never, testConfig({ cwd: workspace }), () => client as never)
    const groupMessage = (content: string, id: string): BaseMessage => ({
      ...textMessage(content, id), chattype: 'group', chatid: 'group-a',
    })
    try {
      await bridge.start()
      await client.message(groupMessage(`目录：${ticket}；问题：查慢盘告警原因`, 'initial'))
      await client.message(groupMessage(confirmation, 'repair-confirmation'))
      await vi.waitFor(() => expect(client.activeMarkdown.at(-1)?.content).toContain('Windows DSH 请求人工交互'))
      expect(claimRepair).toHaveBeenCalledWith(expect.objectContaining({
        directory: ticket, confirmationId: 'repair-confirmation',
        ...(confirmation.includes(ticket) ? { requestedTicket: ticket } : {}),
      }))
      expect(runRepair).toHaveBeenCalledTimes(1)
      expect(client.replies.some(reply => reply.content.includes(`已确认 ${ticket}`))).toBe(true)
    } finally {
      await bridge.stop()
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('新版返修命令按工单转发并复用平台 Windows 会话，不进入日志分析模型', async () => {
    const forwardRepair = vi.fn(async (args: { ticket: string; message: string }) => ({
      status: 'accepted', ticket: args.ticket, repairSessionId: `wecom-repair-${args.ticket}`,
      sessionId: 'windows-session-1', text: 'Windows 已接收，实际建单由 Windows 决定',
    }))
    const recordRepairSession = vi.fn(async () => undefined)
    const context = Object.assign(agentContext() as object, {
      get: (name: string) => name === 'hciCaseCore' ? { forwardRepair } : name === 'sessionOps' ? { recordRepairSession } : undefined,
    })
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(context as never, testConfig(), () => client as never)
    await bridge.start()
    await client.message({ ...textMessage('返修 Q2026120400008\n设备 SN123', 'repair-forward-1'), chattype: 'group', chatid: 'group-a' })
    expect(forwardRepair).toHaveBeenCalledWith(expect.objectContaining({ ticket: 'Q2026120400008', message: '返修 Q2026120400008\n设备 SN123', requestId: 'repair-forward-1', create: true }))
    expect(recordRepairSession).toHaveBeenCalled()
    expect(client.replies.some(reply => reply.content.includes('已建立并复用 Windows DSH 会话'))).toBe(true)
    expect(client.activeMarkdown.at(-1)?.content).toContain('实际建单由 Windows 决定')
    await client.message({ ...textMessage('返修 Qabc', 'repair-forward-invalid'), chattype: 'group', chatid: 'group-a' })
    expect(client.replies.at(-1)?.content).toContain('返修命令格式不正确')
    await client.message({ ...textMessage('返修列表', 'repair-forward-list'), chattype: 'group', chatid: 'group-a' })
    expect(client.replies.at(-1)?.content).toContain('当前群没有进行中的返修会话')
    await client.message({
      ...textMessage('卡慢盘', 'repair-quote-followup'),
      chattype: 'group',
      chatid: 'group-a',
      quote: { msgtype: 'text', text: { content: '【返修｜Q2026120400008｜Windows DSH】请补充设备信息。' } },
    })
    expect(forwardRepair).toHaveBeenLastCalledWith(expect.objectContaining({ ticket: 'Q2026120400008', message: expect.stringContaining('卡慢盘'), create: false }))
    expect(forwardRepair).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringContaining('【返修｜Q2026120400008｜Windows DSH】') }))
    await bridge.stop()
  })

  it('返修帮助返回完整命令说明，不进入返修转发或日志分析', async () => {
    const client = new FakeClient()
    const context = agentContext() as unknown as { agents: { create: ReturnType<typeof vi.fn> } }
    const bridge = new WeComHarnessBridge(context as never, testConfig(), () => client as never)
    await bridge.start()
    for (const [text, msgid] of [
      ['返修帮助', 'repair-help'],
      ['返修 /help', 'repair-help-slash'],
      ['返修 help', 'repair-help-alias'],
      ['help 返修', 'repair-help-command'],
      ['/help 返修', 'repair-help-command-slash'],
    ] as const) {
      await client.message(groupTextMessage(text, msgid))
      const reply = client.replies.at(-1)?.content ?? ''
      expect(reply).toContain('【返修帮助｜Windows DSH】')
      expect(reply).toContain('结束返修 R7K2')
      expect(reply).toContain('补充 R7K2')
    }
    expect(context.agents.create).not.toHaveBeenCalled()
    await bridge.stop()
  })

  it('返修列表默认只看进行中，支持历史、工单筛选和编号操作', async () => {
    const activeRows = Array.from({ length: 25 }, (_, index) => ({
      ticket: `Q20261204${String(index + 1).padStart(5, '0')}`,
      repairNo: `R2${String(index + 1).padStart(3, '0')}`,
      status: 'connected',
      actor: '张工',
      updatedAt: 1_000_000 - index,
      endedAt: null as number | null,
    }))
    const historyRows = Array.from({ length: 5 }, (_, index) => ({
      ticket: `Q20261205${String(index + 1).padStart(5, '0')}`,
      repairNo: `R3${String(index + 1).padStart(3, '0')}`,
      status: 'ended',
      actor: '李工',
      updatedAt: 900_000 - index,
      endedAt: 900_000 - index,
    }))
    const rows = [...activeRows, ...historyRows]
    const findRow = (args: { ticket?: string; repairNo?: string }) => rows.find(item =>
      args.ticket !== undefined ? item.ticket === args.ticket : item.repairNo === args.repairNo)
    const forwardRepair = vi.fn(async (args: { ticket: string }) => ({
      status: 'accepted', ticket: args.ticket, repairNo: 'R2001',
    }))
    const repairStatus = vi.fn(async (args: { ticket: string }) => ({
      status: 'connected', ticket: args.ticket, repairNo: 'R2001',
    }))
    const endRepairSession = vi.fn((args: { ticket?: string; repairNo?: string }) => {
      const row = findRow(args)
      if (row === undefined) return undefined
      row.status = 'ended'
      row.endedAt = Date.now()
      row.updatedAt = Date.now()
      return row
    })
    const context = Object.assign(agentContext() as object, {
      get: (name: string) => name === 'hciCaseCore' ? {
        listRepairSessions: () => rows,
        findRepairSession: findRow,
        endRepairSession,
        repairStatus,
        forwardRepair,
      } : undefined,
    })
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(context as never, testConfig(), () => client as never)
    await bridge.start()

    await client.message(groupTextMessage('返修列表', 'repair-list-page'))
    const page = client.replies.at(-1)?.content ?? ''
    expect(page).toContain('【返修会话列表｜本群】')
    expect(page).toContain('共 25 条，仅显示最近 20 条')
    expect(page).toContain('R2001｜Q2026120400001｜connected')
    expect(page).not.toContain('R2025')
    expect(page).not.toContain('R3001')

    await client.message(groupTextMessage('返修列表 历史', 'repair-list-history'))
    expect(client.replies.at(-1)?.content).toContain('【返修历史｜本群】')
    expect(client.replies.at(-1)?.content).toContain('R3001｜Q2026120500001｜ended')

    await client.message(groupTextMessage('返修列表 Q2026120500001', 'repair-list-ticket'))
    expect(client.replies.at(-1)?.content).toContain('【返修会话列表｜本群｜Q2026120500001】')

    await client.message(groupTextMessage('返修状态 R2001', 'repair-status-no'))
    expect(client.replies.at(-1)?.content).toContain('【返修 R2001｜Q2026120400001】会话状态：connected')

    await client.message(groupTextMessage('补充 R2001 补充材料', 'repair-followup-no'))
    expect(forwardRepair).toHaveBeenCalledWith(expect.objectContaining({ ticket: 'Q2026120400001', create: false }))
    expect(client.replies.at(-1)?.content).toContain('本次补充已转发到原 Windows DSH 会话')

    await client.message(groupTextMessage('补充 R9999 不存在', 'repair-followup-missing'))
    expect(client.replies.at(-1)?.content).toContain('没有找到该返修编号')

    await client.message(groupTextMessage('结束返修 R2002', 'repair-end-no'))
    expect(endRepairSession).toHaveBeenCalledWith(expect.objectContaining({ ticket: 'Q2026120400002' }))
    expect(client.replies.at(-1)?.content).toContain('已结束本群返修跟踪')
    await client.message(groupTextMessage('返修列表', 'repair-list-after-end'))
    expect(client.replies.at(-1)?.content).not.toContain('R2002')
    await client.message(groupTextMessage('返修列表 历史', 'repair-history-after-end'))
    expect(client.replies.at(-1)?.content).toContain('R2002')
    await bridge.stop()
  })

  it('silently drops a sender excluded by the configured policy', async () => {
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(commandContext('resolved-secret'), testConfig({
      singlePolicy: 'allowlist',
      singleAllowFrom: ['someone-else'],
    }), () => client as never)
    await bridge.start()
    await client.message(textMessage('/bot-ping', 'm-denied'))
    expect(client.replies).toEqual([])
    await bridge.stop()
  })

  it('ignores legacy card actions and returns plain-text guidance', async () => {
    const client = new FakeClient()
    const bridge = new WeComHarnessBridge(commandContext('resolved-secret'), testConfig(), () => client as never)
    await bridge.start()
    await client.cardEvent({
      msgid: 'event-card',
      aibotid: 'test-bot',
      chattype: 'group',
      from: { userid: 'u1', chat_id: 'group-a' },
      msgtype: 'event',
      event: { eventtype: 'template_card_event', task_id: 'dshq_missing', event_key: 'submit' },
    })
    expect(client.updatedCards).toEqual([])
    expect(client.activeMarkdown.at(-1)).toEqual({
      chatid: 'group-a',
      content: expect.stringContaining('企微卡片交互已关闭'),
    })
    await bridge.stop()
  })

  it('normalizes singleton and camel-case template-card selections', () => {
    expect(parseTemplateCardCallback({
      event: {
        eventtype: 'template_card_event',
        template_card_event: {
          task_id: 'dshq_nested',
          event_key: 'submit',
          selected_items: {
            selected_item: [{ question_key: 'q1', option_ids: { option_id: ['o1'] } }],
          },
        },
      },
    })).toEqual({
      taskId: 'dshq_nested', eventKey: 'submit',
      selections: [{ questionKey: 'q1', optionIds: ['o1'] }],
    })
    expect(parseTemplateCardCallback({
      event: {
        task_id: 'dshq_one',
        event_key: 'submit',
        selected_items: {
          selected_item: { question_key: 'q1', option_ids: { option_id: 'o2' } },
        },
      },
    })).toEqual({
      taskId: 'dshq_one', eventKey: 'submit',
      selections: [{ questionKey: 'q1', optionIds: ['o2'] }],
    })
    expect(parseTemplateCardCallback({
      event: {
        taskId: 'dshq_two',
        eventKey: 'submit',
        selectedItems: [{ questionKey: 'q1', optionIds: ['o1', 'o3'] }],
      },
    })).toEqual({
      taskId: 'dshq_two', eventKey: 'submit',
      selections: [{ questionKey: 'q1', optionIds: ['o1', 'o3'] }],
    })
  })

  it('normalizes accurate and inaccurate WeCom feedback events', () => {
    expect(parseFeedbackEvent({
      from: { userid: 'u1' },
      event: { feedback_event: { id: 'dshfb_1', type: 2, content: '结论不完整', inaccurate_reason_list: [2, 3] } },
    })).toEqual({
      id: 'dshfb_1', rating: 'inaccurate', content: '结论不完整', reasons: ['2', '3'], userId: 'u1', createdAt: expect.any(Number),
    })
  })

  it('serializes object diagnostics with redaction and circular protection', () => {
    const error: Record<string, unknown> = {
      errcode: 40058,
      errmsg: 'invalid card payload',
      secret: 'do-not-print',
    }
    error.self = error
    const rendered = formatDiagnosticError(error)
    expect(rendered).toContain('40058')
    expect(rendered).toContain('invalid card payload')
    expect(rendered).toContain('<redacted>')
    expect(rendered).toContain('<circular>')
    expect(rendered).not.toContain('do-not-print')
  })
})
