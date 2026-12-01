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
