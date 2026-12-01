/**
 * chat store 日志收集「人工指定工单号」测试
 *
 * 背景：入口改为常驻后，无活跃工单（刚进页面 / 工单已关闭）也要能采集日志，
 * 但日志任务必须挂在平台工单上，因此允许用户手工指定工单号。锁定四点：
 * 1. 无活跃工单时不直接开面板，而是弹框要求指定；
 * 2. 有活跃工单时一律以当前工单为准，不被历史上手工指定的值污染；
 * 3. 指定工单必须经服务端归属校验（404/403 统一提示，不泄露存在性）；
 * 4. 指定成功后再次打开沿用该工单，不重复输入。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const { mockGetById, mockResolveCase, mockTakeoverCase } = vi.hoisted(() => ({
  mockGetById: vi.fn(),
  mockResolveCase: vi.fn(),
  mockTakeoverCase: vi.fn(),
}))

vi.mock('@hci/shared', () => ({
  createApiClient: () => ({
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn().mockResolvedValue({ data: {} }),
    patch: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn().mockResolvedValue({ data: {} }),
  }),
  createCaseApi: () => ({
    listByClient: vi.fn().mockResolvedValue({ data: [] }),
    getById: mockGetById,
    close: vi.fn().mockResolvedValue({}),
    create: vi.fn().mockResolvedValue({ data: {} }),
  }),
  createConversationApi: () => ({
    create: vi.fn().mockResolvedValue({ data: { conversation_id: 'conv-test' } }),
    getMessages: vi.fn().mockResolvedValue({ data: [] }),
  }),
  createAssistantApi: () => ({
    list: vi.fn().mockResolvedValue({ data: { assistants: [], default: 'htp-agent' } }),
  }),
  createEnvironmentApi: () => ({
    getEnvironmentByCase: vi.fn().mockResolvedValue({ data: null }),
    reportEnvironment: vi.fn().mockResolvedValue({}),
    getContext: vi.fn().mockResolvedValue({ data: { env_info: {}, alert_logs: [], task_logs: [] } }),
    listByCase: vi.fn().mockResolvedValue({ data: [] }),
    create: vi.fn().mockResolvedValue({ data: {} }),
    upsert: vi.fn().mockResolvedValue({ data: {} }),
  }),
}))

vi.mock('@/utils/clientId', () => ({ getClientId: () => 'test-client-id' }))
vi.mock('@/api/logCollect', () => ({
  logCollectApi: { resolveCase: mockResolveCase, takeoverCase: mockTakeoverCase },
}))
vi.mock('@/api/terminal', () => ({
  checkBridgeRunning: vi.fn().mockResolvedValue(false),
  checkBridgeBeforeOpen: vi.fn().mockResolvedValue('not-running'),
  createBridgeSocket: vi.fn(),
  getBridgeUrl: vi.fn().mockReturnValue('ws://127.0.0.1:17680'),
  buildConnectMessage: vi.fn(),
  buildInputMessage: vi.fn(),
  buildDisconnectMessage: vi.fn(),
  buildAgentExecMessage: vi.fn(),
  buildAgentExecProcessMessage: vi.fn(),
  buildVmConsoleOpMessage: vi.fn(),
  parseAgentExecResult: vi.fn(),
  stripAnsi: (s: string) => s,
  parseJsonOutput: vi.fn(),
}))

describe('chat store - 日志收集人工指定工单号', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    mockResolveCase.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('无活跃工单时打开入口 → 弹框要求指定工单号，不直接开面板', async () => {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()

    store.openLogCollect()

    expect(store.logCollectCaseDialogVisible).toBe(true)
    expect(store.logCollectVisible).toBe(false)
    expect(store.logCollectCaseId).toBe(null)
  })

  it('有活跃工单且已登录 SSH 时直接开面板，并以当前工单为准', async () => {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()
    store.currentCase = { case_id: 'Q2026102300001', status: 'in_progress' } as any
    store.sshConnectionState = 'connected'

    store.openLogCollect()

    expect(store.logCollectVisible).toBe(true)
    expect(store.logCollectCaseDialogVisible).toBe(false)
    expect(store.logCollectCaseId).toBe('Q2026102300001')
  })

  it('未登录 SSH 时即使有活跃工单也先开弹框（强制登录）', async () => {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()
    store.currentCase = { case_id: 'Q2026102300003', status: 'in_progress' } as any

    store.openLogCollect()

    expect(store.logCollectCaseDialogVisible).toBe(true)
    expect(store.logCollectVisible).toBe(false)
    // 预填当前工单号，减少一次输入
    expect(store.logCollectCaseId).toBe('Q2026102300003')
  })

  it('服务端拒绝格式（422）→ 提示格式错误，不绑定、不开面板', async () => {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()
    mockResolveCase.mockRejectedValue({
      response: { status: 422, data: { detail: '工单号中的日期不合法' } },
    })

    store.openLogCollect()
    await expect(store.confirmLogCollectCase('Q2026133200001')).rejects.toThrow('日期不合法')

    expect(store.logCollectCaseId).toBe(null)
    expect(store.logCollectVisible).toBe(false)
    expect(store.logCollectCaseDialogVisible).toBe(true)
  })

  it('工单号不存在时由服务端建档（created=true）→ 绑定并打开面板', async () => {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()
    mockResolveCase.mockResolvedValue({ case_id: 'Q2026101401684', created: true })

    store.sshConnectionState = 'connected'
    store.openLogCollect()
    await store.confirmLogCollectCase('  Q2026101401684  ')

    expect(mockResolveCase).toHaveBeenCalledWith('Q2026101401684')
    expect(store.logCollectCaseId).toBe('Q2026101401684')
    expect(store.logCollectVisible).toBe(true)
    expect(store.logCollectCaseDialogVisible).toBe(false)

    // 再次打开：沿用人工指定的工单，不再弹框
    store.closeLogCollect()
    store.openLogCollect()
    expect(store.logCollectVisible).toBe(true)
    expect(store.logCollectCaseDialogVisible).toBe(false)
  })

  it('历史手工指定不会覆盖当前活跃工单', async () => {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()
    mockResolveCase.mockResolvedValue({ case_id: 'Q2026101401684', created: false })

    store.sshConnectionState = 'connected'
    store.openLogCollect()
    await store.confirmLogCollectCase('Q2026101401684')
    store.closeLogCollect()

    store.currentCase = { case_id: 'Q2026102300002', status: 'in_progress' } as any
    store.openLogCollect()

    expect(store.logCollectCaseId).toBe('Q2026102300002')
  })

  it('409 后接管查看：openLogCollectForTask 设置 resumeTaskId 并打开面板', async () => {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()

    store.openLogCollectForTask('11111111-1111-1111-1111-111111111111')

    expect(store.logCollectResumeTaskId).toBe('11111111-1111-1111-1111-111111111111')
    expect(store.logCollectVisible).toBe(true)
  })

  it('复用了他人工单（owned=false）→ 绑定但标记未归属，供面板提示', async () => {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()
    mockResolveCase.mockResolvedValue({
      case_id: 'Q2026101401684',
      created: false,
      owned: false,
    })

    store.sshConnectionState = 'connected'
    store.openLogCollect()
    await store.confirmLogCollectCase('Q2026101401684')

    // 采集仍允许（运维需用外部单号补采），但必须暴露"日志回不去"的事实
    expect(store.logCollectCaseId).toBe('Q2026101401684')
    expect(store.logCollectVisible).toBe(true)
    expect(store.logCollectCaseOwned).toBe(false)
  })

  it('本人名的工单（owned=true）→ 不显示未归属提示', async () => {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()
    mockResolveCase.mockResolvedValue({
      case_id: 'Q2026102300009',
      created: false,
      owned: true,
    })

    store.sshConnectionState = 'connected'
    store.openLogCollect()
    await store.confirmLogCollectCase('Q2026102300009')

    expect(store.logCollectCaseOwned).toBe(true)
  })
})

/**
 * 覆盖态互斥：窄屏两侧面板同时铺开时，中央只剩一条缝还压着遮罩，
 * 视觉上是三层糊在一起的块。判定必须用「两侧都开」的求解结果——
 * 用当前 mode 判定会慢一拍（打开的瞬间还是 slide）。
 */
describe('chat store - 覆盖态左右互斥', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  async function storeWith(id: string) {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()
    store.currentCase = { case_id: id, status: 'in_progress' } as any
    store.sshConnectionState = 'connected'
    return store
  }

  it('1920 并排放得下 → 双开共存', async () => {
    const store = await storeWith('Q2026102300201')
    store.setViewportWidth(1920)

    store.openLogCollect()
    store.openTerminalSidebar()

    expect(store.logCollectVisible).toBe(true)
    expect(store.showTerminalSidebar).toBe(true)
  })

  it('1280 双开：终端让位中央后放得下 → 两侧共存，不再互斥关面板', async () => {
    const store = await storeWith('Q2026102300202')
    store.setViewportWidth(1280)

    store.openLogCollect()
    expect(store.logCollectVisible).toBe(true)

    store.openTerminalSidebar()

    // 互斥只在真·窄屏（<1024）才成立：1280 屏上两栏共占整屏，用户的面板不该被吞掉
    expect(store.logCollectVisible).toBe(true)
    expect(store.showTerminalSidebar).toBe(true)
    expect(store.workspaceLayout.centerMaxWidth).toBe(0)
  })

  it('900 真·窄屏覆盖态：开右侧自动收起左侧（一次看一块）', async () => {
    const store = await storeWith('Q2026102300203')
    store.setViewportWidth(900)

    store.openLogCollect()
    expect(store.logCollectVisible).toBe(true)

    store.openTerminalSidebar()

    expect(store.logCollectVisible).toBe(false)
    expect(store.showTerminalSidebar).toBe(true)
  })

  it('900 真·窄屏覆盖态：开左侧自动收起右侧', async () => {
    const store = await storeWith('Q2026102300204')
    store.setViewportWidth(900)
    store.openTerminalSidebar()

    store.openLogCollect()

    expect(store.showTerminalSidebar).toBe(false)
    expect(store.logCollectVisible).toBe(true)
  })
})

/**
 * 接管与认领是两条正交路径：接管只切换 case_log_collect_client 的生效客户端，
 * 不动 case.client_id / 任务 created_by。旧实现在接管成功里直接把 claimable
 * 写成 false，导致服务端仍允许认领时按钮凭空消失、用户失去唯一合法出路。
 */
describe('chat store - 接管后的归属状态', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    mockResolveCase.mockReset()
    mockTakeoverCase.mockReset()
  })

  async function storeReadyForTakeover() {
    const { useChatStore } = await import('../chat')
    const store = useChatStore()
    store.logCollectCaseId = 'Q2026112600077'
    store.logCollectCaseOwned = false
    store.logCollectCaseClaimable = true
    store.logCollectIsActiveClient = false
    store.logCollectRequiresTakeover = true
    store.sshConnectionState = 'connected'
    store.sshCurrentConfig = {
      host: '192.168.10.20',
      port: 22,
      username: 'root',
      authType: 'password',
      caseId: 'Q2026112600077',
    }
    mockTakeoverCase.mockResolvedValue({
      case_id: 'Q2026112600077',
      client_epoch: 2,
      active_client: { client_id: 'test-client-id', client_epoch: 2, is_active: true },
      clients: [],
      trace_id: 'trace-takeover',
    })
    return store
  }

  it('接管成功后从服务端重读归属：可认领时认领入口必须保留', async () => {
    const store = await storeReadyForTakeover()
    mockResolveCase.mockResolvedValue({
      case_id: 'Q2026112600077',
      created: false,
      owned: false,
      claimable: true,
      claim_blocked_reason: null,
    })

    await store.takeoverLogCollectCase()

    expect(store.logCollectIsActiveClient).toBe(true)
    expect(store.logCollectRequiresTakeover).toBe(false)
    expect(store.logCollectCaseOwned).toBe(false)
    expect(store.logCollectCaseClaimable).toBe(true)
    expect(mockResolveCase).toHaveBeenCalledTimes(1)
  })

  it('服务端已不可认领时接管后展示真实原因，而不是假装已归属', async () => {
    const store = await storeReadyForTakeover()
    mockResolveCase.mockResolvedValue({
      case_id: 'Q2026112600077',
      created: false,
      owned: false,
      claimable: false,
      claim_blocked_reason: 'owner_active',
    })

    await store.takeoverLogCollectCase()

    expect(store.logCollectCaseOwned).toBe(false)
    expect(store.logCollectCaseClaimable).toBe(false)
    expect(store.logCollectCaseClaimBlockedReason).toBe('owner_active')
  })

  it('刷新归属失败不能回滚已成功的接管，也不能误清认领状态', async () => {
    const store = await storeReadyForTakeover()
    mockResolveCase.mockRejectedValue(new Error('网络抖动'))

    await store.takeoverLogCollectCase()

    expect(store.logCollectIsActiveClient).toBe(true)
    expect(store.logCollectCaseClaimable).toBe(true)
    expect(store.logCollectTakingOver).toBe(false)
  })
})
