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

describe('DSH小智跨区域（深圳/马来）工单目录路由', () => {
  let root: string
  let mountRoot: string

  beforeEach(async () => {
    resetRemoteRegionStateForTest()
    root = await mkdtemp(join(tmpdir(), 'dsh-v1-sz-'))
    mountRoot = await mkdtemp(join(tmpdir(), 'dsh-v1-my-mount-'))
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

  it('默认关闭马来远程开关，确保深圳现网零影响', () => {
    expect(loadRemoteRegionConfig({}).enabled).toBe(false)
  })

  it('支持在普通实例群信封中解析 区域 字段', () => {
    const parsed = parseGroupTaskEnvelope('区域：马来；目录：Q2026120500203；问题：排查虚拟机开机慢')
    expect(parsed.kind).toBe('task')
    if (parsed.kind === 'task') {
      expect(parsed.task.region).toBe('my')
      expect(parsed.task.directory).toBe('Q2026120500203')
    }
  })

  it('深圳存在时默认走深圳，深圳缺失时自动路由到马来并保留远端路径标记', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({ exists: true, latencyMs: 380 }))
    const localBinding = await resolveGroupTaskDirectory(root, 'Q2026120100001', {
      remoteConfig: remoteConfig(),
      remoteProber: prober,
    })
    expect(localBinding.region ?? 'sz').toBe('sz')
    expect(prober).not.toHaveBeenCalled()

    const remoteBinding = await resolveGroupTaskDirectory(root, 'Q2026120500203', {
      remoteConfig: remoteConfig(),
      remoteProber: prober,
    })
    expect(remoteBinding.region).toBe('my')
    expect(remoteBinding.remoteDirectory).toBe('/sf/tickets/Q2026120500203')
    expect(groupTaskMessagePrefix(remoteBinding)).toContain('region: "my"')
    expect(getRemoteRegionMetrics().remoteHits).toBe(1)
  })

  it('非灰度白名单群不会触发马来探测', async () => {
    const prober = vi.fn<RemoteTicketProber>(async () => ({ exists: true, latencyMs: 200 }))
    await expect(resolveGroupTaskDirectory(root, 'Q2026120500203', {
      remoteConfig: remoteConfig({ groupAllowlist: new Set(['canary-chat']) }),
      remoteProber: prober,
      chatId: 'normal-chat',
    })).rejects.toThrow(GroupTaskRoutingError)
    expect(prober).not.toHaveBeenCalled()
  })
})
