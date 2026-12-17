import type { SessionEvent, SessionHeader, SessionId } from '@deepseek-ai/dsh-session'
import {
  headerCreatedAt,
  isWeComGroupSession,
  isSubagentSession,
  parseSessionRegistration,
  parseWeComTaskMessage,
  SESSION_RECORD_VERSION,
  type SessionRegistration,
} from './parser.js'
import type { SessionOpsStore } from './store.js'

/** 当前 DSH `list()` 返回的持久化会话快照。 */
export interface SessionSnapshotLike {
  readonly header?: SessionHeader
  readonly id?: SessionId
  /** 不透明变更令牌；revision 相同表示持久化日志没有追加事件。 */
  readonly revision?: unknown
}

export interface SessionPersistenceCompat {
  list(options?: { signal?: AbortSignal }): Promise<readonly (SessionHeader | SessionSnapshotLike)[]>
  inspect?(id: SessionId, options?: { signal?: AbortSignal }): Promise<{
    meta: SessionHeader
    events: readonly SessionEvent[]
  }>
  open?(id: SessionId, access: 'read', options?: { signal?: AbortSignal }): Promise<{
    readonly header: SessionHeader
    read(): Promise<{ readonly events: readonly SessionEvent[] }>
    close(): Promise<void>
  }>
}

export interface ProjectionRow {
  readonly ver?: unknown
  readonly seq?: unknown
  readonly val?: unknown
}

/**
 * 本插件只依赖 `ctx.sessionProjectionCache` 的这部分能力。该服务是可选
 * 优化：没有它时历史仍通过 Session 日志同步，只是跳过工单绑定快速补齐。
 */
export interface ProjectionCacheCompat {
  checkpointRowsForHeader(
    header: SessionHeader,
    options?: { acceptLowerFormatVersion?: boolean },
  ): Readonly<Record<string, ProjectionRow>> | undefined
}

export interface HistorySyncOptions {
  readonly projectionCache?: ProjectionCacheCompat | (() => ProjectionCacheCompat | undefined)
  readonly signal?: AbortSignal
  readonly version?: number
  /** 强制重新读取日志，用于手动批量补全；仍会跳过正在接收实时事件的会话。 */
  readonly force?: boolean
  /** 手动批量补全的分页窗口，避免一次请求解压全部历史会话。 */
  readonly offset?: number
  readonly limit?: number
  /** 已收到实时事件的会话由其事件监听器维护，回放不得覆盖。 */
  readonly isLive?: (sessionId: string) => boolean
}

export interface HistorySyncResult {
  readonly hydrated: number
  readonly skipped: number
  readonly excluded: number
  readonly backfilled: number
  readonly failed: number
  /** 可同步的有效会话总数（不含子 Agent 与无效 header）。 */
  readonly total: number
  /** 本次窗口处理的会话数。 */
  readonly processed: number
  /** 下一次请求应传入的 offset。 */
  readonly nextOffset: number
  readonly done: boolean
}

/** 从投影缓存的 `titleInput` 行解析首条用户消息中的工单信息。 */
export function registrationFromProjectionRows(
  rows: Readonly<Record<string, ProjectionRow>> | undefined,
): SessionRegistration | undefined {
  const value = rows?.titleInput?.val
  if (typeof value !== 'object' || value === null) return undefined
  const first = (value as { first?: unknown }).first
  if (typeof first !== 'object' || first === null) return undefined
  const text = (first as { text?: unknown }).text
  if (typeof text !== 'string' || !text.trim()) return undefined
  return parseSessionRegistration(text) ?? parseWeComTaskMessage(text)
}

export function registrationFromProjectionCache(
  cache: ProjectionCacheCompat,
  header: SessionHeader,
): SessionRegistration | undefined {
  try {
    return registrationFromProjectionRows(cache.checkpointRowsForHeader(header))
  } catch {
    // 投影缓存只是优化，可能缺失、过期或尚未就绪。
    return undefined
  }
}

function revisionOf(entry: SessionHeader | SessionSnapshotLike): string | undefined {
  const value = 'revision' in entry ? entry.revision : undefined
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function isSessionHeader(value: SessionHeader | SessionSnapshotLike | undefined): value is SessionHeader {
  return value !== undefined
    && 'createdAt' in value
    && 'isSeeded' in value
}

function isCurrent(
  store: SessionOpsStore,
  id: string,
  header: SessionHeader,
  revision: string | undefined,
  version: number,
): boolean {
  const record = store.get(id)
  if (record === undefined) return false
  if (record.hydrationVersion !== version) return false
  // 持久化列表拿不到 revision 时无法判断是否变化，沿用已登记的运行态；
  // 会话详情仍会在打开时读取日志校验，不能为了这个降级场景反复全量回放。
  if (revision !== undefined && record.hydrationRevision !== revision) return false
  const createdAt = headerCreatedAt(header)
  return createdAt === undefined || record.createdAt === createdAt
}

/**
 * 将 BI 台账与持久化会话同步到一致状态。
 *
 * 完整事件回放由每个会话的持久化 revision 守卫，后续启动时未变更的历史
 * 会话不再读取日志。升级前已入库但没有同步元数据的旧记录只登记当前基准，
 * 运行态由实时事件推进、详情页按需校验，避免为三个字段全量回放历史。
 * 回放完成前，还会先从投影缓存轻量补齐缺失的工单绑定。
 */
export async function syncPersistedSessions(
  store: SessionOpsStore,
  persistence: SessionPersistenceCompat,
  options: HistorySyncOptions = {},
): Promise<HistorySyncResult> {
  const version = options.version ?? SESSION_RECORD_VERSION
  const offset = options.offset === undefined ? 0 : Math.max(0, Math.floor(options.offset))
  const limit = options.limit === undefined ? undefined : Math.max(1, Math.floor(options.limit))
  const force = options.force === true
  const listed = await persistence.list(options.signal === undefined ? undefined : { signal: options.signal })
  const projectionCache = typeof options.projectionCache === 'function'
    ? options.projectionCache()
    : options.projectionCache
  const targets: { id: SessionId; header: SessionHeader; revision?: string }[] = []
  let excluded = 0
  let skipped = 0
  let hydrated = 0
  let backfilled = 0
  let failed = 0
  let batchDirty = false

  for (const entry of listed) {
    options.signal?.throwIfAborted()
    const header = 'header' in entry ? entry.header : entry
    const id = header?.id ?? ('id' in entry ? entry.id : undefined)
    if (!isSessionHeader(header) || id === undefined) {
      skipped += 1
      continue
    }
    if (!isWeComGroupSession(String(id)) || isSubagentSession(header)) {
      await store.remove(String(id), { persist: false })
      excluded += 1
      continue
    }
    const revision = revisionOf(entry)
    targets.push({ id, header, ...(revision === undefined ? {} : { revision }) })
  }

  const total = targets.length
  const selected = limit === undefined ? targets.slice(offset) : targets.slice(offset, offset + limit)

  // 先只对本次窗口做轻量补齐；分页请求不重复处理整份历史列表。
  for (const target of selected) {
    options.signal?.throwIfAborted()
    const id = String(target.id)
    const existing = store.get(id)
    if (existing !== undefined && existing.hydrationVersion === undefined
      && !force && options.isLive?.(id) !== true) {
      try {
        await store.recordHydrationCheckpoint(id, {
          ...(target.revision === undefined ? {} : { revision: target.revision }),
          version,
        }, { persist: false })
        batchDirty = true
      } catch {
        // 同步元数据登记失败时仍继续处理工单补齐和后续回放。
      }
    }
    if (existing === undefined || (existing.directory !== undefined && existing.problemDescription !== undefined)) continue
    if (projectionCache === undefined) continue
    const registration = registrationFromProjectionCache(projectionCache, target.header)
    if (registration === undefined) continue
    try {
      if (await store.backfillRegistration(id, registration, { persist: false })) {
        backfilled += 1
        batchDirty = true
      }
    } catch {
      // 单条缓存异常不能中断整个台账同步。
    }
  }
  if (batchDirty || excluded > 0) {
    await store.flush()
  }

  for (const target of selected) {
    options.signal?.throwIfAborted()
    if (options.isLive?.(String(target.id)) === true) {
      skipped += 1
      continue
    }
    if (!force && isCurrent(store, String(target.id), target.header, target.revision, version)) {
      skipped += 1
      continue
    }
    try {
      const inspection = await inspectSession(persistence, target.id, options.signal)
      if (options.isLive?.(String(target.id)) === true) {
        skipped += 1
        continue
      }
      await store.hydrate(String(target.id), inspection.meta, inspection.events, {
        ...(target.revision === undefined ? {} : { revision: target.revision }),
        version,
      })
      hydrated += 1
    } catch {
      // 启动时列出的会话可能已经消失；实时事件会重建台账。
      failed += 1
    }
  }
  return {
    hydrated, skipped, excluded, backfilled, failed,
    total,
    processed: selected.length,
    nextOffset: offset + selected.length,
    done: offset + selected.length >= total,
  }
}

export async function inspectSession(
  persistence: SessionPersistenceCompat,
  id: SessionId,
  signal?: AbortSignal,
): Promise<{ meta: SessionHeader; events: readonly SessionEvent[] }> {
  if (persistence.inspect !== undefined) {
    return persistence.inspect(id, signal === undefined ? undefined : { signal })
  }
  if (persistence.open === undefined) throw new Error('session persistence does not support inspection')
  const handle = await persistence.open(id, 'read', signal === undefined ? undefined : { signal })
  try {
    return { meta: handle.header, events: (await handle.read()).events }
  } finally {
    await handle.close()
  }
}
