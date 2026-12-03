import { describe, expect, it } from 'vitest'
import { installOrdinaryPlanGuard, ordinaryPlanGuardReason, ordinaryVisiblePlanReady } from '../src/plan-guard.js'

function agent(assistant = '') {
  return { session: { header: {}, snapshotEvents: () => [
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '[WeCom log task directory: "Q1"; absolute path: "/data/Q1"]\n迁移失败，查原因' }] } },
    ...(assistant ? [{ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: assistant }] } } }] : []),
  ] } }
}

describe('ordinary visible diagnosis plan gate', () => {
  it('mounts efficiency guidance with the legacy system prompt API', () => {
    let created: ((value: unknown) => void) | undefined
    const sections: Array<{ name: string; text: string }> = []
    installOrdinaryPlanGuard({
      on: (_name: string, handler: typeof created) => { created = handler },
      tools: { guard: () => undefined },
    } as never)
    created?.({ agent: { ctx: { systemPrompt: { section: (section: { name: string; text: string }) => sections.push(section) } } } })
    expect(sections[0]?.name).toBe('ordinary:investigation-efficiency')
    expect(sections[0]?.text).toContain('核实终态')
  })

  it('blocks evidence tools before a visible Harness plan', () => {
    expect(ordinaryVisiblePlanReady(agent())).toEqual({ required: true, ready: false })
    expect(ordinaryPlanGuardReason({ name: 'bash', agent: agent() })).toContain('初始排查计划')
  })

  it('accepts a visible diagnosis-start plus Harness plan in the current turn', () => {
    const current = agent('## 初始排查计划\n### 诊断起点\n- 故障现象：迁移失败\n- 诊断对象：主机 A\n### Harness 初步推测\n| 可能原因 | 验证目标与区分判据 |\n|---|---|\n| 网络 | 验证目标：读取连接错误 |')
    expect(ordinaryVisiblePlanReady(current)).toEqual({ required: true, ready: true })
    expect(ordinaryPlanGuardReason({ name: 'bash', agent: current })).toBeUndefined()
  })

  it('does not require a plan for a direct information lookup', () => {
    const current = { session: { header: {}, snapshotEvents: () => [
      { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '[WeCom log task directory: "Q1"; absolute path: "/data/Q1"]\n查询主机序列号' }] } },
    ] } }
    expect(ordinaryVisiblePlanReady(current)).toEqual({ required: false, ready: true })
  })

  it('reuses a prior plan for a diagnostic follow-up but resets an explicit new issue', () => {
    const events = [...agent('## 初始排查计划\n诊断起点\nHarness 初步推测\n可能原因和验证目标').session.snapshotEvents()]
    events.push({ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '那两台是否更早离线，继续查原因' }] } })
    const resumed = { session: { header: {}, snapshotEvents: () => events } }
    expect(ordinaryPlanGuardReason({ name: 'read', agent: resumed })).toBeUndefined()
    events.push({ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '[WeCom log task directory: "Q1"]\n新问题：虚拟机备份失败，查原因' }] } })
    expect(ordinaryPlanGuardReason({ name: 'read', agent: resumed })).toContain('初始排查计划')
  })
})

