import type { SessionEvent, SessionHeader, SessionId } from '@deepseek-ai/dsh-session'

interface LegacySessionEvents {
  readonly events: readonly SessionEvent[]
}

interface SnapshotSessionEvents {
  snapshotEvents(): readonly SessionEvent[]
}

/** Read a stable event snapshot across the DSH 0.1 and 0.2 Session APIs. */
export function readSessionEvents(session: LegacySessionEvents | SnapshotSessionEvents): readonly SessionEvent[] {
  if ('snapshotEvents' in session) return session.snapshotEvents()
  return session.events
}

/** Read one listed Session header across the DSH 0.1 and 0.2 persistence APIs. */
export function readListedSessionHeader(value: SessionHeader | { readonly header: SessionHeader }): SessionHeader {
  return 'header' in value ? value.header : value
}

export interface CompatibleSessionInspection {
  readonly meta: SessionHeader
  readonly events: readonly SessionEvent[]
}

interface LegacySessionPersistence {
  inspect(id: SessionId): Promise<CompatibleSessionInspection>
}

interface CurrentSessionPersistence {
  open(id: SessionId, access: 'read'): Promise<{
    readonly header: SessionHeader
    read(): Promise<{ readonly events: readonly SessionEvent[] }>
    close(): Promise<void>
  }>
}

/** Inspect one persisted Session across the DSH 0.1 and 0.2 persistence APIs. */
export async function inspectPersistedSession(
  persistence: LegacySessionPersistence | CurrentSessionPersistence,
  id: SessionId,
): Promise<CompatibleSessionInspection> {
  if ('inspect' in persistence) return persistence.inspect(id)
  const handle = await persistence.open(id, 'read')
  try {
    const { events } = await handle.read()
    return { meta: handle.header, events }
  } finally {
    await handle.close()
  }
}
