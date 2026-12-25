import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  formatTicketSyncClassificationFailure,
  formatTicketSyncProgress,
  formatTicketSyncTerminal,
  inspectTicketDirectory,
  isMissingTicketDirectoryError,
  syncTicketAndWait,
} from '../src/ticket-sync.js'

describe('ticket-sync 自动补同步', () => {
  it('格式化手动同步风格的下载与解压进度', () => {
    const text = formatTicketSyncProgress({
      ticketId: 'Q2026122400613',
      phase: 'extracting',
      receivedBytes: 2 * 1024 * 1024,
      totalBytes: 4 * 1024 * 1024,
      extractedBytes: 8 * 1024 * 1024,
      fileCount: 12,
      currentArchive: 'kernel.log.gz',
    })
    expect(text).toContain('正在解压并合并日志')
    expect(text).toContain('已下载：2.00 MiB/4.00 MiB')
    expect(text).toContain('已解压：8.00 MiB')
    expect(text).toContain('已处理文件：12')
    expect(text).toContain('当前归档：kernel.log.gz')
  })

  it('同步一开始就已经 ready 时，先受理再立即发送完成且不发送进度', async () => {
    const calls: string[] = []
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST') {
        calls.push('post')
        return new Response(JSON.stringify({ ticketId: 'Q2026122400613', phase: 'queued' }), { status: 202 })
      }
      calls.push('get')
      return new Response(JSON.stringify({
        ticketId: 'Q2026122400613', phase: 'ready', message: '已是最新，无新增归档',
      }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    try {
      const events: string[] = []
      await expect(syncTicketAndWait('http://ticket-sync', 'Q2026122400613', {
        onAccepted: async () => { events.push('accepted') },
        onProgress: async () => { events.push('progress') },
        onTerminal: async snapshot => {
          events.push(snapshot.phase)
          expect(formatTicketSyncTerminal(snapshot)).toContain('日志同步完成')
        },
      })).resolves.toBe(true)
      expect(events).toEqual(['accepted', 'ready'])
      expect(calls).toEqual(['post', 'get'])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('只把确实是本地缺失工单目录的错误转入自动同步', () => {
    expect(isMissingTicketDirectoryError(
      new Error('目录不可用：找不到 "Q2026122400613"；当前有日志资料的工单目录：Q1'),
      'Q2026122400613',
    )).toBe(true)
    expect(isMissingTicketDirectoryError(new Error('目录不可用：无权限读取'), 'Q2026122400613')).toBe(false)
    expect(isMissingTicketDirectoryError(new Error('找不到 "GQ2026122400613"'), 'GQ2026122400613')).toBe(false)
  })

  it('为日志不存在提供人工获取和上传路径', () => {
    const text = formatTicketSyncTerminal({
      ticketId: 'Q2026122400613',
      phase: 'failed',
      errorCode: 'not-found',
    })
    expect(text).toContain('日志不存在')
    expect(text).toContain('C:\\Users\\<你>\\AppData\\Local\\Temp\\hci-log-collect\\<工单号>.zip')
    expect(text).toContain('/sf/data/local/acli/tmp/data/log_collect/<工单号>.zip')
    expect(text).toContain('请根据实际组件获取对应日志')
    expect(text).toContain('http://acli.sangfor.com.cn:5888/')
    expect(text).toContain('本次未开始排障分析')
  })

  it('为空间不足错误提供清理空间指引', () => {
    for (const errorCode of ['low-disk', 'no-space'] as const) {
      const text = formatTicketSyncTerminal({ ticketId: 'Q2026122400613', phase: 'failed', errorCode })
      expect(text).toContain('日志服务器空间不足')
      expect(text).toContain('请联系接口人清理日志平台空间')
      expect(text).toContain('本次未开始排障分析')
    }
  })

  it('其他同步错误继续保留通用失败信息', () => {
    const text = formatTicketSyncTerminal({
      ticketId: 'Q2026122400613', phase: 'failed', errorCode: 'archive-corrupt', message: '压缩包损坏',
    })
    expect(text).toContain('当前状态：同步失败')
    expect(text).toContain('archive-corrupt：压缩包损坏')
    expect(text).toContain('本次未开始排障分析')
  })

  it('自动归类失败时回复具体归类原因与候选信息', () => {
    const classification = {
      reason: '无法为每个 VDI 实例唯一确定 IP',
      component: 'guest',
      os: 'windows',
      roots: ['sangyk-SCSANGYK-Logs'],
      ipCandidates: ['192.168.218.70'],
    }
    const text = formatTicketSyncTerminal({
      ticketId: 'Q2026121501095',
      phase: 'failed',
      errorCode: 'vdi-classification-required',
      message: '归档内容无法自动归类',
      classification,
    })
    expect(text).toContain('归类失败：无法为每个 VDI 实例唯一确定 IP')
    expect(text).toContain('候选组件：虚拟机OS日志 / Windows')
    expect(text).toContain('候选根目录：sangyk-SCSANGYK-Logs')
    expect(text).toContain('候选 IP：192.168.218.70')
    expect(text).toContain('本次未开始排障分析')
    expect(formatTicketSyncClassificationFailure('Q2026121501095', classification)).toBe(text)
  })

  it('识别只有同步元数据的工单目录状态', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'wecom-ticket-state-'))
    try {
      const failed = join(parent, 'failed')
      await mkdir(failed)
      await writeFile(join(failed, '.sync-meta.json'), JSON.stringify({
        classificationRequired: { reason: '无法为每个 VDI 实例唯一确定 IP', component: 'guest', os: 'windows' },
      }))
      const empty = join(parent, 'empty')
      await mkdir(empty)
      await writeFile(join(empty, '.sync-meta.json'), JSON.stringify({ completedAt: 1 }))
      const emptyWithoutMeta = join(parent, 'empty-without-meta')
      await mkdir(emptyWithoutMeta)
      const ready = join(parent, 'ready')
      await mkdir(join(ready, 'hci'), { recursive: true })
      await writeFile(join(ready, 'hci', 'log_list.json'), '{}')

      await expect(inspectTicketDirectory(failed)).resolves.toEqual({
        kind: 'classification-required',
        classification: expect.objectContaining({ reason: '无法为每个 VDI 实例唯一确定 IP' }),
      })
      await expect(inspectTicketDirectory(empty)).resolves.toEqual({ kind: 'empty' })
      await expect(inspectTicketDirectory(emptyWithoutMeta)).resolves.toEqual({ kind: 'empty' })
      await expect(inspectTicketDirectory(ready)).resolves.toEqual({ kind: 'ready' })
    } finally {
      await rm(parent, { recursive: true, force: true })
    }
  })
})
