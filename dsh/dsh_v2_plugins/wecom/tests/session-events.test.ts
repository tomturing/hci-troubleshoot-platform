import { describe, expect, it, vi } from 'vitest'
import { inspectPersistedSession, readListedSessionHeader, readSessionEvents } from '../src/session-events.js'

describe('readSessionEvents', () => {
  const event = { type: 'turn/start', data: { turn: 1 } } as never

  it('reads the legacy DSH 0.1 events array', () => {
    expect(readSessionEvents({ events: [event] })).toEqual([event])
  })

  it('prefers the DSH 0.2 snapshot API', () => {
    const snapshotEvents = vi.fn(() => [event])
    expect(readSessionEvents({ snapshotEvents })).toEqual([event])
    expect(snapshotEvents).toHaveBeenCalledOnce()
  })

  it('reads persistence list headers from both DSH generations', () => {
    const header = { id: 'session', cwd: '/workspace' } as never
    expect(readListedSessionHeader(header)).toBe(header)
    expect(readListedSessionHeader({ header })).toBe(header)
  })

  it('inspects through the DSH 0.1 direct API', async () => {
    const inspection = { meta: { id: 'session' }, events: [event] } as never
    const inspect = vi.fn(async () => inspection)
    await expect(inspectPersistedSession({ inspect }, 'session' as never)).resolves.toBe(inspection)
  })

  it('inspects through a DSH 0.2 read handle and closes it', async () => {
    const header = { id: 'session' } as never
    const close = vi.fn(async () => undefined)
    const read = vi.fn(async () => ({ events: [event] }))
    const open = vi.fn(async () => ({ header, read, close }))
    await expect(inspectPersistedSession({ open }, 'session' as never)).resolves.toEqual({
      meta: header,
      events: [event],
    })
    expect(open).toHaveBeenCalledWith('session', 'read')
    expect(close).toHaveBeenCalledOnce()
  })
})
