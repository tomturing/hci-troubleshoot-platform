import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SessionHeader } from '@deepseek-ai/dsh-session'
import { describe, expect, it } from 'vitest'
import { SESSION_RECORD_VERSION } from '../src/parser.js'
import {
  registrationFromProjectionRows,
  syncPersistedSessions,
  type ProjectionCacheCompat,
  type SessionPersistenceCompat,
} from '../src/hydration.js'
import { SessionOpsStore } from '../src/store.js'

const WECOM_TEXT = '[WeCom group message from WeCom user u1]\n'
  + '[WeCom log task directory: "Q2026121600818"; absolute path: "/data/tickets/Q2026121600818"]\n备份失败'

function header(id: string, extra: Record<string, unknown> = {}): SessionHeader {
  return { id, createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'standard', ...extra } as unknown as SessionHeader
}

function cacheWithFirstMessage(text: string | undefined): ProjectionCacheCompat {
  return {
    checkpointRowsForHeader: () => (text === undefined
      ? undefined
      : { titleInput: { ver: 3, seq: 8, val: { first: { seq: 8, text }, count: 1, lastSeq: 8 } } }),
  }
}

describe('registrationFromProjectionRows', () => {
  it('从缓存 titleInput 的首条消息恢复企微工单绑定', () => {
    expect(registrationFromProjectionRows({
      titleInput: { ver: 3, seq: 8, val: { first: { seq: 8, text: WECOM_TEXT }, count: 1, lastSeq: 8 } },
    })).toMatchObject({
      directory: '/data/tickets/Q2026121600818',
      problemDescription: '备份失败',
    })
  })

  it('缓存缺失或格式不完整时返回 undefined', () => {
    expect(registrationFromProjectionRows(undefined)).toBeUndefined()
    expect(registrationFromProjectionRows({})).toBeUndefined()
    expect(registrationFromProjectionRows({ titleInput: { val: { first: null } } })).toBeUndefined()
    expect(registrationFromProjectionRows({ titleInput: { val: { first: { text: '  ' } } } })).toBeUndefined()
  })
})

describe('syncPersistedSessions', () => {
  it('未变更的 Session 凭持久化 revision 跳过日志回放', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-sync-revision-'))
    const store = new SessionOpsStore(join(root, 'records.json'), 10)
    try {
      await store.hydrate('wecom-v2-group-s1', header('wecom-v2-group-s1'), [], { revision: 'rev-1', version: SESSION_RECORD_VERSION })
      let inspectCalls = 0
      const persistence: SessionPersistenceCompat = {
        list: async () => [{ header: header('wecom-v2-group-s1'), revision: 'rev-1' }],
        inspect: async () => {
          inspectCalls += 1
          return { meta: header('s1'), events: [] }
        },
      }
      const unchanged = await syncPersistedSessions(store, persistence)
      expect(unchanged).toMatchObject({ hydrated: 0, skipped: 1, failed: 0 })
      expect(inspectCalls).toBe(0)
      expect(store.get('wecom-v2-group-s1')?.hydrationRevision).toBe('rev-1')

      const changed = await syncPersistedSessions(store, {
        list: async () => [{ header: header('wecom-v2-group-s1'), revision: 'rev-2' }],
        inspect: async () => {
          inspectCalls += 1
          return { meta: header('s1'), events: [{ type: 'turn/start', time: 20, data: { turn: 1 } }] as never }
        },
      })
      expect(changed).toMatchObject({ hydrated: 1, skipped: 0, failed: 0 })
      expect(inspectCalls).toBe(1)
      expect(store.get('wecom-v2-group-s1')).toMatchObject({ hydrationRevision: 'rev-2', turns: 1, updatedAt: 20 })
    } finally {
      await store.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('解析器版本升级会强制重放一次旧记录', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-sync-version-'))
    const store = new SessionOpsStore(join(root, 'records.json'), 10)
    try {
      await store.hydrate('wecom-v2-group-s1', header('wecom-v2-group-s1'), [], { revision: 'rev-1', version: SESSION_RECORD_VERSION - 1 })
      let inspectCalls = 0
      const result = await syncPersistedSessions(store, {
        list: async () => [{ header: header('wecom-v2-group-s1'), revision: 'rev-1' }],
        inspect: async () => {
          inspectCalls += 1
          return { meta: header('s1'), events: [] }
        },
      })
      expect(result).toMatchObject({ hydrated: 1, skipped: 0 })
      expect(inspectCalls).toBe(1)
      expect(store.get('wecom-v2-group-s1')?.hydrationVersion).toBe(SESSION_RECORD_VERSION)
    } finally {
      await store.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('先凭投影缓存补齐历史工单，旧记录不再为了运行态回放日志', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-sync-backfill-'))
    const file = join(root, 'records.json')
    await writeFile(file, JSON.stringify({
      version: 1,
      records: [{
        sessionId: 'wecom-v2-group-legacy', sessionType: 'log_analysis',
        createdAt: 1, updatedAt: 100, status: 'completed',
        registrationStatus: 'invalid', ticketStatus: 'waiting-material',
        issueLabels: ['INFO_MISSING'], labelSource: 'system', feedbacks: [],
        rawFirstMessage: WECOM_TEXT, firstWecomSenderId: 'u1',
        turns: 1, userMessages: 1, assistantMessages: 1, toolCalls: 1, toolErrors: 0,
      }],
    }), 'utf8')
    const store = new SessionOpsStore(file, 10)
    try {
      await store.initialize()
      let inspectCalls = 0
      const result = await syncPersistedSessions(store, {
        list: async () => [{ header: header('wecom-v2-group-legacy'), revision: 'rev-1' }],
        inspect: async () => {
          inspectCalls += 1
          throw new Error('log unavailable')
        },
      }, { projectionCache: cacheWithFirstMessage(WECOM_TEXT) })
      expect(result).toMatchObject({ hydrated: 0, skipped: 1, backfilled: 1, failed: 0 })
      expect(inspectCalls).toBe(0)
      expect(store.get('wecom-v2-group-legacy')).toMatchObject({
        directory: '/data/tickets/Q2026121600818',
        problemDescription: '备份失败',
        registrationStatus: 'registered',
        ticketStatus: 'analyzing',
        status: 'completed',
        turns: 1,
        toolCalls: 1,
        issueLabels: [],
        hydrationVersion: SESSION_RECORD_VERSION,
        hydrationRevision: 'rev-1',
      })
    } finally {
      await store.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('数据库中没有记录的新会话仍从日志建立台账', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-sync-new-'))
    const store = new SessionOpsStore(join(root, 'records.json'), 10)
    try {
      let inspectCalls = 0
      const result = await syncPersistedSessions(store, {
        list: async () => [{ header: header('wecom-v2-group-new'), revision: 'rev-new' }],
        inspect: async () => {
          inspectCalls += 1
          return {
            meta: header('wecom-v2-group-new'),
            events: [
              { type: 'turn/start', time: 100, data: { turn: 1 } },
              { type: 'turn/end', time: 180, data: { reason: { kind: 'completed' } } },
            ] as never,
          }
        },
      })
      expect(result).toMatchObject({ hydrated: 1, skipped: 0, failed: 0 })
      expect(inspectCalls).toBe(1)
      expect(store.get('wecom-v2-group-new')).toMatchObject({ status: 'completed', turns: 1, updatedAt: 180 })
    } finally {
      await store.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('手动强制同步会重建旧记录的运行态，但保留运营字段', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-sync-force-'))
    const store = new SessionOpsStore(join(root, 'records.json'), 10)
    try {
      await store.onCreated('wecom-v2-group-s1', header('wecom-v2-group-s1'))
      await store.bindRegistration('wecom-v2-group-s1', { directory: '/data/tickets/Q1', problemDescription: '备份失败' })
      await store.updateTicket('wecom-v2-group-s1', { status: 'resolved', nextAction: '继续观察' })
      await store.recordFeedback('wecom-v2-group-s1', { rating: 'accurate', reasons: [], createdAt: 50 })
      // 模拟数据库里已有同步基准，但运行态仍为空/过期的旧记录。
      await store.hydrate('wecom-v2-group-s1', header('wecom-v2-group-s1'), [], { revision: 'rev-1', version: SESSION_RECORD_VERSION })
      expect(store.get('wecom-v2-group-s1')).toMatchObject({ status: 'active', turns: 0, updatedAt: 1 })
      const events = [
        { type: 'turn/start', time: 100, data: { turn: 1 } },
        { type: 'turn/end', time: 180, data: { reason: { kind: 'completed' } } },
      ] as never
      const result = await syncPersistedSessions(store, {
        list: async () => [{ header: header('wecom-v2-group-s1'), revision: 'rev-1' }],
        inspect: async () => ({ meta: header('s1'), events }),
      }, { force: true })
      expect(result).toMatchObject({ hydrated: 1, skipped: 0, total: 1, processed: 1, nextOffset: 1, done: true })
      expect(store.get('wecom-v2-group-s1')).toMatchObject({
        status: 'completed', turns: 1, updatedAt: 180,
        directory: '/data/tickets/Q1', problemDescription: '备份失败',
        ticketStatus: 'resolved', nextAction: '继续观察',
      })
      expect(store.get('wecom-v2-group-s1')?.feedbacks).toHaveLength(1)
    } finally {
      await store.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('手动批量同步按 offset / limit 分页读取日志', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-sync-page-'))
    const store = new SessionOpsStore(join(root, 'records.json'), 10)
    try {
      const listed = ['a', 'b', 'c'].map(id => ({ header: header(`wecom-v2-group-${id}`), revision: `rev-${id}` }))
      const inspected: string[] = []
      const persistence: SessionPersistenceCompat = {
        list: async () => listed,
        inspect: async id => {
          inspected.push(String(id).replace('wecom-v2-group-', ''))
          return { meta: header(String(id)), events: [] }
        },
      }
      const first = await syncPersistedSessions(store, persistence, { force: true, limit: 1, offset: 0 })
      expect(first).toMatchObject({ hydrated: 1, total: 3, processed: 1, nextOffset: 1, done: false })
      const second = await syncPersistedSessions(store, persistence, { force: true, limit: 1, offset: 1 })
      expect(second).toMatchObject({ hydrated: 1, total: 3, processed: 1, nextOffset: 2, done: false })
      const third = await syncPersistedSessions(store, persistence, { force: true, limit: 1, offset: 2 })
      expect(third).toMatchObject({ hydrated: 1, total: 3, processed: 1, nextOffset: 3, done: true })
      expect(inspected).toEqual(['a', 'b', 'c'])
    } finally {
      await store.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('强制同步仍跳过正在接收实时事件的会话', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-sync-live-'))
    const store = new SessionOpsStore(join(root, 'records.json'), 10)
    try {
      await store.onCreated('wecom-v2-group-live', header('wecom-v2-group-live'))
      const result = await syncPersistedSessions(store, {
        list: async () => [{ header: header('wecom-v2-group-live'), revision: 'rev-live' }],
        inspect: async () => ({
          meta: header('live'),
          events: [{ type: 'turn/start', time: 100, data: { turn: 1 } }] as never,
        }),
      }, { force: true, isLive: sessionId => sessionId === 'wecom-v2-group-live' })
      expect(result).toMatchObject({ hydrated: 0, skipped: 1, done: true })
      expect(store.get('wecom-v2-group-live')).toMatchObject({ status: 'active', turns: 0, updatedAt: 1 })
    } finally {
      await store.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('子 Agent 会话不进入台账且不会被日志回放', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-sync-subagent-'))
    const store = new SessionOpsStore(join(root, 'records.json'), 10)
    try {
      await store.onCreated('wecom-v2-group-parent', header('wecom-v2-group-parent'))
      await store.onCreated('wecom-v2-group-child', header('wecom-v2-group-child', { origin: 'subagent', delegationDepth: 1 }))
      const inspected: string[] = []
      const result = await syncPersistedSessions(store, {
        list: async () => [
          { header: header('wecom-v2-group-parent'), revision: 'rev-parent' },
          { header: header('wecom-v2-group-child', { origin: 'subagent', delegationDepth: 1 }), revision: 'rev-child' },
        ],
        inspect: async id => {
          inspected.push(String(id))
          return { meta: header(String(id)), events: [] }
        },
      })
      expect(result).toMatchObject({ hydrated: 0, skipped: 1, excluded: 1, failed: 0 })
      expect(inspected).toEqual([])
      expect(store.get('wecom-v2-group-child')).toBeUndefined()
      expect(store.get('wecom-v2-group-parent')).toBeDefined()
    } finally {
      await store.close()
      await rm(root, { recursive: true, force: true })
    }
  })
})
