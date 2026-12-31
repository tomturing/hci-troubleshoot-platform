import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GroupTaskRoutingError,
  groupTaskMessagePrefix,
  parseGroupTaskEnvelope,
  resolveGroupTaskDirectory,
} from '../src/group-task.js'
import {
  extractTicketRegionFromText,
  getRemoteRegionMetrics,
  inferTicketRegion,
  loadRemoteRegionConfig,
  renderRemoteRegionPrometheusMetrics,
  resetRemoteRegionStateForTest,
  type RemoteRegionConfig,
  type RemoteTicketProber,
} from '../src/remote-region.js'

describe('跨区域（深圳/马来）工单目录路由', () => {
  let root: string
  let mountRoot: string

  beforeEach(async () => {
    resetRemoteRegionStateForTest()
    root = await mkdtemp(join(tmpdir(), 'dsh-v2-sz-'))
    mountRoot = await mkdtemp(join(tmpdir(), 'dsh-v2-my-mount-'))
    await mkdir(join(root, 'Q2026120100001'), { recursive: true })
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    await rm(root, { recursive: true, force: true })
    await rm(mountRoot, { recursive: true, force: true })
  })

  function remoteConfig(overrides: Partial<RemoteRegionConfig> = {}): RemoteRegionConfig {
    return {
      enabled: true,
      mountRoot,
      remoteTicketsRoot: '/sf/tickets',
      sshAlias: 'my-acli',
      sshConfigPath: '/tmp/dsh-ssh/config',
      groupAllowlist: new Set<string>(),
      cacheTtlMs: 30_000,
      failureBackoffMs: 60_000,
      failureThreshold: 3,
      probeTimeoutMs: 15_000,
      keepaliveEnabled: false,
      keepaliveIntervalMs: 120_000,
      ...overrides,
    }
  }

  it('默认配置下马来远程开关为关闭状态，超时默认 15s 且连续失败阈值为 3', () => {
    const cfg = loadRemoteRegionConfig({})
    expect(cfg.enabled).toBe(false)
    expect(cfg.groupAllowlist.size).toBe(0)
    expect(cfg.probeTimeoutMs).toBe(15_000)
    expect(cfg.failureThreshold).toBe(3)
    expect(cfg.keepaliveEnabled).toBe(true)
  })

  it('支持在群任务信封中解析可选的 区域 字段', () => {
    const myTask = parseGroupTaskEnvelope('区域：马来；目录：GQ2026120500203；问题：检查存储超时')
    expect(myTask.kind).toBe('task')
    if (myTask.kind === 'task') {
      expect(myTask.task.region).toBe('my')
      expect(myTask.task.directory).toBe('GQ2026120500203')
    }
    const invalid = parseGroupTaskEnvelope('区域：火星；目录：Q2026120500203；问题：测试')
    expect(invalid.kind).toBe('invalid')
  })

  it('精确识别群名和目录中的 GQ（马来）与 Q（国内）工单号且防误判', () => {
    expect(extractTicketRegionFromText('GQ2026121801063-马来某客户-SCP异常')).toEqual({
      ticketId: 'GQ2026121801063',
      region: 'my',
    })
    expect(extractTicketRegionFromText('Q2026121801063-浙江浙能天然气运行有限公司-CPU爆满')).toEqual({
      ticketId: 'Q2026121801063',
      region: 'sz',
    })
    // 客户名包含 GQ 或非边界字符时不误判
    expect(extractTicketRegionFromText('XX公司-GQ问题排查')).toEqual({})
    expect(extractTicketRegionFromText('AGQ2026121801063-测试')).toEqual({})
    // 群名命中同号 GQ 或显式含马来标识时，目录为无 G 的 Q 号也判定为马来（马来落盘目录常去掉 G 前缀）
    expect(inferTicketRegion('custom-dir', '前缀-GQ2026121801063-群名')).toBe('my')
    expect(inferTicketRegion('Q2026121801063', '前缀-GQ2026121801063-群名')).toBe('my')
    expect(inferTicketRegion('Q2026122800011', 'GQ2026122800011【马来 Unimas】虚拟机业务无法访问')).toBe('my')
    expect(inferTicketRegion('Q2026122800011', '【马来 Unimas】虚拟机业务无法访问')).toBe('my')
    // 群名是不同号 GQ 且不含马来地域标识时，仍按目录 Q 判定为国内
    expect(inferTicketRegion('Q2026121899999', '前缀-GQ2026121801063-群名')).toBe('sz')
    expect(inferTicketRegion('Q2026121801063', 'Q2026121801063-国内某客户-CPU爆满')).toBe('sz')
  })

  it('两地均存在同一工单时，默认优先走深圳本地且不触发远端探测', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({ exists: true, latencyMs: 120 }))
    const binding = await resolveGroupTaskDirectory(root, 'Q2026120100001', {
      remoteConfig: remoteConfig(),
      remoteProber: prober,
      chatId: 'group-1',
    })
    expect(binding.region ?? 'sz').toBe('sz')
    expect(prober).not.toHaveBeenCalled()
    expect(getRemoteRegionMetrics().localHits).toBe(1)
  })

  it('国内 Q 开头工单本地不存在时，跳过马来探测并直接提示本地未找到', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({
      exists: false,
      latencyMs: 8000,
      error: 'Command failed: timeout',
    }))
    await expect(resolveGroupTaskDirectory(root, 'Q2026121801063', {
      remoteConfig: remoteConfig(),
      remoteProber: prober,
      chatId: 'group-1',
    })).rejects.toThrow(/找不到 "Q2026121801063"/u)
    expect(prober).not.toHaveBeenCalled()
    expect(getRemoteRegionMetrics().remoteSkipped).toBe(1)
    expect(getRemoteRegionMetrics().remoteErrors).toBe(0)
  })

  it('马来 GQ 开头工单本地不存在时自动探测马来，命中则返回本地镜像占位目录', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({ exists: true, latencyMs: 420 }))
    const binding = await resolveGroupTaskDirectory(root, 'GQ2026120500203', {
      remoteConfig: remoteConfig(),
      remoteProber: prober,
      chatId: 'group-1',
    })
    expect(binding.region).toBe('my')
    expect(binding.absoluteDirectory).toBe(join(mountRoot, 'GQ2026120500203'))
    expect(binding.remoteDirectory).toBe('/sf/tickets/GQ2026120500203')
    expect(groupTaskMessagePrefix(binding)).toContain('region: "my"')
    expect(prober).toHaveBeenCalledTimes(1)
    expect(getRemoteRegionMetrics().remoteHits).toBe(1)
  })

  it('显式指定 区域：马来 时，即使深圳本地存在也路由到马来', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({ exists: true, latencyMs: 310 }))
    const binding = await resolveGroupTaskDirectory(root, 'Q2026120100001', {
      requestedRegion: 'my',
      remoteConfig: remoteConfig(),
      remoteProber: prober,
      chatId: 'group-1',
    })
    expect(binding.region).toBe('my')
    expect(binding.remoteDirectory).toBe('/sf/tickets/Q2026120100001')
  })

  it('灰度白名单生效时，非白名单群不触发马来探测', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({ exists: true, latencyMs: 200 }))
    await expect(resolveGroupTaskDirectory(root, 'GQ2026120500203', {
      remoteConfig: remoteConfig({ groupAllowlist: new Set(['group-canary']) }),
      remoteProber: prober,
      chatId: 'group-prod-other',
    })).rejects.toThrow(GroupTaskRoutingError)
    expect(prober).not.toHaveBeenCalled()
  })

  it('并发探测同一马来工单时执行 Singleflight 去重，仅发起一次 SSH', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const prober = vi.fn<RemoteTicketProber>(async () => {
      await gate
      return { exists: true, latencyMs: 180 }
    })
    const cfg = remoteConfig()
    const p1 = resolveGroupTaskDirectory(root, 'GQ2026120500299', { remoteConfig: cfg, remoteProber: prober })
    const p2 = resolveGroupTaskDirectory(root, 'GQ2026120500299', { remoteConfig: cfg, remoteProber: prober })
    release()
    const [b1, b2] = await Promise.all([p1, p2])
    expect(b1.region).toBe('my')
    expect(b2.region).toBe('my')
    expect(prober).toHaveBeenCalledTimes(1)
  })

  it('分级熔断：连续失败达到阈值（3次）才触发熔断退避，熔断期间未知目录静默降级为本地未找到', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({
      exists: false,
      latencyMs: 15000,
      error: 'Connection timed out',
    }))
    const cfg = remoteConfig({ failureBackoffMs: 60_000, failureThreshold: 3 })

    // 第 1、2 次失败不熔断，返回双态错误提示
    await expect(resolveGroupTaskDirectory(root, 'GQ2026120500201', {
      remoteConfig: cfg,
      remoteProber: prober,
    })).rejects.toThrow(/深圳本地未找到.*马来分析节点连接异常/u)
    await expect(resolveGroupTaskDirectory(root, 'GQ2026120500202', {
      remoteConfig: cfg,
      remoteProber: prober,
    })).rejects.toThrow(/马来分析节点连接异常/u)
    expect(getRemoteRegionMetrics().remoteHealthy).toBe(true)

    // 第 3 次失败触发熔断
    await expect(resolveGroupTaskDirectory(root, 'GQ2026120500203', {
      remoteConfig: cfg,
      remoteProber: prober,
    })).rejects.toThrow(/马来分析节点连接异常/u)
    expect(getRemoteRegionMetrics().remoteHealthy).toBe(false)

    // 第 4 次查询马来工单直接命中熔断，不再调用 prober
    await expect(resolveGroupTaskDirectory(root, 'GQ2026120500204', {
      remoteConfig: cfg,
      remoteProber: prober,
    })).rejects.toThrow(/退避保护/u)
    expect(prober).toHaveBeenCalledTimes(3)
    expect(getRemoteRegionMetrics().circuitBreakerTrips).toBe(1)

    // 熔断期间未知目录名（非 GQ）静默降级为本地未找到，不暴露马来熔断
    await expect(resolveGroupTaskDirectory(root, 'unknown-custom-dir', {
      remoteConfig: cfg,
      remoteProber: prober,
    })).rejects.toThrow(/找不到 "unknown-custom-dir"/u)

    const prom = renderRemoteRegionPrometheusMetrics()
    expect(prom).toContain('dsh_remote_region_probe_errors_total 3')
    expect(prom).toContain('dsh_remote_region_healthy 0')
  })

  it('国内 Q 开头工单在同号 GQ 马来群下本地不存在时，不跳过马来探测并命中远端', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({ exists: true, latencyMs: 120 }))
    const binding = await resolveGroupTaskDirectory(root, 'Q2026122800011', {
      chatName: 'GQ2026122800011【马来 Unimas】虚拟机业务无法访问',
      remoteConfig: remoteConfig(),
      remoteProber: prober,
      chatId: 'group-my',
    })
    expect(binding.region).toBe('my')
    expect(binding.remoteDirectory).toBe('/sf/tickets/Q2026122800011')
    expect(prober).toHaveBeenCalledTimes(1)
    expect(getRemoteRegionMetrics().remoteSkipped).toBe(0)
    expect(getRemoteRegionMetrics().remoteHits).toBe(1)
  })

  it('配置 metadataUrl 时即使没有群名且目录为 Q 开头，本地缺失也会执行毫秒级马来探测', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ exists: true }),
    })))
    const cfg = remoteConfig({ metadataUrl: 'https://acli.sea.sangfor.com:5888/tickets/exists', metadataToken: 'tok-1' })
    const binding = await resolveGroupTaskDirectory(root, 'Q2026122800011', {
      remoteConfig: cfg,
      chatId: 'group-my-no-chatname',
    })
    expect(binding.region).toBe('my')
    expect(binding.remoteDirectory).toBe('/sf/tickets/Q2026122800011')
    expect(getRemoteRegionMetrics().remoteSkipped).toBe(0)
    expect(getRemoteRegionMetrics().remoteHits).toBe(1)
  })

  it('配置 metadataUrl 时若马来元数据返回 exists=false，则正常回落本地未找到', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ exists: false }),
    })))
    const cfg = remoteConfig({ metadataUrl: 'https://acli.sea.sangfor.com:5888/tickets/exists', metadataToken: 'tok-1' })
    await expect(resolveGroupTaskDirectory(root, 'Q2026123009999', {
      remoteConfig: cfg,
      chatId: 'group-sz',
    })).rejects.toThrow(/找不到 "Q2026123009999"/u)
    expect(getRemoteRegionMetrics().remoteMisses).toBe(1)
  })

  it('配置 metadataUrl 时通过 HTTP 元数据接口毫秒级探测', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ exists: true }),
    })))
    const cfg = remoteConfig({ metadataUrl: 'https://my.internal/api/tickets/exists', metadataToken: 'tok-1' })
    const binding = await resolveGroupTaskDirectory(root, 'GQ2026121800001', {
      remoteConfig: cfg,
      chatId: 'group-1',
    })
    expect(binding.region).toBe('my')
    expect(binding.remoteDirectory).toBe('/sf/tickets/GQ2026121800001')
  })

  it('HTTP 元数据探测返回非 2xx 时记录 status 与响应体摘要便于定位 TLS/400 问题', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    try {
      vi.stubGlobal('fetch', vi.fn(async () => ({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        text: async () => '<html><title>400 The plain HTTP request was sent to HTTPS port</title></html>',
      })))
      const cfg = remoteConfig({ metadataUrl: 'http://my.internal:5888/tickets/exists', metadataToken: 'tok-1' })
      await expect(resolveGroupTaskDirectory(root, 'GQ2026121800002', {
        remoteConfig: cfg,
        chatId: 'group-1',
      })).rejects.toThrow(/马来分析节点连接异常/u)
      const probeErrorLog = infoSpy.mock.calls
        .map(args => String(args[0]))
        .find(line => line.includes('"event":"probe_error"'))
      expect(probeErrorLog).toBeDefined()
      const parsed = JSON.parse(probeErrorLog!) as { status?: number; responseBody?: string }
      expect(parsed.status).toBe(400)
      expect(parsed.responseBody).toContain('plain HTTP request was sent to HTTPS port')
    } finally {
      infoSpy.mockRestore()
    }
  })
})
