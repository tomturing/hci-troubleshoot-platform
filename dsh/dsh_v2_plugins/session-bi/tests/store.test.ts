import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SessionHeader } from '@deepseek-ai/dsh-session'
import { describe, expect, it } from 'vitest'
import { SessionOpsStore } from '../src/store.js'

function header(id: string): SessionHeader {
  return { id, createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'standard' } as unknown as SessionHeader
}

describe('SessionOpsStore persistence', () => {
  it('lets two processes share one records file without colliding on the temp file', async () => {
    // Reproduces the rolling-update window where the old and the new DSH pod
    // both mount the same home volume and write the same records.json.
    const root = await mkdtemp(join(tmpdir(), 'session-bi-store-'))
    try {
      const file = join(root, 'records.json')
      const first = new SessionOpsStore(file, 1000)
      const second = new SessionOpsStore(file, 1000)
      const writes: Promise<void>[] = []
      for (let index = 0; index < 10; index += 1) {
        writes.push(first.onCreated(`first-${index}`, header(`first-${index}`)))
        writes.push(second.onCreated(`second-${index}`, header(`second-${index}`)))
      }
      await expect(Promise.all(writes)).resolves.toHaveLength(20)
      const parsed = JSON.parse(await readFile(file, 'utf8')) as { records: unknown[] }
      expect(parsed.records.length).toBeGreaterThan(0)
      expect((await readdir(root)).filter(name => name.endsWith('.tmp'))).toHaveLength(0)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('recovers the write chain after a failed write', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-store-'))
    const blocked = join(root, 'blocked')
    try {
      await writeFile(blocked, 'not a directory')
      const store = new SessionOpsStore(join(blocked, 'records.json'), 1000)
      await expect(store.onCreated('failed', header('failed'))).rejects.toThrow()
      await rm(blocked, { force: true })
      await expect(store.onCreated('recovered', header('recovered'))).resolves.toBeUndefined()
      const parsed = JSON.parse(await readFile(join(blocked, 'records.json'), 'utf8')) as { records: { sessionId: string }[] }
      expect(parsed.records.map(record => record.sessionId).sort()).toEqual(['failed', 'recovered'])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe('会话运营复盘持久化', () => {
  it('保存全部字段，重启和事件重放后仍保留，并支持按 KB案例ID 查询', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-review-'))
    try {
      const file = join(root, 'records.json')
      const store = new SessionOpsStore(file, 1000)
      await store.onCreated('review', header('review'))
      const review = {
        kbCaseId: 'KB123', kbCaseAssociationReason: '错误码一致\n版本一致',
        firstRootCauseAccurate: false, rootCauseAccuracyReason: '遗漏网络故障',
        firstSolutionAccurate: true, solutionAccuracyReason: '验证后恢复',
      }
      expect(await store.updateTicket('review', review)).toMatchObject(review)
      const restored = new SessionOpsStore(file, 1000)
      await restored.initialize()
      await restored.hydrate('review', header('review'), [])
      expect(restored.get('review')).toMatchObject(review)
      expect(restored.query({ query: 'kb123', limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['review'])
      await restored.updateTicket('review', { nextAction: '继续跟踪' })
      expect(restored.get('review')).toMatchObject(review)
      await restored.recordFeedback('review', { rating: 'inaccurate', reasons: ['补充证据'], createdAt: 5 })
      expect(restored.get('review')).toMatchObject(review)
      await restored.updateTicket('review', { kbCaseId: '', firstRootCauseAccurate: null, firstSolutionAccurate: false })
      await restored.hydrate('review', header('review'), [])
      const again = new SessionOpsStore(file, 1000)
      await again.initialize()
      expect(again.get('review')).toMatchObject({ ...review, kbCaseId: '', firstRootCauseAccurate: null, firstSolutionAccurate: false })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('兼容无复盘字段的旧记录，拒绝非法更新时不改写既有内容', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-review-'))
    try {
      const file = join(root, 'records.json')
      const store = new SessionOpsStore(file, 1000)
      await store.onCreated('legacy', header('legacy'))
      const restored = new SessionOpsStore(file, 1000)
      await restored.initialize()
      expect(restored.get('legacy')?.firstRootCauseAccurate).toBeUndefined()
      await restored.updateTicket('legacy', { kbCaseId: 'KB123', firstRootCauseAccurate: true })
      const before = await readFile(file, 'utf8')
      await expect(restored.updateTicket('legacy', { kbCaseId: 'KB456', firstRootCauseAccurate: 'false' as unknown as boolean })).rejects.toThrow()
      expect(restored.get('legacy')).toMatchObject({ kbCaseId: 'KB123', firstRootCauseAccurate: true })
      expect(await readFile(file, 'utf8')).toBe(before)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
