import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { serializeConversationEvent } from '../src/conversation-serialize.js'
import {
  countEvents, dialogTurns, eventKind, eventLabel, formatArguments, groupByTurn, isLifecycle,
  matchesFilter, previewText, type ConversationEventRow,
} from '../src/client/conversation-model.js'
import { renderMarkdown } from '../src/client/markdown.js'

const event = (overrides: Partial<ConversationEventRow> & { type: string }): ConversationEventRow => ({
  blocks: [], ...overrides,
})

describe('serializeConversationEvent', () => {
  it('tool/call 即使没有 message.content 也保留工具名与参数', () => {
    const value = serializeConversationEvent({
      type: 'tool/call', time: 100,
      data: { turn: 1, step: 2, callId: 'call-1', name: 'support_read', arguments: '{"path":"a.log"}' },
    }) as { blocks: Array<{ type: string; name?: string; arguments?: string }>; callId?: string }
    expect(value.blocks).toHaveLength(1)
    expect(value.blocks[0]).toMatchObject({ type: 'tool-call', name: 'support_read', arguments: '{"path":"a.log"}' })
    expect(value.callId).toBe('call-1')
  })

  it('已有 tool-call block 时不重复追加', () => {
    const value = serializeConversationEvent({
      type: 'tool/call', time: 100,
      data: { name: 'read', arguments: '{}', message: { content: [{ type: 'tool-call', name: 'read', arguments: '{}' }] } },
    }) as { blocks: Array<{ type: string }> }
    expect(value.blocks.filter(block => block.type === 'tool-call')).toHaveLength(1)
  })

  it('tool/result 的 isError 来自 message.isError 或 data.error', () => {
    const fromMessage = serializeConversationEvent({
      type: 'tool/result', time: 100,
      data: { message: { isError: true, toolCallId: 'call-1', content: [{ type: 'text', text: '失败' }] } },
    }) as { isError: boolean; callId?: string }
    expect(fromMessage.isError).toBe(true)
    expect(fromMessage.callId).toBe('call-1')
    const fromError = serializeConversationEvent({
      type: 'tool/result', time: 100,
      data: { error: { name: 'ToolError', code: 'ENOENT', reason: '文件不存在' }, message: { toolCallId: 'call-2' } },
    }) as { isError: boolean; errorReason?: string }
    expect(fromError.isError).toBe(true)
    expect(fromError.errorReason).toBe('文件不存在')
  })

  it('长文本被截断到安全上限', () => {
    const value = serializeConversationEvent({
      type: 'system/message', time: 100,
      data: { message: { content: [{ type: 'text', text: 'x'.repeat(20000) }] } },
    }) as { blocks: Array<{ text?: string }> }
    expect(value.blocks[0]!.text).toHaveLength(12000)
  })
})

describe('会话事件展示模型', () => {
  it('错误优先于原始类型归类，工具结果与调用同属工具', () => {
    expect(eventKind(event({ type: 'tool/result', isError: true }))).toBe('error')
    expect(eventKind(event({ type: 'tool/call' }))).toBe('tool')
    expect(eventKind(event({ type: 'tool/result' }))).toBe('tool')
    expect(eventKind(event({ type: 'user/message' }))).toBe('user')
    expect(eventKind(event({ type: 'assistant/message' }))).toBe('assistant')
  })

  it('生命周期噪声被识别，step/start 与 step/end 默认折叠', () => {
    for (const type of ['step/start', 'step/end', 'permission/preset', 'sandbox/mode', 'compaction/prune', 'request/header']) {
      expect(isLifecycle(event({ type }))).toBe(true)
    }
    expect(isLifecycle(event({ type: 'user/message' }))).toBe(false)
    expect(isLifecycle(event({ type: 'system/message' }))).toBe(false)
  })

  it('label 区分思考、工具错误与本轮结束原因', () => {
    expect(eventLabel(event({ type: 'assistant/message', blocks: [{ type: 'reasoning', text: '想' }] }))).toBe('思考与回复')
    expect(eventLabel(event({ type: 'assistant/message' }))).toBe('模型回复')
    expect(eventLabel(event({ type: 'tool/result', isError: true }))).toBe('工具错误')
    expect(eventLabel(event({ type: 'turn/end', reason: 'completed' }))).toBe('本轮结束：completed')
  })

  it('筛选与搜索命中工具名和参数', () => {
    const call = event({ type: 'tool/call', blocks: [{ type: 'tool-call', name: 'support_read', arguments: '{"path":"kernel.log"}' }] })
    const user = event({ type: 'user/message', blocks: [{ type: 'text', text: '主机离线' }] })
    expect(matchesFilter(call, 'tool', '')).toBe(true)
    expect(matchesFilter(call, 'user', '')).toBe(false)
    expect(matchesFilter(call, 'all', 'kernel.log')).toBe(true)
    expect(matchesFilter(user, 'all', 'KERNEL')).toBe(false)
    expect(matchesFilter(user, 'all', '离线')).toBe(true)
  })

  it('长文本预览保留原文前段并标记截断', () => {
    const short = previewText('abc', 10)
    expect(short).toEqual({ text: 'abc', truncated: false, fullLength: 3 })
    const long = previewText('0123456789', 5)
    expect(long).toEqual({ text: '01234', truncated: true, fullLength: 10 })
    expect(previewText(undefined, 5)).toEqual({ text: '', truncated: false, fullLength: 0 })
  })

  it('工具参数格式化 JSON，非 JSON 保持原文', () => {
    expect(formatArguments('{"b":2,"a":1}')).toBe('{\n  "b": 2,\n  "a": 1\n}')
    expect(formatArguments('raw text')).toBe('raw text')
    expect(formatArguments(undefined)).toBe('')
  })

  it('按轮次连续分组，无 turn 的事件归入前一组', () => {
    const list = [
      event({ type: 'user/message', blocks: [{ type: 'text', text: 'a' }] }),
      event({ type: 'user/message', turn: 1, blocks: [{ type: 'text', text: 'b' }] }),
      event({ type: 'assistant/message', turn: 1, blocks: [{ type: 'text', text: 'c' }] }),
      event({ type: 'user/message', turn: 2, blocks: [{ type: 'text', text: 'd' }] }),
    ]
    const groups = groupByTurn(list)
    expect(groups).toHaveLength(3)
    expect(groups[0]!.turn).toBeUndefined()
    expect(groups[0]!.events).toHaveLength(1)
    expect(groups[1]!.turn).toBe(1)
    expect(groups[1]!.events).toHaveLength(2)
    expect(groups[2]!.turn).toBe(2)
  })

  it('计数把错误从工具中单列', () => {
    const counts = countEvents([
      event({ type: 'user/message' }),
      event({ type: 'assistant/message' }),
      event({ type: 'tool/call' }),
      event({ type: 'tool/result', isError: true }),
      event({ type: 'step/start' }),
    ])
    expect(counts).toEqual({ all: 5, user: 1, assistant: 1, tool: 1, error: 1 })
  })
})

describe('dialogTurns 企微交互抽取', () => {
  const envelope = '[WeCom group message from WeCom user abc]\n[WeCom log task directory: "Q1"; absolute path: "/data/tickets/Q1"]\n'
  it('只保留真实企微用户消息，剥掉 envelope 行', () => {
    const turns = dialogTurns([
      event({ type: 'user/message', time: 1, blocks: [{ type: 'text', text: envelope + '主机离线，请检查\n@云小服' }] }),
      event({ type: 'user/message', time: 2, blocks: [{ type: 'text', text: '<system-reminder>\ninject\n</system-reminder>' }] }),
      event({ type: 'user/message', time: 3, blocks: [{ type: 'text', text: 'Time sampled while preparing turn 1' }] }),
    ])
    expect(turns).toHaveLength(1)
    expect(turns[0]).toMatchObject({ role: 'user', time: 1 })
    expect(turns[0]!.text).toBe('主机离线，请检查\n@云小服')
  })

  it('模型回复排除含工具调用的事件，思考+回复取正文', () => {
    const turns = dialogTurns([
      event({ type: 'assistant/message', time: 4, blocks: [
        { type: 'text', text: '让我检查一下' }, { type: 'tool-call', name: 'read', arguments: '{}' },
      ] }),
      event({ type: 'assistant/message', time: 5, blocks: [
        { type: 'reasoning', text: '内部思考' }, { type: 'text', text: '## 结论\n\n已确认。' },
      ] }),
    ])
    expect(turns).toHaveLength(1)
    expect(turns[0]).toMatchObject({ role: 'assistant', time: 5 })
    expect(turns[0]!.text).toBe('## 结论\n\n已确认。')
  })

  it('保持用户与回复的原始顺序', () => {
    const turns = dialogTurns([
      event({ type: 'user/message', time: 1, blocks: [{ type: 'text', text: envelope + '问题一' }] }),
      event({ type: 'assistant/message', time: 2, blocks: [{ type: 'text', text: '回复一' }] }),
      event({ type: 'user/message', time: 3, blocks: [{ type: 'text', text: envelope + '问题二' }] }),
      event({ type: 'assistant/message', time: 4, blocks: [{ type: 'text', text: '回复二' }] }),
    ])
    expect(turns.map(turn => turn.role + ':' + turn.text)).toEqual(['user:问题一', 'assistant:回复一', 'user:问题二', 'assistant:回复二'])
  })
})

describe('renderMarkdown', () => {
  const colors = { line: '#e7ebf2', ink: '#172033', muted: '#738096', blue: '#3767e8' }
  // React 元素树里按 type 收集，验证关键语法都渲染成了对应标签
  const typesOf = (node: unknown, acc: string[] = []): string[] => {
    if (Array.isArray(node)) { node.forEach(child => typesOf(child, acc)); return acc }
    if (node && typeof node === 'object' && 'type' in node) {
      const element = node as { type: unknown; props?: { children?: unknown } }
      if (typeof element.type === 'string') acc.push(element.type)
      if (element.props) typesOf(element.props.children, acc)
    }
    return acc
  }
  it('渲染标题、加粗、行内代码与代码块', () => {
    const tree = renderMarkdown('## 一、结论\n\n**已确认** `*.*.*.54#IP0001`\n\n```\nup 652 days\n```', colors)
    const types = typesOf(tree)
    expect(types).toContain('h2')
    expect(types).toContain('strong')
    expect(types).toContain('code')
    expect(types).toContain('pre')
  })

  it('渲染无序列表与表格', () => {
    const tree = renderMarkdown('- **已确认**：采样中断\n- 未确认：供电\n\n| 项 | 值 |\n| --- | --- |\n| uptime | 652 |', colors)
    const types = typesOf(tree)
    expect(types).toContain('ul')
    expect(types).toContain('li')
    expect(types).toContain('table')
    expect(types).toContain('th')
    expect(types).toContain('td')
  })

  it('渲染链接与引用', () => {
    const tree = renderMarkdown('> 原文链接\n\n[案例](https://example.com/a)', colors)
    const types = typesOf(tree)
    expect(types).toContain('blockquote')
    expect(types).toContain('a')
  })

  it('空文本返回可渲染的空树', () => {
    expect(createElement('div', null, renderMarkdown(undefined, colors))).toBeTruthy()
  })
})
