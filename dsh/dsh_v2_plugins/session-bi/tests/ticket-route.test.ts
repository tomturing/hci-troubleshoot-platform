import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SessionHeader } from '@deepseek-ai/dsh-session'
import { expect, it } from 'vitest'
import { createTicketRoute } from '../src/index.js'
import { SessionOpsStore } from '../src/store.js'

it('台账接口支持保存、查询、局部更新及清空，拒绝无效评价时保留原值', async () => {
  const root = await mkdtemp(join(tmpdir(), 'session-bi-route-'))
  try {
    const store = new SessionOpsStore(join(root, 'records.json'), 1000)
    await store.onCreated('wecom-v2-group-s1', { id: 'wecom-v2-group-s1', createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'standard' } as unknown as SessionHeader)
    const route = createTicketRoute(store)
    const post = (body: object) => route.fetch(new Request('http://localhost/api/session-bi/ticket', { method: 'POST', body: JSON.stringify({ sessionId: 'wecom-v2-group-s1', ...body }) }))
    const review = { kbCaseId: 'KB123', kbCaseAssociationReason: '错误码一致', issueLabelNote: '选择缺日志和证据不足：当前材料不完整', firstRootCauseAccurate: false, rootCauseAccuracyReason: '缺少证据', firstSolutionAccurate: true, solutionAccuracyReason: '已验证' }
    const saved = await post(review)
    expect(saved.status).toBe(200)
    expect(await saved.json()).toMatchObject(review)
    expect(store.query({ limit: 10, offset: 0 }).records[0]).toMatchObject(review)
    const invalid = await post({ firstRootCauseAccurate: 'false', kbCaseId: 'KB456' })
    expect(invalid.status).toBe(400)
    expect(await invalid.text()).toContain('首轮根因')
    expect(store.get('wecom-v2-group-s1')).toMatchObject(review)
    expect((await post({ nextAction: '跟进' })).status).toBe(200)
    expect(store.get('wecom-v2-group-s1')).toMatchObject(review)
    expect(await (await post({ kbCaseAssociationReason: '', firstRootCauseAccurate: null })).json()).toMatchObject({ ...review, kbCaseAssociationReason: '', firstRootCauseAccurate: null })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
