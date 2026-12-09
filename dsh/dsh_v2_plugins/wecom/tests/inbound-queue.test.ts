import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PendingInboundQueue } from '../src/inbound-queue.js'

const frame = (msgid: string) => ({
  headers: { req_id: 'req-' + msgid },
  body: { msgid, chattype: 'group', chatid: 'group-a', from: { userid: 'user-a' }, msgtype: 'text', text: { content: '诊断工单' } },
}) as never

describe('PendingInboundQueue', () => {
  it('重启后恢复未完成消息，成功处理后移除', async () => {
    const root = await mkdtemp(join(process.cwd(), '.tmp-wecom-queue-'))
    const file = join(root, 'pending.json')
    try {
      const first = new PendingInboundQueue(file)
      await first.initialize()
      expect(await first.enqueue(frame('m1'))).toBe(true)
      expect(await first.enqueue(frame('m1'))).toBe(false)
      expect(first.frames()).toHaveLength(1)
      const resumed = new PendingInboundQueue(file)
      await resumed.initialize()
      expect(resumed.frames().map(item => item.body?.msgid)).toEqual(['m1'])
      await resumed.remove('m1')
      const clean = new PendingInboundQueue(file)
      await clean.initialize()
      expect(clean.frames()).toHaveLength(0)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
