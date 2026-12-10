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
  getRemoteRegionMetrics,
  loadRemoteRegionConfig,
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
      probeTimeoutMs: 5_000,
      ...overrides,
    }
  }

  it('默认配置下马来远程开关为关闭状态，不影响深圳现网', () => {
    const cfg = loadRemoteRegionConfig({})
    expect(cfg.enabled).toBe(false)
    expect(cfg.groupAllowlist.size).toBe(0)
  })

  it('支持在群任务信封中解析可选的 区域 字段', () => {
    const myTask = parseGroupTaskEnvelope('区域：马来；目录：Q2026120500203；问题：检查存储超时')
    expect(myTask.kind).toBe('task')
    if (myTask.kind === 'task') {
      expect(myTask.task.region).toBe('my')
      expect(myTask.task.directory).toBe('Q2026120500203')
    }
    const invalid = parseGroupTaskEnvelope('区域：火星；目录：Q2026120500203；问题：测试')
    expect(invalid.kind).toBe('invalid')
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

  it('深圳不存在时自动回落探测马来，命中则返回本地镜像占位目录并记录指标', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({ exists: true, latencyMs: 420 }))
    const binding = await resolveGroupTaskDirectory(root, 'Q2026120500203', {
      remoteConfig: remoteConfig(),
      remoteProber: prober,
      chatId: 'group-1',
    })
    expect(binding.region).toBe('my')
    expect(binding.absoluteDirectory).toBe(join(mountRoot, 'Q2026120500203'))
    expect(binding.remoteDirectory).toBe('/sf/tickets/Q2026120500203')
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
    await expect(resolveGroupTaskDirectory(root, 'Q2026120500203', {
      remoteConfig: remoteConfig({ groupAllowlist: new Set(['group-canary']) }),
      remoteProber: prober,
      chatId: 'group-prod-other',
    })).rejects.toThrow(GroupTaskRoutingError)
    expect(prober).not.toHaveBeenCalled()
  })

  it('远端探测异常触发熔断退避，期间不再重复发起 SSH（防止安全设备拉黑）', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({
      exists: false,
      latencyMs: 5000,
      error: 'Connection timed out',
    }))
    const cfg = remoteConfig({ failureBackoffMs: 60_000 })
    await expect(resolveGroupTaskDirectory(root, 'Q2026120500203', {
      remoteConfig: cfg,
      remoteProber: prober,
    })).rejects.toThrow(/马来分析节点连接异常/u)

    // 第二次调用应直接命中熔断，不再调用 prober
    await expect(resolveGroupTaskDirectory(root, 'Q2026120500204', {
      remoteConfig: cfg,
      remoteProber: prober,
    })).rejects.toThrow(/退避保护/u)

    expect(prober).toHaveBeenCalledTimes(1)
    expect(getRemoteRegionMetrics().circuitBreakerTrips).toBe(1)
    expect(getRemoteRegionMetrics().remoteHealthy).toBe(false)
  })
})
