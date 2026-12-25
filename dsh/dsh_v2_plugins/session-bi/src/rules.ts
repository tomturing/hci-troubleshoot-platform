import { cp, mkdir, readFile, readdir, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import type { SessionOpsStore } from './store.js'
import type { WeComFeedbackRecord, SessionOpsRecord, OperationalQuality } from './parser.js'
import type { TicketStatus } from './labels.js'
import { parseSessionRegistration, parseTaskEnvelope } from './parser.js'

export interface TicketOwnerLookup {
  lookup(ticketId: string): Promise<string | undefined>
}

export interface RulePackageManifest {
  readonly packageId: string
  readonly version: string
  readonly description?: string
  readonly createdAt: number
  readonly source: 'workspace-seed' | 'zip-upload' | 'managed'
}

export interface RulePackageSummary extends RulePackageManifest {
  readonly default: boolean
  readonly path: string
}

export interface PreparedRulePackage {
  readonly packageId: string
  readonly version: string
  readonly key: string
  readonly prompt: string
  readonly materializedPath?: string
  readonly materializationMode: 'linked' | 'copied' | 'existing' | 'prompt'
}

export interface SessionOpsRuntime {
  prepareWebSession(sessionId: string, message: string): Promise<PreparedRulePackage | undefined>
  sessionTask(sessionId: string): { directory: string; materializedPath?: string } | undefined
  prepareSession(sessionId: string, requested?: string, directory?: string, registration?: {
    readonly responsiblePerson?: string
    readonly responsibleGroup?: string
    readonly directory?: string
    readonly problemDescription?: string
  }): Promise<PreparedRulePackage>
  sessionRule(sessionId: string): Promise<PreparedRulePackage | undefined>
  listRulePackages(): Promise<readonly RulePackageSummary[]>
  setDefaultRulePackage(key: string): Promise<RulePackageSummary>
  importZipRulePackage(packageId: string, version: string, zipBytes: Uint8Array, description?: string): Promise<RulePackageSummary>
  recordFeedback(sessionId: string, feedback: WeComFeedbackRecord): Promise<SessionOpsRecord>
  updateTicket(sessionId: string, patch: { status?: TicketStatus; labels?: readonly string[]; nextAction?: string; quality?: OperationalQuality; responsiblePerson?: string; responsibleGroup?: string }): Promise<SessionOpsRecord>
  recordRepairSession(input: { sessionId: string; ticketId: string; groupId: string; remoteSessionId?: string; actor?: string; message?: string; output?: string; status?: 'active' | 'completed' | 'cancelled' | 'error'; lastError?: string }): Promise<SessionOpsRecord | undefined>
}

interface RuleConfigFile {
  version: 1
  defaultKey: string
}

const PACKAGE_KEY = /^[a-z][a-z0-9._-]*@[A-Za-z0-9][A-Za-z0-9._-]*$/u
const INCLUDED_FILES = ['AGENTS.md', 'README.md']

export class RulePackageStore implements SessionOpsRuntime {
  private readonly packageRoot: string
  private readonly workspaceRoot: string
  private readonly analysisRoot: string
  private readonly configPath: string
  private defaultKey = 'workspace-default@1.0.0'
  private readonly manifests = new Map<string, RulePackageManifest>()

  constructor(
    packageRoot: string,
    workspaceRoot: string,
    analysisRoot: string,
    private readonly records: SessionOpsStore,
    private readonly ticketOwnerLookup?: TicketOwnerLookup,
    private readonly reportTicketOwnerLookupError: (message: string) => void = () => undefined,
  ) {
    this.packageRoot = resolve(packageRoot)
    this.workspaceRoot = resolve(workspaceRoot)
    this.analysisRoot = resolve(analysisRoot)
    this.configPath = join(this.packageRoot, 'rule-config.json')
  }

  async initialize(): Promise<void> {
    await mkdir(this.packageRoot, { recursive: true })
    await this.readConfig()
    await this.discover()
    if (this.manifests.size === 0) await this.seedWorkspace()
    else if (this.defaultKey === 'workspace-default@1.0.0' && await this.isEmptyPackage(this.defaultKey) && await this.hasWorkspaceRules()) {
      await this.seedWorkspace()
    }
    if (!this.manifests.has(this.defaultKey)) this.defaultKey = [...this.manifests.keys()].sort()[0] as string
    await this.writeConfig()
  }

  async prepareSession(sessionId: string, requested?: string, directory?: string, registration?: {
    readonly responsiblePerson?: string
    readonly responsibleGroup?: string
    readonly directory?: string
    readonly problemDescription?: string
  }): Promise<PreparedRulePackage> {
    const key = requested?.trim() || this.defaultKey
    const manifest = this.manifests.get(key)
    if (manifest === undefined) throw new Error(`规则包不存在：${key}。请在“会话运营 BI → 规则包管理”上传对应 ZIP 版本后重试。`)
    // 规则包版本目录本身就是不可变来源；会话直接引用它，日志软链接由工作区负责。
    const materialized = directory === undefined
      ? { mode: 'prompt' as const }
      : { mode: 'linked' as const, path: join(this.packageRoot, manifest.packageId, manifest.version) }
    const prompt = await this.readPrompt(manifest, directory, materialized.mode, materialized.path)
    const resolvedRegistration = await this.resolveRegistration(directory, registration)
    if (resolvedRegistration !== undefined) await this.records.bindRegistration(sessionId, resolvedRegistration)
    await this.records.bindRulePackageWithMaterialization(sessionId, key, materialized.path, materialized.mode)
    return {
      packageId: manifest.packageId,
      version: manifest.version,
      key,
      prompt,
      ...(materialized.path === undefined ? {} : { materializedPath: materialized.path }),
      materializationMode: materialized.mode,
    }
  }

  private async resolveRegistration(
    directory: string | undefined,
    registration: {
      readonly responsiblePerson?: string
      readonly responsibleGroup?: string
      readonly directory?: string
      readonly problemDescription?: string
    } | undefined,
  ): Promise<typeof registration> {
    if (
      registration === undefined
      || registration.responsiblePerson?.trim()
      || directory === undefined
      || this.ticketOwnerLookup === undefined
    ) return registration

    const ticketId = basename(directory)
    try {
      const responsiblePerson = await this.ticketOwnerLookup.lookup(ticketId)
      if (responsiblePerson === undefined) return registration
      return { ...registration, responsiblePerson }
    } catch (error) {
      this.reportTicketOwnerLookupError(`工单 ${ticketId} 责任人查询失败：${String(error)}`)
      return registration
    }
  }

  /** Bind a Web first-task message before its first model request. */
  async prepareWebSession(sessionId: string, message: string): Promise<PreparedRulePackage | undefined> {
    const existing = this.records.get(sessionId)
    if (existing?.rulePackage !== undefined) return this.sessionRule(sessionId)
    const task = parseTaskEnvelope(message) ?? parseSessionRegistration(message)
    if (task === undefined) {
      if (/^\s*(?:责任人|责任人小组|责任小组|目录)\s*[:：]/u.test(message)) throw new Error('工单首消息格式不正确；请使用“目录：Q工单号；问题：故障描述”')
      return undefined
    }
    if (isAbsolute(task.directory) || task.directory.includes('/') || task.directory.includes('\\')) {
      throw new Error('工单目录必须是公共 workspace 下的目录名')
    }
    const root = await realpath(this.workspaceRoot)
    const directory = await realpath(resolve(root, task.directory))
    if (!directory.startsWith(root.endsWith(sep) ? root : root + sep) || !(await stat(directory)).isDirectory()) {
      throw new Error('工单目录必须位于公共 workspace 内')
    }
    return this.prepareSession(sessionId, 'rulePackage' in task ? task.rulePackage : undefined, directory, {
      responsiblePerson: task.responsiblePerson,
      responsibleGroup: task.responsibleGroup,
      directory,
      problemDescription: task.problemDescription,
    })
  }

  /** Return the validated source and selected analysis directory for evidence tools. */
  sessionTask(sessionId: string): { directory: string; materializedPath?: string } | undefined {
    const record = this.records.get(sessionId)
    if (record?.rulePackage === undefined || record.directory === undefined || !isAbsolute(record.directory)) return undefined
    return { directory: record.directory,
      ...(record.ruleMaterializedPath === undefined ? {} : { materializedPath: record.ruleMaterializedPath }) }
  }

  async sessionRule(sessionId: string): Promise<PreparedRulePackage | undefined> {
    const record = this.records.get(sessionId)
    const key = record?.rulePackage
    if (key === undefined) return undefined
    const manifest = this.manifests.get(key)
    if (manifest === undefined) return undefined
    const materializationMode = record?.ruleMaterializationMode === 'linked'
      || record?.ruleMaterializationMode === 'copied' || record?.ruleMaterializationMode === 'existing'
      ? record.ruleMaterializationMode
      : 'prompt'
    return {
      packageId: manifest.packageId,
      version: manifest.version,
      key,
      prompt: await this.readPrompt(manifest, record?.directory, materializationMode, record?.ruleMaterializedPath),
      ...(record?.ruleMaterializedPath === undefined ? {} : { materializedPath: record.ruleMaterializedPath }),
      materializationMode,
    }
  }

  async listRulePackages(): Promise<readonly RulePackageSummary[]> {
    return [...this.manifests.values()].sort((a, b) => `${a.packageId}@${a.version}`.localeCompare(`${b.packageId}@${b.version}`)).map(manifest => ({
      ...manifest,
      default: `${manifest.packageId}@${manifest.version}` === this.defaultKey,
      path: join(this.packageRoot, manifest.packageId, manifest.version),
    }))
  }

  async setDefaultRulePackage(key: string): Promise<RulePackageSummary> {
    if (!this.manifests.has(key)) throw new Error(`规则包不存在：${key}`)
    this.defaultKey = key
    await this.writeConfig()
    return (await this.listRulePackages()).find(item => `${item.packageId}@${item.version}` === key) as RulePackageSummary
  }

  async importZipRulePackage(packageId: string, version: string, zipBytes: Uint8Array, description?: string): Promise<RulePackageSummary> {
    const key = `${packageId.trim()}@${version.trim()}`
    if (!PACKAGE_KEY.test(key)) throw new Error('规则包名称必须符合 package@version 格式')
    if (this.manifests.has(key)) throw new Error(`规则包已存在：${key}`)
    const target = join(this.packageRoot, packageId.trim(), version.trim())
    await mkdir(target, { recursive: true })
    const entries = unzipRuleArchive(zipBytes)
    let copiedRules = false
    for (const [relativePath, content] of entries) {
      if (!isAllowedRulePath(relativePath)) continue
      const storedPath = isReferenceFile(relativePath) ? `assets/${relativePath}` : relativePath
      const targetPath = resolve(target, storedPath)
      // ZIP Slip 第二道闸：白名单只做字符串前缀判断，必须在解析后确认落点仍在包目录内。
      if (!isContainedPath(target, targetPath)) continue
      await mkdir(resolve(targetPath, '..'), { recursive: true })
      await writeFile(targetPath, content)
      if (storedPath === 'AGENTS.md' || storedPath.startsWith('workflows/') || storedPath.startsWith('knowledge/')) copiedRules = true
    }
    if (!copiedRules) throw new Error('ZIP 中没有找到 AGENTS.md、workflows/ 或 knowledge/ 规则内容')
    const manifest: RulePackageManifest = { packageId: packageId.trim(), version: version.trim(), description, createdAt: Date.now(), source: 'zip-upload' }
    await writeFile(join(target, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8')
    this.manifests.set(key, manifest)
    return (await this.listRulePackages()).find(item => `${item.packageId}@${item.version}` === key) as RulePackageSummary
  }

  async recordFeedback(sessionId: string, feedback: WeComFeedbackRecord): Promise<SessionOpsRecord> {
    return this.records.recordFeedback(sessionId, feedback)
  }

  async updateTicket(sessionId: string, patch: { status?: TicketStatus; labels?: readonly string[]; nextAction?: string; quality?: OperationalQuality; responsiblePerson?: string; responsibleGroup?: string }): Promise<SessionOpsRecord> {
    return this.records.updateTicket(sessionId, patch)
  }

  async recordRepairSession(input: { sessionId: string; ticketId: string; groupId: string; remoteSessionId?: string; actor?: string; message?: string; output?: string; status?: 'active' | 'completed' | 'cancelled' | 'error'; lastError?: string }): Promise<SessionOpsRecord | undefined> {
    return this.records.recordRepairSession(input)
  }

  async updateRulePackageDescription(key: string, description: string): Promise<RulePackageSummary> {
    const manifest = this.manifests.get(key)
    if (manifest === undefined) throw new Error(`规则包不存在：${key}`)
    const updated: RulePackageManifest = { ...manifest, ...(description.trim() ? { description: description.trim() } : {}) }
    await writeFile(join(this.packageRoot, manifest.packageId, manifest.version, 'manifest.json'), JSON.stringify(updated, null, 2), 'utf8')
    this.manifests.set(key, updated)
    return (await this.listRulePackages()).find(item => `${item.packageId}@${item.version}` === key) as RulePackageSummary
  }

  async deleteRulePackage(key: string): Promise<void> {
    const manifest = this.manifests.get(key)
    if (manifest === undefined) throw new Error(`规则包不存在：${key}`)
    if (key === this.defaultKey) throw new Error('不能删除当前默认规则包，请先切换默认版本')
    const references = this.records.countRulePackage(key)
    if (references > 0) throw new Error(`规则包已被 ${references} 个会话引用，不能删除`)
    await rm(join(this.packageRoot, manifest.packageId, manifest.version), { recursive: true, force: true })
    this.manifests.delete(key)
  }

  async exportRulePackage(key: string): Promise<Uint8Array> {
    const manifest = this.manifests.get(key)
    if (manifest === undefined) throw new Error(`规则包不存在：${key}`)
    const root = join(this.packageRoot, manifest.packageId, manifest.version)
    const files: Record<string, Uint8Array> = {}
    await collectArchiveFiles(root, root, files)
    return zipSync(files)
  }

  private async readPrompt(
    manifest: RulePackageManifest,
    directory?: string,
    mode: 'linked' | 'copied' | 'existing' | 'prompt' = 'prompt',
    materializedPath?: string,
  ): Promise<string> {
    const root = join(this.packageRoot, manifest.packageId, manifest.version)
    const sections: string[] = [
      `本次会话使用规则包 ${manifest.packageId}@${manifest.version}。规则部署方式：${mode}。以下规则内容优先于工作区中的同名旧规则。`,
    ]
    if (directory !== undefined) sections.push(`本次案件目录：${directory}`)
    if (materializedPath !== undefined) {
      sections.push(`本次会话规则包目录：${materializedPath}。规则文件只属于当前规则版本；现场日志通过会话工作区的 logs 软链接读取。请优先读取该规则包。已知知识规则位于其 knowledge/ 子目录，但 rule_inventory / rule_read 的路径已经以该 knowledge/ 目录为根：请使用 logs/INDEX.md 这类相对路径，不要再写 knowledge/ 前缀（写成 knowledge/logs/INDEX.md 会被当成 knowledge/knowledge/logs/INDEX.md 而读取失败）。`)
      const references = await listAssetReferenceFiles(root)
      if (references.length > 0) sections.push(`规则包参考资料（脚本/数据表，位于分析目录 assets/ 下）：${references.join('、')}。可用只读文件工具按需读取。`)
    }
    for (const file of INCLUDED_FILES) await appendFileIfPresent(sections, root, file)
    await appendDirectoryFiles(sections, join(root, 'workflows'), 'workflows')
    await appendDirectoryFiles(sections, join(root, 'knowledge'), 'knowledge')
    return sections.join('\n\n')
  }

  private async materialize(
    manifest: RulePackageManifest,
    directory: string,
    key: string,
  ): Promise<{ mode: 'copied' | 'existing' | 'prompt'; path?: string }> {
    const analysisDirectory = join(this.analysisRoot, analysisDirectoryName(directory, manifest, key))
    const markerPath = join(analysisDirectory, '.harness-rule-package.json')
    try {
      const marker = JSON.parse(await readFile(markerPath, 'utf8')) as { key?: unknown }
      if (marker.key === key) return { mode: 'existing', path: analysisDirectory }
      return { mode: 'prompt' }
    } catch { /* No marker yet. */ }
    const source = join(this.packageRoot, manifest.packageId, manifest.version)
    try {
      await mkdir(analysisDirectory, { recursive: true })
      for (const file of INCLUDED_FILES) await copyIfPresent(join(source, file), join(analysisDirectory, file))
      for (const subdir of ['workflows', 'knowledge', 'assets']) await copyIfPresent(join(source, subdir), join(analysisDirectory, subdir))
      await linkLogEntries(directory, analysisDirectory)
      await writeFile(markerPath, JSON.stringify({ key, packageId: manifest.packageId, version: manifest.version, sourceDirectory: directory, deployedAt: Date.now() }, null, 2), 'utf8')
      return { mode: 'copied', path: analysisDirectory }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'EACCES' || code === 'EROFS' || code === 'EPERM') return { mode: 'prompt' }
      throw error
    }
  }

  private async discover(): Promise<void> {
    let packageIds: string[]
    try { packageIds = await readdir(this.packageRoot) } catch { return }
    for (const packageId of packageIds) {
      if (packageId === 'rule-config.json' || packageId.startsWith('.')) continue
      const packageDir = join(this.packageRoot, packageId)
      if (!(await isDirectory(packageDir))) continue
      for (const version of await readdir(packageDir)) {
        const manifestPath = join(packageDir, version, 'manifest.json')
        try {
          const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as RulePackageManifest
          const key = `${manifest.packageId}@${manifest.version}`
          if (PACKAGE_KEY.test(key)) this.manifests.set(key, manifest)
        } catch { /* Ignore incomplete package directories. */ }
      }
    }
  }

  private async seedWorkspace(): Promise<void> {
    const packageId = 'workspace-default'
    const version = '1.0.0'
    const target = join(this.packageRoot, packageId, version)
    await mkdir(target, { recursive: true })
    for (const file of INCLUDED_FILES) await copyIfPresent(join(this.workspaceRoot, file), join(target, file))
    for (const directory of ['workflows', 'knowledge', 'assets']) await copyIfPresent(join(this.workspaceRoot, directory), join(target, directory))
    const manifest: RulePackageManifest = { packageId, version, createdAt: Date.now(), source: 'workspace-seed' }
    await writeFile(join(target, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8')
    this.manifests.set(`${packageId}@${version}`, manifest)
    this.defaultKey = `${packageId}@${version}`
  }

  private async isEmptyPackage(key: string): Promise<boolean> {
    const manifest = this.manifests.get(key)
    if (manifest === undefined) return true
    const root = join(this.packageRoot, manifest.packageId, manifest.version)
    return !(await fileExists(join(root, 'AGENTS.md')))
      && !(await isDirectory(join(root, 'workflows')))
      && !(await isDirectory(join(root, 'knowledge')))
  }

  private async hasWorkspaceRules(): Promise<boolean> {
    return await fileExists(join(this.workspaceRoot, 'AGENTS.md'))
      || await isDirectory(join(this.workspaceRoot, 'workflows'))
      || await isDirectory(join(this.workspaceRoot, 'knowledge'))
  }

  private async readConfig(): Promise<void> {
    try {
      const value = JSON.parse(await readFile(this.configPath, 'utf8')) as Partial<RuleConfigFile>
      if (value.version === 1 && typeof value.defaultKey === 'string') this.defaultKey = value.defaultKey
    } catch { /* First start. */ }
  }

  private async writeConfig(): Promise<void> {
    await writeFile(this.configPath, JSON.stringify({ version: 1, defaultKey: this.defaultKey }, null, 2), 'utf8')
  }
}

/** 判断 candidate 解析后是否严格位于 rootDir 之内（resolve + relative，而非字符串前缀）。 */
function isContainedPath(rootDir: string, candidate: string): boolean {
  const root = resolve(rootDir)
  const absolute = resolve(root, candidate)
  const rel = relative(root, absolute)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

/** 条目名不得含 .. 段或绝对路径：ZIP Slip 第一道闸。 */
function hasParentSegment(relativePath: string): boolean {
  return relativePath.split('/').some(segment => segment === '..') || isAbsolute(relativePath)
}

function unzipRuleArchive(zipBytes: Uint8Array): Map<string, Uint8Array> {
  const entries = unzipSync(zipBytes)
  const files = Object.entries(entries).filter(([name, content]) => name && content.length > 0)
  const firstSegments = new Set(files.map(([name]) => name.replaceAll('\\', '/').split('/')[0]))
  const stripRoot = files.length > 0 && firstSegments.size === 1 && !files.some(([name]) => name.replaceAll('\\', '/') === 'AGENTS.md')
  const root = stripRoot ? [...firstSegments][0] : undefined
  const normalized = new Map<string, Uint8Array>()
  for (const [name, content] of files) {
    const clean = name.replaceAll('\\', '/').replace(/^\.\//u, '')
    const relativePath = root !== undefined && clean.startsWith(`${root}/`) ? clean.slice(root.length + 1) : clean
    if (!relativePath || relativePath.endsWith('/')) continue
    if (hasParentSegment(relativePath)) continue
    normalized.set(relativePath, content)
  }
  return normalized
}

/** 规则包内的参考资料文件（诊断脚本与硬件错误码/固件数据表），导入时统一收敛到 assets/ 供 Agent 只读参考。 */
function isReferenceFile(path: string): boolean {
  if (path === 'manifest.json' || path === '.harness-rule-package.json') return false
  return /^[^/]+\.(?:py|json)$/u.test(path)
}

async function listAssetReferenceFiles(root: string): Promise<string[]> {
  try {
    return (await readdir(join(root, 'assets'))).filter(isReferenceFile).sort()
  } catch {
    return []
  }
}

function isAllowedRulePath(path: string): boolean {
  return path === 'AGENTS.md' || path === 'README.md'
    || path.startsWith('workflows/') || path.startsWith('knowledge/') || path.startsWith('assets/')
    || isReferenceFile(path)
}

async function collectArchiveFiles(root: string, current: string, files: Record<string, Uint8Array>): Promise<void> {
  for (const entry of await readdir(current)) {
    const absolute = join(current, entry)
    const info = await stat(absolute)
    if (info.isDirectory()) {
      await collectArchiveFiles(root, absolute, files)
      continue
    }
    const path = relative(root, absolute).replaceAll('\\', '/')
    if (path === 'manifest.json' || isAllowedRulePath(path)) files[path] = new Uint8Array(await readFile(absolute))
  }
}

async function appendFileIfPresent(sections: string[], root: string, file: string): Promise<void> {
  try { sections.push(`## ${file}\n${await readFile(join(root, file), 'utf8')}`) } catch { /* Optional file. */ }
}

async function appendDirectoryFiles(sections: string[], root: string, label: string): Promise<void> {
  let files: string[]
  try { files = await readdir(root) } catch { return }
  for (const file of files.filter(item => item.endsWith('.md')).sort()) await appendFileIfPresent(sections, root, file)
  if (files.length > 0) sections.push(`规则文件目录：${label}/`)
}

async function copyIfPresent(source: string, target: string): Promise<void> {
  try { await stat(source); await cp(source, target, { recursive: true }) } catch { /* Optional seed file. */ }
}

async function fileExists(path: string): Promise<boolean> {
  try { await stat(path); return true } catch { return false }
}

async function isDirectory(path: string): Promise<boolean> {
  try { return (await stat(path)).isDirectory() } catch { return false }
}

const ANALYSIS_RULE_NAMES = new Set(['AGENTS.md', 'README.md', 'workflows', 'knowledge', 'assets', '.harness-rule-package.json', 'manifest.json'])

function analysisDirectoryName(sourceDirectory: string, manifest: RulePackageManifest, key: string): string {
  const ticket = sanitizePathPart(basename(sourceDirectory))
  const version = manifest.version.match(/^(\d+)\.(\d+)\.(\d+)(?:-([A-Za-z]+)[.]?(\d+))?/u)
  const versionSlug = version === null
    ? sanitizePathPart(manifest.version)
    : `v${version[1]}${version[2]}${version[3]}${version[4] === undefined ? '' : `-${version[4]}${version[5] ?? ''}`}`
  const packageSuffix = manifest.packageId === 'hci-diagnosis' ? '' : `-${sanitizePathPart(key.slice(0, key.indexOf('@')) || manifest.packageId)}`
  return `${ticket}-${versionSlug}${packageSuffix}`
}

function sanitizePathPart(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/gu, '-').replace(/^-+|-+$/gu, '') || 'item'
}

async function linkLogEntries(sourceDirectory: string, analysisDirectory: string): Promise<void> {
  for (const entry of await readdir(sourceDirectory)) {
    if (ANALYSIS_RULE_NAMES.has(entry)) continue
    const sourcePath = join(sourceDirectory, entry)
    const targetPath = join(analysisDirectory, entry)
    const info = await stat(sourcePath)
    await symlink(sourcePath, targetPath, info.isDirectory() ? 'dir' : 'file')
  }
}
