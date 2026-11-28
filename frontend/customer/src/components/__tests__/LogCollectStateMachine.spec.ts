/**
 * 日志收集三域状态机重构（PR 3+4）客户侧验收测试。
 *
 * 锁定以下核心行为契约：
 * 1. LogCollectFaultCard 严格仅展示 S1–S6（优先消费 display.customer_stages，旧响应也过滤 S7/S8）；
 * 2. App 顶栏在仅绑定日志收集工单时展示 logCollectCaseId，不再误报「未绑定工单」，
 *    且根据 logCollectCaseState 区分「日志收集进行中」与「日志收集模式」；
 * 3. terminal.ts 的 buildLogCollectMessage 支持 `inspect_active` 动作透传。
 */

import { describe, expect, it, vi } from 'vitest'
import { h, reactive } from 'vue'
import { mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import LogCollectFaultCard from '@/components/LogCollectFaultCard.vue'
import { buildLogCollectMessage } from '@/api/terminal'
import type { LogCollectDisplayView, LogCollectStageView } from '@/api/logCollect'

function stage(key: string, label: string, status = 'success'): LogCollectStageView {
  return {
    key,
    label,
    scopes: ['cloud'],
    scope_label: '云端',
    components: [],
    status,
    status_label: status === 'success' ? '成功' : '等待中',
    criteria: '',
    fault_code: null,
    customer_text: null,
  }
}

describe('LogCollectFaultCard - 客户侧仅展示 S1–S6（隐藏 S7/S8）', () => {
  it('后端下发 customer_stages 时严格渲染 S1–S6，不渲染 S7/S8', () => {
    const allStages = [
      stage('S1', '环境探测'),
      stage('S2', '工具就绪'),
      stage('S3', '任务下发'),
      stage('S4', '采集打包'),
      stage('S5', '交付传输'),
      stage('S6', '归档校验'),
      stage('S7', '证据回传'),
      stage('S8', '结论呈现'),
    ]
    const display: LogCollectDisplayView = {
      phase: 'settled',
      phase_label: '已结束',
      lifecycle: 'ended',
      conclusion: 'success',
      conclusion_label: '已交付',
      conclusion_tone: 'success',
      conditions: [],
      progress_percent: 100,
      stages: allStages,
      customer_stages: allStages.slice(0, 6),
    }
    const wrapper = mount(LogCollectFaultCard, {
      props: { display, showFault: false },
      global: { plugins: [ElementPlus] },
    })
    const keys = wrapper.findAll('.lc-stage-name').map((el) => el.text())
    expect(keys).toEqual([
      'S1 环境探测',
      'S2 工具就绪',
      'S3 任务下发',
      'S4 采集打包',
      'S5 交付传输',
      'S6 归档校验',
    ])
    expect(wrapper.text()).not.toContain('S7')
    expect(wrapper.text()).not.toContain('S8')
    wrapper.unmount()
  })

  it('旧后端未下发 customer_stages 时，前端兜底过滤掉 S7 与 S8', () => {
    const display: LogCollectDisplayView = {
      phase: 'settled',
      phase_label: '已结束',
      conclusion: 'success',
      conclusion_label: '已交付',
      conclusion_tone: 'success',
      conditions: [],
      progress_percent: 100,
      stages: [
        stage('S5', '交付传输'),
        stage('S6', '归档校验'),
        stage('S7', '证据回传'),
        stage('S8', '结论呈现'),
      ],
    }
    const wrapper = mount(LogCollectFaultCard, {
      props: { display, showFault: false },
      global: { plugins: [ElementPlus] },
    })
    const keys = wrapper.findAll('.lc-stage-name').map((el) => el.text())
    expect(keys).toEqual(['S5 交付传输', 'S6 归档校验'])
    wrapper.unmount()
  })
})

describe('buildLogCollectMessage - inspect_active 协议透传', () => {
  it('构造 inspect_active 消息携带工单、任务与证据票据', () => {
    const raw = buildLogCollectMessage('Q2026112900001', 'inspect_active', {
      nodeIp: '192.168.0.180',
      execId: 'task-1',
      evidenceTicket: 'ev.ticket.1',
      platformUrl: 'https://htp.example',
      traceId: 'trace-ia-1',
    })
    const parsed = JSON.parse(raw)
    expect(parsed.type).toBe('log_collect')
    expect(parsed.log_action).toBe('inspect_active')
    expect(parsed.case_id).toBe('Q2026112900001')
    expect(parsed.exec_id).toBe('task-1')
    expect(parsed.evidence_ticket).toBe('ev.ticket.1')
    expect(parsed.platform_url).toBe('https://htp.example')
    expect(parsed.trace_id).toBe('trace-ia-1')
  })
})

describe('App 顶栏工单号与日志收集状态徽章', () => {
  it('仅绑定 logCollectCaseId 时显示工单号而非「未绑定工单」，且已结束态不误报「进行中」', async () => {
    const mockChat = reactive({
      workspaceLayout: {
        mode: 'slide' as const,
        leftWidth: 600,
        rightWidth: 0,
        centerMaxWidth: 900,
        leftOffset: 600,
        rightOffset: 0,
      },
      viewportWidth: 1920,
      currentCase: null as any,
      hasActiveCase: false,
      isCenterCollapsed: false,
      logCollectVisible: true,
      logCollectCaseId: 'Q2026112701015' as string | null,
      logCollectCaseState: 'ended' as 'blank' | 'running' | 'ended' | null,
      leftPanelTab: 'log' as 'log' | 'history',
      rightPanelTab: 'terminal' as 'terminal' | 'sftp',
      isLeftPanelOpen: true,
      isRightPanelOpen: false,
      showHistoryDrawer: false,
      leftPanelWidth: 600,
      rightPanelWidth: 0,
      isPanelResizing: false,
      bridgeStatus: 'running',
      sshConnectDialogBridgeStatus: 'running',
      initialize: vi.fn(),
      setViewportWidth: vi.fn(),
      openLogCollect: vi.fn(),
      closeLogCollect: vi.fn(),
      openHistoryDrawer: vi.fn(),
      collapseLeftPanel: vi.fn(),
      closeTerminalSidebar: vi.fn(),
      checkAndOpenTerminal: vi.fn(),
      openSftpPanel: vi.fn(),
      openTerminalReplay: vi.fn(),
      handleCloseCase: vi.fn(),
      setPanelResizing: vi.fn(),
      setLeftPanelPreferred: vi.fn(),
      setRightPanelPreferred: vi.fn(),
    })

    vi.resetModules()
    vi.doMock('@/stores/chat', () => ({ useChatStore: () => mockChat }))
    vi.doMock('@/utils/clientId', () => ({ getClientId: () => 'client-sm-1' }))
    const App = (await import('@/App.vue')).default

    const passthroughPanel = {
      name: 'PanelShell',
      props: ['side', 'open', 'width', 'overlay', 'resizing', 'resizable'],
      setup(_: any, { slots }: any) {
        return () => h('aside', [slots.default?.()])
      },
    }

    const wrapper = mount(App, {
      global: {
        plugins: [ElementPlus],
        stubs: {
          PanelShell: passthroughPanel,
          ChatWindow: { template: '<div />' },
          HistoryPanel: { template: '<div />' },
          LogCollectPanel: { template: '<div />' },
          TerminalPanel: { template: '<div />' },
          SftpPanel: { template: '<div />' },
          LogCollectCaseDialog: { template: '<div />' },
          SshConnectDialog: { template: '<div />' },
        },
      },
    })

    expect(wrapper.find('.main-head-title').text()).toBe('Q2026112701015')
    expect(wrapper.find('.main-head-tag').text()).toContain('日志收集模式 · 与排障 Agent 不联动')

    mockChat.logCollectCaseState = 'running'
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.main-head-tag').text()).toContain('日志收集进行中 · 与排障 Agent 不联动')
    wrapper.unmount()
  })
})
