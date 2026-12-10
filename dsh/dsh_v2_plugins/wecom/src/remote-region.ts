import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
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
  readonly probeTimeoutMs: number
}

/** 远端工单目录探测结果。 */
export interface RemoteTicketProbeResult {
  readonly exists: boolean
  readonly latencyMs: number
  readonly error?: string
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
  remoteErrors: number
  circuitBreakerTrips: number
  lastProbeLatencyMs: number
  remoteHealthy: boolean
}

const DEFAULT_MOUNT_ROOT = '/home/dsh/remote-mounts/my/tickets'
const DEFAULT_REMOTE_TICKETS_ROOT = '/sf/tickets'
const DEFAULT_SSH_ALIAS = 'my-acli'
const DEFAULT_SSH_CONFIG_PATH = '/tmp/dsh-ssh/config'
const DEFAULT_CACHE_TTL_MS = 30_000
const DEFAULT_FAILURE_BACKOFF_MS = 60_000
const DEFAULT_PROBE_TIMEOUT_MS = 8_000

const SAFE_RELATIVE_SEGMENT = /^[A-Za-z0-9._-]+$/u

interface CacheEntry {
  readonly exists: boolean
  readonly expiresAt: number
}

const probeCache = new Map<string, CacheEntry>()
let circuitOpenUntil = 0

const metrics: RemoteRegionMetrics = {
  totalRoutes: 0,
  localHits: 0,
  remoteHits: 0,
  remoteMisses: 0,
  remoteErrors: 0,
  circuitBreakerTrips: 0,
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
  return {
    enabled,
    mountRoot,
    remoteTicketsRoot,
    sshAlias,
    sshConfigPath,
    groupAllowlist,
    cacheTtlMs: parsePositiveInt(env.DSH_MY_CACHE_TTL_MS, DEFAULT_CACHE_TTL_MS),
    failureBackoffMs: parsePositiveInt(env.DSH_MY_FAILURE_BACKOFF_MS, DEFAULT_FAILURE_BACKOFF_MS),
    probeTimeoutMs: parsePositiveInt(env.DSH_MY_PROBE_TIMEOUT_MS, DEFAULT_PROBE_TIMEOUT_MS),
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

/** 通过复用 OpenSSH 长连接（BatchMode 免密）轻量探测远端工单目录是否存在。 */
export const defaultRemoteTicketProber: RemoteTicketProber = async (
  remotePath: string,
  config: RemoteRegionConfig,
  traceId: string,
): Promise<RemoteTicketProbeResult> => {
  const startedAt = Date.now()
  // 使用单引号转义绝对路径，且前置已做白名单字符校验，杜绝 shell 注入
  const quoted = `'${remotePath.replace(/'/gu, "'\\''")}'`
  try {
    const { stdout } = await execFileAsync(
      'ssh',
      [
        '-F', config.sshConfigPath,
        '-o', 'BatchMode=yes',
        '-o', 'ControlMaster=auto',
        '-o', 'ControlPersist=10m',
        '-o', `ConnectTimeout=${Math.max(1, Math.ceil(config.probeTimeoutMs / 1000))}`,
        config.sshAlias,
        `test -d ${quoted} && echo __DSH_MY_EXISTS__ || echo __DSH_MY_MISSING__`,
      ],
      { timeout: config.probeTimeoutMs, maxBuffer: 64 * 1024 },
    )
    const latencyMs = Date.now() - startedAt
    const exists = stdout.includes('__DSH_MY_EXISTS__')
    logRemoteEvent('probe', { traceId, sshAlias: config.sshAlias, remotePath, exists, latencyMs })
    return { exists, latencyMs }
  } catch (error) {
    const latencyMs = Date.now() - startedAt
    const message = error instanceof Error ? error.message : String(error)
    logRemoteEvent('probe_error', { traceId, sshAlias: config.sshAlias, remotePath, latencyMs, error: message })
    return { exists: false, latencyMs, error: message }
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
}

/**
 * 探测并绑定马来远端工单目录。
 * 含 TTL 缓存与失败熔断退避（防止网络抖动期间频繁建 SSH 触发安全设备拉黑）。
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
      reason: `马来分析节点通道暂不可用（退避保护剩余 ${remainSec} 秒，trace_id=${traceId}）`,
    }
  }

  // 3. 执行单次轻量远端探测
  const probe = await prober(remoteDirectory, config, traceId)
  metrics.lastProbeLatencyMs = probe.latencyMs
  if (probe.error !== undefined) {
    metrics.remoteErrors += 1
    metrics.remoteHealthy = false
    circuitOpenUntil = currentTs + config.failureBackoffMs
    return {
      kind: 'unavailable',
      traceId,
      reason: `马来分析节点连接异常，请稍后重试（trace_id=${traceId}）`,
    }
  }

  metrics.remoteHealthy = true
  probeCache.set(cacheKey, { exists: probe.exists, expiresAt: currentTs + config.cacheTtlMs })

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

/** 获取当前可观测性指标快照。 */
export function getRemoteRegionMetrics(): Readonly<RemoteRegionMetrics> {
  return { ...metrics }
}

/** 重置缓存与熔断状态（仅供单元测试使用）。 */
export function resetRemoteRegionStateForTest(): void {
  probeCache.clear()
  circuitOpenUntil = 0
  metrics.totalRoutes = 0
  metrics.localHits = 0
  metrics.remoteHits = 0
  metrics.remoteMisses = 0
  metrics.remoteErrors = 0
  metrics.circuitBreakerTrips = 0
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
