#!/usr/bin/env node
/**
 * DSH 技能管理服务（Pod 内，仅监听 127.0.0.1）
 *
 * 为什么需要它：
 * - DSH 的技能事实源是 <DSH_HOME>/skills/<name>/ 这份目录，不是平台数据库。
 *   管理台要"热编辑 + 热生效 + 版本管理"，就必须有一个能写这个目录、
 *   且与 DSH 同 Pod（同一 hostPath）的进程。
 * - 后端 Pod 写不到节点 hostPath，跨 namespace 也不共享；因此写入口放在
 *   DSH 容器内，经 dsh-proxy 的 /__internal/skills/ 暴露给集群内部，
 *   再由 api-gateway 的 require_admin 路由转给管理台。
 *
 * 热生效的硬约束（来自 dsh-skill-filesystem 源码）：
 * - watcher 只把 `<skills根>/<name>/SKILL.md` 的变更当作目录刷新信号，
 *   因此激活不能只换符号链接指针，必须让 SKILL.md 本身产生一次真实替换。
 * - 技能正文在每次调用时重读文件，所以脚本/参考文档的改动同样是热生效。
 *
 * 版本模型：
 * - 现场目录 <DSH_HOME>/skills/<name> 始终是"当前生效版本"（DSH 只认它）。
 * - 不可变快照放在 <DSH_HOME>/.skill-store/<name>/versions/<version>/，
 *   在 skills 根之外，watcher 看不到，也不会被误认成第二个技能。
 * - 保存 = 原子写现场文件 → 快照 → 更新 active 指针；回滚 = 把旧快照重新物化。
 *
 * 启用边界：
 * - 只有 DSH_SEED_SKILLS 白名单内的技能允许写入。离线实例白名单为空，
 *   因此管理台对它只读，避免把技能热写进 DSH-V2 破坏隔离。
 */

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const HOST = process.env.DSH_SKILL_ADMIN_HOST || '127.0.0.1'
const PORT = Number.parseInt(process.env.DSH_SKILL_ADMIN_PORT || '3099', 10)
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
const SKILLS_DIR = path.join(DSH_HOME, 'skills')
const STORE_DIR = process.env.DSH_SKILL_STORE_DIR || path.join(DSH_HOME, '.skill-store')
const SEEDS = new Set(
  (process.env.DSH_SEED_SKILLS || '')
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean),
)

// 单文件与请求体上限：技能包最大 920K，留足余量但拒绝异常大包，避免把 home 写满。
const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_BODY_BYTES = 8 * 1024 * 1024
const LOCK_TIMEOUT_MS = 15_000
const LOCK_STALE_MS = 60_000

const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function log(event, fields = {}) {
  // 只记录结构化的非敏感字段；技能内容、脚本内容一律不进日志。
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), event, ...fields })}\n`)
}

function assertSkillName(name) {
  if (!SKILL_NAME_RE.test(name)) {
    throw new HttpError(400, 'invalid_skill_name', `技能名必须为 kebab-case：${name}`)
  }
}

function assertVersion(version) {
  if (!VERSION_RE.test(version)) {
    throw new HttpError(400, 'invalid_version', `非法版本号：${version}`)
  }
}

/**
 * 把用户给的相对路径收敛到技能目录内：词法归一化 + 真实路径校验。
 *
 * 为什么不能只做 path.resolve + startsWith：词法归一不解析符号链接，
 * 技能目录内若有 `sub -> /etc`，`sub/passwd` 前缀校验会通过而实际读写落到根外。
 * 目标不存在时校验其父目录的真实位置，并拒绝目标本身是符号链接。
 */
async function safeJoin(root, relative) {
  if (typeof relative !== 'string' || relative.length === 0) {
    throw new HttpError(400, 'invalid_path', '文件路径不能为空')
  }
  const normalized = path.posix.normalize(relative.replaceAll('\\', '/'))
  if (normalized.startsWith('../') || normalized === '..' || normalized.startsWith('/')) {
    throw new HttpError(400, 'invalid_path', '文件路径必须位于技能目录内')
  }
  if (normalized.split('/').some((segment) => segment === '' || segment.startsWith('.'))) {
    throw new HttpError(400, 'invalid_path', '文件路径不能包含隐藏或空目录')
  }
  const absolute = path.resolve(root, normalized)
  const realRoot = await fsp.realpath(root)
  let realTarget
  try {
    const info = await fsp.lstat(absolute)
    if (info.isSymbolicLink()) {
      throw new HttpError(400, 'invalid_path', '文件路径不能是符号链接')
    }
    realTarget = await fsp.realpath(absolute)
  } catch (err) {
    if (err instanceof HttpError) throw err
    if (err.code !== 'ENOENT') throw err
    // 新建多层目录文件时祖先目录可能尚不存在：向上找到最近存在的目录做真实路径校验，
    // 该祖先若经由符号链接指向根外，仍会被下方前缀校验拦住。
    let parent = path.dirname(absolute)
    while (true) {
      try {
        realTarget = await fsp.realpath(parent)
        break
      } catch (parentErr) {
        if (parentErr.code !== 'ENOENT') throw parentErr
        const next = path.dirname(parent)
        if (next === parent) throw parentErr
        parent = next
      }
    }
  }
  const prefix = `${realRoot}${path.sep}`
  if (realTarget !== realRoot && !realTarget.startsWith(prefix)) {
    throw new HttpError(400, 'invalid_path', '文件路径越界')
  }
  return absolute
}

async function pathExists(target) {
  try {
    await fsp.access(target)
    return true
  } catch {
    return false
  }
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'))
  } catch {
    return fallback
  }
}

async function writeJsonAtomic(file, value) {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`
  await fsp.mkdir(path.dirname(file), { recursive: true })
  const handle = await fsp.open(tmp, 'w')
  try {
    await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  await fsp.rename(tmp, file)
}

/** 递归列出目录下的普通文件；符号链接跳过并在结果里标注，避免把链接目标写出根。 */
async function listFiles(root) {
  const files = []
  const skipped = []
  async function walk(current, prefix) {
    let entries
    try {
      entries = await fsp.readdir(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.tmp-') || entry.name === '.DS_Store') continue
      const absolute = path.join(current, entry.name)
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isSymbolicLink()) {
        skipped.push(relative)
        continue
      }
      if (entry.isDirectory()) {
        await walk(absolute, relative)
        continue
      }
      if (!entry.isFile()) continue
      const stat = await fsp.stat(absolute)
      files.push({ path: relative, absolute, size: stat.size, mode: stat.mode & 0o777 })
    }
  }
  await walk(root, '')
  return { files, skipped }
}

/** 目录内容指纹：路径与内容共同参与，顺序稳定，可用来判断现场是否被改动。 */
async function hashTree(root) {
  const { files } = await listFiles(root)
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(`${file.path}\0`)
    hash.update(await fsp.readFile(file.absolute))
    hash.update('\0')
  }
  return hash.digest('hex')
}

async function treeStats(root) {
  const { files } = await listFiles(root)
  return {
    fileCount: files.length,
    bytes: files.reduce((sum, file) => sum + file.size, 0),
    checksum: await hashTree(root),
  }
}

/** 解析 SKILL.md frontmatter 的少量字段；只读取，不承担 DSH 的完整校验职责。 */
function parseFrontmatter(raw) {
  // DSH 对省略的调用控制字段一律按 true 处理，展示层必须给同样的默认值。
  if (!raw.startsWith('---\n')) return { userInvocable: true, modelInvocable: true }
  const end = raw.indexOf('\n---', 4)
  if (end < 0) return { userInvocable: true, modelInvocable: true }
  const block = raw.slice(4, end)
  const result = { userInvocable: true, modelInvocable: true }
  let inMetadata = false
  for (const line of block.split('\n')) {
    const top = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (top) {
      inMetadata = top[1] === 'metadata'
      if (top[1] === 'name') result.name = top[2].trim()
      if (top[1] === 'description') result.description = top[2].trim()
      if (top[1] === 'user-invocable') result.userInvocable = top[2].trim() === 'true'
      if (top[1] === 'disable-model-invocation') {
        result.modelInvocable = top[2].trim() !== 'true'
      }
      continue
    }
    if (!inMetadata) continue
    const nested = /^\s+version:\s*(.*)$/.exec(line)
    if (nested) result.version = nested[1].trim().replace(/^["']|["']$/g, '')
  }
  return result
}

async function readFrontmatter(skillDir) {
  try {
    return parseFrontmatter(await fsp.readFile(path.join(skillDir, 'SKILL.md'), 'utf8'))
  } catch {
    return {}
  }
}

function sanitizeVersion(candidate) {
  if (!candidate) return undefined
  const cleaned = String(candidate).trim().replace(/[^A-Za-z0-9._-]/g, '-').replace(/^[-.]+/, '')
  return VERSION_RE.test(cleaned) ? cleaned : undefined
}

function timestampVersion() {
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return [
    now.getUTCFullYear(),
    pad(now.getUTCMonth() + 1),
    pad(now.getUTCDate()),
    '-',
    pad(now.getUTCHours()),
    pad(now.getUTCMinutes()),
    pad(now.getUTCSeconds()),
  ].join('')
}

async function uniqueVersion(storeRoot, preferred) {
  const versionsDir = path.join(storeRoot, 'versions')
  let candidate = preferred
  let index = 2
  while (await pathExists(path.join(versionsDir, candidate))) {
    candidate = `${preferred}-${index}`
    index += 1
  }
  return candidate
}

function storePaths(name) {
  const root = path.join(STORE_DIR, name)
  return {
    root,
    versions: path.join(root, 'versions'),
    meta: path.join(root, 'meta'),
    active: path.join(root, 'active.json'),
    history: path.join(root, 'history.jsonl'),
    lock: path.join(root, '.lock'),
  }
}

async function withLock(name, action) {
  const { root, lock } = storePaths(name)
  await fsp.mkdir(root, { recursive: true })
  const deadline = Date.now() + LOCK_TIMEOUT_MS
  while (true) {
    try {
      await fsp.mkdir(lock)
      break
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      try {
        const stat = await fsp.stat(lock)
        if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
          await fsp.rm(lock, { recursive: true, force: true })
          continue
        }
      } catch {
        continue
      }
      if (Date.now() > deadline) {
        throw new HttpError(409, 'skill_busy', '该技能正在被另一个操作修改，请稍后重试')
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  try {
    return await action()
  } finally {
    await fsp.rm(lock, { recursive: true, force: true })
  }
}

async function appendHistory(name, entry) {
  const { root, history } = storePaths(name)
  await fsp.mkdir(root, { recursive: true })
  await fsp.appendFile(history, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, 'utf8')
}

/** 把一份目录完整复制成不可变快照，并写入元数据与 active 指针。 */
async function snapshot({ name, sourceDir, version, source, note, actor }) {
  const paths = storePaths(name)
  const target = path.join(paths.versions, version)
  await fsp.mkdir(paths.versions, { recursive: true })
  await fsp.mkdir(paths.meta, { recursive: true })
  await fsp.cp(sourceDir, target, {
    recursive: true,
    dereference: true,
    force: true,
    filter: (filePath) => !path.basename(filePath).startsWith('.tmp-'),
  })
  const stats = await treeStats(target)
  const meta = {
    version,
    source,
    note: note || '',
    createdBy: actor || 'admin',
    createdAt: new Date().toISOString(),
    ...stats,
  }
  await writeJsonAtomic(path.join(paths.meta, `${version}.json`), meta)
  await writeJsonAtomic(paths.active, {
    version,
    checksum: stats.checksum,
    activatedAt: meta.createdAt,
    activatedBy: meta.createdBy,
    source,
  })
  return meta
}

/** 原子写单个文件：同目录临时文件 + fsync + rename，避免 DSH 读到半截内容。 */
async function writeFileAtomic(absolute, content, mode) {
  await fsp.mkdir(path.dirname(absolute), { recursive: true })
  const tmp = path.join(path.dirname(absolute), `.tmp-${process.pid}-${Date.now()}-${path.basename(absolute)}`)
  const handle = await fsp.open(tmp, 'w', mode)
  try {
    await handle.writeFile(content, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  await fsp.rename(tmp, absolute)
  await fsp.chmod(absolute, mode)
}

/**
 * 把指定版本物化到现场目录。
 * SKILL.md 最后写：先保证脚本与参考文档到位，再触发 DSH 的目录刷新信号。
 */
async function materialize({ name, version, actor, reason }) {
  const paths = storePaths(name)
  const sourceDir = path.join(paths.versions, version)
  const meta = await readJson(path.join(paths.meta, `${version}.json`), null)
  if (!meta) throw new HttpError(404, 'version_not_found', `版本不存在：${version}`)

  const skillDir = path.join(SKILLS_DIR, name)
  const { files } = await listFiles(sourceDir)
  if (!files.some((file) => file.path === 'SKILL.md')) {
    throw new HttpError(409, 'invalid_snapshot', `版本 ${version} 缺少 SKILL.md，拒绝激活`)
  }

  await fsp.mkdir(skillDir, { recursive: true })
  const ordered = [...files].sort((a, b) => {
    if (a.path === 'SKILL.md') return 1
    if (b.path === 'SKILL.md') return -1
    return a.path.localeCompare(b.path)
  })
  for (const file of ordered) {
    const content = await fsp.readFile(file.absolute)
    const mode = file.path.endsWith('.sh') || content.subarray(0, 2).toString() === '#!' ? 0o755 : 0o644
    await writeFileAtomic(path.join(skillDir, file.path), content.toString('utf8'), mode)
  }

  // 清理目标版本不存在的文件，保证现场与版本严格一致。
  const { files: current } = await listFiles(skillDir)
  const keep = new Set(files.map((file) => file.path))
  for (const file of current) {
    if (!keep.has(file.path)) {
      await fsp.rm(file.absolute, { force: true })
    }
  }

  const actual = await hashTree(skillDir)
  if (actual !== meta.checksum) {
    throw new HttpError(500, 'activate_checksum_mismatch', '激活后校验和不一致，请重试')
  }
  await writeJsonAtomic(paths.active, {
    version,
    checksum: actual,
    activatedAt: new Date().toISOString(),
    activatedBy: actor || 'admin',
    source: meta.source,
  })
  await appendHistory(name, {
    action: reason || 'activate',
    version,
    actor: actor || 'admin',
  })
  log('dsh_skill_activated', { skill: name, version, reason: reason || 'activate' })
  return meta
}

/** 首次访问时把现场目录接管为一个基线版本，让"只读展示"立即有版本可比。 */
async function ensureStore(name) {
  const paths = storePaths(name)
  const skillDir = path.join(SKILLS_DIR, name)
  await fsp.mkdir(paths.root, { recursive: true })
  if (await pathExists(paths.active)) return
  if (!(await pathExists(path.join(skillDir, 'SKILL.md')))) return
  return withLock(name, async () => {
    if (await pathExists(paths.active)) return
    const frontmatter = await readFrontmatter(skillDir)
    const preferred = sanitizeVersion(frontmatter.version) || `adopted-${timestampVersion()}`
    const version = await uniqueVersion(paths.root, preferred)
    await snapshot({
      name,
      sourceDir: skillDir,
      version,
      source: 'adopted',
      note: '接管现场已存在的技能版本',
      actor: 'system',
    })
    await appendHistory(name, { action: 'adopt', version, actor: 'system' })
    log('dsh_skill_adopted', { skill: name, version })
  })
}

async function readActive(name) {
  return readJson(storePaths(name).active, null)
}

async function listVersions(name) {
  const paths = storePaths(name)
  let entries = []
  try {
    entries = await fsp.readdir(paths.versions, { withFileTypes: true })
  } catch {
    return []
  }
  const versions = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const meta = await readJson(path.join(paths.meta, `${entry.name}.json`), null)
    versions.push(
      meta || {
        version: entry.name,
        source: 'unknown',
        createdAt: null,
        createdBy: 'unknown',
        note: '',
        fileCount: 0,
        bytes: 0,
        checksum: '',
      },
    )
  }
  return versions.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
}

async function describeSkill(name) {
  const skillDir = path.join(SKILLS_DIR, name)
  const enabled = SEEDS.has(name)
  const present = await pathExists(path.join(skillDir, 'SKILL.md'))
  if (!present) {
    const versions = await listVersions(name)
    return {
      name,
      enabled,
      present: false,
      status: versions.length > 0 ? 'missing' : 'absent',
      activeVersion: null,
      activeVersionSource: null,
      activeUpdatedAt: null,
      fileCount: 0,
      bytes: 0,
      checksum: null,
      frontmatter: {},
      versions: versions.length,
      drift: false,
    }
  }
  await ensureStore(name)
  const active = await readActive(name)
  const stats = await treeStats(skillDir)
  const frontmatter = await readFrontmatter(skillDir)
  const versions = await listVersions(name)
  const activeMeta = versions.find((item) => item.version === active?.version) || null
  const drift = Boolean(active?.checksum) && active.checksum !== stats.checksum
  return {
    name,
    enabled,
    present: true,
    status: !enabled ? 'disabled' : drift ? 'drift' : 'active',
    activeVersion: active?.version || null,
    activeVersionSource: activeMeta?.source || active?.source || null,
    activeUpdatedAt: active?.activatedAt || null,
    fileCount: stats.fileCount,
    bytes: stats.bytes,
    checksum: stats.checksum,
    frontmatter,
    versions: versions.length,
    drift,
  }
}

async function listSkills() {
  let entries = []
  try {
    entries = await fsp.readdir(SKILLS_DIR, { withFileTypes: true })
  } catch {
    entries = []
  }
  const names = new Set(
    entries
      .filter((entry) => entry.isDirectory() && SKILL_NAME_RE.test(entry.name))
      .map((entry) => entry.name),
  )
  // 白名单内但现场还没播种的技能也要展示，方便管理员判断"未生效"。
  for (const seed of SEEDS) names.add(seed)
  const skills = []
  for (const name of [...names].sort()) {
    skills.push(await describeSkill(name))
  }
  return skills
}

function requireWritable(name) {
  if (!SEEDS.has(name)) {
    throw new HttpError(
      409,
      'skill_not_enabled',
      `该实例未开启技能 ${name} 的播种（DSH_SEED_SKILLS 不包含它），启用需修改环境仓 values`,
    )
  }
}

async function readBody(request) {
  const chunks = []
  let total = 0
  for await (const chunk of request) {
    total += chunk.length
    if (total > MAX_BODY_BYTES) {
      throw new HttpError(413, 'payload_too_large', '请求体超过 8MB 上限')
    }
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'invalid_json', '请求体不是合法 JSON')
  }
}

function sendJson(response, status, body) {
  const payload = `${JSON.stringify(body)}\n`
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
  })
  response.end(payload)
}

async function route(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`)
  const segments = url.pathname.split('/').filter(Boolean)

  if (request.method === 'GET' && url.pathname === '/healthz') {
    sendJson(response, 200, { ok: true, skillsDir: SKILLS_DIR, storeDir: STORE_DIR })
    return
  }

  if (segments[0] !== 'skills') {
    throw new HttpError(404, 'not_found', '未知路径')
  }

  if (segments.length === 1 && request.method === 'GET') {
    sendJson(response, 200, {
      skillsDir: SKILLS_DIR,
      storeDir: STORE_DIR,
      seeds: [...SEEDS],
      skills: await listSkills(),
    })
    return
  }

  const name = segments[1]
  assertSkillName(name)

  if (segments.length === 2 && request.method === 'GET') {
    sendJson(response, 200, { ...(await describeSkill(name)), versionsDetail: await listVersions(name) })
    return
  }

  // /skills/:name/versions/:version/files
  if (segments.length === 5 && segments[2] === 'versions' && segments[4] === 'files' && request.method === 'GET') {
    const version = segments[3]
    assertVersion(version)
    const versionDir = path.join(storePaths(name).versions, version)
    if (!(await pathExists(versionDir))) throw new HttpError(404, 'version_not_found', `版本不存在：${version}`)
    const { files, skipped } = await listFiles(versionDir)
    sendJson(response, 200, {
      version,
      skipped,
      files: files.map((file) => ({ path: file.path, size: file.size })),
    })
    return
  }

  // /skills/:name/versions/:version/file?path=...
  if (segments.length === 5 && segments[2] === 'versions' && segments[4] === 'file' && request.method === 'GET') {
    const version = segments[3]
    assertVersion(version)
    const versionDir = path.join(storePaths(name).versions, version)
    if (!(await pathExists(versionDir))) throw new HttpError(404, 'version_not_found', `版本不存在：${version}`)
    const absolute = await safeJoin(versionDir, url.searchParams.get('path') || '')
    let stat
    try {
      stat = await fsp.stat(absolute)
    } catch {
      throw new HttpError(404, 'file_not_found', '文件不存在')
    }
    if (!stat.isFile()) throw new HttpError(400, 'not_a_file', '目标不是普通文件')
    if (stat.size > MAX_FILE_BYTES) throw new HttpError(413, 'file_too_large', '文件超过 2MB，不支持在线查看')
    const buffer = await fsp.readFile(absolute)
    const content = buffer.toString('utf8')
    if (Buffer.byteLength(content, 'utf8') !== buffer.length || content.includes('\0')) {
      throw new HttpError(415, 'binary_file', '二进制文件不支持在线查看或编辑')
    }
    sendJson(response, 200, { version, path: url.searchParams.get('path'), content })
    return
  }

  // /skills/:name/file  (PUT)
  if (segments.length === 3 && segments[2] === 'file' && request.method === 'PUT') {
    requireWritable(name)
    const body = await readBody(request)
    const relative = typeof body.path === 'string' ? body.path : ''
    const content = typeof body.content === 'string' ? body.content : null
    if (content === null) throw new HttpError(400, 'invalid_content', 'content 必须是字符串')
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) {
      throw new HttpError(413, 'file_too_large', '文件超过 2MB 上限')
    }
    const actor = typeof body.actor === 'string' ? body.actor.slice(0, 64) : 'admin'
    const note = typeof body.note === 'string' ? body.note.slice(0, 200) : ''

    return withLock(name, async () => {
      await ensureStore(name)
      const skillDir = path.join(SKILLS_DIR, name)
      if (!(await pathExists(skillDir))) {
        throw new HttpError(404, 'skill_absent', `技能 ${name} 尚未播种，无法编辑；请先启用播种`)
      }
      const absolute = await safeJoin(skillDir, relative)
      let existingMode = 0o644
      try {
        existingMode = (await fsp.stat(absolute)).mode & 0o777
      } catch {
        existingMode = content.startsWith('#!') || relative.endsWith('.sh') ? 0o755 : 0o644
      }
      // 与 safeJoin 使用同一归一化口径，防 ./SKILL.md、x/../SKILL.md 绕过 frontmatter 校验
      const guardPath = path.posix.normalize(relative.replaceAll('\\', '/'))
      if (guardPath === 'SKILL.md') {
        const parsed = parseFrontmatter(content)
        if (!parsed.name || parsed.name !== name) {
          throw new HttpError(400, 'invalid_frontmatter', `SKILL.md 的 name 必须等于目录名 ${name}`)
        }
        if (!parsed.description) {
          throw new HttpError(400, 'invalid_frontmatter', 'SKILL.md 缺少 description')
        }
      }
      await writeFileAtomic(absolute, content, existingMode)

      // 版本号优先取 SKILL.md 里显式声明的 metadata.version；没改版本则按时间生成。
      const frontmatter = await readFrontmatter(skillDir)
      const paths = storePaths(name)
      const active = await readActive(name)
      const declared = sanitizeVersion(frontmatter.version)
      const preferred = declared && declared !== active?.version ? declared : `edit-${timestampVersion()}`
      const version = await uniqueVersion(paths.root, preferred)
      const meta = await snapshot({
        name,
        sourceDir: skillDir,
        version,
        source: 'admin',
        note,
        actor,
      })
      await appendHistory(name, {
        action: 'edit',
        file: relative,
        version,
        fromVersion: active?.version || null,
        actor,
        note,
      })
      log('dsh_skill_edited', { skill: name, version, file: relative })
      return meta.version
    }).then(async (savedVersion) => {
      // 详情在锁外重新计算：避免后续再加需要加锁的逻辑时形成自死锁。
      sendJson(response, 200, { ...(await describeSkill(name)), savedVersion })
    })
  }

  // /skills/:name/file?path=...  (DELETE) — 删除技能文件并生成新版本
  if (segments.length === 3 && segments[2] === 'file' && request.method === 'DELETE') {
    requireWritable(name)
    const relative = url.searchParams.get('path') || ''
    // SKILL.md 是 DSH 发现技能的唯一入口，删除等于让技能消失；只能编辑内容。
    // 必须按 safeJoin 的同一口径归一化后再比较，否则 ./SKILL.md、x/../SKILL.md 可绕过保护。
    const guardPath = path.posix.normalize(relative.replaceAll('\\', '/'))
    if (guardPath === 'SKILL.md') {
      throw new HttpError(409, 'skill_md_protected', 'SKILL.md 是技能入口文件，不能删除，请编辑内容')
    }
    const skillDir = path.join(SKILLS_DIR, name)
    if (!(await pathExists(path.join(skillDir, 'SKILL.md')))) {
      throw new HttpError(404, 'skill_absent', `技能 ${name} 尚未播种，无法删除文件`)
    }
    await ensureStore(name)

    const deleted = await withLock(name, async () => {
      const absolute = await safeJoin(skillDir, relative)
      let stat
      try {
        stat = await fsp.stat(absolute)
      } catch {
        throw new HttpError(404, 'file_not_found', '文件不存在')
      }
      if (!stat.isFile()) throw new HttpError(400, 'not_a_file', '目标不是普通文件')
      await fsp.rm(absolute, { force: true })

      // 清理因此变空的父目录，不越过技能根目录。
      const skillRoot = path.resolve(skillDir)
      let dir = path.dirname(absolute)
      while (dir !== skillRoot && dir.startsWith(`${skillRoot}${path.sep}`)) {
        const entries = await fsp.readdir(dir).catch(() => [])
        if (entries.length > 0) break
        await fsp.rmdir(dir)
        dir = path.dirname(dir)
      }

      const paths = storePaths(name)
      const version = await uniqueVersion(paths.root, `delete-${timestampVersion()}`)
      const meta = await snapshot({
        name,
        sourceDir: skillDir,
        version,
        source: 'admin',
        note: `删除文件 ${relative}`,
        actor: 'admin',
      })
      await appendHistory(name, {
        action: 'delete_file',
        file: relative,
        version,
        actor: 'admin',
      })
      log('dsh_skill_file_deleted', { skill: name, file: relative, version })
      return meta.version
    })
    // 详情在锁外计算，避免 describeSkill 内的 ensureStore 形成自死锁。
    sendJson(response, 200, { ...(await describeSkill(name)), deletedVersion: deleted })
    return
  }

  // /skills/:name/activate  (POST) — 版本切换 / 回滚
  if (segments.length === 3 && segments[2] === 'activate' && request.method === 'POST') {
    requireWritable(name)
    const body = await readBody(request)
    const version = typeof body.version === 'string' ? body.version : ''
    assertVersion(version)
    const actor = typeof body.actor === 'string' ? body.actor.slice(0, 64) : 'admin'
    const activated = await withLock(name, async () => {
      const meta = await materialize({ name, version, actor, reason: 'rollback' })
      await appendHistory(name, { action: 'activate', version, actor })
      return meta.version
    })
    sendJson(response, 200, { ...(await describeSkill(name)), activatedVersion: activated })
    return
  }

  // /skills/:name/versions/:version  (DELETE)
  if (segments.length === 4 && segments[2] === 'versions' && request.method === 'DELETE') {
    requireWritable(name)
    const version = segments[3]
    assertVersion(version)
    return withLock(name, async () => {
      const active = await readActive(name)
      if (active?.version === version) {
        throw new HttpError(409, 'active_version', '不能删除当前生效版本，请先激活其他版本')
      }
      const paths = storePaths(name)
      const target = path.join(paths.versions, version)
      if (!(await pathExists(target))) throw new HttpError(404, 'version_not_found', `版本不存在：${version}`)
      await fsp.rm(target, { recursive: true, force: true })
      await fsp.rm(path.join(paths.meta, `${version}.json`), { force: true })
      await appendHistory(name, { action: 'delete', version, actor: 'admin' })
      log('dsh_skill_version_deleted', { skill: name, version })
      return await describeSkill(name)
    }).then((detail) => sendJson(response, 200, detail))
  }

  // /skills/:name/history
  if (segments.length === 3 && segments[2] === 'history' && request.method === 'GET') {
    let raw = ''
    try {
      raw = await fsp.readFile(storePaths(name).history, 'utf8')
    } catch {
      raw = ''
    }
    const entries = raw
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line)
        } catch {
          return null
        }
      })
      .filter(Boolean)
      .reverse()
      .slice(0, 100)
    sendJson(response, 200, { name, entries })
    return
  }

  throw new HttpError(404, 'not_found', '未知路径')
}

const server = http.createServer((request, response) => {
  route(request, response).catch((error) => {
    if (response.headersSent) return
    const status = error instanceof HttpError ? error.status : 500
    const code = error instanceof HttpError ? error.code : 'internal_error'
    if (!(error instanceof HttpError)) {
      log('dsh_skill_admin_error', { error: error?.message || 'unknown' })
    }
    sendJson(response, status, { code, message: error?.message || '内部错误' })
  })
})

server.listen(PORT, HOST, () => {
  const address = server.address()
  log('dsh_skill_admin_started', {
    host: HOST,
    // 允许传 0：由内核分配端口，测试据此读取真实端口。
    port: typeof address === 'object' && address ? address.port : PORT,
    skillsDir: SKILLS_DIR,
    storeDir: STORE_DIR,
    seeds: [...SEEDS],
  })
})

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
  })
}
