import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { h, nextTick, reactive } from 'vue'
import { mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'

/**
 * 弹框遮罩必须铺满视口，不能被「内容列限宽」规则命中。
 *
 * 现场坑（1920 屏，PR #1293 引入）：`.chat-window > * { max-width: 860px }` 把
 * el-dialog 就地渲染出来的 `.el-overlay` 也限成了 860px，于是「发现未关闭的工单」
 * 弹框只有左半屏变暗、右半屏照常，看起来像渲染坏了一半。
 *
 * 成因是 el-dialog 未开 append-to-body 时遮罩是 .chat-window 的直接子元素，
 * 而组件根元素会继承父组件的 scoped 属性，`> *` 必然命中它。
 * 这类问题只在真实浏览器里以像素形式暴露（单测环境不加载 scoped 样式），
 * 因此在源码层面钉死约束。
 */
const CWD = process.cwd()

describe('内容列限宽不得命中弹框遮罩', () => {
  const chatWindow = readFileSync(resolve(CWD, 'src/components/ChatWindow.vue'), 'utf-8')
  const globalCss = readFileSync(resolve(CWD, 'src/styles/workspace-panel.css'), 'utf-8')

  it('内容列规则排除 .el-overlay', () => {
    expect(chatWindow).toContain('.chat-window > :not(.el-overlay)')
    // 反证：无条件 `> *` 会把遮罩一起限宽（回归即失败）
    expect(chatWindow).not.toMatch(/\.chat-window\s*>\s*\*\s*\{/)
  })

  it('全局兜底：遮罩的 max-width 不被内容约束压住', () => {
    const rule = globalCss.match(/body \.el-overlay\.el-overlay\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(rule).toMatch(/max-width:\s*none/)
    expect(rule).toMatch(/max-height:\s*none/)
  })
})

/**
 * 终端可见时中央会话被 v-show 隐藏，回放弹窗必须 teleport 到 body。
 *
 * 现场坑（2026-12-24）：「终端历史」点击后 GET /api/terminal/operations 返回 200，
 * 但弹窗就地渲染在 .chat-window 内，跟着 display:none 一起消失，用户看到的是「点了没反应」。
 */
const chat = reactive({
  // App.vue 依赖
  workspaceLayout: {
    mode: 'slide' as const,
    leftWidth: 0,
    rightWidth: 1040,
    centerMaxWidth: 0,
    leftOffset: 0,
    rightOffset: 1040,
  },
  viewportWidth: 1920,
  currentCase: { case_id: 'Q2026122401120', title: '终端历史回放' },
  hasActiveCase: true,
  isCenterCollapsed: true,
  logCollectVisible: false,
  logCollectCaseId: null as string | null,
  leftPanelTab: 'log',
  rightPanelTab: 'terminal',
  isLeftPanelOpen: false,
  isRightPanelOpen: true,
  showHistoryDrawer: false,
  leftPanelWidth: 0,
  rightPanelWidth: 1040,
  isPanelResizing: false,
  bridgeStatus: 'running',
  sshConnectDialogBridgeStatus: 'running',
  caseCreateDialogBridgeStatus: 'running',
  diagnosticStage: 'diagnosis',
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
  // ChatWindow.vue 依赖
  messages: [] as any[],
  assistantDraftText: '',
  isStreaming: false,
  isCaseClosed: false,
  pendingConfirm: null as any,
  showPendingDialog: false,
  showTerminalReplay: true,
  terminalReplayCaseId: 'Q2026122401120',
  sendMessage: vi.fn(),
  clearAssistantDraftText: vi.fn(),
  setAssistantDraftText: vi.fn(),
  closeTerminalReplay: vi.fn(),
  closePendingCase: vi.fn(),
  resumePendingCase: vi.fn(),
  handleConfirmResult: vi.fn(),
})

vi.mock('@/stores/chat', () => ({ useChatStore: () => chat }))
vi.mock('@/utils/clientId', () => ({ getClientId: () => 'client-1' }))

const App = (await import('@/App.vue')).default

describe('终端可见时的弹窗挂载点', () => {
  it('终端历史回放弹窗挂在 body 下，不被隐藏的 .chat-window 连坐', async () => {
    const wrapper = mount(App, {
      attachTo: document.body,
      global: {
        plugins: [ElementPlus],
        stubs: {
          PanelShell: {
            name: 'PanelShell',
            props: ['side', 'open', 'width', 'overlay', 'resizing', 'resizable'],
            setup(_: any, { slots }: any) {
              return () =>
                h('aside', { class: 'panel-stub' }, [
                  slots.rail?.(),
                  slots.title?.(),
                  slots.default?.(),
                ])
            },
          },
          HistoryPanel: true,
          LogCollectPanel: true,
          TerminalPanel: true,
          SftpPanel: true,
          LogCollectCaseDialog: true,
          SshConnectDialog: true,
          MessageBubble: true,
          TerminalReplay: true,
          ConfirmDialog: true,
          InteractiveRequestCard: true,
          DiagnosticProgress: true,
          CaseCreateDialog: true,
          TroubleshootGateDialog: true,
          BridgeLogUploader: true,
          LogCollectEntryCard: true,
          EnvironmentSummary: true,
        },
      },
    })

    // 前提：终端让位中央，ChatWindow 被 v-show 隐藏
    const chatWindow = document.querySelector('.chat-window') as HTMLElement
    expect(chatWindow).toBeTruthy()
    expect(chatWindow.style.display).toBe('none')

    // 结论：弹窗与遮罩脱离 .chat-window，作为 body 子节点仍然可见
    await nextTick()
    const dialog = document.querySelector('.terminal-replay-dialog') as HTMLElement
    expect(dialog).toBeTruthy()
    const overlay = dialog.closest('.el-overlay') as HTMLElement
    expect(overlay).toBeTruthy()
    // VTU 会把 <transition> 替成 <transition-stub>，因此允许多一层壳
    const topContainer =
      overlay.parentElement?.tagName.toLowerCase() === 'transition-stub'
        ? overlay.parentElement.parentElement
        : overlay.parentElement
    expect(topContainer).toBe(document.body)
    expect(overlay.style.display).not.toBe('none')
    expect(chatWindow.contains(overlay)).toBe(false)

    wrapper.unmount()
  })
})
