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
  it('只记录 wecom-v2-group- 前缀会话，其他会话不会进入台账', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-group-only-'))
    try {
      const store = new SessionOpsStore(join(root, 'records.json'), 100)
      await store.onCreated('session-child', header('session-child'))
      await store.onEvent('session-child', { type: 'turn/start', time: 10, data: { turn: 1 } } as never)
      await store.onCreated('wecom-v2-group-root', header('wecom-v2-group-root'))
      expect(store.get('session-child')).toBeUndefined()
      expect(store.query({ limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['wecom-v2-group-root'])
      await store.close()
      const persisted = JSON.parse(await readFile(join(root, 'records.json'), 'utf8')) as { records: { sessionId: string }[] }
      expect(persisted.records.map(row => row.sessionId)).toEqual(['wecom-v2-group-root'])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('返修合成会话写入台账后重启保留，且按 sessionType 与日志分析分开查询', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-repair-'))
    const file = join(root, 'records.json')
    const store = new SessionOpsStore(file, 100)
    let restored: SessionOpsStore | undefined
    try {
      await store.onCreated('wecom-v2-group-log', header('wecom-v2-group-log'))
      await store.recordRepairSession({
        sessionId: 'wecom-repair-Q2026122200096',
        ticketId: 'Q2026122200096',
        groupId: 'wecom-group-1',
        remoteSessionId: 'remote-1',
        actor: 'repair-user',
        message: '返修 Q2026122200096',
      })
      await store.recordRepairSession({
        sessionId: 'wecom-repair-Q2026122200096',
        ticketId: 'Q2026122200096',
        groupId: 'wecom-group-1',
        output: 'Windows 已接收返修请求',
      })
      expect(store.query({ sessionType: 'repair', limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['wecom-repair-Q2026122200096'])
      expect(store.query({ sessionType: 'log_analysis', limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['wecom-v2-group-log'])
      expect(store.get('wecom-repair-Q2026122200096')).toMatchObject({
        sessionType: 'repair', directory: 'Q2026122200096', repairGroupId: 'wecom-group-1',
        repairRemoteSessionId: 'remote-1', firstWecomSenderId: 'repair-user',
        userMessages: 1, assistantMessages: 1,
      })
      expect(store.get('wecom-repair-Q2026122200096')?.repairTimeline).toHaveLength(2)
      await store.close()
      restored = new SessionOpsStore(file, 100)
      await restored.initialize()
      expect(restored.query({ sessionType: 'repair', limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['wecom-repair-Q2026122200096'])
      expect(restored.query({ sessionType: 'log_analysis', limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['wecom-v2-group-log'])
      const persisted = JSON.parse(await readFile(file, 'utf8')) as { records: { sessionId: string; sessionType: string }[] }
      expect(persisted.records.map(row => [row.sessionId, row.sessionType]).sort()).toEqual([
        ['wecom-repair-Q2026122200096', 'repair'],
        ['wecom-v2-group-log', 'log_analysis'],
      ])
    } finally {
      await restored?.close()
      await store.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('台账按工单 ID 筛选目录末段，支持部分匹配', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-ticket-search-'))
    const store = new SessionOpsStore(join(root, 'records.json'), 100)
    let restored: SessionOpsStore | undefined
    try {
      await store.onCreated('wecom-v2-group-ticket-session', header('wecom-v2-group-ticket-session'))
      await store.bindRegistration('wecom-v2-group-ticket-session', { directory: '/data/tickets/Q2026120500427', problemDescription: '迁移卡住' })
      await store.onEvent('wecom-v2-group-ticket-session', { type: 'user/message', time: 10, data: {
        source: { kind: 'user' }, content: [{ type: 'text', text: '[WeCom group message from WeCom user first-user]\n请分析工单' }],
      } } as never)
      expect(store.query({ ticketId: 'q20261205', limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['wecom-v2-group-ticket-session'])
      expect(store.query({ ticketId: 'Q999', limit: 10, offset: 0 }).total).toBe(0)
      await store.close()
      restored = new SessionOpsStore(join(root, 'records.json'), 100)
      await restored.initialize()
      await restored.hydrate('wecom-v2-group-ticket-session', header('wecom-v2-group-ticket-session'), [])
      expect(restored.get('wecom-v2-group-ticket-session')?.firstWecomSenderId).toBe('first-user')
    } finally { await restored?.close(); await store.close(); await rm(root, { recursive: true, force: true }) }
  })

  it('台账按规则包精确筛选，不匹配其他版本和未绑定记录', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-rule-search-'))
    const store = new SessionOpsStore(join(root, 'records.json'), 100)
    try {
      for (const id of ['wecom-v2-group-rule-a', 'wecom-v2-group-rule-b', 'wecom-v2-group-rule-none']) {
        await store.onCreated(id, header(id))
      }
      await store.bindRulePackage('wecom-v2-group-rule-a', 'hci-diagnosis@1.0.0')
      await store.bindRulePackage('wecom-v2-group-rule-b', 'hci-diagnosis@2.0.0')
      expect(store.query({ rulePackage: 'hci-diagnosis@1.0.0', limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['wecom-v2-group-rule-a'])
      expect(store.list({ rulePackage: 'hci-diagnosis@1.0.0' }).map(row => row.sessionId)).toEqual(['wecom-v2-group-rule-a'])
      expect(store.query({ rulePackage: 'hci-diagnosis@2.0.0', limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['wecom-v2-group-rule-b'])
    } finally { await store.close(); await rm(root, { recursive: true, force: true }) }
  })

  it('淘汰热缓存后仍能查询并更新持久历史，重启不会丢失记录', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-memory-'))
    const file = join(root, 'records.json')
    const store = new SessionOpsStore(file, 2)
    let restored: SessionOpsStore | undefined
    try {
      await Promise.all(Array.from({ length: 10 }, (_, index) => store.onCreated(`wecom-v2-group-session-${index}`, header(`wecom-v2-group-session-${index}`))))
      expect((store as unknown as { records: Map<string, unknown> }).records.size).toBeLessThanOrEqual(2)
      expect(store.query({ limit: 3, offset: 0 }).total).toBe(10)
      expect(store.query({ limit: 3, offset: 0 }).records).toHaveLength(3)
      expect(store.get('wecom-v2-group-session-9')?.sessionId).toBe('wecom-v2-group-session-9')
      await store.bindRegistration('wecom-v2-group-session-9', { directory: 'Q1234', problemDescription: '保留历史' })
      await store.close()
      restored = new SessionOpsStore(file, 2)
      await restored.initialize()
      expect(restored.query({ limit: 20, offset: 0 }).total).toBe(10)
      expect(restored.get('wecom-v2-group-session-9')?.problemDescription).toBe('保留历史')
      expect(JSON.parse(await readFile(file, 'utf8')).records).toHaveLength(2)
    } finally { await restored?.close(); await store.close(); await rm(root, { recursive: true, force: true }) }
  })

  it('移除历史子 Agent 投影后查询和重启都不再返回', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-remove-'))
    const file = join(root, 'records.json')
    const store = new SessionOpsStore(file, 10)
    let restored: SessionOpsStore | undefined
    try {
      await store.onCreated('wecom-v2-group-ticket-session', header('wecom-v2-group-ticket-session'))
      await store.onCreated('wecom-v2-group-child-session', header('wecom-v2-group-child-session'))
      await store.remove('wecom-v2-group-child-session')
      expect(store.query({ limit: 10, offset: 0 }).total).toBe(1)
      expect(JSON.parse(await readFile(file, 'utf8')).records.map((row: { sessionId: string }) => row.sessionId)).toEqual(['wecom-v2-group-ticket-session'])
      await store.close()
      restored = new SessionOpsStore(file, 10)
      await restored.initialize()
      expect(restored.get('wecom-v2-group-child-session')).toBeUndefined()
      expect(restored.query({ limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['wecom-v2-group-ticket-session'])
    } finally { await restored?.close(); await store.close(); await rm(root, { recursive: true, force: true }) }
  })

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
        writes.push(first.onCreated(`wecom-v2-group-first-${index}`, header(`wecom-v2-group-first-${index}`)))
        writes.push(second.onCreated(`wecom-v2-group-second-${index}`, header(`wecom-v2-group-second-${index}`)))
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
      await expect(store.onCreated('wecom-v2-group-failed', header('wecom-v2-group-failed'))).rejects.toThrow()
      await rm(blocked, { force: true })
      await expect(store.onCreated('wecom-v2-group-recovered', header('wecom-v2-group-recovered'))).resolves.toBeUndefined()
      const parsed = JSON.parse(await readFile(join(blocked, 'records.json'), 'utf8')) as { records: { sessionId: string }[] }
      expect(parsed.records.map(record => record.sessionId).sort()).toEqual(['wecom-v2-group-failed', 'wecom-v2-group-recovered'])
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
      await store.onCreated('wecom-v2-group-review', header('wecom-v2-group-review'))
      const review = {
        kbCaseId: 'KB123', kbCaseAssociationReason: '错误码一致\n版本一致',
        firstRootCauseAccurate: false, rootCauseAccuracyReason: '遗漏网络故障',
        firstSolutionAccurate: true, solutionAccuracyReason: '验证后恢复',
      }
      expect(await store.updateTicket('wecom-v2-group-review', review)).toMatchObject(review)
      const restored = new SessionOpsStore(file, 1000)
      await restored.initialize()
      await restored.hydrate('wecom-v2-group-review', header('wecom-v2-group-review'), [])
      expect(restored.get('wecom-v2-group-review')).toMatchObject(review)
      expect(restored.query({ query: 'kb123', limit: 10, offset: 0 }).records.map(row => row.sessionId)).toEqual(['wecom-v2-group-review'])
      await restored.updateTicket('wecom-v2-group-review', { nextAction: '继续跟踪' })
      expect(restored.get('wecom-v2-group-review')).toMatchObject(review)
      await restored.recordFeedback('wecom-v2-group-review', { rating: 'inaccurate', reasons: ['补充证据'], createdAt: 5 })
      expect(restored.get('wecom-v2-group-review')).toMatchObject(review)
      await restored.updateTicket('wecom-v2-group-review', { kbCaseId: '', firstRootCauseAccurate: null, firstSolutionAccurate: false })
      await restored.hydrate('wecom-v2-group-review', header('wecom-v2-group-review'), [])
      const again = new SessionOpsStore(file, 1000)
      await again.initialize()
      expect(again.get('wecom-v2-group-review')).toMatchObject({ ...review, kbCaseId: '', firstRootCauseAccurate: null, firstSolutionAccurate: false })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('兼容无复盘字段的旧记录，拒绝非法更新时不改写既有内容', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-review-'))
    try {
      const file = join(root, 'records.json')
      const store = new SessionOpsStore(file, 1000)
      await store.onCreated('wecom-v2-group-legacy', header('wecom-v2-group-legacy'))
      const restored = new SessionOpsStore(file, 1000)
      await restored.initialize()
      expect(restored.get('wecom-v2-group-legacy')?.firstRootCauseAccurate).toBeUndefined()
      await restored.updateTicket('wecom-v2-group-legacy', { kbCaseId: 'KB123', firstRootCauseAccurate: true })
      const before = await readFile(file, 'utf8')
      await expect(restored.updateTicket('wecom-v2-group-legacy', { kbCaseId: 'KB456', firstRootCauseAccurate: 'false' as unknown as boolean })).rejects.toThrow()
      expect(restored.get('wecom-v2-group-legacy')).toMatchObject({ kbCaseId: 'KB123', firstRootCauseAccurate: true })
      expect(await readFile(file, 'utf8')).toBe(before)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe('实时运行态与详情校验', () => {
  it('实时事件写入状态、轮次和最近活动，关闭会话和反馈不回退最近活动', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-runtime-'))
    try {
      const store = new SessionOpsStore(join(root, 'records.json'), 100)
      await store.onCreated('wecom-v2-group-s1', header('wecom-v2-group-s1'))
      await store.onEvent('wecom-v2-group-s1', { type: 'turn/start', time: 100, data: { turn: 1 } } as never)
      expect(store.get('wecom-v2-group-s1')).toMatchObject({ status: 'active', turns: 1, updatedAt: 100 })
      await store.onEvent('wecom-v2-group-s1', { type: 'turn/end', time: 180, data: { reason: { kind: 'completed' } } } as never)
      expect(store.get('wecom-v2-group-s1')).toMatchObject({ status: 'completed', turns: 1, updatedAt: 180 })
      await store.onDisposed('wecom-v2-group-s1')
      expect(store.get('wecom-v2-group-s1')?.updatedAt).toBe(180)
      await store.recordFeedback('wecom-v2-group-s1', { rating: 'accurate', reasons: [], createdAt: 500 })
      expect(store.get('wecom-v2-group-s1')?.updatedAt).toBe(180)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('按完整日志修复过期的运行态，保留运营绑定，且不覆盖实时更新的更晚状态', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-refresh-'))
    try {
      const store = new SessionOpsStore(join(root, 'records.json'), 100)
      await store.onCreated('wecom-v2-group-s1', header('wecom-v2-group-s1'))
      await store.bindRegistration('wecom-v2-group-s1', { directory: '/data/tickets/Q1', problemDescription: '备份失败' })
      const events = [
        { type: 'turn/start', time: 100, data: { turn: 1 } },
        { type: 'turn/end', time: 180, data: { reason: { kind: 'completed' } } },
      ]
      // 模拟旧版本只留下初始化状态，但运营绑定仍在的记录。
      await store.hydrate('wecom-v2-group-s1', header('wecom-v2-group-s1'), [])
      expect(store.get('wecom-v2-group-s1')).toMatchObject({ status: 'active', turns: 0, updatedAt: 1 })
      expect(await store.refreshSessionRuntime('wecom-v2-group-s1', header('wecom-v2-group-s1'), events as never, { live: false })).toBe(true)
      expect(store.get('wecom-v2-group-s1')).toMatchObject({
        status: 'completed', turns: 1, updatedAt: 180,
        directory: '/data/tickets/Q1', problemDescription: '备份失败',
      })
      expect(await store.refreshSessionRuntime('wecom-v2-group-s1', header('wecom-v2-group-s1'), events as never, { live: false })).toBe(false)

      // 实时事件已推进到更晚的轮次，旧日志快照不能把它回退。
      await store.onEvent('wecom-v2-group-s1', { type: 'turn/start', time: 300, data: { turn: 2 } } as never)
      expect(store.get('wecom-v2-group-s1')).toMatchObject({ status: 'active', turns: 2, updatedAt: 300 })
      expect(await store.refreshSessionRuntime('wecom-v2-group-s1', header('wecom-v2-group-s1'), events as never, { live: true })).toBe(false)
      expect(store.get('wecom-v2-group-s1')).toMatchObject({ status: 'active', turns: 2, updatedAt: 300 })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
