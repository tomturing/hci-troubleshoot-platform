import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { opendir, readFile, realpath, stat } from 'node:fs/promises'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createGunzip, createZstdDecompress } from 'node:zlib'
import { caseAgent } from './case-agent.mjs'

export const name = 'hci-weknora-evidence-tools'
export const inject = ['tools']

const MAX_SOURCE_BYTES = 64 * 1024 * 1024
const MAX_SEARCH_BYTES = 64 * 1024 * 1024
const MAX_FILES = 200000
const MAX_ARCHIVE_ENTRIES = 100000
const MAX_ARCHIVE_MEMBER_BYTES = 64 * 1024 * 1024
const MAX_ARCHIVE_STREAM_BYTES = 2 * 1024 * 1024 * 1024
const DEFAULT_ARCHIVE_TIME_MS = 20000
const MAX_INVENTORY_CACHE_ENTRIES = 4
const inventoryCache = new Map()

function hash(value) {
  return createHash('sha256').update(value).digest('hex')
}

function bounded(value, fallback, low, high, name) {
  const parsed = value === undefined ? fallback : Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < low || parsed > high) {
    throw new Error(`${name} must be between ${low} and ${high}`)
  }
  return parsed
}

function inside(root, candidate) {
  return candidate === root || candidate.startsWith(root.endsWith(sep) ? root : root + sep)
}

async function checkedDirectory(path, label) {
  let resolved
  try {
    resolved = await realpath(path)
  } catch {
    throw new Error(`${label} does not exist: ${JSON.stringify(path)}`)
  }
  if (!(await stat(resolved)).isDirectory()) throw new Error(`${label} is not a directory: ${JSON.stringify(path)}`)
  return resolved
}

export async function resolveEvidenceRoots(agent, config = {}) {
  const owner = caseAgent(agent)
  const bound = owner?.ctx?.get?.('sessionOps')?.sessionTask?.(String(owner.id))
  const recordedDirectory = recoverTaskDirectory(owner)
  const relativeDirectory = owner?.session?.header?.wecomTaskDirectory ?? (bound ? basename(bound.directory) : recordedDirectory)
  const absoluteDirectory = owner?.session?.header?.wecomTaskAbsoluteDirectory ?? bound?.directory
  if (typeof relativeDirectory === 'string' && relativeDirectory.trim()) {
    if (typeof config.workspaceRoot !== 'string' || !config.workspaceRoot.trim()) {
      throw new Error('WECOM_WORKSPACE_ROOT is required for a WeCom-bound diagnosis session')
    }
    if (isAbsolute(relativeDirectory)) throw new Error('WeCom task directory must be relative to its workspace')
    const workspace = await checkedDirectory(config.workspaceRoot, 'WeCom workspace root')
    const target = await checkedDirectory(
      typeof absoluteDirectory === 'string' && absoluteDirectory.trim()
        ? absoluteDirectory : resolve(workspace, relativeDirectory),
      'WeCom task directory',
    )
    if (target === workspace || !inside(workspace, target)) {
      throw new Error('WeCom task directory resolves outside its workspace')
    }
    const sourceRoot = typeof bound?.materializedPath === 'string' && bound.materializedPath.trim()
      ? await checkedDirectory(bound.materializedPath, 'HCI rule workspace root') : undefined
    return { root: target, sourceRoot }
  }
  if (config.allowFallbackSupportRoot === true
    && typeof config.fallbackSupportRoot === 'string' && config.fallbackSupportRoot.trim()) {
    return { root: await checkedDirectory(config.fallbackSupportRoot, 'HCI fallback support root'), sourceRoot: undefined }
  }
  throw new Error('This session has no bound support package. Bind a WeCom task directory or configure HCI_SUPPORT_ROOT for standalone testing.')
}

export async function resolveRuleRoots(agent) {
  const owner = caseAgent(agent)
  const bound = owner?.ctx?.get?.('sessionOps')?.sessionTask?.(String(owner.id))
  if (typeof bound?.materializedPath !== 'string' || !bound.materializedPath.trim()) {
    throw new Error('This session has no materialized rule package')
  }
  const materialized = await checkedDirectory(bound.materializedPath, 'HCI rule workspace root')
  const knowledge = await checkedDirectory(resolve(materialized, 'knowledge'), 'HCI rule knowledge root')
  if (!inside(materialized, knowledge)) throw new Error('HCI rule knowledge resolves outside its package')
  return { root: knowledge, sourceRoot: materialized }
}

export async function resolveAssetRoots(agent) {
  const owner = caseAgent(agent)
  const bound = owner?.ctx?.get?.('sessionOps')?.sessionTask?.(String(owner.id))
  if (typeof bound?.materializedPath !== 'string' || !bound.materializedPath.trim()) {
    throw new Error('This session has no materialized rule package')
  }
  const materialized = await checkedDirectory(bound.materializedPath, 'HCI rule workspace root')
  const assets = await checkedDirectory(resolve(materialized, 'assets'), 'HCI rule asset root')
  if (!inside(materialized, assets)) throw new Error('HCI rule assets resolve outside their package')
  // 资产读取只允许 assets 自身；不借 sourceRoot 放行指向规则或客户材料的软链接。
  return { root: assets, sourceRoot: undefined }
}

function recoverTaskDirectory(agent) {
  const session = agent?.session
  const events = typeof session?.snapshotEvents === 'function'
    ? session.snapshotEvents()
    : Array.isArray(session?.events) ? session.events : []
  const pattern = /\[WeCom log task directory: ("(?:\\.|[^"\\])*");/u
  for (const event of [...events].reverse()) {
    if (event?.type !== 'user/message') continue
    const message = event.data?.message ?? event.data
    const content = Array.isArray(message?.content) ? message.content : []
    for (const block of content) {
      if (block?.type !== 'text' || typeof block.text !== 'string') continue
      const encoded = pattern.exec(block.text)?.[1]
      if (encoded === undefined) continue
      const value = JSON.parse(encoded)
      if (typeof value === 'string' && value.trim()) return value
    }
  }
  return undefined
}

export async function resolveSupportRoot(agent, config = {}) {
  return (await resolveEvidenceRoots(agent, config)).root
}

function globRegex(pattern) {
  if (typeof pattern !== 'string' || pattern.length > 300) throw new Error('Pattern must be at most 300 characters')
  let out = '^'
  for (const char of pattern || '*') {
    if (char === '*') out += '.*'
    else if (char === '?') out += '.'
    else out += char.replace(/[|\\{}()[\]^$+?.]/g, '\\$&')
  }
  return new RegExp(out + '$')
}

async function buildInventory(root, sourceRoot) {
  const files = []
  const skipped = []
  let complete = true
  let entriesVisited = 0
  async function walk(directory, prefix = '') {
    let handle
    try {
      handle = await opendir(directory)
      const entries = []
      for await (const entry of handle) entries.push(entry)
      entries.sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0)
      for (const entry of entries) {
        entriesVisited += 1
        if (entriesVisited > MAX_FILES) {
          complete = false
          return
        }
        const absolute = resolve(directory, entry.name)
        const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name
        // 直接使用 readdir 的类型信息，避免大支持包逐文件串行 lstat。
        // 实际读取仍通过 resolveSourceFile 重新核对真实路径与文件类型。
        if (entry.isSymbolicLink()) {
          let target
          try { target = await realpath(absolute) } catch {
            skipped.push({ path: relativePath, reason: 'symlink_target_unavailable' })
            continue
          }
          if (sourceRoot && inside(sourceRoot, target) && (await stat(target)).isFile()) {
            files.push(relativePath)
          }
          else skipped.push({ path: relativePath, reason: 'symlink_target_outside_source_root' })
        } else if (entry.isDirectory()) {
          await walk(absolute, relativePath)
          if (!complete) return
        } else if (entry.isFile()) {
          files.push(relativePath)
        }
        else skipped.push({ path: relativePath, reason: 'non_regular' })
      }
    } catch (error) {
      skipped.push({ path: prefix, reason: `inventory_error: ${error instanceof Error ? error.message : String(error)}` })
    } finally {
      await handle?.close().catch(() => undefined)
    }
  }
  await walk(root)
  // 游标使用字符串比较，排序必须采用同一口径（不能使用 localeCompare）。
  return { files: files.sort(), skipped, complete, entriesVisited }
}

async function inventoryPaths(root, sourceRoot, matcher = () => true, refresh = false) {
  const key = `${root}\0${sourceRoot ?? ''}`
  if (refresh) inventoryCache.delete(key)
  // 同步完成标记变化或目录被原子替换时丢弃旧清单；未标记的嵌套修改由 refresh 显式刷新。
  const fingerprint = info => info ? `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}` : ''
  const rootInfo = await stat(root)
  let markerInfo
  try { markerInfo = await stat(resolve(root, '.sync-meta.json')) } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const generation = `${fingerprint(rootInfo)}\0${fingerprint(markerInfo)}`
  let cached = inventoryCache.get(key)
  if (cached?.generation !== generation) {
    inventoryCache.delete(key)
    while (inventoryCache.size >= MAX_INVENTORY_CACHE_ENTRIES) {
      inventoryCache.delete(inventoryCache.keys().next().value)
    }
    cached = { generation, pending: buildInventory(root, sourceRoot) }
    inventoryCache.set(key, cached)
  }
  let found
  try { found = await cached.pending } catch (error) {
    if (inventoryCache.get(key) === cached) inventoryCache.delete(key)
    throw error
  }
  return { ...found, files: found.files.filter(matcher) }
}

function relativePath(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0') || isAbsolute(value)) {
    throw new Error('Expected a relative path inside this support package')
  }
  const parts = value.split('/')
  if (parts.some(part => part === '..' || part === '')) throw new Error('Expected a relative path inside this support package')
  return parts.join('/')
}

async function resolveSourceFile(roots, inputPath) {
  const path = relativePath(inputPath)
  const lexical = resolve(roots.root, path)
  if (!inside(roots.root, lexical)) throw new Error('Source path escapes the analysis root')
  const target = await realpath(lexical)
  const allowed = inside(roots.root, target) || (roots.sourceRoot && inside(roots.sourceRoot, target))
  if (!allowed) throw new Error('Symlink target is outside the approved source root')
  const info = await stat(target)
  if (!info.isFile()) throw new Error('Only regular files can be read')
  return { path, target, info }
}

async function readSource(roots, inputPath, byteLimit = MAX_SOURCE_BYTES) {
  const { path, target, info: before } = await resolveSourceFile(roots, inputPath)
  if (before.size > byteLimit) throw new Error('Source exceeds per-file or remaining search byte budget')
  const raw = await readFile(target)
  const after = await stat(target)
  if (raw.length > byteLimit || before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
    throw new Error('Source changed during read or exceeds limit')
  }
  if (raw.includes(0)) throw new Error('Binary source unsupported; compressed archives/SQLite require a source adapter')
  let text
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(raw) } catch {
    throw new Error('Source is not valid UTF-8 text')
  }
  const lines = text === '' ? [] : text.split(/\r?\n/)
  if (lines.at(-1) === '' && /\r?\n$/.test(text)) lines.pop()
  return { path, raw, lines, info: before }
}

function tarText(header, offset, length) {
  return header.subarray(offset, offset + length).toString('utf8').replace(/\0.*$/su, '').trim()
}

function tarSize(header) {
  const value = tarText(header, 124, 12).replace(/\s+/gu, '')
  if (!/^[0-7]*$/u.test(value)) throw new Error('Unsupported tar size field')
  return value === '' ? 0 : Number.parseInt(value, 8)
}

function safeTarPath(value) {
  const path = value.replace(/^\.\//u, '').replace(/\0+$/gu, '')
  if (!path || path.startsWith('/') || path.includes('\\') || path.split('/').some(part => part === '..')) {
    throw new Error('Archive member path is unsafe')
  }
  return path
}

function paxPath(value) {
  let offset = 0
  while (offset < value.length) {
    const space = value.indexOf(' ', offset)
    if (space < 0) break
    const length = Number.parseInt(value.slice(offset, space), 10)
    if (!Number.isSafeInteger(length) || length <= 0) break
    const record = value.slice(space + 1, offset + length).replace(/\n$/u, '')
    const equal = record.indexOf('=')
    if (equal > 0 && record.slice(0, equal) === 'path') return record.slice(equal + 1)
    offset += length
  }
  return undefined
}

class StreamReader {
  constructor(stream) {
    this.stream = stream
    this.iterator = stream[Symbol.asyncIterator]()
    this.buffer = Buffer.alloc(0)
    this.bytes = 0
  }

  async nextChunk() {
    const value = await this.iterator.next()
    if (value.done) return false
    this.buffer = this.buffer.length === 0 ? Buffer.from(value.value) : Buffer.concat([this.buffer, value.value])
    return true
  }

  async take(length) {
    while (this.buffer.length < length && await this.nextChunk()) { /* 读取到足够字节 */ }
    if (this.buffer.length < length) return undefined
    const value = this.buffer.subarray(0, length)
    this.buffer = this.buffer.subarray(length)
    this.bytes += length
    return value
  }

  async consume(length, callback) {
    let remaining = length
    while (remaining > 0) {
      if (this.buffer.length === 0 && !(await this.nextChunk())) throw new Error('Archive ended inside a member')
      const count = Math.min(remaining, this.buffer.length)
      const value = this.buffer.subarray(0, count)
      this.buffer = this.buffer.subarray(count)
      this.bytes += count
      remaining -= count
      if (callback) await callback(value)
    }
  }
}

function archiveStream(target, path) {
  const source = createReadStream(target)
  if (path.endsWith('.tar.zst') || path.endsWith('.tar.zstd')) return source.pipe(createZstdDecompress())
  if (path.endsWith('.tar.gz') || path.endsWith('.tgz')) return source.pipe(createGunzip())
  if (path.endsWith('.tar')) return source
  source.destroy()
  throw new Error('Expected .tar, .tar.gz, .tgz, .tar.zst, or .tar.zstd')
}

async function walkTar(roots, archivePath, visitor, maxTimeMs = DEFAULT_ARCHIVE_TIME_MS) {
  const source = await resolveSourceFile(roots, archivePath)
  const stream = archiveStream(source.target, source.path)
  const reader = new StreamReader(stream)
  const started = Date.now()
  let entries = 0
  let longName
  let extendedPath
  let complete = true
  let stopReason
  try {
    while (entries < MAX_ARCHIVE_ENTRIES && reader.bytes < MAX_ARCHIVE_STREAM_BYTES) {
      if (Date.now() - started > maxTimeMs) {
        complete = false
        stopReason = 'time_budget'
        break
      }
      const header = await reader.take(512)
      if (header === undefined || header.every(byte => byte === 0)) break
      const size = tarSize(header)
      const type = String.fromCharCode(header[156] || 48)
      const prefix = tarText(header, 345, 155)
      const rawName = longName ?? extendedPath ?? [prefix, tarText(header, 0, 100)].filter(Boolean).join('/')
      longName = undefined
      extendedPath = undefined
      if (type === 'L' || type === 'x') {
        if (size > 1024 * 1024) throw new Error('Archive metadata member is too large')
        const chunks = []
        await reader.consume(size, chunk => chunks.push(Buffer.from(chunk)))
        const metadata = Buffer.concat(chunks).toString('utf8').replace(/\0+$/gu, '')
        if (type === 'L') longName = metadata
        else extendedPath = paxPath(metadata)
      } else {
        const path = safeTarPath(rawName)
        const regular = type === '0' || type === '\0' || type === '7'
        const consume = regular ? await visitor({ path, size, type, archive: source }) : undefined
        await reader.consume(size, consume)
        entries += 1
      }
      const padding = (512 - (size % 512)) % 512
      if (padding) await reader.consume(padding)
    }
    if (entries >= MAX_ARCHIVE_ENTRIES) { complete = false; stopReason = 'entry_budget' }
    if (reader.bytes >= MAX_ARCHIVE_STREAM_BYTES) { complete = false; stopReason = 'byte_budget' }
  } finally {
    stream.destroy()
  }
  return { source, entries, bytes: reader.bytes, complete, stopReason, elapsed_ms: Date.now() - started }
}

export async function archiveInventory(roots, args = {}) {
  const pattern = typeof args.member_pattern === 'string' ? args.member_pattern : '*'
  const matcher = globRegex(pattern)
  const offset = bounded(args.offset, 0, 0, MAX_ARCHIVE_ENTRIES, 'offset')
  const limit = bounded(args.limit, 100, 1, 200, 'limit')
  const maxTimeMs = bounded(args.max_time_ms, DEFAULT_ARCHIVE_TIME_MS, 1000, 60000, 'max_time_ms')
  const matched = []
  const walked = await walkTar(roots, args.path, entry => {
    if (matcher.test(entry.path)) matched.push({ path: entry.path, size: entry.size })
    return undefined
  }, maxTimeMs)
  const members = matched.slice(offset, offset + limit)
  return {
    ...scope(roots), archive_path: walked.source.path, member_pattern: pattern, members,
    matched_count: matched.length, archive_complete: walked.complete, stop_reason: walked.stopReason,
    entries_visited: walked.entries, bytes_streamed: walked.bytes, elapsed_ms: walked.elapsed_ms,
    next_offset: offset + members.length < matched.length ? offset + members.length : null,
  }
}

function lineCollector({ startLine = 1, lineCount = 120, maxChars = 32000, queries, matchMode = 'any', matchLimit = 30 }) {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let remainder = ''
  let line = 0
  let chars = 0
  let binary = false
  const lines = []
  const matches = []
  const accept = value => {
    line += 1
    if (queries) {
      const matched = queries.filter(query => value.includes(query))
      if ((matchMode === 'all' && matched.length === queries.length) || (matchMode === 'any' && matched.length > 0)) {
        if (matches.length < matchLimit) matches.push({ line, text: value.slice(0, 1200), matched_queries: matched, excerpt_truncated: value.length > 1200 })
      }
      return
    }
    if (line < startLine || lines.length >= lineCount || chars >= maxChars) return
    const available = maxChars - chars
    const sliced = value.slice(0, available)
    lines.push({ line, text: sliced, ...(sliced.length < value.length ? { line_truncated: true, total_chars: value.length, next_column: sliced.length } : {}) })
    chars += sliced.length + 1
  }
  return {
    consume(chunk) {
      if (chunk.includes(0)) { binary = true; return }
      const value = decoder.decode(chunk, { stream: true })
      const parts = (remainder + value).split(/\r?\n/u)
      remainder = parts.pop() ?? ''
      for (const part of parts) accept(part)
    },
    finish() {
      const tail = decoder.decode()
      if (remainder || tail) accept(remainder + tail)
      return { lines, matches, total_lines: line, binary }
    },
  }
}

export async function archiveRead(roots, args = {}) {
  const member = safeTarPath(args.member)
  const startLine = bounded(args.start_line, 1, 1, 10000000, 'start_line')
  const lineCount = bounded(args.line_count, 120, 1, 400, 'line_count')
  const maxChars = bounded(args.max_chars, 32000, 1, 64000, 'max_chars')
  const maxTimeMs = bounded(args.max_time_ms, DEFAULT_ARCHIVE_TIME_MS, 1000, 60000, 'max_time_ms')
  let selected
  const walked = await walkTar(roots, args.path, entry => {
    if (entry.path !== member) return undefined
    if (entry.size > MAX_ARCHIVE_MEMBER_BYTES) throw new Error('Archive member exceeds read budget')
    selected = lineCollector({ startLine, lineCount, maxChars })
    return chunk => selected.consume(chunk)
  }, maxTimeMs)
  if (selected === undefined) throw new Error(walked.complete ? 'Archive member not found' : 'Archive member not reached before budget')
  const result = selected.finish()
  if (result.binary) throw new Error('Archive member is binary or contains NUL bytes')
  const identity = hash(`${walked.source.path}:${walked.source.info.size}:${walked.source.info.mtimeMs}:${member}`)
  const currentScope = scope(roots)
  const endLine = result.lines.at(-1)?.line ?? 0
  return {
    ...currentScope, archive_path: walked.source.path, member_path: member,
    path: `${walked.source.path}!${member}`,
    citation_id: `E:${currentScope.scope_id}:${hash(walked.source.path).slice(0, 12)}:${identity.slice(0, 16)}:L${startLine}-${endLine}`,
    start_line: startLine, end_line: endLine, total_lines: result.total_lines, lines: result.lines,
    archive_complete: walked.complete, stop_reason: walked.stopReason, elapsed_ms: walked.elapsed_ms,
    truncated: result.total_lines >= startLine + result.lines.length,
    next_line: result.total_lines >= startLine + result.lines.length ? startLine + result.lines.length : null,
  }
}

export async function archiveSearch(roots, args = {}) {
  const query = typeof args.query === 'string' ? args.query : ''
  const queries = Array.isArray(args.queries)
    ? [...new Set(args.queries.filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean))]
    : query ? [query] : []
  if (queries.length === 0 || queries.length > 20) throw new Error('Expected 1-20 literal queries')
  const matcher = globRegex(typeof args.member_pattern === 'string' ? args.member_pattern : '*')
  const limit = bounded(args.limit, 30, 1, 100, 'limit')
  const maxTimeMs = bounded(args.max_time_ms, DEFAULT_ARCHIVE_TIME_MS, 1000, 60000, 'max_time_ms')
  const matchMode = args.match_mode === 'all' ? 'all' : 'any'
  const matches = []
  const collectors = []
  const walked = await walkTar(roots, args.path, entry => {
    if (!matcher.test(entry.path) || entry.size > MAX_ARCHIVE_MEMBER_BYTES || matches.length >= limit) return undefined
    const collector = lineCollector({ queries, matchMode, matchLimit: limit - matches.length })
    collectors.push({ path: entry.path, collector })
    return chunk => collector.consume(chunk)
  }, maxTimeMs)
  for (const item of collectors) {
    const result = item.collector.finish()
    if (result.binary) continue
    for (const match of result.matches) {
      if (matches.length >= limit) break
      matches.push({ member_path: item.path, ...match, needs_read: true })
    }
  }
  const complete = walked.complete && matches.length < limit
  return {
    ...scope(roots), archive_path: walked.source.path,
    queries, match_mode: matchMode, member_pattern: args.member_pattern ?? '*', matches,
    coverage: complete ? 'complete' : matches.length >= limit ? 'partial_result_limit' : `partial_${walked.stopReason ?? 'archive'}`,
    search_complete: complete, entries_visited: walked.entries, bytes_streamed: walked.bytes, elapsed_ms: walked.elapsed_ms,
    interpretation: 'Archive hits are navigation; call support_archive_read before citing. No hit is not exclusion unless archive_complete is true.',
  }
}

function sqliteValue(value) {
  if (typeof value === 'bigint') return value.toString()
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `<blob:${value.byteLength}>`
  return value
}

export async function sqliteSchema(roots, args = {}) {
  const source = await resolveSourceFile(roots, args.path)
  const db = new DatabaseSync(source.target, { readOnly: true })
  try {
    const objects = db.prepare("SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') ORDER BY name LIMIT 500").all()
      .map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, sqliteValue(value)])))
    return { ...scope(roots), path: source.path, objects }
  } finally { db.close() }
}

export async function sqliteQuery(roots, args = {}) {
  const source = await resolveSourceFile(roots, args.path)
  const sql = typeof args.sql === 'string' ? args.sql.trim().replace(/;\s*$/u, '') : ''
  if (!/^(?:SELECT|WITH)\b/iu.test(sql) || sql.includes(';')) throw new Error('Only one read-only SELECT/WITH statement is allowed')
  const limit = bounded(args.limit, 100, 1, 500, 'limit')
  const params = Array.isArray(args.params) ? args.params : []
  const db = new DatabaseSync(source.target, { readOnly: true })
  let rows
  try {
    rows = db.prepare(`SELECT * FROM (${sql}) AS bounded_query LIMIT ?`).all(...params, limit + 1)
  } finally { db.close() }
  const truncated = rows.length > limit
  const normalized = rows.slice(0, limit).map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, sqliteValue(value)])))
  const currentScope = scope(roots)
  const lines = normalized.map(row => JSON.stringify(row))
  const identity = hash(`${source.path}:${source.info.size}:${source.info.mtimeMs}:${sql}:${JSON.stringify(params)}`)
  return {
    ...currentScope, path: source.path, sql, params, rows: normalized, lines: lines.map((text, index) => ({ line: index + 1, text })),
    citation_id: `E:${currentScope.scope_id}:${hash(source.path).slice(0, 12)}:${identity.slice(0, 16)}:L1-${lines.length}`,
    row_count: normalized.length, truncated,
  }
}

function scope(roots) {
  return {
    scope_id: hash(roots.root).slice(0, 20),
    support_root: roots.root,
    ...(roots.sourceRoot === undefined ? {} : { source_root: roots.sourceRoot }),
    observed_at: new Date().toISOString(),
    collection_status: 'unknown; inspect metadata/summary and files/commands manifests',
    usage: 'File absence/no match does not establish product health; timestamps must be read from source',
  }
}

export async function inventory(roots, args = {}) {
  const started = performance.now()
  const pattern = typeof args.pattern === 'string' ? args.pattern : '*'
  const matcher = globRegex(pattern)
  const offset = bounded(args.offset, 0, 0, MAX_FILES, 'offset')
  const limit = bounded(args.limit, 100, 1, 200, 'limit')
  const found = await inventoryPaths(roots.root, roots.sourceRoot, path => matcher.test(path), args.refresh === true)
  const matches = found.files
  const files = matches.slice(offset, offset + limit)
  return {
    ...scope(roots), pattern, files, matched_count: matches.length,
    inventory_complete: found.complete,
    entries_visited: found.entriesVisited,
    next_offset: offset + files.length < matches.length ? offset + files.length : null,
    skipped_count: found.skipped.length,
    skipped: found.skipped.slice(0, 100),
    skipped_truncated: found.skipped.length > 100,
    elapsed_ms: Math.round(performance.now() - started),
  }
}

export async function read(roots, args = {}) {
  const startLine = bounded(args.start_line, 1, 1, 10000000, 'start_line')
  const lineCount = bounded(args.line_count, 120, 1, 400, 'line_count')
  const columnStart = bounded(args.column_start, 0, 0, 10000000, 'column_start')
  const maxChars = bounded(args.max_chars, 32000, 1, 64000, 'max_chars')
  const source = await readSource(roots, args.path)
  if (startLine > Math.max(1, source.lines.length)) throw new Error('start_line exceeds source length')
  const lines = []
  let chars = 0
  for (let index = startLine - 1; index < Math.min(source.lines.length, startLine - 1 + lineCount); index += 1) {
    const value = source.lines[index]
    const available = maxChars - chars
    if (available <= 0) break
    const sliced = value.slice(columnStart, columnStart + available)
    lines.push({
      line: index + 1,
      text: sliced,
      ...(columnStart > 0 ? { column_start: columnStart } : {}),
      ...(columnStart > 0 || sliced.length < value.length
        ? { line_truncated: true, total_chars: value.length, next_column: columnStart + sliced.length < value.length ? columnStart + sliced.length : null }
        : {}),
    })
    chars += sliced.length
    if (chars < maxChars) chars += 1
    if (sliced.length < value.length - columnStart) break
  }
  const endLine = lines.at(-1)?.line ?? 0
  const sha = hash(source.raw)
  const currentScope = scope(roots)
  return {
    ...currentScope,
    path: source.path,
    source_sha256: sha,
    citation_id: `E:${currentScope.scope_id}:${hash(source.path).slice(0, 12)}:${sha.slice(0, 16)}:L${startLine}-${endLine}`,
    start_line: startLine,
    end_line: endLine,
    total_lines: source.lines.length,
    lines,
    file_mtime_ms: source.info.mtimeMs,
    mtime_is_event_time: false,
    truncated: endLine < source.lines.length,
    next_line: endLine < source.lines.length ? endLine + 1 : null,
  }
}

export async function search(roots, args = {}) {
  const started = performance.now()
  const query = typeof args.query === 'string' ? args.query : ''
  const queries = Array.isArray(args.queries)
    ? [...new Set(args.queries.filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean))]
    : query ? [query] : []
  const pattern = typeof args.pattern === 'string' ? args.pattern : '*'
  const limit = bounded(args.limit, 30, 1, 100, 'limit')
  const matchMode = args.match_mode === 'all' ? 'all' : 'any'
  const afterPath = typeof args.after_path === 'string' ? relativePath(args.after_path) : undefined
  if (queries.length === 0 || queries.length > 20 || queries.some(item => item.length > 1000)) {
    throw new Error('Expected 1-20 literal queries (1-1000 characters each)')
  }
  const matcher = globRegex(pattern)
  const found = await inventoryPaths(roots.root, roots.sourceRoot, path => matcher.test(path), args.refresh === true)
  const candidates = found.files.filter(path => afterPath === undefined || path > afterPath)
  const matches = []
  const skipped = [...found.skipped]
  let bytesScanned = 0
  let filesScanned = 0
  let complete = found.complete
  let stopReason = found.complete ? undefined : 'inventory_limit'
  let lastCompletePath = afterPath ?? null
  for (const path of candidates) {
    if (bytesScanned >= MAX_SEARCH_BYTES || matches.length >= limit) {
      complete = false
      stopReason = bytesScanned >= MAX_SEARCH_BYTES ? 'byte_budget' : 'result_limit'
      break
    }
    try {
      const source = await readSource(roots, path, Math.min(MAX_SOURCE_BYTES, MAX_SEARCH_BYTES - bytesScanned))
      bytesScanned += source.raw.length
      filesScanned += 1
      const sha = hash(source.raw)
      for (let index = 0; index < source.lines.length; index += 1) {
        const matchedQueries = queries.filter(item => source.lines[index].includes(item))
        if ((matchMode === 'all' && matchedQueries.length === queries.length)
          || (matchMode === 'any' && matchedQueries.length > 0)) {
          matches.push({
            path, line: index + 1, text: source.lines[index].slice(0, 1200),
            matched_queries: matchedQueries,
            excerpt_truncated: source.lines[index].length > 1200,
            source_sha256: sha, needs_read: true,
          })
          if (matches.length >= limit) {
            complete = false
            stopReason = 'result_limit'
            break
          }
        }
      }
      if (matches.length < limit) lastCompletePath = path
    } catch (error) {
      skipped.push({ path, reason: error instanceof Error ? error.message : String(error) })
    }
  }
  const coverage = complete && skipped.length === 0 ? 'complete'
    : stopReason === 'byte_budget' ? 'partial_byte_budget'
      : stopReason === 'result_limit' ? 'partial_result_limit'
        : stopReason === 'inventory_limit' ? 'partial_inventory_limit'
          : skipped.length > 0 ? 'partial_skipped_sources' : 'partial'
  return {
    ...scope(roots), ...(queries.length === 1 ? { query: queries[0] } : {}), queries, match_mode: matchMode, pattern, matches,
    coverage,
    search_complete: coverage === 'complete',
    next_after_path: coverage === 'partial_byte_budget' || coverage === 'partial_inventory_limit' ? lastCompletePath : null,
    files_scanned: filesScanned,
    candidate_files: candidates.length,
    entries_visited: found.entriesVisited,
    bytes_scanned: bytesScanned,
    elapsed_ms: Math.round(performance.now() - started),
    skipped_count: skipped.length,
    skipped: skipped.slice(0, 100),
    skipped_truncated: skipped.length > 100,
    interpretation: 'Search hits are navigation; read context before citing. No hit is not exclusion.',
  }
}

function definition(name, description, parameters, operation, config) {
  return {
    name: `mcp__hci_weknora__${name}`,
    description,
    parameters,
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      const roots = await resolveEvidenceRoots(exec.agent, config)
      return operation(roots, args)
    },
  }
}

function ruleDefinition(name, description, parameters, operation) {
  return {
    name: `mcp__hci_weknora__${name}`,
    description,
    parameters,
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      const roots = await resolveRuleRoots(exec.agent)
      return operation(roots, args)
    },
  }
}

function assetDefinition(name, description, parameters, operation) {
  return {
    name: `mcp__hci_weknora__${name}`,
    description,
    parameters,
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      const roots = await resolveAssetRoots(exec.agent)
      return operation(roots, args)
    },
  }
}

async function ruleInventory(roots, args) {
  const result = await inventory(roots, args)
  return {
    rule_root: roots.root,
    pattern: result.pattern,
    files: result.files,
    matched_count: result.matched_count,
    inventory_complete: result.inventory_complete,
    next_offset: result.next_offset,
  }
}

async function ruleRead(roots, args) {
  const result = await read(roots, args)
  return {
    rule_path: result.path,
    start_line: result.start_line,
    end_line: result.end_line,
    total_lines: result.total_lines,
    lines: result.lines,
    truncated: result.truncated,
    next_line: result.next_line,
  }
}

async function assetInventory(roots, args) {
  const pattern = typeof args.pattern === 'string' && args.pattern.startsWith('assets/')
    ? args.pattern.slice('assets/'.length) : args.pattern
  const result = await inventory(roots, { ...args, pattern })
  return {
    asset_root: roots.root,
    pattern: typeof args.pattern === 'string' ? args.pattern : '*',
    files: result.files.map(path => `assets/${path}`),
    matched_count: result.matched_count,
    inventory_complete: result.inventory_complete,
    next_offset: result.next_offset,
  }
}

async function assetRead(roots, args) {
  const path = typeof args.path === 'string' && args.path.startsWith('assets/')
    ? args.path.slice('assets/'.length) : args.path
  const result = await read(roots, { ...args, path })
  return {
    asset_path: `assets/${result.path}`,
    start_line: result.start_line,
    end_line: result.end_line,
    total_lines: result.total_lines,
    lines: result.lines,
    truncated: result.truncated,
    next_line: result.next_line,
  }
}

export function definitions(config = {}) {
  return [
    ruleDefinition('rule_inventory', 'List Markdown guidance in this session\'s materialized rule package. Rule text is methodology, not current-case evidence.', {
      type: 'object', properties: {
        pattern: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' },
      }, additionalProperties: false,
    }, ruleInventory),
    ruleDefinition('rule_read', 'Read Markdown guidance from this session\'s materialized rule package. This does not create an E evidence citation.', {
      type: 'object', properties: {
        path: { type: 'string' }, start_line: { type: 'integer' }, line_count: { type: 'integer' },
        column_start: { type: 'integer' }, max_chars: { type: 'integer' },
      }, required: ['path'], additionalProperties: false,
    }, ruleRead),
    assetDefinition('rule_asset_inventory', 'List read-only reference assets from this session\'s materialized rule package. Returned paths include the assets/ prefix. Assets are methodology references, not current-case E evidence.', {
      type: 'object', properties: {
        pattern: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' },
      }, additionalProperties: false,
    }, assetInventory),
    assetDefinition('rule_asset_read', 'Read UTF-8 lines from one reference asset in this session\'s materialized rule package. Accepts assets/diskchecker.py or diskchecker.py. This does not execute the asset or create an E evidence citation.', {
      type: 'object', properties: {
        path: { type: 'string' }, start_line: { type: 'integer' }, line_count: { type: 'integer' },
        column_start: { type: 'integer' }, max_chars: { type: 'integer' },
      }, required: ['path'], additionalProperties: false,
    }, assetRead),
    definition('support_inventory', 'Discover files only in this session\'s bound HCI support package. Reuse the cached file list; set refresh=true after material changes.', {
      type: 'object', properties: {
        pattern: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' }, refresh: { type: 'boolean' },
      }, additionalProperties: false,
    }, inventory, config),
    definition('support_read', 'Read UTF-8 source lines from this session\'s bound HCI support package and return an E citation.', {
      type: 'object', properties: {
        path: { type: 'string' }, start_line: { type: 'integer' }, line_count: { type: 'integer' },
        column_start: { type: 'integer' }, max_chars: { type: 'integer' },
      }, required: ['path'], additionalProperties: false,
    }, read, config),
    definition('support_search', 'Literal search in this session\'s bound HCI support package. A hit is navigation and must be read.', {
      type: 'object', properties: {
        query: { type: 'string' }, queries: { type: 'array', items: { type: 'string' }, maxItems: 20 },
        match_mode: { type: 'string', enum: ['any', 'all'] }, pattern: { type: 'string' },
        after_path: { type: 'string' }, limit: { type: 'integer' },
        refresh: { type: 'boolean' },
      }, anyOf: [{ required: ['query'] }, { required: ['queries'] }], additionalProperties: false,
    }, search, config),
    definition('support_archive_inventory', 'List members of one bound .tar/.tar.gz/.tar.zst archive without extracting it.', {
      type: 'object', properties: {
        path: { type: 'string' }, member_pattern: { type: 'string' }, offset: { type: 'integer' },
        limit: { type: 'integer' }, max_time_ms: { type: 'integer' },
      }, required: ['path'], additionalProperties: false,
    }, archiveInventory, config),
    definition('support_archive_search', 'Literal search inside selected text members of one bound tar archive. Hits require support_archive_read before citation.', {
      type: 'object', properties: {
        path: { type: 'string' }, member_pattern: { type: 'string' }, query: { type: 'string' },
        queries: { type: 'array', items: { type: 'string' }, maxItems: 20 },
        match_mode: { type: 'string', enum: ['any', 'all'] }, limit: { type: 'integer' }, max_time_ms: { type: 'integer' },
      }, required: ['path'], anyOf: [{ required: ['query'] }, { required: ['queries'] }], additionalProperties: false,
    }, archiveSearch, config),
    definition('support_archive_read', 'Read UTF-8 lines from one selected member of a bound tar archive without extracting it, returning E evidence.', {
      type: 'object', properties: {
        path: { type: 'string' }, member: { type: 'string' }, start_line: { type: 'integer' },
        line_count: { type: 'integer' }, max_chars: { type: 'integer' }, max_time_ms: { type: 'integer' },
      }, required: ['path', 'member'], additionalProperties: false,
    }, archiveRead, config),
    definition('support_sqlite_schema', 'List tables/views from one bound SQLite database in read-only mode.', {
      type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false,
    }, sqliteSchema, config),
    definition('support_sqlite_query', 'Run one bounded read-only SELECT/WITH query against a bound SQLite database, returning E evidence.', {
      type: 'object', properties: {
        path: { type: 'string' }, sql: { type: 'string' },
        params: { type: 'array', items: { type: ['string', 'number', 'null'] }, maxItems: 50 }, limit: { type: 'integer' },
      }, required: ['path', 'sql'], additionalProperties: false,
    }, sqliteQuery, config),
  ]
}

export function apply(ctx, config = {}) {
  for (const item of definitions(config)) ctx.tools.register(item)
}
