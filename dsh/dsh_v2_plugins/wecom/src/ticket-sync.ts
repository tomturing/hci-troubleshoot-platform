import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const TICKET_ID_PATTERN = /^Q\d{13}$/u
const RUNNING_PHASES = new Set(['queued', 'fetching', 'extracting'])
const TERMINAL_PHASES = new Set(['ready', 'failed', 'cancelled', 'interrupted'])
const INTERNAL_POLL_INTERVAL_MS = 2_000
const USER_PROGRESS_INTERVAL_MS = 3 * 60 * 1_000
const SYNC_META_FILE = '.sync-meta.json'

const COMPONENT_LABELS: Record<string, string> = {
  client: '客户端日志',
  guest: '虚拟机OS日志',
  vdc: 'VDC日志',
  sbc: 'SBC服务器日志',
  pc: 'PC纳管服务器日志',
  iom: 'IOM日志',
  aspace: 'aspace日志',
  other: 'Other日志',
}

const OS_LABELS: Record<string, string> = {
  windows: 'Windows',
  linux: 'Linux',
  mac: 'macOS',
  'debian-client': 'Debian 瘦终端',
  'android-client': 'Android 瘦终端',
  'tci-client': 'TCI 胖终端',
  iphone: 'iPhone 客户端',
  aphone: '安卓手机客户端',
}

export interface TicketClassificationRequired {
  reason?: string
  component?: string
  os?: string
  roots?: string[]
  ipCandidates?: string[]
  candidates?: Array<{ component?: string; os?: string; roots?: string[] }>
  classificationEvidence?: string[]
  [key: string]: unknown
}

export type TicketDirectoryState =
  | { kind: 'ready' }
  | { kind: 'empty' }
  | { kind: 'classification-required'; classification: TicketClassificationRequired }

export interface TicketSyncJobSnapshot {
  ticketId: string
  phase: string
  message?: string | null
  receivedBytes?: number
  totalBytes?: number
  extractedBytes?: number
  fileCount?: number
  currentArchive?: string | null
  errorCode?: string | null
  classification?: TicketClassificationRequired | null
}

export interface TicketSyncCallbacks {
  /** 任务受理后立即回显，不等待下一次进度轮询。 */
  onAccepted(snapshot: TicketSyncJobSnapshot, created: boolean): Promise<void>
  /** 运行超过三分钟仍未完成时回显一次进度。 */
  onProgress(snapshot: TicketSyncJobSnapshot): Promise<void>
  /** 终态一到立即回显；不会再触发后续定时进度。 */
  onTerminal(snapshot: TicketSyncJobSnapshot): Promise<void>
}

export function isTicketId(value: string): boolean {
  return TICKET_ID_PATTERN.test(value)
}

export function isMissingTicketDirectoryError(error: unknown, ticketId: string): boolean {
  if (!(error instanceof Error) || !isTicketId(ticketId)) return false
  return error.message.includes(`找不到 ${JSON.stringify(ticketId)}`)
}

export function formatBytes(value: number | undefined): string | undefined {
  if (!Number.isFinite(value) || value === undefined || value < 0) return undefined
  if (value < 1024) return `${value} B`
  const units = ['KiB', 'MiB', 'GiB', 'TiB']
  let amount = value
  let index = -1
  do {
    amount /= 1024
    index += 1
  } while (amount >= 1024 && index < units.length - 1)
  return `${amount.toFixed(amount >= 10 ? 1 : 2)} ${units[index]}`
}

export function formatTicketSyncProgress(snapshot: TicketSyncJobSnapshot): string {
  const phase = phaseLabel(snapshot.phase)
  const lines = [`【日志同步进展：${snapshot.ticketId}`, `当前阶段：${phase}`]
  const downloaded = formatBytes(snapshot.receivedBytes)
  const total = formatBytes(snapshot.totalBytes)
  if (downloaded !== undefined && total !== undefined && snapshot.totalBytes && snapshot.totalBytes > 0) {
    lines.push(`已下载：${downloaded}/${total}`)
  } else if (downloaded !== undefined) {
    lines.push(`已下载：${downloaded}`)
  }
  const extracted = formatBytes(snapshot.extractedBytes)
  if (extracted !== undefined) lines.push(`已解压：${extracted}`)
  if (Number.isFinite(snapshot.fileCount) && snapshot.fileCount !== undefined) {
    lines.push(`已处理文件：${snapshot.fileCount}`)
  }
  if (snapshot.currentArchive) lines.push(`当前归档：${snapshot.currentArchive}`)
  if (snapshot.message) lines.push(`说明：${snapshot.message}`)
  return `${lines.join('\n')}】`
}

export function formatTicketSyncAccepted(snapshot: TicketSyncJobSnapshot, created: boolean): string {
  const action = created ? '已触发' : '已接入正在运行的同步任务，未重复触发'
  return `【日志同步${action}：${snapshot.ticketId}\n当前阶段：${phaseLabel(snapshot.phase)}\n已开始跟踪同步和解压进度；同步完成后将立即开始排障分析。】`
}

export function formatTicketSyncClassificationFailure(
  ticketId: string,
  classification: TicketClassificationRequired,
): string {
  const lines = [
    `【日志同步未完成：${ticketId}`,
    '当前状态：同步失败',
    '原因：归档内容无法自动归类，请确认 HCI/VDI 类型并补充组件、端类型或实例信息后重试',
  ]
  if (typeof classification.reason === 'string' && classification.reason.trim()) {
    lines.push(`归类失败：${classification.reason.trim()}`)
  }
  const component = typeof classification.component === 'string' ? classification.component : undefined
  const osType = typeof classification.os === 'string' ? classification.os : undefined
  if (component !== undefined || osType !== undefined) {
    const label = [component === undefined ? undefined : COMPONENT_LABELS[component] ?? component,
      osType === undefined ? undefined : OS_LABELS[osType] ?? osType].filter(Boolean).join(' / ')
    lines.push(`候选组件：${label}`)
  }
  const candidates = Array.isArray(classification.candidates) ? classification.candidates : []
  if (candidates.length > 0) {
    const formatted = candidates.map(item => {
      const name = item.component === undefined
        ? ''
        : COMPONENT_LABELS[item.component] ?? item.component
      const os = item.os === undefined ? '' : OS_LABELS[item.os] ?? item.os
      const parts = [name, os].filter(Boolean).join(' / ')
      return parts || '未知组件'
    })
    lines.push(`候选组合：${formatted.join('；')}`)
  }
  if (Array.isArray(classification.roots) && classification.roots.length > 0) {
    lines.push(`候选根目录：${classification.roots.join('、')}`)
  }
  if (Array.isArray(classification.ipCandidates) && classification.ipCandidates.length > 0) {
    lines.push(`候选 IP：${classification.ipCandidates.join('、')}`)
  }
  lines.push('本次未开始排障分析，请到日志平台（http://acli.sangfor.com.cn:5888/）补充归类后重新发送原排障消息。')
  return `${lines.join('\n')}】`
}

/** 读取工单目录状态：只有 .sync-meta.json（尤其带 classificationRequired）时不能直接进入排障。 */
export async function inspectTicketDirectory(directory: string): Promise<TicketDirectoryState> {
  let entries: string[]
  try {
    entries = (await readdir(directory, { withFileTypes: true })).map(entry => entry.name)
  } catch {
    return { kind: 'empty' }
  }
  if (entries.some(name => name !== SYNC_META_FILE && !name.startsWith(`${SYNC_META_FILE}.`))) {
    return { kind: 'ready' }
  }
  try {
    const raw = await readFile(join(directory, SYNC_META_FILE), 'utf8')
    const parsed = JSON.parse(raw) as { classificationRequired?: unknown }
    if (typeof parsed === 'object' && parsed !== null
      && typeof parsed.classificationRequired === 'object' && parsed.classificationRequired !== null) {
      return {
        kind: 'classification-required',
        classification: parsed.classificationRequired as TicketClassificationRequired,
      }
    }
  } catch {
    // 元数据缺失或损坏时按空目录处理，交由 ticket-sync 重新确认。
  }
  return { kind: 'empty' }
}

export function formatTicketSyncTerminal(snapshot: TicketSyncJobSnapshot): string {
  if (snapshot.phase === 'ready') {
    const detail = snapshot.message ? `\n${snapshot.message}` : ''
    return `【日志同步完成：${snapshot.ticketId}${detail}\n日志目录已就绪，现开始按照原问题进行排障分析。】`
  }
  if (snapshot.errorCode === 'vdi-classification-required' && snapshot.classification) {
    return formatTicketSyncClassificationFailure(snapshot.ticketId, snapshot.classification)
  }
  if (snapshot.errorCode === 'not-found') {
    return `【日志同步失败：${snapshot.ticketId}

原因：日志不存在，日志源服务器未找到该工单的日志归档。

请在本机找到日志后，人工上传到平台：

1. 云小服日志收集客户端自动收集：
   C:\\Users\\<你>\\AppData\\Local\\Temp\\hci-log-collect\\<工单号>.zip

2. ACLI 后台手动收集：
   HCI 后台：
   /sf/data/local/acli/tmp/data/log_collect/<工单号>.zip

3. VDI 组件日志：
   请根据实际组件获取对应日志。

日志平台：
http://acli.sangfor.com.cn:5888/

上传完成后，请重新发送原排障消息。
本次未开始排障分析。】`
  }
  if (snapshot.errorCode === 'low-disk' || snapshot.errorCode === 'no-space') {
    return `【日志同步失败：${snapshot.ticketId}

原因：日志服务器空间不足，无法继续下载或解压日志。

请联系接口人清理日志平台空间，完成后重新发送原排障消息。
本次未开始排障分析。】`
  }
  const detail = [snapshot.errorCode, snapshot.message].filter(Boolean).join('：')
  return `【日志同步未完成：${snapshot.ticketId}\n当前状态：${phaseLabel(snapshot.phase)}${detail ? `\n原因：${detail}` : ''}\n本次未开始排障分析，请处理同步问题后重试。】`
}

function phaseLabel(phase: string): string {
  switch (phase) {
    case 'queued': return '排队中'
    case 'fetching': return '正在下载日志归档'
    case 'extracting': return '正在解压并合并日志'
    case 'ready': return '同步完成'
    case 'failed': return '同步失败'
    case 'cancelled': return '已取消'
    case 'interrupted': return '服务重启导致中断'
    default: return phase || '未知'
  }
}

function jobsUrl(baseUrl: string, ticketId: string): string {
  return `${baseUrl.replace(/\/+$/u, '')}/jobs/${encodeURIComponent(ticketId)}`
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const raw = await response.text()
  let payload: unknown
  try {
    payload = raw ? JSON.parse(raw) : {}
  } catch {
    payload = {}
  }
  if (!response.ok) {
    const message = typeof payload === 'object' && payload !== null && 'message' in payload
      ? String((payload as { message?: unknown }).message)
      : `HTTP ${response.status}`
    throw new Error(`ticket-sync 请求失败：${message}`)
  }
  if (typeof payload !== 'object' || payload === null) throw new Error('ticket-sync 返回了无效响应')
  return payload as Record<string, unknown>
}

function snapshot(payload: Record<string, unknown>, ticketId: string): TicketSyncJobSnapshot {
  const classification = payload.classification
  return {
    ticketId: typeof payload.ticketId === 'string' ? payload.ticketId : ticketId,
    phase: typeof payload.phase === 'string' ? payload.phase : 'unknown',
    ...(typeof payload.message === 'string' ? { message: payload.message } : {}),
    ...(typeof payload.receivedBytes === 'number' ? { receivedBytes: payload.receivedBytes } : {}),
    ...(typeof payload.totalBytes === 'number' ? { totalBytes: payload.totalBytes } : {}),
    ...(typeof payload.extractedBytes === 'number' ? { extractedBytes: payload.extractedBytes } : {}),
    ...(typeof payload.fileCount === 'number' ? { fileCount: payload.fileCount } : {}),
    ...(typeof payload.currentArchive === 'string' ? { currentArchive: payload.currentArchive } : {}),
    ...(typeof payload.errorCode === 'string' ? { errorCode: payload.errorCode } : {}),
    ...(typeof classification === 'object' && classification !== null
      ? { classification: classification as TicketClassificationRequired }
      : {}),
  }
}

async function getJob(baseUrl: string, ticketId: string): Promise<TicketSyncJobSnapshot> {
  const response = await fetch(jobsUrl(baseUrl, ticketId), { signal: AbortSignal.timeout(10_000) })
  return snapshot(await readJson(response), ticketId)
}

/**
 * 触发并等待一个 ticket-sync 任务。
 *
 * 整个生命周期由调用方 await，禁止创建脱离请求的后台轮询任务；终态回调返回后
 * 才允许调用方继续解析工作区并启动排障，因此完成消息天然先于排障消息。
 */
export async function syncTicketAndWait(
  baseUrl: string,
  ticketId: string,
  callbacks: TicketSyncCallbacks,
): Promise<boolean> {
  if (!baseUrl.trim()) throw new Error('未配置 ticket-sync 地址')
  if (!isTicketId(ticketId)) throw new Error(`工单号格式不支持自动同步：${ticketId}`)

  let created = true
  let current: TicketSyncJobSnapshot
  const response = await fetch(`${baseUrl.replace(/\/+$/u, '')}/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticketId }),
    signal: AbortSignal.timeout(10_000),
  })
  if (response.status === 409) {
    created = false
    current = await getJob(baseUrl, ticketId)
    await callbacks.onAccepted(current, false)
  } else {
    current = snapshot(await readJson(response), ticketId)
    // 202 受理响应一到就回显，不能等第一次 GET 或下一轮进度轮询。
    await callbacks.onAccepted(current, true)
    current = await getJob(baseUrl, ticketId)
  }
  if (TERMINAL_PHASES.has(current.phase)) {
    await callbacks.onTerminal(current)
    return current.phase === 'ready'
  }

  let lastUserProgressAt = Date.now()
  while (RUNNING_PHASES.has(current.phase) || !TERMINAL_PHASES.has(current.phase)) {
    await delay(INTERNAL_POLL_INTERVAL_MS)
    current = await getJob(baseUrl, ticketId)
    if (TERMINAL_PHASES.has(current.phase)) {
      // 终态在这里优先收口；循环不再进入任何后续进度分支。
      await callbacks.onTerminal(current)
      return current.phase === 'ready'
    }
    if (Date.now() - lastUserProgressAt >= USER_PROGRESS_INTERVAL_MS) {
      await callbacks.onProgress(current)
      lastUserProgressAt = Date.now()
    }
  }

  await callbacks.onTerminal(current)
  return current.phase === 'ready'
}
