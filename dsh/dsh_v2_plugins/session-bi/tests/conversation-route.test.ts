import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SessionHeader } from '@deepseek-ai/dsh-session'
import { expect, it } from 'vitest'
import { createConversationRoute } from '../src/index.js'
import type { SessionPersistenceCompat } from '../src/hydration.js'
import { SessionOpsStore } from '../src/store.js'

function header(id: string): SessionHeader {
  return { id, createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'standard' } as unknown as SessionHeader
}

it('详情页按需读取 zstd 后修复台账中过期的状态、轮次和最近活动', async () => {
  const root = await mkdtemp(join(tmpdir(), 'session-bi-conversation-route-'))
  try {
    const store = new SessionOpsStore(join(root, 'records.json'), 100)
    await store.onCreated('wecom-v2-group-s1', header('wecom-v2-group-s1'))
    await store.bindRegistration('wecom-v2-group-s1', { directory: '/data/tickets/Q1', problemDescription: '备份失败' })
    const events = [
      { type: 'turn/start', time: 100, data: { turn: 1 } },
      { type: 'turn/end', time: 180, data: { reason: { kind: 'completed' } } },
    ] as never
    const persistence: SessionPersistenceCompat = {
      list: async () => [],
      inspect: async () => ({ meta: header('wecom-v2-group-s1'), events }),
    }
    const route = createConversationRoute(persistence, '/api/session-bi/conversation', {
      store,
      isLive: () => false,
    })
    const response = await route.fetch(new Request('http://localhost/api/session-bi/conversation?sessionId=wecom-v2-group-s1'))
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ sessionId: 'wecom-v2-group-s1', events: [{ type: 'turn/start' }, { type: 'turn/end' }] })
    expect(store.get('wecom-v2-group-s1')).toMatchObject({
      status: 'completed', turns: 1, updatedAt: 180,
      directory: '/data/tickets/Q1', problemDescription: '备份失败',
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
