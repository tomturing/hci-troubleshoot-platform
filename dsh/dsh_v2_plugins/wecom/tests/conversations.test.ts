import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { ConversationManager, hasSuccessfulFormalEvidence } from '../src/conversations.js'
import type { GroupTaskBinding } from '../src/group-task.js'
import { sessionIdFor } from '../src/util.js'
import { testConfig } from './fixtures.js'

const downloadPort = { downloadFile: vi.fn() as never }

function textMessage(userid: string, msgid: string, content = 'hello'): never {
  return {
    msgid,
    aibotid: 'bot',
    chattype: 'single',
    from: { userid },
    msgtype: 'text',
    text: { content },
  } as never
}

function groupMessage(chatid: string, msgid: string, content = 'hello'): never {
  return {
    msgid,
    aibotid: 'bot',
    chatid,
    chattype: 'group',
    from: { userid: 'group-user' },
    msgtype: 'text',
    text: { content },
  } as never
}

describe('ConversationManager', () => {
  it('恢复历史只记住路径，不预先创建工作区', async () => {
    const create = vi.fn()
    const manager = new ConversationManager({
      sessionPersistence: { list: async () => Array.from({ length: 100 }, (_, index) => ({ id: `wecom-${index}`, cwd: `/work/${index}` })) },
      workspaceRegistry: { create },
    } as never, testConfig(), vi.fn())
    try {
      await manager.initialize()
      expect(create).not.toHaveBeenCalled()
    } finally { await manager.dispose() }
  })

  it('仅回收闲置 Agent，活动轮次和排队会话保持有效', async () => {
    const manager = new ConversationManager({} as never, testConfig({ idleSessionMs: 1000 }), vi.fn())
    const internals = manager as unknown as {
      bindings: Map<string, unknown>; lastUsed: Map<string, number>; activeTurns: Map<string, string>; queues: Map<string, Promise<void>>;
      sweepIdle(): Promise<void>
    }
    const idle = vi.fn(async () => undefined)
    const active = vi.fn(async () => undefined)
    const queued = vi.fn(async () => undefined)
    internals.bindings.set('idle', { agent: { status: 'idle' }, release: idle })
    internals.bindings.set('active', { agent: { status: 'idle' }, release: active })
    internals.bindings.set('queued-n1', { agent: { status: 'idle' }, release: queued })
    for (const id of internals.bindings.keys()) internals.lastUsed.set(id, 0)
    internals.activeTurns.set('active', 'chat')
    internals.queues.set('queued', Promise.resolve())
    try {
      await internals.sweepIdle()
      expect(idle).toHaveBeenCalledOnce()
      expect(active).not.toHaveBeenCalled()
      expect(queued).not.toHaveBeenCalled()
      expect(internals.bindings.size).toBe(2)
    } finally { await manager.dispose() }
  })

  it('creates a preset-composed Harness agent with WeCom-scoped instructions', async () => {
    const config = testConfig()
    const events: unknown[] = []
    let promptText: (() => string) | undefined
    let promptDuringTurn = ''
    const section = vi.fn((value: { text: string | (() => string) }) => {
      if (typeof value.text === 'function') promptText = value.text
      return vi.fn()
    })
    const agent = {
      status: 'idle',
      options: { provider: 'deepseek', model: 'deepseek-chat' },
      session: { events },
      ctx: { on: vi.fn(() => vi.fn()) },
      followup: vi.fn(() => {
        promptDuringTurn = promptText?.() ?? ''
        events.push({
          type: 'assistant/message',
          data: { message: { content: [{ type: 'text', text: 'Harness reply' }] } },
        })
        events.push({ type: 'turn/end', data: { reason: { kind: 'stop' } } })
      }),
      whenIdle: vi.fn(async () => undefined),
    }
    const dispose = vi.fn(async () => undefined)
    const mount = vi.fn(async () => ({ id: 'standard' }))
    const register = vi.fn(() => vi.fn())
    const create = vi.fn(async (options: { setup?: (ctx: never) => Promise<void> }) => {
      await options.setup?.({ systemPrompt: { section }, tools: { register } } as never)
      return { agent, dispose }
    })
    const ctx = {
      sessionPersistence: { list: vi.fn(async () => []) },
      agentDefaultModel: { currentSelection: vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' })) },
      agentPresets: { defaultId: 'standard', mount },
      llm: { resolveModelInfo: vi.fn(async () => ({ inputModalities: ['text'] })) },
      agents: { create, get: vi.fn() },
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never
    const manager = new ConversationManager(ctx, config, vi.fn(async () => undefined))
    await manager.initialize()

    const reply = await manager.process(textMessage('u1', 'm1'), downloadPort)

    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      meta: { cwd: '/tmp/wecom-test', agentPreset: 'standard' },
      setup: expect.any(Function),
    }))
    expect(mount).toHaveBeenCalledWith(expect.anything(), 'standard')
    expect(section).toHaveBeenCalledWith(expect.objectContaining({ name: 'channel:wecom', order: 190 }))
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ name: 'wecom_send_file' }))
    expect(promptDuringTurn).toContain(config.systemPrompt)
    expect(promptDuringTurn).toContain('企微通道不发送模板卡片')
    expect(promptDuringTurn).toContain('后续人员会用自然语言补充')
    expect(promptText?.()).toBe('')
    expect(agent.followup).toHaveBeenCalledOnce()
    expect(reply).toEqual({ text: 'Harness reply', images: [] })
    await manager.dispose()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('keeps the initial plan separately and sends the final deliverable after intermediate tool drafts', async () => {
    const config = testConfig()
    const events: unknown[] = []
    const agent = {
      status: 'idle',
      options: { provider: 'deepseek', model: 'deepseek-chat' },
      session: { events },
      ctx: { on: vi.fn(() => vi.fn()) },
      followup: vi.fn(() => {
        events.push({
          type: 'assistant/message',
          data: { message: { content: [
            { type: 'text', text: '## 初始排查计划\n\n### 诊断起点\n- 故障现象：存储告警\n\n### 云小服 初步推测\n- 可能原因：路径超时\n- 验证目标：读取 multipath 日志' },
            { type: 'tool-call', name: 'support_inventory', arguments: '{}' },
          ] } },
        })
        events.push({
          type: 'assistant/message',
          data: { message: { content: [
            { type: 'text', text: '这是一份尚未通过门禁的完整报告草稿。' },
            { type: 'tool-call', name: 'hci_finalize', arguments: '{}' },
          ] } },
        })
        events.push({
          type: 'tool/result',
          data: { message: { isError: true, content: [{ type: 'text', text: '报告门禁失败' }] } },
        })
        events.push({
          type: 'assistant/message',
          data: { message: { content: [{ type: 'text', text: '这是通过门禁后的最终报告。' }] } },
        })
        events.push({ type: 'turn/end', data: { reason: { kind: 'stop' } } })
      }),
      whenIdle: vi.fn(async () => undefined),
    }
    let live = false
    const ctx = {
      sessionPersistence: { list: vi.fn(async () => []) },
      agentDefaultModel: { currentSelection: vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' })) },
      agentPresets: { defaultId: 'standard', mount: vi.fn(async () => ({ id: 'standard' })) },
      llm: { resolveModelInfo: vi.fn(async () => ({ inputModalities: ['text'] })) },
      agents: {
        create: vi.fn(async () => {
          live = true
          return { agent, dispose: vi.fn(async () => { live = false }) }
        }),
        get: vi.fn(() => live ? agent : undefined),
      },
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never
    const manager = new ConversationManager(ctx, config, vi.fn(async () => undefined))
    await manager.initialize()

    const sendPlan = vi.fn(async (_plan: string) => undefined)
    await expect(manager.process(textMessage('u-final', 'm-final'), downloadPort, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, sendPlan)).resolves.toEqual({
      text: '这是通过门禁后的最终报告。',
      images: [],
    })
    expect(sendPlan).toHaveBeenCalledOnce()
    expect(sendPlan.mock.calls[0]?.[0]).toContain('## 初始排查计划')
    await manager.dispose()
  })

  it('从“计划复述 + 报告”混排消息里截取四章节报告，避免整条被当作草稿丢弃', async () => {
    const config = testConfig()
    const events: unknown[] = []
    const plan = '## 初始排查计划\n\n### 诊断起点\n- 故障现象：迁移失败\n\n### 云小服 初步推测\n- 可能原因：目标主机不可用\n- 验证目标：查看节点状态\n\n### 案例候选\n- 检索失败，待补'
    // 复刻线上形态：报告消息顶部附带“初始排查计划（首轮，供对照）”，随后才是四章节报告正文
    const mixedReport = [
      '# 虚拟机 X 迁移失败原因分析',
      '## 初始排查计划（首轮，供对照）',
      '### 诊断起点',
      '- 故障现象：迁移失败',
      '### 云小服 初步推测',
      '- 可能原因：目标主机不可用',
      '### 案例候选',
      '- 检索失败，待补',
      '## 一、当前原因判断',
      '目标主机侧不可用。',
      '## 二、下一步与风险',
      '检查目标主机网络。',
      '## 三、主要依据',
      '节点状态日志。',
      '## 四、验证过程',
      '已核对 clview。',
    ].join('\n\n')
    const agent = {
      status: 'idle',
      options: { provider: 'deepseek', model: 'deepseek-chat' },
      session: { events },
      ctx: { on: vi.fn(() => vi.fn()) },
      followup: vi.fn(() => {
        events.push({
          type: 'assistant/message',
          data: { message: { content: [
            { type: 'text', text: plan },
            { type: 'tool-call', name: 'support_inventory', arguments: '{}' },
          ] } },
        })
        events.push({
          type: 'assistant/message',
          data: { message: { content: [{ type: 'text', text: mixedReport }] } },
        })
        events.push({ type: 'turn/end', data: { reason: { kind: 'stop' } } })
      }),
      whenIdle: vi.fn(async () => undefined),
    }
    let live = false
    const ctx = {
      sessionPersistence: { list: vi.fn(async () => []) },
      agentDefaultModel: { currentSelection: vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' })) },
      agentPresets: { defaultId: 'standard', mount: vi.fn(async () => ({ id: 'standard' })) },
      llm: { resolveModelInfo: vi.fn(async () => ({ inputModalities: ['text'] })) },
      agents: {
        create: vi.fn(async () => {
          live = true
          return { agent, dispose: vi.fn(async () => { live = false }) }
        }),
        get: vi.fn(() => live ? agent : undefined),
      },
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never
    const manager = new ConversationManager(ctx, config, vi.fn(async () => undefined))
    await manager.initialize()

    const sendPlan = vi.fn(async (_plan: string) => undefined)
    const reply = await manager.process(
      textMessage('u-mixed', 'm-mixed'), downloadPort, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, sendPlan,
    )

    expect(sendPlan).toHaveBeenCalledOnce()
    expect(sendPlan.mock.calls[0]?.[0]).toContain('## 初始排查计划')
    expect(reply?.text).toContain('## 一、当前原因判断')
    expect(reply?.text).toContain('## 四、验证过程')
    expect(reply?.text).not.toContain('初始排查计划（首轮，供对照）')
    await manager.dispose()
  })

  it('defers ordinary supplemental questions to a later natural-language turn', async () => {
    const sendPrompt = vi.fn(async () => undefined)
    const sendCard = vi.fn(async () => undefined)
    const manager = new ConversationManager({} as never, testConfig(), vi.fn(async () => undefined))
    const askQuestion = (manager as unknown as {
      askQuestion(
        id: string,
        request: unknown,
        prompt: typeof sendPrompt,
        card: typeof sendCard,
      ): Promise<{ answers: Array<{ id: string; selected: string[] }> }>
    }).askQuestion.bind(manager)

    await expect(askQuestion('session-1', {
      questions: [{
        id: 'alarm_text',
        header: '告警口径',
        question: '请补充告警原文。',
        options: [{ label: '稍后补充' }],
      }],
    }, sendPrompt, sendCard)).resolves.toEqual({
      answers: [{ id: 'alarm_text', selected: [] }],
    })
    expect(sendPrompt).not.toHaveBeenCalled()
    expect(sendCard).not.toHaveBeenCalled()
  })

  it('restores the recorded agent preset before resuming a conversation', async () => {
    const config = testConfig()
    const message = textMessage('u2', 'm2')
    const id = `${sessionIdFor(config.accountId, message)}-n2`
    const events: unknown[] = []
    const agent = {
      status: 'idle',
      options: { provider: 'deepseek', model: 'deepseek-chat' },
      session: { events },
      ctx: { on: vi.fn(() => vi.fn()) },
      followup: vi.fn(() => {
        events.push({
          type: 'assistant/message',
          data: { message: { content: [{ type: 'text', text: 'Resumed reply' }] } },
        })
        events.push({ type: 'turn/end', data: { reason: { kind: 'stop' } } })
      }),
      whenIdle: vi.fn(async () => undefined),
    }
    const dispose = vi.fn(async () => undefined)
    const mount = vi.fn(async () => ({ id: 'standard' }))
    const section = vi.fn(() => vi.fn())
    const register = vi.fn(() => vi.fn())
    const resume = vi.fn(async (options: { setup?: (ctx: never) => Promise<void> }) => {
      await options.setup?.({ systemPrompt: { section }, tools: { register } } as never)
      return { agent, dispose }
    })
    const inspect = vi.fn(async () => ({
      meta: { version: 0, id, createdAt: 1, cwd: config.cwd, agentPreset: 'minimal' },
      events: [{
        type: 'agent-preset/selected',
        seq: 0,
        time: 2,
        data: { agentPreset: 'standard' },
      }],
    }))
    const ctx = {
      sessionPersistence: { list: vi.fn(async () => [{ id }]), inspect },
      agentDefaultModel: { currentSelection: vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' })) },
      agentPresets: { defaultId: 'standard', mount },
      llm: { resolveModelInfo: vi.fn(async () => ({ inputModalities: ['text'] })) },
      agents: { resume, get: vi.fn() },
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never
    const manager = new ConversationManager(ctx, config, vi.fn(async () => undefined))
    await manager.initialize()

    await expect(manager.process(message, downloadPort)).resolves.toEqual({ text: 'Resumed reply', images: [] })

    expect(inspect).toHaveBeenCalledWith(id)
    expect(resume).toHaveBeenCalledWith(expect.objectContaining({ setup: expect.any(Function) }))
    expect(mount).toHaveBeenCalledWith(expect.anything(), 'standard')
    expect(section).toHaveBeenCalledWith(expect.objectContaining({ name: 'channel:wecom', order: 190 }))
    await manager.dispose()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('keeps one shared workspace while permanently binding each group session to one log directory', async () => {
    const config = testConfig({ cwd: '/logs/workspace' })
    const first = groupMessage('group-a', 'm-task', 'analyze the VM')
    const baseId = sessionIdFor(config.accountId, first)
    const taskA: GroupTaskBinding = {
      relativeDirectory: 'Q2026010100001',
      absoluteDirectory: '/logs/workspace/Q2026010100001',
      responsiblePerson: '张三',
      responsibleGroup: 'HCI 二组',
      question: 'Nacos 服务器迁移失败',
    }
    const taskB: GroupTaskBinding = {
      relativeDirectory: 'Q2026010100002',
      absoluteDirectory: '/logs/workspace/Q2026010100002',
    }
    const live = new Map<string, object>()
    const created: Array<{ id: string; meta: Record<string, unknown> }> = []
    const prompts: string[] = []
    const create = vi.fn(async (options: {
      sessionId: string
      meta: Record<string, unknown>
      setup?: (ctx: never) => Promise<void>
    }) => {
      const id = String(options.sessionId)
      let promptText: (() => string) | undefined
      const events: unknown[] = []
      const agent = {
        status: 'idle',
        options: { provider: 'deepseek', model: 'deepseek-chat' },
        session: { events },
        ctx: { on: vi.fn(() => vi.fn()) },
        followup: vi.fn(() => {
          prompts.push(promptText?.() ?? '')
          events.push({
            type: 'assistant/message',
            data: { message: { content: [{ type: 'text', text: `reply from ${id}` }] } },
          })
          events.push({ type: 'turn/end', data: { reason: { kind: 'stop' } } })
        }),
        whenIdle: vi.fn(async () => undefined),
      }
      await options.setup?.({
        systemPrompt: {
          section: vi.fn((section: { text: string | (() => string) }) => {
            if (typeof section.text === 'function') promptText = section.text
            return vi.fn()
          }),
        },
        tools: { register: vi.fn(() => vi.fn()) },
      } as never)
      created.push({ id, meta: options.meta })
      live.set(id, agent)
      return {
        agent,
        dispose: vi.fn(async () => { live.delete(id) }),
      }
    })
    const attachSession = vi.fn(async () => undefined)
    const createWorkspace = vi.fn(async () => ({
      path: config.cwd,
      sessionIds: [],
      attachSession,
    }))
    const ctx = {
      sessionPersistence: { list: vi.fn(async () => []) },
      workspaceRegistry: { create: createWorkspace },
      get: (key: string) => key === 'hciCaseCore'
        ? { getDiagnosisState: () => ({ status: 'delivered', text: '## 初始排查计划\n### 诊断起点\n### 云小服 初步推测\n可能原因与验证目标\n### 案例候选' }), saveDiagnosisState: () => undefined }
        : undefined,
      agentDefaultModel: { currentSelection: vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' })) },
      agentPresets: { defaultId: 'standard', mount: vi.fn(async () => ({ id: 'standard' })) },
      llm: { resolveModelInfo: vi.fn(async () => ({ inputModalities: ['text'] })) },
      agents: { create, get: vi.fn((id: unknown) => live.get(String(id)) as never) },
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never
    const manager = new ConversationManager(ctx, config, vi.fn(async () => undefined))
    const ready = vi.fn(async () => undefined)
    const started = vi.fn(async () => undefined)
    await manager.initialize()

    await expect(manager.process(first, downloadPort, undefined, taskA, ready, started)).resolves.toEqual({
      text: `reply from ${baseId}`,
      images: [],
    })
    await expect(manager.process(groupMessage('group-a', 'm-followup', 'continue'), downloadPort)).resolves.toEqual({
      text: `reply from ${baseId}`,
      images: [],
    })
    await expect(manager.process(groupMessage('group-a', 'm-switch'), downloadPort, undefined, taskB))
      .rejects.toThrow('不能切换')

    expect(created).toEqual([{
      id: baseId,
      meta: {
        cwd: '/logs/workspace',
        agentPreset: 'standard',
      },
    }])
    expect(prompts).toHaveLength(2)
    expect(prompts[0]).toContain('/logs/workspace/Q2026010100001')
    expect(prompts[1]).toContain('Q2026010100001')
    expect(ready).toHaveBeenCalledExactlyOnceWith(baseId)
    expect(started).toHaveBeenCalledOnce()
    expect(createWorkspace).toHaveBeenCalledWith(config.cwd)
    expect(attachSession).toHaveBeenCalledWith(baseId)
    await manager.dispose()
  })

  it('borrows a live Web agent and excludes its earlier output from the WeCom reply', async () => {
    const config = testConfig()
    const message = textMessage('u-live', 'm-live', 'WeCom follow-up')
    const id = sessionIdFor(config.accountId, message)
    const events: unknown[] = []
    const disposeInstructions = vi.fn()
    const disposeTool = vi.fn()
    const section = vi.fn(() => disposeInstructions)
    const register = vi.fn(() => disposeTool)
    let idleCalls = 0
    const agent = {
      id,
      status: 'idle',
      options: { provider: 'deepseek', model: 'deepseek-chat' },
      session: { events },
      ctx: { on: vi.fn(() => vi.fn()), systemPrompt: { section }, tools: { register } },
      followup: vi.fn(() => {
        events.push({
          type: 'assistant/message',
          data: { message: { content: [{ type: 'text', text: 'WeCom reply' }] } },
        })
        events.push({ type: 'turn/end', data: { reason: { kind: 'stop' } } })
      }),
      whenIdle: vi.fn(async () => {
        idleCalls += 1
        if (idleCalls === 1) {
          events.push({
            type: 'assistant/message',
            data: { message: { content: [{ type: 'text', text: 'Earlier Web reply' }] } },
          })
          events.push({ type: 'turn/end', data: { reason: { kind: 'stop' } } })
        }
      }),
    }
    const inspect = vi.fn()
    const resume = vi.fn()
    const create = vi.fn()
    const ctx = {
      sessionPersistence: { list: vi.fn(async () => [{ id }]), inspect },
      agentDefaultModel: { currentSelection: vi.fn() },
      agentPresets: { defaultId: 'standard', mount: vi.fn() },
      llm: { resolveModelInfo: vi.fn(async () => ({ inputModalities: ['text'] })) },
      agents: { get: vi.fn(() => agent), resume, create },
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never
    const manager = new ConversationManager(ctx, config, vi.fn(async () => undefined))
    await manager.initialize()

    await expect(manager.process(message, downloadPort)).resolves.toEqual({ text: 'WeCom reply', images: [] })

    expect(section).toHaveBeenCalledWith(expect.objectContaining({ name: 'channel:wecom', order: 190 }))
    expect(inspect).not.toHaveBeenCalled()
    expect(resume).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    expect(agent.whenIdle).toHaveBeenCalledTimes(2)
    await manager.dispose()
    expect(disposeTool).toHaveBeenCalledOnce()
    expect(disposeInstructions).toHaveBeenCalledOnce()
  })

  it('registers wecom_send_file and uploads only during the active WeCom turn', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'wecom-outbound-test-'))
    await writeFile(join(workspace, 'README.md'), 'test README')
    onTestFinished(() => rm(workspace, { recursive: true, force: true }))
    const config = testConfig({ cwd: workspace })
    let fileTool: ToolDefinition | undefined
    let runningUpload: Promise<unknown> | undefined
    const events: unknown[] = []
    const sendFile = vi.fn(async () => undefined)
    const agent = {
      status: 'idle',
      options: { provider: 'deepseek', model: 'deepseek-chat' },
      session: { events },
      ctx: { on: vi.fn(() => vi.fn()) },
      followup: vi.fn(() => {
        if (fileTool === undefined) throw new Error('wecom_send_file was not registered')
        runningUpload = fileTool.execute(
          { path: 'README.md' },
          { signal: new AbortController().signal } as never,
        )
        events.push({
          type: 'assistant/message',
          data: { message: { content: [{ type: 'text', text: '文件已发送。' }] } },
        })
        events.push({ type: 'turn/end', data: { reason: { kind: 'stop' } } })
      }),
      whenIdle: vi.fn(async () => runningUpload),
    }
    const register = vi.fn((definition: ToolDefinition) => {
      fileTool = definition
      return vi.fn()
    })
    const ctx = {
      sessionPersistence: { list: vi.fn(async () => []) },
      agentDefaultModel: { currentSelection: vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' })) },
      agentPresets: { defaultId: 'standard', mount: vi.fn(async () => ({ id: 'standard' })) },
      llm: { resolveModelInfo: vi.fn(async () => ({ inputModalities: ['text'] })) },
      agents: {
        create: vi.fn(async (options: { setup?: (ctx: never) => Promise<void> }) => {
          await options.setup?.({
            systemPrompt: { section: vi.fn(() => vi.fn()) },
            tools: { register },
          } as never)
          return { agent, dispose: vi.fn(async () => undefined) }
        }),
        get: vi.fn(),
      },
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never
    const manager = new ConversationManager(ctx, config, sendFile)
    await manager.initialize()

    await expect(manager.process(textMessage('u3', 'm3', '把 README.md 发给我'), downloadPort))
      .resolves.toEqual({ text: '文件已发送。', images: [] })

    expect(register).toHaveBeenCalledWith(expect.objectContaining({ name: 'wecom_send_file' }))
    expect(sendFile).toHaveBeenCalledWith('u3', expect.objectContaining({
      name: 'README.md',
      bytes: expect.any(Number),
    }))
    if (fileTool === undefined) throw new Error('wecom_send_file was not registered')
    await expect(fileTool.execute(
      { path: 'README.md' },
      { signal: new AbortController().signal } as never,
    )).rejects.toThrow('no active WeCom turn')
    await manager.dispose()
  })

  it('rotates /new to a durable fresh session and retains the old session', async () => {
    const config = testConfig()
    const message = textMessage('u-new', 'm-before')
    const baseId = sessionIdFor(config.accountId, message)
    const live = new Map<string, object>()
    const disposed: string[] = []
    const create = vi.fn(async (options: {
      sessionId: string
      setup?: (ctx: never) => Promise<void>
    }) => {
      const id = String(options.sessionId)
      const events: unknown[] = []
      const agent = {
        status: 'idle',
        options: { provider: 'deepseek', model: 'deepseek-chat' },
        session: { events },
        ctx: { on: vi.fn(() => vi.fn()) },
        followup: vi.fn(() => {
          events.push({
            type: 'assistant/message',
            data: { message: { content: [{ type: 'text', text: `reply from ${id}` }] } },
          })
          events.push({ type: 'turn/end', data: { reason: { kind: 'stop' } } })
        }),
        whenIdle: vi.fn(async () => undefined),
      }
      await options.setup?.({
        systemPrompt: { section: vi.fn(() => vi.fn()) },
        tools: { register: vi.fn(() => vi.fn()) },
      } as never)
      live.set(id, agent)
      return {
        agent,
        dispose: vi.fn(async () => {
          live.delete(id)
          disposed.push(id)
        }),
      }
    })
    const ctx = {
      sessionPersistence: { list: vi.fn(async () => []) },
      agentDefaultModel: { currentSelection: vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' })) },
      agentPresets: { defaultId: 'standard', mount: vi.fn(async () => ({ id: 'standard' })) },
      llm: { resolveModelInfo: vi.fn(async () => ({ inputModalities: ['text'] })) },
      agents: {
        create,
        get: vi.fn((id: unknown) => live.get(String(id)) as never),
      },
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never
    const manager = new ConversationManager(ctx, config, vi.fn(async () => undefined))
    await manager.initialize()

    await expect(manager.process(message, downloadPort)).resolves.toEqual({
      text: `reply from ${baseId}`,
      images: [],
    })
    await manager.reset(textMessage('u-new', 'm-new', '/new'))
    await expect(manager.process(textMessage('u-new', 'm-after'), downloadPort)).resolves.toEqual({
      text: `reply from ${baseId}-n1`,
      images: [],
    })

    expect(create.mock.calls.map(([options]) => String(options.sessionId))).toEqual([baseId, `${baseId}-n1`])
    expect(disposed).toEqual([baseId])
    await manager.dispose()
  })

  it('defers a long analysis and delivers its result after the foreground timeout', async () => {
    const config = testConfig({ responseTimeoutMs: 5 })
    const events: unknown[] = []
    const completion = Promise.withResolvers<void>()
    let sessionEvent: ((session: unknown, event: unknown) => void) | undefined
    let idleCalls = 0
    const agent = {
      status: 'idle',
      options: { provider: 'deepseek', model: 'deepseek-chat' },
      session: { events },
      ctx: { on: vi.fn(() => vi.fn()) },
      followup: vi.fn(() => {
        sessionEvent?.(agent.session, {
          type: 'assistant/chunk',
          data: { chunk: { type: 'text-delta', text: 'partial result' } },
        })
      }),
      whenIdle: vi.fn(() => {
        idleCalls += 1
        return idleCalls === 1 ? Promise.resolve() : completion.promise
      }),
    }
    let live = false
    const ctx = {
      on: vi.fn((event: string, handler: (session: unknown, value: unknown) => void) => {
        if (event === 'session/event') sessionEvent = handler
        return vi.fn()
      }),
      sessionPersistence: { list: vi.fn(async () => []) },
      agentDefaultModel: { currentSelection: vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' })) },
      agentPresets: { defaultId: 'standard', mount: vi.fn(async () => ({ id: 'standard' })) },
      llm: { resolveModelInfo: vi.fn(async () => ({ inputModalities: ['text'] })) },
      agents: {
        create: vi.fn(async () => {
          live = true
          return { agent, dispose: vi.fn(async () => { live = false }) }
        }),
        get: vi.fn(() => live ? agent : undefined),
      },
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never
    const manager = new ConversationManager(ctx, config, vi.fn(async () => undefined))
    const deferred = vi.fn(async () => undefined)
    const progress = vi.fn()
    const notifyDeferred = vi.fn(async () => undefined)
    await manager.initialize()

    await expect(manager.process(
      textMessage('slow-user', 'slow-message'),
      downloadPort,
      undefined,
      undefined,
      undefined,
      vi.fn(async () => undefined),
      deferred,
      progress,
      notifyDeferred,
    )).resolves.toBeUndefined()
    expect(progress).toHaveBeenCalledWith('partial result')
    expect(notifyDeferred).toHaveBeenCalledOnce()

    events.push({
      type: 'assistant/message',
      data: { message: { content: [{ type: 'text', text: 'Long analysis complete' }] } },
    })
    events.push({ type: 'turn/end', data: { reason: { kind: 'stop' } } })
    completion.resolve()
    await vi.waitFor(() => {
      expect(deferred).toHaveBeenCalledWith({ text: 'Long analysis complete', images: [] })
    })
    await manager.dispose()
  })

  it('把 EVTX/ETL/ProcMon 分析成功结果视为正式取证', () => {
    for (const tool of ['support_evtx_analyze', 'support_etl_analyze', 'support_procmon_analyze']) {
      expect(hasSuccessfulFormalEvidence([
        { type: 'tool/call', data: { callId: 'c1', name: `mcp__hci_weknora__${tool}` } },
        { type: 'tool/result', data: { message: { isError: false, toolCallId: 'c1' } } },
      ] as never)).toBe(true)
    }
    expect(hasSuccessfulFormalEvidence([
      { type: 'tool/call', data: { callId: 'c2', name: 'mcp__hci_weknora__support_evtx_analyze' } },
      { type: 'tool/result', data: { message: { isError: true, toolCallId: 'c2' } } },
    ] as never)).toBe(false)
  })
})
