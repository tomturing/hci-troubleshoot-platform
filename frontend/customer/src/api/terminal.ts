/**
 * terminal.ts
 * Bridge 双运行模式：
 * - desktop：浏览器通过 ws://localhost:9999 连接 Windows terminal_bridge.exe
 * - cluster：浏览器通过同源 /terminal-bridge 连接 K3s Pod
 * 两种模式使用相同 WebSocket 协议和同一套 Go 代码。
 */

const DEFAULT_BRIDGE_URL = 'ws://127.0.0.1:9999'
// 桌面模式下与 terminal_bridge Go 端内置常量一致的两个已知端口：
// 主端口被陌生进程占用时 Bridge 会回退到备用端口，浏览器只需探测这两个端口即可定位，
// 无需服务端端口发现通道。
const PRIMARY_BRIDGE_PORT = 9999
const BACKUP_BRIDGE_PORT = 47324
const BRIDGE_CHECK_TIMEOUT = 1500
const BRIDGE_PROBE_TIMEOUT = 1500
const DEFAULT_BRIDGE_EXEC_TIMEOUT_SECONDS = 120
const BRIDGE_RESULT_TRANSPORT_GRACE_SECONDS = 15

declare global {
  interface Window {
    __HCI_RUNTIME_CONFIG__?: {
      terminalBridgeUrl?: string
      terminalBridgeExecTimeoutSeconds?: number | string
    }
  }
}

// 桌面模式端口探测结果缓存：记住“上一次确认存活的 Bridge 地址”，
// 让后续连接与错误文案复用同一端口，避免每次双端口探测。cluster（有注入配置）不写缓存。
let bridgeUrlCache: string | null = null
// 桌面桥每次启动生成随机配对令牌，只经本机 /status 交给合法来源页面。
// 按 WS 地址缓存，避免每次探测/建连都多打一次 HTTP。
const bridgeTokenCache = new Map<string, string>()

function desktopStatusUrl(wsUrl: string): string {
  const url = new URL(wsUrl)
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
  url.pathname = '/status'
  url.search = ''
  url.hash = ''
  return url.toString()
}

/** 只给桌面地址补令牌；cluster 由同源网关鉴权，不引入额外查询参数。 */
function withBridgePairingToken(wsUrl: string): string {
  if (readConfiguredBridgeUrl()) return wsUrl
  const token = bridgeTokenCache.get(wsUrl)
  if (!token) return wsUrl
  const url = new URL(wsUrl)
  url.searchParams.set('token', token)
  return url.toString()
}

async function ensureBridgePairingToken(wsUrl: string): Promise<void> {
  if (readConfiguredBridgeUrl() || bridgeTokenCache.has(wsUrl)) return
  // 单测用假时钟模拟 WebSocket，不能在这里打真实本机 HTTP；配对流程由
  // Go 侧握手测试与真浏览器验收覆盖。
  if (import.meta.env.MODE === 'test' || typeof fetch !== 'function') return
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), 500) : null
  try {
    const response = await fetch(desktopStatusUrl(wsUrl), {
      cache: 'no-store',
      signal: controller?.signal,
    })
    if (!response.ok) return
    const status = await response.json() as { pairing_token?: unknown }
    const token = typeof status?.pairing_token === 'string' ? status.pairing_token.trim() : ''
    if (token) bridgeTokenCache.set(wsUrl, token)
  } catch {
    // 旧版桥没有 /status 令牌：保持无 token 握手，让版本提示走既有能力探测。
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

function readConfiguredBridgeUrl(): string {
  if (typeof window === 'undefined') return ''
  return window.__HCI_RUNTIME_CONFIG__?.terminalBridgeUrl?.trim() || ''
}

function normalizeConfiguredBridgeUrl(configured: string): string {
  if (configured.startsWith('/')) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${protocol}//${window.location.host}${configured}`
  }
  if (configured.startsWith('https://')) return `wss://${configured.slice('https://'.length)}`
  if (configured.startsWith('http://')) return `ws://${configured.slice('http://'.length)}`
  return configured
}

function desktopBridgeUrl(port: number): string {
  // 固定用 127.0.0.1 而非 localhost：Bridge 只绑 IPv4 回环，而 localhost 在部分
  // Windows（hosts 写死 ::1、或 IPv6 优先且不回退）与带系统代理的环境下会解析/转发
  // 到别处，表现为"进程明明在跑、页面一直说未运行"（2026-11-20 现场）。
  return `ws://127.0.0.1:${port}`
}

/**
 * 同步获取当前 Bridge WebSocket 地址。
 * - 注入配置（cluster）：原样解析，行为不变。
 * - 桌面：优先返回探测缓存（上一次确认存活的端口），否则回退默认 9999，
 *   保持既有“期望 9999”的错误文案与同步签名，供 `${getBridgeUrl()}` 类调用点使用。
 */
export function getBridgeUrl(): string {
  const configured = readConfiguredBridgeUrl()
  if (configured) return normalizeConfiguredBridgeUrl(configured)
  return bridgeUrlCache ?? DEFAULT_BRIDGE_URL
}

/** 清除桌面探测缓存（连接确认失效或需要重新发现端口时调用）。 */
export function resetBridgeUrlCache(): void {
  bridgeUrlCache = null
  // 桥重启会换新的随机令牌，旧缓存必须一起失效，否则会表现为"探测活但握手 403"。
  bridgeTokenCache.clear()
}

/** 从 WebSocket 消息中解析 type 字段（非 JSON 或缺字段返回空串）。 */
function parseBridgeMessageType(data: unknown): string {
  if (typeof data !== 'string') return ''
  try {
    const parsed = JSON.parse(data) as { type?: unknown }
    return typeof parsed?.type === 'string' ? parsed.type : ''
  } catch {
    return ''
  }
}

/**
 * 探测给定地址上是否为“存活的 terminal_bridge”。
 * 关键：不能只看 WS 能否 open（占用主端口的陌生进程同样能让 WS 打开），
 * 必须收到 Bridge 可识别的回包（连接即下发的 bridge_hello，或 ping/pong/bridge_ready）
 * 才判定为存活 Bridge。任何超时/错误/关闭均视为非存活。
 */
function probeLiveBridgeOnce(wsUrl: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false
    let ws: WebSocket
    try {
      ws = new WebSocket(wsUrl)
    } catch {
      resolve(false)
      return
    }
    const finish = (live: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        if (ws && typeof ws.close === 'function') ws.close()
      } catch { /* 忽略关闭异常 */ }
      resolve(live)
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    ws.onmessage = (event) => {
      const type = parseBridgeMessageType(event?.data)
      if (type === 'bridge_hello' || type === 'ping' || type === 'pong' || type === 'bridge_ready') {
        finish(true)
      }
    }
    ws.onerror = () => finish(false)
    ws.onclose = () => finish(false)
  })
}

async function probeLiveBridge(url: string, timeoutMs: number): Promise<boolean> {
  // 先按旧协议探测：旧桥没有令牌也能秒回 bridge_hello，避免为兼容路径多打一次 HTTP。
  if (await probeLiveBridgeOnce(url, timeoutMs)) return true
  // 新桥会直接拒绝无令牌握手；这时才去 /status 取一次性令牌并重试。
  await ensureBridgePairingToken(url)
  const tokenUrl = withBridgePairingToken(url)
  if (tokenUrl === url) return false
  return probeLiveBridgeOnce(tokenUrl, timeoutMs)
}

/**
 * 解析桌面模式下 Bridge 的真实地址：
 * - 有注入配置（cluster）→ 原样返回，零探测，行为不变。
 * - 命中缓存 → 直接返回（避免重复双端口探测）。
 * - 否则按主 9999 → 备 47324 顺序探测“存活 Bridge”，命中即缓存；都不可用则返回默认 9999
 *   但**不缓存**（保持既有报错文案，且下次仍会重新发现）。
 */
export async function resolveBridgeUrl(): Promise<string> {
  const configured = readConfiguredBridgeUrl()
  if (configured) return normalizeConfiguredBridgeUrl(configured)
  if (bridgeUrlCache) return bridgeUrlCache

  const primary = desktopBridgeUrl(PRIMARY_BRIDGE_PORT)
  if (await probeLiveBridge(primary, BRIDGE_PROBE_TIMEOUT)) {
    bridgeUrlCache = primary
    return primary
  }
  const backup = desktopBridgeUrl(BACKUP_BRIDGE_PORT)
  if (await probeLiveBridge(backup, BRIDGE_PROBE_TIMEOUT)) {
    bridgeUrlCache = backup
    return backup
  }
  return DEFAULT_BRIDGE_URL
}

/**
 * 返回浏览器等待 Bridge 权威执行结果的窗口。
 * 浏览器必须晚于 Bridge 超时，预留 15 秒供 SSH 关闭、WebSocket 发送和事件循环调度。
 */
export function getBridgeExecWaitTimeoutMs(): number {
  const configured =
    typeof window === 'undefined'
      ? Number.NaN
      : Number(window.__HCI_RUNTIME_CONFIG__?.terminalBridgeExecTimeoutSeconds)
  const bridgeTimeoutSeconds =
    Number.isFinite(configured) && configured > 0
      ? configured
      : DEFAULT_BRIDGE_EXEC_TIMEOUT_SECONDS
  return (bridgeTimeoutSeconds + BRIDGE_RESULT_TRANSPORT_GRACE_SECONDS) * 1000
}

export type BridgeStatus = 'checking' | 'running' | 'not_running'

export type TerminalAuthType = 'password' | 'key'

export interface SshConnectOptions {
  host: string
  port?: number
  username: string
  auth_type: TerminalAuthType
  password?: string
  private_key?: string
  passphrase?: string
  case_id?: string
  /**
   * 目标节点标识（通常等于 host）。
   *
   * bridge 的会话键是 `caseID@nodeIP`，而 ssh_connect 历史上不带 node_ip，
   * 会话只能落成 `caseID`；日志收集按 `caseID@nodeIP` 查找就永远查不到。
   * 这里显式带上，让"建会话"和"用会话"用同一把键。
   */
  node_ip?: string
}

export interface TerminalWsMessage {
  type:
  | 'ssh_connected'
  | 'ssh_disconnected'
  | 'ssh_output'
  | 'ssh_error'
  | 'bridge_hello' // 连接握手首包：供端口冲突探测识别对端确为 terminal_bridge；detail 为桥实例号
  | 'bridge_log_token_ack' // 桥已接收日志直传令牌（直传通道启用）
  | 'delivery_result' // 交付作业结果（submit/status/resume/cancel）
  | 'ping'         // WebSocket 保活心跳（服务端发送）
  | 'pong'
  | 'bridge_ready'
  | 'exec_result'  // T-TOOL-01: Agent 命令执行结果
  | 'exec_stdout'  // 双通道：隔离通道 stdout
  | 'exec_stderr'  // 双通道：隔离通道 stderr
  | 'bridge_log'   // terminal_bridge 结构化回采日志（OBS-TERMINAL-BRIDGE-001）
  | 'vm_console_result'  // qkv_vm_console 固定操作元数据结果（不含图片字节）
  | 'acli_sync_progress' // acli 检查/安装进度反馈
  | 'acli_sync_result'   // acli 检查/安装最终结果
  | 'ssh_input_rejected' // 输入无法路由到 SSH 会话（bridge 侧已留痕，前端提示用户）
  | 'sftp_list_result'      // SFTP 目录列表结果
  | 'sftp_transfer_progress' // SFTP 下载进度（不含文件字节）
  | 'sftp_result'           // SFTP 动作终态（成功/失败/取消）
  case_id?: string
  output?: string
  message?: string
  detail?: string
  exec_id?: string  // exec_result 消息的执行 ID
  exit_code?: number  // exec_result 消息的退出码
  stdout?: string   // 双通道 stdout 字段
  stderr?: string   // 双通道 stderr 字段
  trace_id?: string // 端到端链路 ID（回显）
  traceparent?: string
  artifact_id?: string
  stdout_bytes?: number
  stderr_bytes?: number
  stdout_sha256?: string
  stderr_sha256?: string
  stdout_truncated?: boolean
  stderr_truncated?: boolean
  duration_ms?: number
  timed_out?: boolean
  cancelled?: boolean
  error_type?: string
  // acli_sync 专用字段
  status?: string
  /** 阶段二（插件差量同步）回执；旧桥不下发。 */
  plugin_sync?: AcliPluginSyncReceipt | null
  architecture?: string
  current_version?: string
  latest_version?: string
  available_mb?: number
  required_mb?: number
  /**
   * 安装包完整性事实（与 Bridge OutMessage 一一对应）。
   *
   * 存在的理由：回答“上传到 HCI 的包对不对”，前端必须能拿到本地摘要与远端
   * 回显摘要两个事实。拿不到就无法判断该“重试上传”还是“重试安装”。
   */
  package_size?: number
  package_sha256?: string
  package_md5?: string
  package_filename?: string
  package_path?: string
  /** 上传进度：字节级事实，避免长链路只能看到“正在上传...” */
  uploaded_bytes?: number
  percent?: number
  /** sha256 | md5 | size_only：校验强度的自证，size_only 必须显式告知用户 */
  integrity_state?: string
  remote_size?: number
  remote_algo?: string
  remote_digest?: string
  /** 本次已尝试的传输次数（含首次） */
  attempts?: number
  /** all | upload | install：告知前端“从哪一跳重试” */
  retry_stage?: string
  /** download | upload | verify | install */
  stage?: string
  /** 安装命令事实：exit_code 为 0 时会被 omitempty 吞掉，故用 install_success 表达结论 */
  install_success?: boolean
  install_exit_code?: number
  install_ms?: number
  install_output?: string
  install_stderr?: string
  /** 统一诊断字段：layer/owner/retryable 由 bridge 的 sendMsg 自动补全 */
  error_code?: string
  error_layer?: string
  error_owner?: string
  error_retryable?: string
  // WebSocket 保活心跳字段
  ping?: number     // 服务端发送心跳时间戳（Unix 毫秒）
  // bridge_log 消息的负载（结构化日志条目）
  seq?: number
  ts?: string
  level?: string
  event?: string
  custom_ui?: string
  node_ip?: string
  extra?: Record<string, unknown>
  // SFTP 专用字段：字节不经 WebSocket，这里只有目录项/进度/落地路径等元数据
  sftp_action?: SftpAction
  sftp_data?: SftpListPayload | SftpTransferPayload
}

/** SFTP 面板支持的动作 */
export type SftpAction = 'list' | 'download' | 'cancel'

/** 远端目录项 */
export interface SftpEntry {
  name: string
  path: string
  is_dir: boolean
  size: number
  mod_time?: string
  mode?: string
}

export interface SftpListPayload {
  path: string
  /** 上级目录；根目录为空串 */
  parent: string
  /** 本机落地目录：本功能唯一的“交付凭据”，必须展示给用户 */
  download_dir: string
  entries: SftpEntry[]
  truncated: boolean
}

export interface SftpTransferPayload {
  task_id: string
  phase: 'preparing' | 'downloading' | 'done'
  remote_path: string
  local_path?: string
  bytes: number
  total_bytes: number
  percent: number
  /** sftp = 走 SFTP 子系统；exec_fallback = 子系统不可用时改走 tail 流 */
  transport?: 'sftp' | 'exec_fallback'
  sha256?: string
  status?: 'ok' | 'error' | 'cancelled' | 'exists'
  download_dir?: string
  duration_ms?: number
}

export interface SftpMessageOptions {
  /** 远端绝对路径（list 时为目录，download 时为文件） */
  path?: string
  /** 目标节点 IP：会话键是 caseID@nodeIP，缺了只能靠兜底匹配 */
  nodeIp?: string | null
  /** 下载任务 ID（与 exec_id 同一字段，用于进度/取消配对） */
  taskId?: string
  traceId?: string
}

/**
 * 构建 sftp_op 消息。
 *
 * 刻意不携带本地绝对路径：落盘位置由 Bridge 决定（桌面模式下任意网页都能连
 * ws://127.0.0.1:9999，允许前端指定路径等于把“任意文件写”开放出去）。
 */
export function buildSftpMessage(caseId: string, action: SftpAction, options: SftpMessageOptions = {}): string {
  return JSON.stringify({
    type: 'sftp_op',
    case_id: caseId,
    exec_id: options.taskId || undefined,
    sftp_action: action,
    sftp_path: options.path || undefined,
    node_ip: options.nodeIp || undefined,
    trace_id: options.traceId || undefined,
  })
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** 解析 sftp_list_result；结构不合法返回 null（调用方保留旧列表，不白屏） */
export function parseSftpListPayload(message: unknown): SftpListPayload | null {
  if (typeof message !== 'object' || message === null) return null
  const raw = (message as Record<string, unknown>).sftp_data
  if (typeof raw !== 'object' || raw === null) return null
  const data = raw as Record<string, unknown>
  if (!Array.isArray(data.entries)) return null

  const entries: SftpEntry[] = []
  for (const item of data.entries) {
    if (typeof item !== 'object' || item === null) continue
    const entry = item as Record<string, unknown>
    if (typeof entry.name !== 'string' || typeof entry.path !== 'string') continue
    entries.push({
      name: entry.name,
      path: entry.path,
      is_dir: entry.is_dir === true,
      size: asNumber(entry.size),
      mod_time: typeof entry.mod_time === 'string' ? entry.mod_time : undefined,
      mode: typeof entry.mode === 'string' ? entry.mode : undefined,
    })
  }

  return {
    path: typeof data.path === 'string' ? data.path : '',
    parent: typeof data.parent === 'string' ? data.parent : '',
    download_dir: typeof data.download_dir === 'string' ? data.download_dir : '',
    entries,
    truncated: data.truncated === true,
  }
}

/** 解析 sftp_transfer_progress / sftp_result 的结构化负载 */
export function parseSftpTransferPayload(message: unknown): SftpTransferPayload | null {
  if (typeof message !== 'object' || message === null) return null
  const raw = (message as Record<string, unknown>).sftp_data
  if (typeof raw !== 'object' || raw === null) return null
  const data = raw as Record<string, unknown>
  const phase = data.phase
  if (phase !== 'preparing' && phase !== 'downloading' && phase !== 'done') return null

  const status = data.status
  return {
    task_id: typeof data.task_id === 'string' ? data.task_id : '',
    phase,
    remote_path: typeof data.remote_path === 'string' ? data.remote_path : '',
    local_path: typeof data.local_path === 'string' ? data.local_path : undefined,
    bytes: asNumber(data.bytes),
    total_bytes: asNumber(data.total_bytes),
    percent: asNumber(data.percent),
    transport: data.transport === 'sftp' || data.transport === 'exec_fallback' ? data.transport : undefined,
    sha256: typeof data.sha256 === 'string' ? data.sha256 : undefined,
    status: status === 'ok' || status === 'error' || status === 'cancelled' || status === 'exists' ? status : undefined,
    download_dir: typeof data.download_dir === 'string' ? data.download_dir : undefined,
    duration_ms: typeof data.duration_ms === 'number' ? data.duration_ms : undefined,
  }
}

export interface OutputFilterSpec {
  source: 'stdout' | 'stderr'
  include: string[]
  exclude: string[]
  include_mode: 'all' | 'any'
  exclude_mode?: 'all' | 'any'
  case_sensitive: boolean
}

/**
 * 检测当前配置的 Bridge 是否在运行。
 * 先经 resolveBridgeUrl 定位真实端口（桌面双端口探测/缓存），再以“存活 Bridge”
 * 回包为准确认；若目标已不可用则清除缓存，下次重新发现端口。
 */
export async function checkBridgeRunning(): Promise<boolean> {
  const url = await resolveBridgeUrl()
  const live = await probeLiveBridge(url, BRIDGE_CHECK_TIMEOUT)
  if (!live) resetBridgeUrlCache()
  return live
}

/**
 * 前置 Bridge 检测（弹框弹出前调用）
 * 3s 超时，返回 'running' | 'not-running' 字符串状态
 * 供 CaseCreateDialog 和 SshConnectDialog 共用
 */
export async function checkBridgeBeforeOpen(timeoutMs = 3000): Promise<'running' | 'not-running'> {
  const url = await resolveBridgeUrl()
  const live = await probeLiveBridge(url, timeoutMs)
  if (!live) resetBridgeUrlCache()
  return live ? 'running' : 'not-running'
}

/**
 * 创建 Bridge WebSocket 连接
 */
export function createBridgeSocket(): WebSocket {
  return new WebSocket(withBridgePairingToken(getBridgeUrl()))
}

/**
 * 构建 ssh_connect 消息
 */
export function buildConnectMessage(options: SshConnectOptions): string {
  return JSON.stringify({
    type: 'ssh_connect',
    ...options,
  })
}

/**
 * 构建 ssh_inject_command 消息（AI 助手注入命令，不带 \n，等客户回车确认）
 *
 * nodeIp 必带（与 ssh_connect 里的 node_ip 同值）：bridge 的会话键是
 * `caseID@nodeIP`，不带 node_ip 时只能靠兜底匹配，多节点场景下可能落到错误会话。
 */
export function buildInjectCommandMessage(caseId: string, command: string, nodeIp?: string | null): string {
  return JSON.stringify({
    type: 'ssh_inject_command',
    case_id: caseId,
    command,
    node_ip: nodeIp || undefined,
  })
}

/**
 * 构建 ssh_input 消息（键盘输入，可为单键、控制序列或带回车的命令行）
 *
 * nodeIp 必带：会话键含 IP，缺省会退化到兜底匹配（历史缺陷：bridge 只查
 * caseID 导致输入被静默丢弃，界面表现为"打字毫无反应"）。
 */
export function buildInputMessage(
  caseId: string,
  data: string,
  nodeIp?: string | null,
  traceId?: string | null,
): string {
  return JSON.stringify({
    type: 'ssh_input',
    case_id: caseId,
    data,
    node_ip: nodeIp || undefined,
    trace_id: traceId || undefined,
  })
}

/**
 * 构建 ssh_resize 消息（同步前端 xterm 窗口列数与行数到远端 PTY）
 *
 * 旧版 bridge 不认识 ssh_resize 时会静默忽略，不影响会话连接；
 * 新版 bridge 收到后调用 SSH WindowChange(rows, cols) 触发远端 SIGWINCH。
 */
export function buildResizeMessage(
  caseId: string,
  cols: number,
  rows: number,
  nodeIp?: string | null,
  traceId?: string | null,
): string {
  return JSON.stringify({
    type: 'ssh_resize',
    case_id: caseId,
    cols: Math.round(cols),
    rows: Math.round(rows),
    node_ip: nodeIp || undefined,
    trace_id: traceId || undefined,
  })
}

/**
 * 构建 ssh_disconnect 消息
 */
export function buildDisconnectMessage(caseId: string): string {
  return JSON.stringify({
    type: 'ssh_disconnect',
    case_id: caseId,
  })
}

export interface AcliSyncOptions {
  force?: boolean
  minDiskMb?: number
  acliUrl?: string
  /**
   * 目标节点 IP（会话键 `caseID@nodeIP` 的后半段）。
   *
   * 必须传：bridge 的 `resolveSession` 在 node_ip 为空时只会去找键为 `caseID` 的会话，
   * 而 ssh_connect 落库的键是 `caseID@IP`，于是 acli_sync 必然 `session_missing`——
   * 表现为「环境没有 acli 却永远不安装、也看不到任何下载日志」。
   */
  nodeIp?: string
  /**
   * 重试起点（兜底按钮携带）：
   * - all    ：完整流程（默认）
   * - upload ：复用 bridge 已校验缓存重传，不重新下载
   * - install：复用节点上已校验的包重装，不再传字节
   */
  retryStage?: AcliRetryStage
  /** 重试时可指定新的追踪链路，便于把“首次失败”与“重试结果”分开看 */
  traceId?: string
  /**
   * 阶段二（插件差量同步）凭据：两者必须成对出现，缺一个桥就当本次没启用阶段二。
   *
   * platform_url 是桥**从客户机**回连平台的根地址（不是浏览器内部地址）：
   * 桥只认 https，唯一例外是回环（本地联调），明文公网地址在桥侧直接拒。
   * plugin_ticket 是平台按工单签发的短期只读票据：桥拿的是票据，不是管理令牌。
   */
  platformUrl?: string
  pluginTicket?: string
  /**
   * 平台使用自签证书时，由用户在当前浏览器会话内显式授权的证书放宽位。
   *
   * 与 platformUrl/pluginTicket 成对下发：桥只对本次拉插件清单放宽校验，不写全局状态；
   * 缺省时桥走严格校验（自签证书会报 x509）。字段复用交付通道已有的 `tls_insecure`，
   * 不新增契约（见 terminal_bridge/internal/shared/models/ws.go 的注释）。
   */
  tlsInsecure?: boolean
}

/** acli 安装链路的重试起点 */
export type AcliRetryStage = 'all' | 'upload' | 'install'

/**
 * 构建 acli_sync 消息（检测与自动更新 acli 工具）
 */
export function buildAcliSyncMessage(caseId: string, options?: AcliSyncOptions): string {
  return JSON.stringify({
    type: 'acli_sync',
    case_id: caseId,
    force: options?.force || false,
    min_disk_mb: options?.minDiskMb || 100,
    acli_url: options?.acliUrl || undefined,
    node_ip: options?.nodeIp || undefined,
    // 只在显式重试时下发：bridge 把非 all 视作“用户明确要求重做该阶段”的强制信号。
    retry_stage: options?.retryStage && options.retryStage !== 'all' ? options.retryStage : undefined,
    trace_id: options?.traceId || undefined,
    // 阶段二凭据：**成对**才下发。只带一半（比如取票失败但 origin 还在）桥侧会当未启用，
    // 不如前端就不发：旧桥收到不认识的字段会静默忽略，阶段一不受影响。
    platform_url: options?.platformUrl && options?.pluginTicket ? options.platformUrl : undefined,
    plugin_ticket: options?.platformUrl && options?.pluginTicket ? options.pluginTicket : undefined,
    // 自签证书授权位同样成对下发：缺省（undefined/false）不下发，桥按严格校验证书。
    tls_insecure:
      options?.platformUrl && options?.pluginTicket && options.tlsInsecure ? true : undefined,
  })
}

/**
 * 阶段二回执（bridge `acli_sync_result.plugin_sync`）：逐插件差量三态的聚合事实。
 *
 * 为什么必须结构化上屏而不是只拼在一句文案里：插件同步失败**不回滚阶段一**，
 * 阶段一结论仍是成功。只给一句“插件同步失败”，运维就无法判断到底是取票、拉清单
 * 还是某台节点装挂，只能去登节点翻脚本。
 */
export interface AcliPluginHostOutcome {
  ip: string
  action: 'install' | 'overwrite' | 'skip' | 'failed' | 'unreachable' | string
  reason?: string
  /** 设备侧 ACP_RESULT.status；桥的字段名是 device_status，不能写成 status（解不出永远是 undefined） */
  device_status?: string
  error?: string
  smoke_preview?: string
  elapsed_ms?: number
}

export interface AcliPluginResult {
  name: string
  version?: string
  spec_hash?: string
  action: string
  hosts?: AcliPluginHostOutcome[]
}

export interface AcliPluginSyncReceipt {
  stage: string
  ok: boolean
  reason?: string
  detail?: string
  desired_count: number
  installed: number
  overwritten: number
  skipped: number
  failed: number
  nodes?: string[]
  plugins?: AcliPluginResult[]
  warnings?: string[]
  manifest_version?: string
  elapsed_ms?: number
}

function asCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function asRecordArray(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'object' && item !== null) as Array<Record<string, unknown>> : []
}

/**
 * 解析阶段二回执；没有该字段（旧桥/旧前端）时返回 null，调用方据此不展示插件区块。
 *
 * 不直接相信桥给的计数：计数与逐台结论都可能缺失，因此保留原始结构由展示层取用，
 * 解析层只保证“字段缺失不会抛错”。
 */
export function parseAcliPluginSync(message: unknown): AcliPluginSyncReceipt | null {
  const data = (typeof message === 'object' && message !== null ? message : {}) as Record<string, unknown>
  const raw = data.plugin_sync
  if (typeof raw !== 'object' || raw === null) return null
  const receipt = raw as Record<string, unknown>
  return {
    stage: asText(receipt.stage) || 'plugin',
    ok: receipt.ok === true,
    reason: asText(receipt.reason) || undefined,
    detail: asText(receipt.detail) || undefined,
    desired_count: asCount(receipt.desired_count),
    installed: asCount(receipt.installed),
    overwritten: asCount(receipt.overwritten),
    skipped: asCount(receipt.skipped),
    failed: asCount(receipt.failed),
    nodes: Array.isArray(receipt.nodes) ? receipt.nodes.map((item) => asText(item)) : undefined,
    plugins: asRecordArray(receipt.plugins).map((item) => ({
      name: asText(item.name),
      version: asText(item.version) || undefined,
      spec_hash: asText(item.spec_hash) || undefined,
      action: asText(item.action),
      hosts: asRecordArray(item.hosts).map((host) => ({
        ip: asText(host.ip),
        action: asText(host.action),
        reason: asText(host.reason) || undefined,
        device_status: asText(host.device_status) || undefined,
        error: asText(host.error) || undefined,
        smoke_preview: asText(host.smoke_preview) || undefined,
        elapsed_ms: typeof host.elapsed_ms === 'number' ? host.elapsed_ms : undefined,
      })),
    })),
    warnings: Array.isArray(receipt.warnings) ? receipt.warnings.map((item) => asText(item)) : undefined,
    manifest_version: asText(receipt.manifest_version) || undefined,
    elapsed_ms: typeof receipt.elapsed_ms === 'number' ? receipt.elapsed_ms : undefined,
  }
}

/**
 * acli 安装链路的完整性事实（acli_sync_progress / acli_sync_result 共用）。
 *
 * 统一解析的理由：进度与结果两处都要展示同一组事实，各写一套必然漂移，
 * 而这里一旦解析错，就会把“校验失败”渲染成“安装失败”，引导用户做出错误的兜底动作。
 */
export interface AcliSyncFacts {
  status: string
  errorCode: string
  stage: string
  retryStage: AcliRetryStage
  retryable: boolean
  attempts: number
  packageSize: number
  packageSha256: string
  packageMd5: string
  packageFilename: string
  packagePath: string
  integrityState: string
  remoteSize: number
  remoteAlgo: string
  remoteDigest: string
  uploadedBytes: number
  percent: number
  installSuccess: boolean
  installExitCode: number
  installMs: number
  installOutput: string
  installStderr: string
  /** 并发拒绝（LC-INSTALL-009）时在途流程的真实阶段/调用链/已用时 */
  busyStage: string
  busyTraceId: string
  busyElapsedMs: number
  /**
   * 安装是否降级（install_degraded）：工具装上了，但磁盘空间未验证或
   * 部分节点内置插件未落盘。降级不是失败，也绝不能当完全成功展示。
   */
  degraded: boolean
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function normalizeRetryStage(value: unknown): AcliRetryStage {
  return value === 'upload' || value === 'install' ? value : 'all'
}

/** 解析 acli 同步消息里的完整性事实；结构不合法时返回全零值，绝不抛错。 */
export function parseAcliSyncFacts(message: unknown): AcliSyncFacts {
  const data = (typeof message === 'object' && message !== null ? message : {}) as Record<string, unknown>
  const status = asText(data.status)
  const retryableRaw = asText(data.error_retryable)
  return {
    status,
    errorCode: asText(data.error_code),
    stage: asText(data.stage),
    retryStage: normalizeRetryStage(data.retry_stage),
    // 没有显式标注时用状态兜底：error 默认可重试，否则兜底按钮永远不会出现。
    retryable: retryableRaw === 'false' ? false : retryableRaw === 'true' ? true : status === 'error',
    attempts: asNumber(data.attempts),
    packageSize: asNumber(data.package_size),
    packageSha256: asText(data.package_sha256),
    packageMd5: asText(data.package_md5),
    packageFilename: asText(data.package_filename),
    packagePath: asText(data.package_path),
    integrityState: asText(data.integrity_state),
    remoteSize: asNumber(data.remote_size),
    remoteAlgo: asText(data.remote_algo),
    remoteDigest: asText(data.remote_digest),
    uploadedBytes: asNumber(data.uploaded_bytes),
    percent: asNumber(data.percent),
    installSuccess: data.install_success === true,
    installExitCode: asNumber(data.install_exit_code),
    installMs: asNumber(data.install_ms),
    installOutput: asText(data.install_output),
    installStderr: asText(data.install_stderr),
    busyStage: asText(data.busy_stage),
    busyTraceId: asText(data.busy_trace_id),
    busyElapsedMs: asNumber(data.busy_elapsed_ms),
    degraded: data.degraded === true,
  }
}

export interface LogCollectMessageOptions {
  nodeIp?: string | null
  container?: string | null
  traceId?: string | null
  ticketNo?: string
  /**
   * 平台任务 ID。acli 的采集任务是节点级单任务，进度的归属只能靠
   * 「工单号 + 任务 ID」这一对事实自证；只带工单号时，同一工单的多次任务
   * 在事件里无法区分（2026-10-28 现场：progress 事件 task_id 全为空）。
   */
  execId?: string
  /** 平台签发的证据上报票据（绑定 task_id、24h），仅 create 消息透传给 bridge。 */
  evidenceTicket?: string
  /** 自签证书已获用户授权时才放宽 TLS；默认走系统校验。 */
  evidenceTLSInsecure?: boolean
  modules?: string[]
  dateFrom?: string
  dateTo?: string
  ips?: string
  extraPaths?: string[]
  /**
   * 平台生成的 acli `-c` 配置原文（只含 paths）与其摘要。
   * 前端只负责透传，不得自行拼装或展示为可编辑项；bridge 会二次校验并回读比对。
   */
  configJson?: string
  configSha256?: string
  /** spc 场景：平台生成的收集定义原文，与 configJson 互斥。 */
  spcJson?: string
  spcSha256?: string
  /**
   * 默认场景逐槽位清单：每个槽位对应 acli 的一个 -m 模块，
   * 与各模块在节点上的同名清单文件一一替换。与 spcJson 互斥。
   * 前端只透传，不自造；旧桥必须由 capabilities 探测拦下。
   */
  spcFiles?: Array<{ slot: string; content: string; sha256: string }>
  /** 平台兜底 restore_spc 要还原的槽位集合。 */
  spcSlots?: string[]
  /**
   * 平台「收集脚本」库签发的脚本原文（create 时内联，之后平台不留副本）。
   * 与 spcFiles 是两条独立通道：脚本写 script/，清单写 spc/，两者可以同时下发。
   * 前端纯透传，不解析、不落本地存储。
   */
  scriptFiles?: Array<{
    code: string
    content?: string
    content_b64?: string
    sha256: string
    bytes?: number
    interpreter?: string
    revision?: number
    /** 主变体架构；variants 存在时由 bridge 按节点 uname 重新选。 */
    arch?: string
    binary?: boolean
    /** 同一 code 的架构变体（x86_64 / aarch64），二进制正文在 content_b64。 */
    variants?: Array<{
      arch: string
      content?: string
      content_b64?: string
      sha256: string
      bytes?: number
      interpreter?: string
      revision?: number
      binary?: boolean
    }>
  }>
  /** 平台兜底 restore_script 要还原的脚本文件名集合。 */
  scriptCodes?: string[]
  remoteUrl?: string
  /** transfer / stat 专用：HCI 上的 zip 路径 */
  sourcePath?: string
  /** transfer 专用：平台根地址 */
  platformUrl?: string
  /** transfer 专用：平台签发的数据面 token */
  uploadToken?: string
  chunkSize?: number
  partCount?: number
  totalSize?: number
  uploadedParts?: number[]
  localPath?: string
  /**
   * P1 直传票据（平台签发、per-task 短期有效）。
   *
   * bridge 会把它注入成 `-L 0:Authorization:Bearer <ticket>`，只对第 0 个
   * 上传地址生效——用 `-H` 会把凭据带给 acli 访问的每一个地址。
   */
  uploadTicket?: string
}

/**
 * 构建 log_collect 消息（probe / create / progress / cancel / stat / transfer）。
 *
 * 参数在此只做字段映射，校验由 bridge 与服务端负责：插件本身不防注入，
 * bridge 是最后一道防线（白名单 + 单引号转义）。
 */
export function buildLogCollectMessage(
  caseId: string,
  // restore_spc：平台兜底还原场景槽位。bridge 后台也会在任务终态自动还原，
  // 该动作用于 bridge 重启/页面关闭后按备份名幂等重放（备份不存在返回 skipped）。
  action:
    | 'probe'
    | 'create'
    | 'progress'
    | 'cancel'
    | 'stat'
    | 'transfer'
    | 'restore_spc'
    | 'restore_script'
    | 'inspect_active'
    | 'capabilities',
  options: LogCollectMessageOptions = {},
): string {
  return JSON.stringify({
    type: 'log_collect',
    case_id: caseId,
    log_action: action,
    node_ip: options.nodeIp || undefined,
    container: options.container || undefined,
    trace_id: options.traceId || undefined,
    ticket_no: options.ticketNo || undefined,
    exec_id: options.execId || undefined,
    evidence_ticket: options.evidenceTicket || undefined,
    tls_insecure: options.evidenceTLSInsecure || undefined,
    modules: options.modules?.length ? options.modules : undefined,
    date_from: options.dateFrom || undefined,
    date_to: options.dateTo || undefined,
    ips: options.ips || undefined,
    extra_paths: options.extraPaths?.length ? options.extraPaths : undefined,
    config_json: options.configJson || undefined,
    config_sha256: options.configSha256 || undefined,
    spc_json: options.spcJson || undefined,
    spc_sha256: options.spcSha256 || undefined,
    spc_files: options.spcFiles?.length ? options.spcFiles : undefined,
    spc_slots: options.spcSlots?.length ? options.spcSlots : undefined,
    script_files: options.scriptFiles?.length ? options.scriptFiles : undefined,
    script_codes: options.scriptCodes?.length ? options.scriptCodes : undefined,
    remote_url: options.remoteUrl || undefined,
    upload_ticket: options.uploadTicket || undefined,
    source_path: options.sourcePath || undefined,
    platform_url: options.platformUrl || undefined,
    upload_token: options.uploadToken || undefined,
    chunk_size: options.chunkSize || undefined,
    part_count: options.partCount || undefined,
    total_size: options.totalSize || undefined,
    uploaded_parts: options.uploadedParts?.length ? options.uploadedParts : undefined,
    local_path: options.localPath || undefined,
  })
}

/**
 * 交付作业消息（submit / status / resume / cancel）。
 *
 * 与 `log_collect transfer` 的本质差别：submit **立刻返回 job_id**，
 * 执行权交给 bridge，浏览器关闭也不影响；前端只轮询 status。
 * 这也意味着旧的「等 2 小时 sendAndWait」不再需要。
 */
export interface DeliveryMessageOptions {
  /** delivery_status/resume/cancel 必填；submit 由 bridge 用 `dj-<task_id>` 生成。 */
  jobId?: string
  /** 平台任务 ID（submit 必填，bridge 用它派生 job_id 并作为分片上传路径）。 */
  execId?: string
  sourcePath?: string
  platformUrl?: string
  uploadToken?: string
  chunkSize?: number
  partCount?: number
  totalSize?: number
  uploadedParts?: number[]
  localPath?: string
  nodeIp?: string
}

export function buildDeliveryMessage(
  action: 'submit' | 'status' | 'resume' | 'cancel',
  caseId: string,
  options: DeliveryMessageOptions = {},
): string {
  return JSON.stringify({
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
  })
}

// ===== Bridge 命令协议辅助函数 =====
// 供 SshFlowPanel 等组件复用，避免在 store 外重复实现 marker 协议

export interface BridgeCommandResult {
  output: string
  exitCode: number
}

/** 转义正则特殊字符 */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 构建命令完成标记（marker）
 * 格式：__HCI_DONE_{caseId}_{name}_{ts}__
 * 用于从持续输出的 WebSocket 流中精确识别命令结束位置
 */
export function buildBridgeMarker(caseId: string, name: string, index: number): string {
  const normalizedCaseId = caseId.replace(/[^a-zA-Z0-9]/g, '')
  const normalizedName = name.replace(/[^a-zA-Z0-9]/g, '_')
  return `__HCI_DONE_${normalizedCaseId}_${normalizedName}_${index}_${Date.now()}__`
}

/**
 * 构建带 marker 的命令 payload
 * 执行命令后打印 marker:exitCode，供接收端解析
 */
export function buildBridgeCommandPayload(command: string, marker: string): string {
  return `${command}; status=$?; printf '\\n${marker}:%s\\n' "$status"\n`
}

/**
 * 从输出 buffer 中解析命令结果（匹配 marker:exitCode）
 * @returns BridgeCommandResult | null（null 表示命令尚未完成）
 */
export function parseBridgeCommandResult(buffer: string, marker: string): BridgeCommandResult | null {
  const normalized = buffer.replace(/\r/g, '')
  const match = normalized.match(new RegExp(`${escapeRegExp(marker)}:(\\d+)`))
  if (!match || match.index === undefined) return null

  return {
    output: normalized.slice(0, match.index).trim(),
    exitCode: Number(match[1]),
  }
}

/**
 * 剥离 ANSI/VT100 转义码（终端颜色码等），保留纯文本
 * 避免 SSH 终端输出带控制序列时干扰 JSON 解析
 */
export function stripAnsi(output: string): string {
  // eslint-disable-next-line no-control-regex
  return output.replace(/\x1b(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\))/g, '')
}

/** 解析 JSON 输出（acli --formatter json）*/
export function parseJsonOutput(output: string): unknown {
  const cleaned = stripAnsi(output)
  const trimmed = cleaned.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed)
    } catch { /* 继续尝试提取 */ }
  }

  const lastBrace = cleaned.lastIndexOf('}')
  const lastBracket = cleaned.lastIndexOf(']')

  if (lastBrace > lastBracket) {
    const firstBrace = cleaned.indexOf('{')
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try { return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) } catch { /* fall through */ }
    }
  } else if (lastBracket !== -1) {
    const firstBracket = cleaned.indexOf('[')
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try { return JSON.parse(cleaned.slice(firstBracket, lastBracket + 1)) } catch { /* fall through */ }
    }
  }

  return null
}

// ===== Agent 命令执行辅助函数 =====
// 供 Agent 远程执行命令并解析结果

export function buildAgentExecMessage(
  caseId: string,
  execId: string,
  rawCommand: string,
  traceId?: string | null,
): string {
  const markerId = execId.replace(/-/g, '').substring(0, 16)
  const marker = `__EXEC_DONE_${markerId}`
  const command = `${rawCommand}; status=$?; printf '\\n${marker}:%s\\n' "$status"\n`
  return JSON.stringify({
    type: 'ssh_exec_command',
    case_id: caseId,
    exec_id: execId,
    command,
    trace_id: traceId || undefined,
  })
}

/**
 * 构造 Agent 隔离通道执行命令的 WebSocket 消息（ssh_exec_process 类型 - Scheme B）。
 * 不需要追加任何退出 Marker 字符串。
 */
export function buildAgentExecProcessMessage(
  caseId: string,
  execId: string,
  rawCommand: string,
  nodeIp?: string | null,
  container?: string | null,
  traceId?: string | null,
  traceparent?: string | null,
  conversationId?: string | null,
  toolCallId?: string | null,
  timeout?: number | null,
  outputFilters?: OutputFilterSpec[],
): string {
  return JSON.stringify({
    type: 'ssh_exec_process',
    case_id: caseId,
    exec_id: execId,
    command: rawCommand,
    node_ip: nodeIp || undefined,
    container: container || undefined,
    trace_id: traceId || undefined,
    traceparent: traceparent || undefined,
    conversation_id: conversationId || undefined,
    tool_call_id: toolCallId || undefined,
    timeout: timeout || undefined,
    output_filters: outputFilters?.length ? outputFilters : undefined,
  })
}

/**
 * 构造虚拟机控制台固定操作的 WebSocket 消息（vm_console_op 类型）。
 *
 * 与 ssh_exec_process 的根本差异：不携带自由文本命令——operation 仅允许
 * capture_baseline / wake_down_key，vtpsh 等价操作由 Bridge 内部固定常量构造。
 * 二进制 PPM 由 Bridge 直传平台制品端点，WS 只回传元数据（vm_console_result）。
 */
export function buildVmConsoleOpMessage(
  caseId: string,
  captureId: string,
  execId: string,
  operation: 'capture_baseline' | 'wake_down_key',
  hostNodeId: string,
  vmId: string,
  options?: {
    nodeIp?: string | null
    timeoutSeconds?: number | null
    role?: 'baseline' | 'recapture' | 'wake' | null
    artifactPolicy?: string | null
    catalogRevision?: string | null
    traceId?: string | null
    traceparent?: string | null
    conversationId?: string | null
  },
): string {
  return JSON.stringify({
    type: 'vm_console_op',
    case_id: caseId,
    capture_id: captureId,
    exec_id: execId,
    operation,
    host_node_id: hostNodeId,
    vm_id: vmId,
    node_ip: options?.nodeIp || undefined,
    timeout_seconds: options?.timeoutSeconds || undefined,
    role: options?.role || undefined,
    artifact_policy: options?.artifactPolicy || undefined,
    catalog_revision: options?.catalogRevision || undefined,
    trace_id: options?.traceId || undefined,
    traceparent: options?.traceparent || undefined,
    conversation_id: options?.conversationId || undefined,
  })
}

/**
 * 解析 exec_result 消息中的 output/stdout/stderr 和 exit_code。
 */
export function parseAgentExecResult(message: unknown): {
  execId: string
  output: string
  exitCode: number
  stdout?: string
  stderr?: string
  traceId?: string
  traceparent?: string
  artifactId?: string
  stdoutBytes?: number
  stderrBytes?: number
  stdoutSha256?: string
  stderrSha256?: string
  stdoutTruncated?: boolean
  stderrTruncated?: boolean
  durationMs?: number
  timedOut?: boolean
  cancelled?: boolean
  errorType?: string
} | null {
  if (typeof message !== 'object' || message === null) {
    return null
  }

  const msg = message as Record<string, unknown>
  if (msg.type !== 'exec_result') {
    return null
  }

  const execId = typeof msg.exec_id === 'string' ? msg.exec_id : undefined
  const output = typeof msg.output === 'string' ? msg.output : ''
  const exitCode = typeof msg.exit_code === 'number' ? msg.exit_code : 0
  const stdout = typeof msg.stdout === 'string' ? msg.stdout : undefined
  const stderr = typeof msg.stderr === 'string' ? msg.stderr : undefined

  if (!execId) {
    return null
  }

  return {
    execId,
    output,
    exitCode,
    stdout,
    stderr,
    traceId: typeof msg.trace_id === 'string' ? msg.trace_id : undefined,
    traceparent: typeof msg.traceparent === 'string' ? msg.traceparent : undefined,
    artifactId: typeof msg.artifact_id === 'string' ? msg.artifact_id : undefined,
    stdoutBytes: typeof msg.stdout_bytes === 'number' ? msg.stdout_bytes : undefined,
    stderrBytes: typeof msg.stderr_bytes === 'number' ? msg.stderr_bytes : undefined,
    stdoutSha256: typeof msg.stdout_sha256 === 'string' ? msg.stdout_sha256 : undefined,
    stderrSha256: typeof msg.stderr_sha256 === 'string' ? msg.stderr_sha256 : undefined,
    stdoutTruncated: msg.stdout_truncated === true,
    stderrTruncated: msg.stderr_truncated === true,
    durationMs: typeof msg.duration_ms === 'number' ? msg.duration_ms : undefined,
    timedOut: msg.timed_out === true,
    cancelled: msg.cancelled === true,
    errorType: typeof msg.error_type === 'string' ? msg.error_type : undefined,
  }
}
