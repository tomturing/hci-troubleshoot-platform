import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SessionHeader } from '@deepseek-ai/dsh-session'
import { expect, it } from 'vitest'
import { createRecordsSyncRoute } from '../src/index.js'
import type { SessionPersistenceCompat } from '../src/hydration.js'
import { SessionOpsStore } from '../src/store.js'

function header(id: string): SessionHeader {
  return { id, createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'standard' } as unknown as SessionHeader
}

it('手动批量同步接口按页从日志重建台账', async () => {
  const root = await mkdtemp(join(tmpdir(), 'session-bi-sync-route-'))
  try {
    const store = new SessionOpsStore(join(root, 'records.json'), 100)
    const listed = ['s1', 's2'].map(id => ({ header: header(`wecom-v2-group-${id}`), revision: `rev-${id}` }))
    const persistence: SessionPersistenceCompat = {
      list: async () => listed,
      inspect: async id => ({
        meta: header(String(id)),
        events: [
          { type: 'turn/start', time: 100, data: { turn: 1 } },
          { type: 'turn/end', time: 180, data: { reason: { kind: 'completed' } } },
        ] as never,
      }),
    }
    const route = createRecordsSyncRoute(store, persistence)
    const post = (body: object) => route.fetch(new Request('http://localhost/api/session-bi/records/sync', {
      method: 'POST',
      body: JSON.stringify(body),
    }))
    const first = await post({ offset: 0, limit: 1, force: true })
    expect(first.status).toBe(200)
    expect(await first.json()).toMatchObject({ total: 2, processed: 1, hydrated: 1, nextOffset: 1, done: false })
    expect(store.get('wecom-v2-group-s1')).toMatchObject({ status: 'completed', turns: 1, updatedAt: 180 })
    const second = await post({ offset: 1, limit: 1, force: true })
    expect(await second.json()).toMatchObject({ total: 2, processed: 1, hydrated: 1, nextOffset: 2, done: true })
    expect(store.get('wecom-v2-group-s2')).toMatchObject({ status: 'completed', turns: 1, updatedAt: 180 })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
