import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { opendir, realpath, stat } from 'node:fs/promises'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createGunzip, createZstdDecompress } from 'node:zlib'
import { caseAgent } from './case-agent.mjs'
import { remoteInventoryPaths, resolveRemoteEvidenceContext, runRemoteOp } from './remote-evidence.mjs'
import { dumpAnalyze, etlAnalyze, evtxAnalyze, packetAnalyze, procmonAnalyze } from './specialized-tools.mjs'
import { bundleMap, collectorManifest } from './bundle-map.mjs'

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
const INVENTORY_CACHE_TTL_MS = 15_000
const inventoryCache = new Map()
const analysisLeaseCache = new Map()

async function protectActiveHciReading(root, owner) {
  const url = process.env.DSH_TICKET_SYNC_LEASE_URL?.trim()
  const token = process.env.DSH_TICKET_SYNC_LEASE_TOKEN?.trim()
  if (!url && !token) return
  if (!url || !token) throw new Error('DSH ticket-sync lease URL and token must be configured together')
  const ticketId = basename(root)
  if (!/^Q\d{13}$/u.test(ticketId)) return
  let hasHci = false
  for (const candidate of ['hci', 'log_list.json']) {
    try { await stat(resolve(root, candidate)); hasHci = true; break } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  if (!hasHci) {
    const handle = await opendir(root)
    try { for await (const entry of handle) if (entry.name.startsWith('sp_')) { hasHci = true; break } }
    finally { await handle.close().catch(() => undefined) }
  }
  if (!hasHci) return
  const sessionId = String(owner?.id ?? owner?.session?.header?.id ?? '')
  if (!sessionId) throw new Error('Analysis lease needs a bound session id')
  const leaseId = createHash('sha256').update(sessionId).digest('hex').slice(0, 32)
  const key = `${root}\0${leaseId}`
  if ((analysisLeaseCache.get(key) ?? 0) > Date.now() - 60_000) return
  const response = await fetch(`${url.replace(/\/$/u, '')}/materials/${ticketId}/analysis-lease`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'x-ticket-lease-token': token },
    body: JSON.stringify({ leaseId, ttlSeconds: 7200 }),
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error(`Ticket analysis lease failed (${response.status})`)
  analysisLeaseCache.set(key, Date.now())
}

function hash(value) {
  return createHash('sha256').update(value).digest('hex')
}

// 长期账本只保存片段；复制字符串可断开 V8 sliced string 对整份原文的 parent 引用。
function detachText(value) {
  // 按 UTF-16 复制，不能让列分页切开的代理对被 UTF-8 编码替换为 U+FFFD。
  return Buffer.from(value, 'utf16le').toString('utf16le')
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
    if (isAbsolute(relativeDirectory)) throw new Error('WeCom task directory must be relative to its workspace')
    const remoteContext = resolveRemoteEvidenceContext(owner, relativeDirectory, absoluteDirectory)
    if (remoteContext) {
      const sourceRoot = typeof bound?.materializedPath === 'string' && bound.materializedPath.trim()
        ? await checkedDirectory(bound.materializedPath, 'HCI rule workspace root') : undefined
      return {
        ...remoteContext,
        sourceRoot,
        ...(typeof config.remoteExecutor === 'function' ? { remoteExecutor: config.remoteExecutor } : {}),
      }
    }
    if (typeof config.workspaceRoot !== 'string' || !config.workspaceRoot.trim()) {
      throw new Error('WECOM_WORKSPACE_ROOT is required for a WeCom-bound diagnosis session')
    }
    const workspace = await checkedDirectory(config.workspaceRoot, 'WeCom workspace root')
    const target = await checkedDirectory(
      typeof absoluteDirectory === 'string' && absoluteDirectory.trim()
        ? absoluteDirectory : resolve(workspace, relativeDirectory),
      'WeCom task directory',
    )
    if (target === workspace || !inside(workspace, target)) {
      throw new Error('WeCom task directory resolves outside its workspace')
    }
    await protectActiveHciReading(target, owner)
    const sourceRoot = typeof bound?.materializedPath === 'string' && bound.materializedPath.trim()
      ? await checkedDirectory(bound.materializedPath, 'HCI rule workspace root') : undefined
    return { root: target, sourceRoot }
  }
  if (config.allowFallbackSupportRoot === true
    && typeof config.fallbackSupportRoot === 'string' && config.fallbackSupportRoot.trim()) {
    const root = await checkedDirectory(config.fallbackSupportRoot, 'HCI fallback support root')
    await protectActiveHciReading(root, owner)
    return { root, sourceRoot: undefined }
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

async function buildInventory(root, sourceRoot, directory = '', afterPath = '', entryLimit = MAX_FILES) {
  const files = []
  const skipped = []
  let complete = true
  let entriesVisited = 0
  let lastVisited = null
  async function walk(directory, prefix = '') {
    let handle
    try {
      handle = await opendir(directory)
      const entries = []
      for await (const entry of handle) entries.push(entry)
      const sortKey = entry => entry.name + (entry.isDirectory() ? '/' : '')
      entries.sort((left, right) => sortKey(left) < sortKey(right) ? -1 : sortKey(left) > sortKey(right) ? 1 : 0)
      for (const entry of entries) {
        const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name
        if (relativePath === 'vdi/.batches' && !directory.startsWith('vdi/.batches')) continue
        if (relativePath === 'hci/.collection-batches' && !directory.startsWith('hci/.collection-batches')) continue
        // 直接剪掉游标之前的子树，使清单上限后的文件也能接续发现。
        if ((relativePath + (entry.isDirectory() ? '/' : '')) < afterPath
          && (!entry.isDirectory() || !afterPath.startsWith(relativePath + '/'))) continue
        const alreadyVisited = relativePath === afterPath || (entry.isDirectory() && afterPath.startsWith(relativePath + '/'))
        if (!alreadyVisited) entriesVisited += 1
        if (entriesVisited > entryLimit) {
          complete = false
          return
        }
        const absolute = resolve(directory, entry.name)
        if (!alreadyVisited) lastVisited = entry.isDirectory() ? `${relativePath}/.` : relativePath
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
  const narrowed = await realpath(resolve(root, directory))
  if (!inside(root, narrowed) && !(sourceRoot && inside(sourceRoot, narrowed))) throw new Error('Inventory directory is outside approved source root')
  await walk(narrowed, directory)
  // 游标使用字符串比较，排序必须采用同一口径（不能使用 localeCompare）。
  return { files: files.sort(), skipped, complete, entriesVisited, nextInventoryPath: complete ? null : lastVisited }
}

async function inventoryPaths(root, sourceRoot, matcher = () => true, refresh = false, directory = '', afterPath = '', entryLimit = MAX_FILES) {
  const key = `${root}\0${sourceRoot ?? ''}\0${directory}\0${afterPath}\0${entryLimit}`
  if (refresh) {
    for (const cachedKey of inventoryCache.keys()) if (cachedKey.startsWith(`${root}\0${sourceRoot ?? ''}\0`)) inventoryCache.delete(cachedKey)
  }
  // 同步标记变化或目录替换立即失效；人工向 VDI 深层补文件时由短时限兜底。
  const fingerprint = info => info ? `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}` : ''
  const rootInfo = await stat(root)
  let markerInfo
  try { markerInfo = await stat(resolve(root, '.sync-meta.json')) } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const generation = `${fingerprint(rootInfo)}\0${fingerprint(markerInfo)}`
  let cached = inventoryCache.get(key)
  if (cached?.generation !== generation || (cached && Date.now() - cached.createdAt >= INVENTORY_CACHE_TTL_MS)) {
    inventoryCache.delete(key)
    while (inventoryCache.size >= MAX_INVENTORY_CACHE_ENTRIES) {
      inventoryCache.delete(inventoryCache.keys().next().value)
    }
    cached = { generation, createdAt: Date.now(), pending: buildInventory(root, sourceRoot, directory, afterPath, entryLimit) }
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

// 规则工具的路径基准就是规则包的 knowledge/ 子目录；会话提示词把规则文件标注为
// knowledge/...，agent 容易把这个前缀也带进入参，拼出 knowledge/knowledge/...
// 后误报「文件不存在」。与 assets/ 前缀处理保持一致：入参容忍该前缀，工具内部按
// 相对 knowledge/ 根的路径解析。
function ruleRelativePath(value) {
  return typeof value === 'string' && value.startsWith('knowledge/') ? value.slice('knowledge/'.length) : value
}

export async function resolveSourceFile(roots, inputPath) {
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
  if (roots.isRemote) {
    const data = await runRemoteOp(roots, 'archive_inventory', {
      path: relativePath(args.path), member_pattern: pattern, offset, limit, max_time_ms: maxTimeMs,
    }, { remoteExecutor: roots.remoteExecutor })
    return { ...scope(roots), ...data }
  }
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

function lineCollector({ startLine = 1, lineCount = 120, maxChars = 32000, columnStart = 0, queries, matchMode = 'any', matchLimit = 30 }) {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let line = 0
  let chars = 0
  let binary = false
  const lines = []
  const matches = []
  let length = 0
  let parts = []
  let selectedLength = 0
  let queryTail = ''
  let matched = new Set()
  let pendingCR = ''
  let selectingStopped = false
  let consumedBytes = 0
  let lineEndBytes = 0
  const queryWindow = Math.max(0, ...(queries ?? []).map(query => query.length - 1))
  const append = value => {
    consumedBytes += Buffer.byteLength(value)
    const from = queries ? 0 : columnStart
    const capacity = queries ? 1200 : Math.max(0, maxChars - chars)
    if (queries || (!selectingStopped && line + 1 >= startLine && lines.length < lineCount)) {
      const start = Math.max(0, from - length)
      const end = Math.min(value.length, from + capacity - length)
      if (end > start) {
        parts.push(detachText(value.slice(start, end)))
        selectedLength += end - start
      }
    }
    if (queries) {
      const window = queryTail + value
      for (const query of queries) if (window.includes(query)) matched.add(query)
      queryTail = queryWindow ? detachText(window.slice(-queryWindow)) : ''
    }
    length += value.length
  }
  const complete = () => {
    line += 1
    lineEndBytes = consumedBytes
    const text = parts.join('')
    if (queries) {
      if ((matchMode === 'all' ? matched.size === queries.length : matched.size > 0) && matches.length < matchLimit) {
        matches.push({ line, text, matched_queries: queries.filter(query => matched.has(query)), excerpt_truncated: length > 1200 })
      }
    } else if (!selectingStopped && line >= startLine && lines.length < lineCount && chars < maxChars) {
      lines.push({ line, text, ...(columnStart > 0 ? { column_start: columnStart } : {}),
        ...(columnStart > 0 || selectedLength < length ? { line_truncated: true, total_chars: length, next_column: columnStart + selectedLength < length ? columnStart + selectedLength : null } : {}) })
      chars += selectedLength + 1
      selectingStopped = selectedLength < length - columnStart
    }
    length = 0
    parts = []
    selectedLength = 0
    matched = new Set()
    queryTail = ''
  }
  const consumeText = text => {
    let value = pendingCR + text
    pendingCR = value.endsWith('\r') ? '\r' : ''
    if (pendingCR) value = value.slice(0, -1)
    let start = 0
    let end
    while ((end = value.indexOf('\n', start)) !== -1) {
      const cr = end > start && value[end - 1] === '\r'
      append(value.slice(start, cr ? end - 1 : end))
      consumedBytes += cr ? 2 : 1
      complete()
      start = end + 1
      if (queries && matches.length >= matchLimit) return
    }
    append(value.slice(start))
  }
  return {
    get done() { return queries ? matches.length >= matchLimit : selectingStopped || lines.length >= lineCount || chars >= maxChars },
    get cursorBytes() { return lineEndBytes },
    get result() { return { lines, matches, total_lines: line, binary } },
    consume(chunk) {
      if (chunk.includes(0)) { binary = true; return }
      consumeText(decoder.decode(chunk, { stream: true }))
    },
    finish(exhausted = true) {
      if (exhausted && (!queries || matches.length < matchLimit)) {
        consumeText(decoder.decode())
        if (pendingCR) { append(pendingCR); pendingCR = '' }
        if (length) complete()
      }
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
  if (roots.isRemote) {
    const data = await runRemoteOp(roots, 'archive_read', {
      path: relativePath(args.path), member, start_line: startLine, line_count: lineCount, max_chars: maxChars, max_time_ms: maxTimeMs,
    }, { remoteExecutor: roots.remoteExecutor })
    const currentScope = scope(roots)
    const { identity, ...rest } = data
    return {
      ...currentScope,
      ...rest,
      citation_id: `E:${currentScope.scope_id}:${hash(data.archive_path).slice(0, 12)}:${String(identity).slice(0, 16)}:L${startLine}-${data.end_line}`,
    }
  }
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
  if (roots.isRemote) {
    const data = await runRemoteOp(roots, 'archive_search', {
      path: relativePath(args.path), member_pattern: args.member_pattern ?? '*', queries, match_mode: matchMode, limit, max_time_ms: maxTimeMs,
    }, { remoteExecutor: roots.remoteExecutor })
    return {
      ...scope(roots),
      ...data,
      interpretation: 'Archive hits are navigation; call support_archive_read before citing. No hit is not exclusion unless archive_complete is true.',
    }
  }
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
  if (roots.isRemote) {
    const data = await runRemoteOp(roots, 'sqlite_schema', { path: relativePath(args.path) }, { remoteExecutor: roots.remoteExecutor })
    return { ...scope(roots), ...data }
  }
  const source = await resolveSourceFile(roots, args.path)
  const db = new DatabaseSync(source.target, { readOnly: true })
  try {
    const objects = db.prepare("SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') ORDER BY name LIMIT 500").all()
      .map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, sqliteValue(value)])))
    return { ...scope(roots), path: source.path, objects }
  } finally { db.close() }
}

export async function sqliteQuery(roots, args = {}) {
  if (roots.isRemote) {
    const sql = typeof args.sql === 'string' ? args.sql.trim().replace(/;\s*$/u, '') : ''
    if (!/^(?:SELECT|WITH)\b/iu.test(sql) || sql.includes(';')) throw new Error('Only one read-only SELECT/WITH statement is allowed')
    const limit = bounded(args.limit, 100, 1, 500, 'limit')
    const params = Array.isArray(args.params) ? args.params : []
    const data = await runRemoteOp(roots, 'sqlite_query', {
      path: relativePath(args.path), sql, params, limit,
    }, { remoteExecutor: roots.remoteExecutor })
    const currentScope = scope(roots)
    const { identity, ...rest } = data
    return {
      ...currentScope,
      ...rest,
      citation_id: `E:${currentScope.scope_id}:${hash(data.path).slice(0, 12)}:${String(identity).slice(0, 16)}:L1-${data.lines.length}`,
    }
  }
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
  const directory = args.directory ? relativePath(args.directory) : ''
  const afterPath = args.after_path ? relativePath(args.after_path) : ''
  const found = roots.isRemote
    ? await remoteInventoryPaths(roots, path => matcher.test(path), args.refresh === true, directory, afterPath,
      bounded(args.entry_limit, MAX_FILES, 1, MAX_FILES, 'entry_limit'), { remoteExecutor: roots.remoteExecutor })
    : await inventoryPaths(roots.root, roots.sourceRoot, path => matcher.test(path), args.refresh === true, directory, afterPath,
      bounded(args.entry_limit, MAX_FILES, 1, MAX_FILES, 'entry_limit'))
  const matches = found.files.filter(path => !afterPath || path > afterPath)
  const files = matches.slice(offset, offset + limit)
  return {
    ...scope(roots), pattern, files, matched_count: matches.length,
    inventory_complete: found.complete,
    entries_visited: found.entriesVisited,
    next_offset: offset + files.length < matches.length ? offset + files.length : null,
    next_after_path: found.nextInventoryPath,
    directory,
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
  if (roots.isRemote) {
    const data = await runRemoteOp(roots, 'read', {
      path: relativePath(args.path),
      start_line: startLine,
      line_count: lineCount,
      column_start: columnStart,
      max_chars: maxChars,
    }, { remoteExecutor: roots.remoteExecutor })
    const currentScope = scope(roots)
    const digestHex = data.source_sha256 || data.source_fingerprint
    return {
      ...currentScope,
      ...data,
      citation_id: `E:${currentScope.scope_id}:${hash(data.path).slice(0, 12)}:${String(digestHex).slice(0, 16)}:L${startLine}-${data.end_line}`,
    }
  }
  const resolved = await resolveSourceFile(roots, args.path)
  if (resolved.info.size > MAX_SOURCE_BYTES) {
    const collector = lineCollector({ startLine, lineCount, maxChars, columnStart })
    const stream = createReadStream(resolved.target)
    const started = Date.now()
    let bytes = 0
    let exhausted = true
    try {
      for await (const chunk of stream) {
        bytes += chunk.length
        collector.consume(chunk)
        if (collector.done) { exhausted = false; break }
        if (bytes >= MAX_ARCHIVE_STREAM_BYTES || Date.now() - started > DEFAULT_ARCHIVE_TIME_MS) throw new Error('Large source read budget exhausted; narrow the line range')
      }
    } finally { stream.destroy() }
    const result = collector.finish(exhausted)
    const after = await stat(resolved.target)
    if (after.size !== resolved.info.size || after.mtimeMs !== resolved.info.mtimeMs) throw new Error('Source changed during read')
    if (result.binary) throw new Error('Binary source unsupported; use a source adapter')
    if (!result.lines.length) throw new Error('start_line exceeds source length')
    const endLine = result.lines.at(-1).line
    // 大文件引用采用与归档一致的来源版本指纹，不冒充全文 SHA256。
    const identity = hash(`${resolved.path}:${after.size}:${after.mtimeMs}:${after.ctimeMs}`)
    const currentScope = scope(roots)
    return { ...currentScope, path: resolved.path, source_fingerprint: identity,
      citation_id: `E:${currentScope.scope_id}:${hash(resolved.path).slice(0, 12)}:${identity.slice(0, 16)}:L${startLine}-${endLine}`,
      start_line: startLine, end_line: endLine, lines: result.lines, total_lines: exhausted ? result.total_lines : null,
      truncated: !exhausted || endLine < result.total_lines, next_line: !exhausted || endLine < result.total_lines ? endLine + 1 : null,
      file_mtime_ms: after.mtimeMs, mtime_is_event_time: false }
  }
  const collector = lineCollector({ startLine, lineCount, maxChars, columnStart })
  const digest = createHash('sha256')
  const stream = createReadStream(resolved.target)
  let bytes = 0
  try {
    for await (const chunk of stream) {
      bytes += chunk.length
      if (bytes > MAX_SOURCE_BYTES) throw new Error('Source exceeds per-file or remaining search byte budget')
      digest.update(chunk)
      collector.consume(chunk)
    }
  } finally { stream.destroy() }
  const after = await stat(resolved.target)
  if (bytes !== resolved.info.size || resolved.info.size !== after.size || resolved.info.mtimeMs !== after.mtimeMs) {
    throw new Error('Source changed during read')
  }
  const result = collector.finish()
  if (result.binary) throw new Error('Binary source unsupported; use a source adapter')
  if (!result.lines.length) throw new Error('start_line exceeds source length')
  const endLine = result.lines.at(-1).line
  const sha = digest.digest('hex')
  const currentScope = scope(roots)
  return {
    ...currentScope,
    path: resolved.path,
    source_sha256: sha,
    citation_id: `E:${currentScope.scope_id}:${hash(resolved.path).slice(0, 12)}:${sha.slice(0, 16)}:L${startLine}-${endLine}`,
    start_line: startLine,
    end_line: endLine,
    total_lines: result.total_lines,
    lines: result.lines,
    file_mtime_ms: resolved.info.mtimeMs,
    mtime_is_event_time: false,
    truncated: endLine < result.total_lines,
    next_line: endLine < result.total_lines ? endLine + 1 : null,
  }
}

// 从行边界按字节接续，避免大文件超过 64 MiB 后整文件跳过或每次从头扫描。
async function searchFile(roots, path, queries, matchMode, limit, byteBudget, startByte = 0, startLine = 0) {
  const source = await resolveSourceFile(roots, path)
  const collector = lineCollector({ queries, matchMode, matchLimit: limit })
  let bytesRead = 0
  let limited = false
  let result
  if (startByte < source.info.size) {
    const stream = createReadStream(source.target, { start: startByte, end: startByte + byteBudget - 1 })
    try {
      for await (const chunk of stream) {
        bytesRead += chunk.length
        collector.consume(chunk)
        if (collector.done) { limited = true; break }
      }
    } finally { stream.destroy() }
    const eof = startByte + bytesRead >= source.info.size
    // 扫描预算结束时不能把半行冒充完整命中；游标停留在最后完整行。
    if (limited || eof) result = collector.finish()
  }
  result ??= collector.result
  if (result.binary) throw new Error('Binary source unsupported; use a source adapter')
  const cursorByte = startByte + collector.cursorBytes
  const line = startLine + result.total_lines
  const matches = result.matches.map(match => ({ ...match, path, line: startLine + match.line, needs_read: true }))
  const after = await stat(source.target)
  if (source.info.size !== after.size || source.info.mtimeMs !== after.mtimeMs) throw new Error('Source changed during search')
  return { matches, bytesRead, cursorByte, line, complete: cursorByte >= source.info.size, limited }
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
  const afterByte = bounded(args.after_byte, 0, 0, Number.MAX_SAFE_INTEGER, 'after_byte')
  const afterLine = bounded(args.after_line, 0, 0, 10000000, 'after_line')
  if ((afterByte || afterLine) && !afterPath) throw new Error('after_path is required for a line/byte cursor')
  const directory = args.directory ? relativePath(args.directory) : ''
  if (queries.length === 0 || queries.length > 20 || queries.some(item => item.length > 1000)) {
    throw new Error('Expected 1-20 literal queries (1-1000 characters each)')
  }
  if (roots.isRemote) {
    const data = await runRemoteOp(roots, 'search', {
      queries,
      match_mode: matchMode,
      pattern,
      limit,
      after_path: afterPath ?? null,
      after_byte: afterByte,
      after_line: afterLine,
      directory,
      entry_limit: bounded(args.entry_limit, MAX_FILES, 1, MAX_FILES, 'entry_limit'),
    }, { remoteExecutor: roots.remoteExecutor })
    return {
      ...scope(roots),
      ...(queries.length === 1 ? { query: queries[0] } : {}),
      ...data,
      interpretation: 'Search hits are navigation; read context before citing. No hit is not exclusion.',
    }
  }
  const matcher = globRegex(pattern)
  const found = await inventoryPaths(roots.root, roots.sourceRoot, path => matcher.test(path), args.refresh === true, directory, afterPath ?? '',
    bounded(args.entry_limit, MAX_FILES, 1, MAX_FILES, 'entry_limit'))
  const candidates = found.files.filter(path => afterPath === undefined || path > afterPath || (path === afterPath && afterByte > 0))
  const matches = []
  const skipped = [...found.skipped]
  let bytesScanned = 0
  let filesScanned = 0
  let complete = found.complete
  let stopReason = found.complete ? undefined : 'inventory_limit'
  let lastCompletePath = afterPath ?? null
  let nextByte = 0
  let nextLine = 0
  for (const path of candidates) {
    if (bytesScanned >= MAX_SEARCH_BYTES || matches.length >= limit) {
      complete = false
      stopReason = bytesScanned >= MAX_SEARCH_BYTES ? 'byte_budget' : 'result_limit'
      break
    }
    try {
      const source = await searchFile(roots, path, queries, matchMode, limit - matches.length, MAX_SEARCH_BYTES - bytesScanned,
        path === afterPath ? afterByte : 0, path === afterPath ? afterLine : 0)
      bytesScanned += source.bytesRead
      filesScanned += 1
      matches.push(...source.matches)
      lastCompletePath = path
      if (!source.complete) {
        complete = false
        stopReason = source.limited ? 'result_limit' : 'byte_budget'
        nextByte = source.cursorByte
        nextLine = source.line
        if (nextByte === 0) skipped.push({ path, reason: 'single_line_exceeds_search_budget; use support_read column slices' })
        break
      }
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
    next_after_path: stopReason === 'inventory_limit' ? found.nextInventoryPath : complete ? null : lastCompletePath,
    next_after_byte: nextByte,
    next_after_line: nextLine,
    directory,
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
  const result = await inventory(roots, { ...args, pattern: ruleRelativePath(args.pattern) })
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
  const result = await read(roots, { ...args, path: ruleRelativePath(args.path) })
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
    ruleDefinition('rule_inventory', 'List Markdown guidance under knowledge/ in this session\'s materialized rule package. Paths are relative to knowledge/; a leading knowledge/ is accepted. Rule text is methodology, not current-case evidence.', {
      type: 'object', properties: {
        pattern: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' },
      }, additionalProperties: false,
    }, ruleInventory),
    ruleDefinition('rule_read', 'Read Markdown guidance under knowledge/ from this session\'s materialized rule package. Use paths returned by rule_inventory (relative to knowledge/, or optionally prefixed with knowledge/). This does not create an E evidence citation.', {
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
    definition('support_inventory', 'Discover files in this session\'s bound HCI/VDI case directory. Refresh after material changes; the inventory cache also expires after 15 seconds.', {
      type: 'object', properties: {
        pattern: { type: 'string' }, directory: { type: 'string', description: 'Relative node/subdirectory to prune traversal before inventory limits.' }, after_path: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' }, refresh: { type: 'boolean' },
        entry_limit: { type: 'integer', minimum: 1, maximum: MAX_FILES },
      }, additionalProperties: false,
    }, inventory, config),
    definition('support_bundle_map', 'Classify bound HCI/VDI paths, endpoint instances and material formats. Directory names and format hints are navigation clues.', {
      type: 'object', properties: {
        pattern: { type: 'string' }, directory: { type: 'string' }, after_path: { type: 'string' },
        offset: { type: 'integer', minimum: 0 }, limit: { type: 'integer', minimum: 1, maximum: 200 },
        refresh: { type: 'boolean' },
        entry_limit: { type: 'integer', minimum: 1, maximum: MAX_FILES },
      }, additionalProperties: false,
    }, bundleMap, config),
    definition('support_collect_manifest', 'Summarize bounded per-node log_collect action results from a bound log_list.json. Navigation only; read original records before citing.', {
      type: 'object', properties: {
        path: { type: 'string', pattern: '^(?:log_list\\.json|hci/log_list\\.json|hci/\\.collection-batches/[0-9]+-[0-9]+/log_list\\.json)$' },
      }, additionalProperties: false,
    }, collectorManifest, config),
    definition('support_read', 'Read UTF-8 source lines from this session\'s bound HCI/VDI case directory and return an E citation.', {
      type: 'object', properties: {
        path: { type: 'string' }, start_line: { type: 'integer' }, line_count: { type: 'integer' },
        column_start: { type: 'integer' }, max_chars: { type: 'integer' },
      }, required: ['path'], additionalProperties: false,
    }, read, config),
    definition('support_search', 'Literal search in this session\'s bound HCI/VDI case directory. A hit is navigation and must be read.', {
      type: 'object', properties: {
        query: { type: 'string' }, queries: { type: 'array', items: { type: 'string' }, maxItems: 20 },
        match_mode: { type: 'string', enum: ['any', 'all'] }, pattern: { type: 'string' },
        after_path: { type: 'string' }, limit: { type: 'integer' },
        refresh: { type: 'boolean' },
        directory: { type: 'string', description: 'Relative node/subdirectory to restrict traversal before scanning.' },
        after_byte: { type: 'integer', description: 'Use next_after_byte with next_after_path and next_after_line to resume the same file.' },
        after_line: { type: 'integer' },
        entry_limit: { type: 'integer', minimum: 1, maximum: MAX_FILES },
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
    definition('support_packet_analyze', 'Analyze selected PCAP/PCAPNG frames from the bound support package. Returns bounded source-backed packet observations.', {
      type: 'object', properties: {
        path: { type: 'string' }, ip: { type: 'string' }, port: { type: 'integer' },
        max_packets: { type: 'integer', minimum: 1, maximum: 20000 },
      }, required: ['path'], additionalProperties: false,
    }, (roots, args) => packetAnalyze(roots, args, config), config),
    definition('support_dump_analyze', 'Analyze one bound Windows dump offline and return bounded source-backed findings.', {
      type: 'object', properties: {
        path: { type: 'string' }, header_only: { type: 'boolean' },
      }, required: ['path'], additionalProperties: false,
    }, (roots, args) => dumpAnalyze(roots, args, config), config),
    definition('support_evtx_analyze', 'Stream one bound Windows .evtx event log offline. Returns bounded event statistics, filtered representative events and a source-backed E citation.', {
      type: 'object', properties: {
        path: { type: 'string' },
        start_time: { type: 'string', description: 'ISO-8601 start time. Timestamps without an offset are treated as UTC.' },
        end_time: { type: 'string', description: 'ISO-8601 end time. Timestamps without an offset are treated as UTC.' },
        event_ids: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 65535 }, maxItems: 50 },
        levels: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 5 }, maxItems: 6 },
        provider: { type: 'string', description: 'Case-insensitive provider substring.' },
        channel: { type: 'string', description: 'Case-insensitive channel substring.' },
        keyword: { type: 'string', description: 'Case-insensitive literal match against the event XML.' },
        max_events: { type: 'integer', minimum: 1, maximum: 200 },
      }, required: ['path'], additionalProperties: false,
    }, (roots, args) => evtxAnalyze(roots, args, config), config),
    definition('support_etl_analyze', 'Scan one bound Windows WPR/xperf .etl trace offline. Returns bounded trace, CPU, memory, disk, process, module and ETW statistics with a source-backed E citation.', {
      type: 'object', properties: {
        path: { type: 'string' },
        start_time: { type: 'string', description: 'ISO-8601 trace window start. Timestamps without an offset are treated as UTC.' },
        end_time: { type: 'string', description: 'ISO-8601 trace window end. Timestamps without an offset are treated as UTC.' },
        max_chunks: { type: 'integer', minimum: 1, maximum: 200000, description: 'Optional scan budget in ETL chunks, including the header chunk.' },
      }, required: ['path'], additionalProperties: false,
    }, (roots, args) => etlAnalyze(roots, args, config), config),
    definition('support_procmon_analyze', 'Stream one bound Process Monitor XML file offline with bounded memory. Returns statistics, optional filtered representative events and a source-backed E citation.', {
      type: 'object', properties: {
        path: { type: 'string' },
        process: { type: 'string', description: 'Case-insensitive process name substring.' },
        pid: { type: 'integer', minimum: 0, maximum: 2147483647 },
        operation: { type: 'string', description: 'Case-insensitive exact operation name.' },
        result: { type: 'string', description: 'Case-insensitive exact result name.' },
        failed_only: { type: 'boolean' },
        keyword: { type: 'string', description: 'Case-insensitive literal match against Path, Detail or Operation.' },
        time_start: { type: 'string', description: 'Local time-of-day HH:MM:SS[.fffffff] compared with ProcMon Time_of_Day.' },
        time_end: { type: 'string', description: 'Local time-of-day HH:MM:SS[.fffffff] compared with ProcMon Time_of_Day.' },
        max_events: { type: 'integer', minimum: 1, maximum: 300 },
        max_scan_events: { type: 'integer', minimum: 1, maximum: 5000000 },
      }, required: ['path'], additionalProperties: false,
    }, (roots, args) => procmonAnalyze(roots, args, config), config),
  ]
}

export function apply(ctx, config = {}) {
  for (const item of definitions(config)) ctx.tools.register(item)
}
