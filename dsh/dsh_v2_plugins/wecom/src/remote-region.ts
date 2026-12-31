import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { isAbsolute, join, posix } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** 支持的区域标识：sz 为深圳本地节点，my 为马来远端节点。 */
export type TicketRegion = 'sz' | 'my'

/** 远端区域路由配置（默认关闭，确保不影响深圳现网）。 */
export interface RemoteRegionConfig {
  readonly enabled: boolean
  readonly mountRoot: string
  readonly remoteTicketsRoot: string
  readonly sshAlias: string
  readonly sshConfigPath: string
  readonly groupAllowlist: ReadonlySet<string>
  readonly cacheTtlMs: number
  readonly failureBackoffMs: number
  readonly failureThreshold: number
  readonly probeTimeoutMs: number
  readonly keepaliveEnabled: boolean
  readonly keepaliveIntervalMs: number
  readonly metadataUrl?: string
  readonly metadataToken?: string
}

/** 远端工单目录探测结果。 */
export interface RemoteTicketProbeResult {
  readonly exists: boolean
  readonly latencyMs: number
  readonly error?: string
  readonly probeMethod?: 'ssh' | 'http'
  readonly killed?: boolean
  readonly signal?: string
  readonly exitCode?: number | string
  readonly stderr?: string
}

/** 远端探测函数签名（支持测试注入）。 */
export type RemoteTicketProber = (
  remotePath: string,
  config: RemoteRegionConfig,
  traceId: string,
) => Promise<RemoteTicketProbeResult>

/** 跨区域路由可观测性指标快照。 */
export interface RemoteRegionMetrics {
  totalRoutes: number
  localHits: number
  remoteHits: number
  remoteMisses: number
  remoteSkipped: number
  remoteErrors: number
  circuitBreakerTrips: number
  consecutiveFailures: number
  lastProbeLatencyMs: number
  remoteHealthy: boolean
}

const DEFAULT_MOUNT_ROOT = '/home/dsh/remote-mounts/my/tickets'
const DEFAULT_REMOTE_TICKETS_ROOT = '/sf/tickets'
const DEFAULT_SSH_ALIAS = 'my-acli'
const DEFAULT_SSH_CONFIG_PATH = '/tmp/dsh-ssh/config'
const DEFAULT_CACHE_TTL_MS = 30_000
const DEFAULT_FAILURE_BACKOFF_MS = 60_000
const DEFAULT_FAILURE_THRESHOLD = 3
const DEFAULT_PROBE_TIMEOUT_MS = 15_000
const DEFAULT_KEEPALIVE_INTERVAL_MS = 120_000

const SAFE_RELATIVE_SEGMENT = /^[A-Za-z0-9._-]+$/u
/** 精确匹配马来工单号（GQ + 8位以上数字，前后为非字母数字边界），避免误匹配普通文本中的 GQ。 */
const MY_TICKET_PATTERN = /(?:^|[^A-Za-z0-9])(GQ\d{8,})(?=[^A-Za-z0-9]|$)/u
/** 精确匹配国内工单号（Q + 8位以上数字，前后为非字母数字边界）。 */
const SZ_TICKET_PATTERN = /(?:^|[^A-Za-z0-9])(Q\d{8,})(?=[^A-Za-z0-9]|$)/u

interface CacheEntry {
  readonly exists: boolean
  readonly expiresAt: number
}

const probeCache = new Map<string, CacheEntry>()
const inFlightProbes = new Map<string, Promise<RemoteTicketProbeResult>>()
let circuitOpenUntil = 0
let keepaliveTimer: NodeJS.Timeout | undefined
let metricsServer: Server | undefined

const metrics: RemoteRegionMetrics = {
  totalRoutes: 0,
  localHits: 0,
  remoteHits: 0,
  remoteMisses: 0,
  remoteSkipped: 0,
  remoteErrors: 0,
  circuitBreakerTrips: 0,
  consecutiveFailures: 0,
  lastProbeLatencyMs: 0,
  remoteHealthy: true,
}

/** 读取远端区域路由的环境变量配置。 */
export function loadRemoteRegionConfig(env: NodeJS.ProcessEnv = process.env): RemoteRegionConfig {
  const enabled = (env.DSH_MY_REMOTE_ENABLED ?? 'false').trim().toLowerCase() === 'true'
  const mountRoot = (env.DSH_MY_MOUNT_ROOT ?? DEFAULT_MOUNT_ROOT).trim() || DEFAULT_MOUNT_ROOT
  const remoteTicketsRoot = (env.DSH_MY_REMOTE_TICKETS_ROOT ?? DEFAULT_REMOTE_TICKETS_ROOT).trim()
    || DEFAULT_REMOTE_TICKETS_ROOT
  const sshAlias = (env.DSH_MY_SSH_ALIAS ?? DEFAULT_SSH_ALIAS).trim() || DEFAULT_SSH_ALIAS
  const sshConfigPath = (env.DSH_MY_SSH_CONFIG ?? DEFAULT_SSH_CONFIG_PATH).trim() || DEFAULT_SSH_CONFIG_PATH
  const allowlistRaw = (env.DSH_MY_GROUP_ALLOWLIST ?? '').trim()
  const groupAllowlist = new Set(
    allowlistRaw
      ? allowlistRaw.split(',').map(item => item.trim()).filter(Boolean)
      : [],
  )
  const keepaliveEnabled = (env.DSH_MY_KEEPALIVE_ENABLED ?? 'true').trim().toLowerCase() !== 'false'
  const metadataUrl = (env.DSH_MY_METADATA_URL ?? '').trim() || undefined
  const metadataToken = (env.DSH_MY_METADATA_TOKEN ?? '').trim() || undefined
  return {
    enabled,
    mountRoot,
    remoteTicketsRoot,
    sshAlias,
    sshConfigPath,
    groupAllowlist,
    cacheTtlMs: parsePositiveInt(env.DSH_MY_CACHE_TTL_MS, DEFAULT_CACHE_TTL_MS),
    failureBackoffMs: parsePositiveInt(env.DSH_MY_FAILURE_BACKOFF_MS, DEFAULT_FAILURE_BACKOFF_MS),
    failureThreshold: parsePositiveInt(env.DSH_MY_FAILURE_THRESHOLD, DEFAULT_FAILURE_THRESHOLD),
    probeTimeoutMs: parsePositiveInt(env.DSH_MY_PROBE_TIMEOUT_MS, DEFAULT_PROBE_TIMEOUT_MS),
    keepaliveEnabled,
    keepaliveIntervalMs: parsePositiveInt(env.DSH_MY_KEEPALIVE_INTERVAL_MS, DEFAULT_KEEPALIVE_INTERVAL_MS),
    ...(metadataUrl === undefined ? {} : { metadataUrl }),
    ...(metadataToken === undefined ? {} : { metadataToken }),
  }
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const value = Number.parseInt(raw.trim(), 10)
  return Number.isFinite(value) && value > 0 ? value : fallback
}

/** 校验用户输入的区域别名（深圳 / 马来 / sz / my）。 */
export function parseTicketRegion(raw: string): TicketRegion | undefined {
  const value = raw.trim().toLowerCase()
  if (value === 'sz' || value === '深圳' || value === 'local' || value === '本地') return 'sz'
  if (value === 'my' || value === '马来' || value === '马来西亚' || value === 'malaysia') return 'my'
  return undefined
}

/**
 * 从文本（工单目录名或企微群名）中精确提取工单号并推断归属区域：
 * - 马来工单号以 GQ + 8位以上数字 开头（如 GQ2026121801063）
 * - 国内工单号以 Q + 8位以上数字 开头（如 Q2026121801063）
 * 采用独立边界匹配，避免群名客户名称中包含 "GQ" / "Q" 导致误判。
 */
export function extractTicketRegionFromText(text: string | undefined): {
  readonly ticketId?: string
  readonly region?: TicketRegion
} {
  if (!text) return {}
  const trimmed = text.trim()
  if (!trimmed) return {}
  const myMatch = MY_TICKET_PATTERN.exec(trimmed)
  if (myMatch?.[1]) {
    return { ticketId: myMatch[1], region: 'my' }
  }
  const szMatch = SZ_TICKET_PATTERN.exec(trimmed)
  if (szMatch?.[1]) {
    return { ticketId: szMatch[1], region: 'sz' }
  }
  return {}
}

/** 群名显式包含马来地域标识（如【马来 Unimas】、马来西亚、Malaysia）。 */
const MY_REGION_HINT_PATTERN = /(?:马来|马来西亚|\bmalaysia\b)/iu

/** 综合目录名与可选群名推断工单区域。
 *
 * 规则：
 * 1. 目录名显式为 GQ 开头（马来工单）时直接判定为 'my'。
 * 2. 目录名为 Q 开头时，若群名命中同号 GQ 工单（马来实际落盘目录常去掉 G 前缀），
 *    或群名显式包含马来地域标识，优先判定为 'my'，避免 domestic_ticket_prefix 短路误路由国内。
 * 3. 其余场景沿用目录名优先、群名兜底的原有逻辑。
 */
export function inferTicketRegion(requestedDirectory: string, chatName?: string): TicketRegion | undefined {
  const fromDirectory = extractTicketRegionFromText(requestedDirectory)
  const fromChatName = extractTicketRegionFromText(chatName)
  if (fromDirectory.region === 'my') return 'my'
  if (fromDirectory.region === 'sz') {
    if (
      fromChatName.region === 'my'
      && fromChatName.ticketId !== undefined
      && fromDirectory.ticketId !== undefined
      && fromChatName.ticketId === `G${fromDirectory.ticketId}`
    ) {
      return 'my'
    }
    if (chatName && MY_REGION_HINT_PATTERN.test(chatName)) {
      return 'my'
    }
    return 'sz'
  }
  if (fromChatName.region !== undefined) return fromChatName.region
  if (chatName && MY_REGION_HINT_PATTERN.test(chatName)) return 'my'
  return undefined
}

/** 判断指定企微群是否允许走马来远端路由（支持灰度白名单隔离）。 */
export function isRemoteRegionEnabledForChat(config: RemoteRegionConfig, chatId?: string): boolean {
  if (!config.enabled) return false
  if (config.groupAllowlist.size === 0) return true
  if (!chatId) return false
  return config.groupAllowlist.has(chatId)
}

/** 校验相对工单目录名，防止路径穿越与命令注入。 */
export function normalizeSafeRelativeTicket(requestedDirectory: string): string | undefined {
  const trimmed = requestedDirectory.trim()
  if (!trimmed || isAbsolute(trimmed)) return undefined
  const parts = trimmed.split(/[/\\]+/u).filter(Boolean)
  if (parts.length === 0) return undefined
  for (const part of parts) {
    if (part === '.' || part === '..' || !SAFE_RELATIVE_SEGMENT.test(part)) return undefined
  }
  return parts.join('/')
}

/** 校验并确保 OpenSSH ControlMaster 长连接可用；若失效则尝试清理后重建。 */
export async function ensureRemoteControlMaster(config: RemoteRegionConfig, traceId: string): Promise<boolean> {
  const connectTimeoutSec = Math.max(1, Math.min(10, Math.ceil(config.probeTimeoutMs / 1000)))
  try {
    await execFileAsync(
      'ssh',
      ['-F', config.sshConfigPath, '-O', 'check', config.sshAlias],
      { timeout: 3_000, maxBuffer: 16 * 1024 },
    )
    return true
  } catch {
    // 先清理可能残留的僵死 ControlMaster socket，避免后续复用卡死
    await cleanupStaleControlMaster(config, traceId)
  }

  try {
    await execFileAsync(
      'ssh',
      [
        '-MNf',
        '-F', config.sshConfigPath,
        '-o', 'BatchMode=yes',
        '-o', 'ControlMaster=yes',
        '-o', 'ControlPersist=10m',
        '-o', `ConnectTimeout=${connectTimeoutSec}`,
        config.sshAlias,
      ],
      { timeout: config.probeTimeoutMs, maxBuffer: 16 * 1024 },
    )
    logRemoteEvent('keepalive_connected', { traceId, sshAlias: config.sshAlias })
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logRemoteEvent('keepalive_error', { traceId, sshAlias: config.sshAlias, error: message })
    return false
  }
}

/** 清理僵死的 OpenSSH ControlMaster socket，实现连接自愈。 */
async function cleanupStaleControlMaster(config: RemoteRegionConfig, traceId: string): Promise<void> {
  try {
    await execFileAsync(
      'ssh',
      ['-F', config.sshConfigPath, '-O', 'exit', config.sshAlias],
      { timeout: 2_000, maxBuffer: 16 * 1024 },
    )
    logRemoteEvent('control_master_cleaned', { traceId, sshAlias: config.sshAlias })
  } catch {
    // socket 本身不存在或已退出时忽略
  }
}

/** 启动马来远端 SSH 长连接保活定时器（由 bridge.start 调用）。 */
export function startRemoteKeepalive(config: RemoteRegionConfig = loadRemoteRegionConfig()): void {
  if (!config.enabled || !config.keepaliveEnabled || config.metadataUrl) return
  if (keepaliveTimer !== undefined) return
  const runCheck = () => {
    void ensureRemoteControlMaster(config, `keepalive-${randomUUID()}`)
  }
  runCheck()
  keepaliveTimer = setInterval(runCheck, config.keepaliveIntervalMs)
  keepaliveTimer.unref()
}

/** 停止马来远端 SSH 长连接保活定时器（由 bridge.stop 调用）。 */
export function stopRemoteKeepalive(): void {
  if (keepaliveTimer !== undefined) {
    clearInterval(keepaliveTimer)
    keepaliveTimer = undefined
  }
}

/** 通过轻量只读 HTTP 元数据接口探测远端工单目录是否存在（架构演进通道）。 */
async function probeViaHttpMetadata(
  remotePath: string,
  config: RemoteRegionConfig,
  traceId: string,
): Promise<RemoteTicketProbeResult> {
  const startedAt = Date.now()
  const ticketName = posix.basename(remotePath)
  try {
    const url = new URL(config.metadataUrl as string)
    url.searchParams.set('ticket', ticketName)
    url.searchParams.set('path', remotePath)
    const headers: Record<string, string> = { 'X-Trace-ID': traceId }
    if (config.metadataToken) {
      headers.Authorization = `Bearer ${config.metadataToken}`
    }
    const resp = await fetch(url.toString(), {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(config.probeTimeoutMs),
    })
    const latencyMs = Date.now() - startedAt
    if (!resp.ok) {
      const responseBody = (await resp.text().catch(() => '')).replace(/\s+/gu, ' ').trim().slice(0, 200)
      const error = `HTTP ${resp.status} ${resp.statusText}`
      logRemoteEvent('probe_error', {
        traceId,
        probeMethod: 'http',
        remotePath,
        latencyMs,
        status: resp.status,
        error,
        ...(responseBody ? { responseBody } : {}),
        consecutiveFailures: metrics.consecutiveFailures + 1,
      })
      return { exists: false, latencyMs, error, probeMethod: 'http' }
    }
    const payload = await resp.json() as { exists?: boolean }
    const exists = Boolean(payload?.exists)
    logRemoteEvent('probe', { traceId, probeMethod: 'http', remotePath, exists, latencyMs })
    return { exists, latencyMs, probeMethod: 'http' }
  } catch (error) {
    const latencyMs = Date.now() - startedAt
    const message = error instanceof Error ? error.message : String(error)
    logRemoteEvent('probe_error', {
      traceId,
      probeMethod: 'http',
      remotePath,
      latencyMs,
      error: message,
      consecutiveFailures: metrics.consecutiveFailures + 1,
    })
    return { exists: false, latencyMs, error: message, probeMethod: 'http' }
  }
}

/** 通过复用 OpenSSH 长连接（BatchMode 免密）轻量探测远端工单目录是否存在。 */
export const defaultRemoteTicketProber: RemoteTicketProber = async (
  remotePath: string,
  config: RemoteRegionConfig,
  traceId: string,
): Promise<RemoteTicketProbeResult> => {
  if (config.metadataUrl) {
    return probeViaHttpMetadata(remotePath, config, traceId)
  }

  const startedAt = Date.now()
  // 使用单引号转义绝对路径，且前置已做白名单字符校验，杜绝 shell 注入
  const quoted = `'${remotePath.replace(/'/gu, "'\\''")}'`
  const connectTimeoutSec = Math.max(1, Math.min(10, Math.ceil(config.probeTimeoutMs / 1000) - 2))
  try {
    const { stdout } = await execFileAsync(
      'ssh',
      [
        '-F', config.sshConfigPath,
        '-o', 'BatchMode=yes',
        '-o', 'ControlMaster=auto',
        '-o', 'ControlPersist=10m',
        '-o', `ConnectTimeout=${connectTimeoutSec}`,
        config.sshAlias,
        `test -d ${quoted} && echo __DSH_MY_EXISTS__ || echo __DSH_MY_MISSING__`,
      ],
      { timeout: config.probeTimeoutMs, maxBuffer: 64 * 1024 },
    )
    const latencyMs = Date.now() - startedAt
    const exists = stdout.includes('__DSH_MY_EXISTS__')
    logRemoteEvent('probe', { traceId, probeMethod: 'ssh', sshAlias: config.sshAlias, remotePath, exists, latencyMs })
    return { exists, latencyMs, probeMethod: 'ssh' }
  } catch (error) {
    const latencyMs = Date.now() - startedAt
    const errObj = error as {
      message?: string
      killed?: boolean
      signal?: string
      code?: number | string
      stderr?: string
    }
    const message = error instanceof Error ? error.message : String(error)
    const stderr = typeof errObj.stderr === 'string' ? errObj.stderr.trim().slice(0, 300) : undefined
    logRemoteEvent('probe_error', {
      traceId,
      probeMethod: 'ssh',
      sshAlias: config.sshAlias,
      remotePath,
      latencyMs,
      error: message,
      ...(errObj.killed === undefined ? {} : { killed: errObj.killed }),
      ...(errObj.signal === undefined ? {} : { signal: errObj.signal }),
      ...(errObj.code === undefined ? {} : { exitCode: errObj.code }),
      ...(stderr ? { stderr } : {}),
      consecutiveFailures: metrics.consecutiveFailures + 1,
    })
    // 超时或异常时尝试清理僵死 ControlMaster socket，防止后续 10 分钟复用请求全部卡死
    await cleanupStaleControlMaster(config, traceId)
    return {
      exists: false,
      latencyMs,
      error: message,
      probeMethod: 'ssh',
      ...(errObj.killed === undefined ? {} : { killed: errObj.killed }),
      ...(errObj.signal === undefined ? {} : { signal: errObj.signal }),
      ...(errObj.code === undefined ? {} : { exitCode: errObj.code }),
      ...(stderr === undefined ? {} : { stderr }),
    }
  }
}

/** 远端工单解析结果（命中时返回本地镜像占位目录与远端真实目录）。 */
export interface RemoteTicketResolution {
  readonly kind: 'found' | 'not_found' | 'unavailable'
  readonly relativeDirectory?: string
  readonly absoluteDirectory?: string
  readonly remoteDirectory?: string
  readonly traceId: string
  readonly reason?: string
  readonly circuitOpen?: boolean
}

/**
 * 探测并绑定马来远端工单目录。
 * 含 TTL 缓存、Singleflight 并发去重与连续失败分级熔断退避。
 */
export async function resolveRemoteTicketDirectory(
  requestedDirectory: string,
  options: {
    readonly config?: RemoteRegionConfig
    readonly chatId?: string
    readonly traceId?: string
    readonly prober?: RemoteTicketProber
    readonly now?: () => number
    readonly ensureLocalMount?: boolean
  } = {},
): Promise<RemoteTicketResolution> {
  const traceId = options.traceId ?? randomUUID()
  const config = options.config ?? loadRemoteRegionConfig()
  const now = options.now ?? (() => Date.now())
  const prober = options.prober ?? defaultRemoteTicketProber

  if (!isRemoteRegionEnabledForChat(config, options.chatId)) {
    return { kind: 'not_found', traceId, reason: '马来远端分析未对当前会话开启' }
  }

  const normalized = normalizeSafeRelativeTicket(requestedDirectory)
  if (normalized === undefined) {
    return { kind: 'not_found', traceId, reason: '目录格式不合法' }
  }

  const remoteDirectory = posix.join(config.remoteTicketsRoot, normalized)
  const localMountDirectory = join(config.mountRoot, normalized)
  const cacheKey = `${config.sshAlias}:${remoteDirectory}`
  const currentTs = now()

  // 1. 优先命中短 TTL 缓存，降低跨境探测频率
  const cached = probeCache.get(cacheKey)
  if (cached !== undefined && cached.expiresAt > currentTs) {
    if (cached.exists) {
      if (options.ensureLocalMount !== false) {
        await mkdir(localMountDirectory, { recursive: true })
      }
      metrics.remoteHits += 1
      return {
        kind: 'found',
        relativeDirectory: normalized,
        absoluteDirectory: localMountDirectory,
        remoteDirectory,
        traceId,
      }
    }
    metrics.remoteMisses += 1
    return { kind: 'not_found', traceId }
  }

  // 2. 熔断期内拒绝发起新的 SSH 探测，防止安全设备拉黑
  if (circuitOpenUntil > currentTs) {
    metrics.circuitBreakerTrips += 1
    const remainSec = Math.ceil((circuitOpenUntil - currentTs) / 1000)
    logRemoteEvent('circuit_open', { traceId, remoteDirectory, remainSec })
    return {
      kind: 'unavailable',
      traceId,
      circuitOpen: true,
      reason: `马来分析节点通道暂不可用（退避保护剩余 ${remainSec} 秒，trace_id=${traceId}）`,
    }
  }

  // 3. Singleflight 并发去重：同一目录探测在途时共享 Promise，防止并发握手风暴
  let inFlight = inFlightProbes.get(cacheKey)
  const isLeader = inFlight === undefined
  if (inFlight === undefined) {
    inFlight = prober(remoteDirectory, config, traceId).finally(() => {
      inFlightProbes.delete(cacheKey)
    })
    inFlightProbes.set(cacheKey, inFlight)
  }

  const probe = await inFlight
  if (isLeader) {
    metrics.lastProbeLatencyMs = probe.latencyMs
    if (probe.error !== undefined) {
      metrics.remoteErrors += 1
      metrics.consecutiveFailures += 1
      if (metrics.consecutiveFailures >= config.failureThreshold) {
        metrics.remoteHealthy = false
        circuitOpenUntil = currentTs + config.failureBackoffMs
        logRemoteEvent('circuit_tripped', {
          traceId,
          remoteDirectory,
          consecutiveFailures: metrics.consecutiveFailures,
          failureThreshold: config.failureThreshold,
          backoffMs: config.failureBackoffMs,
        })
      }
    } else {
      metrics.consecutiveFailures = 0
      metrics.remoteHealthy = true
      probeCache.set(cacheKey, { exists: probe.exists, expiresAt: currentTs + config.cacheTtlMs })
    }
  }

  if (probe.error !== undefined) {
    return {
      kind: 'unavailable',
      traceId,
      reason: `马来分析节点连接异常，请稍后重试（trace_id=${traceId}）`,
    }
  }

  if (!probe.exists) {
    metrics.remoteMisses += 1
    return { kind: 'not_found', traceId }
  }

  if (options.ensureLocalMount !== false) {
    await mkdir(localMountDirectory, { recursive: true })
  }
  metrics.remoteHits += 1
  return {
    kind: 'found',
    relativeDirectory: normalized,
    absoluteDirectory: localMountDirectory,
    remoteDirectory,
    traceId,
  }
}

/** 记录一次本地工单路由命中（用于可观测性指标统计）。 */
export function recordLocalRouteHit(ticket: string, traceId: string): void {
  metrics.totalRoutes += 1
  metrics.localHits += 1
  logRemoteEvent('route_local', { traceId, region: 'sz', ticket })
}

/** 记录一次远端工单路由命中（用于可观测性指标统计）。 */
export function recordRemoteRouteHit(ticket: string, traceId: string): void {
  metrics.totalRoutes += 1
  logRemoteEvent('route_remote', { traceId, region: 'my', ticket })
}

/** 记录一次根据工单号特征跳过远端探测的路由事件（用于可观测性追踪）。 */
export function recordRemoteRouteSkipped(ticket: string, reason: string, traceId: string): void {
  metrics.totalRoutes += 1
  metrics.remoteSkipped += 1
  logRemoteEvent('route_skip_remote', { traceId, region: 'sz', ticket, reason })
}

/** 获取当前可观测性指标快照。 */
export function getRemoteRegionMetrics(): Readonly<RemoteRegionMetrics> {
  return { ...metrics }
}

/** 渲染 Prometheus 文本格式指标，供监控抓取或诊断排查。 */
export function renderRemoteRegionPrometheusMetrics(): string {
  const lines = [
    '# HELP dsh_remote_region_routes_total Total group task routing attempts by outcome',
    '# TYPE dsh_remote_region_routes_total counter',
    `dsh_remote_region_routes_total{outcome="local_hit"} ${metrics.localHits}`,
    `dsh_remote_region_routes_total{outcome="remote_hit"} ${metrics.remoteHits}`,
    `dsh_remote_region_routes_total{outcome="remote_miss"} ${metrics.remoteMisses}`,
    `dsh_remote_region_routes_total{outcome="remote_skipped"} ${metrics.remoteSkipped}`,
    '# HELP dsh_remote_region_probe_errors_total Total remote probe errors',
    '# TYPE dsh_remote_region_probe_errors_total counter',
    `dsh_remote_region_probe_errors_total ${metrics.remoteErrors}`,
    '# HELP dsh_remote_region_circuit_breaker_trips_total Total requests blocked by circuit breaker',
    '# TYPE dsh_remote_region_circuit_breaker_trips_total counter',
    `dsh_remote_region_circuit_breaker_trips_total ${metrics.circuitBreakerTrips}`,
    '# HELP dsh_remote_region_consecutive_failures Current consecutive probe failures',
    '# TYPE dsh_remote_region_consecutive_failures gauge',
    `dsh_remote_region_consecutive_failures ${metrics.consecutiveFailures}`,
    '# HELP dsh_remote_region_last_probe_latency_ms Last remote probe latency in milliseconds',
    '# TYPE dsh_remote_region_last_probe_latency_ms gauge',
    `dsh_remote_region_last_probe_latency_ms ${metrics.lastProbeLatencyMs}`,
    '# HELP dsh_remote_region_healthy Whether remote region channel is healthy (1=healthy, 0=unhealthy)',
    '# TYPE dsh_remote_region_healthy gauge',
    `dsh_remote_region_healthy ${metrics.remoteHealthy ? 1 : 0}`,
  ]
  return `${lines.join('\n')}\n`
}

/** 按需启动轻量 Prometheus /metrics HTTP 端点（仅当配置 DSH_MY_METRICS_PORT 时启用）。 */
export function startRemoteMetricsServer(env: NodeJS.ProcessEnv = process.env): Server | undefined {
  if (metricsServer !== undefined) return metricsServer
  const port = parsePositiveInt(env.DSH_MY_METRICS_PORT, 0)
  if (port <= 0) return undefined
  metricsServer = createServer((req, res) => {
    if (req.url === '/metrics') {
      res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' })
      res.end(renderRemoteRegionPrometheusMetrics())
      return
    }
    if (req.url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, remoteHealthy: metrics.remoteHealthy }))
      return
    }
    res.writeHead(404)
    res.end('Not Found')
  })
  metricsServer.listen(port, '0.0.0.0')
  metricsServer.unref()
  return metricsServer
}

/** 停止 Prometheus /metrics HTTP 端点。 */
export function stopRemoteMetricsServer(): void {
  if (metricsServer !== undefined) {
    metricsServer.close()
    metricsServer = undefined
  }
}

/** 重置缓存与熔断状态（仅供单元测试使用）。 */
export function resetRemoteRegionStateForTest(): void {
  probeCache.clear()
  inFlightProbes.clear()
  circuitOpenUntil = 0
  metrics.totalRoutes = 0
  metrics.localHits = 0
  metrics.remoteHits = 0
  metrics.remoteMisses = 0
  metrics.remoteSkipped = 0
  metrics.remoteErrors = 0
  metrics.circuitBreakerTrips = 0
  metrics.consecutiveFailures = 0
  metrics.lastProbeLatencyMs = 0
  metrics.remoteHealthy = true
}

function logRemoteEvent(event: string, fields: Record<string, unknown>): void {
  // 统一结构化日志输出，携带 trace_id 便于调用链检索
  console.info(JSON.stringify({
    component: 'dsh-remote-region',
    event,
    ts: new Date().toISOString(),
    ...fields,
  }))
}
