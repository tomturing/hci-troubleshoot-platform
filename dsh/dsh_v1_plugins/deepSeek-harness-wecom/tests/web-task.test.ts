import { mkdtemp, mkdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { installWebTaskRouting } from '../src/web-task.js'

describe('Web task routing', () => {
  it('binds a Web first task to the same canonical directory marker as WeCom', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wecom-web-task-'))
    try {
      const task = join(root, 'Q2026112601073')
      await mkdir(task)
      let listener: ((payload: unknown, next: () => Promise<unknown>) => Promise<unknown>) | undefined
      installWebTaskRouting({ on: (_name: string, callback: typeof listener) => { listener = callback } } as never, root)
      const message = { id: 'user-test', role: 'user', content: [{ type: 'text', text: '目录：Q2026112601073；问题：备份失败' }], source: { kind: 'user' } }
      const agent = { id: 'session-web', session: { snapshotEvents: () => [] } }
      const decision = await listener!({ agent, messages: [message], step: 1 }, async () => ({ kind: 'enter', messages: [message] })) as { messages: Array<{ content: Array<{ text?: string }> }> }
      expect(decision.messages.at(-1)?.content[0]?.text).toContain(`[WeCom log task directory: "Q2026112601073"; absolute path: "${await realpath(task)}"]`)
      expect(decision.messages[0]?.content[0]?.text).toContain('备份失败')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
