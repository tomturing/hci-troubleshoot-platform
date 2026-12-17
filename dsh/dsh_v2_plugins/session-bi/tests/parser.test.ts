import { describe, expect, it } from 'vitest'
import { applyEvent, baseRecord, eventText, isDirectUserMessage, isSubagentSession, parseSessionRegistration, parseTaskEnvelope, parseWeComTaskMessage, shouldPrepareWebTask } from '../src/parser.js'

describe('parseSessionRegistration', () => {
  it('首轮企微发送人 ID 从真实消息恢复且后续发送人不能覆盖', () => {
    const record = baseRecord('wecom-v2-group-test')
    for (const [time, sender] of [[10, 'first-user'], [20, 'second-user']] as const) {
      applyEvent(record, { type: 'user/message', time, data: {
        source: { kind: 'user' }, content: [{ type: 'text', text: '[WeCom group message from WeCom user ' + sender + ']\n请分析工单' }],
      } } as never)
    }
    expect(record.firstWecomSenderId).toBe('first-user')
  })
  it('admits the first Web step independently of the initially recorded preset', () => {
    expect(shouldPrepareWebTask('session-web', 1)).toBe(true)
    expect(shouldPrepareWebTask('session-web', 2)).toBe(false)
    expect(shouldPrepareWebTask('wecom-v2-group', 1)).toBe(false)
  })
  it('accepts the Web task syntax used by both HCI instances', () => {
    expect(parseTaskEnvelope('目录：Q2026112601073；问题：备份失败')).toMatchObject({ directory: 'Q2026112601073', problemDescription: '备份失败' })
    expect(parseTaskEnvelope('责任人：张三；责任小组：HCI 二组；目录：Q2026112601073；规则包：hci-diagnosis@1.0.0；weknora排查思路是否检索：是；问题：备份失败')).toMatchObject({
      responsiblePerson: '张三', responsibleGroup: 'HCI 二组', directory: 'Q2026112601073',
      rulePackage: 'hci-diagnosis@1.0.0', problemDescription: '备份失败',
    })
    expect(parseSessionRegistration('目录：Q2026112601073；问题：备份失败')?.directory).toBe('Q2026112601073')
    expect(parseTaskEnvelope('weknora排查思路是否检索：否；规则包：hci-diagnosis@1.2.0；目录：Q2026112601073；责任小组：HCI；责任人：张三；问题：备份失败')).toMatchObject({
      responsiblePerson: '张三', responsibleGroup: 'HCI', directory: 'Q2026112601073',
      rulePackage: 'hci-diagnosis@1.2.0', problemDescription: '备份失败',
    })
    expect(parseTaskEnvelope('目录：Q2026112601073；目录：Q2026112601074；问题：备份失败')).toBeUndefined()
  })
  it('parses the fixed first-message contract', () => {
    expect(parseSessionRegistration('责任人：张三\n责任人小组：HCI 二组\n目录：Q202611110001\n问题描述：虚拟机迁移失败')).toMatchObject({
      responsiblePerson: '张三',
      responsibleGroup: 'HCI 二组',
      directory: 'Q202611110001',
      problemDescription: '虚拟机迁移失败',
    })
  })

  it('rejects an invalid directory', () => {
    expect(parseSessionRegistration('责任人：张三\n责任人小组：HCI 二组\n目录：/tmp/case\n问题描述：失败')).toBeUndefined()
  })
})

describe('applyEvent', () => {
  it('从企微持久目录标记恢复历史会话的工单绑定', () => {
    const record = baseRecord('wecom-v2-group-legacy')
    applyEvent(record, {
      type: 'user/message', time: 100,
      data: {
        source: { kind: 'user' },
        content: [{
          type: 'text',
          text: '[WeCom group message from WeCom user abc]\n[WeCom log task directory: "Q2026121600818"; absolute path: "/data/tickets/Q2026121600818"]\n备份失败查原因',
        }],
      },
    } as never)
    expect(record).toMatchObject({
      registrationStatus: 'registered',
      ticketStatus: 'analyzing',
      directory: '/data/tickets/Q2026121600818',
      problemDescription: '备份失败查原因',
    })
  })

  it('识别带远端区域的企微目录标记并使用本地绝对目录', () => {
    expect(parseWeComTaskMessage(
      '[WeCom log task directory: "Q2026121600818"; absolute path: "/data/tickets/Q2026121600818"; region: "my"; remote path: "/sf/tickets/Q2026121600818"]\n备份失败',
    )).toMatchObject({
      directory: '/data/tickets/Q2026121600818',
      problemDescription: '备份失败',
    })
    expect(parseWeComTaskMessage('[WeCom log task directory: "Q2026121600818"]\n迁移失败')).toMatchObject({
      directory: 'Q2026121600818',
      problemDescription: '迁移失败',
    })
    expect(parseWeComTaskMessage('[WeCom log task directory: "Q2026121600818"]')).toBeUndefined()
  })

  it('子 Agent 会话不作为独立日志分析会话进入台账', () => {
    expect(isSubagentSession({ origin: 'subagent', delegationDepth: 1 } as never)).toBe(true)
    expect(isSubagentSession({ delegationDepth: 1 } as never)).toBe(true)
    expect(isSubagentSession({ delegationDepth: 0 } as never)).toBe(false)
    expect(isSubagentSession(undefined)).toBe(false)
  })

  it('restores a durable WeCom registration from the Session header', () => {
    const record = baseRecord('session-header', {
      createdAt: 1,
      wecomResponsiblePerson: '张三',
      wecomResponsibleGroup: 'HCI 二组',
      wecomTaskAbsoluteDirectory: '/workspace/Q2026010100002',
      wecomProblemDescription: 'Nacos 服务器迁移失败',
      wecomRulePackage: 'hci-diagnosis@1.6.1-rc.1',
    } as never)
    expect(record).toMatchObject({
      registrationStatus: 'registered', ticketStatus: 'analyzing',
      responsiblePerson: '张三', responsibleGroup: 'HCI 二组',
      directory: '/workspace/Q2026010100002', problemDescription: 'Nacos 服务器迁移失败',
      rulePackage: 'hci-diagnosis@1.6.1-rc.1',
    })
  })

  it('reads direct user/message payloads from the current Session format', () => {
    const event = {
      type: 'user/message',
      time: 100,
      data: {
        content: [{ type: 'text', text: '责任人：张三\n责任人小组：HCI 二组\n目录：Q202611110001\n问题描述：test' }],
        source: { kind: 'user', rpcId: 'rpc-1' },
      },
    } as never
    expect(isDirectUserMessage(event)).toBe(true)
    expect(eventText(event)).toContain('责任人：张三')
  })

  it('updates operational counters and completion state', () => {
    const record = baseRecord('session-test')
    record.createdAt = 0
    applyEvent(record, { type: 'turn/start', time: 100, data: { turn: 1 } } as never)
    applyEvent(record, {
      type: 'assistant/message', time: 120,
      data: { message: { content: [{ type: 'text', text: '完成' }] } },
    } as never)
    applyEvent(record, { type: 'turn/end', time: 180, data: { reason: { kind: 'completed' } } } as never)
    expect(record.turns).toBe(1)
    expect(record.assistantMessages).toBe(1)
    expect(record.status).toBe('completed')
    expect(record.totalDurationMs).toBe(80)
  })

  it('recovers from an earlier AUTH turn when a later turn completes', () => {
    const record = baseRecord('session-retry')
    record.createdAt = 0
    applyEvent(record, { type: 'turn/start', time: 100, data: { turn: 1 } } as never)
    applyEvent(record, {
      type: 'turn/end', time: 110,
      data: { reason: { kind: 'error', error: { message: '401 Invalid token', code: 'AUTH' } } },
    } as never)
    expect(record.status).toBe('error')
    expect(record.lastError).toContain('Invalid token')

    applyEvent(record, { type: 'turn/start', time: 200, data: { turn: 2 } } as never)
    applyEvent(record, {
      type: 'assistant/message', time: 210,
      data: { message: { content: [{ type: 'text', text: '重试完成' }] } },
    } as never)
    applyEvent(record, { type: 'turn/end', time: 220, data: { reason: { kind: 'completed' } } } as never)
    expect(record.status).toBe('completed')
    expect(record.lastError).toBeUndefined()
    expect(record.issueLabels).not.toContain('EXECUTION_FAILURE')
  })

  it('counts only direct human and user-visible assistant messages', () => {
    const record = baseRecord('session-message-counts')
    applyEvent(record, {
      type: 'user/message', time: 100,
      data: { message: { content: [{ type: 'text', text: '用户问题' }], source: { kind: 'user' } } },
    } as never)
    applyEvent(record, {
      type: 'user/message', time: 101,
      data: { message: { content: [{ type: 'text', text: 'runtime' }], source: { kind: 'runtime-context' } } },
    } as never)
    applyEvent(record, {
      type: 'assistant/message', time: 110,
      data: { message: { content: [{ type: 'reasoning', text: 'internal' }] } },
    } as never)
    applyEvent(record, {
      type: 'assistant/message', time: 120,
      data: { message: { content: [{ type: 'text', text: '可见回复' }] } },
    } as never)
    expect(record.userMessages).toBe(1)
    expect(record.assistantMessages).toBe(1)
    expect(record.firstResponseAt).toBe(120)
  })

  it('keeps recovered tool errors as diagnostics without labeling a completed turn as execution failure', () => {
    const record = baseRecord('session-tool-retry')
    applyEvent(record, {
      type: 'tool/result', time: 100,
      data: { message: { isError: true } },
    } as never)
    applyEvent(record, { type: 'turn/end', time: 120, data: { reason: { kind: 'completed' } } } as never)
    expect(record.toolErrors).toBe(1)
    expect(record.issueLabels).not.toContain('EXECUTION_FAILURE')
  })

  it('projects the latest selected preset and sums active turn durations', () => {
    const record = baseRecord('session-resumed', { createdAt: 1, agentPreset: 'hci-offline' } as never)
    applyEvent(record, {
      type: 'agent-preset/selected', time: 100,
      data: { agentPreset: 'hci-weknora' },
    } as never)
    applyEvent(record, { type: 'turn/start', time: 110, data: { turn: 1 } } as never)
    applyEvent(record, { type: 'turn/end', time: 160, data: { reason: { kind: 'completed' } } } as never)
    applyEvent(record, { type: 'turn/start', time: 300, data: { turn: 2 } } as never)
    applyEvent(record, { type: 'turn/end', time: 370, data: { reason: { kind: 'completed' } } } as never)
    expect(record.agentPreset).toBe('hci-weknora')
    expect(record.totalDurationMs).toBe(120)
  })

  it('does not downgrade an explicit channel registration from a simplified model message', () => {
    const record = baseRecord('session-registered')
    record.registrationStatus = 'registered'
    record.ticketStatus = 'analyzing'
    record.responsiblePerson = '张三'
    record.responsibleGroup = 'HCI 二组'
    record.problemDescription = 'Nacos 服务器迁移失败'
    applyEvent(record, {
      type: 'user/message', time: 100,
      data: {
        content: [{ type: 'text', text: '[WeCom log task directory: "Q2026010100002"]\nNacos 服务器迁移失败' }],
        source: { kind: 'user', rpcId: 'wecom' },
      },
    } as never)
    expect(record.registrationStatus).toBe('registered')
    expect(record.ticketStatus).toBe('analyzing')
    expect(record.issueLabels).not.toContain('INFO_MISSING')
  })
})
