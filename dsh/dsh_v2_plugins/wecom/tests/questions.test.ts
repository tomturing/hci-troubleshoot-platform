import { describe, expect, it, vi } from 'vitest'
import {
  buildQuestionCard,
  formatQuestionPrompt,
  parseQuestionCommand,
  WeComQuestionRegistry,
} from '../src/questions.js'

const QUESTIONS = [{
  id: 'scope',
  header: '确认范围',
  question: '具体想看哪个范围？',
  options: [
    { label: '只看共享工作区', description: '仅公共 workspace' },
    { label: '看指定路径' },
  ],
}]

describe('WeCom user questions', () => {
  it('parses staged and shorthand commands', () => {
    expect(parseQuestionCommand('/select 123456 1 2')).toEqual({
      kind: 'select', code: '123456', question: 1, options: [2],
    })
    expect(parseQuestionCommand('/custom 123456 1 /tmp/logs')).toEqual({
      kind: 'custom', code: '123456', question: 1, text: '/tmp/logs',
    })
    expect(parseQuestionCommand('/skip 123456')).toEqual({ kind: 'skip', code: '123456' })
    expect(parseQuestionCommand('/submit 123456 2 /tmp/logs')).toEqual({
      kind: 'submit', code: '123456', option: 2, custom: '/tmp/logs',
    })
    expect(parseQuestionCommand('/submit nope')).toBe('invalid')
  })

  it('renders choices and submits a selected answer', async () => {
    const registry = new WeComQuestionRegistry()
    let prompt = ''
    const pending = registry.request('group-a', { questions: QUESTIONS } as never, async text => { prompt = text })
    const code = prompt.match(/\/submit ([0-9]{6})/u)?.[1]
    if (code === undefined) throw new Error('question code missing')
    expect(prompt).toContain('[确认范围]')
    expect(prompt).toContain('1) 只看共享工作区')
    expect(registry.apply('group-a', { kind: 'select', code, question: 1, options: [2] }).accepted).toBe(true)
    expect(registry.apply('group-b', { kind: 'submit', code }).accepted).toBe(false)
    expect(registry.apply('group-a', { kind: 'submit', code })).toMatchObject({ accepted: true })
    await expect(pending).resolves.toEqual({ answers: [{ id: 'scope', selected: ['看指定路径'] }] })
  })

  it('supports skipping and cancellation', async () => {
    const registry = new WeComQuestionRegistry()
    let prompt = ''
    const pending = registry.request('group-a', { questions: QUESTIONS } as never, async text => { prompt = text })
    const code = prompt.match(/\/submit ([0-9]{6})/u)?.[1] as string
    expect(registry.apply('group-a', { kind: 'skip', code }).accepted).toBe(true)
    registry.apply('group-a', { kind: 'submit', code })
    await expect(pending).resolves.toEqual({ answers: [{ id: 'scope', selected: [] }] })

    const cancelled = registry.request('group-b', { questions: QUESTIONS } as never, vi.fn(async () => undefined))
    expect(registry.cancelConversation('group-b')).toBe(true)
    await expect(cancelled).rejects.toThrow('cancelled')
  })

  it('formats the documented prompt', () => {
    expect(formatQuestionPrompt(QUESTIONS, '123456')).toContain('/skip 123456')
  })

  it('supports multi-select, free text, and multi-question batches', async () => {
    const registry = new WeComQuestionRegistry()
    const questions = [
      { id: 'signals', question: '选择信号', multiSelect: true, options: [{ label: 'CPU' }, { label: 'IO' }] },
      { id: 'note', question: '补充说明' },
    ]
    let prompt = ''
    const pending = registry.request('group-a', { questions } as never, async text => { prompt = text })
    const code = prompt.match(/\/submit ([0-9]{6})/u)?.[1] as string
    expect(registry.apply('group-a', { kind: 'select', code, question: 1, options: [1, 2] }).accepted).toBe(true)
    expect(registry.apply('group-a', { kind: 'custom', code, question: 2, text: '关注晚高峰' }).accepted).toBe(true)
    registry.apply('group-a', { kind: 'submit', code })
    await expect(pending).resolves.toEqual({ answers: [
      { id: 'signals', selected: ['CPU', 'IO'] },
      { id: 'note', selected: [], custom: '关注晚高峰' },
    ] })
  })

  it('keeps plan reviews and permission decisions fixed-choice', async () => {
    const registry = new WeComQuestionRegistry()
    const questions = [{
      id: 'review', question: '是否批准？',
      options: [{ label: '批准' }, { label: '拒绝' }],
      intent: { kind: 'plan-review', approve: '批准' },
    }]
    let prompt = ''
    const pending = registry.request('group-a', { questions } as never, async text => { prompt = text })
    const code = prompt.match(/\/submit ([0-9]{6})/u)?.[1] as string
    expect(prompt).toContain('[计划审核]')
    expect(registry.apply('group-a', { kind: 'custom', code, question: 1, text: '随便' }).accepted).toBe(false)
    expect(registry.apply('group-a', { kind: 'skip', code }).accepted).toBe(false)
    expect(registry.apply('group-a', { kind: 'submit', code, option: 1 }).accepted).toBe(true)
    await expect(pending).resolves.toEqual({ answers: [{ id: 'review', selected: ['批准'] }] })
  })

  it('accepts a continued answer after the timed foreground wait aborts', async () => {
    const registry = new WeComQuestionRegistry()
    const controller = new AbortController()
    const lateSubmit = vi.fn(() => true)
    let prompt = ''
    const pending = registry.request('group-a', {
      questions: QUESTIONS,
      signal: controller.signal,
      wait: { callId: 'call-question', timed: true },
      agent: {},
    } as never, async text => { prompt = text }, lateSubmit)
    const code = prompt.match(/\/submit ([0-9]{6})/u)?.[1] as string
    const rejected = expect(pending).rejects.toThrow('timed out')
    controller.abort(new Error('timed out'))
    await rejected
    const result = registry.apply('group-a', { kind: 'submit', code, option: 1 })
    expect(result).toMatchObject({ accepted: true })
    expect(result.message).toContain('迟到答案')
    expect(lateSubmit).toHaveBeenCalledWith({ answers: [{ id: 'scope', selected: ['只看共享工作区'] }] })
  })

  it('renders and submits a native single-choice card', async () => {
    const registry = new WeComQuestionRegistry()
    let card: ReturnType<typeof buildQuestionCard>
    const pending = registry.request(
      'group-a',
      { questions: QUESTIONS } as never,
      vi.fn(async () => undefined),
      undefined,
      async value => { card = value },
    )
    expect(card).toMatchObject({
      card_type: 'vote_interaction',
      checkbox: { question_key: 'q1', mode: 0 },
      submit_button: { key: 'submit' },
    })
    const taskId = card?.task_id as string
    expect(registry.applyCard('missing-task', 'submit', [])).toMatchObject({ accepted: false })
    expect(registry.applyCard(taskId, 'submit', [
      { questionKey: 'q1', optionIds: ['o2'] },
    ])).toMatchObject({ accepted: true })
    await expect(pending).resolves.toEqual({ answers: [{ id: 'scope', selected: ['看指定路径'] }] })
  })

  it('renders fixed decisions as buttons and multiple questions as selectors', async () => {
    expect(buildQuestionCard([{
      id: 'review', question: '是否批准？',
      options: [{ label: '批准' }, { label: '拒绝' }],
      intent: { kind: 'plan-review', approve: '批准' },
    }], 'task-plan')).toMatchObject({
      card_type: 'button_interaction',
      button_list: [{ key: 'option_1' }, { key: 'option_2' }],
    })
    expect(buildQuestionCard([
      { id: 'scope', question: '范围', options: [{ label: '当前目录' }, { label: '工作区' }] },
      { id: 'level', question: '级别', options: [{ label: '摘要' }, { label: '详细' }] },
    ], 'task-multiple')).toMatchObject({
      card_type: 'multiple_interaction',
      select_list: [{ question_key: 'q1' }, { question_key: 'q2' }],
    })
  })

  it('renders a card for mixed choice and free-text questions', () => {
    expect(buildQuestionCard([
      { id: 'source', header: '确认日志来源', question: '选择日志来源', options: [{ label: '放入本次案件目录' }, { label: '使用现有采集包' }, { label: '先不给日志' }] },
      { id: 'details', header: '补充信息', question: '请补充迁移时间、虚拟机名称或 IP、迁移类型和报错原文' },
    ], '429758')).toMatchObject({
      card_type: 'multiple_interaction',
      select_list: [{ question_key: 'q1' }],
      sub_title_text: expect.stringContaining('/custom 429758 2'),
      submit_button: { key: 'submit' },
    })
  })
})
