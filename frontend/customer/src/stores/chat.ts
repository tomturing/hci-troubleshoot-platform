/**
 * 聊天 Store - 管理对话状态
 */

import { defineStore } from 'pinia'
import { ref, computed, nextTick, watch } from 'vue'
import { createApiClient, createCaseApi, createConversationApi, createAssistantApi, createEnvironmentApi } from '@hci/shared'
import type { CaseResponse, MessageResponse, AssistantInfo, AssistantsResponse, EnvironmentResponse, EnvironmentContextResponse, EnvType } from '@hci/shared'
import { getClientId } from '@/utils/clientId'
import {
  WORKSPACE_CONSTRAINTS,
  leftWidthRange,
  resolveWorkspaceLayout,
  rightWidthRange,
} from '@/utils/workspaceLayout'
import {
  logCollectApi,
  type ActiveTaskSummary,
  type CaseClientInfo,
  type CaseSyncEntryResponse,
  type LogCollectTask,
} from '@/api/logCollect'
import { CLAIM_BLOCKED_REASON_TEXT } from '@/utils/logCollectOwnership'
import { checkBridgeBeforeOpen, createBridgeSocket, getBridgeUrl, buildConnectMessage, buildInputMessage, buildResizeMessage, buildInjectCommandMessage, buildDisconnectMessage, stripAnsi, parseJsonOutput, buildAgentExecMessage, buildAgentExecProcessMessage, buildVmConsoleOpMessage, parseAgentExecResult, buildSftpMessage, parseSftpListPayload, parseSftpTransferPayload, type BridgeStatus, type TerminalWsMessage, type OutputFilterSpec, type SftpEntry, type SftpTransferPayload } from '@/api/terminal'
import {
  appendExecOutput as appendFilteredExecOutput,
  buildSafeExecResultPayload,
  createExecOutputBuffer,
  finalizeExecOutput,
  type ExecOutputBuffer,
  type ExecOutputFilter,
} from '@/utils/execOutputFilter'
import { normalizeToolEvent } from '@/utils/toolEvent'
import { navigateToOfflineDiagnosis } from '@/utils/offlineDiagnosis'
import { ensureAcliReady, type AcliSyncResult } from '@/services/acliManager'
import { platformRootUrl, resolveAcliPluginSyncCredentials } from '@/api/acliPluginSync'
import { isCertificateUntrusted, rememberPlatformCertTrust } from '@/utils/logCollectDelivery'
import {
  assertHciVersionSupported,
  HCI_VERSION_UNSUPPORTED_CODE,
  parseHciVersionOutput as parseHciVersionFileOutput,
} from '@/utils/hciVersionGate'

// 开发环境专用日志（生产环境自动禁用）
const isDev = import.meta.env.DEV
function devLog(tag: string, message: string, data?: unknown) {
  if (!isDev) return
  // 脱敏敏感字段（仅对对象类型）
  const sanitized = data && typeof data === 'object' && !Array.isArray(data)
    ? sanitizeSensitive(data as Record<string, unknown>)
    : data
  console.log(`[${tag}] ${message}`, sanitized ?? '')
}

/**
 * 自签证书平台的一次性授权确认（插件同步专用）。
 *
 * 与日志交付的证书授权同一口径：说明为什么失败（客户机根证书库没有内网 CA）、
 * 授权范围（仅当前浏览器会话 + 仅当前平台地址）与代价。动态引入 Element Plus，
 * 避免 store 顶层耦合 UI 依赖；只有真正命中 x509 时才加载。
 */
async function confirmTrustPlatformCertificateForPlugins(origin: string): Promise<boolean> {
  try {
    const { ElMessageBox } = await import('element-plus')
    await ElMessageBox.confirm(
      `平台（${origin}）使用自签证书，插件同步需要回连平台拉取插件清单；`
        + '客户机的系统根证书库不会预置这份内网 CA，因此会报 x509 证书不受信。\n'
        + '确认这是你正在使用的平台地址后，本次插件同步将跳过证书校验；'
        + '授权仅对当前浏览器会话生效，关闭页面即失效。',
      '平台证书不受信',
      {
        confirmButtonText: '信任并重试',
        cancelButtonText: '取消',
        type: 'warning',
      },
    )
    return true
  } catch {
    return false
  }
}

// 脱敏敏感信息（password 完全隐藏，host 部分隐藏，output 截断）
function sanitizeSensitive(data: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    const k = key.toLowerCase()
    if (k.includes('password') || k.includes('passwd')) {
      result[key] = '***'
    } else if (k.includes('host') && typeof value === 'string') {
      result[key] = value.length > 6 ? `${value.substring(0, 3)}...${value.substring(value.length - 3)}` : value
    } else if (k === 'raw' && typeof value === 'string' && value.length > 200) {
      // WebSocket 原始消息截断
      result[key] = value.substring(0, 200) + '...(截断)'
    } else if (k === 'outputpreview' && typeof value === 'string') {
      result[key] = value.substring(0, 30) + '...(截断)'
    } else {
      result[key] = value
    }
  }
  return result
}

/** 前端聊天消息 */
export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: Date
  isStreaming?: boolean
  metadata?: Record<string, unknown>
}

/** 工单创建模板 */
export interface CaseTemplate {
  title: string
  description: string
}

/** 排障前置门禁的触发原因（决定弹框里的动作文案） */
export type TroubleshootGateReason = 'resume' | 'switch' | 'send'

/**
 * 排障前置门禁结论：
 * - ready     ：bridge 可用且 SSH 已连接，可以继续排障
 * - offline   ：用户选择「无 SSH 排障」→ 跳离线诊断
 * - cancelled ：用户选择「暂不排障」
 */
export type TroubleshootGateVerdict = 'ready' | 'offline' | 'cancelled'

/** 门禁阶段（弹框视图） */
export type TroubleshootGateStage = 'idle' | 'checking' | 'bridge-down' | 'ssh-required'

/** SSH 创建工单流程日志 */
export interface SshCreationLogEntry {
  id: string
  timestamp: string
  level: 'info' | 'warn' | 'error'
  step: string
  message: string
  data?: Record<string, unknown>
}

export const useChatStore = defineStore('chat', () => {
  const clientId = getClientId()
  const apiClient = createApiClient('/api', clientId)
  const caseApi = createCaseApi(apiClient)
  const conversationApi = createConversationApi(apiClient)
  const assistantApi = createAssistantApi(apiClient)
  const environmentApi = createEnvironmentApi(apiClient)

  // terminal_bridge 日志回采缓冲（批量上报到 /api/bridge-logs，异常重传）
  let bridgeLogBuffer: Record<string, unknown>[] = []
  let bridgeLogTimer: number | null = null
  let bridgeLogRetryCount = 0
  // 回采日志可观测计数：deferred=无工单上下文被暂存；fallback=按当前工单兜底归档
  let bridgeLogFallbackCount = 0
  const BRIDGE_LOG_MAX_RETRY = 5
  const BRIDGE_LOG_BASE_DELAY = 500
  const BRIDGE_LOG_MAX_DELAY = 30_000
  const BRIDGE_LOG_OUTBOX_KEY = `hci_bridge_log_outbox_${clientId}`
  try {
    if (typeof localStorage !== 'undefined') {
      const persisted = JSON.parse(localStorage.getItem(BRIDGE_LOG_OUTBOX_KEY) || '[]')
      if (Array.isArray(persisted)) bridgeLogBuffer = persisted
    }
  } catch {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(BRIDGE_LOG_OUTBOX_KEY)
    }
  }

  function persistBridgeLogOutbox(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(BRIDGE_LOG_OUTBOX_KEY, JSON.stringify(bridgeLogBuffer))
      }
    } catch (error) {
      const stats = getBridgeLogStats()
      setBridgeLogStats({ ...stats, lastError: `outbox_persist_failed: ${String(error)}`.slice(0, 200) })
    }
  }
  // C 修复：保留近期回采日志的环形缓冲，供工单创建后将临时会话（ssh-create-temp）日志迁移到真实工单
  let recentBridgeLogs: Record<string, unknown>[] = []
  const RECENT_BRIDGE_LOGS_CAP = 2000

  // 无工单上下文的事件暂存区：`bridge.startup` / `bridge.connected` / `WebSocket_请求`
  // 这类生命周期日志往往发生在"创建工单之前"，历史实现直接丢弃，导致 Bridge 起不来/
  // 连不上时库里一条证据都没有。这里先按时间窗暂存，工单建立后立即回填。
  let orphanBridgeLogs: { entry: Record<string, unknown>; at: number }[] = []
  const ORPHAN_BRIDGE_LOGS_CAP = 500
  const ORPHAN_BRIDGE_LOG_TTL_MS = 30 * 60 * 1000
  let bridgeLogDeferredCount = 0

  // 回采可观测性自检：成功/失败计数暴露到 window，供巡检（消除静默失败/成功）
  interface BridgeLogStats {
    successes?: number
    ingested?: number
    lastSuccessAt?: string
    failures?: number
    dropped?: number
    lastError?: string
    lastErrorAt?: string
  }
  function getBridgeLogStats(): BridgeLogStats {
    return (window as Window & { __bridgeLogStats?: BridgeLogStats }).__bridgeLogStats || {}
  }
  function setBridgeLogStats(stats: BridgeLogStats): void {
    ;(window as Window & { __bridgeLogStats?: BridgeLogStats }).__bridgeLogStats = stats
  }

  async function flushBridgeLogs() {
    bridgeLogTimer = null
    if (bridgeLogBuffer.length === 0) return
    // 发送前统一归一 case_id：outbox 从 localStorage 恢复时可能夹带伪工单号
    // （terminal-only）或旧工单条目，不能让它们把合法条目一起拖下水。
    const pending: Record<string, unknown>[] = []
    for (const entry of bridgeLogBuffer) {
      const caseId = normalizeBridgeLogCaseId(entry)
      if (caseId) pending.push({ ...entry, case_id: caseId })
    }
    bridgeLogBuffer = []
    if (pending.length === 0) {
      persistBridgeLogOutbox()
      return
    }
    const batch = pending

    try {
      const res = await apiClient.post('/bridge-logs', {
        logs: batch,
        // 缺 case_id 的条目由后端按当前工单归档，避免启动/连接类日志整体丢失
        fallback_case_id: currentCase.value?.case_id ?? null,
      })
      bridgeLogRetryCount = 0 // 成功后重置重试计数
      persistBridgeLogOutbox()
      // 服务端逐条过滤越权工单：被拒的条目不在 ingested 里，必须单独计入 dropped，
      // 否则统计会把"被丢弃"误报成"已入库"（消除静默丢失）
      const forbiddenCount = Number((res as { data?: { forbidden?: number } })?.data?.forbidden ?? 0)
      // 回采可观测性自检：成功计数暴露到 window，供巡检（消除静默成功）
      const stats = getBridgeLogStats()
      setBridgeLogStats({
        ...stats,
        successes: (stats.successes || 0) + 1,
        ingested: (stats.ingested || 0) + Math.max(batch.length - forbiddenCount, 0),
        dropped: (stats.dropped || 0) + forbiddenCount,
        lastSuccessAt: new Date().toISOString(),
        ...(forbiddenCount > 0
          ? {
              lastError: `forbidden_cases_dropped: ${forbiddenCount}`,
              lastErrorAt: new Date().toISOString(),
            }
          : {}),
      })
    } catch (e) {
      // P1-5: 增强异常处理 - 指数退避重试 + 最大重试次数
      const status = (e as { response?: { status?: number } })?.response?.status
      // 4xx（除限流/超时）是永久性错误：同一批重试多少次都不会成功，
      // 反而会把后续产生的合法日志长期堵在缓冲区里（2026-10-23 staging 实测：
      // 一次越权 case_id 引发的 403 持续数天，任何日志都无法落库）。
      const permanentError =
        typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429
      if (permanentError) {
        const stats = getBridgeLogStats()
        setBridgeLogStats({
          ...stats,
          failures: (stats.failures || 0) + 1,
          dropped: (stats.dropped || 0) + batch.length,
          lastError: `http_${status}: ${String(e).slice(0, 180)}`,
          lastErrorAt: new Date().toISOString(),
        })
        console.error(`日志回采被拒（HTTP ${status}），丢弃本批 ${batch.length} 条，避免阻塞后续回采`)
        bridgeLogRetryCount = 0
        persistBridgeLogOutbox()
        return
      }
      bridgeLogRetryCount++
      // 回采可观测性自检：失败计数暴露到 window，供巡检（消除静默失败，根因见回采链路断裂分析）
      const stats = getBridgeLogStats()
      const dropped = bridgeLogRetryCount > BRIDGE_LOG_MAX_RETRY ? batch.length : 0
      setBridgeLogStats({
        ...stats,
        failures: (stats.failures || 0) + 1,
        dropped: (stats.dropped || 0) + dropped,
        lastError: String(e).slice(0, 200),
        lastErrorAt: new Date().toISOString(),
      })
      if (bridgeLogRetryCount <= BRIDGE_LOG_MAX_RETRY) {
        const delay = Math.min(BRIDGE_LOG_BASE_DELAY * Math.pow(2, bridgeLogRetryCount - 1), BRIDGE_LOG_MAX_DELAY)
        console.warn(`日志回采失败（第 ${bridgeLogRetryCount} 次），${delay}ms 后重试`, e)
        bridgeLogBuffer = batch.concat(bridgeLogBuffer)
        persistBridgeLogOutbox()
        if (bridgeLogTimer === null) {
          bridgeLogTimer = window.setTimeout(flushBridgeLogs, delay)
        }
      } else {
        console.error('日志回采失败，已达最大重试次数，丢弃日志', batch.length, '条')
        bridgeLogRetryCount = 0
      }
    }
  }

  // 前端约定的伪工单号：无工单 SSH 会话（terminal-only）与旧终端的 default 占位。
  // 它们不是真实工单，直接上报会被服务端归属校验判为越权，导致整批日志被拒。
  const PSEUDO_CASE_IDS = new Set(['terminal-only', 'default'])

  /** 把条目的 case_id 归一为真实工单号；返回空串表示当前没有可归档的工单上下文。 */
  function normalizeBridgeLogCaseId(entry: Record<string, unknown>): string {
    const raw = typeof entry.case_id === 'string' ? entry.case_id.trim() : ''
    if (raw && !PSEUDO_CASE_IDS.has(raw)) return raw
    return currentCase.value?.case_id || ''
  }

  /** 把一条日志放进上报队列（已确定 case_id）。 */
  function enqueueBridgeLog(normalized: Record<string, unknown>) {
    bridgeLogBuffer.push(normalized)
    persistBridgeLogOutbox()
    // C 修复：同步写入近期缓冲，供工单创建后将临时会话日志迁移到真实工单
    recentBridgeLogs.push(normalized)
    if (recentBridgeLogs.length > RECENT_BRIDGE_LOGS_CAP) {
      recentBridgeLogs.splice(0, recentBridgeLogs.length - RECENT_BRIDGE_LOGS_CAP)
    }
    if (bridgeLogTimer === null) bridgeLogTimer = window.setTimeout(flushBridgeLogs, 500)
  }

  // 同一事件可能被多条 WS（终端连接 + 日志收集面板连接）同时推送：
  // bridge 按订阅者广播，两条连接都在线时必然各收一份。
  // 按 event_id 去重，否则 outbox 与后端写入都会被放大一倍（后端虽幂等，带宽不幂等）。
  const seenBridgeLogIds = new Set<string>()
  const SEEN_BRIDGE_LOG_CAP = 2000

  /** 已见过返回 true（应丢弃）；未见返回 false 并登记。 */
  function bridgeLogAlreadySeen(entry: Record<string, unknown>): boolean {
    const eventId = typeof entry.event_id === 'string' ? entry.event_id : ''
    if (!eventId) return false
    if (seenBridgeLogIds.has(eventId)) return true
    seenBridgeLogIds.add(eventId)
    // Set 没有 FIFO：整批清空即可。清空窗口内可能重复上报极少量事件，
    // 后端有 (event_id) 唯一约束 + ON CONFLICT DO NOTHING 兜底。
    if (seenBridgeLogIds.size > SEEN_BRIDGE_LOG_CAP) {
      seenBridgeLogIds.clear()
    }
    return false
  }

  function forwardBridgeLog(entry: Record<string, unknown>) {
    // 多连接广播去重必须在 case_id 归一之前：同一条事件不应因处理两次而产生两份 outbox。
    if (bridgeLogAlreadySeen(entry)) return
    // 伪/缺失 case_id：有当前工单时归到当前工单；完全没有工单上下文时先暂存，
    // 等工单建立后回填（bridge.startup/connected 这类关键事件正是这种形态，
    // 直接丢弃会让"Bridge 未运行/连不上"在库里零证据）。
    const caseId = normalizeBridgeLogCaseId(entry)
    if (!caseId) {
      bridgeLogDeferredCount += 1
      orphanBridgeLogs.push({ entry, at: Date.now() })
      if (orphanBridgeLogs.length > ORPHAN_BRIDGE_LOGS_CAP) {
        orphanBridgeLogs.splice(0, orphanBridgeLogs.length - ORPHAN_BRIDGE_LOGS_CAP)
      }
      if (bridgeLogDeferredCount % 50 === 0) {
        console.warn(`[bridge-log] 已暂存 ${bridgeLogDeferredCount} 条无工单上下文的回采日志，等待工单建立后回填`)
      }
      return
    }
    if (entry.case_id !== caseId) {
      bridgeLogFallbackCount += 1
    }
    enqueueBridgeLog(entry.case_id === caseId ? entry : { ...entry, case_id: caseId })
  }

  /**
   * 工单建立后回填暂存的无工单上下文日志。
   *
   * 只回填 TTL 内的条目，避免把半小时前的陈旧事件塞进新工单（时间线会被打乱）；
   * event_id/seq 原样保留，服务端有唯一索引 + ON CONFLICT DO NOTHING，重复回填幂等。
   */
  function adoptOrphanBridgeLogs(caseId: string) {
    if (!caseId || orphanBridgeLogs.length === 0) return
    const now = Date.now()
    const fresh = orphanBridgeLogs.filter((item) => now - item.at <= ORPHAN_BRIDGE_LOG_TTL_MS)
    orphanBridgeLogs = []
    if (fresh.length === 0) return
    for (const item of fresh) {
      enqueueBridgeLog({ ...item.entry, case_id: caseId })
    }
    console.log(`[bridge-log] 工单 ${caseId} 建立后回填 ${fresh.length} 条无工单上下文的日志`)
  }

  // C 修复：将临时会话（fromCaseId）已采集的回采日志，以真实工单（toCaseId）重新落库，
  // 避免数据归属到 ssh-create-temp 而丢失
  async function importBridgeLogsToCase(fromCaseId: string, toCaseId: string) {
    if (!fromCaseId || !toCaseId || fromCaseId === toCaseId) return
    const migrating = recentBridgeLogs.filter((e) => e.case_id === fromCaseId)
    if (migrating.length === 0) return
    const remapped = migrating.map((e) => ({
      ...e,
      case_id: toCaseId,
      event_id: undefined,
      bridge_instance_id: undefined,
      seq: undefined,
    }))
    // 从近期缓冲中移除已迁移项，保证幂等（重复调用不会重复落库）
    recentBridgeLogs = recentBridgeLogs.filter((e) => e.case_id !== fromCaseId)
    try {
      await apiClient.post('/bridge-logs', { logs: remapped })
      console.log(`已将 ${remapped.length} 条临时会话日志迁移到工单 ${toCaseId}`)
    } catch (e) {
      console.error(`临时会话日志迁移到工单 ${toCaseId} 失败`, e)
    }
  }

  // P1-5: 浏览器关闭前保存 pending 日志到 localStorage（断网保护）
  function savePendingLogs() {
    if (typeof localStorage !== 'undefined' && bridgeLogBuffer.length > 0) {
      try {
        localStorage.setItem('hci_pending_bridge_logs', JSON.stringify(bridgeLogBuffer))
        console.log('已保存 pending 日志到 localStorage:', bridgeLogBuffer.length, '条')
      } catch (e) {
        console.warn('保存 pending 日志失败:', e)
      }
    }
  }

  // P1-5: 页面加载时恢复 pending 日志
  function restorePendingLogs() {
    if (typeof localStorage === 'undefined') return
    try {
      const pending = localStorage.getItem('hci_pending_bridge_logs')
      if (pending) {
        const logs = JSON.parse(pending) as Record<string, unknown>[]
        bridgeLogBuffer = logs.concat(bridgeLogBuffer)
        localStorage.removeItem('hci_pending_bridge_logs')
        console.log('已恢复 pending 日志:', logs.length, '条')
        if (bridgeLogTimer === null && typeof window !== 'undefined') {
          bridgeLogTimer = window.setTimeout(flushBridgeLogs, 1000) // 1s 后重试
        }
      }
    } catch (e) {
      console.warn('恢复 pending 日志失败:', e)
    }
  }

  // 缺陷 6: 前端重连时发送 resume 消息（触发历史日志回放）
  function sendResumeMessage(ws: WebSocket, caseId: string, traceId?: string) {
    if (!caseId) return
    const resumeMsg = JSON.stringify({
      type: 'resume',
      case_id: caseId,
      trace_id: traceId || undefined,
    })
    ws.send(resumeMsg)
    console.log('已发送 resume 消息:', caseId)
  }

  // 监听 WebSocket 重连事件（由 checkBridgeRunning 或其他重连逻辑触发）
  function setupWebSocketResumeHandler(ws: WebSocket) {
    const originalOnOpen = ws.onopen
    ws.onopen = (event) => {
      // 缺陷 6: 重连时自动发送 resume 消息（如果有当前工单）
      if (currentCase.value?.case_id) {
        sendResumeMessage(ws, currentCase.value.case_id)
      }
      // 调用原始的 onopen 处理器（绑定正确的 this 上下文）
      if (originalOnOpen) {
        originalOnOpen.call(ws, event)
      }
    }
  }

  // P1-5: 注册 beforeunload 事件（浏览器关闭/刷新前保存）
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', savePendingLogs)
    // 页面加载时恢复
    restorePendingLogs()
  }

  // 是否显示助手选择器（v2.1：从后端 API 响应获取）
  const showAssistantSelector = ref(false)
  const defaultAssistant = ref<string | null>(null)

  // 状态
  const messages = ref<ChatMessage[]>([])
  const currentCase = ref<CaseResponse | null>(null)
  // 工单一旦建立，立刻把建单前暂存的生命周期日志（bridge.startup / connected 等）回填，
  // 否则"Bridge 没起来"的证据恰好落在建单之前，永远进不了库。
  watch(
    () => currentCase.value?.case_id,
    (caseId) => {
      if (caseId) adoptOrphanBridgeLogs(caseId)
    },
  )
  const conversationId = ref<string | null>(null)
  const isLoading = ref(false)
  const isStreaming = ref(false)
  const existingCases = ref<CaseResponse[]>([])
  const initialized = ref(false)

  function upsertToolEvent(raw: Record<string, any>): ReturnType<typeof normalizeToolEvent> {
    const event = normalizeToolEvent(raw)
    const existingIdx = messages.value.findIndex(message => {
      const metadata = message.metadata as any
      return metadata?.kind === 'tool_call' && metadata?.event?.exec_id === event.exec_id
    })
    if (existingIdx !== -1) {
      const metadata = messages.value[existingIdx].metadata as any
      metadata.event = { ...metadata.event, ...event }
    } else {
      messages.value.push({
        id: `tool-${event.exec_id || Date.now()}`,
        role: 'assistant',
        content: '',
        timestamp: new Date(),
        metadata: { kind: 'tool_call', event },
      })
    }
    return event
  }

  // AI 助手列表
  const assistants = ref<AssistantInfo[]>([])
  const selectedAssistant = ref<string>('')

  // 未关闭工单确认流程
  const pendingCase = ref<CaseResponse | null>(null)
  const showPendingDialog = ref(false)

  // 工单创建模板流程
  const showCaseTemplate = ref(false)
  const caseTemplate = ref<CaseTemplate>({ title: '', description: '' })
  const pendingUserMessage = ref('')
  // 最近一次用户消息文本（供 SSE 网络中断后一键重试）
  const lastUserMessageText = ref('')
  // SSE 网络中断错误（驱动可重试提示横幅）；非网络错误时为 null
  const sseNetworkError = ref<{ message: string } | null>(null)
  const caseCreateDialogBridgeStatus = ref<'running' | 'not-running' | 'checking'>('checking')
  const sshConnectDialogBridgeStatus = ref<'running' | 'not-running' | 'checking'>('checking')

  // 历史工单查看
  const showHistoryDrawer = ref(false)
  const historyMessages = ref<ChatMessage[]>([])
  const historyCase = ref<CaseResponse | null>(null)
  const historyLoading = ref(false)
  // 侧边抽屉宽度不在这里单独维护：它由「视口宽度 + 抽屉开合状态 + 用户偏好」
  // 三者在 workspaceLayout 中统一求解，见下方「工作区三栏布局」小节。

  // 诊断阶段（S0~S6）
  const diagnosticStage = ref<string>('S0')

  // 诊断未完成时提示用户上传本地 bridge 日志：自动回采依赖浏览器在线，
  // 断网/页面关闭时桥侧证据会缺失，手动上传是兜底补采通道。
  const bridgeLogUploadHint = ref(false)

  /** 标记诊断未完成（步数耗尽/熔断/结果缺失），触发"上传本地日志"提示。 */
  function markDiagnosticIncomplete(reason: string): void {
    bridgeLogUploadHint.value = true
    console.warn('[bridge-log] 诊断未完成，建议上传本地日志补采:', reason)
  }

  /** 清除上传提示（用户已上传或忽略后调用）。 */
  function clearBridgeLogUploadHint(): void {
    bridgeLogUploadHint.value = false
  }

  /**
   * 上报浏览器侧未捕获异常 / 未处理的 Promise 拒绝。
   *
   * 此前前端异常只存在于用户浏览器控制台，排障时完全不可见；
   * 现在统一以 service_name=customer-ui 的日志回采落库，可按工单检索。
   */
  function reportClientError(source: string, error: unknown): void {
    try {
      const detail = error instanceof Error
        ? { message: error.message, stack: (error.stack || '').slice(0, 2000) }
        : { message: String(error), stack: '' }
      forwardBridgeLog({
        type: 'client_log',
        level: 'ERROR',
        service: 'customer-ui',
        'service.name': 'customer-ui',
        event: 'client.error',
        message: `[${source}] ${detail.message}`.slice(0, 1000),
        case_id: currentCase.value?.case_id || undefined,
        conversation_id: conversationId.value || undefined,
        extra: {
          source,
          stack: detail.stack,
          url: typeof window !== 'undefined' ? window.location.href : '',
        },
      })
    } catch (e) {
      console.warn('[client-log] 上报失败:', e)
    }
  }

  // 全局异常捕获（仅浏览器环境注册一次）
  if (typeof window !== 'undefined') {
    window.addEventListener('error', (event: ErrorEvent) => {
      reportClientError('window.onerror', event.error || event.message)
    })
    window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
      reportClientError('unhandledrejection', event.reason)
    })
  }

  /**
   * 上传本地 terminal_bridge 日志文件（JSONL）补采到云端。
   *
   * @param files 用户选择的本地日志文件（bridge-*.log）
   * @returns 上传结果统计
   */
  async function uploadBridgeLogs(files: File[]): Promise<{
    ok: boolean
    message: string
    accepted?: number
    duplicates?: number
    skipped?: number
    invalid?: number
  }> {
    if (!files.length) return { ok: false, message: '未选择日志文件' }

    const payloadFiles: { name: string; content: string }[] = []
    for (const file of files) {
      try {
        payloadFiles.push({ name: file.name, content: await file.text() })
      } catch (e) {
        return { ok: false, message: `读取文件 ${file.name} 失败：${String(e)}` }
      }
    }

    try {
      const res = await apiClient.post('/bridge-logs/upload', {
        case_id: currentCase.value?.case_id ?? null,
        files: payloadFiles,
      })
      const data = res.data as Record<string, any>
      return {
        ok: Boolean(data?.ok),
        message: `已上传 ${payloadFiles.length} 个文件：新增 ${data?.accepted ?? 0} 条，重复 ${data?.duplicates ?? 0} 条，跳过 ${data?.skipped ?? 0} 条，无效 ${data?.invalid ?? 0} 条`,
        accepted: data?.accepted,
        duplicates: data?.duplicates,
        skipped: data?.skipped,
        invalid: data?.invalid,
      }
    } catch (e: any) {
      const status = e?.response?.status
      if (status === 404) {
        return { ok: false, message: '日志上传入口已关闭，请联系平台管理员' }
      }
      if (status === 413) {
        return { ok: false, message: '日志文件过大，请先压缩或拆分后重试' }
      }
      return { ok: false, message: `上传失败：${e?.response?.data?.detail || e?.message || String(e)}` }
    }
  }

  // 右栏面板状态（页签决定展开后显示哪一块）
  const showTerminalSidebar = ref(false)
  /**
   * 右栏页签：SSH 终端 / 文件下载。
   *
   * 两者都是「对着同一台主机操作」，共用一个会话与同一块抽屉位置；
   * 各开一个抽屉反而会互相挤压出两条窄缝。
   */
  const rightPanelTab = ref<'terminal' | 'sftp'>('terminal')
  /**
   * 登录成功后要落到哪个页签。
   *
   * 文件下载的门禁是「先登录再进面板」，而登录动作复用统一的 SSH 弹框，
   * 登录成功回调只知道"打开右栏"，不知道是谁发起的。用这个一次性意图把
   * 目标页签带过去，避免用户点了文件下载却被丢到终端页。
   */
  const pendingRightPanelTab = ref<'terminal' | 'sftp' | null>(null)
  const terminalInputCommand = ref('')
  const assistantDraftText = ref('')

  // === 全局 SSH 连接状态 ===
  const sshWebSocket = ref<WebSocket | null>(null)
  const sshConnectionState = ref<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected')
  const sshCurrentConfig = ref<{
    host: string
    port: number
    username: string
    authType: 'password' | 'key'
    caseId: string
  } | null>(null)
  /**
   * 最近一次 SSH 连接凭据（含密码），**只存在内存**。
   *
   * 为什么必须留：会话会因 TMOUT、节点 sshd 重启、桥进程重启而消失，而日志收集
   * 一跑就是几十分钟。用户刷新页面后若还要重新输密码，"整体保活"就是空话。
   * 这里刻意不写 localStorage/sessionStorage：凭据不落盘，页面刷新即失——
   * 牺牲一点便利，换掉"密码持久化到磁盘"的风险。
   */
  const sshLastCredential = ref<{
    host: string
    port: number
    username: string
    authType: 'password' | 'key'
    password?: string
    privateKey?: string
    passphrase?: string
    caseId: string
  } | null>(null)
  const sshErrorMessage = ref('')
  const sshOutputBuffer = ref<string>('')
  const sshCommandConsumer = ref<'terminal' | 'collection' | null>(null)
  const sshTerminalOutputEvent = ref<string>('')
  // 无损终端流分片事件：带单调递增序号，确保连续收到相同字符（如连按两下 'l' 或退格）
  // 时 Vue watch 仍必定触发，避免模式二实时交互丢字。
  let sshOutputChunkSeq = 0
  const sshTerminalOutputChunk = ref<{ seq: number; data: string } | null>(null)
  // 记录最近一次已成功同步给 bridge 的 PTY 尺寸，避免连续 resize 重复发包。
  let lastSentPtySize: { cols: number; rows: number } | null = null
  // 终端提示（非流式输出）：如 bridge 回包"输入无法路由到会话"。
  // 带唯一后缀刷新，保证相同文案也能触发下一次 watch。
  const sshTerminalNotice = ref<{ text: string; at: number } | null>(null)
  // bridge 实例号：由握手首包 bridge_hello 的 detail 带回。
  // 日志直传令牌要绑定到"这一台桥"，否则令牌被复制到别的机器也能用。
  const bridgeInstanceId = ref('')
  // 客户机上正在运行的 bridge 版本：由 bridge_hello 的 message 带回（构建期注入的
  // git describe）。与 public/downloads/bridge-version.json 比对，用于发现"平台已发新版、
  // 而这台机器还在跑旧版"——旧版不含新修复，且用户完全没有感知。
  const bridgeVersion = ref('')

  // === SFTP 文件下载面板状态（SSH 终端下方）===
  // 语义对齐 Xshell / MobaXterm：文件从远端主机落到 bridge 所在机器，
  // 不经浏览器中转，因此前端只持有元数据（目录项 / 进度 / 落地路径）。
  const sftpRemoteDir = ref('')
  const sftpParentDir = ref('')
  const sftpEntries = ref<SftpEntry[]>([])
  const sftpDownloadDir = ref('')
  const sftpListLoading = ref(false)
  const sftpListError = ref('')
  const sftpListTruncated = ref(false)
  // 传输状态：存在即表示有一次下载在进行中或刚结束（用于停止按钮与结果展示）
  const sftpTransfer = ref<{
    taskId: string
    remotePath: string
    phase: SftpTransferPayload['phase']
    bytes: number
    totalBytes: number
    percent: number
    localPath: string
    downloadDir: string
    transport: 'sftp' | 'exec_fallback' | ''
    status: SftpTransferPayload['status'] | ''
    errorType: string
    errorMessage: string
    sha256: string
  } | null>(null)

  // === Agent 命令执行结果等待队列 ===
  // 用于 waitForExecResult 函数，存储 execId → resolve 回调
  type BrowserExecResult = NonNullable<ReturnType<typeof parseAgentExecResult>>
  const pendingExecCallbacks = new Map<string, {
    resolve: (result: BrowserExecResult) => void
    reject: (error: Error) => void
    timeoutId: number
  }>()

  // === qkv_vm_console 固定操作结果等待队列（vm_console_result 元数据）===
  type VmConsoleResult = {
    captureId: string
    execId: string
    operation: string
    exitCode?: number
    sha256?: string
    sizeBytes?: number
    uploadStatus?: string
    errorType?: string
    durationMs?: number
    timedOut?: boolean
    traceId?: string
    artifactId?: string
  }
  const pendingVmConsoleCallbacks = new Map<string, {
    resolve: (result: VmConsoleResult) => void
    reject: (error: Error) => void
    timeoutId: number
  }>()

  // 双通道流式缓冲 (Scheme B)，使用分块数组和统一预算避免大输出导致 O(n²) 复制。
  const execBuffers = new Map<string, ExecOutputBuffer>()
  const execOutputFilters = new Map<string, ExecOutputFilter[]>()

  function appendExecOutput(execId: string, source: 'stdout' | 'stderr', chunk: string, flush = false): void {
    const buffer = execBuffers.get(execId) || createExecOutputBuffer()
    appendFilteredExecOutput(buffer, execOutputFilters.get(execId) || [], source, chunk, flush)
    execBuffers.set(execId, buffer)
  }

  // Agent 模式：待确认的高风险操作（confirm_request SSE 事件）
  // T1-2：必须包含 exec_id 与 input_hash，提交确认时回传给后端进行幂等与防篡改校验
  const pendingConfirm = ref<{
    tool_name: string
    tool_args: Record<string, unknown>
    risk_level: 2 | 3
    risk_description: string
    timeout_seconds: number
    exec_id: string
    input_hash: string
  } | null>(null)

  // T-TOOL-18：待确认的命令执行请求（agent_exec_command SSE 事件，risk=2）
  // 修复 Q2026082095867：补充执行下发所需的全部字段，确保 confirmAgentExec 可复用 risk=1 路径
  const pendingExecConfirm = ref<{
    execId: string
    command: string
    reason: string
    riskLevel: 1 | 2 | 3
    nodeIp: string | null
    caseId: string
    convId: string        // conversation ID（用于 POST 结果）
    timestamp: number     // 创建时间戳（用于倒计时）
    // 以下字段供 confirmAgentExec 执行时透传给 terminal_bridge
    container: string | null
    traceId: string | null
    traceparent: string | null
    toolCallId: string | null
    timeoutSeconds: number
    outputFilters: OutputFilterSpec[]
  } | null>(null)

  // T-E7: ops-agent 交互请求（interactive_request SSE 事件）
  const pendingInteractive = ref<{
    requestId: string
    acpSessionId: string
    kind: string
    title: string
    prompt: string
    options: Array<{ optionId: string; name: string }>
    customInput: boolean
    metadata: Record<string, unknown>
    execId?: string
    inputHash?: string
    expiresAt?: string
    // vm_console_wake_confirm 专用字段
    captureId?: string
    wakeToken?: string
    message?: string
    hostNodeId?: string
    vmId?: string
    timeoutSeconds?: number
  } | null>(null)

  // Bridge 运行状态
  const bridgeStatus = ref<BridgeStatus>('not_running')

  // === 结构化工具自动执行策略与终端交互模式 ===
  /** 自动执行模式，持久化到 localStorage；只影响服务端签发的结构化工具事件 */
  const AUTO_EXEC_MODE_KEY = 'hci_auto_execute_mode'
  const AUTO_EXEC_VALID_MODES = ['off', 'safe-only', 'aggressive'] as const
  const _storedMode = typeof localStorage !== 'undefined' ? localStorage.getItem(AUTO_EXEC_MODE_KEY) : null
  const autoExecuteMode = ref<'off' | 'safe-only' | 'aggressive'>(
    AUTO_EXEC_VALID_MODES.includes(_storedMode as 'off' | 'safe-only' | 'aggressive')
      ? (_storedMode as 'off' | 'safe-only' | 'aggressive')
      : 'off'
  )
  /**
   * 终端界面模式，持久化到 localStorage：
   * - agent：模式一（上下分栏输入框 + 输出框，配合排障 Agent 使用）
   * - interactive：模式二（全屏实时交互终端，类 Xshell/MobaXterm，切换时同步暂停 Agent 自动执行）
   */
  const TERMINAL_MODE_KEY = 'hci_terminal_mode'
  const TERMINAL_VALID_MODES = ['agent', 'interactive'] as const
  const _storedTerminalMode = typeof localStorage !== 'undefined' ? localStorage.getItem(TERMINAL_MODE_KEY) : null
  const terminalMode = ref<'agent' | 'interactive'>(
    TERMINAL_VALID_MODES.includes(_storedTerminalMode as 'agent' | 'interactive')
      ? (_storedTerminalMode as 'agent' | 'interactive')
      : 'agent'
  )
  // 若本地恢复为模式二（交互终端），确保 Agent 自动执行处于 off，避免人机并发冲突
  if (terminalMode.value === 'interactive' && autoExecuteMode.value !== 'off') {
    autoExecuteMode.value = 'off'
  }
  // === 环境数据采集状态 ===
  const collectionState = ref<'idle' | 'collecting' | 'success' | 'error'>('idle')
  const collectionProgress = ref<Record<string, 'pending' | 'collecting' | 'done' | 'empty' | 'error'>>({})
  const environmentData = ref<EnvironmentResponse[]>([])
  const environmentContext = ref<EnvironmentContextResponse | null>(null)

  // 计算属性
  const hasActiveCase = computed(() => {
    return currentCase.value && !['closed', 'cancelled'].includes(currentCase.value.status)
  })

  const isCaseClosed = computed(() => {
    return currentCase.value !== null && !hasActiveCase.value
  })

  // === 日志收集入口（常驻 + 建单后一次性引导 + 人工指定工单号）===
  // 设计取舍：
  // 1) 入口常驻：日志任务必须挂在平台工单上，但"没有活跃工单"不等于"不能采集"，
  //    因此按钮不随 currentCase 消失，无活跃工单时改为让用户手工指定工单号；
  // 2) 引导卡片仍只在当前工单未 dismiss 时出现，避免每次刷新都打扰；
  // 3) 人工指定的工单号只用于面板绑定，归属校验始终由服务端完成（404 统一吞掉存在性）。
  const LOG_COLLECT_GUIDE_KEY = 'hci.logCollectGuide.dismissedCaseId'
  const logCollectVisible = ref(false)
  // 本次面板绑定的工单：决定 case_id 归属与 acli -s 参数
  const logCollectCaseId = ref<string | null>(null)
  // 人工指定过的工单：无活跃工单时再次打开沿用，避免重复输入
  const logCollectManualCaseId = ref<string | null>(null)
  // 绑定的工单是否属于当前身份：false 时日志回采/录像回放会被归属校验拒绝。
  // 采集本身仍允许（运维可能需要用外部单号补采），但面板必须先给出前置提示。
  const logCollectCaseOwned = ref<boolean | null>(null)
  // 归属不同但可显式认领（壳工单）时置 true：只提示不给动作会让用户只能重采，
  // 而重采会覆盖节点上那份还没交付的包。
  const logCollectCaseClaimable = ref(false)
  const logCollectCaseClaimBlockedReason = ref<string | null>(null)
  const logCollectClaiming = ref(false)
  // 认领时一并转移过来的任务数（0 表示只是拿到了空壳工单）
  const logCollectClaimedTasks = ref(0)
  const logCollectCaseDialogVisible = ref(false)
  const logCollectCaseLoading = ref(false)
  // 409 冲突：服务端返回的活跃任务摘要（状态/进度/是否本人）
  const logCollectActiveTask = ref<ActiveTaskSummary | null>(null)
  // 接管查看：刷新/重进后要恢复的任务 ID（面板据此轮询平台状态）
  const logCollectResumeTaskId = ref<string | null>(null)
  // 三域状态机工单级权威视图（来自 POST /api/log-collect/cases/{case_id}/sync-entry）
  const logCollectCaseState = ref<'blank' | 'running' | 'ended' | null>(null)
  const logCollectActiveClient = ref<CaseClientInfo | null>(null)
  const logCollectClients = ref<CaseClientInfo[]>([])
  const logCollectIsActiveClient = ref<boolean>(true)
  const logCollectRequiresTakeover = ref<boolean>(false)
  const logCollectEntryDeniedReason = ref<string | null>(null)
  const logCollectActiveTicket = ref<string | null>(null)
  const logCollectNeedsNodeProbe = ref<boolean>(false)
  const logCollectEntryTasks = ref<LogCollectTask[]>([])
  const logCollectSyncingEntry = ref<boolean>(false)
  const logCollectTakingOver = ref<boolean>(false)
  // 最近一次成功登录的 HCI 主机（面板「发起节点」自动填充；不含任何凭据）
  const lastSshHost = ref<string>(readLastSshHost())

  // === 工作区三栏布局（中央会话 / 左侧抽屉 / 右侧终端）===
  /**
   * 视口宽度。布局必须知道可用像素总量，窗口变化时重新求解；
   * 旧实现用「(视口 - 900) / 2」并把结果写成固定值，窗口一变就失真。
   */
  const viewportWidth = ref(typeof window === 'undefined' ? 1920 : window.innerWidth)
  /**
   * 用户拖拽后的偏好宽度。
   *
   * 只记录"偏好"，不直接记录"当前宽度"：窗口变窄时求解器仍能把抽屉收进可用区间，
   * 而不是让一个越界的固定值把中央会话挤到不可读。
   */
  /**
   * 用户拖拽后的偏好宽度；null = 用户没拖过，由求解器按视口比例给默认值。
   *
   * 这里必须是 null 而不是 520/720：一旦预填固定值，求解器就永远拿不到
   * 「未拖拽」这个信号，1920 屏单开时中央会稳定拿走 1400、留一整片空灰。
   */
  const leftPanelPreferred = ref<number | null>(null)
  const rightPanelPreferred = ref<number | null>(null)

  /** 左侧是否被占用：日志收集与历史工单互斥，同一时刻只允许一个。 */
  const isLeftPanelOpen = computed(() => logCollectVisible.value || showHistoryDrawer.value)
  /** 右侧是否被占用：SSH 终端 / 文件下载共用同一块面板。 */
  const isRightPanelOpen = computed(() => showTerminalSidebar.value)

  /**
   * SSH 终端页签是否真正可见。
   *
   * 面板被文件下载页签占用时，终端并没有"消失"（实例仍在，只是 v-show 隐藏），
   * 但往终端里写命令/回显是看不见的。自动化动作（如 acli 安装后的 hash -r）
   * 必须按"可见"而不是"面板打开"判断，否则会把输出写进隐形终端。
   */
  const isTerminalVisible = computed(
    () => showTerminalSidebar.value && rightPanelTab.value === 'terminal',
  )

  /**
   * 中央会话是否让位给右栏终端。
   *
   * 条件已从「日志收集 + 终端同时可见」放开为「终端可见即让位」，原因有两条：
   * 1. 旧版右栏是 el-drawer 浮层，打开终端会直接盖住中央；面板化之后中央成了抢像素的
   *    邻居，在 1080 / 1366 屏上终端只剩 60 列左右，现场观感就是「终端开了，中间那块
   *    排障窗口还杵着」。让位是「覆盖」在新布局下的等价物，且比遮罩更好——会话用
   *    v-show 隐藏，消息、滚动位置、输入框草稿全部保留，关掉终端立刻回来。
   * 2. 终端列数是硬瓶颈，而中央此刻不是用户要看的块；日志收集开不开与终端宽度无关，
   *    不该继续充当让位的前置条件。
   *
   * 仍以「终端页签可见」而不是「右栏打开」为条件：右栏被文件下载占用时中央保留，
   * 传文件不需要 xterm 列宽，藏掉中央只会剩一片空白。
   */
  const isCenterCollapsed = computed(() => isTerminalVisible.value)

  /**
   * 日志收集打开后自动把右栏切到 SSH 终端。
   *
   * 为什么用 watch 而不是改 openLogCollect()：日志面板有四条入口（顶栏按钮、左侧图标条、
   * 建单引导卡、工单号弹框），逐个改迟早漏一条；盯状态则四条入口一次覆盖。
   *
   * 两条不抢的前提：
   * - 覆盖态（窄屏）不动右栏：两块面板会各占 86% 叠在一起，且 openRightPanel
   *   会反向把刚打开的日志面板关掉（enforceOverlayExclusive）。
   * - 右栏正在文件下载时不抢：用户可能正在传文件，抢页签会让传输入口凭空消失。
   */
  watch(logCollectVisible, (visible) => {
    if (!visible) return
    if (sshConnectionState.value !== 'connected') return
    if (showTerminalSidebar.value && rightPanelTab.value !== 'terminal') return
    const bothOpen = resolveWorkspaceLayout({
      viewport: viewportWidth.value,
      leftOpen: true,
      rightOpen: true,
      leftPreferred: leftPanelPreferred.value ?? undefined,
      rightPreferred: rightPanelPreferred.value ?? undefined,
      // 按「打开后」的最终形态判定：终端一就绪中央就让位，左右两栏共占整屏，
      // 因此 1024~1439 这一段也能并排，不该因为按常规三栏求解放不下就放弃联动。
      centerHidden: true,
    })
    if (bothOpen.mode === 'overlay') return
    if (isTerminalVisible.value) return
    openRightPanel('terminal')
  })

  /**
   * 左侧面板当前页签。
   *
   * 面板化之后左栏是一个常驻面板（折叠成图标条），页签决定展开后显示哪一块；
   * 与 logCollectVisible/showHistoryDrawer 并存，是为了让已有的打开/关闭
   * 动作（含"无会话时先弹 SSH 框"这类分支）不需要重写。
   */
  const leftPanelTab = ref<'log' | 'history'>('log')

  /** 终端历史回放：从右栏终端或左侧历史工单都能触发，状态放 store 才能共享 */
  const showTerminalReplay = ref(false)
  const terminalReplayCaseId = ref<string | null>(null)

  function openTerminalReplay(caseId: string | null): void {
    if (!caseId) return
    terminalReplayCaseId.value = caseId
    showTerminalReplay.value = true
  }

  function closeTerminalReplay(): void {
    showTerminalReplay.value = false
    terminalReplayCaseId.value = null
  }

  /** 折叠左面板但保留页签记忆：下次点图标条回到同一块内容 */
  function collapseLeftPanel(): void {
    logCollectVisible.value = false
    showHistoryDrawer.value = false
  }

  /** 三态布局求解结果，是 App 外壳与三个抽屉的唯一宽度真值。 */
  const workspaceLayout = computed(() =>
    resolveWorkspaceLayout({
      viewport: viewportWidth.value,
      leftOpen: isLeftPanelOpen.value,
      rightOpen: isRightPanelOpen.value,
      leftPreferred: leftPanelPreferred.value ?? undefined,
      rightPreferred: rightPanelPreferred.value ?? undefined,
      // 终端可见时中央让位：求解器把中央宽度记为 0，App 外壳据此收合
      centerHidden: isCenterCollapsed.value,
    }),
  )

  const leftPanelWidth = computed(() => workspaceLayout.value.leftWidth)
  const rightPanelWidth = computed(() => workspaceLayout.value.rightWidth)

  /**
   * 窄屏覆盖态强制左右互斥。
   *
   * 判定用「两侧都开」的求解结果，而不是当前 mode：本次打开前只有一侧，
   * 此刻 mode 还是 slide，等另一侧真的打开才会退化成 overlay——
   * 用当前 mode 判定等于永远慢一拍，最后就是两块面板各占 86% 叠在一起、
   * 中央只剩一条缝还压着遮罩。
   *
   * 求解必须带上 centerHidden：打开右栏后终端可见、中央立刻让位，两栏共占整屏，
   * 1024~1439 这一段（1080 / 1366 屏）本来就放得下。此前漏传该参数，导致这段宽度
   * 被判成 overlay，于是「日志收集进行中点开终端」会把刚采集的面板直接关掉。
   *
   * 覆盖态本身就是"一次看一块"的语义；宽屏推挤得下时不受影响，可并排看日志与终端。
   */
  function enforceOverlayExclusive(side: 'left' | 'right'): void {
    const bothOpen = resolveWorkspaceLayout({
      viewport: viewportWidth.value,
      leftOpen: true,
      rightOpen: true,
      leftPreferred: leftPanelPreferred.value ?? undefined,
      rightPreferred: rightPanelPreferred.value ?? undefined,
      centerHidden: true,
    })
    if (bothOpen.mode !== 'overlay') return
    if (side === 'left') {
      showTerminalSidebar.value = false
      return
    }
    logCollectVisible.value = false
    showHistoryDrawer.value = false
  }

  /**
   * 是否正在拖拽调宽。
   *
   * 拖拽时主区让位必须逐帧跟手，不能吃 300ms 的过渡；
   * 由拖拽方置位，App 外壳据此关掉 padding 过渡。
   */
  const isPanelResizing = ref(false)

  function setPanelResizing(resizing: boolean): void {
    isPanelResizing.value = resizing
  }

  function setViewportWidth(width: number): void {
    viewportWidth.value = Math.max(0, Math.round(width))
  }

  /** 拖拽只写偏好宽度，并 clamp 到当前视口的合法区间（与求解器常量同源）。 */
  function setLeftPanelPreferred(width: number): void {
    const range = leftWidthRange(viewportWidth.value)
    leftPanelPreferred.value = Math.round(Math.min(range.max, Math.max(range.min, width)))
  }

  function setRightPanelPreferred(width: number): void {
    const range = rightWidthRange(viewportWidth.value)
    rightPanelPreferred.value = Math.round(Math.min(range.max, Math.max(range.min, width)))
  }

  function readLastSshHost(): string {
    try {
      const raw = JSON.parse(localStorage.getItem('hci_last_ssh_config') || '{}')
      return typeof raw.host === 'string' ? raw.host : ''
    } catch {
      return ''
    }
  }

  function setLastSshHost(host: string): void {
    lastSshHost.value = host
  }
  const logCollectGuideDismissedCaseId = ref<string | null>(readDismissedLogCollectCase())

  function readDismissedLogCollectCase(): string | null {
    try {
      return localStorage.getItem(LOG_COLLECT_GUIDE_KEY)
    } catch {
      // 隐私模式 / 禁用本地存储：仅影响引导去重，不影响功能
      return null
    }
  }

  const showLogCollectGuide = computed(() => {
    const caseId = currentCase.value?.case_id
    return Boolean(hasActiveCase.value && caseId && logCollectGuideDismissedCaseId.value !== caseId)
  })

  /**
   * 打开日志收集面板。
   *
   * 优先级：当前活跃工单 > 上次人工指定的工单 > 弹框要求输入工单号。
   * 有活跃工单时一律以它为准，避免面板停留在上一次手动指定的旧工单上。
   */
  function openLogCollect(): void {
    // 左侧只有一块位置：日志收集与历史工单互斥，否则两个抽屉会叠在同一条边上。
    showHistoryDrawer.value = false
    // 覆盖态再与右侧终端互斥：两侧各占 86% 会把中央压成一条缝
    enforceOverlayExclusive('left')
    // 日志收集依赖 SSH 会话：未连接时一律先走弹框（内含统一 SSH 登录区），
    // 避免用户打开面板后卡在"环境探测失败"。
    if (sshConnectionState.value !== 'connected') {
      if (!logCollectCaseId.value && currentCase.value?.case_id) {
        // 预填当前工单号，减少一次输入
        logCollectCaseId.value = currentCase.value.case_id
      }
      resetLogCollectClaimState()
      logCollectCaseDialogVisible.value = true
      return
    }

    if (hasActiveCase.value && currentCase.value?.case_id) {
      logCollectCaseId.value = currentCase.value.case_id
      // 当前活跃工单必然是本人名下的，归属一定成立
      logCollectCaseOwned.value = true
      logCollectVisible.value = true
      return
    }
    if (logCollectManualCaseId.value) {
      logCollectCaseId.value = logCollectManualCaseId.value
      logCollectVisible.value = true
      return
    }
    resetLogCollectClaimState()
    logCollectCaseDialogVisible.value = true
  }

  function closeLogCollect(): void {
    logCollectVisible.value = false
  }

  function openLogCollectCaseDialog(): void {
    resetLogCollectClaimState()
    logCollectCaseDialogVisible.value = true
  }

  function closeLogCollectCaseDialog(): void {
    logCollectCaseDialogVisible.value = false
  }

  /**
   * 把服务端返回的归属/可认领状态写入本地状态。
   *
   * 第一性原理：归属的权威是 case.client_id 与名下任务的 created_by，只有服务端知道；
   * 接管只切换生效客户端，绝不能从接管结果反推归属变化。
   */
  function applyCaseAccess(result: {
    owned?: boolean
    claimable?: boolean
    claim_blocked_reason?: string | null
  }): void {
    // 旧后端不返回 owned：按"未知"处理为已归属，不误报
    logCollectCaseOwned.value = result.owned !== false
    logCollectCaseClaimable.value = result.owned === false && result.claimable === true
    logCollectCaseClaimBlockedReason.value =
      result.owned === false ? (result.claim_blocked_reason ?? null) : null
  }

  /**
   * 重新读取服务端归属状态。
   *
   * 接管成功只代表"当前浏览器是唯一生效客户端"，工单归属并未转移；
   * 必须从服务端重读 owned/claimable，否则会把仍可认领的入口错误隐藏。
   */
  async function refreshLogCollectCaseAccess(): Promise<void> {
    const caseId = logCollectCaseId.value
    if (!caseId) return
    applyCaseAccess(await logCollectApi.resolveCase(caseId))
  }

  /**
   * 校验并绑定人工指定的工单号。
   *
   * 语义（方案 A）：工单已存在（含属于其他客户端）→ 直接复用；不存在 → 用该号建档。
   * 因此这里不再做"归属校验"：日志任务是 append-only 子资源，按创建者隔离，
   * 不复用也不修改工单的聊天内容。格式与日期由服务端强校验（Q + 8 位日期 + 5 位序号）。
   */
  async function confirmLogCollectCase(rawCaseId: string): Promise<void> {
    const caseId = rawCaseId.trim()
    if (!caseId) throw new Error('请输入工单号')

    logCollectCaseLoading.value = true
    try {
      const result = await logCollectApi.resolveCase(caseId)
      logCollectManualCaseId.value = result.case_id
      logCollectCaseId.value = result.case_id
      applyCaseAccess(result)
      logCollectClaimedTasks.value = 0
      // 紧接着执行入口全链路快检（HTP ↔ log-server 对账 + 手工归档自动补录 + SSH 验真自动接管唯一生效客户端）
      if (typeof logCollectApi.syncCaseEntry === 'function') {
        await syncLogCollectCaseEntry(result.case_id)
      }
      logCollectCaseDialogVisible.value = false
      // 面板打开即占用左栏，同侧的历史工单必须让位
      showHistoryDrawer.value = false
      leftPanelTab.value = 'log'
      logCollectVisible.value = true
    } catch (e: any) {
      const status = e?.response?.status
      const detail = e?.response?.data?.detail
      const detailText = typeof detail === 'string' ? detail : ''
      if (status === 422) {
        throw new Error(detailText || '工单号格式不正确，应为 Q + 8 位日期 + 5 位序号')
      }
      if (status === 401) {
        throw new Error('身份已失效，请刷新页面后重试')
      }
      throw new Error(detailText || '工单解析失败，请稍后重试')
    } finally {
      logCollectCaseLoading.value = false
    }
  }

  /**
   * 认领当前绑定的日志收集壳工单。
   *
   * 为什么必须由用户点一次：身份是浏览器会话级凭据，"自动接管"等于知道工单号
   * 就拥有它。认领成功后归属与名下任务一起转移，旧包/旧录像才能被续用。
   */
  async function claimLogCollectCase(): Promise<void> {
    const caseId = logCollectCaseId.value
    if (!caseId) throw new Error('当前没有绑定工单')
    logCollectClaiming.value = true
    try {
      const result = await logCollectApi.claimCase(caseId)
      logCollectCaseOwned.value = true
      logCollectCaseClaimable.value = false
      logCollectCaseClaimBlockedReason.value = null
      logCollectClaimedTasks.value = result.tasks_moved ?? 0
    } catch (e: any) {
      const status = e?.response?.status
      const detail = e?.response?.data?.detail
      const reason = typeof detail === 'object' && detail ? String(detail.reason ?? '') : ''
      if (status === 409) {
        logCollectCaseClaimable.value = false
        logCollectCaseClaimBlockedReason.value = reason || null
        throw new Error(CLAIM_BLOCKED_REASON_TEXT[reason] || '该工单当前不能认领，请按提示处理后重试')
      }
      if (status === 404) throw new Error('工单不存在，请确认工单号')
      if (status === 401) throw new Error('身份已失效，请刷新页面后重试')
      throw new Error('认领失败，请稍后重试')
    } finally {
      logCollectClaiming.value = false
    }
  }

  /**
   * 清掉上一次的认领结论。
   *
   * 用户可能换一个单号继续采集，旧的"可认领"状态若残留，会对着一个别人的真实
   * 业务工单显示"认领并继续"，点了才知道不行——比不显示更糟。
   */
  function resetLogCollectClaimState(): void {
    logCollectCaseClaimable.value = false
    logCollectCaseClaimBlockedReason.value = null
    logCollectClaimedTasks.value = 0
    logCollectCaseState.value = null
    logCollectActiveClient.value = null
    logCollectClients.value = []
    logCollectIsActiveClient.value = true
    logCollectRequiresTakeover.value = false
    logCollectEntryDeniedReason.value = null
    logCollectActiveTicket.value = null
    logCollectNeedsNodeProbe.value = false
    logCollectEntryTasks.value = []
  }

  /**
   * 工单入口全链路快检（POST /api/log-collect/cases/{case_id}/sync-entry）。
   *
   * 第一性原理：HTP 数据库是 custom-ui 的唯一展示数据源；接入时先由服务端完成
   * HTP ↔ log-server 对账（自动补录手工归档、转正已归档任务），并在已登录同目标 HCI
   * SSH 时自动激活当前客户端为唯一生效客户端。
   */
  async function syncLogCollectCaseEntry(caseId: string): Promise<CaseSyncEntryResponse | null> {
    if (!caseId || typeof logCollectApi.syncCaseEntry !== 'function') return null
    logCollectSyncingEntry.value = true
    try {
      const sshCfg = sshCurrentConfig.value
      const sshVerified = sshConnectionState.value === 'connected' && Boolean(sshCfg?.host)
      const data = await logCollectApi.syncCaseEntry(caseId, {
        ssh_host: sshVerified ? sshCfg?.host ?? null : null,
        ssh_port: sshVerified ? sshCfg?.port ?? 22 : null,
        ssh_user: sshVerified ? sshCfg?.username ?? null : null,
        ssh_verified: sshVerified,
        bridge_version: bridgeVersion.value || null,
      })
      logCollectCaseState.value = data.case_state
      logCollectActiveClient.value = data.active_client ?? null
      logCollectClients.value = data.clients ?? []
      logCollectIsActiveClient.value = data.is_active_client
      logCollectRequiresTakeover.value = Boolean(data.requires_takeover)
      logCollectEntryDeniedReason.value = null
      logCollectActiveTicket.value = data.active_task_evidence_ticket ?? null
      logCollectNeedsNodeProbe.value = Boolean(data.needs_node_probe)
      logCollectEntryTasks.value = data.tasks ?? []
      if (data.is_active_client) {
        logCollectRequiresTakeover.value = false
      }
      return data
    } catch (e: any) {
      const status = Number(e?.response?.status ?? 0)
      if (status === 401 || status === 403) {
        // 401/403 属于明确鉴权/权限拒绝：绝不能静默回退到 listTasks 并显示「暂无任务」，
        // 否则用户会误判工单为空并重新建任务撞互斥。
        const detail = typeof e?.response?.data?.detail === 'string' ? e.response.data.detail : ''
        const reason =
          status === 401
            ? '当前会话身份已失效，请刷新页面后重试'
            : detail || '当前客户端无权查看该工单任务，请确认工单归属或切换身份后重试'
        logCollectEntryDeniedReason.value = reason
        console.warn('[log-collect] sync-entry 被服务端拒绝', { caseId, status, reason })
        throw new Error(reason)
      }
      if (status === 404 || status === 405) {
        // 兼容旧版后端未部署 /sync-entry 或非壳工单 404 防枚举，交由上层按既有口径处理
        console.warn('[log-collect] sync-entry 返回 404/405，按兼容路径回退', { caseId, status })
        return null
      }
      // 网络/5xx 瞬时异常时回退到常规 listTasks，不阻断面板打开
      return null
    } finally {
      logCollectSyncingEntry.value = false
    }
  }

  /**
   * 跨浏览器/换设备 SSH 验真一键接管工单（POST /api/log-collect/cases/{case_id}/takeover）。
   */
  async function takeoverLogCollectCase(options?: {
    probeHostIps?: string[]
    acliVersion?: string | null
  }): Promise<void> {
    const caseId = logCollectCaseId.value
    if (!caseId) throw new Error('当前没有绑定工单')
    const sshCfg = sshCurrentConfig.value
    if (sshConnectionState.value !== 'connected' || !sshCfg?.host || !sshCfg?.username) {
      throw new Error('请先通过 SSH 登录该工单对应的目标 HCI 节点后再接管')
    }
    logCollectTakingOver.value = true
    try {
      const probeHostIps = (options?.probeHostIps ?? []).filter(Boolean).slice(0, 200)
      const data = await logCollectApi.takeoverCase(caseId, {
        ssh_host: sshCfg.host,
        ssh_port: sshCfg.port ?? 22,
        ssh_user: sshCfg.username,
        ssh_verified: true,
        bridge_version: bridgeVersion.value || null,
        probe_host_ips: probeHostIps.length ? probeHostIps : null,
        acli_version: options?.acliVersion || null,
      })
      logCollectActiveClient.value = data.active_client ?? null
      logCollectClients.value = data.clients ?? []
      logCollectIsActiveClient.value = true
      logCollectRequiresTakeover.value = false
      logCollectActiveTicket.value = data.active_task_evidence_ticket ?? null
      // 接管不转移归属：从服务端重读，保留仍可认领的入口。
      // 刷新失败不能回滚已成功的接管，只保留原有归属状态并在控制台留痕。
      try {
        await refreshLogCollectCaseAccess()
      } catch (e) {
        console.warn('[log-collect] 接管后刷新归属状态失败', e)
      }
    } catch (e: any) {
      const status = e?.response?.status
      const detail = e?.response?.data?.detail
      const msg = typeof detail === 'string' ? detail : ''
      if (status === 403) {
        throw new Error(msg || '当前 SSH 登录的 HCI 主机不属于该工单目标节点，请登录对应节点后重试')
      }
      if (status === 404) throw new Error('工单不存在，请确认工单号')
      if (status === 401) throw new Error('身份已失效，请刷新页面后重试')
      throw new Error(msg || '接管工单失败，请稍后重试')
    } finally {
      logCollectTakingOver.value = false
    }
  }

  /** 接管查看已有任务（409 后"查看任务状态"或刷新恢复）。 */
  function openLogCollectForTask(taskId: string): void {
    logCollectResumeTaskId.value = taskId
    showHistoryDrawer.value = false
    enforceOverlayExclusive('left')
    leftPanelTab.value = 'log'
    logCollectVisible.value = true
  }

  function setLogCollectActiveTask(task: ActiveTaskSummary | null): void {
    logCollectActiveTask.value = task
  }

  function dismissLogCollectGuide(): void {
    const caseId = currentCase.value?.case_id
    if (!caseId) return
    logCollectGuideDismissedCaseId.value = caseId
    try {
      localStorage.setItem(LOG_COLLECT_GUIDE_KEY, caseId)
    } catch {
      // 存储不可用时退化为当前会话内不再展示
    }
  }

  // === 排障前置门禁（bridge 可打开 + SSH 已连接，或显式选择无 SSH 排障）===
  /**
   * 为什么门禁必须挡在「排障动作之前」，而不是失败后报错（第一性原理）：
   *
   * 排障的物理本质是「Agent 通过 terminal_bridge 的 SSH 会话在节点上执行命令」。
   * 这个链路只有两个可观测前提：① 本机 bridge 进程在跑（WS 能握手）；
   * ② 本工单已建立 SSH 会话。缺任意一个，消息仍会被后端接受并把 SOP 推到"执行中"，
   * 然后永远等不到节点回包——2026-10-29 Q2026102901522 就是这样：刷新页面后直接点
   * 「继续处理」，没有检查 bridge/SSH，SOP 卡在「正在等待输出」十几分钟。
   *
   * 口径与日志收集完全一致（`docs/solution/events/2026-10-23-日志收集SSH统一登录与探测式准备阶段.md`）：
   * 先 probe bridge（`checkBridgeBeforeOpen`，桌面双端口 9999/47324），再要求
   * `sshConnectionState === 'connected'`；任一不满足就弹同一个弹框，给出
   * 「下载并运行 terminal_bridge」「SSH 登录」「无 SSH 排障（离线诊断）」三条出路。
   *
   * 刷新后为什么不复用 bridge 侧残留会话：bridge 只按 `caseID@nodeIP` 存会话、没有
   * 查询协议，前端无法证明它还活着；按"未连接"处理并要求重新登录是可验证的事实，
   * 且重新登录会走 `destroyOrDetachSession`，不会腰斩进行中的长任务。
   */
  const troubleshootGateVisible = ref(false)
  const troubleshootGateStage = ref<TroubleshootGateStage>('idle')
  // 注意：这里刻意不用 api/terminal 的 BridgeStatus（那里的值是 'not_running'），
  // 弹框内容与 SshConnectSection 的入参都按 'running' | 'not-running' 消费。
  const troubleshootGateBridgeStatus = ref<'checking' | 'running' | 'not-running'>('checking')
  const troubleshootGateReason = ref<TroubleshootGateReason>('send')
  const troubleshootGateCaseId = ref<string | null>(null)
  /** 本次探测的目标地址：给客户自证"到底连的是哪个端口"，端口冲突时唯一线索 */
  const troubleshootGateBridgeUrl = ref('')
  /** 门禁结论的等待者；非空表示此刻已有弹框在等用户，多个入口必须共用它 */
  let troubleshootGateSettle: ((verdict: TroubleshootGateVerdict) => void) | null = null
  let troubleshootGatePending: Promise<TroubleshootGateVerdict> | null = null
  /**
   * 本次「消息未发出」是不是门禁拦的。
   *
   * 交互卡片把 `sendMessage === false` 一律解释成"流式期间被守卫吞掉"，
   * 于是提示"诊断仍在进行中，请稍后再选择"——在门禁场景下这句话与事实相反。
   * 用这个标记把两种原因分开：门禁拦下的，提示交给门禁弹框本身。
   */
  const troubleshootGateBlockedSend = ref(false)

  const TROUBLESHOOT_GATE_REASON_TEXT: Record<TroubleshootGateReason, string> = {
    resume: '继续处理未关闭的工单',
    switch: '切换到历史工单继续排障',
    send: '继续排障（发送消息会让 Agent 在节点上执行命令）',
  }
  const troubleshootGateReasonText = computed(() => TROUBLESHOOT_GATE_REASON_TEXT[troubleshootGateReason.value])

  /** 关闭弹框并把结论交回所有等待者（唯一出口，避免阶段/可见性各自漂移） */
  function settleTroubleshootGate(verdict: TroubleshootGateVerdict): void {
    const settle = troubleshootGateSettle
    troubleshootGateSettle = null
    troubleshootGatePending = null
    troubleshootGateVisible.value = false
    troubleshootGateStage.value = 'idle'
    troubleshootGateBridgeStatus.value = 'checking'
    settle?.(verdict)
  }

  /** 探测地址只是自证线索；运行时配置异常时不允许连坐整条门禁 */
  function safeBridgeUrl(): string {
    try {
      return getBridgeUrl()
    } catch {
      return ''
    }
  }

  /**
   * 探测一次 bridge。
   *
   * 探测自身失败（抛错/超时）一律按「未运行」处理：门禁的语义是
   * 「无法证明桥可用就不能开始排障」，而不是把异常抛给调用方——
   * 后者会让 refresh 恢复路径产生未捕获拒绝，用户只看到页面没反应。
   */
  async function probeBridgeForGate(): Promise<'running' | 'not-running'> {
    try {
      const status = await checkBridgeBeforeOpen()
      troubleshootGateBridgeUrl.value = safeBridgeUrl()
      return status === 'running' ? 'running' : 'not-running'
    } catch {
      troubleshootGateBridgeUrl.value = safeBridgeUrl()
      return 'not-running'
    }
  }

  /**
   * 打开门禁并等待用户处理完成。
   * 已连接 SSH 时直接放行：会话本身就是「bridge 存活 + 会话可用」的充分证据，
   * 再 probe 一次只会白等 1.5~3s（且终端抖动时会误判成"bridge 未运行"）。
   */
  async function openTroubleshootGate(
    caseId: string | null,
    reason: TroubleshootGateReason,
  ): Promise<TroubleshootGateVerdict> {
    if (sshConnectionState.value === 'connected') return 'ready'
    if (troubleshootGatePending) return troubleshootGatePending

    const pending = new Promise<TroubleshootGateVerdict>((resolve) => {
      troubleshootGateSettle = resolve
    })
    troubleshootGatePending = pending
    troubleshootGateCaseId.value = caseId
    troubleshootGateReason.value = reason
    troubleshootGateBridgeUrl.value = safeBridgeUrl()
    troubleshootGateStage.value = 'checking'
    troubleshootGateBridgeStatus.value = 'checking'
    troubleshootGateVisible.value = true

    // 探测异步进行：弹框先以"检查中"呈现，避免点了没反应
    void (async () => {
      const status = await probeBridgeForGate()
      // 探测期间用户可能已经点了「暂不排障」：不要把人又拽回弹框
      if (!troubleshootGateSettle) return
      if (status === 'running') {
        troubleshootGateBridgeStatus.value = 'running'
        if (sshConnectionState.value === 'connected') {
          settleTroubleshootGate('ready')
          return
        }
        troubleshootGateStage.value = 'ssh-required'
        return
      }
      troubleshootGateBridgeStatus.value = 'not-running'
      troubleshootGateStage.value = 'bridge-down'
    })()

    return pending
  }

  /** 「已启动 bridge，点击刷新」：只重探 bridge，不动已填的 SSH 表单 */
  async function recheckTroubleshootGateBridge(): Promise<void> {
    troubleshootGateBridgeStatus.value = 'checking'
    const status = await probeBridgeForGate()
    if (!troubleshootGateSettle) return
    if (status !== 'running') {
      troubleshootGateBridgeStatus.value = 'not-running'
      troubleshootGateStage.value = 'bridge-down'
      return
    }
    troubleshootGateBridgeStatus.value = 'running'
    if (sshConnectionState.value === 'connected') {
      settleTroubleshootGate('ready')
      return
    }
    troubleshootGateStage.value = 'ssh-required'
  }

  /** SSH 登录成功（SshConnectSection 的 connected 事件）→ 放行 */
  function confirmTroubleshootGate(): void {
    settleTroubleshootGate('ready')
  }

  /**
   * 会话从别的入口建立（顶栏 SSH 终端、日志收集、文件下载）时同样要放行。
   *
   * 只看弹框内那一个「连接」按钮是不够的：门禁是模态的，但右侧终端等入口
   * 在别处也可能已把会话建起来——条件一旦成立就该继续，而不是逼用户
   * 在弹框里再登一次（重复登录会覆盖同键会话）。
   */
  watch(sshConnectionState, (state) => {
    if (state !== 'connected') return
    if (troubleshootGateStage.value !== 'ssh-required') return
    settleTroubleshootGate('ready')
  })

  /** 「暂不排障」：不改变工单状态，只是本次不进排障流程 */
  function cancelTroubleshootGate(): void {
    settleTroubleshootGate('cancelled')
  }

  /** 「无 SSH 排障」：跳离线诊断（平台不连现场，由客户自行采集上传） */
  function chooseOfflineTroubleshoot(): void {
    settleTroubleshootGate('offline')
  }

  /**
   * 门禁的唯一消费端：返回 true 表示可以继续排障。
   *
   * `offline` 直接跳离线诊断页——这是「无 SSH 排障」的唯一实现路径
   * （`docs/solution/diagnosis/离线诊断模式业务设计.md`），调用方不必各自再判断。
   */
  async function requireTroubleshootReady(
    caseId: string | null,
    reason: TroubleshootGateReason,
  ): Promise<boolean> {
    const verdict = await openTroubleshootGate(caseId, reason)
    if (verdict === 'ready') return true
    if (verdict === 'offline') {
      const target = caseId ?? troubleshootGateCaseId.value
      if (target) navigateToOfflineDiagnosis(target)
    }
    return false
  }

  /** 获取可用 AI 助手列表（v2.1：从响应获取显示决策）*/
  async function fetchAssistants() {
    try {
      const res = await assistantApi.list()
      const data = res.data as AssistantsResponse

      // 从响应中获取显示决策
      showAssistantSelector.value = data.show_selector ?? false
      defaultAssistant.value = data.default_assistant

      assistants.value = (data.assistants || []).map((item: AssistantInfo) => ({
        type: item.type,
        display_name: item.display_name ?? item.type,
        description: item.description ?? '',
        capabilities: item.capabilities ?? [],
        available: item.available ?? true,
        is_default: item.is_default ?? false,
      }))

      // 选择默认助手或第一个可用助手
      const defaultOrFirst = assistants.value.find(a => a.is_default && a.available)
        || assistants.value.find(a => a.available)
      if (defaultOrFirst) {
        selectedAssistant.value = defaultOrFirst.type
      }
    } catch (e) {
      console.warn('获取助手列表失败，使用默认值', e)
      // 降级响应：单助手，不显示选择器
      showAssistantSelector.value = false
      defaultAssistant.value = 'openclaw'
      assistants.value = [{
        type: 'openclaw',
        display_name: 'OpenClaw (GLM)',
        description: '基于智谱 GLM 模型的 AI 排障助手',
        capabilities: ['troubleshooting'],
        available: true,
        is_default: true,
      }]
      selectedAssistant.value = 'openclaw'
    }
  }

  /** 初始化 */
  async function initialize() {
    if (initialized.value) return
    await fetchAssistants()
    try {
      const res = await caseApi.listByClient(clientId)
      existingCases.value = res.data
      const activeCase = existingCases.value.find(
        (c) => !['closed', 'cancelled'].includes(c.status),
      )
      if (activeCase) {
        pendingCase.value = activeCase
        showPendingDialog.value = true
        // 立即恢复工单绑定的助手选择（不等用户点"续上"，避免刷新后 top-bar 显示错误默认值）
        _restoreAssistantFromCase(activeCase)
      } else {
        addSystemMessage('您好！我是 HCI 故障排查助手。请描述您遇到的问题，我会帮您创建工单并提供解决方案。')
      }
    } catch (e) {
      console.error('初始化失败', e)
      addSystemMessage('您好！我是 HCI 故障排查助手。请描述您遇到的问题。')
    }
    initialized.value = true
    // 初始化页面可见性监听（用于自动执行后台暂停）
  }

  // 从工单数据恢复助手选择；若助手类型已从列表中移除则降级到默认可用助手
  function _restoreAssistantFromCase(caseData: { assistant_type?: string }) {
    const saved = caseData.assistant_type
    if (!saved) return
    // 只要助手类型存在于列表（不论当前 available 状态），即恢复用户保存的偏好；
    // available 状态是调度层的实时概念，不应影响已绑定工单的助手恢复
    if (assistants.value.some(a => a.type === saved)) {
      selectedAssistant.value = saved
      return
    }
    // 助手类型完全不在列表中（已删除或下线），降级到默认可用助手
    devLog('chat', `助手 ${saved} 不在列表中，回退到默认助手`, { saved })
    const fallback = assistants.value.find(a => a.is_default && a.available)
      || assistants.value.find(a => a.available)
    if (fallback) selectedAssistant.value = fallback.type
  }

  async function resumePendingCase() {
    if (!pendingCase.value) return
    currentCase.value = pendingCase.value
    showPendingDialog.value = false
    const caseId = pendingCase.value.case_id

    // 从工单数据恢复助手选择
    _restoreAssistantFromCase(pendingCase.value)

    await loadConversationHistory(caseId)
    pendingCase.value = null
    // 恢复工单时同步加载环境数据（fire-and-forget，不阻塞对话恢复）
    collectEnvironmentData(caseId).catch(() => { })
    // 「继续处理」= 继续排障：先过 bridge + SSH 门禁。
    // 不 await：历史消息要先呈现，门禁弹框叠加在上层，用户确认后才进入排障动作。
    void requireTroubleshootReady(caseId, 'resume')
  }

  async function closePendingCase() {
    if (!pendingCase.value) return
    try {
      await caseApi.close(pendingCase.value.case_id, { close_reason: 'user_command' })
      addSystemMessage(`旧工单 ${pendingCase.value.case_id} 已关闭。请描述您遇到的新问题。`)
    } catch (e: any) {
      addSystemMessage(`关闭旧工单失败: ${e.response?.data?.detail || e.message}，但您仍可以创建新工单。`)
    }
    showPendingDialog.value = false
    pendingCase.value = null
  }

  async function loadConversationHistory(caseId: string) {
    try {
      const convRes = await apiClient.get(`/conversations/case/${caseId}`)
      const conversations = convRes.data as any[]
      if (conversations.length > 0) {
        const conv = conversations[0]
        conversationId.value = conv.conversation_id
        diagnosticStage.value = conv.diagnostic_stage || 'S0'
        const msgRes = await conversationApi.getMessages(conv.conversation_id)
        const history: MessageResponse[] = msgRes.data
        messages.value = history.map((m) => {
          const meta = (m as any).metadata ?? undefined
          // 向后兼容：旧格式保存的 interactive_request metadata 是扁平结构（无 event 嵌套）
          // 新格式已修复为 { kind, event: {...} }，此处做转换以兼容旧历史数据
          const normalizedMeta =
            meta?.kind === 'interactive_request' && !meta.event
              ? {
                  kind: 'interactive_request',
                  event: {
                    requestId: meta.requestId,
                    acpSessionId: meta.acpSessionId,
                    kind: meta.interactiveKind ?? 'info_request',
                    title: meta.title ?? '',
                    prompt: meta.prompt ?? m.content ?? '',
                    options: meta.options ?? [],
                    customInput: meta.customInput ?? true,
                    metadata: meta.metadata ?? {},
                  },
                }
              : meta
          return {
            id: m.message_id,
            role: m.role as ChatMessage['role'],
            content: m.content,
            timestamp: new Date(m.created_at),
            metadata: normalizedMeta,
          }
        })

        // ── 场景A: ops-agent 生成中途刷新（activePrompt=True，无 interactive_request）──
        // 判断：当前是 ops-agent 助手 + 最后一条消息是用户发送的普通消息 + 后面没有 AI 回复
        // 说明 AI 正在思考/生成，刷新后需自动 resume-stream 接回流
        const isOpsAgent = selectedAssistant.value === 'ops-agent'
          || (conv as any).assistant_type === 'ops-agent'
        // resumeScheduled：防止场景A/B同时满足条件时重复调度 resumeOpsAgentStream
        let resumeScheduled = false
        if (isOpsAgent && messages.value.length > 0) {
          const lastMsg = messages.value[messages.value.length - 1]
          const lastMsgIsUserNormal = lastMsg.role === 'user'
            && (lastMsg.metadata as any)?.kind !== 'interactive_response'
          if (lastMsgIsUserNormal) {
            // AI 思考中刷新：自动重连 resume-stream
            resumeScheduled = true
            nextTick().then(() => resumeOpsAgentStream())
          }
        }

        // ── 场景B: ops-agent 交互请求相关恢复（pendingInteractive 重建 / interactive_response 后续写未到）──
        // 找到最后一条 interactive_request，若其后没有对应的 interactive_response，
        // 说明该交互请求尚未被用户回答，恢复 pendingInteractive 供卡片 UI 正常展示
        const lastIRMsg = [...messages.value].reverse().find(
          m => m.role === 'assistant' && m.metadata?.kind === 'interactive_request' && m.metadata?.event
        )
        if (lastIRMsg?.metadata?.event) {
          const isSopFallback = (lastIRMsg.metadata.event as { kind?: string }).kind === 'sop_fallback'
          const irMsgIdx = messages.value.indexOf(lastIRMsg)
          const hasResponse = messages.value.slice(irMsgIdx + 1).some(
            m => m.role === 'user' && (m.metadata as any)?.kind === 'interactive_response'
          )
          if (!hasResponse) {
            // 未回答的交互请求：恢复 pendingInteractive，确保卡片 UI 显示"可交互"状态
            pendingInteractive.value = lastIRMsg.metadata.event as any
          } else {
            // 用户已提交 interactive_response，检查 ops-agent 续写是否已传回前端
            // 若最后一条 user/interactive_response 之后没有 AI 文字回复，
            // 说明续写事件仍在 ops-agent outbox 中，需要重连事件流
            const msgsAfterIR = messages.value.slice(irMsgIdx + 1)
            const lastIRResponseIdx = msgsAfterIR.map((m, i) => ({ m, i }))
              .filter(({ m }) => m.role === 'user' && (m.metadata as any)?.kind === 'interactive_response')
              .pop()?.i ?? -1
            const hasSubsequentAIReply = lastIRResponseIdx >= 0
              && msgsAfterIR.slice(lastIRResponseIdx + 1).some(
                m => m.role === 'assistant' && m.metadata?.kind !== 'interactive_request'
              )
            if (!isSopFallback && !hasSubsequentAIReply && lastIRResponseIdx >= 0 && !resumeScheduled) {
              // ops-agent 续写事件尚未到达前端，页面稳定后自动重连（场景A未调度时才触发）
              nextTick().then(() => resumeOpsAgentStream())
            }
          }
        }
      }
      if (messages.value.length === 0) {
        addSystemMessage(`工单 ${caseId} 已恢复。您可以继续描述问题，或输入 /close 关闭工单。`)
      }
    } catch (e: any) {
      console.error('加载对话历史失败', e)
      // 精准降级：工单不存在（如 staging 数据重置/清理后前端持有过期 ID）时明确提示并清理 currentCase，
      // 避免用户停留在「访问不存在工单」的裸 404 状态。
      if (e?.response?.status === 404) {
        addSystemMessage(`工单 ${caseId} 不存在或已被清理，请重新创建工单后继续。`)
        if (currentCase.value?.case_id === caseId) {
          currentCase.value = null
        }
      } else {
        addSystemMessage('对话历史加载失败，但您仍可以继续对话。')
      }
    }
  }

  /**
   * 发送一条用户消息并接续 AI 流式回复。
   * 返回是否真正发出：流式期间/工单关闭等守卫命中时返回 false，
   * 供调用方（如交互卡片提交）感知“消息被静默吞掉”并给用户明确反馈，
   * 避免状态机断裂（工单 Q2026101496655 教训）。
   */
  async function sendMessage(content: string, metadata?: any): Promise<boolean> {
    if (!content.trim() || isStreaming.value) return false

    if (content.startsWith('/close')) {
      await handleCloseCase()
      return true
    }

    if (isCaseClosed.value) {
      addSystemMessage('当前工单已关闭，请点击「新建工单」开始新的对话。')
      return false
    }

    if (!currentCase.value) {
      pendingUserMessage.value = content
      const title = content.length > 50 ? content.substring(0, 50) + '...' : content
      caseTemplate.value = { title, description: content }
      // T-FE-5: 无工单时先进行 Bridge 前置检测
      const bridgeStatus = await checkBridgeBeforeOpen()
      caseCreateDialogBridgeStatus.value = bridgeStatus
      showCaseTemplate.value = true
      return false
    }

    // 已有工单 = 继续排障：先过「bridge 可打开 + SSH 已连接」门禁，
    // 满足后才把消息交给 Agent（否则 SOP 会被推到"执行中"却永远收不到节点回包）。
    troubleshootGateBlockedSend.value = false
    if (!(await requireTroubleshootReady(currentCase.value.case_id, 'send'))) {
      troubleshootGateBlockedSend.value = true
      // 取消：把内容还给输入框，避免用户白打一遍（ChatWindow 的 watch 会回填并聚焦）
      setAssistantDraftText(content)
      return false
    }

    addUserMessage(content, metadata)

    if (!conversationId.value) {
      await createConversation()
    }

    await streamAIResponse(content, metadata)
    return true
  }

  async function confirmCreateCase(template: CaseTemplate) {
    showCaseTemplate.value = false
    isLoading.value = true
    try {
      const res = await caseApi.create({
        client_id: clientId,
        title: template.title,
        description: template.description,
        assistant_type: selectedAssistant.value || undefined,
      })
      completeOfflineCaseCreation(res.data)
      navigateToOfflineDiagnosis(res.data.case_id)
    } catch (e: any) {
      addSystemMessage(`创建工单失败: ${e.response?.data?.detail || e.message}`)
    } finally {
      isLoading.value = false
      pendingUserMessage.value = ''
    }
  }

  function cancelCreateCase() {
    showCaseTemplate.value = false
    pendingUserMessage.value = ''
  }

  async function createConversation() {
    if (!currentCase.value) {
      console.error('[createConversation] currentCase 为空，无法创建对话')
      throw new Error('currentCase 为空，无法创建对话')
    }
    const assistantType = currentCase.value.assistant_type || selectedAssistant.value || undefined
    // 重试 1 次：缓解瞬时故障（如归属校验 403/网络抖动）导致的「工单存在但无会话」
    let lastErr: any = null
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        console.log('[createConversation] 开始创建对话', { caseId: currentCase.value!.case_id, assistantType, attempt })
        const res = await conversationApi.create(currentCase.value.case_id, assistantType)
        conversationId.value = res.data.conversation_id
        console.log('[createConversation] 对话创建成功', { conversationId: conversationId.value })
        return
      } catch (e: any) {
        lastErr = e
        console.warn('[createConversation] 第' + (attempt + 1) + '次创建失败，准备重试', e?.response?.data?.detail || e?.message)
      }
    }
    const errorMsg = `创建对话失败: ${lastErr?.response?.data?.detail || lastErr?.message}`
    console.error('[createConversation]', errorMsg, lastErr)
    addSystemMessage(errorMsg)
    throw lastErr  // 抛出错误，让调用方知道失败
  }

  async function streamAIResponse(content: string, metadata?: any) {
    if (!conversationId.value || !currentCase.value) {
      const errorMsg = !conversationId.value ? 'conversationId 为空' : 'currentCase 为空'
      console.error('[streamAIResponse]', errorMsg, '无法发送消息')
      throw new Error(`无法发送消息: ${errorMsg}`)
    }

    // 记录最近一次用户消息，供 SSE 网络中断后一键重试；并清除上一次网络错误提示
    lastUserMessageText.value = content
    sseNetworkError.value = null

    isStreaming.value = true
    const aiMsgId = `ai-${Date.now()}`
    messages.value.push({
      id: aiMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      isStreaming: true,
    })

    // 用索引而非 find()，确保 Vue 响应式能正确追踪数组元素属性变更
    const getAiMsgIndex = () => messages.value.findIndex((m) => m.id === aiMsgId)

    // 服务端滚动发布时会在流尾发 server_restart 主动收盘；这里记下来，
    // 等 finally 复位 isStreaming 之后再向新副本 resume，避免被防重入挡回去。
    // 必须声明在 try 之外：finally 里要读它，放 try 内是块级作用域，运行到 finally 直接 ReferenceError。
    let serverRestartDuringStream = false

    try {
      const response = await fetch(`/api/conversations/${conversationId.value}/message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-ID': clientId,
        },
        body: JSON.stringify({
          case_id: currentCase.value.case_id,
          role: 'user',
          content,
          // 修复：优先使用用户当前选择的助手类型，允许切换助手生效
          assistant_type: selectedAssistant.value || currentCase.value.assistant_type,
          metadata: metadata || undefined,  // 传递 metadata
        }),
      })

      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}`)
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      let pendingEventType = 'message'
      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (line.startsWith('event: ')) {
            pendingEventType = line.slice(7).trim()
          } else if (line.startsWith('data: ')) {
            const data = line.slice(6)
            if (data === '[DONE]') {
              pendingEventType = 'message'
              continue
            }
            const idx = getAiMsgIndex()
            if (idx === -1) break
            if (pendingEventType === 'server_restart') {
              // 服务端主动收盘（Pod 即将退出）：标记后由 finally 触发 resume-stream，
              // 服务端已把本段内容落库，重连只会拿到"剩余未写"的部分，不会重复。
              serverRestartDuringStream = true
              pendingEventType = 'message'
              continue
            }
            if (pendingEventType === 'error') {
              // 解析服务端返回的结构化错误信息（H-2：SSE 错误帧标准化）
              let errorMsg = 'AI 响应出现错误，请稍后重试。'
              try {
                const errEvent = JSON.parse(data)
                if (errEvent.message) {
                  errorMsg = errEvent.message
                }
              } catch { }
              if (!messages.value[idx].content) {
                messages.value[idx].content = errorMsg
              }
            } else if (pendingEventType === 'confirm_request') {
              // 高风险操作需要用户确认：弹窗展示
              try {
                const event = JSON.parse(data)
                pendingConfirm.value = {
                  tool_name: event.tool_name,
                  tool_args: event.tool_args,
                  risk_level: event.risk_level,
                  risk_description: event.risk_description,
                  timeout_seconds: event.timeout_seconds ?? 120,
                  // T1-2：捕获后端下发的 exec_id 与 input_hash，作为后续提交的事务标识
                  exec_id: event.exec_id || event.request_id || '',
                  input_hash: event.input_hash || '',
                }
              } catch { }
            } else if (pendingEventType === 'tool_executing') {
              // 工具执行通知：在 AI 消息流后追加提示行
              try {
                const event = JSON.parse(data)
                const idx2 = getAiMsgIndex()
                if (idx2 !== -1) {
                  messages.value[idx2].content += `\n\n> 🔍 正在查询：\`${event.tool}\`…`
                }
              } catch { }
            } else if (pendingEventType === 'thinking') {
              // 推理步骤：追加到 AI 消息（可见调试信息）
              try {
                const event = JSON.parse(data)
                const idx2 = getAiMsgIndex()
                if (idx2 !== -1 && event.message) {
                  messages.value[idx2].content += `\n\n> 🤔 步骤 ${event.step}：${event.message}`
                }
              } catch { }
            } else if (pendingEventType === 'stage_change') {
              // 诊断阶段切换：更新前端进度条状态
              try {
                const event = JSON.parse(data)
                diagnosticStage.value = event.to ?? 'S0'
                devLog('stage_change', '诊断阶段切换', { from: event.from, to: event.to, label: event.label })
              } catch (e) {
                console.warn('[stage_change] 解析失败:', e)
              }
            } else if (pendingEventType === 'metadata') {
              // 消息元数据流式同步：直接更新 AI 消息中的元数据
              try {
                const event = JSON.parse(data)
                const idx2 = getAiMsgIndex()
                if (idx2 !== -1) {
                  messages.value[idx2].metadata = {
                    ...(messages.value[idx2].metadata || {}),
                    ...event,
                  }
                }
              } catch (e) {
                console.warn('[metadata] 解析失败:', e)
              }
            } else if (pendingEventType === 'interactive_request') {
              // T-E7: ops-agent 交互请求（SOP 操作卡 / 信息确认卡）
              // 改为对话气泡展示，不再弹窗
              try {
                const event = JSON.parse(data)
                const irEvent = {
                  requestId: event.requestId,
                  acpSessionId: event.acpSessionId,
                  kind: event.kind ?? 'info_request',
                  title: event.title ?? '',
                  prompt: event.prompt ?? '',
                  options: event.options ?? [],
                  customInput: event.customInput ?? true,
                  metadata: event.metadata ?? {},
                  execId: event.execId,
                  inputHash: event.inputHash,
                  expiresAt: event.expiresAt,
                  // vm_console_wake_confirm 专用字段（控制台近黑唤醒确认卡）
                  captureId: event.captureId,
                  wakeToken: event.wakeToken,
                  message: event.message,
                  hostNodeId: event.hostNodeId,
                  vmId: event.vmId,
                  timeoutSeconds: event.timeoutSeconds,
                }
                // 将 interactive_request 作为 assistant 气泡追加到消息列表
                const irMsgId = `ir-${event.requestId ?? Date.now()}`
                messages.value.push({
                  id: irMsgId,
                  role: 'assistant',
                  content: event.prompt ?? event.title ?? '',
                  timestamp: new Date(),
                  metadata: { kind: 'interactive_request', event: irEvent },
                })
                // 同步更新 pendingInteractive 以兼容旧代码路径（已关闭弹窗，但保留状态供外部使用）
                pendingInteractive.value = irEvent
              } catch (e) {
                console.warn('[interactive_request] 解析失败:', e)
              }
            } else if (pendingEventType === 'tool_call') {
              try {
                const event = upsertToolEvent(JSON.parse(data))

                if (event.status === 'pending') {
                  devLog('tool_call', '服务端要求人工确认，等待用户操作', {
                    exec_id: event.exec_id,
                    risk_level: event.risk_level,
                    auto_execute_mode: autoExecuteMode.value,
                  })
                }
              } catch (e) {
                console.warn('[tool_call] 解析/处理失败:', e)
              }
            } else if (pendingEventType === 'tool_result') {
              try {
                upsertToolEvent(JSON.parse(data))
              } catch (e) {
                console.warn('[tool_result] 解析/处理失败:', e)
              }
            } else if (pendingEventType === 'agent_exec_command') {
              // T-TOOL-04 + T-TOOL-18: Agent 命令执行请求（SSE → WebSocket → POST 结果）
              try {
                const event = JSON.parse(data)
                const { execId, command, reason, riskLevel, nodeIp, container, caseId, conversationId: convId, traceId, traceparent, toolCallId, outputFilters } = event
                const timeoutSeconds = Math.min(300, Math.max(1, Number(event.timeout) || 120))

                devLog('agent_exec_command', '收到执行请求', { execId, riskLevel, commandPreview: command.substring(0, 50) })

                // risk=3：直接拒绝（高危操作）
                if (riskLevel >= 3) {
                  devLog('agent_exec_command', '高危操作，直接拒绝', { execId })
                  // 展示拒绝消息气泡
                  messages.value.push({
                    id: `exec-reject-${Date.now()}`,
                    role: 'system',
                    content: `⚠️ 高危命令已自动拒绝：\n\`\`\`\n${command}\n\`\`\`\n`,
                    timestamp: new Date(),
                    metadata: { kind: 'exec_blocked', execId, command, reason },
                  })
                  postExecResult(convId, execId, '高危操作已自动阻止', -1, 'blocked', undefined, undefined, { traceId, traceparent, errorType: 'policy_blocked' }).catch((e) => {
                    console.warn('[agent_exec_command] postExecResult 失败:', e)
                  })
                  continue
                }

                // risk=1：低风险命令，直接执行（安全操作）
                if (riskLevel === 1) {
                  devLog('agent_exec_command', 'risk=1 命令自动执行', { execId, command })
                  // 检查 SSH 连接状态
                  if (sshConnectionState.value !== 'connected' || !sshWebSocket.value) {
                    devLog('agent_exec_command', 'SSH 未连接，无法执行', { execId })
                    postExecResult(convId, execId, 'SSH 未连接', -1, 'ssh_not_connected', undefined, undefined, { traceId, traceparent, errorType: 'ssh_not_connected' }).catch((e) => {
                      console.warn('[agent_exec_command] postExecResult 失败:', e)
                    })
                    continue
                  }
                  // 通过 terminal_bridge WebSocket 发送命令 (双通道：隔离执行)
                  execOutputFilters.set(execId, Array.isArray(outputFilters) ? outputFilters as ExecOutputFilter[] : [])
                  // 在发送前创建缓冲区，确保旧版 Bridge 只发送最终帧时也经过统一筛选和预算。
                  execBuffers.set(execId, createExecOutputBuffer())
                  const waitResult = waitForExecResult(execId, (timeoutSeconds + 5) * 1000)
                  const wsMsg = buildAgentExecProcessMessage(
                    caseId, execId, command, nodeIp, container, traceId, traceparent, convId, toolCallId,
                    timeoutSeconds, Array.isArray(outputFilters) ? outputFilters as OutputFilterSpec[] : undefined,
                  )
                  try {
                    sshWebSocket.value.send(wsMsg)
                  } catch (sendError) {
                    // 发送失败必须立即回传：否则后端空等到 blpop 超时，且工具卡片永久 running。
                    pendingExecCallbacks.delete(execId)
                    waitResult.catch(() => { }) // 兜底消费，避免未处理的 Promise 拒绝
                    const message = sendError instanceof Error ? sendError.message : String(sendError)
                    devLog('agent_exec_command', '命令发送失败', { execId, error: message })
                    postExecResult(convId, execId, message, -1, 'send_failed', undefined, message,
                      { traceId, traceparent, errorType: 'ws_send_failed' }).catch((e) => {
                        console.warn('[agent_exec_command] postExecResult 失败:', e)
                      })
                    continue
                  }
                  devLog('agent_exec_command', '命令已发送到 Bridge', { execId, nodeIp, container })
                  // Bridge 是权威超时源；浏览器额外预留 5 秒供结果传输与调度。
                  waitResult
                    .then((result) => {
                      devLog('agent_exec_command', '执行完成', { execId, exitCode: result.exitCode })
                      return postExecResult(convId, execId, result.output, result.exitCode, undefined, result.stdout, result.stderr, result)
                    })
                    .catch((error: unknown) => {
                      // 语义化失败原因：区分未连接 / 等待超时，避免云端只看到 -1
                      const failureType = resolveExecFailureType(error)
                      const message = error instanceof Error ? error.message : '执行失败'
                      devLog('agent_exec_command', '执行失败', { execId, failureType })
                      return postExecResult(
                        convId, execId, message, -1,
                        failureType === 'wait_timeout' ? 'timeout' : failureType,
                        undefined, message,
                        { traceId, traceparent, timedOut: failureType === 'wait_timeout', errorType: failureType },
                      )
                    })
                  continue
                }

                // risk=2：中风险命令，展示确认卡片（气泡形式）
                const execConfirmMsgId = `exec-confirm-${execId ?? Date.now()}`
                messages.value.push({
                  id: execConfirmMsgId,
                  role: 'assistant',
                  content: '',
                  timestamp: new Date(),
                  metadata: {
                    kind: 'exec_confirm',
                    event: {
                      execId,
                      command,
                      reason,
                      riskLevel,
                      nodeIp,
                      caseId,
                      convId,
                      timestamp: Date.now(),
                    },
                  },
                })
                pendingExecConfirm.value = {
                  execId,
                  command,
                  reason,
                  riskLevel,
                  nodeIp: nodeIp ?? null,
                  caseId,
                  convId,
                  timestamp: Date.now(),
                  // 补充执行下发所需字段（修复 Q2026082095867）
                  container: container ?? null,
                  traceId: traceId ?? null,
                  traceparent: traceparent ?? null,
                  toolCallId: toolCallId ?? null,
                  timeoutSeconds: timeoutSeconds,
                  outputFilters: Array.isArray(outputFilters) ? outputFilters as OutputFilterSpec[] : [],
                }
                devLog('agent_exec_command', 'risk=2 等待用户确认', { execId, command, nodeIp })
              } catch (e) {
                console.warn('[agent_exec_command] 处理失败:', e)
              }
            } else if (pendingEventType === 'vm_console_capture') {
              // qkv_vm_console：基线/重截图制品就绪（近黑质量已知），更新结果卡。
              try {
                const event = JSON.parse(data)
                upsertVmConsoleCard({
                  captureId: event.captureId,
                  phase: 'captured',
                  nearBlack: Boolean(event.nearBlack),
                  sizeBytes: event.sizeBytes,
                })
              } catch (e) {
                console.warn('[vm_console_capture] 处理失败:', e)
              }
            } else if (pendingEventType === 'vm_console_observation') {
              // qkv_vm_console：视觉提取完成 → 完成态结果卡（状态/摘要/置信度/复核提示）。
              try {
                const event = JSON.parse(data)
                upsertVmConsoleCard({
                  captureId: event.captureId,
                  phase: 'completed',
                  observationStatus: event.observationStatus,
                  displayState: event.displayState,
                  summary: event.summary,
                  confidence: event.confidence,
                  needsHumanReview: Boolean(event.needsHumanReview),
                  artifactId: event.artifactId,
                  wakeExecuted: Boolean(event.wakeExecuted),
                  errorCode: event.errorCode,
                })
              } catch (e) {
                console.warn('[vm_console_observation] 处理失败:', e)
              }
            } else if (pendingEventType === 'effect_result') {
              // qkv_effect：效果验证三态判定结果卡（achieved/not_achieved/inconclusive）。
              try {
                const event = JSON.parse(data)
                upsertEffectResultCard({
                  verificationId: event.verificationId,
                  signalId: event.signalId,
                  verdict: event.verdict,
                  usage: event.usage,
                  checkCount: event.checkCount,
                  errorCode: event.errorCode,
                  progressState: event.progressState,
                  checkedAt: event.checkedAt,
                })
              } catch (e) {
                console.warn('[effect_result] 处理失败:', e)
              }
            } else if (pendingEventType === 'vm_console_op') {
              // qkv_vm_console：固定截图/唤醒操作请求（SSE → WebSocket → POST 元数据结果）。
              // 无自由文本命令；operation 仅 capture_baseline / wake_down_key。
              try {
                const event = JSON.parse(data)
                const { captureId, execId, operation, hostNodeId, vmId, nodeIp, caseId, conversationId: convId, traceId, traceparent, role, artifactPolicy, catalogRevision } = event
                const timeoutSeconds = Math.min(60, Math.max(1, Number(event.timeoutSeconds) || 60))
                devLog('vm_console_op', '收到固定操作请求', { captureId, execId, operation })

                // 展示采集状态提示（不得误称"正在执行只读命令"）
                messages.value.push({
                  id: `vm-console-${execId ?? Date.now()}`,
                  role: 'system',
                  content: operation === 'wake_down_key' ? '正在向虚拟机控制台发送唤醒按键…' : '正在采集控制台画面…',
                  timestamp: new Date(),
                  metadata: { kind: 'vm_console_progress', captureId, execId, operation },
                })

                if (sshConnectionState.value !== 'connected' || !sshWebSocket.value) {
                  devLog('vm_console_op', 'SSH 未连接，无法执行', { execId })
                  postVmConsoleResult(convId, { captureId, execId, operation, exitCode: -1, errorType: 'ssh_not_connected' }, traceparent).catch((e) => {
                    console.warn('[vm_console_op] postVmConsoleResult 失败:', e)
                  })
                  continue
                }

                const waitResult = waitForVmConsoleResult(execId, (timeoutSeconds + 30) * 1000)
                const wsMsg = buildVmConsoleOpMessage(caseId, captureId, execId, operation, hostNodeId, vmId, {
                  nodeIp,
                  timeoutSeconds,
                  role,
                  artifactPolicy,
                  catalogRevision,
                  traceId,
                  traceparent,
                  conversationId: convId,
                })
                try {
                  sshWebSocket.value.send(wsMsg)
                } catch (sendError) {
                  pendingVmConsoleCallbacks.delete(execId)
                  waitResult.catch(() => { })
                  devLog('vm_console_op', '固定操作发送失败', { execId, error: String(sendError) })
                  postVmConsoleResult(convId, { captureId, execId, operation, exitCode: -1, errorType: 'ws_send_failed' }, traceparent)
                    .catch((e) => console.warn('[vm_console_op] 结果回传失败:', e))
                  continue
                }
                devLog('vm_console_op', '固定操作已发送到 Bridge', { execId, operation })
                waitResult
                  .then((result) => postVmConsoleResult(convId, result, traceparent))
                  .catch((error: unknown) => {
                    // 语义化失败：区分未连接与等待超时，避免所有失败都归为 timeout
                    const failureType = resolveExecFailureType(error)
                    return postVmConsoleResult(convId, {
                      captureId, execId, operation, exitCode: -1,
                      errorType: failureType === 'wait_timeout' ? 'browser_wait_timeout' : failureType,
                      timedOut: failureType === 'wait_timeout',
                    }, traceparent)
                  })
                  .catch((e) => console.warn('[vm_console_op] 结果回传失败:', e))
              } catch (e) {
                console.warn('[vm_console_op] 处理失败:', e)
              }
            } else {
              try {
                const parsed = JSON.parse(data)
                messages.value[idx].content += parsed.content || ''
              } catch (e) {
                // Fallback for unformatted raw data (backward compatibility)
                messages.value[idx].content += data
              }
            }
            pendingEventType = 'message'
          } else if (line === '') {
            pendingEventType = 'message'
          } else if (line.startsWith(':')) {
            // SSE 注释行（心跳保活等）：前端解析器显式忽略，不进入业务事件、不污染 content
            continue
          }
        }
      }
    } catch (e: any) {
      const idx = getAiMsgIndex()
      // 网络错误（连接中断 / 代理掐断）与业务错误区分：网络错误给出可重试提示
      const isNetworkError = /(network|failed to fetch|aborterror|networkerror)/i.test(e?.message || '')
      if (isNetworkError) {
        sseNetworkError.value = { message: e?.message || 'network error' }
        if (idx !== -1 && !messages.value[idx].content) {
          messages.value[idx].content = '[AI 响应失败: 诊断连接中断（网络错误），可点击底部提示重试]'
        }
      } else if (idx !== -1 && !messages.value[idx].content) {
        messages.value[idx].content = `[AI 响应失败: ${e.message}]`
      }
    } finally {
      // SSE 中断或上游异常时，未收到终态的工具卡片必须显式收敛，避免永久显示运行中。
      for (const message of messages.value) {
        const metadata = message.metadata as any
        const event = metadata?.kind === 'tool_call' ? metadata.event : null
        if (event?.status === 'running') {
          metadata.event = {
            ...event,
            status: 'failed',
            error: event.error || '执行流已结束，但未收到对应的执行结果；请重新发起诊断。',
          }
          // 结果缺失即提示补采本地日志：自动回采可能未覆盖桥侧证据
          markDiagnosticIncomplete('tool_result_missing')
        }
      }
      const idx = getAiMsgIndex()
      if (idx !== -1) {
        // 【方案A修复】先等 Vue 刷完流式阶段最后一帧 DOM（含 content 更新），
        // 再设 isStreaming: false，保证阶段3的 contentSegments 能在稳定 content 上求值。
        // 消除"实时输出停留在阶段2、刷新后才呈现阶段3"的竞态窗口。
        await nextTick()
        messages.value[idx] = { ...messages.value[idx], isStreaming: false }
      }
      // 将「AI 报告气泡」移到消息列表末尾：流式期间诊断步骤（tool_call /
      // interactive_request / agent_exec_command 等）被 push 到它之后，导致报告
      // 气泡（最先创建、报告文本最后才写入）视觉上压在诊断卡片之上，呈现
      // "先报告后诊断"。移到末尾后顺序变为：诊断步骤 → 工具执行 → 最终报告（含 KBD 链接），
      // 符合"先诊断、匹配信号后再提示 KBD 链接"的预期。
      const reportIdx = getAiMsgIndex()
      if (reportIdx !== -1 && reportIdx < messages.value.length - 1) {
        const [reportMsg] = messages.value.splice(reportIdx, 1)
        messages.value.push(reportMsg)
      }
      isStreaming.value = false
      // 必须在 isStreaming 复位之后再重连：resumeOpsAgentStream 有防重入检查，
      // 提前调用会被自己挡回去，用户就会停在半句话上。
      if (serverRestartDuringStream) {
        serverRestartDuringStream = false
        // 与续写流同样留 2s：编排层把 Service 指向新副本需要时间，
        // 立刻重连大概率又命中正在退出的 Pod。
        window.setTimeout(() => {
          void resumeOpsAgentStream()
        }, 2000)
      }
    }
  }

  /**
   * 用户确认 risk=2 命令后，通过 terminal_bridge 执行命令。
   *
   * 修复 Q2026082095867：handleExecConfirmApprove 原为 TODO 空实现，
   * 用户点击"确认执行"后命令从未发送到 bridge，导致 blpop 超时触发 QFK_TERMINAL_FAILURE。
   * 本函数对齐 risk=1 自动执行路径（chat.ts L948-L979），补全缺失的执行下发逻辑。
   *
   * @param execId 要确认执行的命令 ID
   */
  async function confirmAgentExec(execId: string): Promise<void> {
    const pending = pendingExecConfirm.value
    if (!pending || pending.execId !== execId) return

    // 清空确认状态（防止重复提交）
    pendingExecConfirm.value = null

    // 检查 SSH 连接状态
    if (sshConnectionState.value !== 'connected' || !sshWebSocket.value) {
      devLog('confirmAgentExec', 'SSH 未连接，无法执行', { execId })
      postExecResult(
        pending.convId, execId, 'SSH 未连接', -1, 'ssh_not_connected',
        undefined, undefined, { errorType: 'ssh_not_connected' },
      ).catch((e) => console.warn('[confirmAgentExec] postExecResult 失败:', e))
      resumeOpsAgentStream()
      return
    }

    // 准备输出过滤器和缓冲区（与 risk=1 路径对齐）
    execOutputFilters.set(execId, pending.outputFilters ?? [])
    execBuffers.set(execId, createExecOutputBuffer())

    // 等待 bridge 执行结果（bridge 超时 + 5 秒宽限）
    const waitResult = waitForExecResult(execId, (pending.timeoutSeconds + 5) * 1000)

    // 通过 terminal_bridge WebSocket 发送命令（隔离执行通道 ssh_exec_process）
    const wsMsg = buildAgentExecProcessMessage(
      pending.caseId,
      execId,
      pending.command,
      pending.nodeIp,
      pending.container,
      pending.traceId,
      pending.traceparent,
      pending.convId,
      pending.toolCallId,
      pending.timeoutSeconds,
      pending.outputFilters,
    )
    try {
      sshWebSocket.value.send(wsMsg)
    } catch (sendError) {
      // 发送失败立即回传，避免后端空等 blpop 超时、卡片永久 running
      pendingExecCallbacks.delete(execId)
      waitResult.catch(() => { })
      const message = sendError instanceof Error ? sendError.message : String(sendError)
      devLog('confirmAgentExec', '命令发送失败', { execId, error: message })
      await postExecResult(
        pending.convId, execId, message, -1, 'send_failed',
        undefined, message, { errorType: 'ws_send_failed' },
      )
      resumeOpsAgentStream()
      return
    }
    devLog('confirmAgentExec', '命令已发送到 Bridge', { execId, nodeIp: pending.nodeIp, container: pending.container })

    // 结果回传与流程继续
    await waitResult
      .then((result) => {
        devLog('confirmAgentExec', '执行完成', { execId, exitCode: result.exitCode })
        return postExecResult(
          pending.convId, execId, result.output, result.exitCode,
          undefined, result.stdout, result.stderr, result,
        )
      })
      .catch((error: unknown) => {
        // 语义化失败原因：区分未连接 / 等待超时，避免所有失败都归为 timeout
        const failureType = resolveExecFailureType(error)
        const message = error instanceof Error ? error.message : '执行失败'
        devLog('confirmAgentExec', '执行失败', { execId, failureType })
        return postExecResult(
          pending.convId, execId, message, -1,
          failureType === 'wait_timeout' ? 'timeout' : failureType,
          undefined, message,
          { timedOut: failureType === 'wait_timeout', errorType: failureType },
        )
      })
      .finally(() => resumeOpsAgentStream())
  }

  /**
   * 重新消费 ops-agent 续写事件流（不提交新 prompt）。
   *
   * 适用场景：
   * 1. 用户提交 interactive_response 后立即调用，接收 ops-agent 的续写内容
   * 2. 页面刷新后检测到 interactive_response 是最后一条用户消息且无后续 AI 回复时自动调用
   *
   * 若 ops-agent 中 active_prompt=False 或 session 不存在，后端立即返回 [DONE]，不挂起。
   */
  // 发布收盘后的续写重连次数：多副本轮转时可能连续命中正在退出的 Pod，
  // 限 2 次是为了避免无限重连；正常情况第 1 次就会落到新副本并跑完。
  let resumeRestartRetries = 0

  async function resumeOpsAgentStream(): Promise<void> {
    if (!conversationId.value) return
    // 防重入：isStreaming=true 时说明已有流在运行（场景A/B同时触发时去重）
    if (isStreaming.value) return

    isStreaming.value = true
    const aiMsgId = `ai-resume-${Date.now()}`
    messages.value.push({
      id: aiMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      isStreaming: true,
    })

    const getAiMsgIndex = () => messages.value.findIndex((m) => m.id === aiMsgId)

    // 续写流里再次遇到发布收盘：不能把 running 的工具调用标成 failed（那是误报），
    // 也不能立刻递归重连（多副本轮转时可能连续命中），退避后再接一次。
    // 必须声明在 try 之外：finally 里要读它，放 try 内是块级作用域，运行到 finally 直接 ReferenceError。
    let serverRestartDuringResume = false

    try {
      const response = await fetch(`/api/conversations/${conversationId.value}/resume-stream`, {
        headers: { 'X-Client-ID': clientId },
      })
      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}`)
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let pendingEventType = 'message'

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (line.startsWith('event: ')) {
            pendingEventType = line.slice(7).trim()
          } else if (line.startsWith('data: ')) {
            const data = line.slice(6)
            if (data === '[DONE]') {
              pendingEventType = 'message'
              // 正常跑完说明已落到健康副本，重置退避计数。
              resumeRestartRetries = 0
              continue
            }
            if (pendingEventType === 'server_restart') {
              // 服务端滚动发布：本段内容已由服务端落库，标记后由 finally 退避重连。
              serverRestartDuringResume = true
              pendingEventType = 'message'
              continue
            }
            if (pendingEventType === 'interactive_request') {
              try {
                const event = JSON.parse(data)
                const irEvent = {
                  requestId: event.requestId,
                  acpSessionId: event.acpSessionId,
                  kind: event.kind,
                  title: event.title ?? '',
                  prompt: event.prompt ?? '',
                  options: event.options ?? [],
                  customInput: event.customInput ?? true,
                  metadata: event.metadata ?? {},
                  execId: event.execId,
                  inputHash: event.inputHash,
                  expiresAt: event.expiresAt,
                }
                const irMsgId = `ir-${event.requestId ?? Date.now()}`
                messages.value.push({
                  id: irMsgId,
                  role: 'assistant',
                  content: event.prompt ?? event.title ?? '',
                  timestamp: new Date(),
                  metadata: { kind: 'interactive_request', event: irEvent },
                })
                pendingInteractive.value = irEvent as any
              } catch (e) {
                console.warn('[resumeOpsAgentStream] interactive_request 解析失败:', e)
              }
            } else if (pendingEventType === 'tool_call' || pendingEventType === 'tool_result') {
              try {
                upsertToolEvent(JSON.parse(data))
              } catch (e) {
                console.warn(`[resumeOpsAgentStream] ${pendingEventType} 解析失败:`, e)
              }
            } else if (pendingEventType === 'stage_change') {
              try {
                const event = JSON.parse(data)
                diagnosticStage.value = event.to ?? diagnosticStage.value
              } catch { }
            } else {
              try {
                const parsed = JSON.parse(data)
                const idx2 = getAiMsgIndex()
                if (idx2 !== -1) {
                  messages.value[idx2].content += parsed.content || ''
                }
              } catch { }
            }
            pendingEventType = 'message'
          } else if (line === '') {
            pendingEventType = 'message'
          } else if (line.startsWith(':')) {
            // SSE 注释行（心跳保活等）：前端解析器显式忽略，不进入业务事件、不污染 content
            continue
          }
        }
      }
    } catch (e: any) {
      console.warn('[resumeOpsAgentStream] 连接失败:', e)
    } finally {
      // 发布收盘时上游其实还活着，只是换了 Pod；此时把 running 标 failed 是误报，
      // 会让用户看到"执行流已结束"而实际任务仍在继续。
      if (!serverRestartDuringResume) {
        for (const message of messages.value) {
          const metadata = message.metadata as any
          const event = metadata?.kind === 'tool_call' ? metadata.event : null
          if (event?.status === 'running') {
            metadata.event = {
              ...event,
              status: 'failed',
              error: event.error || '执行流已结束，但未收到对应的执行结果；请重新发起诊断。',
            }
            // 结果缺失即提示补采本地日志：自动回采可能未覆盖桥侧证据
            markDiagnosticIncomplete('tool_result_missing')
          }
        }
      }
      const idx = getAiMsgIndex()
      if (idx !== -1) {
        await nextTick()
        // 若续写内容为空（ops-agent 未活跃），移除空占位气泡
        if (!messages.value[idx].content) {
          messages.value.splice(idx, 1)
        } else {
          messages.value[idx] = { ...messages.value[idx], isStreaming: false }
        }
      }
      isStreaming.value = false
      if (serverRestartDuringResume && resumeRestartRetries < 2) {
        resumeRestartRetries += 1
        // 留出编排层把 Service 指向新副本的时间；太急会连续命中同一个正在退出的 Pod。
        window.setTimeout(() => {
          void resumeOpsAgentStream()
        }, 2000)
      }
    }
  }

  async function handleCloseCase() {
    if (!currentCase.value) {
      addSystemMessage('当前没有活跃的工单。')
      return
    }
    try {
      const res = await caseApi.close(currentCase.value.case_id, { close_reason: 'user_command' })
      currentCase.value = res.data
      // 面板绑定随工单关闭失效（App 侧 v-if 会卸载抽屉）；人工指定的值保留，
      // 以便用户主动对已结单工单补采日志。
      logCollectCaseId.value = null
      addSystemMessage(`工单 ${res.data.case_id} 已关闭。发送新消息开启新工单。`)
      conversationId.value = null
      // 重置诊断阶段 + 清除交互卡片
      diagnosticStage.value = 'S0'
      pendingInteractive.value = null
    } catch (e: any) {
      addSystemMessage(`关闭工单失败: ${e.response?.data?.detail || e.message}`)
    }
  }

  function startNewConversation() {
    currentCase.value = null
    conversationId.value = null
    messages.value = []
    diagnosticStage.value = 'S0'
    pendingInteractive.value = null
    addSystemMessage('请描述您遇到的新问题，我会帮您创建工单。')
  }

  async function openHistoryDrawer() {
    // 左侧互斥：历史工单与日志收集不能同时占用左栏
    logCollectVisible.value = false
    // 覆盖态再与右侧终端互斥
    enforceOverlayExclusive('left')
    leftPanelTab.value = 'history'
    showHistoryDrawer.value = true
    try {
      const res = await caseApi.listByClient(clientId)
      existingCases.value = res.data
    } catch (e) {
      console.error('加载历史工单列表失败', e)
    }
  }

  function closeHistoryDrawer() {
    showHistoryDrawer.value = false
    historyMessages.value = []
    historyCase.value = null
  }

  async function loadHistoryMessages(caseItem: CaseResponse) {
    historyCase.value = caseItem
    historyLoading.value = true
    historyMessages.value = []
    try {
      const convRes = await apiClient.get(`/conversations/case/${caseItem.case_id}`)
      const conversations = convRes.data as any[]
      if (conversations.length > 0) {
        const conv = conversations[0]
        const msgRes = await conversationApi.getMessages(conv.conversation_id)
        const history: MessageResponse[] = msgRes.data
        historyMessages.value = history.map((m) => ({
          id: m.message_id,
          role: m.role as ChatMessage['role'],
          content: m.content,
          timestamp: new Date(m.created_at),
          metadata: (m as any).metadata ?? undefined,
        }))
      }
      if (historyMessages.value.length === 0) {
        historyMessages.value = [{
          id: 'sys-empty',
          role: 'system',
          content: '该工单没有对话记录。',
          timestamp: new Date(),
        }]
      }
    } catch (e) {
      console.error('加载历史消息失败', e)
      historyMessages.value = [{
        id: 'sys-error',
        role: 'system',
        content: '加载对话记录失败，请稍后重试。',
        timestamp: new Date(),
      }]
    } finally {
      historyLoading.value = false
    }
  }

  async function switchToCase(caseItem: CaseResponse) {
    closeHistoryDrawer()
    if (!['closed', 'cancelled'].includes(caseItem.status)) {
      currentCase.value = caseItem
      conversationId.value = null
      messages.value = []
      pendingInteractive.value = null  // 切换工单时清除旧交互卡片
      environmentContext.value = null  // 先清空，避免展示旧工单的环境数据

      // 从工单数据恢复助手选择
      _restoreAssistantFromCase(caseItem)

      await loadConversationHistory(caseItem.case_id)
      // 切换工单时同步加载对应环境数据（fire-and-forget）
      collectEnvironmentData(caseItem.case_id).catch(() => { })
      // 切换到此工单 = 继续排障：同样先过 bridge + SSH 门禁（不 await，先呈现历史）
      void requireTroubleshootReady(caseItem.case_id, 'switch')
    }
  }

  function addUserMessage(content: string, metadata?: any) {
    messages.value.push({
      id: `user-${Date.now()}`,
      role: 'user',
      content,
      timestamp: new Date(),
      metadata,
    })
  }

  function addSystemMessage(content: string) {
    messages.value.push({
      id: `sys-${Date.now()}`,
      role: 'system',
      content,
      timestamp: new Date(),
    })
  }

  /** 发送命令到终端（CommandBlock 手动模式调用，仅填充输入框） */
  function sendCommandToTerminal(command: string) {
    terminalInputCommand.value = command
    // 命令要送进终端输入框：右栏若停在文件下载页，必须先切回终端页，否则用户看不到命令
    openRightPanel('terminal')
  }

  function clearTerminalInput() {
    terminalInputCommand.value = ''
  }

  /**
   * 设置自动执行模式并持久化（选择前 3 项时切回模式一）
   */
  function setAutoExecuteMode(mode: 'off' | 'safe-only' | 'aggressive') {
    autoExecuteMode.value = mode
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AUTO_EXEC_MODE_KEY, mode)
    }
    if (terminalMode.value !== 'agent') {
      terminalMode.value = 'agent'
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(TERMINAL_MODE_KEY, 'agent')
      }
    }
    devLog('AUTO-EXEC', `模式切换为 ${mode}`)
  }

  /**
   * 设置终端界面模式并持久化。
   * 切入模式二（interactive）时强制暂停 Agent 自动执行（置为 off），避免人机并发操作远端节点。
   */
  function setTerminalMode(mode: 'agent' | 'interactive') {
    terminalMode.value = mode
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TERMINAL_MODE_KEY, mode)
    }
    if (mode === 'interactive' && autoExecuteMode.value !== 'off') {
      autoExecuteMode.value = 'off'
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AUTO_EXEC_MODE_KEY, 'off')
      }
    }
    devLog('TERMINAL-MODE', `终端模式切换为 ${mode}`)
  }

  /**
   * 顶部模式下拉框统一入口：
   * - off / safe-only / aggressive → 模式一（配合排障 Agent）
   * - interactive → 模式二（实时交互终端，自动暂停 Agent 自动执行）
   */
  function setTerminalHeaderMode(mode: 'off' | 'safe-only' | 'aggressive' | 'interactive') {
    if (mode === 'interactive') {
      setTerminalMode('interactive')
      return
    }
    setAutoExecuteMode(mode)
  }

  // 终端输出回填到助手输入框
  function setAssistantDraftText(text: string) {
    assistantDraftText.value = text
  }

  /** 提交高风险操作确认结果（由 ConfirmDialog 调用） */
  async function handleConfirmResult(authorized: boolean) {
    if (!pendingConfirm.value || !conversationId.value) {
      pendingConfirm.value = null
      return
    }
    // T1-2：旧实现误用 `/confirm` 路由（后端不存在）且未回传 exec_id/input_hash，
    // 导致 ConfirmDialog 弹窗确认完全无效。改为命中 `interactive-response` 并附带
    // request_id=exec_id + input_hash，与 MessageBubble 的工具卡片确认路径保持一致。
    const { exec_id, input_hash } = pendingConfirm.value
    if (!exec_id) {
      console.warn('提交确认失败：缺少 exec_id，无法定位 ReAct 待确认事务')
      pendingConfirm.value = null
      return
    }
    try {
      await fetch(`/api/conversations/${conversationId.value}/interactive-response`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-ID': clientId,
        },
        body: JSON.stringify({
          kind: 'tool_confirm',
          request_id: exec_id,
          acp_session_id: conversationId.value,
          outcome: {
            confirmed: authorized,
            authorized_by: clientId,
            input_hash,
          },
          metadata: { input_hash },
        }),
      })
    } catch (e) {
      console.warn('提交确认结果失败:', e)
    } finally {
      pendingConfirm.value = null
    }
  }

  function clearAssistantDraftText() {
    assistantDraftText.value = ''
  }

  /**
   * 打开右栏并落到指定页签。
   *
   * 右栏只有一块位置：SSH 终端与文件下载互斥，否则两块内容会挤在同一条边上。
   */
  function openRightPanel(tab: 'terminal' | 'sftp'): void {
    enforceOverlayExclusive('right')
    rightPanelTab.value = tab
    showTerminalSidebar.value = true
  }

  /**
   * 点击「SSH 终端」按钮的入口。
   *
   * SSH 会话是独立能力，终端 / 文件下载 / 日志收集 / Agent 排障共用同一条会话，
   * 因此这里只做「登录门禁」：
   * - 已连接 → 零探测直接展示终端（与排障门禁口径一致）；
   * - 未连接 → 检测 Bridge；可用则打开统一登录弹框（terminal-only），
   *   成功后再落到终端页签；
   * - Bridge 不可用 → 复用既有下载提示弹窗。
   *
   * 历史行为（无工单时先弹「创建工单」）已废弃：把建单当成 SSH 的前置条件，
   * 会让只想登进终端看一眼的用户被迫走完整建单流程。
   */
  async function checkAndOpenTerminal() {
    if (sshConnectionState.value === 'connected') {
      // 已连接不需要挂起意图：openTerminalSidebar 的缺省页签就是终端，
      // 这里写 terminal 只会给后续任意一次登录留下一个永不被消费的残留值。
      pendingRightPanelTab.value = null
      bridgeStatus.value = 'running'
      openRightPanel('terminal')
      return
    }

    bridgeStatus.value = 'checking'
    const status = await checkBridgeBeforeOpen()
    bridgeStatus.value = status === 'running' ? 'running' : 'not_running'

    // 先展开右栏再弹登录框：用户取消登录后仍能看到终端面板与「连接 SSH」重试入口，
    // 而不是点了顶栏按钮却什么都没留下。
    pendingRightPanelTab.value = 'terminal'
    openRightPanel('terminal')
    // Bridge 不可用也走同一个登录框：框内 bridge-guide 视图自带「下载」与
    // 「已运行，点击刷新」，与文件下载 / 日志收集 / 面板内登录完全同构。
    // （旧实现单独弹一个只有「下载并打开」的弹窗，四个入口两套文案、两套行为。）
    sshConnectDialogBridgeStatus.value = status
    openSshFlowDialog(
      currentCase.value?.case_id ?? logCollectCaseId.value ?? null,
      'terminal-only',
    )
  }

  /**
   * 登录成功后打开右栏。
   *
   * 页签取"挂起意图"，缺省为终端：统一的登录回调（SshConnectSection）只知道
   * 「连接成功」，不知道用户是从终端还是文件下载进来的，写死 terminal 会让
   * 点文件下载的人被丢回终端页。
   */
  function openTerminalSidebar() {
    const tab = pendingRightPanelTab.value ?? 'terminal'
    pendingRightPanelTab.value = null
    openRightPanel(tab)
  }

  /**
   * 打开「文件下载」页签。
   *
   * 文件下载复用 SSH 会话（bridge 侧是同一个 *ssh.Client），未登录时什么也做不了。
   * 门禁不复用 TerminalPanel 的三态按钮，而是直接走统一登录弹框——登录表单、
   * bridge 引导、错误处理都只有一份实现（SshConnectSection），不重复造轮子。
   * 登录成功后登录回调消费 pendingRightPanelTab，自动落到文件下载页。
   */
  async function openSftpPanel(): Promise<void> {
    if (sshConnectionState.value !== 'connected') {
      pendingRightPanelTab.value = 'sftp'
      bridgeStatus.value = 'checking'
      const status = await checkBridgeBeforeOpen()
      bridgeStatus.value = status === 'running' ? 'running' : 'not_running'
      sshConnectDialogBridgeStatus.value = status
      openSshFlowDialog(
        currentCase.value?.case_id ?? logCollectCaseId.value ?? null,
        'terminal-only',
      )
      return
    }
    pendingRightPanelTab.value = null
    openRightPanel('sftp')
  }

  function closeTerminalSidebar() {
    showTerminalSidebar.value = false
  }

  // === 统一 SSH 连接弹框状态 ===
  /** 弹框是否可见 */
  const sshFlowDialogVisible = ref(false)
  /** 关联的工单 ID（terminal-only 模式下可能为 null） */
  const sshFlowDialogCaseId = ref<string | null>(null)
  /**
   * 弹框模式：
   * - create-case ：新建工单流程中的 SSH 采集环境（取消即转离线诊断）
   * - terminal-only：右侧终端/文件下载的「连接 SSH」
   * - log-collect ：日志收集面板的「连接 SSH」——同样只建会话，
   *   但用户下一步是采集而不是看终端，因此成功后不打开右侧终端（见 SshConnectDialog）
   */
  const sshFlowDialogMode = ref<'create-case' | 'terminal-only' | 'log-collect'>('terminal-only')
  /** 创建工单时选择的助手类型（供弹框用于 completeCaseCreationFlow） */
  const sshFlowDialogAssistantType = ref<string | undefined>(undefined)

  /** 打开统一 SSH 弹框 */
  function openSshFlowDialog(
    caseId: string | null,
    mode: 'create-case' | 'terminal-only' | 'log-collect',
    assistantType?: string,
  ) {
    devLog('SSH-FLOW-DIALOG', '打开弹框', { caseId, mode, assistantType })
    // 同一时刻只允许一个模态：创建工单弹框若还开着（例如用户先发消息再点 SSH 终端），
    // 必须先收起，否则两个弹框叠加，后开的登录框会被前一个的遮罩/层级干扰。
    showCaseTemplate.value = false
    sshFlowDialogCaseId.value = caseId
    sshFlowDialogMode.value = mode
    sshFlowDialogAssistantType.value = assistantType
    sshFlowDialogVisible.value = true
  }

  /** 关闭统一 SSH 弹框（create-case 模式下进入离线诊断） */
  function closeSshFlowDialog() {
    const caseId = sshFlowDialogCaseId.value
    const mode = sshFlowDialogMode.value

    sshFlowDialogVisible.value = false
    // 取消登录即放弃"登录后落到文件下载页"的意图：留着会让下一次任意登录都跳页面
    pendingRightPanelTab.value = null

    // create-case 模式下用户取消 SSH，不得把待发送内容转交 Agent，直接进入离线诊断。
    if (mode === 'create-case' && caseId && currentCase.value?.case_id === caseId) {
      devLog('SSH-FLOW-DIALOG', '用户取消 SSH，进入离线诊断', { caseId })
      completeOfflineCaseCreation(currentCase.value)
      navigateToOfflineDiagnosis(caseId)
    }
  }

  /**
   * 完成无 SSH 工单创建并切换到离线诊断。
   * 该路径只建立工单上下文，不创建 Conversation（对话）或向 Agent（智能体）发送首条消息。
   */
  function completeOfflineCaseCreation(caseItem: CaseResponse) {
    currentCase.value = caseItem
    conversationId.value = null
    showCaseTemplate.value = false
    sshFlowDialogVisible.value = false
    isLoading.value = false
    pendingUserMessage.value = ''
  }

  /**
   * 创建工单并打开 SSH 连接弹框（CaseCreateDialog 调用）
   * 执行步骤：创建工单 → 确认工单 → 打开 SshConnectDialog（携带 caseId）
   */
  async function createCaseAndOpenSsh(params: {
    title: string
    description: string
    assistantType?: string
  }) {
    devLog('createCaseAndOpenSsh', '创建工单', params)
    showCaseTemplate.value = false

    try {
      const res = await caseApi.create({
        client_id: clientId,
        title: params.title,
        description: params.description,
        assistant_type: params.assistantType || selectedAssistant.value || undefined,
      })
      currentCase.value = res.data
      const caseId = res.data.case_id
      devLog('createCaseAndOpenSsh', '工单创建成功', { caseId })

      openSshFlowDialog(caseId, 'create-case', params.assistantType)
    } catch (e: any) {
      const detail = e.response?.data?.detail || e.message
      console.error('[createCaseAndOpenSsh] 创建工单失败', detail)
      throw e
    }
  }



  /** 认证超时定时器 */
  let sshAuthTimer: number | null = null
  const SSH_AUTH_TIMEOUT = 15000
  /** SSH 连接稳定判定窗口：避免远端 Shell 启动后立即退出时误报成功 */
  const SSH_STABILITY_DELAY = 800

  /** 清除认证超时定时器 */
  function clearSshAuthTimer() {
    if (sshAuthTimer !== null) {
      window.clearTimeout(sshAuthTimer)
      sshAuthTimer = null
    }
  }

  /**
   * 为当前 SSH 会话申请「桥日志直传」令牌，并通过 WS 下发给 bridge。
   *
   * 为什么需要：自动回采链是 bridge → WS → 浏览器 → 后端，页面一关/一断，
   * 桥侧日志就永久丢失（2026-10-27 现场最关键的一条就是这样丢的）。
   * bridge 拿到只写日志的短期令牌后自行上报，不再依赖本页面是否在线。
   *
   * 失败必须静默降级：旧平台没有该接口、或客户机访问不到平台时，
   * 保持原有的浏览器回采链路，不能因为"增强通道"失败而影响 SSH 本身。
   */
  async function issueBridgeLogToken(socket: WebSocket, caseId: string) {
    if (!caseId) return
    try {
      const res = await apiClient.post('/bridge-logs/token', {
        case_id: caseId,
        bridge_instance_id: bridgeInstanceId.value || undefined,
      })
      const data = (res as { data?: Record<string, unknown> })?.data || {}
      const token = String(data.token || '')
      const uploadPath = String(data.upload_path || '')
      if (!token || !uploadPath) return
      const endpoint = new URL(uploadPath, window.location.origin).toString()
      socket.send(JSON.stringify({ type: 'bridge_log_token', case_id: caseId, token, endpoint }))
      devLog('SSH', '已下发日志直传令牌', { endpoint })
    } catch (error) {
      devLog('SSH', '日志直传令牌申请失败，保持浏览器回采', { error: String(error) })
    }
  }

  /** 清理 SSH WebSocket */
  function cleanupSshWebSocket() {
    clearSshAuthTimer()
    // 会话断开就清空目录快照：否则重连到另一台主机时，面板会先展示上一台的目录，
    // 用户误点下载就会把路径发到新主机上去。
    resetSftpState()
    if (sshWebSocket.value) {
      sshWebSocket.value.onopen = null
      sshWebSocket.value.onmessage = null
      sshWebSocket.value.onerror = null
      sshWebSocket.value.onclose = null
      sshWebSocket.value.close()
      sshWebSocket.value = null
    }
  }

  /** 全局 SSH 连接方法 */
  function connectSSH(config: {
    host: string
    port: number
    username: string
    authType: 'password' | 'key'
    password?: string
    privateKey?: string
    passphrase?: string
    caseId: string
  }): Promise<void> {
    devLog('SSH', '开始连接', {
      host: config.host,
      port: config.port,
      username: config.username,
      caseId: config.caseId,
      timestamp: new Date().toISOString()
    })

    return new Promise((resolve, reject) => {
      let settled = false
      let stabilityTimer: number | null = null
      let socket: WebSocket

      function clearStabilityTimer() {
        if (stabilityTimer !== null) {
          window.clearTimeout(stabilityTimer)
          stabilityTimer = null
        }
      }

      function failConnect(error: Error, state: 'error' | 'disconnected' = 'error') {
        // 登录失败即放弃"登录后落到文件下载页"的意图，否则下次任意登录都会跳页面
        pendingRightPanelTab.value = null
        if (settled) {
          sshConnectionState.value = state
          cleanupSshWebSocket()
          return
        }
        settled = true
        clearStabilityTimer()
        sshConnectionState.value = state
        cleanupSshWebSocket()
        reject(error)
      }

      function markConnected() {
        const isOpen = socket.readyState === 1 || (typeof WebSocket !== 'undefined' && socket.readyState === WebSocket.OPEN)
        if (settled || !sshWebSocket.value || !isOpen) return
        settled = true
        clearStabilityTimer()
        sshConnectionState.value = 'connected'
        resolve()
        checkAndSyncAcli().catch(() => {})
        // 连接稳定后再申请直传令牌：避免"连上就断"的抖动期反复换取；
        // 失败不影响 SSH（catch 已在函数内消化，降级为浏览器回采）。
        void issueBridgeLogToken(socket, config.caseId)
      }

      // 清理旧连接
      cleanupSshWebSocket()
      sshOutputBuffer.value = ''
      sshErrorMessage.value = ''
      sshConnectionState.value = 'connecting'
      sshCurrentConfig.value = {
        host: config.host,
        port: config.port,
        username: config.username,
        authType: config.authType,
        caseId: config.caseId,
      }
      // 同步留一份含凭据的内存副本：只有真正发起连接时才覆盖，
      // 失败的重试不会把"上一次可用的凭据"擦掉。
      sshLastCredential.value = { ...config }

      // 创建 WebSocket
      socket = createBridgeSocket()
        setupWebSocketResumeHandler(socket)  // 缺陷 6: 重连时自动发送 resume
      sshWebSocket.value = socket

      socket.onopen = () => {
        devLog('SSH', 'WebSocket 已打开，发送连接命令')
        clearSshAuthTimer()

        // 15 秒认证超时
        sshAuthTimer = window.setTimeout(() => {
          if (sshConnectionState.value === 'connecting') {
            devLog('SSH', 'ERROR: 认证超时')
            sshErrorMessage.value = 'SSH 认证超时（15秒）'
            failConnect(new Error('SSH 认证超时'))
          }
        }, SSH_AUTH_TIMEOUT)

        // 发送 SSH 连接命令
        socket.send(buildConnectMessage({
          host: config.host,
          port: config.port,
          username: config.username,
          auth_type: config.authType,
          password: config.password,
          private_key: config.privateKey,
          passphrase: config.passphrase,
          case_id: config.caseId,
          // 与日志收集的查找键对齐：bridge 用 caseID@nodeIP 存会话，
          // 不传 node_ip 时只能用 caseID，日志收集必然查不到（LC-ENV-006）。
          node_ip: config.host.trim(),
        }))
      }

      socket.onmessage = (e) => {
        let msg: TerminalWsMessage
        try {
          msg = JSON.parse(String(e.data || ''))
        } catch {
          console.warn('[SSH] 无法解析消息:', e.data)
          return
        }

        devLog('SSH', '收到消息', { type: msg.type })

        // WebSocket 保活心跳：收到 ping 立即回复 pong
        if (msg.type === 'ping') {
          const pongMsg = JSON.stringify({ type: 'pong', pong: msg.ping })
          socket.send(pongMsg)
          devLog('SSH', '收到 ping，已回复 pong', { ping: msg.ping })
          return
        }

        if (msg.type === 'bridge_hello') {
          // 握手首包的 detail 是桥实例号：申请日志直传令牌时用它绑定实例。
          if (msg.detail) bridgeInstanceId.value = String(msg.detail)
          // message 是桥的版本号（构建期 git describe）。老版本桥若不带该字段，
          // 这里会保持空串，比对逻辑据此判定"无从判断"而不是"版本不符"。
          if (msg.message) bridgeVersion.value = String(msg.message).trim()
          return
        }

        if (msg.case_id && msg.case_id !== config.caseId) {
          devLog('SSH', '消息 case_id 不匹配，忽略')
          return
        }

        if (msg.type === 'ssh_connected') {
          devLog('SSH', '远程会话已建立，等待稳定确认')
          lastSentPtySize = null
          clearSshAuthTimer()
          clearStabilityTimer()
          stabilityTimer = window.setTimeout(() => {
            markConnected()
          }, SSH_STABILITY_DELAY)
        } else if (msg.type === 'ssh_output' && msg.output) {
          sshOutputBuffer.value += msg.output
          if (sshConnectionState.value === 'connecting') {
            clearStabilityTimer()
            markConnected()
          }
          // 只要环境采集未独占通道，均以带递增序号的对象无损派发给终端（包含刚连上时的初始提示符）。
          if (sshCommandConsumer.value !== 'collection') {
            sshTerminalOutputChunk.value = { seq: ++sshOutputChunkSeq, data: msg.output }
          }
          // 保留历史字符串事件字段以兼容既有单测与外部监听
          if (sshCommandConsumer.value) {
            sshTerminalOutputEvent.value = msg.output
          }
        } else if (msg.type === 'ssh_input_rejected') {
          // 输入无法路由到会话：只提示，绝不能走 failConnect——
          // 否则 bridge 的一条拒绝回包会把已经连上的终端直接踢掉。
          devLog('SSH', 'ERROR: 输入被 bridge 拒绝', { message: msg.message })
          sshTerminalNotice.value = {
            text: msg.message || 'SSH 会话不存在，输入未送达远端（请重新连接终端）',
            at: Date.now(),
          }
        } else if (msg.type === 'ssh_error') {
          devLog('SSH', 'ERROR: 收到错误', { message: msg.message })
          clearSshAuthTimer()
          sshErrorMessage.value = msg.message || 'SSH 连接出错'
          failConnect(new Error(msg.message || 'SSH 连接出错'))
        } else if (msg.type === 'ssh_disconnected') {
          devLog('SSH', '连接断开')
          clearSshAuthTimer()
          if (sshConnectionState.value === 'connecting') {
            sshErrorMessage.value = msg.message || 'SSH 连接建立后立即断开，请检查远端 Shell 或 Bridge 日志'
            failConnect(new Error(sshErrorMessage.value))
          } else if (sshConnectionState.value === 'connected') {
            sshConnectionState.value = 'disconnected'
            cleanupSshWebSocket()
          }
        } else if (msg.type === 'exec_stdout' && msg.exec_id && msg.stdout) {
          appendExecOutput(msg.exec_id, 'stdout', msg.stdout)
        } else if (msg.type === 'exec_stderr' && msg.exec_id && msg.stderr) {
          appendExecOutput(msg.exec_id, 'stderr', msg.stderr)
        } else if (msg.type === 'bridge_log') {
          // terminal_bridge 结构化回采日志（OBS-TERMINAL-BRIDGE-001）
          forwardBridgeLog(msg as unknown as Record<string, unknown>)
        } else if (msg.type === 'exec_result') {
          // Agent 命令执行结果回调
          const parsed = parseAgentExecResult(msg)
          if (parsed) {
            const accumulated = execBuffers.get(parsed.execId)
            if (accumulated) {
              appendExecOutput(parsed.execId, 'stdout', '', true)
              appendExecOutput(parsed.execId, 'stderr', '', true)
              const completed = execBuffers.get(parsed.execId) || accumulated
              const filters = execOutputFilters.get(parsed.execId) || []
              finalizeExecOutput(completed, filters, parsed)
              execBuffers.delete(parsed.execId)
            }
            execOutputFilters.delete(parsed.execId)
            devLog('SSH', '收到 exec_result', { execId: parsed.execId, exitCode: parsed.exitCode })
            const callback = pendingExecCallbacks.get(parsed.execId)
            if (callback) {
              clearTimeout(callback.timeoutId)
              pendingExecCallbacks.delete(parsed.execId)
              callback.resolve(parsed)
            }
          }
        } else if (msg.type === 'vm_console_result') {
          // qkv_vm_console 固定操作元数据结果（不含图片字节）
          const raw = msg as unknown as Record<string, unknown>
          const vmResult: VmConsoleResult = {
            captureId: String(raw.capture_id || ''),
            execId: String(raw.exec_id || ''),
            operation: String(raw.operation || ''),
            exitCode: typeof raw.exit_code === 'number' ? raw.exit_code : undefined,
            sha256: typeof raw.sha256 === 'string' ? raw.sha256 : undefined,
            sizeBytes: typeof raw.size_bytes === 'number' ? raw.size_bytes : undefined,
            uploadStatus: typeof raw.upload_status === 'string' ? raw.upload_status : undefined,
            errorType: typeof raw.error_type === 'string' ? raw.error_type : undefined,
            durationMs: typeof raw.duration_ms === 'number' ? raw.duration_ms : undefined,
            timedOut: Boolean(raw.timed_out),
            traceId: typeof raw.trace_id === 'string' ? raw.trace_id : undefined,
          }
          devLog('SSH', '收到 vm_console_result', { execId: vmResult.execId, operation: vmResult.operation })
          const vmCallback = pendingVmConsoleCallbacks.get(vmResult.execId)
          if (vmCallback) {
            clearTimeout(vmCallback.timeoutId)
            pendingVmConsoleCallbacks.delete(vmResult.execId)
            vmCallback.resolve(vmResult)
          }
        } else if (msg.type === 'sftp_list_result') {
          handleSftpListResult(msg)
        } else if (msg.type === 'sftp_transfer_progress') {
          handleSftpProgress(msg)
        } else if (msg.type === 'sftp_result') {
          handleSftpResult(msg)
        }
      }

      socket.onerror = () => {
        devLog('SSH', 'ERROR: WebSocket 错误')
        clearSshAuthTimer()
        sshErrorMessage.value = `SSH Bridge 未运行（${getBridgeUrl()}）`
        failConnect(new Error('SSH Bridge 未运行'))
      }

      socket.onclose = () => {
        devLog('SSH', 'WebSocket 关闭')
        clearSshAuthTimer()
        clearStabilityTimer()
        if (sshConnectionState.value === 'connecting') {
          sshErrorMessage.value = 'SSH 连接建立后立即关闭，请检查 terminal_bridge 或远端 Shell'
          failConnect(new Error(sshErrorMessage.value))
        } else if (sshConnectionState.value !== 'error') {
          sshConnectionState.value = 'disconnected'
        }
      }
    })
  }

  /** 断开 SSH 连接 */
  function disconnectSSH() {
    devLog('SSH', '断开连接')
    if (sshWebSocket.value && sshConnectionState.value === 'connected') {
      sshWebSocket.value.send(buildDisconnectMessage(sshCurrentConfig.value?.caseId || ''))
    }
    cleanupSshWebSocket()
    sshConnectionState.value = 'disconnected'
    sshCurrentConfig.value = null
    // 用户主动断开即视为"这次会话结束"，内存凭据一并清掉：
    // 保留它会让下一次进入面板自动用旧密码去连一台他并不想连的机器。
    sshLastCredential.value = null
    sshOutputBuffer.value = ''
    sshTerminalOutputChunk.value = null
    lastSentPtySize = null
    sshCommandConsumer.value = null
    // 清理所有待处理的 exec_result 回调
    pendingExecCallbacks.forEach((callback) => {
      clearTimeout(callback.timeoutId)
      callback.reject(new Error('SSH 连接已断开'))
    })
    pendingExecCallbacks.clear()
    execBuffers.clear()
    execOutputFilters.clear()
  }

  /**
   * 用内存里的最近凭据静默重建 SSH 会话。
   *
   * 返回 true 表示"已重新连上"，调用方可以重试原动作；false 表示没有可用凭据或
   * 重建失败——此时必须让用户看到"请重新连接"，不能假装还能恢复。
   * 刻意复用 connectSSH：协议、事件、直传令牌换取都不该有第二套实现。
   */
  async function reconnectSSHSilent(caseId?: string): Promise<boolean> {
    const credential = sshLastCredential.value
    if (!credential) return false
    // 工单不匹配时不能拿旧工单的凭据去连：连上也只会落到错误的节点上。
    if (caseId && credential.caseId && credential.caseId !== caseId) return false
    if (sshConnectionState.value === 'connecting') return false
    try {
      await connectSSH(credential)
      return true
    } catch {
      return false
    }
  }

  /**
   * 检测并自动更新当前 SSH 目标集群上的 acli 工具
   */
  async function checkAndSyncAcli(options?: { force?: boolean }): Promise<AcliSyncResult | null> {
    if (!sshWebSocket.value || sshConnectionState.value !== 'connected') {
      devLog('acli', 'SSH 未连接，跳过 acli 检测')
      return null
    }
    const caseId = sshCurrentConfig.value?.caseId || 'terminal-global'
    // node_ip 必传：会话键是 caseID@nodeIP，缺了它 bridge 只能找键为 caseID 的会话，
    // 必然 session_missing（历史上 acli 因此从未被自动安装）。
    const nodeIp = sshCurrentConfig.value?.host
    devLog('acli', '开始后台检测 acli 状态...', { caseId, nodeIp })
    // 阶段二凭据：按工单取一张短期只读票据，随 acli_sync 透给桥去拉平台期望态。
    // 取不到就只跑阶段一（fail-soft），但不能不留痕迹：这里只 warn 不弹窗，
    // 后台自动同步弹“插件没更新”会把一个不影响终端可用性的事变成噪声。
    //
    // 不先做 capabilities 探测：旧桥不认识这两个字段会直接忽略（契约只增不改），
    // 代价不过是一次白取的票据；先探测则多一次往返，还把“探测本身失败”
    // 变成第二个需要解释的静默分支。
    const { credentials, error: ticketError } = await resolveAcliPluginSyncCredentials(caseId)
    if (ticketError) {
      console.warn('[acli] 插件同步票据获取失败，本次只同步 acli 工具:', ticketError)
    }
    const reportProgress: NonNullable<Parameters<typeof ensureAcliReady>[2]> = (p) => {
      devLog('acli', p.text)
      // 后台同步没有自己的日志面板：error 必须落到 console，否则“插件没收敛完”
      // 在生产环境里只能登节点翻脚本才能知道（本轮收口要消灭的就是这类现场）。
      if (p.type === 'error') console.warn(`[acli] ${p.text}`)
    }
    try {
      const syncOptions = { ...options, nodeIp, ...credentials }
      let result = await ensureAcliReady(sshWebSocket.value, caseId, reportProgress, syncOptions)

      // 自签证书：桥拉插件清单走的是严格 TLS，客户机的系统根证书库不可能预置内网自签 CA，
      // 于是必然 `manifest_unreachable`（x509）。用户尚未授权时只问一次，授权后带
      // `tls_insecure` 重试；授权随会话生效，下次连接由 resolveAcliPluginSyncCredentials 自动带上。
      const receipt = result?.pluginSync
      if (
        receipt &&
        !receipt.ok &&
        receipt.reason === 'manifest_unreachable' &&
        !credentials.tlsInsecure &&
        isCertificateUntrusted(receipt.detail)
      ) {
        const origin = platformRootUrl()
        if (await confirmTrustPlatformCertificateForPlugins(origin)) {
          rememberPlatformCertTrust(origin)
          result = await ensureAcliReady(sshWebSocket.value, caseId, reportProgress, {
            ...syncOptions,
            tlsInsecure: true,
          })
        }
      }

      if (result?.status === 'installed') {
        // 第一性原理：bash 把解析过的命令路径缓存在 hash 表里。安装器替换（甚至挪走）
        // 可执行文件后，已存在的 shell 仍会 exec 旧路径，于是报
        // "acli: No such file or directory"，只有新 shell 才会重查 PATH——
        // 用户看到的现象就是"必须重连终端"。这里补上缺失的生效动作：让活着的 shell 失效缓存。
        // 环境采集用的是同一个输入通道，抢过来会把采集命令的输出错路由到终端；
        // 模式二（实时交互终端）用户可能正在 vim/top 或敲半截命令，绝不自动插队注入 hash -r。
        if (
          isTerminalVisible.value &&
          sshCommandConsumer.value !== 'collection' &&
          terminalMode.value !== 'interactive'
        ) {
          devLog('acli', '安装已替换 acli 可执行文件，正在对当前终端执行 hash -r 使其立即生效')
          sendSSHCommand('hash -r', 'terminal')
        } else {
          devLog('acli', '若终端内执行 acli 提示 No such file or directory，执行 hash -r 或重连终端即可，无需重装')
        }
      }
      return result
    } catch (e: any) {
      console.warn('[chatStore] acli 检测/同步异常:', e)
      return null
    }
  }

  /**
   * 执行失败的语义化错误：errorType 会随 exec-result 回传云端，
   * 使「命令没有结果」可被判别为具体原因（未连接 / 发送失败 / 等待超时 / 拒绝）。
   * 取值需与后端 exec-result 的 error_type 枚举保持一致。
   */
  class ExecFailureError extends Error {
    readonly errorType: ExecFailureType
    constructor(errorType: ExecFailureType, message: string) {
      super(message)
      this.name = 'ExecFailureError'
      this.errorType = errorType
    }
  }

  /** 前端可判别的执行失败类型枚举。 */
  type ExecFailureType =
    | 'ws_not_connected'
    | 'ssh_not_connected'
    | 'ws_send_failed'
    | 'wait_timeout'
    | 'user_rejected'
    | 'risk_rejected'
    | 'unknown'

  /** 从任意异常中提取 error_type，保证回传不丢语义。 */
  function resolveExecFailureType(error: unknown): ExecFailureType {
    if (error instanceof ExecFailureError) return error.errorType
    return 'unknown'
  }

  /**
   * 等待 exec_result WebSocket 消息（带超时）
   * 用于 agent_exec_command SSE 事件处理
   *
   * @param execId 执行 ID
   * @param timeoutMs 超时时间（毫秒）
   * @returns Promise<{output, exitCode}>
   */
  function waitForExecResult(
    execId: string,
    timeoutMs: number,
  ): Promise<BrowserExecResult> {
    return new Promise((resolve, reject) => {
      // 检查 SSH 连接状态
      if (sshConnectionState.value !== 'connected' || !sshWebSocket.value) {
        // 语义化失败：未连接必须可判别，否则云端只看到 exit_code=-1（工单 Q2026092010235 教训）
        reject(new ExecFailureError('ssh_not_connected', 'SSH/Bridge 未连接，命令未下发'))
        return
      }

      // 设置超时
      const timeoutId = window.setTimeout(() => {
        pendingExecCallbacks.delete(execId)
        reject(new ExecFailureError('wait_timeout', `等待 exec_result 超时（${timeoutMs / 1000}s）`))
      }, timeoutMs)

      // 注册回调
      pendingExecCallbacks.set(execId, { resolve, reject, timeoutId })

      devLog('SSH', '等待 exec_result', { execId, timeoutMs })
    })
  }

  /**
   * 等待虚拟机控制台固定操作结果（vm_console_result 元数据，不含图片字节）。
   */
  function waitForVmConsoleResult(execId: string, timeoutMs: number): Promise<VmConsoleResult> {
    return new Promise((resolve, reject) => {
      if (sshConnectionState.value !== 'connected' || !sshWebSocket.value) {
        reject(new ExecFailureError('ssh_not_connected', 'SSH/Bridge 未连接，控制台操作未下发'))
        return
      }
      const timeoutId = window.setTimeout(() => {
        pendingVmConsoleCallbacks.delete(execId)
        reject(new ExecFailureError('wait_timeout', `等待 vm_console_result 超时（${timeoutMs / 1000}s）`))
      }, timeoutMs)
      pendingVmConsoleCallbacks.set(execId, { resolve, reject, timeoutId })
      devLog('SSH', '等待 vm_console_result', { execId, timeoutMs })
    })
  }

  /**
   * POST 执行结果到后端 API
   * 用于 agent_exec_command SSE 事件处理
   *
   * @param convId 会话 ID
   * @param execId 执行 ID
   * @param output 命令输出
   * @param exitCode 退出码
   * @param status 执行状态（可选，用于风险拒绝场景）
   */
  async function postExecResult(
    convId: string,
    execId: string,
    output: string,
    exitCode: number,
    status?: string,
    stdout?: string,
    stderr?: string,
    telemetry?: Partial<BrowserExecResult>,
  ): Promise<void> {
    try {
      const response = await fetch(`/api/conversations/${convId}/exec-result`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-ID': clientId,
          ...(telemetry?.traceparent ? { traceparent: telemetry.traceparent } : {}),
        },
        body: JSON.stringify({
          ...buildSafeExecResultPayload(execId, output, exitCode, status, stdout, stderr),
          trace_id: telemetry?.traceId,
          traceparent: telemetry?.traceparent,
          stdout_bytes: telemetry?.stdoutBytes,
          stderr_bytes: telemetry?.stderrBytes,
          stdout_sha256: telemetry?.stdoutSha256,
          stderr_sha256: telemetry?.stderrSha256,
          stdout_truncated: telemetry?.stdoutTruncated,
          stderr_truncated: telemetry?.stderrTruncated,
          duration_ms: telemetry?.durationMs,
          timed_out: telemetry?.timedOut,
          cancelled: telemetry?.cancelled,
          error_type: telemetry?.errorType,
          artifact_id: telemetry?.artifactId,
        }),
      })

      if (!response.ok) {
        const errData = await response.json().catch(() => ({ detail: '未知错误' }))
        console.warn('[postExecResult] 回传失败:', errData.detail)
      } else {
        devLog('SSH', 'exec_result 已回传', { execId, exitCode })
      }
    } catch (e) {
      console.warn('[postExecResult] 网络错误:', e)
    }
  }

  /** qkv_vm_console 结果卡：同一 captureId 的阶段数据合并为一条卡片消息。 */
  function upsertVmConsoleCard(data: Record<string, unknown>) {
    const captureId = String(data.captureId || '')
    if (!captureId) return
    const existing = messages.value.find(
      (m) => m.metadata?.kind === 'vm_console_result_card' && m.metadata?.captureId === captureId,
    )
    const merged = { ...(existing?.metadata as Record<string, unknown> | undefined), ...data, kind: 'vm_console_result_card' }
    if (existing) {
      existing.metadata = merged
    } else {
      messages.value.push({
        id: `vm-console-card-${captureId}`,
        role: 'assistant',
        content: '',
        timestamp: new Date(),
        metadata: merged,
      })
    }
  }

  /**
   * qkv_effect 三态判定结果卡 upsert（按 verificationId 幂等）。
   * achieved/not_achieved/inconclusive 原样展示；观察不足禁止解释为已恢复。
   */
  function upsertEffectResultCard(data: Record<string, unknown>) {
    const verificationId = String(data.verificationId || '')
    if (!verificationId) return
    const existing = messages.value.find(
      (m) => m.metadata?.kind === 'effect_result_card' && m.metadata?.verificationId === verificationId,
    )
    const merged = { ...(existing?.metadata as Record<string, unknown> | undefined), ...data, kind: 'effect_result_card' }
    if (existing) {
      existing.metadata = merged
    } else {
      messages.value.push({
        id: `effect-result-card-${verificationId}`,
        role: 'assistant',
        content: '',
        timestamp: new Date(),
        metadata: merged,
      })
    }
  }

  /**
   * POST 虚拟机控制台截图元数据结果到后端（qkv_vm_console）。
   * 只传元数据（capture_id/sha256/尺寸/上传状态），图片字节由 Bridge 直传平台。
   */
  async function postVmConsoleResult(
    convId: string,
    result: Partial<VmConsoleResult> & { captureId: string; execId: string; operation: string },
    traceparent?: string,
  ): Promise<void> {
    try {
      const response = await fetch(`/api/conversations/${convId}/vm-console-result`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-ID': clientId,
          ...(traceparent ? { traceparent } : {}),
        },
        body: JSON.stringify({
          capture_id: result.captureId,
          exec_id: result.execId,
          operation: result.operation,
          exit_code: result.exitCode ?? null,
          sha256: result.sha256,
          size_bytes: result.sizeBytes,
          upload_status: result.uploadStatus,
          error_type: result.errorType,
          duration_ms: result.durationMs,
          timed_out: result.timedOut ?? false,
          trace_id: result.traceId,
        }),
      })
      if (!response.ok) {
        const errData = await response.json().catch(() => ({ detail: '未知错误' }))
        console.warn('[postVmConsoleResult] 回传失败:', errData.detail)
      } else {
        devLog('SSH', 'vm_console_result 已回传', { execId: result.execId, captureId: result.captureId })
      }
    } catch (e) {
      console.warn('[postVmConsoleResult] 网络错误:', e)
    }
  }

  /** 发送 SSH 命令 */
  function sendSSHCommand(command: string, consumer: 'terminal' | 'collection') {
    if (!sshWebSocket.value || sshConnectionState.value !== 'connected') {
      console.warn('[SSH] 未连接，无法发送命令')
      return
    }
    devLog('SSH', '发送命令', { command, consumer })
    sshCommandConsumer.value = consumer
    // node_ip 与 ssh_connect 保持一致：bridge 按 caseID@nodeIP 存会话，缺了就只剩兜底匹配。
    sshWebSocket.value.send(buildInputMessage(
      sshCurrentConfig.value?.caseId || '',
      `${command}\n`,
      sshCurrentConfig.value?.host,
    ))
  }

  /**
   * 模式二：实时发送原始按键/控制序列到远端 PTY（不附加换行）。
   * 不打印原始按键内容，防止用户交互输入密码时明文泄漏到浏览器控制台。
   */
  function sendSSHRawInput(data: string) {
    if (!data) return
    if (!sshWebSocket.value || sshConnectionState.value !== 'connected') {
      console.warn('[SSH] 未连接，无法发送实时输入')
      return
    }
    devLog('SSH', '发送实时交互输入', { bytes: data.length })
    sshCommandConsumer.value = 'terminal'
    sshWebSocket.value.send(buildInputMessage(
      sshCurrentConfig.value?.caseId || '',
      data,
      sshCurrentConfig.value?.host,
    ))
  }

  /**
   * 模式二：向远端交互 shell 注入单行命令（不附加换行，等待用户按 Enter 确认）。
   */
  function sendSSHInjectCommand(command: string) {
    if (!command) return
    if (!sshWebSocket.value || sshConnectionState.value !== 'connected') {
      console.warn('[SSH] 未连接，无法注入命令')
      return
    }
    devLog('SSH', '向交互终端注入命令', { length: command.length })
    sshCommandConsumer.value = 'terminal'
    sshWebSocket.value.send(buildInjectCommandMessage(
      sshCurrentConfig.value?.caseId || '',
      command,
      sshCurrentConfig.value?.host,
    ))
  }

  /**
   * 同步前端 xterm 窗口列数与行数到 terminal_bridge（SIGWINCH）。
   * 相同尺寸自动去重，并拦截面板折叠/过渡动画初期产生的极窄尺寸（cols<20 或 rows<4），
   * 防止把远端 PTY 缩成 2 列宽导致提示符拆成 2 字符竖排。
   */
  function sendSSHResize(cols: number, rows: number) {
    if (!sshWebSocket.value || sshConnectionState.value !== 'connected') return
    const safeCols = Math.round(cols)
    const safeRows = Math.round(rows)
    if (safeCols < 20 || safeCols > 1000 || safeRows < 4 || safeRows > 500) return
    if (lastSentPtySize && lastSentPtySize.cols === safeCols && lastSentPtySize.rows === safeRows) {
      return
    }
    lastSentPtySize = { cols: safeCols, rows: safeRows }
    devLog('SSH', '同步 PTY 窗口尺寸', { cols: safeCols, rows: safeRows })
    sshWebSocket.value.send(buildResizeMessage(
      sshCurrentConfig.value?.caseId || '',
      safeCols,
      safeRows,
      sshCurrentConfig.value?.host,
    ))
  }

  // === SFTP 文件下载（SSH 终端下方）===

  /** 目录请求超时：旧版 bridge 不认识 sftp_op 会静默丢弃，不给超时就是无限转圈 */
  const SFTP_LIST_TIMEOUT = 10000
  let sftpListTimer: number | null = null

  function clearSftpListTimer() {
    if (sftpListTimer !== null) {
      window.clearTimeout(sftpListTimer)
      sftpListTimer = null
    }
  }

  /**
   * 生成下载任务 ID。
   *
   * 由前端生成而非等 bridge 分配：进度与取消都靠它配对，等回包再发取消必然晚一步。
   */
  function newSftpTaskId(): string {
    return `sftp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  }

  /** 会话键是 caseID@nodeIP，缺了 node_ip 只能靠 bridge 兜底匹配 */
  function sftpNodeIp(): string | null {
    return sshCurrentConfig.value?.host || null
  }

  function resetSftpState() {
    clearSftpListTimer()
    sftpRemoteDir.value = ''
    sftpParentDir.value = ''
    sftpEntries.value = []
    sftpDownloadDir.value = ''
    sftpListError.value = ''
    sftpListTruncated.value = false
    sftpListLoading.value = false
    sftpTransfer.value = null
  }

  /** 列远端目录；path 为空表示让 bridge 给出默认目录 */
  async function sftpList(remotePath: string) {
    const socket = sshWebSocket.value
    const caseId = sshCurrentConfig.value?.caseId || ''
    if (!socket || sshConnectionState.value !== 'connected' || !caseId) {
      sftpListError.value = '请先连接 SSH 终端'
      return
    }
    sftpListLoading.value = true
    sftpListError.value = ''
    clearSftpListTimer()
    sftpListTimer = window.setTimeout(() => {
      sftpListLoading.value = false
      sftpListError.value = '文件下载请求无响应，请确认 terminal_bridge 已升级到支持 SFTP 下载的版本'
    }, SFTP_LIST_TIMEOUT)
    try {
      socket.send(buildSftpMessage(caseId, 'list', { path: remotePath, nodeIp: sftpNodeIp() }))
    } catch (e) {
      clearSftpListTimer()
      sftpListLoading.value = false
      sftpListError.value = `目录请求发送失败：${e instanceof Error ? e.message : String(e)}`
    }
  }

  /** 下载远端文件到 bridge 所在机器（不经过浏览器） */
  function sftpDownload(remotePath: string) {
    const socket = sshWebSocket.value
    const caseId = sshCurrentConfig.value?.caseId || ''
    if (!socket || sshConnectionState.value !== 'connected' || !caseId) {
      sftpListError.value = '请先连接 SSH 终端'
      return
    }
    const path = remotePath.trim()
    if (!path) {
      sftpListError.value = '请输入远端文件绝对路径'
      return
    }
    const taskId = newSftpTaskId()
    sftpTransfer.value = {
      taskId,
      remotePath: path,
      phase: 'preparing',
      bytes: 0,
      totalBytes: 0,
      percent: 0,
      localPath: '',
      downloadDir: sftpDownloadDir.value,
      transport: '',
      status: '',
      errorType: '',
      errorMessage: '',
      sha256: '',
    }
    devLog('SFTP', '开始下载', { remotePath: path, taskId })
    try {
      socket.send(buildSftpMessage(caseId, 'download', { path, taskId, nodeIp: sftpNodeIp() }))
    } catch (e) {
      sftpTransfer.value = {
        ...sftpTransfer.value,
        phase: 'done',
        status: 'error',
        errorMessage: `下载请求发送失败：${e instanceof Error ? e.message : String(e)}`,
      }
    }
  }

  /** 取消当前下载；已下载的 .part 由 bridge 保留，重试时自动续传 */
  function sftpCancelDownload() {
    const current = sftpTransfer.value
    const socket = sshWebSocket.value
    const caseId = sshCurrentConfig.value?.caseId || ''
    if (!current || current.phase === 'done' || !socket || !caseId) return
    devLog('SFTP', '取消下载', { taskId: current.taskId })
    socket.send(buildSftpMessage(caseId, 'cancel', { taskId: current.taskId, nodeIp: sftpNodeIp() }))
  }

  /** sftp_list_result：目录列表回包 */
  function handleSftpListResult(msg: TerminalWsMessage) {
    clearSftpListTimer()
    sftpListLoading.value = false
    const payload = parseSftpListPayload(msg)
    if (!payload) {
      // 保留上一次列表：结构异常时白屏比旧数据更糟
      sftpListError.value = '目录回包格式异常，已保留上一次列表'
      return
    }
    sftpRemoteDir.value = payload.path
    sftpParentDir.value = payload.parent
    sftpEntries.value = payload.entries
    sftpListTruncated.value = payload.truncated
    if (payload.download_dir) {
      sftpDownloadDir.value = payload.download_dir
    }
    sftpListError.value = ''
  }

  /** sftp_transfer_progress：下载进度（只含元数据，不含文件字节） */
  function handleSftpProgress(msg: TerminalWsMessage) {
    const payload = parseSftpTransferPayload(msg)
    if (!payload) return
    const current = sftpTransfer.value
    // 迟到消息防串台：只接受当前任务的进度，旧任务的残留进度不得污染新任务
    if (current && payload.task_id && current.taskId && payload.task_id !== current.taskId) {
      devLog('SFTP', '忽略非当前任务的进度', { taskId: payload.task_id })
      return
    }
    const phase = payload.phase
    const finished = phase === 'done'
    sftpTransfer.value = {
      taskId: payload.task_id || current?.taskId || '',
      remotePath: payload.remote_path || current?.remotePath || '',
      phase,
      bytes: payload.bytes,
      totalBytes: payload.total_bytes || current?.totalBytes || 0,
      percent: Math.max(0, Math.min(100, payload.percent)),
      localPath: payload.local_path || current?.localPath || '',
      downloadDir: payload.download_dir || current?.downloadDir || sftpDownloadDir.value,
      transport: payload.transport || current?.transport || '',
      status: payload.status || (finished ? current?.status || '' : ''),
      errorType: current?.errorType || '',
      errorMessage: current?.errorMessage || '',
      sha256: payload.sha256 || current?.sha256 || '',
    }
    if (finished && payload.download_dir) {
      sftpDownloadDir.value = payload.download_dir
    }
  }

  /** sftp_result：动作终态；list/download/cancel 的错误都从这里回来 */
  function handleSftpResult(msg: TerminalWsMessage) {
    const action = msg.sftp_action || ''
    if (action === 'list') {
      clearSftpListTimer()
      sftpListLoading.value = false
      sftpListError.value = msg.message || '读取远端目录失败'
      return
    }
    if (action !== 'download') {
      // cancel 的回执只用来停止“取消中”动画，终态以 download 的 sftp_result 为准
      return
    }
    const payload = parseSftpTransferPayload(msg)
    const current = sftpTransfer.value
    const errorType = msg.error_type || ''
    const cancelled = errorType === 'cancelled' || payload?.status === 'cancelled'
    sftpTransfer.value = {
      taskId: payload?.task_id || msg.exec_id || current?.taskId || '',
      remotePath: payload?.remote_path || current?.remotePath || '',
      phase: 'done',
      bytes: payload?.bytes ?? current?.bytes ?? 0,
      totalBytes: payload?.total_bytes || current?.totalBytes || 0,
      percent: cancelled ? current?.percent ?? 0 : payload?.percent ?? current?.percent ?? 100,
      localPath: payload?.local_path || current?.localPath || '',
      downloadDir: payload?.download_dir || current?.downloadDir || sftpDownloadDir.value,
      transport: payload?.transport || current?.transport || '',
      status: errorType ? (cancelled ? 'cancelled' : 'error') : payload?.status || 'ok',
      errorType,
      errorMessage: errorType ? msg.message || '下载失败' : '',
      sha256: payload?.sha256 || current?.sha256 || '',
    }
    if (payload?.download_dir) {
      sftpDownloadDir.value = payload.download_dir
    }
    devLog('SFTP', '下载终态', { status: sftpTransfer.value?.status, errorType, remotePath: payload?.remote_path })
  }

  /** 采集环境数据（SSH 连接成功后自动调用或手动触发） */
  async function collectEnvironmentData(caseId: string) {
    if (collectionState.value === 'collecting') return

    collectionState.value = 'collecting'
    collectionProgress.value = {
      cluster: 'pending',
      alert: 'pending',
      task: 'pending',
    }

    try {
      // 获取环境上下文（包含 cluster/alert/task）
      const res = await environmentApi.getContext(caseId)
      environmentContext.value = res.data

      // 更新进度状态（区分 'done' 有数据、'empty' 无数据、'error' 失败）
      if (res.data.env_info && Object.keys(res.data.env_info).length > 0) {
        collectionProgress.value.cluster = 'done'
      } else {
        collectionProgress.value.cluster = 'empty'  // 成功但无数据
      }

      if (res.data.alert_logs && res.data.alert_logs.length > 0) {
        collectionProgress.value.alert = 'done'
      } else {
        collectionProgress.value.alert = 'empty'  // 无告警也算成功
      }

      if (res.data.task_logs && res.data.task_logs.length > 0) {
        collectionProgress.value.task = 'done'
      } else {
        collectionProgress.value.task = 'empty'  // 无任务也算成功
      }

      // 刷新列表
      const listRes = await environmentApi.listByCase(caseId)
      environmentData.value = listRes.data.items
      collectionState.value = 'success'

      devLog('collectEnvironmentData', '采集完成', { count: environmentData.value.length })
    } catch (e: any) {
      collectionState.value = 'error'
      collectionProgress.value = { cluster: 'error', alert: 'error', task: 'error' }
      console.error('[collectEnvironmentData] 采集失败', e)
    }
  }

  /** 手动刷新环境数据 */
  async function refreshEnvironmentData() {
    if (!currentCase.value) return
    await collectEnvironmentData(currentCase.value.case_id)
  }

  /** 提交环境数据（aClient 采集后调用） */
  async function submitEnvironmentData(data: { case_id: string; env_type: EnvType; env_data: Record<string, unknown>; collected_at?: string }) {
    try {
      const res = await environmentApi.create(data)
      // 刷新列表
      if (currentCase.value) {
        const listRes = await environmentApi.listByCase(currentCase.value.case_id)
        environmentData.value = listRes.data.items
      }
      return res.data
    } catch (e: any) {
      console.error('[submitEnvironmentData] 提交失败', e)
      throw e
    }
  }

  // === SSH 连接状态（创建工单时） ===
  // 注意：状态名称使用 acli_* 而非 acll_* 避免混淆
  const sshCreationPhase = ref<'idle' | 'connecting' | 'connected' | 'acli_check' | 'acli_installing' | 'collecting' | 'done' | 'error' | 'acli_not_found'>('idle')
  const sshCreationError = ref<{ message: string; detail: string } | null>(null)
  const acliAvailable = ref<boolean | null>(null)
  const sshCreationSocket = ref<WebSocket | null>(null)
  const sshCreationFlowId = ref('')
  const sshCreationLogs = ref<SshCreationLogEntry[]>([])

  /** SSH 配置信息 */
  interface SSHConfig {
    host: string
    port: number
    username: string
    password: string
  }

  /** Bridge 命令执行结果 */
  interface BridgeCommandResult {
    output: string
    exitCode: number
  }

  /** 当前待完成的 Bridge 命令 */
  interface PendingBridgeCommand {
    name: string
    marker: string
    buffer: string
    timeoutId: number
    firstChunkLogged: boolean
    resolve: (result: BridgeCommandResult) => void
    reject: (error: Error) => void
  }

  const SSH_CREATION_AUTH_TIMEOUT_MS = 15000
  const SSH_CREATION_COMMAND_TIMEOUT_MS = 12000
  const SSH_CREATION_ACLI_CHECK_TIMEOUT_MS = 5000

  /** 采集命令列表 */
  const COLLECT_COMMANDS: { name: string; label: string; cmd: string; optional?: boolean }[] = [
    { name: 'cluster', label: '采集集群信息', cmd: 'acli platform info get' },
    { name: 'alert', label: '采集告警列表', cmd: 'acli --formatter json alert list' },
    { name: 'task', label: '采集失败任务列表', cmd: 'acli --formatter json task get -s failed -l 10' },
    // 节点数不在 `platform info get` 的输出里，必须单独读清单。
    // optional：acli 1.0.0 在 HCI 6.11 上会因 cgroup 读取失败而退出，
    // 不能因为"读不到节点数"就让整个建单流程失败。
    {
      name: 'nodes',
      label: '采集节点清单',
      cmd: 'acli --formatter json platform node list',
      optional: true,
    },
  ]

  /**
   * HCI 版本只读采集：与 acli 安装完全解耦。
   *
   * 第一性原理：版本是节点上的文件事实，SSH 一通就该能读到；挂在 acli 上
   * 就会在「acli 正在装 / 装失败」时丢掉最关键的现场信息。
   * 三条路径按版本线兜底：/sf/version（现行）→ /etc/version（6.10 前）
   * → version.cfg（620 及以下）。全部只读，失败不阻断建单。
   */
  const HCI_VERSION_COMMAND =
    "if [ -r /sf/version ]; then head -n 1 /sf/version; " +
    "elif [ -r /etc/version ]; then head -n 1 /etc/version; " +
    "elif [ -r /sf/version/bin/version.cfg ]; then grep -E '^(VERSION|ProductVersion)=' /sf/version/bin/version.cfg | head -n 2; fi"

  /**
   * 与 bridge 同口径的版本解析：取首个主版本 >= 5 的 x.y.z。
   *
   * 保留 _R 补丁后缀（6.10.0 与 6.10.0_R2 缺陷面不同），并挡掉登录横幅里
   * 形如 1.0.x 的 acli 版本——把它当 HCI 版本比空着更有害。
   */
  function parseHciVersionOutput(output: string): string {
    return parseHciVersionFileOutput(output)
  }

  /**
   * 逐条执行环境采集命令。
   *
   * 可选命令失败只记录原因、不阻断建单：节点清单在 acli 1.0.0 + HCI 6.11 上
   * 稳定失败（open /sys/fs/cgroup/cpu/cpuset.cpus），但它不是建单的前提。
   */
  async function runCollectCommands(
    buffer: Record<string, string>,
    run: (name: string, command: string) => Promise<BridgeCommandResult>,
  ) {
    for (const command of COLLECT_COMMANDS) {
      const result = await run(command.label, command.cmd)
      if (result.exitCode !== 0) {
        if (command.optional) {
          buffer[`${command.name}_error`] = (result.output || `exit=${result.exitCode}`).slice(0, 500)
          appendSshCreationLog('warn', 'collect', `${command.label}失败（不阻断建单）`, {
            command: command.name,
            exitCode: result.exitCode,
          })
          continue
        }
        throw buildCommandError(command.label, result.output, result.exitCode)
      }
      buffer[command.name] = result.output
      appendSshCreationLog('info', 'collect', '采集命令执行完成', {
        command: command.name,
        outputLength: result.output.length,
      })
    }
  }

  function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  function buildBridgeMarker(caseId: string, name: string, index: number): string {
    const normalizedCaseId = caseId.replace(/[^a-zA-Z0-9]/g, '')
    const normalizedName = name.replace(/[^a-zA-Z0-9]/g, '_')
    return `__HCI_DONE_${normalizedCaseId}_${normalizedName}_${index}_${Date.now()}__`
  }

  function buildBridgeCommandPayload(command: string, marker: string): string {
    return `${command}; status=$?; printf '\\n${marker}:%s\\n' "$status"\n`
  }

  function parseBridgeCommandResult(buffer: string, marker: string): BridgeCommandResult | null {
    const normalized = buffer.replace(/\r/g, '')
    const match = normalized.match(new RegExp(`${escapeRegExp(marker)}:(\\d+)`))
    if (!match || match.index === undefined) return null

    return {
      output: normalized.slice(0, match.index).trim(),
      exitCode: Number(match[1]),
    }
  }

  function createFlowError(message: string, detail = ''): Error & { detail: string } {
    const error = new Error(message) as Error & { detail: string }
    error.detail = detail
    return error
  }

  function buildCommandError(label: string, output: string, exitCode: number): Error & { detail: string } {
    const detail = output.length > 800 ? output.slice(-800) : output
    return createFlowError(`${label}失败（exit=${exitCode}）`, detail)
  }

  function resetSshCreationLogs(flowId = '') {
    sshCreationFlowId.value = flowId
    sshCreationLogs.value = []
  }

  function appendSshCreationLog(
    level: SshCreationLogEntry['level'],
    step: string,
    message: string,
    data?: Record<string, unknown>,
  ) {
    const sanitized = data ? sanitizeSensitive(data) : undefined
    const entry: SshCreationLogEntry = {
      id: `ssh-log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      level,
      step,
      message,
      data: sanitized,
    }

    sshCreationLogs.value = [...sshCreationLogs.value, entry].slice(-100)

    const prefix = sshCreationFlowId.value
      ? `[SSH-CREATE][${sshCreationFlowId.value}][${step}]`
      : `[SSH-CREATE][${step}]`

    // 控制台日志：error 级别始终输出（便于生产环境排查）；info/warn 仅开发环境输出
    if (level === 'error') {
      console.error(prefix, message, sanitized ?? '')
    } else if (isDev) {
      if (level === 'warn') {
        console.warn(prefix, message, sanitized ?? '')
      } else {
        console.info(prefix, message, sanitized ?? '')
      }
    }
  }

  /**
   * 共享流程：创建工单 + 确认 + 建对话 + 首条消息发送
   * 仅供有 SSH 或用户明确选择在线诊断的流程使用
   */
  async function completeCaseCreationFlow(caseId: string, userMessage: string, assistantType?: string) {
    showCaseTemplate.value = false
    addUserMessage(userMessage)

    // 在调用 createConversation 之前必须先将 currentCase 赋值，
    // 否则 createConversation 内部的 currentCase 为 null 检查会抛出异常。
    // 仅当前工单不存在或与目标 caseId 不匹配时才重新拉取，避免重复请求；
    // 若拉取失败但已有可用 currentCase，则优先回退使用现有工单继续流程。
    const hasMatchingCurrentCase = currentCase.value?.case_id === caseId
    if (!hasMatchingCurrentCase) {
      try {
        const caseRes = await caseApi.getById(caseId)
        currentCase.value = caseRes.data
      } catch (e: any) {
        console.error(`[ChatStore] 加载工单失败: ${caseId}`, e)
        const errorMessage = e.response?.data?.detail || e.message || '未知错误'
        if (!currentCase.value) {
          addSystemMessage(`加载工单 ${caseId} 失败：${errorMessage}，无法继续对话`)
          isLoading.value = false
          pendingUserMessage.value = ''
          return
        }
        // currentCase 已有旧值，继续使用不中断流程
        console.warn(`[ChatStore] 加载工单 ${caseId} 失败，回退使用现有工单 ${currentCase.value.case_id}`)
      }
    }

    addSystemMessage(`工单 ${caseId} 已创建，AI 正在识别故障类型，请稍候…`)

    // 同步 selectedAssistant，确保 UI 显示正确且 streamAIResponse 使用工单绑定的助手
    const resolvedAssistantType = currentCase.value?.assistant_type || assistantType
    if (resolvedAssistantType && assistants.value.some(a => a.type === resolvedAssistantType)) {
      selectedAssistant.value = resolvedAssistantType
    }

    // 创建对话（失败时会抛出错误并显示提示）
    try {
      await createConversation()
    } catch (e) {
      isLoading.value = false
      pendingUserMessage.value = ''
      return  // 创建对话失败，不继续发送消息
    }

    // 发送首条消息
    try {
      await streamAIResponse(userMessage)
    } catch (e: any) {
      addSystemMessage(`AI 响应失败: ${e.message || '未知错误'}`)
    }

    isLoading.value = false
    pendingUserMessage.value = ''
  }

  /** 通过 SSH 连接并创建工单（一站式流程） - 返回 Promise 等待完成 */
  function connectSSHAndCreateCase(
    title: string,
    description: string,
    sshConfig: SSHConfig,
    assistantType?: string,
    userMessage?: string,
  ): Promise<void> {
    // 使用非 async executor + IIFE 模式，避免 async executor anti-pattern
    return new Promise((resolve, reject) => {
      (async () => {
        const flowId = `ssh-create-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
        resetSshCreationLogs(flowId)
        sshCreationPhase.value = 'connecting'
        sshCreationError.value = null
        acliAvailable.value = null
        isLoading.value = true
        appendSshCreationLog('info', 'start', '开始执行 SSH 集成创建工单流程', {
          title,
          assistantType: assistantType || selectedAssistant.value || 'default',
          host: sshConfig.host,
          port: sshConfig.port,
          username: sshConfig.username,
        })

        try {
          // 1. 创建工单
          const res = await caseApi.create({
            client_id: clientId,
            title,
            description,
            assistant_type: assistantType || selectedAssistant.value || undefined,
          })
          currentCase.value = res.data
          const caseId = res.data.case_id
          appendSshCreationLog('info', 'case', '工单创建成功', { caseId, status: res.data.status })

          // C 修复：将临时会话（ssh-create-temp）已采集的回采日志迁移到真实工单
          await importBridgeLogsToCase('ssh-create-temp', caseId)

          // 2. 建立 SSH 连接
          devLog('SSH-CREATE', '开始建立 WebSocket 连接到 Bridge')
          const socket = createBridgeSocket()
          setupWebSocketResumeHandler(socket)  // 缺陷 6: 重连时自动发送 resume
          devLog('SSH-CREATE', 'WebSocket 对象已创建，等待连接')
          sshCreationSocket.value = socket
          appendSshCreationLog('info', 'bridge', '开始连接 SSH Bridge', { caseId, bridgeUrl: getBridgeUrl() })

          const collectBuffer: Record<string, string> = { cluster: '', alert: '', task: '' }
          let authTimer: number | null = null
          let pendingCommand: PendingBridgeCommand | null = null
          let flowSettled = false

          const clearAuthTimer = () => {
            if (authTimer !== null) {
              window.clearTimeout(authTimer)
              authTimer = null
            }
          }

          const clearPendingCommand = () => {
            if (!pendingCommand) return
            window.clearTimeout(pendingCommand.timeoutId)
            pendingCommand = null
          }

          const cleanupSocket = () => {
            clearAuthTimer()
            clearPendingCommand()
            if (sshCreationSocket.value) {
              sshCreationSocket.value.onopen = null
              sshCreationSocket.value.onmessage = null
              sshCreationSocket.value.onerror = null
              sshCreationSocket.value.onclose = null
              sshCreationSocket.value.close()
              sshCreationSocket.value = null
            }
          }

          const rejectFlow = (error: unknown) => {
            if (flowSettled) return
            flowSettled = true

            const normalized = error instanceof Error
              ? (error as Error & { detail?: string })
              : createFlowError('SSH 创建流程失败')

            if (pendingCommand) {
              const currentCommand = pendingCommand
              clearPendingCommand()
              currentCommand.reject(normalized)
            }

            sshCreationError.value = {
              message: normalized.message || 'SSH 创建流程失败',
              detail: normalized.detail || '',
            }
            sshCreationPhase.value = 'error'
            isLoading.value = false
            appendSshCreationLog('error', 'flow', sshCreationError.value.message, {
              detail: sshCreationError.value.detail || '',
            })
            cleanupSocket()
            console.error('[SSH-CREATE] 流程失败', normalized.message, normalized.detail || '')
            reject(normalized)
          }

          const runBridgeCommand = (
            name: string,
            command: string,
            timeoutMs = SSH_CREATION_COMMAND_TIMEOUT_MS,
          ): Promise<BridgeCommandResult> => {
            if (flowSettled) {
              return Promise.reject(createFlowError('SSH 创建流程已结束'))
            }
            if (pendingCommand) {
              return Promise.reject(createFlowError(`存在未完成的命令：${pendingCommand.name}`))
            }

            return new Promise((commandResolve, commandReject) => {
              const marker = buildBridgeMarker(caseId, name, Date.now())
              const timeoutId = window.setTimeout(() => {
                const timeoutError = createFlowError(`${name}超时`, `命令执行超过 ${Math.ceil(timeoutMs / 1000)} 秒仍未返回`)
                clearPendingCommand()
                appendSshCreationLog('error', 'command', timeoutError.message, {
                  command: name,
                  timeoutMs,
                })
                commandReject(timeoutError)
              }, timeoutMs)

              pendingCommand = {
                name,
                marker,
                buffer: '',
                timeoutId,
                firstChunkLogged: false,
                resolve: commandResolve,
                reject: commandReject,
              }

              devLog('SSH-CREATE', '发送 Bridge 命令', { name, timeoutMs })
              appendSshCreationLog('info', 'command', '发送 SSH 命令', {
                command: name,
                timeoutMs,
              })
              socket.send(buildInputMessage(caseId, buildBridgeCommandPayload(command, marker), sshConfig.host))
            })
          }

          /** 只并入单个 cluster 字段：读-合并-写，避免整块 upsert 抹掉集群名/组播地址。 */
          async function mergeClusterEnvField(caseId: string, field: string, value: string) {
            try {
              const listRes = await environmentApi.listByCase(caseId)
              const items = listRes.data?.items ?? []
              const existing = items.find((item) => item.env_type === 'cluster')
              const envData: Record<string, unknown> = { ...(existing?.env_data ?? {}) }
              if (envData[field] === value) return
              envData[field] = value
              await environmentApi.upsert(caseId, 'cluster', envData)
              appendSshCreationLog('info', 'collect', 'HCI 版本已写入环境上下文', { caseId, field, value })
            } catch (e) {
              appendSshCreationLog('warn', 'collect', 'HCI 版本写入环境上下文失败（不阻断建单）', {
                error: e instanceof Error ? e.message : String(e),
              })
            }
          }

          /**
           * acli 检查之前先读版本：acli 自动安装失败/正在安装时，这一步是唯一的版本来源。
           * 失败只留痕，不阻断建单（版本缺失不能成为不能建单的理由）。
           */
          const readHciVersionBeforeAcli = async (caseId: string): Promise<string> => {
            try {
              const result = await runBridgeCommand(
                '采集 HCI 版本',
                HCI_VERSION_COMMAND,
                SSH_CREATION_COMMAND_TIMEOUT_MS,
              )
              const version = parseHciVersionOutput(result.output || '')
              if (!version) {
                appendSshCreationLog('warn', 'collect', '未读到 HCI 版本文件（不阻断建单）', {
                  exitCode: result.exitCode,
                })
                return ''
              }
              appendSshCreationLog('info', 'collect', '已从节点读取 HCI 版本', { version })
              await mergeClusterEnvField(caseId, 'hci_version', version)
              return version
            } catch (e) {
              appendSshCreationLog('warn', 'collect', 'HCI 版本采集失败（不阻断建单）', {
                error: e instanceof Error ? e.message : String(e),
              })
              return ''
            }
          }

          const continueAfterConnected = async () => {
            try {
              // 版本与 acli 解耦：先读版本，再判 acli；安装失败也不丢版本。
              const earlyHciVersion = await readHciVersionBeforeAcli(caseId)
              if (earlyHciVersion) collectBuffer.hci_version = earlyHciVersion
              // 版本门禁前置到建单：低于 6.3.0 时弹必须确认的错误框并阻断建单，
              // 不进入 acli 自动安装与环境采集；未知版本保守放行并记 WARN。
              try {
                await assertHciVersionSupported(earlyHciVersion, {
                  caseId,
                  nodeIp: sshConfig.host,
                  action: 'case_create',
                })
              } catch (error: any) {
                if (error?.code === HCI_VERSION_UNSUPPORTED_CODE) {
                  // 用户已在强制弹框确认；静默收尾，不叠第二条错误态。
                  flowSettled = true
                  isLoading.value = false
                  sshCreationPhase.value = 'idle'
                  clearAuthTimer()
                  cleanupSocket()
                  appendSshCreationLog('warn', 'collect', 'HCI 版本不支持，建单流程已阻断', {
                    hci_version: earlyHciVersion,
                  })
                  resolve()
                  return
                }
                throw error
              }
              sshCreationPhase.value = 'acli_check'

              const acliCheckResult = await runBridgeCommand(
                '检查 acli',
                "command -v acli >/dev/null 2>&1 && printf '__HCI_ACLI_OK__' || printf '__HCI_ACLI_MISSING__'",
                SSH_CREATION_ACLI_CHECK_TIMEOUT_MS,
              )

              if (acliCheckResult.output.includes('__HCI_ACLI_MISSING__')) {
                appendSshCreationLog('warn', 'acli', '目标主机未安装 acli，尝试自动安装...')
                sshCreationPhase.value = 'acli_installing'

                // 自动调用 acli_sync 安装 aCLI
                try {
                  const installResult = await ensureAcliReady(
                    socket,
                    'ssh-create-temp',
                    (progress) => {
                      appendSshCreationLog('info', 'acli', progress.text, { status: progress.status })
                    },
                    { force: false },
                  )

                  if (installResult.status === 'installed' || installResult.status === 'up_to_date') {
                    acliAvailable.value = true
                    sshCreationPhase.value = 'collecting'
                    appendSshCreationLog('info', 'acli', 'acli 安装成功，开始采集环境数据', {
                      version: installResult.version,
                      architecture: installResult.architecture,
                    })

                    // 安装成功后继续采集环境数据
                    await runCollectCommands(collectBuffer, runBridgeCommand)

                    await submitCollectedData(caseId, collectBuffer)
                    appendSshCreationLog('info', 'collect', '环境数据已提交到 Environment API', {
                      cluster: Boolean(collectBuffer.cluster),
                      alert: Boolean(collectBuffer.alert),
                      task: Boolean(collectBuffer.task),
                    })
                    await collectEnvironmentData(caseId)
                    appendSshCreationLog('info', 'collect', '环境上下文刷新完成', {
                      caseId,
                    })
                  } else {
                    acliAvailable.value = false
                    sshCreationPhase.value = 'acli_not_found'
                    appendSshCreationLog('error', 'acli', `acli 安装失败: ${installResult.message || installResult.status}`)
                  }
                } catch (installError) {
                  acliAvailable.value = false
                  sshCreationPhase.value = 'acli_not_found'
                  appendSshCreationLog('error', 'acli', `acli 自动安装异常: ${installError instanceof Error ? installError.message : String(installError)}`)
                }
              } else if (acliCheckResult.output.includes('__HCI_ACLI_OK__')) {
                acliAvailable.value = true
                sshCreationPhase.value = 'collecting'
                appendSshCreationLog('info', 'acli', '检测到 acli 可用，开始采集环境数据')

                await runCollectCommands(collectBuffer, runBridgeCommand)

                await submitCollectedData(caseId, collectBuffer)
                appendSshCreationLog('info', 'collect', '环境数据已提交到 Environment API', {
                  cluster: Boolean(collectBuffer.cluster),
                  alert: Boolean(collectBuffer.alert),
                  task: Boolean(collectBuffer.task),
                })
                await collectEnvironmentData(caseId)
                appendSshCreationLog('info', 'collect', '环境上下文刷新完成', {
                  caseId,
                })
              } else {
                throw createFlowError('检查 acli 失败', acliCheckResult.output)
              }

              await completeCaseCreationFlow(caseId, userMessage || description, assistantType)
              appendSshCreationLog('info', 'conversation', '工单创建后续流程完成，开始建立终端会话', {
                caseId,
              })

              cleanupSocket()
              await connectSSH({
                host: sshConfig.host,
                port: sshConfig.port,
                username: sshConfig.username,
                authType: 'password',
                password: sshConfig.password,
                caseId,
              })
              appendSshCreationLog('info', 'terminal', '终端侧全局 SSH 会话建立成功', {
                caseId,
              })

              flowSettled = true
              sshCreationPhase.value = 'done'
              isLoading.value = false
              appendSshCreationLog('info', 'done', 'SSH 集成创建工单流程完成', {
                caseId,
              })
              resolve()
            } catch (error) {
              rejectFlow(error)
            }
          }

          socket.onopen = () => {
            devLog('SSH-CREATE', 'WebSocket 连接已打开')
            sshCreationPhase.value = 'connected'
            clearAuthTimer()
            appendSshCreationLog('info', 'bridge', 'SSH Bridge 已连接', {
              caseId,
            })

            // 15 秒认证超时
            authTimer = window.setTimeout(() => {
              devLog('SSH-CREATE', '认证超时检查', { phase: sshCreationPhase.value })
              if (sshCreationPhase.value === 'connected' || sshCreationPhase.value === 'acli_check') {
                rejectFlow(createFlowError('SSH 认证超时', '15 秒内未收到认证成功信号'))
              }
            }, SSH_CREATION_AUTH_TIMEOUT_MS)

            // 发送 SSH 连接命令
            const connectMsg = buildConnectMessage({
              host: sshConfig.host,
              port: sshConfig.port,
              username: sshConfig.username,
              auth_type: 'password',
              password: sshConfig.password,
              case_id: caseId,
              // 与 connectSSH 保持同一把会话键：bridge 按 caseID@nodeIP 存会话，
              // 这里不传就只剩 caseID，日志收集按 IP 查找只能靠 address 兜底，极易 session_missing。
              node_ip: sshConfig.host.trim(),
            })
            devLog('SSH-CREATE', '发送 SSH 连接命令', { host: sshConfig.host, port: sshConfig.port, caseId })
            socket.send(connectMsg)
          }

          socket.onmessage = (e) => {
            devLog('SSH-CREATE', '收到 WebSocket 消息', { raw: e.data })

            let msg: TerminalWsMessage
            try {
              msg = JSON.parse(String(e.data || ''))
              devLog('SSH-CREATE', '解析后', { type: msg.type, case_id: msg.case_id, output: msg.output?.substring(0, 100) })
            } catch (parseErr) {
              devLog('SSH-CREATE', 'ERROR: JSON 解析失败', parseErr)
              return
            }

            // WebSocket 保活心跳：收到 ping 立即回复 pong
            if (msg.type === 'ping') {
              const pongMsg = JSON.stringify({ type: 'pong', pong: msg.ping })
              socket.send(pongMsg)
              devLog('SSH-CREATE', '收到 ping，已回复 pong', { ping: msg.ping })
              return
            }

            if (msg.case_id && msg.case_id !== caseId) {
              devLog('SSH-CREATE', '忽略其他 case_id', { expected: caseId, actual: msg.case_id })
              return
            }

            if (msg.type === 'ssh_connected') {
              devLog('SSH-CREATE', 'SSH 连接成功')
              clearAuthTimer()
              appendSshCreationLog('info', 'ssh', '目标主机 SSH 认证成功', {
                caseId,
                host: sshConfig.host,
                username: sshConfig.username,
              })
              void continueAfterConnected()

            } else if (msg.type === 'ssh_output' && msg.output) {
              if (!pendingCommand) return

              pendingCommand.buffer += msg.output
              if (!pendingCommand.firstChunkLogged) {
                pendingCommand.firstChunkLogged = true
                appendSshCreationLog('info', 'command', '收到命令输出片段', {
                  command: pendingCommand.name,
                  outputPreview: msg.output.substring(0, 120),
                })
              }
              devLog('SSH-CREATE', 'ssh_output', {
                phase: sshCreationPhase.value,
                command: pendingCommand.name,
                outputPreview: msg.output.substring(0, 50),
              })

              const result = parseBridgeCommandResult(pendingCommand.buffer, pendingCommand.marker)
              if (result) {
                const currentCommand = pendingCommand
                clearPendingCommand()
                appendSshCreationLog('info', 'command', '命令执行结束', {
                  command: currentCommand.name,
                  exitCode: result.exitCode,
                  outputPreview: result.output.substring(0, 160),
                })
                currentCommand.resolve(result)
              }
            } else if (msg.type === 'ssh_error') {
              appendSshCreationLog('error', 'ssh', 'Bridge 返回 SSH 错误', {
                message: msg.message || '',
                detail: msg.detail || '',
              })
              rejectFlow(createFlowError(msg.message || 'SSH 连接出错', msg.detail || ''))
            }
          }

          socket.onerror = (err) => {
            devLog('SSH-CREATE', 'ERROR: WebSocket 错误', err)
            appendSshCreationLog('error', 'bridge', 'SSH Bridge WebSocket 连接失败')
            rejectFlow(createFlowError('SSH Bridge 未运行', `浏览器无法连接 ${getBridgeUrl()}`))
          }

          socket.onclose = (event) => {
            devLog('SSH-CREATE', 'WebSocket 关闭', { code: event.code, reason: event.reason, phase: sshCreationPhase.value })
            if (!flowSettled && sshCreationPhase.value !== 'done' && sshCreationPhase.value !== 'error') {
              appendSshCreationLog('warn', 'bridge', 'SSH Bridge 连接异常关闭', {
                code: event.code,
                reason: event.reason || '',
              })
              rejectFlow(createFlowError('SSH 连接意外中断'))
            }
          }

        } catch (e: any) {
          const detail = e.response?.data?.detail || e.message
          sshCreationError.value = { message: '创建工单失败', detail }
          sshCreationPhase.value = 'error'
          isLoading.value = false
          appendSshCreationLog('error', 'case', '创建工单接口失败', { detail })
          reject(createFlowError('创建工单失败', detail))
        }
      })().catch(reject)
    })
  }

  /** 提交采集数据到 Environment API */
  async function submitCollectedData(caseId: string, buffer: Record<string, string>) {
    devLog('submitCollectedData', '开始提交采集数据', {
      caseId,
      hasCluster: Boolean(buffer.cluster),
      hasAlert: Boolean(buffer.alert),
      hasTask: Boolean(buffer.task),
    })

    // 解析并提交集群信息
    if (buffer.cluster) {
      try {
        const cleaned = stripAnsi(buffer.cluster)
        devLog('submitCollectedData', 'cluster 原始输出（截断）', { outputPreview: cleaned.substring(0, 100) })
        const clusterData = parseClusterOutput(cleaned)
        // acli 的 platform info get 未必回版本行：把 SSH 阶段已读到的版本补进来，
        // 保证「环境上下文有版本」不依赖 acli 的输出格式。
        if (!clusterData.hci_version && buffer.hci_version) {
          clusterData.hci_version = buffer.hci_version
        }
        // 节点数不在 `platform info get` 的输出里（2026-10-28 实测），只能由
        // node list 单独采集；采不到时必须把原因写进去，界面显示"未采集 + 原因"，
        // 而不是渲染成 `?节点` 这种既像故障又像 0 的伪数据。
        const nodeCount = parseNodeCount(buffer.nodes, buffer.nodes_error)
        if (nodeCount.count !== null) {
          clusterData.host_count = String(nodeCount.count)
        } else {
          clusterData.node_count_error = nodeCount.error
        }
        devLog('submitCollectedData', 'cluster 解析成功', {
          keys: Object.keys(clusterData || {}),
          hostCount: clusterData.host_count,
          nodeCountError: nodeCount.error,
        })
        await environmentApi.upsert(caseId, 'cluster', clusterData)
        devLog('submitCollectedData', 'cluster upsert 成功', { caseId })
      } catch (e) {
        console.error('[submitCollectedData][cluster] 提交失败:', e)
      }
    } else {
      console.warn('[submitCollectedData][cluster] buffer 为空，跳过')
    }

    // 解析并提交告警
    if (buffer.alert) {
      try {
        const cleaned = stripAnsi(buffer.alert)
        devLog('submitCollectedData', 'alert 原始输出（截断）', { outputPreview: cleaned.substring(0, 100) })
        const parsed = parseJsonOutput(cleaned)
        devLog('submitCollectedData', 'alert 解析类型', { type: typeof parsed, isArray: Array.isArray(parsed) })

        // 兼容纯数组和 {entities:[...]} / {alerts:[...]} 包装格式
        let alertList: unknown[] | null = null
        if (Array.isArray(parsed)) {
          alertList = parsed
        } else if (parsed && typeof parsed === 'object') {
          const obj = parsed as Record<string, unknown>
          const candidate = obj['entities'] ?? obj['alerts'] ?? obj['data'] ?? null
          if (Array.isArray(candidate)) alertList = candidate
        }

        if (alertList !== null) {
          await environmentApi.upsert(caseId, 'alert', { alerts: alertList })
          devLog('submitCollectedData', 'alert upsert 成功', { count: alertList.length })
        } else {
          // 即使无法解析为列表，也以原始文本提交，确保数据不丢失
          console.warn('[submitCollectedData][alert] 无法解析为列表，以原始输出提交')
          await environmentApi.upsert(caseId, 'alert', { raw_output: cleaned, parse_error: '无法提取 alert 列表' })
        }
      } catch (e) {
        console.error('[submitCollectedData][alert] 提交失败:', e)
      }
    } else {
      console.warn('[submitCollectedData][alert] buffer 为空，跳过')
    }

    // 解析并提交任务
    if (buffer.task) {
      try {
        const cleaned = stripAnsi(buffer.task)
        devLog('submitCollectedData', 'task 原始输出（截断）', { outputPreview: cleaned.substring(0, 100) })
        const parsed = parseJsonOutput(cleaned)
        devLog('submitCollectedData', 'task 解析类型', { type: typeof parsed, isArray: Array.isArray(parsed) })

        // 兼容纯数组和 {entities:[...]} / {tasks:[...]} 包装格式
        let taskList: unknown[] | null = null
        if (Array.isArray(parsed)) {
          taskList = parsed
        } else if (parsed && typeof parsed === 'object') {
          const obj = parsed as Record<string, unknown>
          const candidate = obj['entities'] ?? obj['tasks'] ?? obj['data'] ?? null
          if (Array.isArray(candidate)) taskList = candidate
        }

        if (taskList !== null) {
          await environmentApi.upsert(caseId, 'task', { tasks: taskList })
          devLog('submitCollectedData', 'task upsert 成功', { count: taskList.length })
        } else {
          console.warn('[submitCollectedData][task] 无法解析为列表，以原始输出 upsert')
          await environmentApi.upsert(caseId, 'task', { raw_output: cleaned, parse_error: '无法提取 task 列表' })
        }
      } catch (e) {
        console.error('[submitCollectedData][task] 提交失败:', e)
      }
    } else {
      console.warn('[submitCollectedData][task] buffer 为空，跳过')
    }

    devLog('submitCollectedData', '所有数据提交完成', { caseId })
  }

  /**
   * 解析 acli platform info get 输出
   *
   * acli platform info get 输出格式为 ini 风格：
   *   [section]
   *   key=value
   *   key=value
   *   ...
   * 同时包含若干自由文本行（版本号行、内核行、历史记录行、Shell 提示符行）
   *
   * Bridge 命令实际包含 DONE marker：
   *   acli platform info get; status=$?; printf '\n__HCI_DONE_...__:%s\n' "$status"
   * 因此输出中还会包含 marker 行和命令回显行。
   */
  /**
   * 从 `acli --formatter json platform node list` 提取节点数。
   *
   * 返回 count=null 时必须带可读原因：该命令在 acli 1.0.0 + HCI 6.11 上会因
   * `open /sys/fs/cgroup/cpu/cpuset.cpus` 失败而只输出一行 error，
   * 不能让"没采到"看起来像"0 个节点"。
   */
  function parseNodeCount(raw?: string, rawError?: string): { count: number | null; error: string } {
    const source = (raw || '').trim()
    if (!source) {
      const reason = (rawError || '').trim()
      return {
        count: null,
        error: reason
          ? `节点清单未采集：${reason.slice(0, 300)}`
          : '节点清单未采集（命令未执行或未返回输出）',
      }
    }
    const parsed = parseJsonOutput(stripAnsi(source))
    const data = Array.isArray(parsed) ? parsed : (parsed as Record<string, unknown> | null)?.data
    if (Array.isArray(data)) {
      return { count: data.length, error: '' }
    }
    // 命令 exit 0 但输出不是清单 JSON：把首行原文带出来，避免只报"解析失败"。
    const firstLine =
      stripAnsi(source)
        .split('\n')
        .map((line) => line.trim())
        .find(Boolean) || '无输出'
    return { count: null, error: `节点清单解析失败：${firstLine.slice(0, 300)}` }
  }

  function parseClusterOutput(output: string): Record<string, unknown> {
    const cleaned = stripAnsi(output)
    const result: Record<string, unknown> = {}
    const lines = cleaned.split('\n')

    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line) continue

      // 1. 跳过 DONE marker 行（__HCI_DONE_xxx__:0 格式）
      if (line.startsWith('__HCI_DONE_')) continue

      // 2. 跳过命令回显行（包含完整命令字符串）
      if (line.includes('printf') || line.includes('__HCI_DONE_') || line.startsWith('acli ')) continue

      // 3. 跳过 Shell 提示符行（Sangfor:xxx # 格式）
      if (/^Sangfor:/.test(line)) continue

      // 4. 跳过历史记录行（update 日志，格式为 "YYYY-MM-DD HH:MM:SS  update | ..."）
      if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\s+update/.test(line)) continue

      // 5. 跳过 section 标题行 [xxx]
      if (/^\[.+\]$/.test(line)) continue

      // 6. 解析 key=value 行（acli 的主要格式）
      const eqIdx = line.indexOf('=')
      if (eqIdx > 0) {
        const key = line.slice(0, eqIdx).trim()
        const value = line.slice(eqIdx + 1).trim()
        // key 必须是合法标识符（字母、数字、下划线），排除误匹配
        if (/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key)) {
          result[key] = value
          continue
        }
      }

      // 7. 提取特殊自由文本行：版本号行（如 "6.10.0_R2"）
      if (/^\d+\.\d+\.\d+/.test(line) && !result['hci_version']) {
        result['hci_version'] = line.trim()
        continue
      }

      // 8. 提取内核信息行（Linux xxx ...）
      if (line.startsWith('Linux ') && !result['kernel']) {
        result['kernel'] = line.trim()
        continue
      }

      // 9. 提取 build 时间行（build YYYY-MM-DD ...）
      if (line.startsWith('build ') && !result['build_time']) {
        result['build_time'] = line.trim()
        continue
      }
    }

    devLog('parseClusterOutput', '解析完成', { keys: Object.keys(result) })
    return result
  }

  // stripAnsi / parseJsonOutput 已从 @/api/terminal 引入，避免实现漂移

  /** 取消 SSH 创建流程 */
  function cancelSSHCreation() {
    if (sshCreationPhase.value !== 'idle') {
      appendSshCreationLog('warn', 'flow', '用户取消 SSH 集成创建工单流程', {
        phase: sshCreationPhase.value,
      })
    }
    if (sshCreationSocket.value) {
      sshCreationSocket.value.close()
      sshCreationSocket.value = null
    }
    sshCreationPhase.value = 'idle'
    sshCreationError.value = null
    isLoading.value = false
  }

  /** 无 SSH 创建工单 */
  async function createCaseWithoutSSH(template: CaseTemplate, assistantType?: string) {
    showCaseTemplate.value = false
    isLoading.value = true
    try {
      const res = await caseApi.create({
        client_id: clientId,
        title: template.title,
        description: template.description,
        assistant_type: assistantType || selectedAssistant.value || undefined,
      })
      completeOfflineCaseCreation(res.data)
      navigateToOfflineDiagnosis(res.data.case_id)
    } catch (e: any) {
      addSystemMessage(`创建工单失败: ${e.response?.data?.detail || e.message}`)
    } finally {
      isLoading.value = false
      pendingUserMessage.value = ''
    }
  }

  /** SSE 网络中断后，用最近一次用户消息重新发起诊断（保留会话上下文）。 */
  async function retryLastMessage() {
    const text = lastUserMessageText.value
    if (!text) return
    sseNetworkError.value = null
    try {
      await streamAIResponse(text)
    } catch (e: any) {
      // streamAIResponse 内部已处理 UI 提示，这里仅避免未捕获拒绝冒泡
      console.warn('[retryLastMessage] 重试失败:', e)
    }
  }

  return {
    messages,
    currentCase,
    conversationId,
    isLoading,
    isStreaming,
    existingCases,
    hasActiveCase,
    isCaseClosed,
    // 诊断阶段
    diagnosticStage,
    // 排障前置门禁（bridge 可打开 + SSH 已连接）
    troubleshootGateVisible,
    troubleshootGateStage,
    troubleshootGateBridgeStatus,
    troubleshootGateBridgeUrl,
    troubleshootGateCaseId,
    troubleshootGateReasonText,
    recheckTroubleshootGateBridge,
    confirmTroubleshootGate,
    cancelTroubleshootGate,
    chooseOfflineTroubleshoot,
    troubleshootGateBlockedSend,
    // 日志收集（HCI 侧 acli log_collect）
    logCollectVisible,
    // 工作区三栏布局（中央 / 左面板 / 右面板）
    viewportWidth,
    workspaceLayout,
    leftPanelWidth,
    rightPanelWidth,
    isLeftPanelOpen,
    isRightPanelOpen,
    leftPanelTab,
    collapseLeftPanel,
    rightPanelTab,
    isTerminalVisible,
    isCenterCollapsed,
    showTerminalReplay,
    terminalReplayCaseId,
    openTerminalReplay,
    closeTerminalReplay,
    setViewportWidth,
    setLeftPanelPreferred,
    setRightPanelPreferred,
    isPanelResizing,
    setPanelResizing,
    logCollectCaseId,
    logCollectCaseOwned,
    logCollectCaseClaimable,
    logCollectCaseClaimBlockedReason,
    logCollectClaiming,
    logCollectClaimedTasks,
    claimLogCollectCase,
    logCollectCaseDialogVisible,
    logCollectCaseLoading,
    logCollectActiveTask,
    logCollectResumeTaskId,
    lastSshHost,
    setLastSshHost,
    showLogCollectGuide,
    openLogCollect,
    closeLogCollect,
    openLogCollectForTask,
    setLogCollectActiveTask,
    openLogCollectCaseDialog,
    closeLogCollectCaseDialog,
    confirmLogCollectCase,
    syncLogCollectCaseEntry,
    takeoverLogCollectCase,
    logCollectCaseState,
    logCollectActiveClient,
    logCollectClients,
    logCollectIsActiveClient,
    logCollectRequiresTakeover,
    logCollectEntryDeniedReason,
    logCollectActiveTicket,
    logCollectNeedsNodeProbe,
    logCollectEntryTasks,
    logCollectSyncingEntry,
    logCollectTakingOver,
    dismissLogCollectGuide,
    // 本地日志补采（诊断未完成时的兜底通道）
    bridgeLogUploadHint,
    markDiagnosticIncomplete,
    clearBridgeLogUploadHint,
    uploadBridgeLogs,
    // SSE 网络中断可重试
    sseNetworkError,
    retryLastMessage,
    // 浏览器侧异常上报
    reportClientError,
    showAssistantSelector,
    assistants,
    selectedAssistant,
    pendingCase,
    showPendingDialog,
    resumePendingCase,
    closePendingCase,
    handleCloseCase,
    showCaseTemplate,
    caseTemplate,
    pendingUserMessage,
    caseCreateDialogBridgeStatus,
    sshConnectDialogBridgeStatus,
    confirmCreateCase,
    cancelCreateCase,
    showHistoryDrawer,
    historyMessages,
    historyCase,
    historyLoading,
    openHistoryDrawer,
    closeHistoryDrawer,
    loadHistoryMessages,
    switchToCase,
    // 终端
    showTerminalSidebar,
    terminalInputCommand,
    assistantDraftText,
    sendCommandToTerminal,
    clearTerminalInput,
    setAssistantDraftText,
    clearAssistantDraftText,
    openTerminalSidebar,
    closeTerminalSidebar,
    checkAndOpenTerminal,
    // 命令自动执行与终端交互模式
    autoExecuteMode,
    setAutoExecuteMode,
    terminalMode,
    setTerminalMode,
    setTerminalHeaderMode,
    // Bridge 状态
    bridgeStatus,
    // 统一 SSH 连接弹框
    sshFlowDialogVisible,
    sshFlowDialogCaseId,
    sshFlowDialogMode,
    sshFlowDialogAssistantType,
    openSshFlowDialog,
    closeSshFlowDialog,
    createCaseAndOpenSsh,
    // 全局 SSH 连接状态和方法
    sshWebSocket,
    sshConnectionState,
    sshCurrentConfig,
    sshErrorMessage,
    sshOutputBuffer,
    sshTerminalOutputEvent,
    sshTerminalOutputChunk,
    sshTerminalNotice,
    bridgeInstanceId,
    bridgeVersion,
    sshCommandConsumer,
    connectSSH,
    disconnectSSH,
    reconnectSSHSilent,
    checkAndSyncAcli,
    forwardBridgeLog,
    importBridgeLogsToCase,
    sendSSHCommand,
    sendSSHRawInput,
    sendSSHInjectCommand,
    sendSSHResize,
    // 文件下载（右栏独立页签，与 SSH 终端共用面板）
    openSftpPanel,
    sftpRemoteDir,
    sftpParentDir,
    sftpEntries,
    sftpDownloadDir,
    sftpListLoading,
    sftpListError,
    sftpListTruncated,
    sftpTransfer,
    sftpList,
    sftpDownload,
    sftpCancelDownload,
    // Agent 模式：高风险操作确认
    pendingConfirm,
    handleConfirmResult,
    // T-E7: ops-agent 交互请求卡片
    pendingInteractive,
    clearInteractiveRequest: () => { pendingInteractive.value = null },
    // T-TOOL-18: 命令执行确认卡片
    pendingExecConfirm,
    clearExecConfirm: () => { pendingExecConfirm.value = null },
    confirmAgentExec,
    resumeOpsAgentStream,
    initialize,
    sendMessage,
    startNewConversation,
    // 环境数据采集
    collectionState,
    collectionProgress,
    environmentData,
    environmentContext,
    collectEnvironmentData,
    refreshEnvironmentData,
    submitEnvironmentData,
    submitCollectedData,
    completeCaseCreationFlow,
    completeOfflineCaseCreation,
    // SSH 连接状态（创建工单时）
    sshCreationPhase,
    sshCreationError,
    sshCreationFlowId,
    sshCreationLogs,
    acliAvailable,
    connectSSHAndCreateCase,
    createCaseWithoutSSH,
    cancelSSHCreation,
    // SSH 认证超时清理（供 SshFlowPanel onBeforeUnmount 调用）
    clearSshAuthTimer,
  }
})
