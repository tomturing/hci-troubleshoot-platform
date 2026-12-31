/**
 * LogCollectPanel 组件测试
 *
 * 锁定三条回归契约（都来自 2026-10-23 staging 实测的问题）：
 * 1. 面板"带着 visible=true 首次挂载"时必须立即发起 probe——
 *    历史上 watch(visible) 缺 immediate，导致探测永不触发，界面永远停在
 *    「尚未读取集群目录，当前展示平台内置项」；
 * 2. 故障场景必须是勾选框全量平铺，不允许退回下拉框；
 * 3. 探测拿到节点清单后，目标主机必须一次性展示全部节点勾选项（含主控标记）。
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { h, inject, provide } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { ElMessage, ElMessageBox } from 'element-plus'
import LogCollectPanel from '@/components/LogCollectPanel.vue'
import { logCollectApi, type LogCollectTask } from '@/api/logCollect'
import { checkBridgeBeforeOpen } from '@/api/terminal'

/** 兼容新旧 PATCH 体：完成态现在把节点事实放进 node_observed，不再写顶层结论。 */
function patchStatus(body: any): string | undefined {
  return body?.node_observed?.status ?? body?.status
}

/** mock 后端行为：node_observed 会被平台展开成对任务行的写入。 */
function applyPatch<T>(task: T, body: any): T {
  const { node_observed, ...rest } = body ?? {}
  return { ...(task as any), ...rest, ...(node_observed ?? {}) } as T
}

/** 让面板直接进入结果态：平台返回一条已终结的任务。 */
async function mountResultTask(task: LogCollectTask) {
  vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [task] } as any)
  const wrapper = mountPanel()
  await flushPromises()
  await flushPromises()
  return wrapper
}

const { sentMessages, fakeSocket, mockStore, resolveAcliPluginSyncCredentialsMock, createFakeSocket, socketState } = vi.hoisted(() => {
  const sent: string[] = []
  /**
   * 当前活跃连接。每次 createBridgeSocket 都是一条**新**连接（与真实 WebSocket 一致），
   * 因此实例级状态（readyState / 各事件处理器）必须按连接隔离。
   *
   * 早先这里是模块级单例对象：上一条用例卸载后，它的 onmessage 仍留在这个对象上，
   * 而下一条用例的实例要等 resolveBridgeUrl 的微任务跑完才会重新赋值——恰好在这段
   * 窗口里投递的回包会被交给**已卸载实例**的闭包，探测结果直接丢失，
   * 表现为"探测没落地、版本读不到"，排查成本极高。
   */
  const state: { latest: any } = { latest: null }
  const makeSocket = () => {
    const instance: any = {
      readyState: 1,
      sent,
      onopen: null as null | (() => void),
      onerror: null as null | (() => void),
      onclose: null as null | (() => void),
      onmessage: null as null | ((event: { data: string }) => void),
      send(payload: string) {
        sent.push(payload)
      },
      close() {
        this.readyState = 3
        this.onclose?.()
      },
    }
    return instance
  }
  // 门面：用例仍通过 fakeSocket 观察/驱动**最新**那条连接，读写都转到它的实例上。
  const facade: any = {
    sent,
    get readyState() {
      return state.latest?.readyState ?? 3
    },
    set readyState(value: number) {
      if (state.latest) state.latest.readyState = value
    },
    get onopen() {
      return state.latest?.onopen ?? null
    },
    set onopen(handler) {
      if (state.latest) state.latest.onopen = handler
    },
    get onerror() {
      return state.latest?.onerror ?? null
    },
    set onerror(handler) {
      if (state.latest) state.latest.onerror = handler
    },
    get onclose() {
      return state.latest?.onclose ?? null
    },
    set onclose(handler) {
      if (state.latest) state.latest.onclose = handler
    },
    get onmessage() {
      return state.latest?.onmessage ?? null
    },
    set onmessage(handler) {
      if (state.latest) state.latest.onmessage = handler
    },
    send(payload: string) {
      state.latest?.send(payload)
    },
    close() {
      state.latest?.close()
    },
  }
  return {
    sentMessages: sent,
    fakeSocket: facade,
    createFakeSocket: makeSocket,
    socketState: state,
    // 阶段二取票：逐例接管。不桩它就等于在单测里发一次真实 HTTP，
    // 取票快慢会直接变成用例的不确定度。
    resolveAcliPluginSyncCredentialsMock: vi.fn(),
    mockStore: {
      lastSshHost: '',
      // HCI 版本来自环境上下文（建单/切单时采集），探测面板只做展示
      environmentContext: null as null | { env_info: Record<string, unknown> },
      sshConnectionState: 'disconnected' as 'disconnected' | 'connected',
      sshCurrentConfig: null as null | { host: string; port: number; username: string },
      logCollectActiveTask: null,
      openLogCollectCaseDialog: vi.fn(),
      // 未连接时主按钮要打开统一 SSH 登录框（与右侧终端同一个弹框）
      sshConnectDialogBridgeStatus: 'checking',
      openSshFlowDialog: vi.fn(),
      // 抽屉宽度由工作区布局求解器给出，面板只读不再自持
      leftPanelWidth: 520,
      workspaceLayout: {
        mode: 'slide' as const,
        leftWidth: 520,
        rightWidth: 0,
        centerMaxWidth: 900,
        leftOffset: 520,
        rightOffset: 0,
      },
      setLeftPanelPreferred: vi.fn(),
      setPanelResizing: vi.fn(),
      // 壳工单归属与认领：面板据此显示「认领并继续」或归属拦截文案
      logCollectCaseOwned: true as boolean | null,
      logCollectCaseClaimable: false,
      logCollectCaseClaimBlockedReason: null as string | null,
      logCollectClaiming: false,
      logCollectClaimedTasks: 0,
      claimLogCollectCase: vi.fn(),
      // 多客户端接管：默认已是生效客户端，只有显式用例才切到"需要接管"
      logCollectIsActiveClient: true as boolean | null,
      logCollectRequiresTakeover: false,
      logCollectActiveClient: null as any,
      logCollectTakingOver: false,
      takeoverLogCollectCase: undefined as unknown as (...args: any[]) => Promise<void>,
      // 会话自愈：默认"没有可用凭据/重建失败"，个别用例再接管成功路径。
      reconnectSSHSilent: vi.fn().mockResolvedValue(false),
    },
  }
})

vi.mock('@/stores/chat', () => ({ useChatStore: () => mockStore }))

vi.mock('@/api/acliPluginSync', () => ({
  platformRootUrl: () => 'https://platform.example',
  requestAcliPluginTicket: vi.fn(),
  resolveAcliPluginSyncCredentials: resolveAcliPluginSyncCredentialsMock,
}))

vi.mock('@/api/terminal', async () => {
  // 真实实现仅在“纯函数”上复用：消息构造与完整性解析都是纯数据变换，桩掉它们
  // 等于把“点重试有没有真的把 retry_stage 发给 bridge”从测试里抹掉。
  const actual = await vi.importActual<typeof import('@/api/terminal')>('@/api/terminal')
  return {
    ...actual,
    resolveBridgeUrl: vi.fn().mockResolvedValue('ws://127.0.0.1:9999'),
    // 「连接 SSH」的前置检测：桩成 running，登录框才会呈现表单而不是 Bridge 引导
    checkBridgeBeforeOpen: vi.fn().mockResolvedValue('running'),
    createBridgeSocket: vi.fn(() => {
      // 真实 WebSocket 每次 new 都是一条**新**连接。这里同样每次给独立实例，
      // 并把它设为门面指向的最新连接：用例通过 fakeSocket 操作/观察的就是它。
      //
      // 复用单例的老桩掩盖过一个真实缺陷：面板在结果态挂载时会并发建两条连接
      // （探测 + 节点对账），后建者覆盖前者的 onopen，先建的那条请求永久挂起——
      // 桩看不出来，线上就是"点了没反应、只能 F5"。openSocket 现已按连接去重。
      const instance = createFakeSocket()
      socketState.latest = instance
      // onopen 在构造之后才被赋值，必须延后一拍触发
      setTimeout(() => instance.onopen?.(), 0)
      return instance
    }),
    // 与真实实现保持同构：至少映射到 bridge 真正读取的字段，
    // 否则"额外路径有没有下发"这类契约在桩里恒为 false，用例永远绿。
    buildLogCollectMessage: (caseId: string, action: string, options: any = {}) =>
      JSON.stringify({
        type: 'log_collect',
        case_id: caseId,
        log_action: action,
        node_ip: options.nodeIp,
        ...(options.extraPaths?.length ? { extra_paths: options.extraPaths } : {}),
        ...(options.configJson
          ? { config_json: options.configJson, config_sha256: options.configSha256 }
          : {}),
        // spc 是另一条互斥载荷：桩里漏映射，就等于把"清单没送到节点"测成绿灯。
        ...(options.spcJson
          ? { spc_json: options.spcJson, spc_sha256: options.spcSha256 }
          : {}),
        // 任务归属与调用链：漏了 exec_id 会被新桥以 invalid_task_id 拒发，
        // 这类契约缺口必须在桩里可见，不能测成绿灯。
        ...(options.execId ? { exec_id: options.execId } : {}),
        // 证据票据漏映射会把"bridge 收不到票据"测成绿灯。
        ...(options.evidenceTicket ? { evidence_ticket: options.evidenceTicket } : {}),
        ...(options.platformUrl ? { platform_url: options.platformUrl } : {}),
        ...(options.evidenceTLSInsecure ? { tls_insecure: true } : {}),
        ...(options.traceId ? { trace_id: options.traceId } : {}),
        // 逐槽位清单：桩里漏映射，等于把"平台清单根本没下发"测成绿灯。
        ...(options.spcFiles?.length ? { spc_files: options.spcFiles } : {}),
        ...(options.spcSlots?.length ? { spc_slots: options.spcSlots } : {}),
      }),
    // 交付动作按动作名分型（delivery_status / delivery_resume / ...），字段按
    // camelCase→snake_case 映射，必须与 terminal.ts 的 buildDeliveryMessage 同构。
    // 早先桩把所有动作都发成 {type:'delivery', log_action}：页面就算漏发 job_id、
    // 或把 resume 发成通用 delivery，用例也照样绿灯（Q2026120400033 的协议盲区）。
    buildDeliveryMessage: (action: string, caseId: string, options: any = {}) =>
      JSON.stringify({
        type: `delivery_${action}`,
        case_id: caseId,
        node_ip: options.nodeIp || undefined,
        job_id: options.jobId || undefined,
        exec_id: options.execId || undefined,
        source_path: options.sourcePath || undefined,
        platform_url: options.platformUrl || undefined,
        upload_token: options.uploadToken || undefined,
        chunk_size: options.chunkSize || undefined,
        part_count: options.partCount || undefined,
        total_size: options.totalSize || undefined,
        uploaded_parts: options.uploadedParts?.length ? options.uploadedParts : undefined,
        local_path: options.localPath || undefined,
      }),
    // submit 走独立入口（snake_case 载荷平铺）。mock 必须与真实实现同构，
    // 否则又会像上一轮那样把"字段被丢空"掩盖成绿灯。
    buildDeliverySubmitMessage: (payload: any, caseId: string, nodeIp?: string) =>
      JSON.stringify({ type: 'delivery_submit', case_id: caseId, node_ip: nodeIp, ...payload }),
  }
})

vi.mock('@/api/logCollect', () => ({
  logCollectApi: {
    createTask: vi.fn(),
    getTask: vi.fn(),
    cancelTask: vi.fn(),
    listTasks: vi.fn(),
    // 场景字典：默认返回空数组（= 平台未维护），由各用例按需覆盖
    listScenarios: vi.fn(),
    // 自定义场景默认空：未定义时界面切回默认场景，不影响既有采集流程
    listCustomScenarios: vi.fn(() => Promise.resolve([])),
    // 默认场景清单预览：默认空（平台未启用覆写），由用例按需覆盖
    listDefaultManifests: vi.fn(() => Promise.resolve([])),
    patchTask: vi.fn(),
    deliverTask: vi.fn(),
    getRelay: vi.fn(),
    getUploadStatus: vi.fn(),
    // 归档核验必须与真实 API 同构：缺了这个桩，组件里的 try/catch 会把
    // TypeError 当成"核验不可用"吞掉，所有 P1 用例静默退回旧行为却照样绿灯。
    verifyP1Archive: vi.fn(),
    // 弱证据入口（节点自报）：交付终态由服务端写，前端不再 PATCH delivery_status，
    // 因此"补登已交付"的用例必须观察这个调用，而不是 patchTask 的入参。
    attestP1Delivered: vi.fn(),
  },
}))

const passthrough = (name: string, tag = 'div') => ({
  name,
  setup(_: any, { slots }: any) {
    return () => h(tag, slots.default?.())
  },
})

// label 是属性而非插槽，纯透传桩会把它丢掉，导致"字段顺序 / 字段文案"无法断言
const ElDescriptionsItem = {
  name: 'ElDescriptionsItem',
  props: ['label'],
  setup(props: any, { slots }: any) {
    return () =>
      h('div', { class: 'desc-item' }, [
        h('span', { class: 'desc-label' }, props.label),
        h('span', { class: 'desc-val' }, slots.default?.()),
      ])
  },
}

// ElAlert 的 title 是属性而非插槽，透传桩会丢掉它；这里显式渲染出来，
// 否则"完成态"一类文案无法在测试里断言。
// type 同样要落到 class：提示等级（常态 info / 需处理 warning）正是本文件要锁住的契约。
const ElAlert = {
  props: ['title', 'type'],
  setup(props: any, { slots }: any) {
    // #title 插槽也必须渲染：面板把结论文本（安装失败、阶段二回执）放在 #title 里，
    // 桩子只渲染默认插槽会让“结论有没有上屏”这类断言看不到真相。
    return () =>
      h('div', { class: ['alert-stub', `alert-${props.type}`] }, [
        props.title,
        slots.title?.(),
        slots.default?.(),
      ])
  },
}

// 只把结构相关的组件渲染成可断言的 DOM，其余保持透传
//
// 勾选框桩要真的能“点”：互斥规则（exclusive）的全部意义在于点了之后另一项被禁用，
// 若桩子只渲染个 label，就只能断言初始态，等于什么都没锁住。
// 因此这里用 provide/inject 复刻 Element Plus 的分组语义（选中集合 + 点击切换）。
const CBX_GROUP_KEY = Symbol('cbx-group')

const ElCheckboxGroup = {
  props: ['modelValue'],
  emits: ['update:modelValue'],
  setup(props: any, { slots, emit }: any) {
    provide(CBX_GROUP_KEY, {
      isChecked: (value: unknown) => (props.modelValue ?? []).includes(value),
      toggle: (value: unknown) => {
        const next = [...(props.modelValue ?? [])]
        const index = next.indexOf(value)
        if (index >= 0) next.splice(index, 1)
        else next.push(value)
        emit('update:modelValue', next)
      },
    })
    return () => h('div', { class: 'cbx-group' }, slots.default?.())
  },
}

const ElCheckbox = {
  props: ['value', 'label', 'modelValue', 'disabled'],
  setup(props: any, { slots }: any) {
    const group: any = inject(CBX_GROUP_KEY, null)
    return () =>
      h(
        'label',
        {
          class: ['cbx', { 'is-disabled': props.disabled === true }],
          'data-value': props.value ?? props.label,
          'data-checked': group?.isChecked(props.value) ? '1' : '0',
          'data-disabled': props.disabled ? '1' : '0',
          onClick: () => {
            if (props.disabled) return
            group?.toggle(props.value)
          },
        },
        slots.default?.(),
      )
  },
}

// 交付路径单选同理：P1/P2 是用户对交付链的取舍，而「选了 P1 就该升级告警」是硬契约，
// 桩子不能真点时这条规则就只能靠人工看屏。
const RADIO_GROUP_KEY = Symbol('radio-group')

const ElRadioGroup = {
  props: ['modelValue'],
  emits: ['update:modelValue', 'change'],
  setup(props: any, { slots, emit }: any) {
    provide(RADIO_GROUP_KEY, {
      isChecked: (value: unknown) => props.modelValue === value,
      select: (value: unknown) => {
        if (props.modelValue === value) return
        emit('update:modelValue', value)
        emit('change', value)
      },
    })
    return () => h('div', { class: 'radio-group' }, slots.default?.())
  },
}

const ElRadioButton = {
  props: ['value', 'disabled'],
  setup(props: any, { slots }: any) {
    const group: any = inject(RADIO_GROUP_KEY, null)
    return () =>
      h(
        'label',
        {
          class: ['radio-btn', { 'is-active': group?.isChecked(props.value) }],
          'data-value': props.value,
          'data-disabled': props.disabled ? '1' : '0',
          onClick: () => {
            if (props.disabled) return
            group?.select(props.value)
          },
        },
        slots.default?.(),
      )
  },
}

/**
 * ElInput 必须渲染成真实 input：
 * 额外路径是「用户输入 → 校验 → 入列」的交互，桩成 div 就只能断言"元素存在"，
 * 断言不到"非法值进不来、合法值进得去"这条真正要守的契约。
 */
const ElInput = {
  name: 'ElInput',
  props: ['modelValue', 'placeholder', 'disabled'],
  emits: ['update:modelValue', 'keyup', 'blur'],
  setup(props: any, { emit }: any) {
    return () =>
      h('input', {
        value: props.modelValue ?? '',
        placeholder: props.placeholder ?? '',
        disabled: props.disabled,
        onInput: (event: any) => emit('update:modelValue', event.target.value),
        onKeyup: (event: any) => emit('keyup', event),
        onBlur: () => emit('blur'),
      })
  },
}

function mountPanel() {
  return mount(
    LogCollectPanel,
    {
      props: { caseId: 'Q2026102300001', nodeIp: '172.28.25.1', modelValue: true },
      global: {
        stubs: {
          // 抽屉本体渲染 header/default/footer 三个插槽，便于断言头部动作
          ElDrawer: {
            name: 'ElDrawer',
            props: ['modelValue', 'direction', 'size', 'modalClass'],
            emits: ['update:modelValue', 'close'],
            setup(props: any, { slots }: any) {
              return () =>
                h('div', { class: 'drawer-stub', 'data-direction': props.direction, 'data-size': props.size }, [
                  h('div', { class: 'drawer-stub-header' }, slots.header?.()),
                  slots.default?.(),
                  slots.footer?.(),
                ])
            },
          },
          ElForm: passthrough('ElForm'),
          ElFormItem: passthrough('ElFormItem'),
          ElAlert,
          // 描述表要断言列数：窄抽屉必须退成单列，字段名才不会逐字竖排
          ElDescriptions: {
            name: 'ElDescriptions',
            props: ['column'],
            setup(props: any, { attrs, slots }: any) {
              return () =>
                h(
                  'div',
                  {
                    ...attrs,
                    class: ['desc-stub', attrs.class],
                    'data-column': String(props.column),
                  },
                  slots.default?.(),
                )
            },
          },
          ElDescriptionsItem,
          ElTag: passthrough('ElTag'),
          ElInput,
          ElDatePicker: passthrough('ElDatePicker'),
          ElButton: passthrough('ElButton', 'button'),
          ElProgress: passthrough('ElProgress'),
          ElSteps: passthrough('ElSteps'),
          ElStep: passthrough('ElStep'),
          ElCheckboxGroup,
          ElCheckbox,
          ElRadioGroup,
          ElRadioButton,
          // 额外路径折叠区：不注册会整块不渲染，用例就看不到输入框与已选 tag
          ElCollapse: passthrough('ElCollapse'),
          ElCollapseItem: passthrough('ElCollapseItem'),
        },
      },
    },
  )
}

describe('LogCollectPanel', () => {
  beforeEach(() => {
    sentMessages.length = 0
    // 上一条用例的连接已随 unmount 关闭；清掉最新连接，新实例必须自己建一条。
    socketState.latest = null
    mockStore.lastSshHost = ''
    mockStore.environmentContext = null
    mockStore.sshConnectionState = 'disconnected'
    mockStore.sshCurrentConfig = null
    // 归属/生效客户端是两条正交状态，逐例复位，避免接管用例污染后续断言
    mockStore.logCollectCaseOwned = true
    mockStore.logCollectCaseClaimable = false
    mockStore.logCollectCaseClaimBlockedReason = null
    mockStore.logCollectIsActiveClient = true
    mockStore.logCollectRequiresTakeover = false
    mockStore.logCollectActiveClient = null
    mockStore.logCollectTakingOver = false
    mockStore.takeoverLogCollectCase = undefined as unknown as (...args: any[]) => Promise<void>
    // 抽屉宽度用例会改写，逐例复位，避免用例间互相污染
    mockStore.leftPanelWidth = 520
    // 默认“该工单没有任何历史任务”，需要历史的任务用例自行 mock
    vi.mocked(logCollectApi.listTasks).mockReset()
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 0, items: [] })
    // 默认“平台字典为空”：未维护时界面应回落 bridge 短名 + 给出降级提示
    vi.mocked(logCollectApi.listScenarios).mockReset()
    vi.mocked(logCollectApi.listScenarios).mockResolvedValue([])
    vi.mocked(logCollectApi.getTask).mockReset()
    // patchTask 的调用历史必须逐例清零：否则"没写 delivered"这类断言会被
    // 前面用例的历史调用顶成 true，失败点看起来完全无关。
    vi.mocked(logCollectApi.patchTask).mockClear()
    // 默认"核验接口不可用（旧后端组合）"：既不能让 vi.fn() 返回 undefined 混成绿灯，
    // 也不能默认 verified=false 把既有 P1 补登用例改写成等待。
    vi.mocked(logCollectApi.verifyP1Archive).mockReset()
    vi.mocked(logCollectApi.verifyP1Archive).mockRejectedValue(new Error('核验接口不可用'))
    // 默认"自报入口不可用"（旧后端组合）：组件必须退化成"未登记 + 有界等待"，
    // 绝不能因为接口缺失就把节点自述当成已交付。
    vi.mocked(logCollectApi.attestP1Delivered).mockReset()
    vi.mocked(logCollectApi.attestP1Delivered).mockRejectedValue(new Error('自报入口不可用'))
    mockStore.openSshFlowDialog.mockClear()
    mockStore.sshConnectDialogBridgeStatus = 'checking'
    vi.mocked(checkBridgeBeforeOpen).mockClear()
  })

  const taskFixture = (patch: Partial<LogCollectTask> = {}): LogCollectTask => ({
    task_id: 'task-1',
    case_id: 'Q2026102300001',
    origin_node_ip: '172.28.25.1',
    modules: ['vm_suspend'],
    date_from: '2026-10-20',
    date_to: '2026-10-21',
    ips: ['all'],
    status: 'completed',
    progress: 100,
    arch: 'x86_64',
    acli_version: '1.0.0',
    upload_mode: 'bridge_relay',
    archive_path: '/sf/data/local/acli/tasks/Q2026102300001.tar.gz',
    archive_size: 104857600,
    archive_sha256: 'a'.repeat(64),
    cleanup_state: 'none',
    archive_deleted: false,
    relay_status: 'success',
    relay_restarts: 0,
    created_at: '2026-10-22T07:00:00Z',
    updated_at: '2026-10-22T08:30:00Z',
    finished_at: '2026-10-22T08:30:00Z',
    ...patch,
  })

  // 回归：发起节点曾是可编辑输入框，用户改成另一个 IP 后 bridge 按 caseID@nodeIP 查不到会话
  // （session_missing）。它是"当前 SSH 会话连的那台机器"，只能展示，不能改。
  it('发起节点以只读事实展示，取自当前 SSH 会话而非输入', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '10.10.1.21', port: 22, username: 'root' }

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    const fact = wrapper.find('.lc-node-fact')
    expect(fact.exists()).toBe(true)
    expect(fact.find('.lc-node-fact-value').text()).toBe('10.10.1.21')
    expect(fact.text()).toContain('当前 SSH 会话')

    // 会话主机是唯一真值：即使调用方传了另一个 nodeIp，也不能拿它去探测
    const probe = sentMessages
      .map((raw) => JSON.parse(raw))
      .find((message) => message.log_action === 'probe')
    expect(probe?.node_ip).toBe('10.10.1.21')
  })

  it('带 visible=true 首次挂载即发出 probe（回归：immediate watcher）', async () => {
    mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    expect(sentMessages.length).toBeGreaterThan(0)
    const probe = sentMessages
      .map((raw) => JSON.parse(raw))
      .find((message) => message.log_action === 'probe')
    expect(probe).toBeTruthy()
    expect(probe.case_id).toBe('Q2026102300001')
    expect(probe.node_ip).toBe('172.28.25.1')
  })

  /**
   * 现场回归（2026-10-28，8×/天 LC-ENV-006）：
   * 桥侧 SSH 会话已销毁、但前端 sshConnectionState 仍显示 connected（面板这条 WS 未必是
   * 会话属主，可能没收到 ssh_disconnected）。用户点开始收集会反复误发请求拿 session_missing。
   * 契约：前端收到桥侧权威判定 LC-ENV-006 时，必须立即把 sshConnectionState 置否，
   * 让按钮退出「开始收集」并重新给出连接入口，避免重复误发。
   */
  it('收到桥侧 LC-ENV-006 时立即把 sshConnectionState 置为 disconnected（自愈陈旧状态）', async () => {
    // 模拟 UI 仍显示已连接、但桥侧会话其实已销毁的陈旧状态
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    // 桥权威判定：会话不存在
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'create',
        status: 'error',
        error_code: 'LC-ENV-006',
        message: 'SSH 会话不存在',
      }),
    })
    await flushPromises()

    expect(mockStore.sshConnectionState).toBe('disconnected')
    wrapper.unmount()
  })

  /**
   * 2026-11-02 现场反馈：未连接时按钮写着「请先连接 SSH」却是 disabled，
   * 用户被要求做一件事却没有入口，只能自己发现右侧终端里还有一个同名按钮。
   *
   * 契约：主按钮永远可点。未连接时点击 = 打开与右侧终端同一个 SSH 登录框，
   * 且必须带**本面板绑定的工单号**（bridge 会话键是 `caseID@nodeIP`，单号错了登录也白登）
   * 与 `log-collect` 模式（成功后不弹右侧终端，用户下一步是采集）。
   */
  it('未连接时主按钮可点，点击弹出统一 SSH 登录框并带上本面板工单号', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    const connectBtn = wrapper.findAll('button').find((item) => item.text() === '连接 SSH')
    expect(connectBtn).toBeTruthy()

    await connectBtn!.trigger('click')
    await flushPromises()

    // bridge 前置检测照旧：未运行时要由弹框给出下载引导，而不是把用户丢进表单
    expect(vi.mocked(checkBridgeBeforeOpen)).toHaveBeenCalledTimes(1)
    expect(mockStore.sshConnectDialogBridgeStatus).toBe('running')
    expect(mockStore.openSshFlowDialog).toHaveBeenCalledWith('Q2026102300001', 'log-collect')
  })

  it('已连接且能定位节点时按钮回到「开始收集」，不再弹登录框', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    const labels = wrapper.findAll('button').map((item) => item.text())
    expect(labels.some((text) => text.includes('开始收集') || text.includes('正在读取环境'))).toBe(
      true,
    )
    expect(labels).not.toContain('连接 SSH')
    expect(mockStore.openSshFlowDialog).not.toHaveBeenCalled()
  })

  // 面板化之后外壳（标题/收起/拖拽）由 PanelShell 负责，
  // 本组件只渲染内容——再出现 el-drawer 就说明有人把抽屉外壳加回来了。
  it('不再自带抽屉外壳，只渲染面板内容', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.find('.drawer-stub').exists()).toBe(false)
    expect(wrapper.find('.lc-panel').exists()).toBe(true)
    // 底部操作区走全局统一规范（.panel-composer），不再自造 .lc-footer
    expect(wrapper.find('.lc-footer').exists()).toBe(false)
    expect(wrapper.find('.panel-composer').exists()).toBe(true)
  })

  it('工具条提供「刷新进度」「重新探测」两个常驻入口，「关闭」由外壳的收起按钮承担', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    const bar = wrapper.find('.lc-case-bar')
    expect(bar.text()).toContain('归档工单')
    expect(bar.text()).toContain('刷新进度')
    // 探测结论是快照：入口必须常驻在工具条，而不是埋在探测表下方（现场找不到，只能 F5）
    expect(bar.text()).toContain('重新探测')
    // 收起动作由 PanelShell 提供，组件内不该再出现"关闭"按钮导致两个入口
    expect(bar.text()).not.toContain('关闭')
    expect(bar.text()).not.toContain('钉住')
  })

  // ── 探测重试与事实复查（2026-10-30 现场：装完 acli 必须 F5 面板才更新）──

  const probePayload = (patch: Record<string, unknown> = {}) => ({
    architecture: 'x86_64',
    acli_installed: true,
    acli_version: '1.0.1',
    acli_build_time: '2026-09-20 17:22:30',
    acli_binary: '/sf/bin/acli',
    available_mb: 540088,
    log_server_reachable: true,
    http_code: 200,
    modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
    hosts: [{ ip: '10.122.216.222', name: 'host', master: true }],
    catalog_source: 'acli_help',
    ...patch,
  })

  const replyProbe = (payload: Record<string, unknown>) => {
    fakeSocket.onmessage?.({
      data: JSON.stringify({ type: 'log_collect_result', log_action: 'probe', ...payload }),
    })
  }

  const probeCount = () =>
    sentMessages
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.log_action === 'probe').length

  const connectSsh = () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
  }

  // 安装缺陷必须在「进入面板」就暴露：Q2026120200926 的 192.168.20.3
  // plugin/manifest 都在、spc 目录为空、分区只剩 31MB，旧探测全放行，
  // 一直拖到写入阶段才报「专项名不一致」，页面也没有重装入口。
  it('探测发现节点插件不完整：进入面板即给提示与重新安装入口', async () => {
    connectSsh()
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 0, items: [] } as any)
    const wrapper = mountPanel()
    try {
      await flushPromises()
      replyProbe({
        status: 'ok',
        log_data: probePayload({
          node_modules: ['storage', 'network'],
          host_health: [
            {
              ip: '192.168.20.3',
              available_mb: 31,
              disk_probed: true,
              disk_low: true,
              available_slots: [],
            },
            {
              ip: '192.168.20.9',
              available_mb: 21543,
              disk_probed: true,
              disk_low: false,
              available_slots: ['storage', 'network'],
            },
          ],
        }),
      })
      await flushPromises()
      await new Promise((resolve) => setTimeout(resolve, 5))
      await flushPromises()

      const alert = wrapper.find('.lc-host-health')
      expect(alert.exists()).toBe(true)
      expect(alert.text()).toContain('192.168.20.3')
      expect(alert.text()).toContain('31MB')
      // 只报异常节点：健康的 .9 不能出现在同一句里混淆判断
      expect(alert.text()).not.toContain('192.168.20.9')
      const button = alert.findAll('button').find((item) => item.text().includes('重新安装'))
      expect(button).toBeTruthy()
    } finally {
      wrapper.unmount()
    }
  })

  it('探测显示节点全部健康时不出现安装完整性提示', async () => {
    connectSsh()
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 0, items: [] } as any)
    const wrapper = mountPanel()
    try {
      await flushPromises()
      replyProbe({
        status: 'ok',
        log_data: probePayload({
          host_health: [
            {
              ip: '192.168.20.9',
              available_mb: 21543,
              disk_probed: true,
              disk_low: false,
              available_slots: ['storage', 'network'],
            },
          ],
        }),
      })
      await flushPromises()
      await new Promise((resolve) => setTimeout(resolve, 5))
      await flushPromises()
      expect(wrapper.find('.lc-host-health').exists()).toBe(false)
    } finally {
      wrapper.unmount()
    }
  })

  it('瞬态失败自动重试：第二次探测成功后更新界面，成功后停止重试', async () => {
    connectSsh()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      expect(probeCount()).toBe(1)

      // 第一次：桥侧超时（瞬态失败）
      replyProbe({ status: 'error', message: 'probe 超时（90s）' })
      await flushPromises()
      // 重试必须可见：否则用户分不清「没反应」与「正在重试」（这正是现场误判）
      expect(wrapper.text()).toContain('自动重试（第 1/3 次）')

      // 2s 退避后第二次探测成功
      await vi.advanceTimersByTimeAsync(3000)
      await flushPromises()
      expect(probeCount()).toBe(2)
      replyProbe({ status: 'ok', log_data: probePayload() })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()

      expect(wrapper.text()).toContain('1.0.1')
      expect(wrapper.text()).toContain('1 个')
      // 成功即收敛：不得再发第三次
      await vi.advanceTimersByTimeAsync(20000)
      expect(probeCount()).toBe(2)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  // 反向用例：重试不能把「重连 SSH 才能解决」的失败也重放一遍，那是纯噪音
  it('会话缺失（LC-ENV-006）属永久失败，不进入自动重试', async () => {
    connectSsh()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      expect(probeCount()).toBe(1)

      replyProbe({ status: 'error', error_code: 'LC-ENV-006', message: 'SSH 会话不存在' })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(20000)
      expect(probeCount()).toBe(1)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  // 会话缺失不再是死路：桥侧会话会因 TMOUT/网络/进程重启消失，
  // 但前端还握着内存凭据——静默重建一次后应当场重试，用户不必重输密码。
  it('会话缺失时用内存凭据静默重连，成功则重试一次探测', async () => {
    connectSsh()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockStore.reconnectSSHSilent.mockResolvedValueOnce(true)
    const reconnectBaseline = mockStore.reconnectSSHSilent.mock.calls.length
    const probeBaseline = probeCount()
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      expect(probeCount() - probeBaseline).toBe(1)

      replyProbe({ status: 'error', error_code: 'LC-ENV-006', message: 'SSH 会话不存在' })
      await flushPromises()
      // 重连成功后前端会立刻重发探测：到点回一条成功，才能验证「重连→重试」闭环。
      window.setTimeout(() => {
        replyProbe({ status: 'ok', log_data: probePayload() })
      }, 3000)
      await vi.advanceTimersByTimeAsync(20000)

      // 用增量断言：fakeSocket 是全局单例，前序用例可能留有未解绑的 handler，
      // 绝对计数会把别人的请求算进来（本条逻辑本身由单跑验证为"恰好一次"）。
      expect(mockStore.reconnectSSHSilent.mock.calls.length - reconnectBaseline).toBeGreaterThanOrEqual(1)
      expect(probeCount() - probeBaseline).toBe(2)
    } finally {
      mockStore.reconnectSSHSilent.mockResolvedValue(false)
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  // 现场核心场景：探测发生在「acli 还没装」之前，装好后界面必须自动点亮，不需要 F5
  it('acli 在探测之后才装好时，事实复查自动更新界面并收敛', async () => {
    connectSsh()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()

      // 首次探测：acli 未安装、节点清单为空（现场 09:50 的真实状态）
      replyProbe({
        status: 'ok',
        log_data: probePayload({
          acli_installed: false,
          acli_version: '',
          acli_binary: '',
          hosts: [],
          catalog_source: 'platform_default',
          catalog_note: 'acli 未安装，使用平台内置场景目录',
        }),
      })
      await flushPromises()
      expect(wrapper.text()).toContain('acli 未安装')

      // 30s 后自动复查：此时用户已在终端装好 acli
      await vi.advanceTimersByTimeAsync(31000)
      await flushPromises()
      expect(probeCount()).toBe(2)
      replyProbe({ status: 'ok', log_data: probePayload() })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()

      expect(wrapper.text()).not.toContain('acli 未安装，无法自动读取节点清单')

      // 成功标准达成（通道通 + acli 已装 + 节点清单非空）后不再复查
      await vi.advanceTimersByTimeAsync(120000)
      expect(probeCount()).toBe(2)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  /**
   * 现场回归（Q2026112300145）：acli 安装与采集紧邻发生（相隔 13 秒）。
   *
   * 旧实现的复查调度只要撞上 running 就直接 return 丢弃：安装成功后内部重探失败时
   * stage 仍是 installing（running=true），这次复查被吞掉；安装收尾把 stage 还原成
   * idle 后，再没有任何事件能触发探测，面板就永久停在"安装前的版本 + 节点清单获取失败"，
   * 用户只能 F5。契约：采集中只能延后，采集终态必须补做一次。
   */
  it('安装收尾时尚在 running：复查不丢弃，阶段结束后自动补探', async () => {
    connectSsh()
    // 不做真实 HTTP：重试安装要先取一次阶段二凭据，桩成同步可用
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({
      credentials: { platformUrl: 'https://platform.example', pluginTicket: 'tk-7' },
      error: '',
    })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()

      // 1) 首探：acli 未安装、节点清单为空（现场安装前的状态）
      replyProbe({
        status: 'ok',
        log_data: probePayload({
          acli_installed: false,
          acli_version: '',
          acli_binary: '',
          hosts: [],
          catalog_source: 'platform_default',
        }),
      })
      await flushPromises()
      expect(wrapper.text()).toContain('acli 未安装')

      // 2) 先落一个安装失败态，拿到「重试安装」入口（该路径不需要确认弹窗）
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'acli_sync_result',
          status: 'error',
          stage: 'install',
          error_code: 'LC-INSTALL-002',
          error_retryable: 'true',
          message: 'acli 安装命令退出码 2',
        }),
      })
      await flushPromises()
      const retryButton = wrapper
        .find('.lc-acli-fail')
        .findAll('button')
        .find((btn) => btn.text().includes('重试安装'))
      expect(retryButton).toBeTruthy()

      // 3) 点重试：stage → installing（running=true）
      // openSocket 的 onopen 是 setTimeout(0)，假时钟下必须推进才会真正发出 acli_sync
      await retryButton!.trigger('click')
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      expect(sentMessages.some((raw) => JSON.parse(raw).type === 'acli_sync')).toBe(true)
      const beforeReinstall = probeCount()

      // 4) 安装成功 → 内部强制重探一次
      fakeSocket.onmessage?.({ data: JSON.stringify({ type: 'acli_sync_result', status: 'installed' }) })
      await flushPromises()
      expect(probeCount()).toBe(beforeReinstall + 1)

      // 5) 重探失败：不改写安装结果，但这次复查不能因为 running 被丢弃
      replyProbe({ status: 'error', message: 'probe 超时（90s）' })
      await flushPromises()

      // 6) 收尾把 stage 还原成 idle（running=false）→ 被推迟的复查补做
      await vi.advanceTimersByTimeAsync(31000)
      await flushPromises()
      expect(probeCount()).toBe(beforeReinstall + 2)

      // 7) 补探读到装好后的真值：界面自动点亮，不需要 F5
      replyProbe({ status: 'ok', log_data: probePayload() })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      expect(wrapper.text()).toContain('1.0.1')
      expect(wrapper.text()).not.toContain('acli 未安装，无法自动读取节点清单')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  // 回归：LC-INSTALL-010 诊断卡明确建议"重新安装 acli"，但此前整张卡没有任何按钮。
  // 锁定：结果态出现专属入口，点击发出 force:true 的 acli_sync（带唯一 trace_id 与阶段二凭据），
  // 且不会误走 acliFailure 安装卡那条 force:false 的重试路径。
  it('结果态 LC-INSTALL-010：重新安装按钮发送 force:true 的 acli_sync', async () => {
    connectSsh()
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({
      credentials: { platformUrl: 'https://platform.example', pluginTicket: 'tk-7' },
      error: '',
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整，继续采集必然失败',
          progress: 0,
          finished_at: '2026-12-01T01:57:00Z',
        }),
      ],
    } as any)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(undefined as any)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      // 结果态诊断卡本身没有操作按钮；新入口必须与诊断结论同卡出现
      const reinstallButton = wrapper
        .findAll('button')
        .find((button) => button.text().includes('重新安装'))
      expect(reinstallButton).toBeTruthy()
      expect(confirmSpy).not.toHaveBeenCalled()

      await reinstallButton!.trigger('click')
      expect(confirmSpy).toHaveBeenCalledOnce()
      // openSocket 的 onopen 是 setTimeout(0)，假时钟下必须推进才会真正发出消息
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      const sync = sentMessages
        .map((raw) => JSON.parse(raw))
        .find((message) => message.type === 'acli_sync')
      expect(sync).toBeTruthy()
      expect(sync.force).toBe(true)
      expect(sync.node_ip).toBe('172.28.25.1')
      expect(sync.trace_id).toBeTruthy()
      // 强制重装必须完整下载平台包：retry_stage 不能下发，否则桥会走"复用节点已有包"快路径
      expect(sync.retry_stage).toBeUndefined()
      expect(sync.platform_url).toBe('https://platform.example')
      expect(sync.plugin_ticket).toBe('tk-7')
    } finally {
      wrapper.unmount()
      confirmSpy.mockRestore()
      vi.useRealTimers()
    }
  })

  // 回归：HCI < 6.3.0（Q2026122201451 为 5.8.5_R1_CSSP4.0.12）时，
  // 「重新安装」必须先被强制确认弹框拦住，绝不发送 acli_sync。
  it('HCI 版本低于 6.3.0 时重新安装被强制确认弹框阻断', async () => {
    connectSsh()
    mockStore.environmentContext = { env_info: { hci_version: '5.8.5_R1_CSSP4.0.12' } }
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整，继续采集必然失败',
          progress: 0,
          finished_at: '2026-12-01T01:57:00Z',
        }),
      ],
    } as any)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(undefined as any)
    const alertSpy = vi.spyOn(ElMessageBox, 'alert').mockResolvedValue(undefined as any)
    const wrapper = mountPanel()
    try {
      await flushPromises()
      const reinstallButton = wrapper
        .findAll('button')
        .find((button) => button.text().includes('重新安装'))
      expect(reinstallButton).toBeTruthy()

      await reinstallButton!.trigger('click')
      await flushPromises()
      expect(alertSpy).toHaveBeenCalledOnce()
      expect(alertSpy.mock.calls[0][1]).toBe('HCI 版本不支持安装 acli')
      expect(alertSpy.mock.calls[0][2]).toMatchObject({
        showCancelButton: false,
        showClose: false,
        closeOnClickModal: false,
        closeOnPressEscape: false,
        confirmButtonText: '我知道了',
      })
      expect(confirmSpy).not.toHaveBeenCalled()
      expect(sentMessages.map((raw) => JSON.parse(raw)).some((m) => m.type === 'acli_sync')).toBe(false)
    } finally {
      wrapper.unmount()
      confirmSpy.mockRestore()
      alertSpy.mockRestore()
    }
  })

  // 对抗审查：强制重装只认 installed。up_to_date 表示桥没执行覆盖安装
  // （旧桥忽略 force、或版本判定走了跳过），此时绝不能谎报"已重装成功"。
  it('强制重装收到 up_to_date 时落成失败，不谎报成功', async () => {
    connectSsh()
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({ credentials: {}, error: '' })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整',
          progress: 0,
          finished_at: '2026-12-01T01:57:00Z',
        }),
      ],
    } as any)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(undefined as any)
    const successSpy = vi.spyOn(ElMessage, 'success')
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      const reinstallButton = wrapper
        .findAll('button')
        .find((button) => button.text().includes('重新安装'))
      await reinstallButton!.trigger('click')
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()

      fakeSocket.onmessage?.({
        data: JSON.stringify({ type: 'acli_sync_result', status: 'up_to_date' }),
      })
      await flushPromises()

      expect(successSpy).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('桥未执行强制重装')
      expect(wrapper.find('.lc-acli-fail').exists()).toBe(true)
    } finally {
      wrapper.unmount()
      confirmSpy.mockRestore()
      successSpy.mockRestore()
      vi.useRealTimers()
    }
  })

  // Q2026122500188：在途安装已过落盘校验、正收敛插件时误点「重新安装」，
  // 并发拒绝必须只落一张诊断卡，报真实在途阶段，且不给重传按钮。
  it('并发单飞拒绝 LC-INSTALL-009：只落一张诊断卡，不显示强制重装失败与重传按钮', async () => {
    connectSsh()
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({ credentials: {}, error: '' })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整',
          progress: 0,
          finished_at: '2026-12-01T01:57:00Z',
        }),
      ],
    } as any)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(undefined as any)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      replyProbe({ status: 'ok', log_data: probePayload({ acli_version: '1.0.0' }) })
      await flushPromises()
      sentMessages.length = 0
      const reinstallButton = wrapper
        .findAll('button')
        .find((button) => button.text().includes('重新安装'))
      await reinstallButton!.trigger('click')
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()

      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'acli_sync_result',
          status: 'error',
          error_code: 'LC-INSTALL-009',
          error_retryable: 'true',
          stage: 'plugins',
          busy_stage: 'plugins',
          busy_trace_id: 'acli-sync-Q2026122500188',
          busy_elapsed_ms: 42000,
          integrity_state: 'sha256',
          message: '上一次 acli 安装流程仍在进行中（当前阶段：收敛集群插件）',
        }),
      })
      await flushPromises()

      const fail = wrapper.find('.lc-acli-fail')
      expect(fail.exists()).toBe(true)
      expect(fail.text()).toContain('在途阶段 收敛集群插件')
      expect(fail.text()).toContain('在途调用链 acli-sync-Q2026122500188')
      expect(fail.text()).toContain('无需重新上传安装包')
      expect(fail.text()).not.toContain('尚未完成落盘校验')
      expect(fail.text()).not.toContain('重试上传')
      expect(fail.text()).not.toContain('从头重试')
      expect(wrapper.find('.lc-reinstall-status').exists()).toBe(false)
    } finally {
      wrapper.unmount()
      confirmSpy.mockRestore()
      vi.useRealTimers()
    }
  })

  // 迟到/无等待者的安装成功回包也必须触发强制重探，否则页面永久停在旧版本快照。
  it('无等待者的安装成功回包会绕过探测去重强制刷新版本', async () => {
    connectSsh()
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 0, items: [] } as any)
    const wrapper = mountPanel()
    try {
      await flushPromises()
      replyProbe({ status: 'ok', log_data: probePayload({ acli_version: '1.0.0' }) })
      await flushPromises()
      sentMessages.length = 0
      const before = probeCount()

      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'acli_sync_result',
          status: 'installed',
          trace_id: 'trace-late-installed',
          current_version: '1.0.4',
        }),
      })
      await flushPromises()

      expect(probeCount()).toBe(before + 1)
      replyProbe({ status: 'ok', log_data: probePayload({ acli_version: '1.0.4' }) })
      await flushPromises()
      expect(wrapper.text()).toContain('1.0.4')
    } finally {
      wrapper.unmount()
    }
  })

  // 回归：安装期间必须有常驻进度，完成后必须在页面上直接读到新版本，
  // 不能让用户去 HCI 后台敲 acli --version，也不能把历史 failed 误读成"没装好"。
  it('强制重装：安装中显示进度，完成后显示新版本与历史记录说明', async () => {
    connectSsh()
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({ credentials: {}, error: '' })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整',
          progress: 0,
          finished_at: '2026-12-01T01:57:00Z',
        }),
      ],
    } as any)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(undefined as any)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      // 先消化挂载时的首次探测，否则 prepare() 会一直复用"进行中"的那次，
      // 重装后的重探永远发不出去，版本自然读不到。
      replyProbe({ status: 'ok', log_data: probePayload({ acli_version: '1.0.1' }) })
      await flushPromises()
      const reinstallButton = wrapper
        .findAll('button')
        .find((button) => button.text().includes('重新安装'))
      await reinstallButton!.trigger('click')
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()

      // 安装中：常驻卡显示阶段与进度条
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'acli_sync_progress',
          status: 'installing',
          percent: 42,
          message: '正在向集群节点分发安装包（3/11）',
        }),
      })
      await flushPromises()
      const statusCard = wrapper.find('.lc-reinstall-status')
      expect(statusCard.exists()).toBe(true)
      expect(statusCard.text()).toContain('正在强制重装 acli')
      expect(statusCard.text()).toContain('正在向集群节点分发安装包（3/11）')

      // 完成：installed 回包自带桥在 --install --force 后重新读到的版本，
      // 状态卡必须当场显示，不能让用户去后台敲 acli --version。
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'acli_sync_result',
          status: 'installed',
          current_version: '1.0.3',
          latest_version: '2026-12-01 09:00:00',
        }),
      })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      expect(statusCard.text()).toContain('acli 强制重装成功')
      expect(statusCard.text()).toContain('1.0.3')
      expect(statusCard.text()).toContain('2026-12-01 09:00:00')
      expect(statusCard.text()).toContain('历史记录')
      // 平台失败任务仍是历史事实，未被伪装成成功
      expect(wrapper.text()).toContain('安装后内置插件不完整')
    } finally {
      wrapper.unmount()
      confirmSpy.mockRestore()
      vi.useRealTimers()
    }
  })

  // 回归：插件已全部落盘（11/11 present）后，红卡上的「重新安装」必须收起。
  // 判据是"重装完成时间晚于这条失败的结束时间"这一事实，而不是回包里的 degraded
  // （节点清单不可得时桥会假阴性返回 degraded=false）。
  it('重装完成晚于该失败：撤掉重新安装按钮并说明这条诊断是历史记录', async () => {
    localStorage.clear()
    connectSsh()
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({ credentials: {}, error: '' })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整',
          progress: 0,
          // 远早于"现在"：重装的 finishedAt 必然晚于它
          finished_at: '2026-01-01T00:00:00Z',
        }),
      ],
    } as any)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(undefined as any)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      replyProbe({ status: 'ok', log_data: probePayload({ acli_version: '1.0.1' }) })
      await flushPromises()
      const reinstallButton = wrapper
        .findAll('button')
        .find((button) => button.text().includes('重新安装'))
      expect(reinstallButton).toBeTruthy()
      await reinstallButton!.trigger('click')
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'acli_sync_result',
          status: 'installed',
          current_version: '1.0.1',
        }),
      })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()

      // 不能再给按钮：插件已落盘时再点一次会全集群清空插件目录并重发
      expect(
        wrapper.findAll('button').some((button) => button.text().includes('重新安装')),
      ).toBe(false)
      // 但必须解释按钮为何消失，否则用户以为功能丢了、或以为修复没生效
      expect(wrapper.text()).toContain('完成过一次强制重装')
      // 诊断本身仍是历史事实，不能被重装抹掉
      expect(wrapper.text()).toContain('安装后内置插件不完整')
    } finally {
      wrapper.unmount()
      confirmSpy.mockRestore()
      vi.useRealTimers()
      localStorage.clear()
    }
  })

  // 对抗审查：按钮不能"一次重装成功就永久消失"。插件可能因外部原因再次损坏，
  // 那次损坏会落成一条更晚的新失败任务，按钮必须随之重新出现。
  it('重装之后又出现新的失败任务：重新安装入口必须恢复', async () => {
    localStorage.clear()
    localStorage.setItem(
      'hci_acli_reinstall_status:Q2026102300001',
      JSON.stringify({
        phase: 'installed',
        message: '已用平台版本强制覆盖安装',
        percent: 100,
        startedAt: Date.now() - 60 * 1000,
        finishedAt: Date.now() - 30 * 1000,
        version: '1.0.1',
        buildTime: '',
        traceId: 'lc-reinstall-then-new-failure',
        nodeIp: '172.28.25.1',
      }),
    )
    connectSsh()
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整',
          progress: 0,
          // 远晚于重装：说明这是重装之后的又一次失败
          finished_at: '2099-01-01T00:00:00Z',
        }),
      ],
    } as any)
    const wrapper = mountPanel()
    try {
      await flushPromises()
      await flushPromises()
      expect(
        wrapper.findAll('button').some((button) => button.text().includes('重新安装')),
      ).toBe(true)
      expect(wrapper.text()).not.toContain('完成过一次强制重装')
    } finally {
      wrapper.unmount()
      localStorage.clear()
    }
  })

  // 官网源回滚时，"重装修复"实际是把节点上的新版本换成旧版本。用户要的是
  // 无条件覆盖（行为不改），但必须看见自己降级了，否则下次排查会按升级理解。
  it('平台包比节点原版本更旧时，重装完成必须提示降级', async () => {
    localStorage.clear()
    connectSsh()
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({ credentials: {}, error: '' })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整',
          progress: 0,
          finished_at: '2026-01-01T00:00:00Z',
        }),
      ],
    } as any)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(undefined as any)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      // 结果态挂载后会立刻发起探测（openSocket → resolveBridgeUrl 的微任务 → onopen 的 setTimeout）。
      // 假时钟下必须先把这两拍走完，探测请求才真的发出去，下面的回包才有等待者接手。
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      // 重装前节点上已是 1.0.1（比平台包新）
      replyProbe({
        status: 'ok',
        log_data: probePayload({
          acli_installed: true,
          acli_version: '1.0.1',
          acli_build_time: '2026-09-11 03:19:43',
        }),
      })
      // 探测必须真正落地再点重装：结果态不展示探测表，只能靠 localStorage 里的
      // previousVersion 反证这一步没有落空。
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      const reinstallButton = wrapper
        .findAll('button')
        .find((button) => button.text().includes('重新安装'))
      await reinstallButton!.trigger('click')
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      // 平台包是 1.0.0：强制覆盖后版本反而变旧
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'acli_sync_result',
          status: 'installed',
          current_version: '1.0.0',
          latest_version: '2026-05-20 17:22:16',
        }),
      })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()

      // 先证判据的输入确实存在：重装前的版本被记下来了
      const persisted = JSON.parse(
        String(localStorage.getItem('hci_acli_reinstall_status:Q2026102300001')),
      )
      expect(persisted.previousVersion).toBe('1.0.1')
      const warn = wrapper.find('.lc-reinstall-warn')
      expect(warn.exists()).toBe(true)
      expect(warn.text()).toContain('1.0.1')
      expect(warn.text()).toContain('1.0.0')
      expect(warn.text()).toContain('更旧')
    } finally {
      wrapper.unmount()
      confirmSpy.mockRestore()
      vi.useRealTimers()
      localStorage.clear()
    }
  })

  // 反向：版本相同或升级时不能出现降级提示，否则这条提示会变成噪音。
  it('版本相同时不提示降级', async () => {
    localStorage.clear()
    connectSsh()
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({ credentials: {}, error: '' })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整',
          progress: 0,
          finished_at: '2026-01-01T00:00:00Z',
        }),
      ],
    } as any)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(undefined as any)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      replyProbe({
        status: 'ok',
        log_data: probePayload({ acli_installed: true, acli_version: '1.0.1' }),
      })
      await flushPromises()
      const reinstallButton = wrapper
        .findAll('button')
        .find((button) => button.text().includes('重新安装'))
      await reinstallButton!.trigger('click')
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'acli_sync_result',
          status: 'installed',
          current_version: '1.0.1',
        }),
      })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      expect(wrapper.find('.lc-reinstall-warn').exists()).toBe(false)
    } finally {
      wrapper.unmount()
      confirmSpy.mockRestore()
      vi.useRealTimers()
      localStorage.clear()
    }
  })

  // 回归：安装耗时数分钟，用户可能在完成后刷新页面。结论必须跨刷新保留，
  // 否则又回到"只有红色失败卡、看不出装没装好"的原点。
  it('强制重装结论跨刷新保留', async () => {
    localStorage.clear()
    connectSsh()
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({ credentials: {}, error: '' })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整',
          progress: 0,
          finished_at: '2026-12-01T01:57:00Z',
        }),
      ],
    } as any)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(undefined as any)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      replyProbe({ status: 'ok', log_data: probePayload({ acli_version: '1.0.1' }) })
      await flushPromises()
      const reinstallButton = wrapper
        .findAll('button')
        .find((button) => button.text().includes('重新安装'))
      await reinstallButton!.trigger('click')
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'acli_sync_result',
          status: 'installed',
          current_version: '1.0.3',
        }),
      })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()
      expect(wrapper.find('.lc-reinstall-status').text()).toContain('1.0.3')
      wrapper.unmount()

      // 模拟刷新：重新挂载同一工单，状态从 localStorage 恢复
      const remounted = mountPanel()
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      await flushPromises()
      expect(remounted.find('.lc-reinstall-status').text()).toContain('1.0.3')
      remounted.unmount()
    } finally {
      confirmSpy.mockRestore()
      vi.useRealTimers()
      localStorage.clear()
    }
  })

  // 对抗审查：结论只用于"刷新后仍能看到刚才的结果"，不是长期档案。
  // 过期后必须静默丢弃，否则几天后回看同一工单仍显示"重装成功"，成了新的误导源。
  it('过期的重装结论不再恢复显示', async () => {
    localStorage.clear()
    localStorage.setItem(
      'hci_acli_reinstall_status:Q2026102300001',
      JSON.stringify({
        phase: 'installed',
        message: '已用平台版本强制覆盖安装',
        percent: 100,
        startedAt: Date.now() - 26 * 60 * 60 * 1000,
        finishedAt: Date.now() - 25 * 60 * 60 * 1000,
        version: '1.0.3',
        buildTime: '',
        traceId: 'lc-reinstall-expired',
        nodeIp: '172.28.25.1',
      }),
    )
    connectSsh()
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整',
          progress: 0,
          finished_at: '2026-12-01T01:57:00Z',
        }),
      ],
    } as any)
    const wrapper = mountPanel()
    try {
      await flushPromises()
      await flushPromises()
      expect(wrapper.find('.lc-reinstall-status').exists()).toBe(false)
      // 过期条目应被顺手清掉，避免每次挂载都重复读一遍垃圾
      expect(localStorage.getItem('hci_acli_reinstall_status:Q2026102300001')).toBeNull()
    } finally {
      wrapper.unmount()
      localStorage.clear()
    }
  })

  // 对抗审查：老桥的 installed 回包不带版本号。此时绝不能拿"安装前"的探测快照
  // （1.0.1）冒充重装后的版本，否则用户看到的"重装成功 · 版本"是假的。
  it('安装回包不带版本时，不拿安装前的探测快照冒充重装结果', async () => {
    localStorage.clear()
    connectSsh()
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({ credentials: {}, error: '' })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-INSTALL-010',
          error_message: '节点内置插件不完整',
          progress: 0,
          finished_at: '2026-12-01T01:57:00Z',
        }),
      ],
    } as any)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(undefined as any)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      // 安装前的探测：读到旧版本 1.0.1
      replyProbe({
        status: 'ok',
        log_data: probePayload({ acli_installed: true, acli_version: '1.0.1' }),
      })
      await flushPromises()
      const reinstallButton = wrapper
        .findAll('button')
        .find((button) => button.text().includes('重新安装'))
      await reinstallButton!.trigger('click')
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()

      // 老桥：installed 但不带 current_version
      fakeSocket.onmessage?.({
        data: JSON.stringify({ type: 'acli_sync_result', status: 'installed' }),
      })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(10)
      await flushPromises()

      const card = wrapper.find('.lc-reinstall-status')
      expect(card.text()).toContain('acli 强制重装成功')
      expect(card.text()).not.toContain('1.0.1')
      expect(card.text()).toContain('未能从安装回包读到版本号')
      // 结果态也要有可点的重探入口，不能只留一句"点下方"却无按钮
      expect(
        card.findAll('button').some((button) => button.text().includes('重新探测')),
      ).toBe(true)
    } finally {
      wrapper.unmount()
      confirmSpy.mockRestore()
      vi.useRealTimers()
      localStorage.clear()
    }
  })

  // 对抗审查：组件实例在切换工单时被复用（App.vue 未按 caseId 加 key）。
  // 不按新工单重读，就会把上一单的"重装成功"显示到新工单上。
  it('切换工单后不显示上一单的重装结论', async () => {
    localStorage.clear()
    localStorage.setItem(
      'hci_acli_reinstall_status:Q2026102300001',
      JSON.stringify({
        phase: 'installed',
        message: '已用平台版本强制覆盖安装',
        percent: 100,
        startedAt: Date.now() - 60 * 1000,
        finishedAt: Date.now() - 30 * 1000,
        version: '1.0.3',
        buildTime: '',
        traceId: 'lc-reinstall-case-a',
        nodeIp: '172.28.25.1',
      }),
    )
    connectSsh()
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 0, items: [] } as any)
    const wrapper = mountPanel()
    try {
      await flushPromises()
      await flushPromises()
      expect(wrapper.find('.lc-reinstall-status').text()).toContain('1.0.3')
      await wrapper.setProps({ caseId: 'Q2026102300002' })
      await flushPromises()
      await flushPromises()
      expect(wrapper.find('.lc-reinstall-status').exists()).toBe(false)
    } finally {
      wrapper.unmount()
      localStorage.clear()
    }
  })

  // 回归：两抽屉同时展开时左栏被压到 500px 上下，
  // descriptions 固定 2 列会把「发起节点」压成一字一行。列数必须跟随抽屉宽度。
  it('描述表列数随抽屉宽度切换：窄容器单列、宽容器两列', async () => {
    const probeResult = {
      architecture: 'x86_64',
      acli_installed: true,
      acli_version: '1.0.0',
      available_mb: 1024,
      hosts: [],
    }
    // 描述表只在 probe 成功后渲染：先推一帧探测结果，再断言列数
    const mountAndProbe = async (width: number) => {
      mockStore.leftPanelWidth = width
      const wrapper = mountPanel()
      await flushPromises()
      await new Promise((resolve) => setTimeout(resolve, 5))
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result',
          log_action: 'probe',
          status: 'ok',
          log_data: probeResult,
        }),
      })
      await flushPromises()
      return wrapper
    }

    const narrow = await mountAndProbe(460)
    const narrowDescs = narrow.findAll('.desc-stub')
    expect(narrowDescs).toHaveLength(1)
    expect(narrowDescs[0].attributes('data-column')).toBe('1')
    narrow.unmount()

    const wide = await mountAndProbe(620)
    const wideDescs = wide.findAll('.desc-stub')
    expect(wideDescs).toHaveLength(1)
    expect(wideDescs[0].attributes('data-column')).toBe('2')
    wide.unmount()
  })

  it('故障场景使用勾选框全量展示，不渲染下拉框', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    const moduleGroup = wrapper.find('.lc-module-group')
    expect(moduleGroup.exists()).toBe(true)
    // 内置目录至少 8 项，且必须一次全部渲染出来
    expect(moduleGroup.findAll('.cbx').length).toBeGreaterThanOrEqual(8)
    expect(wrapper.html()).not.toContain('el-select')
  })

  // ── 故障场景字典（平台维护的文案）────────────────────────────────────────
  // 这一组锁的是「能力边界在集群、展示文案在平台」这个分层：
  // 早期界面写着“目录来自集群 acli”，让客户以为连场景说明也是集群给的。

  // 合成字典：线上 seed 里**没有任何互斥项**（other 已确认为叠加语义），
  // 这里故意把 other 置 exclusive 只为锁住“互斥机制按字典数据驱动”这条能力。
  const scenarioDictFixture = [
    {
      value: 'other',
      label: '默认收集专项',
      summary: '不收集上述场景日志',
      collects: '基础系统日志',
      typical_symptoms: '尚未定位到具体方向',
      duration_hint: null,
      exclusive: true,
      sort_order: 10,
      enabled: true,
    },
    {
      value: 'vm_suspend',
      label: '虚拟机挂起恢复专项',
      summary: '挂起失败或恢复失败的专项日志',
      collects: 'VMS 进程日志、虚拟机配置',
      typical_symptoms: '虚拟机卡在挂起中',
      duration_hint: '单天约 4 分钟',
      exclusive: false,
      sort_order: 20,
      enabled: true,
    },
  ]

  async function mountAndProbe({
    modules,
    catalogSource = 'acli_help',
    nodeModules,
  }: {
    modules: Array<{ value: string; label: string }>
    catalogSource?: string
    nodeModules?: string[]
  }) {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.1',
          available_mb: 20480,
          log_server_reachable: true,
          http_code: 200,
          catalog_source: catalogSource,
          modules,
          hosts: [],
          ...(nodeModules ? { node_modules: nodeModules } : {}),
        },
      }),
    })
    await flushPromises()
    return wrapper
  }

  it('字典合并：能力边界取 probe，文案与顺序取字典，未维护项追加在尾部', async () => {
    vi.mocked(logCollectApi.listScenarios).mockResolvedValue(scenarioDictFixture)
    const wrapper = await mountAndProbe({
      modules: [
        { value: 'vm_suspend', label: '虚拟机挂起专项' },
        { value: 'network', label: '网络专项' },
        { value: 'other', label: '默认收集专项（不收集上述场景日志）' },
      ],
    })

    const items = wrapper.find('.lc-module-group').findAll('.cbx')
    // 顺序取字典 sort_order（other=10 先于 vm_suspend=20），字典缺失项按 probe 原序排尾
    expect(items.map((item) => item.attributes('data-value'))).toEqual([
      'other',
      'vm_suspend',
      'network',
    ])
    // 文案取字典（不再是 bridge 的短名）
    expect(wrapper.text()).toContain('虚拟机挂起恢复专项')
    expect(wrapper.text()).toContain('挂起失败或恢复失败的专项日志')
    // 字典维护状态是平台内部实现细节，不再暴露给客户面板
    expect(wrapper.text()).not.toContain('平台尚未维护说明')
  })

  it('能力边界只认 probe：字典有、集群没返回的枚举不得展示', async () => {
    vi.mocked(logCollectApi.listScenarios).mockResolvedValue(scenarioDictFixture)
    const wrapper = await mountAndProbe({
      modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
    })

    const values = wrapper
      .find('.lc-module-group')
      .findAll('.cbx')
      .map((item) => item.attributes('data-value'))
    // other 只在字典里、不在集群目录里 ⇒ 展示它等于承诺一个 create 必然失败的选项
    expect(values).toEqual(['vm_suspend'])
  })

  // 能力门禁（Q2026112600025）：节点 help 没列出的专项不展示、不可提交。
  // 展示即承诺「点开始收集能跑起来」，不能再用「可能不支持但仍可勾选」的警示
  // 把失败风险转嫁给用户。
  it('节点 help 未列出的 core 不展示，已列出的 vm_suspend 正常展示', async () => {
    vi.mocked(logCollectApi.listScenarios).mockResolvedValue(scenarioDictFixture)
    const wrapper = await mountAndProbe({
      modules: [
        { value: 'vm_suspend', label: '虚拟机挂起专项' },
        { value: 'core', label: 'core 文件专项' },
      ],
      nodeModules: ['vm_suspend'],
    })

    const group = wrapper.find('.lc-module-group')
    expect(group.find('.cbx[data-value="core"]').exists()).toBe(false)
    expect(group.find('.cbx[data-value="vm_suspend"]').exists()).toBe(true)
    // 也不应再渲染"可能不支持"的徽标或汇总提示
    expect(wrapper.text()).not.toContain('节点可能不支持')
    expect(wrapper.text()).not.toContain('节点 help 未列出专项')
  })

  it('节点 help 已列出 core 时正常展示且可选', async () => {
    vi.mocked(logCollectApi.listScenarios).mockResolvedValue(scenarioDictFixture)
    const wrapper = await mountAndProbe({
      modules: [
        { value: 'vm_suspend', label: '虚拟机挂起专项' },
        { value: 'core', label: 'core 文件专项' },
      ],
      nodeModules: ['vm_suspend', 'core'],
    })

    const group = wrapper.find('.lc-module-group')
    const core = group.find('.cbx[data-value="core"]')
    expect(core.exists()).toBe(true)
    expect(core.attributes('data-disabled')).toBe('0')
    await core.trigger('click')
    await flushPromises()
    expect(group.find('.cbx[data-value="core"]').attributes('data-checked')).toBe('1')
  })

  it('node_modules 缺省（旧 bridge / 内置兜底）时保持原目录，不凭猜测删项', async () => {
    const wrapper = await mountAndProbe({
      modules: [{ value: 'core', label: 'core 文件专项' }],
    })
    expect(wrapper.find('.lc-module-group').find('.cbx[data-value="core"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('节点可能不支持')
  })

  it('exclusive 双向互斥：选中普通项时互斥项禁用，选中互斥项时其它项全禁用', async () => {
    vi.mocked(logCollectApi.listScenarios).mockResolvedValue(scenarioDictFixture)
    const wrapper = await mountAndProbe({
      modules: [
        { value: 'vm_suspend', label: '虚拟机挂起专项' },
        { value: 'other', label: '默认收集专项' },
      ],
    })

    const group = wrapper.find('.lc-module-group')
    const other = group.find('.cbx[data-value="other"]')
    const suspend = group.find('.cbx[data-value="vm_suspend"]')

    // 默认勾选 vm_suspend（首个非互斥项）⇒ other 必须禁用
    expect(suspend.attributes('data-checked')).toBe('1')
    expect(other.attributes('data-disabled')).toBe('1')

    // 取消勾选全部具体专项后，互斥项才重新可选（空选语义）
    await suspend.trigger('click')
    await flushPromises()
    expect(group.find('.cbx[data-value="other"]').attributes('data-disabled')).toBe('0')

    // 勾上 other ⇒ 具体专项反过来被禁用，两个方向都不能同时成立
    await group.find('.cbx[data-value="other"]').trigger('click')
    await flushPromises()
    expect(group.find('.cbx[data-value="other"]').attributes('data-checked')).toBe('1')
    expect(group.find('.cbx[data-value="vm_suspend"]').attributes('data-disabled')).toBe('1')
  })

  it('字典为空时回落 bridge 短名，不暴露平台维护状态', async () => {
    const wrapper = await mountAndProbe({
      modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
    })

    expect(wrapper.find('.lc-module-group').text()).toContain('虚拟机挂起专项')
    expect(wrapper.text()).not.toContain('平台场景字典暂未维护')
  })

  it('字典接口失败不阻塞探测', async () => {
    vi.mocked(logCollectApi.listScenarios).mockRejectedValue(new Error('503'))
    const wrapper = await mountAndProbe({
      modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
    })

    // 探测结论仍然落地（右侧“环境探测”区）
    expect(wrapper.find('.lc-probe').text()).toContain('1.0.1')
    expect(wrapper.text()).not.toContain('场景说明暂不可用')
    expect(wrapper.find('.lc-module-group').findAll('.cbx').length).toBe(1)
  })

  it('来源文案只保留能力出处，不再解释文案出处', async () => {
    vi.mocked(logCollectApi.listScenarios).mockResolvedValue(scenarioDictFixture)
    const wrapper = await mountAndProbe({
      modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
    })

    const text = wrapper.text()
    expect(text).not.toContain('目录来自集群')
    expect(text).toContain('可选场景由集群 acli 提供')
    expect(text).not.toContain('场景说明来自平台字典')
  })

  it('空选时提示按默认收集专项下发', async () => {
    vi.mocked(logCollectApi.listScenarios).mockResolvedValue(scenarioDictFixture)
    const wrapper = await mountAndProbe({
      modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
    })

    const suspend = wrapper.find('.lc-module-group .cbx[data-value="vm_suspend"]')
    expect(suspend.attributes('data-checked')).toBe('1')
    await suspend.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('未选择场景时按「默认收集专项」下发')
  })

  it('探测返回节点清单后，目标主机以勾选框展示全部节点及主控标记', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.1',
          available_mb: 20480,
          log_server_reachable: true,
          http_code: 200,
          catalog_source: 'acli_help',
          modules: [
            { value: 'vm_suspend', label: '虚拟机挂起专项' },
            { value: 'host_offline', label: '主机离线专项' },
          ],
          hosts: [
            { ip: '172.28.25.1', name: 'node-1', master: true },
            { ip: '172.28.25.2', name: 'node-2', master: false },
          ],
        },
      }),
    })
    await flushPromises()

    const hostGroup = wrapper.find('.lc-host-group')
    expect(hostGroup.exists()).toBe(true)
    expect(hostGroup.findAll('.cbx').length).toBe(2)
    expect(hostGroup.text()).toContain('172.28.25.2（node-2）')
    expect(hostGroup.text()).toContain('主控')
    // 全选时后端契约仍是 all，界面必须显示"已全选"
    expect(wrapper.text()).toContain('已全选')
  })

  // 回归：acli 版本必须显示完整事实（版本 + 编译时间），并说明这份结论来自哪个二进制。
  // 现场问题：面板只显示 1.0.0，运维手敲 `acli --version` 是 1.0.1，无法判断差异来源。
  it('acli 展示版本 + build，并附上实际命中的二进制路径', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'aarch64',
          acli_installed: true,
          acli_version: '1.0.1',
          acli_build_time: '2026-09-15 21:00:04',
          acli_binary: '/sf/bin/acli',
          available_mb: 60989,
          log_server_reachable: true,
          http_code: 200,
          catalog_source: 'acli_help',
          modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
          hosts: [],
        },
      }),
    })
    await flushPromises()

    const probe = wrapper.find('.lc-probe')
    expect(probe.text()).toContain('1.0.1 (build 2026-09-15 21:00:04)')
    expect(wrapper.text()).toContain('/sf/bin/acli')
    expect(wrapper.text()).toContain('重新探测')
  })

  it('后端未回传 build 时只显示版本号，不出现 undefined', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.0',
          available_mb: 1024,
          log_server_reachable: false,
          http_code: 0,
          catalog_source: 'platform_default',
          modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
          hosts: [],
        },
      }),
    })
    await flushPromises()

    const probe = wrapper.find('.lc-probe').text()
    expect(probe).toContain('1.0.0')
    expect(probe).not.toContain('undefined')
    expect(probe).not.toContain('build')
  })

  // 回归：节点清单唯一来源是 `acli platform node list`，acli 未安装时清单必然为空。
  // 旧文案「请按 acli -i 格式手填 IP」把内部参数名写给用户，既没说清原因，也没给可照抄的格式。
  it('acli 未安装导致清单为空时，提示给的是原因与填写格式，不是内部参数名', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'aarch64',
          acli_installed: false,
          acli_version: '',
          available_mb: 61020,
          log_server_reachable: true,
          http_code: 200,
          catalog_source: 'platform_default',
          modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
          hosts: [],
        },
      }),
    })
    await flushPromises()

    const hint = wrapper.findAll('.lc-hint').map((node) => node.text()).join(' | ')
    expect(hint).not.toContain('acli -i')
    // 必须给出可直接照抄的示例，而不是让用户猜格式
    expect(hint).toContain('192.0.2.11,192.0.2.12')
    // 必须说清"为什么没有清单"，避免用户误判为平台故障
    expect(hint).toContain('acli 未安装')
  })

  // 「建议路径」取值的唯一出口：表格里的那一格。取值定死两个字符串，
  // 不加「（建议）」「待探测」之类修饰——探测结论已经由「是哪一个」说清楚。
  const suggestedPathText = (wrapper: any): string => {
    const cell = wrapper
      .findAll('.desc-item')
      .find((node: any) => node.find('.desc-label').text() === '建议路径')
    return cell ? cell.find('.desc-val').text() : ''
  }

  // 同一张表的两格来自不同事实源：HCI 版本取环境上下文（建单时采集），
  // acli 版本取本次探测快照。两个标签必须与界面口径一致，旧标签不能残留。
  const probeCellText = (wrapper: any, label: string): string => {
    const cell = wrapper
      .findAll('.desc-item')
      .find((node: any) => node.find('.desc-label').text() === label)
    return cell ? cell.find('.desc-val').text() : ''
  }

  it('探测表格显示「版本架构」和「acli版本」两个标签', async () => {
    mockStore.environmentContext = { env_info: { hci_version: '6.10.0_R2' } }
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    replyProbe({ status: 'ok', log_data: probePayload() })
    await flushPromises()

    expect(probeCellText(wrapper, '版本架构')).toBe('HCI 6.10.0_R2 / x86_64')
    expect(probeCellText(wrapper, 'acli版本')).toContain('1.0.1 (build 2026-09-20 17:22:30)')
    // 旧标签必须彻底消失，不能出现两行都讲架构/acli 的重复信息
    expect(probeCellText(wrapper, '架构')).toBe('')
    expect(probeCellText(wrapper, 'acli')).toBe('')
    wrapper.unmount()
  })

  it('环境上下文缺失或 hci_version 类型异常时，「版本架构」只显示架构', async () => {
    const mountWithProbe = async () => {
      const wrapper = mountPanel()
      await flushPromises()
      await new Promise((resolve) => setTimeout(resolve, 5))
      replyProbe({ status: 'ok', log_data: probePayload() })
      await flushPromises()
      return wrapper
    }

    // 未采集环境数据（手工指定工单号/采集失败）
    let wrapper = await mountWithProbe()
    expect(probeCellText(wrapper, '版本架构')).toBe('x86_64')
    expect(wrapper.text()).not.toContain('[object Object]')
    wrapper.unmount()

    // 上游把 hci_version 写成对象：不能把对象插值进界面
    mockStore.environmentContext = { env_info: { hci_version: { unexpected: true } } }
    wrapper = await mountWithProbe()
    expect(probeCellText(wrapper, '版本架构')).toBe('x86_64')
    expect(wrapper.text()).not.toContain('[object Object]')
    wrapper.unmount()
  })

  // 回归（Q2026102801062）：内网 HCI 连不上日志服务器是最常见的现场，不是故障。
  // 契约：探测结果只体现在「建议路径」的取值 + 交付路径的默认值/可选性上，
  // 不再额外弹一条需要用户判读的告警。
  it('日志服务器不可达时默认选 P2 且 P1 置灰，不额外弹告警', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    replyProbe({
      status: 'ok',
      log_data: probePayload({
        log_server_reachable: false,
        log_server_http_code: 0,
        note: 'curl 探测失败（连续 3 次）：000 5.001368',
      }),
    })
    await flushPromises()

    // 不能多出第二条文案：探测结果只靠「建议路径」说话
    const alerts = wrapper.findAll('.lc-prepare').map((node) => node.text())
    expect(alerts.some((text) => text.includes('日志服务器'))).toBe(false)
    expect(suggestedPathText(wrapper)).toBe('P2 经平台中转')

    // 默认落在 P2；P1 因为必然失败而被禁选（点了也不变）
    expect(wrapper.find('.radio-btn[data-value="P2"]').classes()).toContain('is-active')
    const p1 = wrapper.find('.radio-btn[data-value="P1"]')
    expect(p1.attributes('data-disabled')).toBe('1')
    await p1.trigger('click')
    expect(wrapper.find('.radio-btn[data-value="P1"]').classes()).not.toContain('is-active')
    expect(wrapper.find('.radio-btn[data-value="P2"]').classes()).toContain('is-active')
  })

  it('日志服务器可达时默认选 P1，用户改选 P2 后不被重探覆盖', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    replyProbe({ status: 'ok', log_data: probePayload({ log_server_http_code: 200 }) })
    await flushPromises()

    expect(suggestedPathText(wrapper)).toBe('P1 直传日志服务器')
    expect(wrapper.find('.radio-btn[data-value="P1"]').classes()).toContain('is-active')
    // 可达才能手选：P2 是备选，不是默认
    expect(wrapper.find('.radio-btn[data-value="P1"]').attributes('data-disabled')).toBe('0')

    await wrapper.find('.radio-btn[data-value="P2"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.radio-btn[data-value="P2"]').classes()).toContain('is-active')

    // 再次探测（结论不变）：用户已明确选的路径不能被默认值改回去
    const reprobe = wrapper.findAll('button').find((item) => item.text() === '重新探测')
    await reprobe!.trigger('click')
    await flushPromises()
    replyProbe({ status: 'ok', log_data: probePayload({ log_server_http_code: 200 }) })
    await flushPromises()
    expect(wrapper.find('.radio-btn[data-value="P2"]').classes()).toContain('is-active')
  })

  // 5xx 也归入「不可达」：「所有异常一律 P2 + P1 置灰」不能让用户去分辨 HTTP 码
  it('日志服务器回 5xx 时同样默认 P2、P1 置灰，不向用户解释 HTTP 码', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    replyProbe({
      status: 'ok',
      log_data: probePayload({ log_server_reachable: false, log_server_http_code: 502 }),
    })
    await flushPromises()

    expect(suggestedPathText(wrapper)).toBe('P2 经平台中转')
    expect(wrapper.find('.radio-btn[data-value="P2"]').classes()).toContain('is-active')
    expect(wrapper.find('.radio-btn[data-value="P1"]').attributes('data-disabled')).toBe('1')
    // HTTP 码属于排障信息，不进入面板文案
    expect(wrapper.text()).not.toContain('HTTP 502')
  })

  // 回归：探测先判不可达（程序置 P2）后又查到可达时，默认值必须回到 P1。
  // 旧实现用 `!pathMode` 做门槛，会永久停在比实际能力差一跳的 P2 上。
  it('重探恢复可达后，未被手改的默认路径回到 P1', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    replyProbe({
      status: 'ok',
      log_data: probePayload({ log_server_reachable: false, log_server_http_code: 0 }),
    })
    await flushPromises()
    expect(wrapper.find('.radio-btn[data-value="P2"]').classes()).toContain('is-active')

    const reprobe = wrapper.findAll('button').find((item) => item.text() === '重新探测')
    await reprobe!.trigger('click')
    await flushPromises()
    replyProbe({ status: 'ok', log_data: probePayload({ log_server_http_code: 200 }) })
    await flushPromises()

    expect(suggestedPathText(wrapper)).toBe('P1 直传日志服务器')
    expect(wrapper.find('.radio-btn[data-value="P1"]').classes()).toContain('is-active')
    expect(wrapper.find('.radio-btn[data-value="P1"]').attributes('data-disabled')).toBe('0')
  })

  // 「（建议）」「待探测」这类修饰一旦回到表格里，说明取值不再定死两个。
  it('建议路径的取值不带任何修饰词', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    replyProbe({ status: 'ok', log_data: probePayload({ log_server_http_code: 200 }) })
    await flushPromises()

    expect(suggestedPathText(wrapper)).toBe('P1 直传日志服务器')
    expect(wrapper.text()).not.toContain('（建议）')
    expect(wrapper.text()).not.toContain('待探测')
  })

  // spc 场景：采集成功 ≠ 节点已收拾干净。core.json 被平台清单覆写过，没还原回来
  // 就没人知道下一次采集读的是谁的定义，所以结果页必须独立展示并允许重试。
  it('结果页展示场景清单还原态并提供重试还原入口', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          restore_status: 'pending',
          spc_slot: 'core',
          spc_hosts: [
            { ip: '172.28.25.1', backup: '/sf/x/spc/core.json.platform.task-1.bak' },
            { ip: '172.28.25.2', backup: '/sf/x/spc/core.json.platform.task-1.bak' },
          ],
        }),
      ],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const result = wrapper.find('.lc-result')
    expect(result.exists()).toBe(true)
    expect(result.text()).toContain('待还原')
    expect(result.text()).toContain('2 台节点使用过平台清单')
    expect(wrapper.findAll('button').map((button) => button.text())).toContain('重试还原')
  })

  // 收集脚本与场景清单是两条独立还原通道：历史任务可能只有 script_codes
  // 而没有逐台回执（修复前未落库），也必须显示未确认状态并允许重试还原。
  it('结果页展示收集脚本还原态与历史缺失回执的重试入口', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          script_codes: ['asyscol'],
          script_restore_status: 'pending',
          script_hosts: [
            { ip: '172.28.25.1', backup: '/sf/x/script/asyscol.platform.task-1.bak' },
          ],
        }),
      ],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const result = wrapper.find('.lc-result')
    expect(result.exists()).toBe(true)
    expect(result.text()).toContain('待还原')
    expect(result.text()).toContain('1 台节点使用过平台脚本')
    expect(wrapper.findAll('button').map((button) => button.text())).toContain('重试还原')
    wrapper.unmount()

    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [taskFixture({ script_codes: ['asyscol'], script_restore_status: 'none' })],
    })
    const legacy = mountPanel()
    await flushPromises()
    await flushPromises()
    expect(legacy.find('.lc-result').text()).toContain('未确认还原')
    expect(legacy.findAll('button').map((button) => button.text())).toContain('重试还原')
    legacy.unmount()
  })

  // 涉及不到节点清单的普通收集不该平白多出一行"待还原"，否则用户会怀疑平台改过文件。
  it('普通 -c 场景不展示场景清单还原行', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [taskFixture()],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const result = wrapper.find('.lc-result')
    expect(result.exists()).toBe(true)
    expect(result.text()).not.toContain('场景清单')
    expect(result.text()).not.toContain('重试还原')
  })

  // 回归：任务状态的真值在平台。完成后关掉抽屉再打开，曾经退回空白表单，用户会以为必须重收。
  it('平台已有已完成任务时优先展示完成结果，而不是默认让用户重新收集', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 2,
      items: [taskFixture()],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const result = wrapper.find('.lc-result')
    expect(result.exists()).toBe(true)
    expect(result.text()).toContain('已完成日志收集')
    expect(result.text()).toContain('P2 经平台中转')
    expect(result.text()).toContain('全部在线节点')
    expect(result.text()).toContain('虚拟机挂起专项')
    expect(result.text()).toContain('/sf/data/local/acli/tasks/Q2026102300001.tar.gz')

    const labels = wrapper.findAll('button').map((button) => button.text())
    expect(labels).toContain('重新收集')
    // 完成态下不应把"再收一次"当成默认动作
    expect(labels).not.toContain('开始收集')
    wrapper.unmount()
  })

  /**
   * 现场回归（Q2026102701193，2026-10-27）：
   * 用户 16:40 发起 P2 采集（16:45 failed），而更早 10:03 发起的 P1 任务 18:05 才完成。
   * 面板原先取"任意一条 completed"，于是展示早上那条 P1 的"已由插件直传"，
   * 用户看到交付路径是 P1，直接质疑"我明明选的 P2，你怎么判的"。
   *
   * 契约：展示**最近一次发起**的终态任务；标题按真实结论渲染；给出记录切换入口。
   */
  it('最新发起的任务失败时展示失败那条，而不是更早的完成记录', async () => {
    const oldCompleted = taskFixture({
      task_id: 'task-old',
      status: 'completed',
      created_at: '2026-10-27T10:03:00+08:00',
      finished_at: '2026-10-27T18:05:00+08:00',
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      delivery_status: 'delivered',
    } as Partial<LogCollectTask>)
    const newFailed = taskFixture({
      task_id: 'task-new',
      status: 'failed',
      created_at: '2026-10-27T16:40:00+08:00',
      finished_at: '2026-10-27T16:45:00+08:00',
      upload_mode: 'bridge_relay',
      delivery_status: 'queued',
    } as Partial<LogCollectTask>)
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 2, items: [oldCompleted, newFailed] })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const result = wrapper.find('.lc-result')
    expect(result.exists()).toBe(true)
    // 标题必须是"失败"，否则用户会以为自己这次成功了
    expect(result.text()).toContain('该工单上次采集失败')
    expect(result.text()).not.toContain('已完成日志收集')
    // 交付路径必须来自最新那条（P2），这正是用户质疑的点
    expect(result.text()).toContain('P2 经平台中转')
    // queued 必须显式化，不能只显示"尚未交付"
    expect(result.text()).toContain('交付已登记但未完成')
    // 记录切换入口：让用户能确认面板说的到底是哪一次
    expect(result.text()).toContain('展示记录')
    expect(wrapper.findAll('button').map((b) => b.text()).join('|')).toContain('P2')
    wrapper.unmount()
  })

  /**
   * 现场回归（2026-11-24 Q2026091700436）：
   * 17:24 任务被判 failed，17:56 平台已核验为 completed/100/delivered 并落库归档件；
   * 结果态的终态对账只有 30s × 4 ≈ 2 分钟预算，早已停跳；用户「重新登录」后重开面板，
   * 旧实现直接复用内存快照，界面仍显示 17:24 的失败（case-service 侧 17:58 之后
   * 对该任务没有任何 GET 请求，证明界面根本没再问过平台）。
   *
   * 契约：每次打开面板都必须重读平台快照，且不依赖 SSH 连接。
   */
  it('重开面板时重读平台快照：关闭期间被纠正的失败结论必须更新', async () => {
    const failed = taskFixture({
      task_id: 'task-stale',
      status: 'failed',
      progress: 85,
      error_code: 'LC-PLUGIN-010',
      error_message: '采集未完成',
      finished_at: '2026-11-24T17:24:43+08:00',
      upload_mode: 'acli_direct',
      delivery_status: 'none',
    } as Partial<LogCollectTask>)
    const corrected = taskFixture({
      task_id: 'task-stale',
      status: 'completed',
      progress: 100,
      finished_at: '2026-11-24T17:56:19+08:00',
      archive_size: 10563438951,
      upload_mode: 'acli_direct',
      delivery_status: 'delivered',
    } as Partial<LogCollectTask>)
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [failed] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(corrected)

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()
    // 首屏按 listTasks 的结论展示失败
    expect(wrapper.find('.lc-result').text()).toContain('该工单上次采集失败')

    // 收起面板（真实场景：用户去看别的页面/重连 SSH）后再打开
    await wrapper.setProps({ modelValue: false })
    await flushPromises()
    vi.mocked(logCollectApi.getTask).mockClear()
    await wrapper.setProps({ modelValue: true })
    await flushPromises()
    await flushPromises()

    // 必须真的问过平台，而不是复用内存快照
    expect(vi.mocked(logCollectApi.getTask)).toHaveBeenCalledWith('task-stale')
    const result = wrapper.find('.lc-result')
    expect(result.text()).not.toContain('该工单上次采集失败')
    // 结论必须换成纠正后的成功态。这里刻意不断言具体时刻：渲染走本地时区，
    // CI（UTC）与本机（+08）会得到不同字符串，钉死时间等于给未来加一个时区坑。
    expect(result.text()).toContain('该工单已完成日志收集')
    wrapper.unmount()
  })

/**
 * 现场回归（2026-11-06 Q2026110600112）：现场上行塌到 19 KB/s，1.81 GiB 的包
 * 233 片只传上去 19 片就再没动，但界面全程只说「交付已登记但未完成」。
 * 用户既看不到进度，也无法判断该继续等还是该处理——这正是要修的可观测性黑洞。
 */
it('交付 queued 且平台已收到分片时，显示真实片数与停滞提示', async () => {
  vi.mocked(logCollectApi.listTasks).mockResolvedValue({
    total: 1,
    items: [
      taskFixture({
        task_id: 'task-weak-net',
        status: 'completed',
        progress: 100,
        finished_at: '2026-11-06T19:07:00+08:00',
        upload_mode: 'bridge_relay',
        delivery_status: 'queued',
        detail: {
          upload_progress: {
            uploaded: 19,
            total: 233,
            chunk_size: 8388608,
            updated_at: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
          },
        },
      } as Partial<LogCollectTask>),
    ],
  })

  const wrapper = mountPanel()
  await flushPromises()
  await flushPromises()

  const text = wrapper.find('.lc-result').text()
  expect(text).toContain('平台已收到 19/233 片')
  expect(text).toContain('链路可能已停滞')
  // 必须同时告诉用户"不用重新采集"：这是现场最容易误操作的一步。
  expect(text).toContain('无需重新采集')
  wrapper.unmount()
})

  /**
   * 现场回归（截图二，2026-10-28）：P1 采集中途失败（66%、5/6 节点失败），
   * 平台判 failed。结果卡原先按 upload_mode=acli_direct 把"无产物"讲成
   * "直传后压缩包已删除 / 由插件上传后自动清理"——可 P1 从头到尾没发生，
   * 这是把失败解释成"成功后的清理"。契约：失败任务必须按终态说，不套用 P1 成功叙事。
   */
  it('失败的 P1 任务不把无产物讲成"直传后已删除"', async () => {
    const failedP1 = taskFixture({
      task_id: 'task-failed-p1',
      status: 'failed',
      created_at: '2026-10-28T09:50:00+08:00',
      finished_at: '2026-10-28T09:55:00+08:00',
      upload_mode: 'acli_direct',
      delivery_status: undefined,
      archive_size: 0,
      archive_path: '',
    } as Partial<LogCollectTask>)
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [failedP1] })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const result = wrapper.find('.lc-result')
    expect(result.exists()).toBe(true)
    const text = result.text()
    // 失败终态：这三条必须按"失败"措辞，禁止 P1 成功叙事
    expect(text).toContain('本次采集失败，未产出压缩包')
    expect(text).toContain('采集未成功，无产物')
    expect(text).toContain('采集失败，未归档')
    // 不得再出现把失败解释成"上传成功后自删"的话术
    expect(text).not.toContain('直传后压缩包已删除')
    expect(text).not.toContain('由插件上传后自动清理')
    wrapper.unmount()
  })

  /**
   * 回归（2026-11-12 Q2026110302155）：失败态原先只有一句「日志收集失败」，
   * 客户既不知道是哪台节点、哪一步，也不知道该查网络还是查专项配置。
   * 契约：有规范码时，诊断卡必须同时给出「码 + 结论 + 如何检查 + 如何处理」。
   */
  it('失败态按 error_code 展示结论、检查与处理建议', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-SPC-006',
          error_message: '场景清单写入未通过（目标 3 台，成功 1 台）：172.28.24.2 — 节点 SSH 连接失败',
        } as Partial<LogCollectTask>),
      ],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const diagnosis = wrapper.find('.lc-diagnosis')
    expect(diagnosis.exists()).toBe(true)
    const text = diagnosis.text()
    expect(text).toContain('目标节点 SSH 连接失败')
    expect(text).toContain('LC-SPC-006')
    expect(text).toContain('172.28.24.2')
    expect(text).toContain('如何检查')
    expect(text).toContain('如何处理')
    // 不能把"节点不可达"又当成唯一解释糊弄过去
    expect(text).not.toBe('日志收集失败')
    // 顶部横幅同样要精确：带码、带结论、给顺序，不能劝用户"再试一次"
    const headline = wrapper.find('.lc-result').text()
    expect(headline).toContain('LC-SPC-006')
    expect(headline).toContain('目标节点 SSH 连接失败')
    expect(headline).toContain('如何检查')
    expect(headline).not.toContain('再试一次')
    wrapper.unmount()
  })

  /**
   * 未知码不能编造原因，必须明确指向任务详情并劝阻反复重试。
   */
  it('失败态没有可识别错误码时指向任务详情，不臆造原因', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          status: 'failed',
          error_code: 'LC-UNKNOWN-999',
          error_message: '',
        } as Partial<LogCollectTask>),
      ],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const text = wrapper.find('.lc-diagnosis').text()
    expect(text).toContain('LC-UNKNOWN-999')
    expect(text).toContain('任务详情')
    // Q2026120301306：兜底文案从"不要反复重试"升级为可执行的处置建议，
    // 打包失败时先精简所选专项，避免在原配置上反复重试覆盖现场。
    expect(text).toContain('精简所选专项')
    expect(text).toContain('不要在原配置上反复重试')
    wrapper.unmount()
  })

  /**
   * 回归（2026-11-06 Q2026110600940）：P2 完成后 `archive_path` 是平台对象 key，
   * 旧结果态曾把它拼进删除命令，用户不懂后台字段，照着执行可能误删文件。
   * 用户要求：只给准确路径、不给任何删除命令，由用户自行确认处理。
   * 契约：只有服务端核到节点侧证据时才展示路径，且必须是节点绝对路径。
   */
  it('P2 结果态只在有节点侧证据时展示准确的节点路径，且不出现删除命令', async () => {
    const trusted = '/sf/data/local/acli/tmp/data/log_collect/Q2026102300001.zip'
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [taskFixture({ node_archive_path: trusted })],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain(trusted)
    expect(text).toContain('自行处理')
    expect(text).not.toMatch(/\brm\b|\bdel\b|\bremove\b/i)
    wrapper.unmount()
  })

  it('P2 结果态没有可信节点路径时不显示清理提示，也不出现删除命令', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          // 模拟真实的平台对象 key
          archive_path: 'Q2026102300001/task-1.zip',
          node_archive_path: null,
        }),
      ],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const text = wrapper.text()
    expect(text).not.toContain('不提供路径')
    expect(text).not.toContain('平台保留副本供回看')
    expect(text).not.toContain('/sf/data/local/acli/tmp/data/log_collect/')
    expect(text).not.toMatch(/\brm\b|\bdel\b|\bremove\b/i)
    wrapper.unmount()
  })

  // 回归（2026-11-16 Q2026111600624）：node_archive_path 缺失很常见，
  // 但 task.archive_path 落的就是节点绝对路径，必须作为兜底来源展示。
  it('P2 结果态 archive_path 是节点绝对路径时也能展示清理提示', async () => {
    const nodePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026102300001.zip'
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [taskFixture({ archive_path: nodePath, node_archive_path: null })],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain(nodePath)
    expect(text).toContain('自行处理')
    expect(text).not.toContain('请勿触碰')
    expect(text).not.toMatch(/\brm\b|\bdel\b|\bremove\b/i)
    wrapper.unmount()
  })

  // 现场反馈：产物位置是长路径，排在右列会把行高撑成两行且右侧留白；
  // 换成「产物位置在左、归档状态在右」后路径靠左读，短文案收口在右。
  it('结果态字段顺序把产物位置排在归档状态之前', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [taskFixture()] })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const labels = wrapper.findAll('.desc-label').map((node) => node.text())
    // 完整性排最后：它是"归档之后还有没有对账"的补充结论，不能挤占产物/归档主信息。
    expect(labels.slice(-3)).toEqual(['产物位置', '归档状态', '完整性'])
    // 大小正常展示成 MB，不再落到「未记录」
    expect(wrapper.text()).toContain('100.0 MB')
    wrapper.unmount()
  })

  // 对抗性审查：没有基线时必须显性说"未校验"，不能留空或写成已校验——
  // 空白会被用户读成"没问题"，而这正是旧链路最大的隐患。
  it('完整性未校验时给出显性否定文案', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [taskFixture()] })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('未校验源包')
    expect(wrapper.text()).not.toContain('已校验：源包摘要与平台副本一致')
    wrapper.unmount()
  })

  it('完整性 verified 时展示已校验', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [taskFixture({ integrity_state: 'verified' })],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('已校验：源包摘要与平台副本一致')
    wrapper.unmount()
  })

  // P1 的大小只能在上传窗口内 stat 到，插件删包后就永久缺失；
  // 文案必须说明原因，否则用户会以为平台漏采。
  it('P1 直传未量到压缩包大小时给出原因文案', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          upload_mode: 'acli_direct',
          remote_url: 'http://172.28.25.1:5888/upload',
          archive_path: '/sf/data/local/acli/tmp/data/log_collect/Q2026102300001.zip',
          archive_size: null,
          archive_sha256: null,
          relay_status: 'none',
        }),
      ],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const sizeItem = wrapper.findAll('.desc-item').find((node) => node.text().includes('压缩包大小'))
    expect(sizeItem?.text()).toContain('未记录（直传后压缩包已删除）')
    wrapper.unmount()
  })

  /**
   * 现场回归（工单 Q2026110300988，2026-11-03）：
   * 客户机 C 盘写满，88 MB 的包只写进 9.3 MB 就 ENOSPC，界面却只显示
   * 「交付失败（可点「上传到平台」重传）」——用户不知道要清哪台机器的哪个目录。
   * 契约：磁盘满必须把清理路径与所需空间摆到眼前，且明确"不会重新采集"。
   */
  it('交付失败原因是客户机磁盘满时展示清理指引（LC-TRANSFER-008）', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          upload_mode: 'bridge_relay',
          delivery_status: 'failed',
          error_code: 'LC-TRANSFER-008',
          error_message:
            '客户机磁盘空间不足：本地副本还需 92.1 MiB，目标目录当前可用 8.9 MiB（C:\\Users\\luo\\AppData\\Local\\Temp\\hci-log-collect\\c4b64715.zip），已写入 8.9 MiB；请清理该目录后点「上传到平台」重试，无需重新采集',
        } as Partial<LogCollectTask>),
      ],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('客户机磁盘空间不足')
    expect(text).toContain('hci-log-collect')
    expect(text).toContain('无需重新采集')
    // 非磁盘类交付失败仍走原本文案，不能被这条分支吞掉
    wrapper.unmount()
  })

  /**
   * 并发准入（2026-11-03 补齐）：
   * 同机多个交付作业叠加占盘时，处置动作是"等其它任务完成"，不是"清盘"。
   * 两者若共用一套文案，用户会反复清理一个清不出空间的目录。
   */
  it('交付失败原因是并发容量不足时给出等待指引（LC-TRANSFER-009）', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          upload_mode: 'bridge_relay',
          delivery_status: 'failed',
          error_code: 'LC-TRANSFER-009',
          // 不提供 error_message，验证 009 分支自己的兜底文案
          error_message: '',
        } as Partial<LogCollectTask>),
      ],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('其它交付任务在占用本地空间')
    expect(text).toContain('等待其完成')
    expect(text).toContain('无需重新采集')
    // 不能退化成 008 的清盘指引
    expect(text).not.toContain('请清理临时目录')
    wrapper.unmount()
  })

  /**
   * 源包仍在写入（2026-11-04 Q2026110400883）：
   * 采集进度到 100% 但 zip 未收尾，此时建立的会话按旧大小校验，逐片必失败。
   * 处置动作是"等包稳定后重开一次会话"，不能退化成清盘（008）或等其它任务（009）。
   */
  it('交付失败原因是压缩包仍在写入时给出等待稳定指引（LC-TRANSFER-010）', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          upload_mode: 'bridge_relay',
          delivery_status: 'failed',
          error_code: 'LC-TRANSFER-010',
          // 不提供 error_message，验证 010 分支自己的兜底文案
          error_message: '',
        } as Partial<LogCollectTask>),
      ],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('仍在写入')
    expect(text).toContain('不再变化')
    expect(text).toContain('重新采集')
    // 不能退化成清盘/并发占用的指引
    expect(text).not.toContain('请清理临时目录')
    wrapper.unmount()
  })

  it('结果态点「重新收集」回到表单，并保留重新收集入口', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [taskFixture()] })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const button = wrapper.findAll('button').find((item) => item.text() === '重新收集')
    expect(button).toBeTruthy()
    await button!.trigger('click')
    await flushPromises()

    expect(wrapper.find('.lc-result').exists()).toBe(false)
    expect(wrapper.find('.lc-module-group').exists()).toBe(true)
    // 回到表单后会立刻重新探测，按钮文案可能是"正在读取环境…"；
    // 本用例未连接 SSH，主按钮此时是可执行的「连接 SSH」（不再是禁用态）
    const labels = wrapper.findAll('button').map((item) => item.text())
    expect(
      labels.some(
        (text) =>
          text.includes('开始收集') || text.includes('正在读取环境') || text === '连接 SSH',
      ),
    ).toBe(true)
    wrapper.unmount()
  })

  it('重新收集历史任务时，节点不支持的场景被移除且不留在提交集合里', async () => {
    const done = taskFixture({
      status: 'completed',
      progress: 100,
      modules: ['vm_suspend', 'core'],
      finished_at: '2026-11-26T10:14:35Z',
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(done)

    // 先完成探测：节点 help 只有 vm_suspend，没有 core
    const wrapper = await mountAndProbe({
      modules: [
        { value: 'vm_suspend', label: '虚拟机挂起专项' },
        { value: 'core', label: 'core 文件专项' },
      ],
      nodeModules: ['vm_suspend'],
    })

    const button = wrapper.findAll('button').find((item) => item.text() === '重新收集')
    expect(button).toBeTruthy()
    await button!.trigger('click')
    await flushPromises()

    const group = wrapper.find('.lc-module-group')
    expect(group.find('.cbx[data-value="core"]').exists()).toBe(false)
    expect(group.find('.cbx[data-value="vm_suspend"]').exists()).toBe(true)
    // 表单集合本身也不能留下 core（DOM 不渲染不等于提交不会带上）
    expect((wrapper.vm as any).form.modules).not.toContain('core')
    // 用户必须知道历史选择被改过，否则会以为"上次就只收了这些"
    expect(wrapper.text()).toContain('历史任务中的部分场景当前节点不支持')
    wrapper.unmount()
  })

  it('有进行中任务时优先接管，即使该工单已存在完成记录', async () => {
    const running = taskFixture({ task_id: 'task-running', status: 'collecting', progress: 42, finished_at: null })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 2,
      items: [running, taskFixture()],
    })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(running)

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    expect(wrapper.find('.lc-result').exists()).toBe(false)
    expect(wrapper.find('.lc-progress').exists()).toBe(true)
    wrapper.unmount()
  })

  // 回归：进度阶段条原先渲染在表单最底部，抽屉内容一长（探测表 + 表单 + 对账提示）
  // 就得往下滚才能看见"到哪一步了"，等于看不到。位置必须在集群信息表格之后、表单之前。
  it('阶段条位于集群信息表格之后、收集表单之前', async () => {
    const running = taskFixture({ task_id: 'task-running', status: 'collecting', progress: 42, finished_at: null })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [running] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(running)

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    // 先把集群信息表格渲染出来
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.1',
          available_mb: 10240,
          log_server_reachable: true,
          http_code: 200,
          catalog_source: 'acli_help',
          modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
          hosts: [],
        },
      }),
    })
    await flushPromises()

    const probeTable = wrapper.find('.lc-probe').element
    const progress = wrapper.find('.lc-progress').element
    const formGroup = wrapper.find('.lc-module-group').element

    // 表格 → 阶段条 → 表单，顺序不能颠倒
    expect(probeTable.compareDocumentPosition(progress) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(progress.compareDocumentPosition(formGroup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    wrapper.unmount()
  })

  // 2026-10-23 之前完成的任务没有 upload_mode/archive_path（字段是后补的），
  // 结果态必须按 remote_url 兜底成 P1，而不是把内部枚举 none 摆给用户。
  it('老记录缺 upload_mode 时按 remote_url 兜底展示 P1，不暴露内部枚举', async () => {
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({
      total: 1,
      items: [
        taskFixture({
          upload_mode: null,
          archive_path: null,
          archive_size: null,
          archive_sha256: null,
          relay_status: 'none',
          remote_url: 'http://acli.sangfor.com.cn:5888',
        }),
      ],
    })

    const wrapper = mountPanel()
    await flushPromises()
    await flushPromises()

    const text = wrapper.find('.lc-result').text()
    expect(text).toContain('P1 直传日志服务器')
    expect(text).toContain('已由插件直传日志服务器')
    expect(text).toContain('由插件上传后自动清理')
    expect(text).not.toContain('none')
    wrapper.unmount()
  })

  /**
   * 现场回归（工单 Q2026101401683 / 2026-10-26 20:38）：
   * 点「重新收集」后新任务 2.8 秒就被写成 completed，节点上其实还在 0% 采集。
   * 根因是 create 之后 acli 仍打印**上一次任务**的完成报告（两次报告 raw 完全相同），
   * 而旧判据在"包时间缺失（P1 上传后自删）+ total 恰好等于目标节点数"时直接放行。
   *
   * 这里锁定：下发后报告没刷新 → 绝不写 completed。
   */
  /**
   * 现场回归（工单 Q2026111100469 / 2026-11-11）：客户把时间范围选成
   * 2026-05-30 ~ 2026-11-11（166 天），点「开始收集」后前端照发请求，
   * 服务端回 422，界面只有 `Request failed with status code 422`。
   *
   * 契约：跨度超过单次上限必须在**下发前**拦下——既不建任务，也不打开 bridge 通道。
   */
  it('时间跨度超过 30 天时在下发前拦下，不建任务也不发 create', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    vi.mocked(logCollectApi.createTask).mockReset()

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    // 先让按钮退出「正在读取环境」：探测成功 + 节点清单就绪
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.0',
          available_mb: 15480,
          log_server_reachable: true,
          http_code: 200,
          catalog_source: 'acli_help',
          modules: [{ value: 'other', label: '默认场景' }],
          hosts: [{ ip: '172.28.25.1', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()

    wrapper
      .findComponent({ name: 'ElDatePicker' })
      .vm.$emit('update:modelValue', ['2026-05-30', '2026-11-11'])
    await flushPromises()

    const start = wrapper.findAll('button').find((item) => item.text() === '开始收集')
    expect(start).toBeTruthy()
    await start!.trigger('click')
    await flushPromises()

    expect(logCollectApi.createTask).not.toHaveBeenCalled()
    expect(sentMessages.some((item) => item.includes('"log_action":"create"'))).toBe(false)
    wrapper.unmount()
  })

  /**
   * 现场回归（Q2026121500811 / 2026-12-15）：
   * 27.60 免密不可用，用户 12 分钟内连点 4 次「开始收集」，
   * 每次都得到同一条 LC-SPC-007，界面上只有多出来的 failed 行。
   *
   * 契约：参数与上次失败完全一致、且失败原因在节点侧（免密/磁盘/插件）时，
   * 必须在建任务之前把上次的根因摆出来让用户确认，而不是再发一次注定失败的请求。
   * 但**不能硬拦**：用户可能刚补好免密，"已修复，继续下发"必须能走通。
   */
  it('同参且上次失败在节点侧时先确认，取消则不建任务', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '192.168.24.245', port: 22, username: 'root' }
    vi.mocked(logCollectApi.createTask).mockReset()
    const failedTask = taskFixture({
      status: 'failed',
      progress: 0,
      error_code: 'LC-SPC-007',
      error_message: '场景清单写入未通过（目标 2 台，成功 1 台）：192.168.27.60 — 目标节点 SSH 认证失败',
      origin_node_ip: '192.168.24.245',
      modules: ['other'],
      ips: ['all'],
      date_from: '2026-12-14',
      date_to: '2026-12-14',
      finished_at: '2026-12-15T04:33:24Z',
      detail: {
        request: {
          origin_node_ip: '192.168.24.245',
          modules: ['other'],
          date_from: '2026-12-14',
          date_to: '2026-12-14',
          ips: ['all'],
          extra_paths: [],
        },
      },
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [failedTask] } as any)
    // 面板打开时会按 id 恢复这条失败任务（resumeTask → getTask），必须回同一条记录，
    // 否则恢复流程拿到 undefined，表单渲染不出来。
    vi.mocked(logCollectApi.getTask).mockResolvedValue(failedTask)
    // 用户选择"先去处理"：ElMessageBox.confirm reject 即取消
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64', acli_installed: true, acli_version: '1.0.1',
          available_mb: 20480, log_server_reachable: true, http_code: 200,
          catalog_source: 'acli_help',
          modules: [{ value: 'other', label: '默认场景' }],
          hosts: [{ ip: '192.168.24.245', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    // 失败任务会被恢复到结果态；回到表单要沿用户真实路径点「重新收集」。
    const recollect = wrapper.findAll('button').find((item) => item.text() === '重新收集')
    expect(recollect).toBeTruthy()
    await recollect!.trigger('click')
    await flushPromises()

    const start = wrapper.findAll('button').find((item) => item.text() === '开始收集')
    expect(start).toBeTruthy()
    await start!.trigger('click')
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    // 弹窗必须出现，正文要点名上次的码与目标节点
    expect(confirmSpy).toHaveBeenCalled()
    const notice = String(confirmSpy.mock.calls[0][0])
    expect(notice).toContain('LC-SPC-007')
    expect(notice).toContain('192.168.27.60')

    // 取消后：不建任务、不发 create
    expect(logCollectApi.createTask).not.toHaveBeenCalled()
    expect(sentMessages.some((item) => item.includes('"log_action":"create"'))).toBe(false)

    // 取消后必须仍停在可下发状态：按钮不能卡在 loading/探测中，
    // 否则用户修好节点回来会发现面板已经点不动了。
    const startAfter = wrapper.findAll('button').find((item) => item.text() === '开始收集')
    expect(startAfter).toBeTruthy()
    expect(startAfter!.attributes('disabled')).toBeUndefined()
    confirmSpy.mockRestore()
    wrapper.unmount()
  })

  /**
   * 与上一条相反的方向：用户已经修好免密、在弹窗里点「已修复，继续下发」，
   * 必须能真正建任务——否则「重复提示」就变成了「修好了也不让重试」。
   */
  it('同参重复下发时确认继续仍可建任务', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '192.168.24.245', port: 22, username: 'root' }
    const created = taskFixture({ status: 'pending', progress: 0, finished_at: null, archive_path: null })
    vi.mocked(logCollectApi.createTask).mockReset()
    vi.mocked(logCollectApi.createTask).mockResolvedValue(created)
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({ ...created, status: 'collecting' })
    const failedTask = taskFixture({
      status: 'failed',
      progress: 0,
      error_code: 'LC-SPC-007',
      error_message: '目标节点 SSH 认证失败',
      origin_node_ip: '192.168.24.245',
      modules: ['other'],
      ips: ['all'],
      date_from: '2026-12-14',
      date_to: '2026-12-14',
      detail: {
        request: {
          origin_node_ip: '192.168.24.245',
          modules: ['other'],
          date_from: '2026-12-14',
          date_to: '2026-12-14',
          ips: ['all'],
          extra_paths: [],
        },
      },
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [failedTask] } as any)
    vi.mocked(logCollectApi.getTask).mockResolvedValue(failedTask)
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as any)

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64', acli_installed: true, acli_version: '1.0.1',
          available_mb: 20480, log_server_reachable: true, http_code: 200,
          catalog_source: 'acli_help',
          modules: [{ value: 'other', label: '默认场景' }],
          hosts: [{ ip: '192.168.24.245', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    const recollect = wrapper.findAll('button').find((item) => item.text() === '重新收集')
    expect(recollect).toBeTruthy()
    await recollect!.trigger('click')
    await flushPromises()

    const start = wrapper.findAll('button').find((item) => item.text() === '开始收集')
    await start!.trigger('click')
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    // createTask 在下发前的节点对账之后才调用，必须先给一次 progress 基线
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result', log_action: 'progress', status: 'ok',
        log_data: {
          status: '空闲', percent: 0, done: 0, total: 0, node_state: 'none',
          archive_path: '', hosts: [], raw: '状态：节点上没有采集任务',
        },
      }),
    })
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    expect(confirmSpy).toHaveBeenCalled()
    expect(logCollectApi.createTask).toHaveBeenCalled()
    confirmSpy.mockRestore()
    // 本用例真的建了任务：调用历史必须清掉，否则后面断言 calls[0] 的用例
    // 会读到这一次的参数，失败点看起来与它们毫无关系。
    vi.mocked(logCollectApi.createTask).mockClear()
    wrapper.unmount()
  })

  /**
   * 额外路径（acli -p）是本次采集范围的一部分：
   * 必须随 create 下发；非法路径要在提交前拦下 —— 插件把路径直接拼进
   * `cp -r`（未加引号），一个含分号的路径等于在客户节点执行命令。
   */
  it('自定义场景固定 -m other 并把平台签发的配置透传给 bridge', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const configJson = '{"paths":"/sf/log/a"}'
    const configSha256 = 'a'.repeat(64)
    const created = taskFixture({ status: 'pending', progress: 0, finished_at: null, archive_path: null })
    vi.mocked(logCollectApi.createTask).mockResolvedValue({ ...created, config_json: configJson, config_sha256: configSha256 })
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({ ...created, status: 'collecting' })
    vi.mocked(logCollectApi.listCustomScenarios).mockResolvedValue([
      { scenario_id: 'cs-1', revision: 2, label: '存储链路完整取证', summary: '卡慢盘', item_count: 3 },
    ])

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64', acli_installed: true, acli_version: '1.0.1',
          available_mb: 20480, log_server_reachable: false, http_code: 0,
          catalog_source: 'acli_help',
          modules: [{ value: 'other', label: '默认场景' }],
          hosts: [{ ip: '172.28.25.1', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()

    const mode = wrapper.findAll('.radio-btn').find((item) => item.attributes('data-value') === 'custom')
    expect(mode).toBeTruthy()
    await mode!.trigger('click')
    await flushPromises()

    const scenario = wrapper.findAll('.radio-btn').find((item) => item.attributes('data-value') === 'cs-1')
    expect(scenario).toBeTruthy()
    await scenario!.trigger('click')
    await flushPromises()

    wrapper.findComponent({ name: 'ElDatePicker' }).vm.$emit('update:modelValue', ['2026-11-03', '2026-11-05'])
    await flushPromises()

    const start = wrapper.findAll('button').find((item) => item.text() === '开始收集')
    expect(start).toBeTruthy()
    await start!.trigger('click')
    await flushPromises()

    // createTask 在下发前的节点对账之后才调用，必须先给一次 progress 基线
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result', log_action: 'progress', status: 'ok',
        log_data: {
          status: '空闲', percent: 0, done: 0, total: 0, node_state: 'none',
          archive_path: '', hosts: [], raw: '状态：节点上没有采集任务',
        },
      }),
    })
    await flushPromises()

    const payload = vi.mocked(logCollectApi.createTask).mock.calls[0][0]
    expect(payload.custom_scenario_id).toBe('cs-1')
    // config.modules 永不生效，专项必须由 CLI 明确给出
    expect(payload.modules).toEqual(['other'])

    const createMessage = sentMessages.find((item) => item.includes('"log_action":"create"'))
    expect(createMessage).toBeTruthy()
    expect(JSON.parse(createMessage!)).toMatchObject({ config_json: configJson, config_sha256: configSha256 })
    // 自定义模式下不能再传 -p：CLI 会覆盖 config.paths
    expect(JSON.parse(createMessage!)).not.toHaveProperty('extra_paths')
    // 零行为变化：没有启用默认场景覆写时，绝不能带逐槽位载荷。
    expect(JSON.parse(createMessage!)).not.toHaveProperty('spc_files')
    wrapper.unmount()
  })

  /**
   * spc 场景：清单是节点本地文件，bridge 逐台覆写 core 槽位后才下发。
   * 锁定两件事：① 平台签发的 spc 原文必须透传到 bridge（否则节点仍按原清单收集）；
   * ② 回执里的逐台证据要落库——关页面/换端后，备份名是唯一可复原依据。
   */
  it('spc 场景透传收集定义并把逐台写入证据落库', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const spcJson = '{"items":[{"action":"copy","path":"/var/log/messages"}]}'
    const spcSha256 = 'b'.repeat(64)
    const created = taskFixture({
      status: 'pending',
      progress: 0,
      finished_at: null,
      archive_path: null,
    })
    vi.mocked(logCollectApi.createTask).mockResolvedValue({
      ...created,
      spc_slot: 'core',
      spc_sha256: spcSha256,
      spc_json: spcJson,
      restore_status: 'none',
    })
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({ ...created, status: 'collecting' })
    vi.mocked(logCollectApi.listCustomScenarios).mockResolvedValue([
      { scenario_id: 'cs-1', revision: 2, label: '存储链路完整取证', summary: '卡慢盘', item_count: 3 },
    ])

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.1',
          available_mb: 20480,
          log_server_reachable: false,
          http_code: 0,
          catalog_source: 'acli_help',
          modules: [{ value: 'other', label: '默认场景' }],
          hosts: [{ ip: '172.28.25.1', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()

    const mode = wrapper.findAll('.radio-btn').find((item) => item.attributes('data-value') === 'custom')
    await mode!.trigger('click')
    await flushPromises()
    const scenario = wrapper.findAll('.radio-btn').find((item) => item.attributes('data-value') === 'cs-1')
    await scenario!.trigger('click')
    await flushPromises()
    wrapper
      .findComponent({ name: 'ElDatePicker' })
      .vm.$emit('update:modelValue', ['2026-11-03', '2026-11-05'])
    await flushPromises()
    await wrapper
      .findAll('button')
      .find((item) => item.text() === '开始收集')!
      .trigger('click')
    await flushPromises()

    // createTask 在节点对账之后才调用，必须先给一次 progress 基线
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '空闲',
          percent: 0,
          done: 0,
          total: 0,
          node_state: 'none',
          archive_path: '',
          hosts: [],
          raw: '状态：节点上没有采集任务',
        },
      }),
    })
    await flushPromises()

    // create 回执：bridge 已逐台写入完成，备份名自描述任务号
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'create',
        status: 'ok',
        log_data: {
          output: 'acli 已下发',
          spc_slot: 'core',
          spc_sha256: spcSha256,
          spc_hosts: [
            {
              ip: '172.28.25.1',
              dir: '/sf/x/spc',
              backup: '/sf/x/spc/core.json.platform.task-1.bak',
              written: true,
            },
          ],
          restore_status: 'pending',
        },
      }),
    })
    await flushPromises()

    const createMessage = sentMessages.find((item) => item.includes('"log_action":"create"'))
    expect(createMessage).toBeTruthy()
    expect(JSON.parse(createMessage!)).toMatchObject({
      spc_json: spcJson,
      spc_sha256: spcSha256,
      // 备份名按任务隔离：create 不带 exec_id 会被新桥以 LC-PLUGIN-014 拒绝下发。
      exec_id: created.task_id,
    })
    expect(JSON.parse(createMessage!).trace_id).toMatch(/^lc-/)

    const patches = vi
      .mocked(logCollectApi.patchTask)
      .mock.calls.map(([, body]: any) => body)
      .filter(Boolean)
    const restorePatch = patches.find((body: any) => body.restore_status === 'pending')
    expect(restorePatch).toBeTruthy()
    expect(restorePatch.spc_slot).toBe('core')
    expect(restorePatch.spc_hosts?.[0]).toMatchObject({
      ip: '172.28.25.1',
      backup: '/sf/x/spc/core.json.platform.task-1.bak',
    })
    wrapper.unmount()
  })

  /** 逐槽位载荷的消息契约：字段与动作类型都必须在真实构造函数里可达。 */
  it('buildLogCollectMessage 透传逐槽位清单与槽位集合', async () => {
    const actual = await vi.importActual<typeof import('@/api/terminal')>('@/api/terminal')
    const files = [
      { slot: 'vm_start', content: '[{"action":"copy","path":"/var/log/vm.log"}]', sha256: 'c'.repeat(64) },
    ]
    const message = JSON.parse(
      actual.buildLogCollectMessage('Q2026110302155', 'create', {
        execId: 'task-1',
        traceId: 'lc-1',
        spcFiles: files,
        spcSlots: ['vm_start'],
      }),
    )
    expect(message.spc_files).toEqual(files)
    expect(message.spc_slots).toEqual(['vm_start'])
    expect(message.exec_id).toBe('task-1')
    expect(message.trace_id).toBe('lc-1')
    const capabilities = JSON.parse(
      actual.buildLogCollectMessage('Q2026110302155', 'capabilities', {}),
    )
    expect(capabilities.log_action).toBe('capabilities')
    const restoreScript = JSON.parse(
      actual.buildLogCollectMessage('Q2026110302155', 'restore_script', {
        execId: 'task-1',
        scriptCodes: ['asyscol'],
      }),
    )
    expect(restoreScript.log_action).toBe('restore_script')
    expect(restoreScript.exec_id).toBe('task-1')
    expect(restoreScript.script_codes).toEqual(['asyscol'])
  })

  /**
   * 旧桥不认识 spc_files 会静默忽略并继续按节点原清单收集，这是最危险的
   * 「看起来成功了」：能力探测失败必须 fail-closed，绝不发 create。
   */
  it('旧桥不支持逐槽位清单时拦下 create，不静默降级', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const created = taskFixture({
      status: 'pending',
      progress: 0,
      finished_at: null,
      archive_path: null,
    })
    vi.mocked(logCollectApi.createTask).mockResolvedValue({
      ...created,
      spc_files: [{ slot: 'vm_start', content: '[]', sha256: 'd'.repeat(64) }],
      spc_slots: ['vm_start'],
    })
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({ ...created, status: 'collecting' })

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.0',
          available_mb: 15480,
          log_server_reachable: true,
          http_code: 200,
          catalog_source: 'acli_help',
          modules: [{ value: 'vm_start', label: '虚拟机开机失败' }],
          hosts: [{ ip: '172.28.25.1', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()
    wrapper
      .findComponent({ name: 'ElDatePicker' })
      .vm.$emit('update:modelValue', ['2026-11-03', '2026-11-05'])
    await flushPromises()
    await wrapper
      .findAll('button')
      .find((item) => item.text() === '开始收集')!
      .trigger('click')
    await flushPromises()

    // 节点对账基线：createTask 在它之后才调用
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '空闲', percent: 0, done: 0, total: 0, node_state: 'none',
          archive_path: '', hosts: [], raw: '状态：节点上没有采集任务',
        },
      }),
    })
    await flushPromises()

    // 旧桥对未知动作返回 invalid_action；重复投递覆盖 waiter 注册时序
    for (let i = 0; i < 6; i += 1) {
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result',
          log_action: 'capabilities',
          status: 'error',
          error_type: 'invalid_action',
        }),
      })
      await flushPromises()
    }

    expect(logCollectApi.createTask).toHaveBeenCalled()
    expect(sentMessages.some((item) => item.includes('"log_action":"create"'))).toBe(false)
    wrapper.unmount()
  })

  it('额外路径随 create 下发到 bridge', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const created = taskFixture({ status: 'pending', progress: 0, finished_at: null, archive_path: null })
    vi.mocked(logCollectApi.createTask).mockResolvedValue(created)
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({ ...created, status: 'collecting' })

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.1',
          available_mb: 20480,
          log_server_reachable: false,
          http_code: 0,
          catalog_source: 'acli_help',
          modules: [{ value: 'network', label: '网络专项' }],
          hosts: [{ ip: '172.28.25.1', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()

    // 日期是 handleStart 的第一道门；不填它后面的断言全会变成"什么都没发生"的假绿
    wrapper.findComponent({ name: 'ElDatePicker' }).vm.$emit('update:modelValue', ['2026-11-03', '2026-11-05'])
    await flushPromises()

    const pathInput = wrapper.find('input[placeholder*="绝对路径"]')
    expect(pathInput.exists()).toBe(true)
    await pathInput.setValue('/sf/data/local/app/')
    await pathInput.trigger('keyup.enter')
    await flushPromises()

    const start = wrapper.findAll('button').find((item) => item.text() === '开始收集')
    expect(start).toBeTruthy()
    await start!.trigger('click')
    await flushPromises()

    // 下发前对账：节点空闲，拿到基线后才会真正 create
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '空闲', percent: 0, done: 0, total: 0, node_state: 'none',
          archive_path: '', hosts: [], raw: '状态：节点上没有采集任务',
        },
      }),
    })
    await flushPromises()

    const createMessage = sentMessages.find((item) => item.includes('"log_action":"create"'))
    expect(createMessage).toBeTruthy()
    expect(JSON.parse(createMessage!)).toMatchObject({ extra_paths: ['/sf/data/local/app/'] })
    wrapper.unmount()
  })

  /**
   * 回归：HCI 版本必须由节点版本文件给出，不能依赖 acli ——
   * 管理端详情过去只剩架构，就是因为版本只在 acli 可用时才采集。
   */
  it('HCI 版本随探测结果落库，与 acli 版本各自独立', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const created = taskFixture({ status: 'pending', progress: 0, finished_at: null, archive_path: null })
    vi.mocked(logCollectApi.createTask).mockResolvedValue(created)
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({ ...created, status: 'collecting' })

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          hci_version: '6.11.1_R1',
          acli_installed: true,
          acli_version: '1.0.1',
          available_mb: 20480,
          log_server_reachable: false,
          http_code: 0,
          catalog_source: 'acli_help',
          modules: [{ value: 'network', label: '网络专项' }],
          hosts: [{ ip: '172.28.25.1', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()

    wrapper.findComponent({ name: 'ElDatePicker' }).vm.$emit('update:modelValue', ['2026-11-03', '2026-11-05'])
    await flushPromises()

    const start = wrapper.findAll('button').find((item) => item.text() === '开始收集')
    expect(start).toBeTruthy()
    await start!.trigger('click')
    await flushPromises()

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '空闲', percent: 0, done: 0, total: 0, node_state: 'none',
          archive_path: '', hosts: [], raw: '状态：节点上没有采集任务',
        },
      }),
    })
    await flushPromises()

    expect(logCollectApi.createTask).toHaveBeenCalledWith(expect.objectContaining({
      arch: 'x86_64',
      hci_version: '6.11.1_R1',
      probe: expect.objectContaining({ hci_version: '6.11.1_R1', acli_version: '1.0.1' }),
    }))
    wrapper.unmount()
  })

  it('非法额外路径在提交前被拦下，不发出 create', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.1',
          available_mb: 20480,
          log_server_reachable: false,
          http_code: 0,
          catalog_source: 'acli_help',
          modules: [{ value: 'network', label: '网络专项' }],
          hosts: [{ ip: '172.28.25.1', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()

    wrapper.findComponent({ name: 'ElDatePicker' }).vm.$emit('update:modelValue', ['2026-11-03', '2026-11-05'])
    await flushPromises()

    // 含空格的路径会被插件的 `cp -r /a b` 拆成两个参数：必须在界面上就拒绝
    const pathInput = wrapper.find('input[placeholder*="绝对路径"]')
    await pathInput.setValue('/sf/bad path')
    await pathInput.trigger('keyup.enter')
    await flushPromises()
    expect(wrapper.text()).toContain('不能含空格')

    // 非法项不会进入已选列表，因此也不会出现在任何下发消息里
    expect(wrapper.find('.lc-extra-path-tag').exists()).toBe(false)
    expect(sentMessages.some((item) => item.includes('/sf/bad path'))).toBe(false)
    wrapper.unmount()
  })

  it('下发后节点仍打印上一次的完成报告时，不把平台写成 completed', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    // 上一次任务的完成报告原文：下发前后一模一样
    const staleReport = '状态：收集任务已完成！\n归档状态：发送成功'
    const staleSnapshot = {
      status: '收集任务已完成！',
      percent: 100,
      done: 1,
      total: 1,
      node_state: 'completed',
      archive_path: '/sf/data/local/acli/tmp/data/log_collect/Q2026102300001.zip',
      upload_state: '发送成功',
      hosts: [{ ip: '172.28.25.1', status: '收集完成', percent: 100 }],
      raw: staleReport,
    }
    const created = taskFixture({ status: 'pending', progress: 0, finished_at: null, archive_path: null })
    vi.mocked(logCollectApi.createTask).mockResolvedValue(created)
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({ ...created, status: 'collecting' })

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))

    // 探测：1 台主机 + P1 可达（与现场一致）
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.1',
          available_mb: 20480,
          log_server_reachable: true,
          http_code: 200,
          catalog_source: 'acli_help',
          modules: [{ value: 'network', label: '网络专项' }],
          hosts: [{ ip: '172.28.25.1', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()

    const start = wrapper.findAll('button').find((item) => item.text() === '开始收集')
    expect(start).toBeTruthy()
    await start!.trigger('click')
    await flushPromises()

    // 1) 下发前的对账读到的就是这份旧完成报告 → 它成为基线
    fakeSocket.onmessage?.({
      data: JSON.stringify({ type: 'log_collect_result', log_action: 'progress', status: 'ok', log_data: staleSnapshot }),
    })
    await flushPromises()

    // 2) create 成功
    fakeSocket.onmessage?.({
      data: JSON.stringify({ type: 'log_collect_result', log_action: 'create', status: 'ok', log_data: {} }),
    })
    await flushPromises()

    // 3) 下发后的第一次 progress —— 报告与基线完全相同
    fakeSocket.onmessage?.({
      data: JSON.stringify({ type: 'log_collect_result', log_action: 'progress', status: 'ok', log_data: staleSnapshot }),
    })
    await flushPromises()

    const completedPatches = vi
      .mocked(logCollectApi.patchTask)
      .mock.calls.filter(([, body]: any) => patchStatus(body) === 'completed')
    expect(completedPatches).toHaveLength(0)
    // 必须给出"为什么还在等"的可见理由，而不是静默卡住
    expect(wrapper.text()).toContain('上一次任务')
    wrapper.unmount()
  })

  /**
   * 现场回归（工单 Q2026101401683 / 2026-10-26 21:57）：
   * 节点 100% 完成、P1 直传成功、压缩包被插件自删（拿不到任何 mtime 证据）。
   * 旧判据要求"完成必须自证归属"，于是平台永远停在 collecting、面板提示"继续等待"。
   * 新契约：接管态下节点报告不是下发前那份，节点说完成就是完成。
   */
  it('接管态下节点已完成（压缩包已被插件删除）时，自动把平台修正为 completed', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const live = taskFixture({
      task_id: 'task-live',
      status: 'collecting',
      progress: 0,
      finished_at: null,
      archive_path: null,
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      ips: ['172.28.25.1'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [live] })
    // 让 getTask 晚一拍返回：bridge socket 在 openSocket 的 onopen 之后才有值，
    // 若接管对账早于连接建立，readNodeSnapshot 会直接返回 null（真实环境同样如此）
    vi.mocked(logCollectApi.getTask).mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      return live
    })
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({ ...live, status: 'completed', progress: 100 })

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 40))
    await flushPromises()
    // 对账必须真的向 bridge 发了 progress
    expect(sentMessages.some((raw) => JSON.parse(raw).log_action === 'progress')).toBe(true)

    // 接管时读到的节点报告：任务已完成，包路径还在，但包已被插件删除
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务已完成！',
          percent: 100,
          done: 1,
          total: 1,
          node_state: 'completed',
          archive_path: '/sf/data/local/acli/tmp/data/log_collect/Q2026102300001.zip',
          upload_state: '发送成功',
          hosts: [{ ip: '172.28.25.1', status: '收集完成', percent: 100 }],
          raw: '状态：收集任务已完成！\n总进度：100% - 1/1\n归档状态：发送成功',
        },
      }),
    })
    await flushPromises()

    const completed = vi
      .mocked(logCollectApi.patchTask)
      .mock.calls.filter(([, body]: any) => patchStatus(body) === 'completed')
    expect(completed).toHaveLength(1)
    // 完成即切结果视图：必须与「刷新页面重新进入」完全一致，
    // 而不是继续停在收集表单上、按钮还写着「开始收集」
    expect(wrapper.text()).toContain('该工单已完成日志收集')
    expect(wrapper.text()).toContain('重新收集')
    expect(wrapper.text()).not.toContain('开始收集')
    wrapper.unmount()
  })

  /**
   * 现场回归（Q2026101201081）：16:17 报完成、20 GiB 的包 16:18 才落盘。
   * 旧实现把一次瞬时 archive_missing 写成 `failed + LC-TRANSFER-007`，
   * 又在 upload_state 为空时写 delivered——两头都说谎。
   */
  it('P1 已完成但归档核验瞬时否定 → 不写 failed/delivered，只进入有界等待', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const done = taskFixture({
      task_id: 'task-evidence-wait',
      status: 'completed',
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      delivery_status: 'none',
      relay_status: 'none',
      // 刚完成的任务：等待窗口的回退锚点用 updated_at，
      // 留着 taskFixture 的 2026-10-22 会被直接判成"结果未知"。
      updated_at: new Date().toISOString(),
      ips: ['172.28.25.1'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    vi.mocked(logCollectApi.getTask).mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      return done
    })
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))
    vi.mocked(logCollectApi.verifyP1Archive).mockResolvedValue({
      verified: false,
      reason: 'archive_missing',
    } as any)

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 40))
    await flushPromises()
    expect(sentMessages.some((raw) => JSON.parse(raw).log_action === 'progress')).toBe(true)

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务已完成！',
          percent: 100,
          done: 1,
          total: 1,
          node_state: 'completed',
          archive_path: '/sf/data/local/acli/tmp/data/log_collect/Q2026102300001.zip',
          archive_exists: false,
          upload_state: '',
          hosts: [{ ip: '172.28.25.1', status: '收集完成', percent: 100 }],
          raw: '状态：收集任务已完成！\n总进度：100% - 1/1',
        },
      }),
    })
    await flushPromises()

    const patches = vi.mocked(logCollectApi.patchTask).mock.calls.map(([, body]: any) => body)
    expect(patches.some((body: any) => body?.delivery_status === 'failed')).toBe(false)
    expect(patches.some((body: any) => body?.delivery_status === 'delivered')).toBe(false)
    expect(wrapper.text()).toMatch(/归档确认|结果未知/)
    wrapper.unmount()
  })

  /** 与上一条互补：核验通过必须照旧收敛为 delivered，防止把"等待"实现成"永不交付"。 */
  it('P1 已完成且归档核验通过 → 补登 delivered', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.2', port: 22, username: 'root' }
    const done = taskFixture({
      task_id: 'task-evidence-ok',
      status: 'completed',
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      delivery_status: 'none',
      relay_status: 'none',
      ips: ['172.28.25.2'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    // 核验通过后 delivered 由**服务端**写库（verify-archive 内部 server_authoritative），
    // 前端只是把权威快照拉回来：所以这里让 getTask 在核验之后返回 delivered，
    // 而不是让 patchTask 回显入参——后者会把"前端能不能写终态"这件错事测成绿灯。
    let verified = false
    vi.mocked(logCollectApi.getTask).mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      return verified ? { ...done, delivery_status: 'delivered' as const } : done
    })
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))
    vi.mocked(logCollectApi.verifyP1Archive).mockImplementation(async () => {
      verified = true
      return { verified: true, reason: 'size_matched' } as any
    })

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 40))
    await flushPromises()

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务已完成！',
          percent: 100,
          done: 1,
          total: 1,
          node_state: 'completed',
          archive_path: '/sf/data/local/acli/tmp/data/log_collect/Q2026102300001.zip',
          archive_exists: false,
          upload_state: '',
          hosts: [{ ip: '172.28.25.2', status: '收集完成', percent: 100 }],
          raw: '状态：收集任务已完成！\n总进度：100% - 1/1',
        },
      }),
    })
    await flushPromises()

    await vi.waitFor(() => expect(logCollectApi.verifyP1Archive).toHaveBeenCalled())
    await vi.waitFor(() =>
      expect(wrapper.findAll('button').some((item) => item.text() === '上传到平台')).toBe(false),
    )
    // 交付终态一次都不许由前端写：写进去也会被服务端忽略（single-writer）。
    const patches = vi.mocked(logCollectApi.patchTask).mock.calls.map(([, body]: any) => body)
    expect(patches.some((body: any) => body?.delivery_status !== undefined)).toBe(false)
    expect(logCollectApi.attestP1Delivered).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  /**
   * Q2026121600183：节点磁盘写满时单次 progress 退出 1（parse_ok=false）只是瞬态
   * 查询失败，旧实现立刻写 failed + LC-EXEC-003；现在必须退避重试且不写终态。
   */
  it('主流程进度查询单次瞬态失败只重试，不写 failed', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.3', port: 22, username: 'root' }
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const created = taskFixture({
      task_id: 'task-transient-progress-error',
      status: 'pending',
      progress: 0,
      finished_at: null,
      archive_path: null,
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      p1_ticket: 'p1-ticket-transient',
      p1_ticket_expires_at: 4102444800,
      delivery_status: 'none',
      relay_status: 'none',
      ips: ['172.28.25.3'],
      detail: {},
    })
    vi.mocked(logCollectApi.createTask).mockResolvedValue(created)
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(created, body))
    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result',
          log_action: 'probe',
          status: 'ok',
          log_data: {
            architecture: 'x86_64',
            acli_installed: true,
            acli_version: '1.0.1',
            available_mb: 20480,
            log_server_reachable: true,
            http_code: 200,
            catalog_source: 'acli_help',
            modules: [{ value: 'network', label: '网络专项' }],
            hosts: [{ ip: '172.28.25.3', name: 'node-1', master: true }],
          },
        }),
      })
      await flushPromises()
      const start = wrapper.findAll('button').find((item) => item.text() === '开始收集')
      expect(start).toBeTruthy()
      await start!.trigger('click')
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result',
          log_action: 'progress',
          status: 'ok',
          log_data: {
            status: '空闲', percent: 0, done: 0, total: 0, node_state: 'none',
            archive_path: '', hosts: [], raw: '状态：节点上没有采集任务',
          },
        }),
      })
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({ type: 'log_collect_result', log_action: 'create', status: 'ok', log_data: {} }),
      })
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result',
          log_action: 'progress',
          status: 'error',
          error_code: 'LC-EXEC-003',
          message: '节点侧进度查询失败',
          log_data: {},
        }),
      })
      await flushPromises()
      expect(
        vi.mocked(logCollectApi.patchTask).mock.calls.some(([, body]: any) => patchStatus(body) === 'failed'),
      ).toBe(false)
      // 退避 2s 后自动重试；第二次查询成功则流程继续，仍不得写 failed。
      await vi.advanceTimersByTimeAsync(2100)
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result',
          log_action: 'progress',
          status: 'ok',
          log_data: {
            status: '收集任务进行中！', percent: 20, done: 1, total: 5, node_state: 'running',
            archive_path: '',
            hosts: [{ ip: '172.28.25.3', status: '收集中', percent: '20%' }],
            raw: '状态：收集任务进行中！\n总进度：20% - 1/5',
          },
        }),
      })
      await flushPromises()
      expect(
        vi.mocked(logCollectApi.patchTask).mock.calls.some(([, body]: any) => patchStatus(body) === 'failed'),
      ).toBe(false)
      expect(wrapper.text()).not.toContain('日志收集失败')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  /**
   * 主流程（finishP1）回归：upload_state 为空时绝不能写 delivered。
   * acli 某些版本不打印该字段，且完成报告可以早于打包/上传；证据不足只能等待。
   */
  it('主流程完成且 upload_state 为空、核验否定 → 只写采集结论，不写交付结论', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.3', port: 22, username: 'root' }
    const created = taskFixture({
      task_id: 'task-empty-upload-state',
      status: 'pending',
      progress: 0,
      finished_at: null,
      archive_path: null,
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      p1_ticket: 'p1-ticket-empty',
      p1_ticket_expires_at: 4102444800,
      delivery_status: 'none',
      relay_status: 'none',
      ips: ['172.28.25.3'],
      detail: {},
    })
    vi.mocked(logCollectApi.createTask).mockResolvedValue(created)
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(created, body))
    vi.mocked(logCollectApi.verifyP1Archive).mockResolvedValue({
      verified: false,
      reason: 'archive_missing',
    } as any)

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.1',
          available_mb: 20480,
          log_server_reachable: true,
          http_code: 200,
          catalog_source: 'acli_help',
          modules: [{ value: 'network', label: '网络专项' }],
          hosts: [{ ip: '172.28.25.3', name: 'node-1', master: true }],
        },
      }),
    })
    await flushPromises()
    const start = wrapper.findAll('button').find((item) => item.text() === '开始收集')
    expect(start).toBeTruthy()
    await start!.trigger('click')
    await flushPromises()

    // 下发前的基线：节点无任务，避免 guardian 判"节点忙"拦住 create
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '空闲', percent: 0, done: 0, total: 0, node_state: 'none',
          archive_path: '', hosts: [], raw: '状态：节点上没有采集任务',
        },
      }),
    })
    await flushPromises()
    fakeSocket.onmessage?.({
      data: JSON.stringify({ type: 'log_collect_result', log_action: 'create', status: 'ok', log_data: {} }),
    })
    await flushPromises()
    // 完成报告：upload_state 为空，包还没落盘
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务已完成！', percent: 100, done: 1, total: 1,
          node_state: 'completed',
          archive_path: '/sf/data/local/acli/tmp/data/log_collect/Q2026102300001.zip',
          archive_exists: false,
          upload_state: '',
          hosts: [{ ip: '172.28.25.3', status: '收集完成', percent: 100 }],
          raw: '状态：收集任务已完成！\n总进度：100% - 1/1',
        },
      }),
    })
    await flushPromises()

    await vi.waitFor(() =>
      expect(
        vi.mocked(logCollectApi.patchTask).mock.calls.some(([, body]: any) => patchStatus(body) === 'completed'),
      ).toBe(true),
    )
    const completed = vi
      .mocked(logCollectApi.patchTask)
      .mock.calls.map(([, body]: any) => body)
      .filter((body: any) => patchStatus(body) === 'completed')
      .pop()
    // 采集结论照常写；交付结论既不能是 delivered（假成功）也不能是 failed（假失败）
    expect(completed.delivery_status).toBeUndefined()
    expect(wrapper.text()).toContain('正在确认')
    // Q2026121600183：无压缩包且无直传证据时不能静默呈现为成功，必须明说未找到产物与未标记交付。
    expect(wrapper.text()).toContain('未找到压缩包')
    expect(wrapper.text()).toContain('不会标记为已交付')
    wrapper.unmount()
  })

  /**
   * 现场回归（工单 Q2026111000243，2026-11-10）：
   * P1 已上传成功、包就在 /sf/log，平台却因为一次"采集刚结束时的回查"把交付记成 failed，
   * 面板于是显示「交付失败（可点「上传到平台」重传）」+「日志服务器上也没有归档件」，
   * 用户据此认定本次上传失败（实际截图里根本没有「上传到平台」按钮）。
   * 契约：
   *   1) 归档状态只转述核验快照（何时回查、看到什么），不写"交付失败"；
   *   2) 不对日志服务器下"没有"的结论，也不让用户去点不存在的按钮；
   *   3) 必须提供「重新核验归档」，让误判可以自助纠正。
   */
  it('P1 核验否定时如实展示核验快照，并给「重新核验归档」入口', async () => {
    const done = taskFixture({
      task_id: 'task-p1-unverified',
      status: 'completed',
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      archive_path: '/data/local/acl/mp/tmp/log_collect/Q2026111000243.zip',
      archive_deleted: false,
      relay_status: 'none',
      delivery_status: 'failed',
      error_code: 'LC-TRANSFER-007',
      ips: ['all'],
      detail: {
        p1_archive_check: {
          verified: false,
          reason: 'archive_missing',
          checked_at: '2026-11-10T03:01:00Z',
          filename: 'Q2026111000243.zip',
        },
      },
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('暂未查到该工单的归档件')
    // 平台没有独立回执，不能替外部系统下结论
    expect(text).not.toContain('日志服务器上也没有归档件')
    expect(text).not.toContain('平台没有收到日志包')
    // 没有任何补交付入口时，不能告诉用户去点「上传到平台」
    expect(text).not.toContain('交付失败（可点')
    expect(wrapper.findAll('button').some((item) => item.text() === '重新核验归档')).toBe(true)
    wrapper.unmount()
  })

  it('点「重新核验归档」通过后横幅转 success、按钮消失', async () => {
    const done = taskFixture({
      task_id: 'task-p1-unverified-retry',
      status: 'completed',
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      archive_path: '/data/local/acl/mp/tmp/log_collect/Q2026111000243.zip',
      archive_deleted: false,
      relay_status: 'none',
      delivery_status: 'failed',
      error_code: 'LC-TRANSFER-007',
      ips: ['all'],
      detail: { p1_archive_check: { verified: false, reason: 'archive_missing' } },
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    // 交付终态由服务端写：getTask 必须返回核验之后的权威快照，而不是回显入参
    vi.mocked(logCollectApi.getTask).mockResolvedValue({
      ...done,
      delivery_status: 'delivered',
      error_code: null,
      detail: { p1_archive_check: { verified: true, reason: 'verified' } },
    })
    vi.mocked(logCollectApi.verifyP1Archive).mockResolvedValue({ verified: true, reason: 'verified' } as any)

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    const button = wrapper.findAll('button').find((item) => item.text() === '重新核验归档')
    expect(button).toBeTruthy()
    await button!.trigger('click')
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 20))
    await flushPromises()

    expect(vi.mocked(logCollectApi.verifyP1Archive)).toHaveBeenCalled()
    expect(wrapper.text()).toContain('并已交付')
    expect(wrapper.findAll('button').some((item) => item.text() === '重新核验归档')).toBe(false)
    wrapper.unmount()
  })

  /**
   * 现场回归（工单 Q2026102701294 / 2026-10-27）：
   * 节点采集 100%、289 MiB 包仍在盘，平台侧却是终态且零产物。
   *
   * 契约（本轮改造）：点「上传到平台」只做搬运——
   *   1. 不重新下发 create、不再轮询 progress；
   *   2. bridge 侧用 delivery_mode=direct（collect 模式会因"包早于本次作业创建"
   *      被判成上一次任务的产物，包采集完超过 5 分钟就必然失败）；
   *   3. 采集状态不被改写（completed 原样保留，failed/cancelled 才走唯一合法边）。
   */
  it('已采集完成但未交付时点「上传到平台」走 direct 补交付，不重新采集', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const archivePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026102701294.zip'
    const done = taskFixture({
      task_id: 'task-done',
      status: 'completed',
      progress: 100,
      archive_path: archivePath,
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      relay_status: 'none',
      delivery_status: 'none',
      ips: ['172.28.25.1'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(done)
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))
    vi.mocked(logCollectApi.deliverTask).mockResolvedValue({
      already_delivered: false,
      delivery_status: 'queued',
      delivery_attempts: 1,
      source_path: archivePath,
      upload: {
        upload_id: 'up-1',
        upload_token: 'token-123456',
        chunk_size: 33554432,
        part_count: 1,
        total_size: 303104000,
        uploaded_parts: [],
        missing_parts: [1],
      },
    })
    vi.mocked(logCollectApi.getRelay).mockResolvedValue({ relay_status: 'success' } as any)

    const wrapper = mountPanel()
    await flushPromises()
    // bridge socket 的 onopen 是延后一拍触发的：不等它，progress 请求根本发不出去
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    // 节点侧：采集已完成、包仍在（P1 没传出去）
    const frozen = {
      status: '收集任务已完成！',
      percent: 100,
      done: 1,
      total: 1,
      node_state: 'completed',
      archive_path: archivePath,
      // 包存在性是 stat 结论；路径字符串本身不构成证据
      archive_exists: true,
      upload_state: '发送失败',
      hosts: [{ ip: '172.28.25.1', status: '收集完成', percent: 100 }],
      raw: '状态：收集任务已完成！\n总进度：100% - 1/1\n归档状态：发送失败',
    }
    fakeSocket.onmessage?.({
      data: JSON.stringify({ type: 'log_collect_result', log_action: 'progress', status: 'ok', log_data: frozen }),
    })
    await flushPromises()

    // 平台已完成但未交付 + 节点有包 → 必须给出「上传到平台」这个入口
    const upload = wrapper.findAll('button').find((item) => item.text() === '上传到平台')
    expect(upload).toBeTruthy()

    // 只统计本次动作本身：清掉挂载阶段对账留下的历史记录
    vi.mocked(logCollectApi.patchTask).mockClear()
    sentMessages.length = 0
    await upload!.trigger('click')
    await flushPromises()

    // 1) 先量包大小
    expect(sentMessages.some((m) => m.includes('"log_action":"stat"'))).toBe(true)
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'stat',
        status: 'ok',
        log_data: { size: 303104000, exists: true },
      }),
    })
    await flushPromises()

    // 2) 平台签发会话：必须是 /deliver（补交付），且不改采集状态
    await vi.waitFor(() => expect(logCollectApi.deliverTask).toHaveBeenCalledTimes(1))
    expect(vi.mocked(logCollectApi.deliverTask).mock.calls[0][0]).toBe('task-done')
    expect(vi.mocked(logCollectApi.patchTask).mock.calls.some(([, body]: any) => body?.status)).toBe(false)

    // 3) 交付作业以 direct 模式下发（不是 collect），且协议字段逐个到位
    await vi.waitFor(() =>
      expect(sentMessages.some((m) => m.includes('"delivery_mode":"direct"'))).toBe(true),
    )
    const submitMsg = sentMessages.find((m) => m.includes('"type":"delivery_submit"')) || ''
    expect(submitMsg).toContain(`"source_path":"${archivePath}"`)
    expect(submitMsg).toContain('"upload_token":"token-123456"')
    expect(submitMsg).toContain('"total_size":303104000')
    expect(submitMsg).toContain('"tls_insecure":false')
    expect(sentMessages.some((m) => m.includes('"delivery_mode":"collect"'))).toBe(false)
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'delivery_result',
        log_action: 'submit',
        status: 'ok',
        log_data: { job_id: 'dj-task-done' },
      }),
    })
    await flushPromises()

    // 4) 作业完成后等代传终态
    await vi.waitFor(() => expect(sentMessages.some((m) => m.includes('"type":"delivery_status"'))).toBe(true))
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'delivery_result',
        log_action: 'status',
        status: 'ok',
        log_data: { job_id: 'dj-task-done', phase: 'done' },
      }),
    })
    await flushPromises()
    await vi.waitFor(() => expect(logCollectApi.getRelay).toHaveBeenCalled())

    // 5) 归档成功才收敛为完成，并登记实际交付路径。
    // delivery_status 不在其中：relay 服务端在 _finish(success) 时已经权威写库，
    // 前端再写一次会被服务端静默忽略（single-writer），断言它反而会锁死错误契约。
    const completed = vi
      .mocked(logCollectApi.patchTask)
      .mock.calls.filter(([, body]: any) => patchStatus(body) === 'completed')
    expect(completed).toHaveLength(1)
    expect(completed[0][1]).toMatchObject({
      upload_mode: 'bridge_relay',
      archive_path: archivePath,
    })
    expect(completed[0][1]).not.toHaveProperty('delivery_status')

    // 全程没有重新下发采集、也没有再轮询 progress
    expect(sentMessages.some((m) => m.includes('"log_action":"create"'))).toBe(false)
    expect(sentMessages.some((m) => m.includes('"log_action":"progress"'))).toBe(false)
    expect(wrapper.text()).toContain('该工单已完成日志收集')
    wrapper.unmount()
  })

  /**
   * 现场回归（工单 Q2026120101993，2026-12-04）：
   *
   * 11:44:09 采集报完成，同一秒 zip 因超时被 SIGTERM；主流程 11:44:13 探测到
   * missing 就把任务写成 failed + LC-TRANSFER-001，界面提示「请重新采集」。
   * 而包在 11:45:45 出现，EOCD 与 6 条目全部可读——一次误判让用户白丢了一份
   * 17.9 GB 的产物。
   *
   * 契约：采集衔接的 collect 模式下，包还没落盘必须继续等；探测到包出现后
   * 照常建会话，且全程不得写 failed。
   */
  it('采集刚完成、包还没落盘时继续等待，出现后照常交付（Q2026120101993）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '10.9.30.3', port: 22, username: 'admin' }
    const archivePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026120101993.zip'
    const created = taskFixture({
      task_id: 'task-settle',
      status: 'pending',
      progress: 0,
      finished_at: null,
      archive_path: null,
      upload_mode: 'bridge_relay',
      delivery_status: 'none',
      relay_status: 'none',
      ips: ['10.9.30.3'],
      detail: {},
    })
    vi.mocked(logCollectApi.createTask).mockResolvedValue(created)
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(created, body))
    // 逐例清零：beforeEach 没管这个 mock，别的用例点过「上传到平台」会留下调用历史
    vi.mocked(logCollectApi.deliverTask).mockClear()
    vi.mocked(logCollectApi.deliverTask).mockResolvedValue({
      already_delivered: false,
      delivery_status: 'queued',
      delivery_attempts: 1,
      source_path: archivePath,
      upload: {
        upload_id: 'up-settle',
        upload_token: 'token-settle',
        chunk_size: 33554432,
        part_count: 1,
        total_size: 1024,
        uploaded_parts: [],
        missing_parts: [1],
      },
    } as any)

    const wrapper = mountPanel()
    try {
      await vi.advanceTimersByTimeAsync(5)
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result',
          log_action: 'probe',
          status: 'ok',
          log_data: {
            architecture: 'x86_64',
            acli_installed: true,
            acli_version: '1.0.4',
            available_mb: 20480,
            log_server_reachable: false,
            http_code: 0,
            catalog_source: 'acli_help',
            modules: [{ value: 'vm_suspend', label: '虚拟机挂起' }],
            hosts: [{ ip: '10.9.30.3', name: 'node-1', master: true }],
          },
        }),
      })
      await flushPromises()

      const start = wrapper.findAll('button').find((item) => item.text() === '开始收集')
      expect(start).toBeTruthy()
      await start!.trigger('click')
      await flushPromises()

      // 下发前基线：节点空闲
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result',
          log_action: 'progress',
          status: 'ok',
          log_data: {
            status: '空闲', percent: 0, done: 0, total: 0, node_state: 'none',
            archive_path: '', hosts: [], raw: '状态：节点上没有采集任务',
          },
        }),
      })
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({ type: 'log_collect_result', log_action: 'create', status: 'ok', log_data: {} }),
      })
      await flushPromises()

      // 完成报告：acli 已报 100%，但 zip 还在写，包此刻不存在
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result',
          log_action: 'progress',
          status: 'ok',
          log_data: {
            status: '收集任务已完成！', percent: 100, done: 1, total: 1,
            node_state: 'completed',
            archive_path: archivePath,
            archive_exists: false,
            upload_state: '',
            hosts: [{ ip: '10.9.30.3', status: '收集完成', percent: 100 }],
            raw: '状态：收集任务已完成！\n总进度：100% - 1/1',
          },
        }),
      })
      await flushPromises()

      // 第一次 stat：确认不存在（这正是旧实现判死的输入）
      await vi.waitFor(() => expect(sentMessages.some((m) => m.includes('"log_action":"stat"'))).toBe(true))
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result', log_action: 'stat', status: 'ok',
          error_code: 'LC-TRANSFER-001',
          log_data: { exists: false, size: 0, probe_level: 'missing' },
        }),
      })
      await flushPromises()

      // 关键：此刻绝不能判失败，也不能立刻建会话（包还没写完，会话几何会错）
      const failedPatch = () =>
        vi.mocked(logCollectApi.patchTask).mock.calls.filter(([, body]: any) => patchStatus(body) === 'failed')
      expect(failedPatch()).toHaveLength(0)
      expect(logCollectApi.deliverTask).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('等待节点把日志打包落盘')

      // 一个探测间隔后包落盘：这次必须放行并建会话
      await vi.advanceTimersByTimeAsync(6000)
      await flushPromises()
      fakeSocket.onmessage?.({
        data: JSON.stringify({
          type: 'log_collect_result', log_action: 'stat', status: 'ok',
          log_data: { exists: true, size: 1024, probe_level: 'stat' },
        }),
      })
      await flushPromises()

      await vi.waitFor(() => expect(logCollectApi.deliverTask).toHaveBeenCalledTimes(1))
      expect((vi.mocked(logCollectApi.deliverTask).mock.calls[0][1] as any)?.total_size).toBe(1024)
      expect(failedPatch()).toHaveLength(0)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  /**
   * 现场回归（工单 Q2026110300988，2026-11-03）：
   * 交付作业失败时 bridge 已带回规范码（LC-TRANSFER-008 客户机磁盘满），
   * 但前端只把整句中文写库、码丢失，平台侧无法统计与分支展示。
   * 契约：终态失败必须把 view.error_code 落库；且重试时不能沿用上一次的旧码。
   */
  it('交付作业失败时把桥侧错误码落库（磁盘满 LC-TRANSFER-008）', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '192.19.4.248', port: 22, username: 'admin' }
    const archivePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026110300988.zip'
    const done = taskFixture({
      task_id: 'task-disk-full',
      status: 'completed',
      progress: 100,
      archive_path: archivePath,
      upload_mode: 'bridge_relay',
      relay_status: 'none',
      delivery_status: 'none',
      ips: ['192.19.4.248'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(done)
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))
    vi.mocked(logCollectApi.deliverTask).mockResolvedValue({
      already_delivered: false,
      delivery_status: 'queued',
      delivery_attempts: 1,
      source_path: archivePath,
      upload: {
        upload_id: 'up-disk',
        upload_token: 'token-123456',
        chunk_size: 8388608,
        part_count: 12,
        total_size: 92325257,
        uploaded_parts: [],
        missing_parts: [1],
      },
    } as any)

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务已完成！',
          percent: 100,
          done: 1,
          total: 1,
          node_state: 'completed',
          archive_path: archivePath,
          archive_exists: true,
          upload_state: '',
          hosts: [{ ip: '192.19.4.248', status: '收集完成', percent: 100 }],
          raw: '状态：收集任务已完成！\n总进度：100% - 1/1',
        },
      }),
    })
    await flushPromises()

    const upload = wrapper.findAll('button').find((item) => item.text() === '上传到平台')
    expect(upload).toBeTruthy()
    vi.mocked(logCollectApi.patchTask).mockClear()
    sentMessages.length = 0
    await upload!.trigger('click')
    await flushPromises()

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'stat',
        status: 'ok',
        log_data: { size: 92325257, exists: true },
      }),
    })
    await flushPromises()
    await vi.waitFor(() => expect(logCollectApi.deliverTask).toHaveBeenCalled())
    await vi.waitFor(() =>
      expect(sentMessages.some((m) => m.includes('"type":"delivery_submit"'))).toBe(true),
    )
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'delivery_result',
        log_action: 'submit',
        status: 'ok',
        log_data: { job_id: 'dj-task-disk-full' },
      }),
    })
    await flushPromises()
    await vi.waitFor(() => expect(sentMessages.some((m) => m.includes('"type":"delivery_status"'))).toBe(true))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'delivery_result',
        log_action: 'status',
        status: 'ok',
        log_data: {
          job_id: 'dj-task-disk-full',
          phase: 'failed',
          error_code: 'LC-TRANSFER-008',
          last_error:
            '客户机磁盘空间不足：本地副本还需 92.1 MiB，目标目录当前可用 8.9 MiB（C:\\Users\\luo\\AppData\\Local\\Temp\\hci-log-collect\\x.zip），已写入 8.9 MiB；请清理该目录后点「上传到平台」重试，无需重新采集',
        },
      }),
    })
    await flushPromises()

    await vi.waitFor(() =>
      expect(
        vi.mocked(logCollectApi.patchTask).mock.calls.some(([, body]: any) => body?.error_code),
      ).toBe(true),
    )
    const failure = vi
      .mocked(logCollectApi.patchTask)
      .mock.calls.find(([, body]: any) => body?.error_code)!
    expect(failure[1]).toMatchObject({ error_code: 'LC-TRANSFER-008' })
    expect(String((failure[1] as any).error_message)).toContain('客户机磁盘空间不足')
    // 负向契约（缺了这几条，实现退化也测不出来）：
    // 1) 采集完成是真实结论，交付失败不得把它改写成 failed，否则用户既看不到包在哪、也没有重试入口；
    // 2) delivery_status 是单一权威字段，前端写了也会被服务端静默忽略，写它只会制造"假成功/假失败"；
    // 3) delivery_error 是代传终态的唯一权威字段，由后端 _finish 落库，前端回写会用通用文案覆盖真因。
    expect((failure[1] as any).status).toBeUndefined()
    expect((failure[1] as any).delivery_status).toBeUndefined()
    expect((failure[1] as any).delivery_error).toBeUndefined()
    wrapper.unmount()
  })

  /**
   * 同一现场的另一半：后端 _finish 已经把真实原因写进 error_message，
   * 前端 catch 拿到的是「[码] 原因」的转述，原样回写会变成 "[LC-X] [LC-X] ..."。
   * 契约：error_message 平台已记录则不覆盖；error_code 属结构化归因，仍须取最新一次。
   */
  it('平台已记录失败原因时不覆盖文案，但错误码取最新一次', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '192.19.4.249', port: 22, username: 'admin' }
    const archivePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026110400111.zip'
    const done = taskFixture({
      task_id: 'task-stale-code',
      status: 'completed',
      progress: 100,
      archive_path: archivePath,
      upload_mode: 'bridge_relay',
      relay_status: 'none',
      delivery_status: 'failed',
      // 上一次失败留下的旧码：不能被沿用
      error_code: 'LC-TRANSFER-009',
      error_message: '客户机还有其它交付任务在占用本地空间（后端记录）',
      ips: ['192.19.4.249'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(done)
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))
    vi.mocked(logCollectApi.deliverTask).mockResolvedValue({
      already_delivered: false,
      delivery_status: 'queued',
      delivery_attempts: 2,
      source_path: archivePath,
      upload: {
        upload_id: 'up-stale',
        upload_token: 'token-123456',
        chunk_size: 8388608,
        part_count: 4,
        total_size: 30408704,
        uploaded_parts: [],
        missing_parts: [1],
      },
    } as any)

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务已完成！',
          percent: 100,
          done: 1,
          total: 1,
          node_state: 'completed',
          archive_path: archivePath,
          archive_exists: true,
          upload_state: '',
          hosts: [{ ip: '192.19.4.249', status: '收集完成', percent: 100 }],
          raw: '状态：收集任务已完成！\n总进度：100% - 1/1',
        },
      }),
    })
    await flushPromises()

    const upload = wrapper.findAll('button').find((item) => item.text() === '上传到平台')
    expect(upload).toBeTruthy()
    vi.mocked(logCollectApi.patchTask).mockClear()
    sentMessages.length = 0
    await upload!.trigger('click')
    await flushPromises()

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'stat',
        status: 'ok',
        log_data: { size: 30408704, exists: true },
      }),
    })
    await flushPromises()
    await vi.waitFor(() => expect(logCollectApi.deliverTask).toHaveBeenCalled())
    await vi.waitFor(() =>
      expect(sentMessages.some((m) => m.includes('"type":"delivery_submit"'))).toBe(true),
    )
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'delivery_result',
        log_action: 'submit',
        status: 'ok',
        log_data: { job_id: 'dj-task-stale-code' },
      }),
    })
    await flushPromises()
    await vi.waitFor(() => expect(sentMessages.some((m) => m.includes('"type":"delivery_status"'))).toBe(true))

    // 失败发生前，后端已把本轮真实原因写进任务记录
    vi.mocked(logCollectApi.getTask).mockImplementation(async () => ({
      ...done,
      error_code: 'LC-TRANSFER-008',
      error_message: '客户机磁盘空间不足：请清理临时目录后重试（后端记录）',
    }))

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'delivery_result',
        log_action: 'status',
        status: 'ok',
        log_data: {
          job_id: 'dj-task-stale-code',
          phase: 'failed',
          error_code: 'LC-TRANSFER-008',
          last_error: '客户机磁盘空间不足：本地副本还需 29.0 MiB，目标目录当前可用 8.9 MiB',
        },
      }),
    })
    await flushPromises()

    await vi.waitFor(() =>
      expect(
        vi.mocked(logCollectApi.patchTask).mock.calls.some(([, body]: any) => body?.error_code),
      ).toBe(true),
    )
    const failure = vi
      .mocked(logCollectApi.patchTask)
      .mock.calls.find(([, body]: any) => body?.error_code)!
    expect(failure[1]).toMatchObject({ error_code: 'LC-TRANSFER-008' })
    expect((failure[1] as any).delivery_status).toBeUndefined()
    // 平台已记录 → 不回写 error_message，避免 "[LC-X] [LC-X] ..." 重复拼接与覆盖真因
    expect((failure[1] as any).error_message).toBeUndefined()
     wrapper.unmount()
   })

  /**
   * 现场回归（工单 Q2026120400084，2026-12-04）：
   * 02:54 分片 286 收到 HTTP 401，桥回 `token_stale`，旧前端按 `needs_reauth`
   * 判死并提示"请重新连接 SSH"——而作业其实传到 444/444，真正失效的只是被
   * 新一代会话作废的令牌。用户照做重连又触发新 /deliver，把刚续上的令牌再作废一次。
   *
   * 契约：`token_stale` 只需续签一次并继续，绝不提示重连、绝不按失败落库。
   */
  it('交付令牌失效时自动续签并继续，不提示重连 SSH、不按失败落库', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '192.168.141.211', port: 22, username: 'root' }
    const archivePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026120400084.zip'
    const done = taskFixture({
      task_id: 'task-token-stale',
      status: 'completed',
      progress: 100,
      archive_path: archivePath,
      upload_mode: 'bridge_relay',
      relay_status: 'none',
      delivery_status: 'none',
      ips: ['192.168.141.211'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(done)
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))

    const sessionOf = (token: string) => ({
      upload_id: 'up-token',
      upload_token: token,
      chunk_size: 8388608,
      part_count: 444,
      total_size: 3720849416,
      uploaded_parts: [1, 2, 285],
      missing_parts: [286],
      delivery_epoch: 3,
    })
    vi.mocked(logCollectApi.deliverTask)
      .mockReset()
      .mockResolvedValueOnce({
        already_delivered: false,
        delivery_status: 'queued',
        delivery_attempts: 1,
        source_path: archivePath,
        upload: sessionOf('token-first'),
      } as any)
      // 续签：同一代际、令牌串不同、已传分片原样带回
      .mockResolvedValueOnce({
        already_delivered: false,
        delivery_status: 'queued',
        delivery_attempts: 1,
        source_path: archivePath,
        upload: sessionOf('token-renewed'),
      } as any)
    vi.mocked(logCollectApi.getRelay).mockResolvedValue({ relay_status: 'success' } as any)

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    fakeSocket.onmessage?.({

      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务已完成！',
          percent: 100,
          done: 1,
          total: 1,
          node_state: 'completed',
          archive_path: archivePath,
          archive_exists: true,
          upload_state: '',
          hosts: [{ ip: '192.168.141.211', status: '收集完成', percent: 100 }],
          raw: '状态：收集任务已完成！\n总进度：100% - 1/1',
        },
      }),
    })
    await flushPromises()

    const upload = wrapper.findAll('button').find((item) => item.text() === '上传到平台')
    expect(upload).toBeTruthy()
    vi.mocked(logCollectApi.patchTask).mockClear()
    sentMessages.length = 0
    await upload!.trigger('click')
    await flushPromises()

    fakeSocket.onmessage?.({

      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'stat',
        status: 'ok',
        log_data: { size: 3720849416, exists: true },
      }),
    })
    await flushPromises()
    await vi.waitFor(() => expect(logCollectApi.deliverTask).toHaveBeenCalledTimes(1))
    await vi.waitFor(() =>
      expect(sentMessages.some((m) => m.includes('"type":"delivery_submit"'))).toBe(true),
    )
    // 代际必须随作业下发：bridge 靠它区分"续签"与"新一代会话"
    const firstSubmit = sentMessages.find((m) => m.includes('"type":"delivery_submit"')) || ''
    expect(firstSubmit).toContain('"delivery_epoch":3')

    fakeSocket.onmessage?.({

      data: JSON.stringify({
        type: 'delivery_result',
        log_action: 'submit',
        status: 'ok',
        log_data: { job_id: 'dj-task-token-stale' },
      }),
    })
    await flushPromises()
    await vi.waitFor(() => expect(sentMessages.some((m) => m.includes('"type":"delivery_status"'))).toBe(true))

    // 分片 286 拿到 401：只有令牌失效，节点连接完好
    fakeSocket.onmessage?.({

      data: JSON.stringify({
        type: 'delivery_result',
        log_action: 'status',
        status: 'ok',
        log_data: {
          job_id: 'dj-task-token-stale',
          phase: 'retrying',
          token_stale: true,
          // 故意同时带上 needs_reauth：桥重启后旧标志可能残留，
          // 续签（自愈）必须优先于重连（会推进代际、作废 285 片）。
          needs_reauth: true,
          uploaded_parts: 285,
          part_count: 444,
          error_code: 'LC-TRANSFER-004',
          last_error: '上传令牌失效（HTTP 401），将重新签发会话后继续',
        },
      }),
    })
    await flushPromises()

    // 1) 自动续签：再调一次 /deliver，且**不带 force**（force 会推进代际、作废已传分片）
    await vi.waitFor(() => expect(logCollectApi.deliverTask).toHaveBeenCalledTimes(2))
    expect((vi.mocked(logCollectApi.deliverTask).mock.calls[1][1] as any)?.force).toBeUndefined()

    // 2) 续签后重提作业，令牌换成新的，已传分片仍按会话带回
    await vi.waitFor(() => {
      const submits = sentMessages.filter((m) => m.includes('"type":"delivery_submit"'))
      expect(submits.length).toBeGreaterThanOrEqual(2)
      expect(submits[submits.length - 1]).toContain('"upload_token":"token-renewed"')
    })

    // 负向契约（缺了这几条，退化也测不出来）：
    //   a. 不得提示"重新连接 SSH"——这正是用户被引向错误动作的入口；
    //   b. 不得把这次令牌失效当失败落库（否则平台记录与真实交付状态打脸）。
    expect(wrapper.text()).not.toContain('重新连接 SSH')
    expect(wrapper.text()).not.toContain('重新认证')
    const wroteFailure = vi
      .mocked(logCollectApi.patchTask)
      .mock.calls.some(([, body]: any) => body?.error_code || body?.status === 'failed')
    expect(wroteFailure).toBe(false)
    wrapper.unmount()
  })

  /**
   * 现场回归（工单 Q2026120400033，2026-12-04）：
   * 采集已完成 7.99 GiB（6/6 节点），桥侧交付在 SSH 保活探测 10s 超时的同一秒断开，
   * 作业被判 needs_reauth；平台只留下一句中文 error_message 和红色 LC-ENV-006，
   * 用户每次点「上传到平台」都重新 /deliver，已传分片反复作废，形成"永远 0 片"活锁。
   *
   * 契约：needs_reauth 时保留原作业，唯一出口是 delivery_resume；
   * 不写失败补丁、不给重传/清理提示；恢复后等 relay 收敛为完成。
   */
  it('交付作业需重连时只给「继续交付」，恢复后沿用原作业收敛完成', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '198.22.15.145', port: 22, username: 'root' }
    // 路径必须命中 buildNodeCleanupTip 白名单：这样"暂停时误给清理路径"才会被测出来。
    const archivePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026120400033.zip'
    const done = taskFixture({
      task_id: 'task-needs-reauth',
      case_id: 'Q2026120400033',
      status: 'completed',
      progress: 100,
      archive_path: archivePath,
      archive_size: 8578762102,
      upload_mode: 'bridge_relay',
      relay_status: 'none',
      delivery_status: 'queued',
      ips: ['198.22.15.145'],
      error_message: '交付需要重新认证：请重新连接 SSH 后继续（作业进度已保留）',
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(done)
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))
    vi.mocked(logCollectApi.deliverTask).mockReset().mockResolvedValue({
      already_delivered: false,
      delivery_status: 'queued',
      delivery_attempts: 1,
      source_path: archivePath,
      upload: {
        upload_id: 'up-reauth',
        upload_token: 'token-reauth',
        chunk_size: 8388608,
        part_count: 1024,
        total_size: 8578762102,
        uploaded_parts: [],
        missing_parts: [],
      },
    } as any)
    vi.mocked(logCollectApi.getRelay).mockResolvedValue({ relay_status: 'success' } as any)

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    // 平台那条中文快照不是实时状态：结果态仍应给出补交付入口
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务已完成！', percent: 100, done: 6, total: 6,
          node_state: 'completed', archive_path: archivePath, archive_exists: true,
          upload_state: '',
          hosts: [{ ip: '198.22.15.145', status: '收集完成', percent: 100 }],
          raw: '状态：收集任务已完成！\n总进度：100% - 6/6',
        },
      }),
    })
    await flushPromises()

    const upload = wrapper.findAll('button').find((item) => item.text() === '上传到平台')
    expect(upload).toBeTruthy()
    vi.mocked(logCollectApi.patchTask).mockClear()
    sentMessages.length = 0
    await upload!.trigger('click')
    await flushPromises()

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result', log_action: 'stat', status: 'ok',
        log_data: { size: 8578762102, exists: true },
      }),
    })
    await flushPromises()
    await vi.waitFor(() => expect(logCollectApi.deliverTask).toHaveBeenCalledTimes(1))
    await vi.waitFor(() =>
      expect(sentMessages.some((m) => m.includes('"type":"delivery_submit"'))).toBe(true),
    )
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'delivery_result', log_action: 'submit', status: 'ok',
        log_data: { job_id: 'dj-task-needs-reauth' },
      }),
    })
    await flushPromises()
    await vi.waitFor(() =>
      expect(sentMessages.some((m) => m.includes('"type":"delivery_status"'))).toBe(true),
    )

    // 桥侧：作业仍在、进度为零，只是等节点会话重建
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'delivery_result', log_action: 'status', status: 'ok',
        log_data: {
          job_id: 'dj-task-needs-reauth', phase: 'failed', needs_reauth: true,
          uploaded_parts: 0, part_count: 1024,
        },
      }),
    })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.text()).toContain('交付已暂停'))

    // 1) 唯一合法出口是「继续交付」：重传按钮、重传文案、清理路径全部消失
    const resume = wrapper.findAll('button').find((item) => item.text() === '继续交付')
    expect(resume).toBeTruthy()
    expect(wrapper.findAll('button').some((item) => item.text() === '上传到平台')).toBe(false)
    expect(wrapper.text()).not.toContain('可点「上传到平台」')
    expect(wrapper.findAll('.alert-warning').map((alert) => alert.text()).join('')).not.toContain(archivePath)
    // 2) 中文快照绝不回写：平台没有 needs_reauth 字段，写回去只会被归因成 LC-ENV-006
    const wroteFailure = vi.mocked(logCollectApi.patchTask).mock.calls.some(
      ([, body]: any) => body?.error_code || body?.error_message || body?.status === 'failed',
    )
    expect(wroteFailure).toBe(false)

    // 3) resume 必须带原 job_id：不是重新 /deliver，已传分片不会作废
    sentMessages.length = 0
    await resume!.trigger('click')
    await flushPromises()
    await vi.waitFor(() =>
      expect(sentMessages.some((m) => m.includes('"type":"delivery_resume"'))).toBe(true),
    )
    const resumeMsg = JSON.parse(
      sentMessages.find((m) => m.includes('"type":"delivery_resume"')) || '{}',
    )
    expect(resumeMsg.job_id).toBe('dj-task-needs-reauth')
    expect(logCollectApi.deliverTask).toHaveBeenCalledTimes(1)

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'delivery_result', log_action: 'resume', status: 'ok', message: '已重新排队',
      }),
    })
    await flushPromises()
    await vi.waitFor(() =>
      expect(sentMessages.some((m) => m.includes('"type":"delivery_status"'))).toBe(true),
    )
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'delivery_result', log_action: 'status', status: 'ok',
        log_data: { job_id: 'dj-task-needs-reauth', phase: 'done' },
      }),
    })
    await flushPromises()
    await vi.waitFor(() => expect(logCollectApi.getRelay).toHaveBeenCalled())
    await vi.waitFor(() =>
      expect(
        vi.mocked(logCollectApi.patchTask).mock.calls.some(
          ([, body]: any) => patchStatus(body) === 'completed',
        ),
      ).toBe(true),
    )
    expect(wrapper.text()).not.toContain('交付已暂停')
    wrapper.unmount()
  })

  /**
   * 现场回归（工单 Q2026102701193，2026-10-27）：
   * 节点 acli 报「日志收集单发送状态：发送成功」，插件随即自删 zip；平台因漏记
   * delivery_status 被判成"未交付 + 包仍在节点"，于是结果页一直挂「上传到平台」，
   * 点下去 stat exit 1，点重新收集又被前置守卫拦住 —— 完全死锁。
   *
   * 契约：P1 的交付结论只认节点报告。报告成功就补登 delivered，不给上传入口。
   */
  it('节点报 P1 发送成功但平台漏记时，补登已交付且不提供「上传到平台」', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.24.194', port: 22, username: 'root' }
    const archivePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026102701193.zip'
    const done = taskFixture({
      task_id: 'task-p1-done',
      status: 'completed',
      progress: 100,
      archive_path: archivePath,
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      relay_status: 'none',
      delivery_status: 'none',
      ips: ['172.28.24.194'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    // 交付终态由服务端写：自报入口返回的是权威快照，前端只做回填。
    let attested = false
    vi.mocked(logCollectApi.attestP1Delivered).mockImplementation(async () => {
      attested = true
      return { ...done, delivery_status: 'delivered' as const }
    })
    vi.mocked(logCollectApi.getTask).mockImplementation(async () =>
      attested ? { ...done, delivery_status: 'delivered' as const } : done,
    )
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    // 现场真实报告：发送成功；路径仍在报告里，但文件已被插件删除
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集已完成！',
          percent: 100,
          done: 1,
          total: 1,
          node_state: 'completed',
          archive_path: archivePath,
          archive_exists: false,
          upload_state: '发送成功',
          hosts: [{ ip: '172.28.24.194', status: '收集完成', percent: 100 }],
          raw: '状态：收集已完成！\n压缩包路径：/sf/data/local/acli/tmp/data/log_collect/Q2026102701193.zip\n发送地址：http://acli.sangfor.com.cn:5888\n状态：成功',
        },
      }),
    })
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 20))
    await flushPromises()

    // 关键：弱证据必须经服务端入口落库（浏览器不可能自己写 delivered）
    await vi.waitFor(() => expect(logCollectApi.attestP1Delivered).toHaveBeenCalled())
    expect(vi.mocked(logCollectApi.attestP1Delivered).mock.calls[0][1]).toMatchObject({
      upload_state: '发送成功',
    })
    const patches = vi.mocked(logCollectApi.patchTask).mock.calls.map(([, body]: any) => body)
    expect(patches.some((body: any) => body?.delivery_status !== undefined)).toBe(false)
    // 关键：不得再出现补交付入口
    expect(wrapper.findAll('button').some((item) => item.text() === '上传到平台')).toBe(false)
    expect(wrapper.text()).toContain('已由插件直传日志服务器')
    wrapper.unmount()
  })

  /**
   * 2026-11-06 英文环境实测回归：acli 输出 `Status: Success`，
   * 旧代码用 `includes('成功')` 判不出已交付，P1 结果页会挂「上传到平台」，
   * 新建任务收尾还会被 finishP1 抛错阻断。
   */
  it('英文 upload_state=Success 时 P1 交付证据仍成立，不给补交付入口', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.24.194', port: 22, username: 'root' }
    const archivePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026110666666.zip'
    const done = taskFixture({
      task_id: 'task-p1-en',
      status: 'completed',
      progress: 100,
      archive_path: archivePath,
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      relay_status: 'none',
      delivery_status: 'none',
      ips: ['172.28.24.194'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    let attested = false
    vi.mocked(logCollectApi.attestP1Delivered).mockImplementation(async () => {
      attested = true
      return { ...done, delivery_status: 'delivered' as const }
    })
    vi.mocked(logCollectApi.getTask).mockImplementation(async () =>
      attested ? { ...done, delivery_status: 'delivered' as const } : done,
    )
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: 'Collect task has been completed!',
          percent: 100,
          done: 1,
          total: 1,
          node_state: 'completed',
          archive_path: archivePath,
          archive_exists: false,
          upload_state: 'Success',
          hosts: [{ ip: '172.28.24.194', status: 'Collection successful', percent: 100 }],
          raw: 'Status: Collect task has been completed!\\nSend address: http://acli.sangfor.com.cn:5888/\\nStatus: Success',
        },
      }),
    })
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 20))
    await flushPromises()

    // 英文环境同样走服务端自报入口：判定口径两端一致（先失败后成功、中英双语）
    await vi.waitFor(() => expect(logCollectApi.attestP1Delivered).toHaveBeenCalled())
    expect(vi.mocked(logCollectApi.attestP1Delivered).mock.calls[0][1]).toMatchObject({
      upload_state: 'Success',
    })
    const patches = vi.mocked(logCollectApi.patchTask).mock.calls.map(([, body]: any) => body)
    expect(patches.some((body: any) => body?.delivery_status !== undefined)).toBe(false)
    expect(wrapper.findAll('button').some((item) => item.text() === '上传到平台')).toBe(false)
    expect(wrapper.text()).toContain('已由插件直传日志服务器')
    wrapper.unmount()
  })

  /**
   * 现场反馈（2026-10-26 22:40）：刷新页面重新登录后接管进行中任务，
   * 只能看到「采集 0%」，表单里的故障场景/时间范围/目标主机全是空默认值，
   * 用户无法确认"这次到底下发了什么"。
   *
   * 平台任务里一直存着 modules / date_from / date_to / ips，缺的是接管时的回填。
   */
  it('接管进行中任务时把平台记录的下发参数回填到表单', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.24.129', port: 22, username: 'admin' }
    const live = taskFixture({
      task_id: 'task-live',
      status: 'collecting',
      progress: 0,
      finished_at: null,
      archive_path: null,
      upload_mode: null,
      // 与现场一致：只选 1 台，而表单默认是 all（会显示"已全选"）
      modules: ['vm_start'],
      date_from: '2026-10-25',
      date_to: '2026-10-26',
      ips: ['172.28.24.131'],
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [live] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(live)

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 20))
    await flushPromises()

    // 目标主机不能再停留在默认的 all
    expect(wrapper.text()).not.toContain('已全选')
    // 必须明确告诉用户：这些参数来自平台任务记录，而不是待填草稿
    expect(wrapper.text()).toContain('参数来自平台任务记录')
    wrapper.unmount()
  })

  /**
   * 现场（Q2026101401683 / 2026-10-26 23:22）：P1 直传把包发给日志服务器期间，
   * acli 仍输出「收集任务进行中！总进度 85%」并停留 30 多秒，步骤条却停在「采集」，
   * 用户以为采集卡死——实际节点已经在发送了。
   *
   * 契约：upload_state 出现「发送中」时必须切到「上传」步骤并显示发送状态。
   */
  it('P1 直传进入发送阶段时步骤条切到「上传」，不再停在采集 85%', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const live = taskFixture({
      task_id: 'task-live',
      status: 'collecting',
      progress: 0,
      finished_at: null,
      archive_path: null,
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      ips: ['172.28.25.1', '172.28.25.2'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [live] })
    vi.mocked(logCollectApi.getTask).mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      return live
    })
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({ ...live, progress: 85 })

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 40))
    await flushPromises()

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务进行中！',
          percent: 85,
          done: 2,
          total: 2,
          node_state: 'running',
          upload_state: '发送中',
          archive_path: '/sf/data/local/acli/tmp/data/log_collect/Q2026102300001.zip',
          hosts: [
            { ip: '172.28.25.1', status: '收集完成', percent: 100 },
            { ip: '172.28.25.2', status: '收集完成', percent: 100 },
          ],
          raw: '状态：收集任务进行中！\n总进度：85% - 2/2\n日志发送中',
        },
      }),
    })
    await flushPromises()

    expect(wrapper.text()).toContain('正在发送到日志服务器')
    expect(wrapper.text()).toContain('发送中')
    wrapper.unmount()
  })

  /**
   * 现场回归（工单 Q2026101401683）：「压缩包大小」长期显示「未记录（直传后压缩包已删除）」。
   *
   * staging 里该工单 40 条 progress 事件的 archive_size 全为空，成因有两层：
   * ① 插件在「进行中 / 上传中」只打印路径标题、不给真实路径，bridge 无从 stat
   *    （由 bridge 侧 fallbackLogCollectArchivePath 解决）；
   * ② 即使过程中量到过，前端也只取「完成那一刻」的快照去 PATCH —— 而那一刻 P1 已上传成功、
   *    插件已自删包，size 必然为空。观测值就这样被时间冲掉了。
   *
   * 本用例锁住 ②：过程中量到的值必须穿过时间写进完成记录。
   */
  it('同工单重收时，最后一次观测的体积覆盖早期残留旧包，不按旧值提交（Q2026112700769）', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const live = taskFixture({
      task_id: 'task-archive-residual',
      status: 'collecting',
      progress: 85,
      finished_at: null,
      archive_path: null,
      upload_mode: 'acli_direct',
      ips: ['172.28.25.1'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [live] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(live)
    vi.mocked(logCollectApi.patchTask).mockReset()
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({
      ...live,
      status: 'completed',
      progress: 100,
      archive_size: 152850599,
    })

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    const refresh = () => wrapper.findAll('button').find((item) => item.text() === '刷新进度')
    const pushProgress = (logData: Record<string, unknown>) =>
      fakeSocket.onmessage?.({
        data: JSON.stringify({ type: 'log_collect_result', log_action: 'progress', status: 'ok', log_data: logData }),
      })

    // 1) 采集刚开始：固定路径上还是上一批次取消任务残留的旧包（4.17 GiB）
    await refresh()!.trigger('click')
    await flushPromises()
    pushProgress({
      status: '收集任务进行中！',
      percent: 85,
      done: 1,
      total: 1,
      node_state: 'running',
      archive_path: '',
      archive_size: 4478420847,
      hosts: [],
      raw: '状态：收集任务进行中！',
    })
    await flushPromises()

    // 2) 新包生成：只剩 146 MiB，必须覆盖旧包体积
    await refresh()!.trigger('click')
    await flushPromises()
    pushProgress({
      status: '收集任务进行中！',
      percent: 85,
      done: 1,
      total: 1,
      node_state: 'running',
      archive_path: '',
      archive_size: 152850599,
      upload_state: '发送中',
      hosts: [{ ip: '172.28.25.1', status: '收集完成', percent: 100 }],
      raw: '状态：收集任务进行中！',
    })
    await flushPromises()

    // 3) 完成：P1 上传成功、插件已自删包，这次采样量不到大小
    await refresh()!.trigger('click')
    await flushPromises()
    pushProgress({
      status: '收集任务已完成！',
      percent: 100,
      done: 1,
      total: 1,
      node_state: 'completed',
      archive_path: '/sf/data/local/acli/tmp/data/log_collect/Q2026112700769.zip',
      upload_state: '发送成功',
      hosts: [{ ip: '172.28.25.1', status: '收集完成', percent: 100 }],
      raw: '状态：收集任务已完成！\n归档状态：发送成功',
    })
    await flushPromises()

    const completed = vi
      .mocked(logCollectApi.patchTask)
      .mock.calls.filter(([, body]: any) => patchStatus(body) === 'completed')
    expect(completed).toHaveLength(1)
    // 关键：提交的是最后观测到的 146 MiB，而不是早期残留旧包的 4.17 GiB
    expect((completed[0][1] as any).node_observed.archive_size).toBe(152850599)
    wrapper.unmount()
  })

  it('过程中量到过压缩包大小时，完成 PATCH 必须带上它（而不是完成瞬间的空值）', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const live = taskFixture({
      task_id: 'task-archive-size',
      status: 'collecting',
      progress: 85,
      finished_at: null,
      archive_path: null,
      upload_mode: 'acli_direct',
      ips: ['172.28.25.1'],
      detail: {},
    })
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [live] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(live)
    // 调用记录跨用例累积，这里先清空，否则会把别的用例的 PATCH 一起数进来
    vi.mocked(logCollectApi.patchTask).mockReset()
    vi.mocked(logCollectApi.patchTask).mockResolvedValue({
      ...live,
      status: 'completed',
      progress: 100,
      archive_size: 314572800,
    })

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    const refresh = () => wrapper.findAll('button').find((item) => item.text() === '刷新进度')
    const pushProgress = (logData: Record<string, unknown>) =>
      fakeSocket.onmessage?.({
        data: JSON.stringify({ type: 'log_collect_result', log_action: 'progress', status: 'ok', log_data: logData }),
      })

    // 1) 上传窗口内的一次采样：包还在，量到了大小
    expect(refresh()).toBeTruthy()
    await refresh()!.trigger('click')
    await flushPromises()
    pushProgress({
      status: '收集任务进行中！',
      percent: 85,
      done: 1,
      total: 1,
      node_state: 'running',
      archive_path: '',
      archive_size: 314572800,
      upload_state: '',
      hosts: [{ ip: '172.28.25.1', status: '收集完成', percent: 100 }],
      raw: '状态：收集任务进行中！\n总进度：85% - 1/1',
    })
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))

    // 2) 完成那一刻：P1 已上传成功、插件已自删包，这次采样量不到大小
    await refresh()!.trigger('click')
    await flushPromises()
    pushProgress({
      status: '收集任务已完成！',
      percent: 100,
      done: 1,
      total: 1,
      node_state: 'completed',
      archive_path: '/sf/data/local/acli/tmp/data/log_collect/Q2026102300001.zip',
      upload_state: '发送成功',
      hosts: [{ ip: '172.28.25.1', status: '收集完成', percent: 100 }],
      raw: '状态：收集任务已完成！\n归档状态：发送成功',
    })
    await flushPromises()

    const completed = vi
      .mocked(logCollectApi.patchTask)
      .mock.calls.filter(([, body]: any) => patchStatus(body) === 'completed')
    expect(completed).toHaveLength(1)
    // 关键：带上过程中量到的 300MB，而不是完成瞬间的空值；
    // 且这些只能作为节点事实放进 node_observed，顶层不再写结论字段。
    expect((completed[0][1] as any).node_observed.archive_size).toBe(314572800)
    expect((completed[0][1] as any).status).toBeUndefined()
    wrapper.unmount()
  })

  it('平台结论优先：1130 零产物显示未取到有效日志，不再宣称已完成', async () => {
    const task = taskFixture({
      task_id: 'task-1130',
      status: 'completed',
      progress: 100,
      upload_mode: 'bridge_relay',
      archive_size: null,
      delivery_status: 'none',
      display: {
        phase: 'settled', phase_label: '已结束',
        conclusion: 'failed', conclusion_label: '未取到有效日志', conclusion_tone: 'error',
        conditions: [{ key: 'artifact_missing', label: '未取到有效日志' }, { key: 'handoff_pending', label: '采集完成但未交付' }],
        progress_percent: 100,
      },
      artifact: {
        quality: 'invalid', quality_label: '未取到有效日志', reason: 'missing', reason_text: '未发现压缩包',
        size: null, size_text: '—', entry_count: null, entry_total_bytes: null,
        entry_total_text: null, source: 'size_inference',
      },
    } as any)
    const wrapper = await mountResultTask(task)
    const text = wrapper.text()
    expect(text).toContain('未取到有效日志')
    expect(text).toContain('采集完成但未交付')
    expect(text).not.toContain('该工单已完成日志收集并已交付')
    wrapper.unmount()
  })

  it('0624 空壳包已交付显示「已交付 · 有疑点」，不是绿色成功', async () => {
    const task = taskFixture({
      task_id: 'task-0624', status: 'completed', delivery_status: 'delivered', archive_size: 608,
      upload_mode: 'bridge_relay',
      display: {
        phase: 'settled', phase_label: '已结束',
        conclusion: 'partial', conclusion_label: '已交付 · 有疑点', conclusion_tone: 'warning',
        conditions: [{ key: 'artifact_missing', label: '未取到有效日志' }], progress_percent: 100,
      },
    } as any)
    const wrapper = await mountResultTask(task)
    expect(wrapper.text()).toContain('已交付 · 有疑点')
    expect(wrapper.text()).toContain('观察事实')
    expect(wrapper.text()).toContain('未取到有效日志')
    wrapper.unmount()
  })

  it('create 消息透传证据票据，界面不展示票据本身', async () => {
    // 用真实实现验证序列化字段，避免"只测到桩"的假绿灯。
    const actual = await vi.importActual<typeof import('@/api/terminal')>('@/api/terminal')
    const message = actual.buildLogCollectMessage('Q2026111200624', 'create', {
      execId: 'task-1',
      evidenceTicket: '1763000000.abcdef',
      platformUrl: 'https://hci.example',
      evidenceTLSInsecure: true,
    })
    expect(JSON.parse(message)).toMatchObject({
      log_action: 'create', exec_id: 'task-1', evidence_ticket: '1763000000.abcdef',
      platform_url: 'https://hci.example', tls_insecure: true,
    })
    const wrapper = await mountPanel()
    expect(wrapper.text()).not.toContain('evidence_ticket')
    wrapper.unmount()
  })

  // 回归（Q2026112701015 / Q2026110302166）：结果态打开时 S6 归档校验仍在等待中，
  // 平台侧后台对账确认归档后，自动刷新必须把最新快照读回来并从「等待中」变「成功」，
  // 同时 custom-ui 隐藏 S7/S8（仅保留在 admin-ui）。
  it('结果态自动对账会重读任务：归档到达后 S6 从「等待中」自动变「成功」且隐藏 S7/S8', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const stages = (status: string, label: string) => [
      {
        key: 'S6',
        label: '归档校验',
        scopes: ['cloud'],
        scope_label: '云端',
        components: [],
        status,
        status_label: label,
        criteria: '',
        fault_code: null,
        customer_text: null,
      },
      {
        key: 'S7',
        label: '证据回传',
        scopes: ['local', 'cloud'],
        scope_label: '本地 → 云端',
        components: [],
        status: 'waiting',
        status_label: '等待中',
        criteria: '',
        fault_code: null,
        customer_text: null,
      },
      {
        key: 'S8',
        label: '结论呈现',
        scopes: ['cloud'],
        scope_label: '云端',
        components: [],
        status: 'running',
        status_label: '进行中',
        criteria: '',
        fault_code: null,
        customer_text: null,
      },
    ]
    const waitingTask = taskFixture({
      task_id: 'task-s6-wait',
      status: 'completed',
      delivery_status: 'none',
      finished_at: new Date().toISOString(),
      display: {
        phase: 'settled',
        phase_label: '归档校验中',
        lifecycle: 'running',
        conclusion: 'partial',
        conclusion_label: '等待归档校验',
        conclusion_tone: 'warning',
        conditions: [{ key: 'archive_pending', label: '等待日志服务器归档' }],
        progress_percent: 100,
        stages: stages('waiting', '等待中'),
        customer_stages: [stages('waiting', '等待中')[0]],
      },
    } as any)
    try {
      const wrapper = await mountResultTask(waitingTask)
      expect(wrapper.text()).toContain('归档校验')
      expect(wrapper.text()).toContain('等待中')
      expect(wrapper.text()).not.toContain('S7')
      expect(wrapper.text()).not.toContain('S8')

      // 平台侧 log-server 归档落库后，下一次自动刷新必须把最新快照读回来
      vi.mocked(logCollectApi.getTask).mockResolvedValue({
        ...waitingTask,
        delivery_status: 'delivered',
        updated_at: new Date().toISOString(),
        display: {
          ...(waitingTask.display as any),
          lifecycle: 'ended',
          conclusion: 'success',
          conclusion_label: '已交付',
          stages: stages('success', '成功'),
          customer_stages: [stages('success', '成功')[0]],
        },
      } as any)

      await vi.advanceTimersByTimeAsync(6000)
      await flushPromises()

      expect(logCollectApi.getTask).toHaveBeenCalledWith('task-s6-wait')
      expect(wrapper.text()).toContain('成功')
      expect(wrapper.text()).not.toContain('等待中')
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  // 回归（Q2026110302166）：自定义场景下发时 acli 要求 `-m core`，平台把 modules
  // 覆写成 ["core"]。展示若直接读 modules，用户选的 test 就变成「core文件」。
  it('自定义场景任务显示场景名，而不是被覆写的 core 槽位', async () => {
    const wrapper = await mountResultTask(
      taskFixture({
        modules: ['core'],
        custom_scenario_id: '61f383e7-0000-0000-0000-000000000001',
        scenario_kind: 'custom',
        scenario_label: 'test',
        scenario_slot: 'core',
      } as any),
    )

    expect(wrapper.text()).toContain('test（自定义场景）')
    expect(wrapper.text()).not.toContain('core文件')
  })

  it('默认场景任务仍按专项文案展示，不受场景字段影响', async () => {
    const wrapper = await mountResultTask(taskFixture({ modules: ['vm_suspend'] } as any))

    expect(wrapper.text()).toContain('虚拟机挂起专项')
  })

  it('P1 直传失败但节点包仍在：上传到平台入口可见，点击先切中转模式并留审计', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '10.5.34.110', port: 22, username: 'root' }
    const archivePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026121600687.zip'
    const done = taskFixture({
      task_id: 'task-p1-upload-failed',
      case_id: 'Q2026121600687',
      status: 'completed',
      progress: 100,
      archive_path: archivePath,
      archive_size: 1350230572,
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      relay_status: 'none',
      delivery_status: 'none',
      ips: ['10.5.34.110'],
      detail: {},
    } as any)
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(done)
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))
    // 5888 没有归档件：旧逻辑会因此进入 10 分钟等待，把补交付入口藏掉
    vi.mocked(logCollectApi.verifyP1Archive).mockResolvedValue({
      verified: false,
      reason: 'archive_missing',
    } as any)
    vi.mocked(logCollectApi.deliverTask).mockRejectedValue(new Error('测试提前结束，不真正上传'))

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()

    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务已完成！',
          percent: 100,
          done: 1,
          total: 1,
          node_state: 'completed',
          archive_path: archivePath,
          archive_exists: true,
          upload_state: '失败',
          upload_error: '401 Client Error: UNAUTHORIZED',
          hosts: [{ ip: '10.5.34.110', status: '收集完成', percent: 100 }],
          raw: '状态：收集任务已完成！\n归档状态：失败',
        },
      }),
    })
    await flushPromises()

    // 核验请求必须带上节点自报的上传状态，让服务端持久化失败证据
    await vi.waitFor(() => expect(logCollectApi.verifyP1Archive).toHaveBeenCalled())
    const verifyArgs = vi.mocked(logCollectApi.verifyP1Archive).mock.calls[0]
    expect(verifyArgs[3]).toBe('失败')
    expect(verifyArgs[4]).toBe('401 Client Error: UNAUTHORIZED')

    const upload = wrapper.findAll('button').find((item) => item.text() === '上传到平台')
    expect(upload).toBeTruthy()
    vi.mocked(logCollectApi.patchTask).mockClear()
    await upload!.trigger('click')
    await flushPromises()

    // 先探包存在性（补交付的物理前提）
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'stat',
        status: 'ok',
        log_data: { size: 1350230572, exists: true },
      }),
    })
    await flushPromises()

    // 切到平台中转并留下审计字段，再走既有 direct 补交付
    await vi.waitFor(() =>
      expect(
        vi
          .mocked(logCollectApi.patchTask)
          .mock.calls.some(
            ([, body]: any) =>
              body?.upload_mode === 'bridge_relay' &&
              body?.detail?.upload_mode_switched_from === 'acli_direct' &&
              body?.detail?.upload_mode_switched_source === 'manual_upload_from_node',
          ),
      ).toBe(true),
    )
    wrapper.unmount()
  })

  it('未交付且节点包仍在同路径时，重新收集前先提示补交付/确认覆盖', async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '10.5.34.110', port: 22, username: 'root' }
    const archivePath = '/sf/data/local/acli/tmp/data/log_collect/Q2026121600688.zip'
    const done = taskFixture({
      task_id: 'task-recollect-guard',
      case_id: 'Q2026121600688',
      status: 'completed',
      progress: 100,
      archive_path: archivePath,
      archive_size: 104857600,
      upload_mode: 'acli_direct',
      remote_url: 'http://acli.sangfor.com.cn:5888',
      relay_status: 'none',
      delivery_status: 'none',
      ips: ['10.5.34.110'],
      detail: { p1_upload_check: { status: 'failed', upload_state: '失败' } },
    } as any)
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 1, items: [done] })
    vi.mocked(logCollectApi.getTask).mockResolvedValue(done)
    vi.mocked(logCollectApi.patchTask).mockImplementation(async (_id, body: any) => applyPatch(done, body))

    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 30))
    await flushPromises()
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'progress',
        status: 'ok',
        log_data: {
          status: '收集任务已完成！',
          percent: 100,
          done: 1,
          total: 1,
          node_state: 'completed',
          archive_path: archivePath,
          archive_exists: true,
          upload_state: '失败',
          hosts: [{ ip: '10.5.34.110', status: '收集完成', percent: 100 }],
          raw: '状态：收集任务已完成！\n归档状态：失败',
        },
      }),
    })
    await flushPromises()

    const recollect = wrapper.findAll('button').find((item) => item.text() === '重新收集')
    expect(recollect).toBeTruthy()

    // 用户选「先去补交付」：停留在结果态，不进入表单
    const cancelSpy = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
    await recollect!.trigger('click')
    await flushPromises()
    expect(cancelSpy).toHaveBeenCalledOnce()
    expect(String(cancelSpy.mock.calls[0][0])).toContain('覆盖')
    expect(wrapper.find('.lc-result').exists()).toBe(true)
    cancelSpy.mockRestore()

    // 用户确认覆盖：照常回到表单重新收集
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as any)
    await recollect!.trigger('click')
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await flushPromises()
    expect(confirmSpy).toHaveBeenCalledOnce()
    expect(wrapper.find('.lc-result').exists()).toBe(false)
    confirmSpy.mockRestore()
    wrapper.unmount()
  })
})

/**
 * 布局契约：底条与内容必须分属两层。
 *
 * 历史问题：底条用 `position:sticky` + 负 `bottom` 钉在滚动容器底部。sticky 粘住时
 * 只是把元素"平移"上去，并不腾出它原本占的流动空间，所以只要不是滚到最顶/最底，
 * 它就会盖住此刻位于它下方的那条内容——实测就是「节点任务进行中」这类提示条下半截
 * 被吃掉；提示文案换行时提示条更高，被吃掉的比例更明显（用户反馈的原话）。
 *
 * 修法不是调 sticky 的偏移量（那只是在换一个被吃掉的像素数），而是让内容区自己滚、
 * 底条作为 flex 尾项占据真实高度：两者没有共同的滚动层，就没有抢占关系。
 */
describe('LogCollectPanel 底条与内容分层', () => {
  const SOURCE = readFileSync(resolve(process.cwd(), 'src/components/LogCollectPanel.vue'), 'utf-8')

  it('内容区 .lc-scroll 与底条 .lc-composer 是兄弟节点', () => {
    const wrapper = mountPanel()
    const scroll = wrapper.find('.lc-scroll')
    expect(scroll.exists()).toBe(true)
    // 底条一旦落在滚动容器里，滚动时必然与内容互相覆盖
    expect(scroll.find('.lc-composer').exists()).toBe(false)
    expect(wrapper.find('.lc-panel > .lc-composer').exists()).toBe(true)
    wrapper.unmount()
  })

  it('滚动由内容区自己承担，根容器只负责切分两行', () => {
    const wrapper = mountPanel()
    expect(wrapper.find('.lc-scroll').classes()).toContain('lc-scroll')
    // 根容器含 .lc-scroll 与 .lc-composer 两个子层
    expect(wrapper.findAll('.lc-panel > div')).toHaveLength(2)
    wrapper.unmount()
  })

  it('底条不再用 sticky + 负 bottom 假装贴底（负偏移必然压住一条内容）', () => {
    const rule = SOURCE.match(/\.lc-composer\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(rule).not.toMatch(/position:\s*sticky/)
    expect(rule).not.toMatch(/bottom:\s*-/)
    expect(rule).not.toMatch(/z-index/)
  })

  it('面板 padding 下沉到滚动容器，底条才能通栏贴边', () => {
    const panelRule = SOURCE.match(/\.lc-panel\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    const scrollRule = SOURCE.match(/\.lc-scroll\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(panelRule).not.toMatch(/padding:/)
    expect(scrollRule).toMatch(/padding:\s*12px 16px/)
    expect(scrollRule).toMatch(/overflow-y:\s*auto/)
  })
})

/**
 * 固定提示区：第一次修底条时只把"内容"和"底条"分成两层，
 * 但报错与状态提示仍留在滚动内容里，于是换了个方向继续出问题——
 * 滚到顶部时报错被内容区上边界切掉上半行，滚到底部时底部提示被切掉下半行。
 *
 * 裁切来自"滚动容器边界"，不是元素互相遮挡，所以再调 padding / z-index 都治不好；
 * 唯一解是把必须被读到的提示移出滚动层。这组断言把这个结构钉死。
 */
describe('LogCollectPanel 固定提示区', () => {
  const SOURCE = readFileSync(resolve(process.cwd(), 'src/components/LogCollectPanel.vue'), 'utf-8')
  const alertsBlock = SOURCE.split('class="lc-alerts"')[1]?.split('<div class="lc-scroll">')[0] ?? ''
  const scrollBlock =
    SOURCE.split('<div class="lc-scroll">')[1]?.split('class="panel-composer lc-composer"')[0] ?? ''

  it('固定的提示区与滚动内容区是兄弟，不在滚动层内', () => {
    expect(alertsBlock).not.toBe('')
    expect(scrollBlock).not.toBe('')
    // 固定区在前、滚动区在后：提示永远出现在内容上方，不随滚动移动
    expect(SOURCE.indexOf('class="lc-alerts"')).toBeLessThan(SOURCE.indexOf('class="lc-scroll"'))
  })

  it('报错 / 对账 / 清理提示都在固定区，不在滚动区', () => {
    for (const marker of ['lc-sync', 'lc-cleanup', '环境准备失败']) {
      expect(alertsBlock).toContain(marker)
      expect(scrollBlock).not.toContain(marker)
    }
  })

  it('固定区自身不吃 flex 空间，且有高度上限兜底', () => {
    const rule = SOURCE.match(/\.lc-alerts\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(rule).toMatch(/flex:\s*0 0 auto/)
    expect(rule).toMatch(/max-height:\s*45%/)
    expect(rule).toMatch(/overflow-y:\s*auto/)
  })
})

/**
 * 滚动容器子项禁止被压缩：现场第三次反馈的真正病灶，也是前两次修复（#1295 底条分层、
 * #1299 固定提示区）都漏掉的那一层。
 *
 * 机制：`.lc-scroll` / `.lc-alerts` 都是 flex 列 + `overflow-y:auto`，内容超出产生负剩余
 * 空间，由子项 `flex-shrink` 消化。`el-form` 等子项 `overflow:visible`，`min-height:auto`
 * 等于内容高，压不动；`el-alert` 自带 `overflow:hidden`，自动最小尺寸退化为 0，负空间
 * 便全部灌到提示条上——64px 被压成 16px，再被 `align-items:center` 上下对半裁。
 * 盒子整齐堆叠、永不重叠，所以过去"overlap=0"的验收必然通过：指标错了，不是改得不够。
 *
 * happy-dom 没有排版引擎，量不出 clientHeight，这里只能当"门铃"：守卫规则 + 它守卫的
 * 容器结构同时存在，才有意义（去掉任何一半，压缩就会回来）。真正的几何结论由
 * `scripts/verify/verify_log_collect_alert_layout.py` 在 Chromium 里量 clientHeight ≥
 * scrollHeight 得出，两者分工不可互相替代。
 */
describe('LogCollectPanel 提示条不得被 flex 压缩', () => {
  const SOURCE = readFileSync(resolve(process.cwd(), 'src/components/LogCollectPanel.vue'), 'utf-8')
  const ruleOf = (selector: string) =>
    SOURCE.match(new RegExp(`${selector}\\s*\\{([\\s\\S]*?)\\}`))?.[1] ?? ''
  const guardRule = SOURCE.match(/\.lc-scroll > \*,[\s\S]*?\{([\s\S]*?)\}/)?.[1] ?? ''

  it('两个容器仍是 flex 列 + 可滚动（压缩的前提还在）', () => {
    for (const selector of ['.lc-scroll', '.lc-alerts']) {
      const rule = ruleOf(selector)
      expect(rule).toMatch(/flex-direction:\s*column/)
      expect(rule).toMatch(/overflow-y:\s*auto/)
    }
  })

  it('两个容器的子项都被禁止收缩', () => {
    // 一条规则同时覆盖两个容器：只护住其中一个，提示就会在另一个"家"里被压扁
    expect(SOURCE).toMatch(/\.lc-scroll > \*/)
    expect(SOURCE).toMatch(/\.lc-alerts > \*/)
    expect(guardRule).toMatch(/flex-shrink:\s*0/)
  })

  it('固定提示区里确实有提示条，守卫不是写了个空规则', () => {
    const alertsBlock = SOURCE.split('class="lc-alerts"')[1]?.split('<div class="lc-scroll">')[0] ?? ''
    expect(alertsBlock).toContain('el-alert')
  })
})

/**
 * acli 安装失败兜底（2026-10-29 Q2026102901049 现场）。
 *
 * 现场形态：上传 92s×3 超时后界面只弹一句错误就结束，用户唯一的出路是重头
 * 再点一次“开始收集”，于是又拉一遍 20MB 并再传一遍。契约：失败必须同时留下
 * 「为什么失败（含具体 md5/sha256）」与「从哪一跳继续」两个出口。
 */
describe('LogCollectPanel acli 安装失败兜底', () => {
  // 新 describe 不继承上面的 beforeEach：消息箱与平台字典必须逐例复位，
  // 否则上一条用例的 sent/probe 会渗到下一条，断言就失去意义。
  beforeEach(() => {
    sentMessages.length = 0
    // 上一条用例的连接已随 unmount 关闭；清掉最新连接，新实例必须自己建一条。
    socketState.latest = null
    mockStore.lastSshHost = ''
    mockStore.sshConnectionState = 'disconnected'
    mockStore.sshCurrentConfig = null
    mockStore.leftPanelWidth = 520
    vi.mocked(logCollectApi.listTasks).mockReset()
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 0, items: [] })
    vi.mocked(logCollectApi.listScenarios).mockReset()
    vi.mocked(logCollectApi.listScenarios).mockResolvedValue([])
    vi.mocked(logCollectApi.getTask).mockReset()
    // 阶段二取票默认成功；不桩它等于在单测里发一次真实 HTTP
    resolveAcliPluginSyncCredentialsMock.mockReset()
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({
      credentials: { platformUrl: 'https://platform.example', pluginTicket: 'tk-7' },
      error: '',
    })
  })

  const mountReady = async () => {
    mockStore.sshConnectionState = 'connected'
    mockStore.sshCurrentConfig = { host: '172.28.25.1', port: 22, username: 'root' }
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()
    return wrapper
  }

  const pushAcliResult = (payload: Record<string, unknown>) => {
    fakeSocket.onmessage?.({ data: JSON.stringify({ type: 'acli_sync_result', ...payload }) })
  }

  const probePayload = (patch: Record<string, unknown> = {}) => ({
    architecture: 'x86_64',
    acli_installed: false,
    acli_version: '',
    acli_build_time: '',
    acli_binary: '',
    available_mb: 540088,
    log_server_reachable: true,
    http_code: 200,
    modules: [],
    hosts: [],
    catalog_source: 'platform_default',
    ...patch,
  })

  const replyProbe = (data: Record<string, unknown>) => {
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: data,
      }),
    })
  }

  it('上传落盘校验不符时展示摘要，并给出「重试上传」而不是从头再来', async () => {
    const wrapper = await mountReady()

    pushAcliResult({
      case_id: 'Q2026102300001',
      status: 'error',
      stage: 'verify',
      error_code: 'LC-INSTALL-007',
      error_retryable: 'true',
      attempts: 3,
      package_size: 18718164,
      package_sha256: 'a1b2c3d4e5f6',
      package_md5: '0f1e2d3c4b5a',
      package_filename: 'acli-installer_v1.0.1.acli',
      package_path: '/sf/data/local/acli-installer_v1.0.1.acli',
      remote_size: 18700000,
      remote_algo: 'sha256',
      remote_digest: 'deadbeefcafe',
      message: '上传内容校验不符：已丢弃远端残包',
    })
    await flushPromises()

    const card = wrapper.find('.lc-acli-fail')
    expect(card.exists()).toBe(true)
    // 摘要必须原样可见：事后核对“传上去的是哪个包”只能靠这几行
    expect(card.text()).toContain('LC-INSTALL-007')
    expect(card.text()).toContain('a1b2c3d4e5f6')
    expect(card.text()).toContain('0f1e2d3c4b5a')
    expect(card.text()).toContain('deadbeefcafe')
    expect(card.text()).toContain('已尝试 3 次')
    expect(card.text()).toContain('17.9 MB')

    const buttons = card.findAll('button').map((btn) => btn.text())
    expect(buttons.some((text) => text.includes('重试上传'))).toBe(true)
    // 包还没被证明正确，不应该先建议“只重装”
    expect(buttons.some((text) => text.includes('重试安装'))).toBe(false)

    // 点「重试上传」必须把 retry_stage 真的发出去（否则 bridge 只能从头下载）
    const uploadButton = card.findAll('button').find((btn) => btn.text().includes('重试上传'))
    await uploadButton!.trigger('click')
    await flushPromises()

    const retry = sentMessages
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.type === 'acli_sync')
      .pop()
    expect(retry?.retry_stage).toBe('upload')
    expect(retry?.node_ip).toBe('172.28.25.1')
  })

  it('安装命令失败时只给「重试安装」（包已校验通过，重传无意义）', async () => {
    const wrapper = await mountReady()

    pushAcliResult({
      case_id: 'Q2026102300001',
      status: 'error',
      stage: 'install',
      error_code: 'LC-INSTALL-002',
      error_retryable: 'true',
      install_exit_code: 2,
      install_output: 'distribute to node 172.28.25.2 failed',
      integrity_state: 'sha256',
      package_sha256: 'feedface',
      message: 'acli 安装命令退出码 2',
    })
    await flushPromises()

    const card = wrapper.find('.lc-acli-fail')
    expect(card.exists()).toBe(true)
    // 安装输出必须上屏：真正的失败原因只出现在这里
    expect(card.text()).toContain('distribute to node 172.28.25.2 failed')
    expect(card.text()).toContain('已通过 SHA-256 内容校验')

    const installButton = card.findAll('button').find((btn) => btn.text().includes('重试安装'))
    expect(installButton).toBeTruthy()
    await installButton!.trigger('click')
    await flushPromises()

    const retry = sentMessages
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.type === 'acli_sync')
      .pop()
    expect(retry?.retry_stage).toBe('install')
  })

  it('不可重试的失败（磁盘不足）不提供重试按钮', async () => {
    const wrapper = await mountReady()

    pushAcliResult({
      case_id: 'Q2026102300001',
      status: 'disk_space_insufficient',
      error_code: 'LC-ENV-007',
      error_retryable: 'false',
      message: '/sf/data/local 目录可用空间不足',
    })
    await flushPromises()

    const card = wrapper.find('.lc-acli-fail')
    expect(card.exists()).toBe(true)
    const labels = card.findAll('button').map((btn) => btn.text())
    expect(labels).toContain('知道了')
    expect(labels.some((text) => text.includes('重试'))).toBe(false)
  })

  /**
   * 阶段二（插件差量收敛）的前端契约。三条都是“不能静默”的具体形态：
   * 凭据要真的下发、回执要真的上屏、未启用要真的说出口。
   */
  it('重试 acli_sync 把阶段二凭据真的发给桥', async () => {
    const wrapper = await mountReady()

    pushAcliResult({
      case_id: 'Q2026102300001',
      status: 'error',
      stage: 'install',
      error_code: 'LC-INSTALL-002',
      error_retryable: 'true',
      message: 'acli 安装命令退出码 2',
    })
    await flushPromises()

    const installButton = wrapper
      .find('.lc-acli-fail')
      .findAll('button')
      .find((btn) => btn.text().includes('重试安装'))
    await installButton!.trigger('click')
    await flushPromises()

    const sync = sentMessages
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.type === 'acli_sync')
      .pop()
    // 只写进 options 不算：“票据没下发到桥”和“桥没拉到清单”在界面上长一个样，
    // 但两者的责任方完全不同。
    expect(sync?.platform_url).toBe('https://platform.example')
    expect(sync?.plugin_ticket).toBe('tk-7')
    expect(sync?.retry_stage).toBe('install')
  })

  it('取票失败时不下发半个凭据，但必须告诉用户阶段二未启用', async () => {
    resolveAcliPluginSyncCredentialsMock.mockResolvedValue({
      credentials: {},
      error: '503 Case Service unavailable',
    })
    const wrapper = await mountReady()

    pushAcliResult({
      case_id: 'Q2026102300001',
      status: 'error',
      stage: 'install',
      error_code: 'LC-INSTALL-002',
      error_retryable: 'true',
      message: 'acli 安装命令退出码 2',
    })
    await flushPromises()

    const installButton = wrapper
      .find('.lc-acli-fail')
      .findAll('button')
      .find((btn) => btn.text().includes('重试安装'))
    await installButton!.trigger('click')
    await flushPromises()

    const sync = sentMessages
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.type === 'acli_sync')
      .pop()
    // 成对下发：取票失败时两个字段都不发，不让桥走去跑一次注定 401 的拉清单。
    expect(sync).toBeTruthy()
    expect(sync?.platform_url).toBeUndefined()
    expect(sync?.plugin_ticket).toBeUndefined()
    // 降级可以，静默不行：插件仍是节点现状这件事必须看得见。
    expect(wrapper.text()).toContain('阶段二未启用')
    expect(wrapper.text()).toContain('503 Case Service unavailable')
  })

  it('阶段二未完成：不改写阶段一结论，但逐节点明细单独上屏', async () => {
    const wrapper = await mountReady()

    pushAcliResult({
      case_id: 'Q2026102300001',
      status: 'installed',
      message: 'acli 安装完成',
      plugin_sync: {
        stage: 'plugin',
        ok: false,
        reason: 'plugin_deploy_failed',
        detail: '1 个插件未收敛到平台期望态',
        desired_count: 2,
        installed: 1,
        overwritten: 0,
        skipped: 0,
        failed: 1,
        nodes: ['172.28.25.1', '172.28.25.2'],
        manifest_version: '2.0',
        plugins: [
          {
            name: 'log_collect',
            action: 'failed',
            hosts: [{ ip: '172.28.25.2', action: 'failed', reason: 'smoke_empty', device_status: 'error' }],
          },
        ],
      },
    })
    await flushPromises()

    // 阶段一成功：不能因此弹出一张“安装失败”的卡片（那会引导用户重传一个已经装好的包）。
    expect(wrapper.find('.lc-acli-fail').exists()).toBe(false)

    const plugin = wrapper.find('.lc-acli-plugin')
    expect(plugin.exists()).toBe(true)
    expect(plugin.text()).toContain('插件同步未完成')
    expect(plugin.text()).toContain('plugin_deploy_failed')
    expect(plugin.text()).toContain('期望 2 个')
    // 逐节点结论：运维要知道的是“哪台、哪个插件、为什么”，不是一句“失败了”。
    expect(plugin.text()).toContain('log_collect@172.28.25.2')
    expect(plugin.text()).toContain('smoke_empty')
    expect(plugin.text()).toContain('172.28.25.1')
  })

  it('旧桥不下发 plugin_sync：不渲染插件区块，也不编造一个“已收敛”', async () => {
    const wrapper = await mountReady()

    pushAcliResult({
      case_id: 'Q2026102300001',
      status: 'up_to_date',
      message: 'acli 工具已就绪且为最新版本',
    })
    await flushPromises()

    expect(wrapper.find('.lc-acli-plugin').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('插件已按平台期望态收敛')
  })

  // 回归：平台没有登记任何插件期望态（acli_plugin 表为空）时，桥会回
  // 「期望 0 个，新增 0、覆盖 0、跳过 0」。什么都没做的空转，长得却像一次
  // 成功收敛，用户只会困惑"到底同步了什么"。这类无害空转不上屏。
  it('期望 0 个且仅有 manifest_empty 警告：不展示插件回执', async () => {
    const wrapper = await mountReady()

    pushAcliResult({
      case_id: 'Q2026102300001',
      status: 'installed',
      message: 'acli 安装完成',
      plugin_sync: {
        stage: 'plugin',
        ok: true,
        desired_count: 0,
        installed: 0,
        overwritten: 0,
        skipped: 0,
        failed: 0,
        nodes: [],
        plugins: [],
        manifest_version: '2.0',
        warnings: ['manifest_empty'],
      },
    })
    await flushPromises()

    expect(wrapper.find('.lc-acli-plugin').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('期望 0 个')
  })

  // 对抗审查：静音空转不能顺手吞掉真实异常。清单为空但有其它警告时必须上屏，
  // 否则"平台清单拉取失败"这类问题会被当成"没事可做"静默掉。
  it('期望 0 个但带非 manifest_empty 警告：仍要展示回执', async () => {
    const wrapper = await mountReady()

    pushAcliResult({
      case_id: 'Q2026102300001',
      status: 'installed',
      message: 'acli 安装完成',
      plugin_sync: {
        stage: 'plugin',
        ok: true,
        desired_count: 0,
        installed: 0,
        overwritten: 0,
        skipped: 0,
        failed: 0,
        nodes: [],
        plugins: [],
        manifest_version: '2.0',
        warnings: ['manifest_empty', 'ticket_rejected'],
      },
    })
    await flushPromises()

    expect(wrapper.find('.lc-acli-plugin').exists()).toBe(true)
    expect(wrapper.text()).toContain('ticket_rejected')
  })

  it('同节点重新探测确认 acli 恢复后清除失败卡片', async () => {
    const wrapper = await mountReady()
    replyProbe(probePayload())
    await flushPromises()

    pushAcliResult({
      status: 'error',
      stage: 'verify',
      error_code: 'LC-INSTALL-006',
      error_retryable: 'true',
      message: 'acli 安装完成但 acli --version 验证失败（exit=1）',
    })
    await flushPromises()
    expect(wrapper.find('.lc-acli-fail').exists()).toBe(true)

    const reprobe = wrapper.findAll('button').find((btn) => btn.text().includes('重新探测'))
    expect(reprobe).toBeTruthy()
    await reprobe!.trigger('click')
    await flushPromises()

    replyProbe(
      probePayload({
        acli_installed: true,
        acli_version: '1.0.0',
        acli_build_time: '2026-05-20 17:22:16',
        acli_binary: '/sf/bin/acli',
        hosts: [{ ip: '172.28.25.1', name: 'node-1', master: true }],
        catalog_source: 'acli_help',
      }),
    )
    await flushPromises()

    expect(wrapper.find('.lc-acli-fail').exists()).toBe(false)
  })

  it('同节点恢复时关闭本次 acli 失败对应的常驻红条', async () => {
    const close = vi.fn()
    const errorSpy = vi.spyOn(ElMessage, 'error').mockReturnValue({ close } as any)
    try {
      const wrapper = await mountReady()
      replyProbe(probePayload())
      await flushPromises()

      pushAcliResult({
        status: 'error',
        stage: 'upload',
        error_code: 'LC-INSTALL-001',
        error_retryable: 'true',
        message: '上传失败',
      })
      await flushPromises()

      const retryUpload = wrapper
        .find('.lc-acli-fail')
        .findAll('button')
        .find((btn) => btn.text().includes('重试上传'))
      await retryUpload!.trigger('click')
      await flushPromises()

      // 重试失败会落新卡片并弹常驻红条；句柄必须挂到卡片上。
      pushAcliResult({
        status: 'error',
        stage: 'upload',
        error_code: 'LC-INSTALL-001',
        error_retryable: 'true',
        message: '上传仍然失败',
      })
      await flushPromises()
      expect(errorSpy).toHaveBeenCalled()

      const reprobe = wrapper.findAll('button').find((btn) => btn.text().includes('重新探测'))
      await reprobe!.trigger('click')
      await flushPromises()
      replyProbe(
        probePayload({
          acli_installed: true,
          acli_version: '1.0.0',
          hosts: [{ ip: '172.28.25.1', name: 'node-1', master: true }],
        }),
      )
      await flushPromises()

      expect(close).toHaveBeenCalled()
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('异节点探测成功不误清旧节点失败卡片', async () => {
    const wrapper = await mountReady()
    replyProbe(probePayload())
    await flushPromises()

    pushAcliResult({
      status: 'error',
      stage: 'verify',
      error_code: 'LC-INSTALL-006',
      error_retryable: 'true',
      message: 'acli 安装完成但 acli --version 验证失败（exit=1）',
    })
    await flushPromises()
    expect(wrapper.find('.lc-acli-fail').exists()).toBe(true)

    // 断开会话后 props.nodeIp 生效：模拟用户切到另一台节点再探测。
    mockStore.sshConnectionState = 'disconnected'
    await wrapper.setProps({ nodeIp: '172.28.25.9' })
    await flushPromises()
    replyProbe(
      probePayload({
        acli_installed: true,
        acli_version: '1.0.0',
        hosts: [{ ip: '172.28.25.9', name: 'node-9', master: true }],
      }),
    )
    await flushPromises()

    expect(wrapper.find('.lc-acli-fail').exists()).toBe(true)
  })

  it('短间隔复查 3 次仍失败时明确提示已自动复查', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const wrapper = await mountReady()
    try {
      replyProbe(probePayload())
      await flushPromises()

      pushAcliResult({
        status: 'error',
        stage: 'verify',
        error_code: 'LC-INSTALL-006',
        error_retryable: 'true',
        message: 'acli 安装完成但 acli --version 验证失败（exit=1）',
      })
      await flushPromises()

      // 3/5/8 秒（含 ±20% 抖动）：分别推进到每次复查到期。
      for (const advance of [4000, 7000, 10000]) {
        await vi.advanceTimersByTimeAsync(advance)
        await flushPromises()
        replyProbe(probePayload())
        await flushPromises()
      }

      const card = wrapper.find('.lc-acli-fail')
      expect(card.exists()).toBe(true)
      expect(card.text()).toContain('已自动复查 3 次仍未恢复')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })
})

/**
 * 现场回归（Q2026110900356，2026-11-09）：P2 交付在 0/64 片被抛断，界面却显示成功。
 *
 * 两个独立缺陷同时成立：
 *   1) 主流程与自动对账并行写状态机 —— 对账先把 status 写成 completed，
 *      主流程随后的 PATCH uploading 吃 409，异常中断整条交付；
 *   2) `completed` 被当成"已交付" —— 进度条变绿、步骤条 4/4、"日志已归档"同屏。
 *
 * 这两条都是"状态机/展示"的结构约束，故用源码断言钉住，避免以后有人把它们简化掉。
 */
describe('LogCollectPanel P2 交付与对账互斥（结构约束）', () => {
  const SOURCE = readFileSync(resolve(process.cwd(), 'src/components/LogCollectPanel.vue'), 'utf-8')

  const functionBody = (name: string): string => {
    const start = SOURCE.indexOf(`function ${name}(`)
    expect(start).toBeGreaterThan(-1)
    return SOURCE.slice(start, start + 6000)
  }

  it('主流程在跑时不得启动自动对账（两条链路抢写同一行）', () => {
    expect(functionBody('startAutoSync')).toMatch(/if \(mainFlowActive\.value\) return/)
    expect(functionBody('triggerAutoSync')).toMatch(/if \(mainFlowActive\.value\) return/)
  })

  it('collect 模式的 uploading 推进必须容忍状态机拒绝，不得中断交付', () => {
    const runP2 = functionBody('runP2')
    expect(runP2).toMatch(/await advanceToUploading\(task\.task_id\)/)
    // 直接 await patchTask(...uploading) 会让 409 一路抛到 handleStart
    expect(runP2).not.toMatch(/patchTask\(task\.task_id, \{ status: 'uploading' \}\)/)
    const advance = functionBody('advanceToUploading')
    expect(advance).toMatch(/isStatusTransitionRejected\(error\)/)
  })

  it('结果态 stage 不得由"采集完成"直接置为 done', () => {
    const showResult = functionBody('showResult')
    expect(showResult).toMatch(/hasDeliveryEvidence\(task\) \? 'done' : 'idle'/)
  })
})

/**
 * 2026-11-13 现场回归（Q2026111301229，454MB 包卡在 queued）：
 *
 * 1. 归属不同时只给一句"建议换号或重新采集"，用户唯一可点的就是重新收集——而重采
 *    会覆盖节点上那份还没交付的包。必须给出可审计的「认领」动作，或至少说明为什么
 *    现在不能认领。
 * 2. 「上传到平台」入口此前只在对账结论回来后出现；面板刚打开时 SSH 还在连接，
 *    用户看到失败卡片却没有按钮，只能干等。平台记录本身已能证明"P2 有包、未交付"，
 *    入口应当据此先出现，点击时再校验节点。
 */
describe('LogCollectPanel 归属认领与补交付入口', () => {
  it('可认领时给出「认领并继续」，不再只建议重新采集', async () => {
    mockStore.logCollectCaseOwned = false
    mockStore.logCollectCaseClaimable = true
    mockStore.logCollectClaiming = false
    mockStore.logCollectCaseClaimBlockedReason = null
    mockStore.claimLogCollectCase = vi.fn().mockResolvedValue(undefined)

    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.text()).toContain('认领并继续')
    expect(wrapper.text()).not.toContain('建议换用本人名下的工单号，或直接用当前工单重新采集')
  })

  it('不可认领时说明原因而不是给一个点了会失败的按钮', async () => {
    mockStore.logCollectCaseOwned = false
    mockStore.logCollectCaseClaimable = false
    mockStore.logCollectCaseClaimBlockedReason = 'owner_active'

    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.text()).not.toContain('认领并继续')
    expect(wrapper.text()).toContain('原浏览器退出后再试')
  })

  it('点击认领走 store 动作（权限变更必须由用户显式触发）', async () => {
    mockStore.logCollectCaseOwned = false
    mockStore.logCollectCaseClaimable = true
    const claim = vi.fn().mockResolvedValue(undefined)
    mockStore.claimLogCollectCase = claim

    const wrapper = mountPanel()
    await flushPromises()
    const button = wrapper.findAll('button').find((item) => item.text().includes('认领并继续'))
    expect(button).toBeTruthy()
    await button!.trigger('click')
    await flushPromises()

    expect(claim).toHaveBeenCalledTimes(1)
  })

  it('已接管成功后不再显示「接管并继续」，但仍保留可认领入口', async () => {
    mockStore.logCollectCaseOwned = false
    mockStore.logCollectCaseClaimable = true
    mockStore.logCollectIsActiveClient = true
    mockStore.logCollectRequiresTakeover = false
    // 正向证据：接管响应会带回活跃客户端；仅有默认 true 不算已生效
    mockStore.logCollectActiveClient = { client_id: 'current-client' }
    mockStore.takeoverLogCollectCase = vi.fn().mockResolvedValue(undefined)

    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.text()).toContain('当前工单归属其他会话身份')
    expect(wrapper.text()).toContain('补交付、上传与录像回放需要先把工单归属转到当前身份')
    expect(wrapper.findAll('button').some((item) => item.text().includes('接管并继续'))).toBe(false)
    expect(wrapper.findAll('button').some((item) => item.text().includes('认领并继续'))).toBe(true)
  })

  it('尚未接管时仍给出「接管并继续」，不把归属提示误当成已生效', async () => {
    mockStore.logCollectCaseOwned = false
    mockStore.logCollectIsActiveClient = false
    mockStore.logCollectActiveClient = { client_id: 'other-client' }
    mockStore.takeoverLogCollectCase = vi.fn().mockResolvedValue(undefined)

    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.text()).toContain('当前工单由其他客户端接管中')
    expect(wrapper.findAll('button').some((item) => item.text().includes('接管并继续'))).toBe(true)
  })

  it('入口快检未回时仍保留接管入口，不把默认 true 当成已生效', async () => {
    mockStore.logCollectCaseOwned = false
    mockStore.logCollectCaseClaimable = false
    mockStore.logCollectCaseClaimBlockedReason = 'owner_active'
    // 默认值，只代表“还没拿到快检结论”，不是服务端确认的正向证据
    mockStore.logCollectIsActiveClient = true
    mockStore.logCollectRequiresTakeover = false
    mockStore.logCollectActiveClient = null
    mockStore.takeoverLogCollectCase = vi.fn().mockResolvedValue(undefined)

    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.text()).toContain('尚未确认当前浏览器是否为唯一生效客户端')
    expect(wrapper.findAll('button').some((item) => item.text().includes('接管并继续'))).toBe(true)
    expect(wrapper.findAll('button').some((item) => item.text().includes('认领并继续'))).toBe(false)
    expect(wrapper.text()).toContain('原浏览器退出后再试')
  })

  it('本人工单只是还没登记客户端时，不误提示接管', async () => {
    mockStore.logCollectCaseOwned = true
    mockStore.logCollectCaseClaimable = false
    mockStore.logCollectIsActiveClient = true
    mockStore.logCollectRequiresTakeover = false
    mockStore.logCollectActiveClient = null
    mockStore.takeoverLogCollectCase = vi.fn().mockResolvedValue(undefined)

    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.text()).not.toContain('当前工单归属其他会话身份')
    expect(wrapper.findAll('button').some((item) => item.text().includes('接管并继续'))).toBe(false)
  })

  it('对账还没回来时，平台记录的包事实就足以给出「上传到平台」', async () => {
    // 现场：status=completed、delivery_status=queued、归档 454MB 在节点上，
    // 但 bridge 会话还在连接，nodeAction 为空 —— 旧逻辑此时不渲染按钮。
    const wrapper = await mountResultTask({
      task_id: 'task-q1229',
      case_id: 'Q2026111301229',
      origin_node_ip: '10.140.1.20',
      modules: ['performance'],
      date_from: '2026-11-09',
      date_to: '2026-11-13',
      ips: ['all'],
      status: 'completed',
      progress: 100,
      arch: 'x86_64',
      acli_version: '1.0.0',
      upload_mode: 'bridge_relay',
      delivery_status: 'queued',
      archive_path: '/sf/data/local/acli/tmp/data/log_collect/Q2026111301229.zip',
      archive_size: 475_693_225,
      archive_sha256: 'a'.repeat(64),
      cleanup_state: 'none',
      archive_deleted: false,
      relay_status: 'none',
      relay_restarts: 0,
      created_at: '2026-11-13T07:48:55Z',
      updated_at: '2026-11-13T09:13:48Z',
      finished_at: '2026-11-13T09:13:48Z',
    } as any)

    const upload = wrapper.findAll('button').find((item) => item.text().includes('上传到平台'))
    expect(upload).toBeTruthy()
    expect(wrapper.text()).toContain('正在与节点核对包状态')
  })
})

/**
 * 回归（Q2026110302166）：切换 SSH 会话 = 换了一个集群，上一集群的已选目标必须作废。
 *
 * 现场形态：运维先连 25.x 集群、勾了 172.28.25.2，之后改连 24.x 集群。
 * 勾选框只渲染新集群的 hostOptions，172.28.25.2 在界面上彻底不可见，
 * 却仍留在 form.ips 里随 create 下发 —— bridge 去 24.x 集群里连 25.x 的地址，
 * SSH 认证失败，整单采集被判失败。界面上没有任何地方能看出"多发了一台"。
 *
 * 这里必须走真实交互（探测 → 勾选 → 换会话主机 → 再探测），
 * 只断言源码里有没有某几行字符串，等于把"改个变量名"和"功能退化"混为一谈。
 */
describe('跨集群目标残留回归', () => {
  beforeEach(() => {
    sentMessages.length = 0
    // 上一条用例的连接已随 unmount 关闭；清掉最新连接，新实例必须自己建一条。
    socketState.latest = null
    mockStore.lastSshHost = ''
    mockStore.sshConnectionState = 'disconnected'
    mockStore.sshCurrentConfig = null
    vi.mocked(logCollectApi.listTasks).mockReset()
    vi.mocked(logCollectApi.listTasks).mockResolvedValue({ total: 0, items: [] })
    vi.mocked(logCollectApi.listScenarios).mockReset()
    vi.mocked(logCollectApi.listScenarios).mockResolvedValue([])
    vi.mocked(logCollectApi.getTask).mockReset()
  })

  const replyProbeHosts = (hosts: Array<{ ip: string; name: string; master?: boolean }>) => {
    fakeSocket.onmessage?.({
      data: JSON.stringify({
        type: 'log_collect_result',
        log_action: 'probe',
        status: 'ok',
        log_data: {
          architecture: 'x86_64',
          acli_installed: true,
          acli_version: '1.0.1',
          available_mb: 20480,
          log_server_reachable: true,
          http_code: 200,
          catalog_source: 'acli_help',
          modules: [{ value: 'vm_suspend', label: '虚拟机挂起专项' }],
          hosts,
        },
      }),
    })
  }

  it('换会话主机后旧集群已选目标作废，新集群仍是全选', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()

    replyProbeHosts([
      { ip: '172.28.25.1', name: 'node-1', master: true },
      { ip: '172.28.25.2', name: 'node-2' },
    ])
    await flushPromises()

    const group = wrapper.find('.lc-host-group')
    expect(group.findAll('.cbx').length).toBe(2)

    // 默认全选，点掉 node-2 后只剩 node-1：form.ips 变成具体 IP，不再是 all
    await group.find('.cbx[data-value="172.28.25.2"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('已选 1 台')

    // 换会话主机（= 换集群）
    await wrapper.setProps({ nodeIp: '172.28.24.1' })
    await flushPromises()

    // 旧清单立刻作废：勾选框退场，回落到手填框，值必须是 all，不能残留任何 25.x
    expect(wrapper.find('.lc-host-group').exists()).toBe(false)
    const inputValues = wrapper
      .findAll('input')
      .map((node) => (node.element as HTMLInputElement).value)
    expect(inputValues).toContain('all')
    expect(inputValues.some((value) => value.includes('172.28.25.'))).toBe(false)

    // 等会话切换后的重探（500ms 节流）就位，再回新集群清单
    await new Promise((resolve) => setTimeout(resolve, 600))
    await flushPromises()
    replyProbeHosts([
      { ip: '172.28.24.2', name: 'node-1', master: true },
      { ip: '172.28.24.3', name: 'node-2' },
    ])
    await flushPromises()

    const nextGroup = wrapper.find('.lc-host-group')
    expect(nextGroup.findAll('.cbx').length).toBe(2)
    expect(nextGroup.text()).toContain('172.28.24.3')
    expect(nextGroup.text()).not.toContain('172.28.25.')
    // 没有勾选记录 = 仍是全选，旧集群的"已选 1 台"不会带过来
    expect(wrapper.text()).toContain('已全选')
    wrapper.unmount()
  })
})

/**
 * P1 失败兜底（2026-11-23）：终态停止轮询、重试新建任务、参数快照重放、安装降级提示。
 *
 * 这几条都是「不写就一定会退化」的结构约束：
 * - 终态轮询没有预算，页面挂一整夜就是 2880 次读平台 + 探节点；
 * - 重试若复用旧任务行，failed 是终态且不可回到 completed，失败事实直接被抹掉；
 * - 重试若读当前表单，用户改过的参数会被当成"重放上一次"。
 */
describe('LogCollectPanel P1 失败兜底（结构约束）', () => {
  const SOURCE = readFileSync(resolve(process.cwd(), 'src/components/LogCollectPanel.vue'), 'utf-8')

  const functionBody = (name: string): string => {
    const start = SOURCE.indexOf(`function ${name}(`)
    expect(start).toBeGreaterThan(-1)
    return SOURCE.slice(start, start + 8000)
  }

  it('终态自动刷新有次数上限，到上限即停并提示可手动刷新', () => {
    expect(SOURCE).toMatch(/TERMINAL_POLL_MAX_TICKS\s*=\s*\d+/)
    const trigger = functionBody('triggerAutoSync')
    expect(trigger).toMatch(/terminalPollTicks\s*\+=\s*1/)
    expect(trigger).toMatch(/terminalPollTicks > TERMINAL_POLL_MAX_TICKS/)
    expect(trigger).toMatch(/stopAutoSync\(\)/)
    expect(trigger).toMatch(/autoSyncStopped\.value = true/)
  })

  it('出现新事实（指纹变化）时重置预算，避免误停仍在跑的节点', () => {
    const trigger = functionBody('triggerAutoSync')
    expect(trigger).toMatch(/terminalSignature\(task, action\)/)
    expect(trigger).toMatch(/terminalPollTicks = 0/)
  })

  it('手动刷新必须重新起一轮自动刷新并重置预算', () => {
    const resume = functionBody('resumeAutoSync')
    expect(resume).toMatch(/terminalPollTicks = 0/)
    expect(resume).toMatch(/startAutoSync\(/)
    const refresh = functionBody('refreshProgress')
    expect(refresh).toMatch(/resumeAutoSync\(/)
  })

  it('重试只对 failed 开放，且必须新建任务（不得复用旧行）', () => {
    expect(SOURCE).toMatch(/const canRetryAsNewTask = computed\(\(\) => resultTask\.value\?\.status === 'failed'\)/)
    const retry = functionBody('retryAsNewTask')
    expect(retry).toMatch(/startRecollect\(task\)/)
    expect(retry).toMatch(/applyRequestSnapshot\(task\)/)
    expect(retry).toMatch(/await handleStart\(\)/)
  })

  it('重试参数取自服务端快照，不读当前表单', () => {
    const apply = functionBody('applyRequestSnapshot')
    expect(apply).toMatch(/detail\['request'\]/)
    expect(apply).toMatch(/ips_truncated/)
    expect(apply).toMatch(/upload_mode/)
  })

  it('安装降级必须显式提示，不能只留在长文本里', () => {
    expect(SOURCE).toMatch(/data\.degraded === true/)
    expect(SOURCE).toMatch(/acli 安装已降级/)
  })

  it('平台瞬时不可用不得再说成"平台暂时不可用"（会误导为交付失败）', () => {
    expect(SOURCE).not.toMatch(/平台暂时不可用/)
  })
})
