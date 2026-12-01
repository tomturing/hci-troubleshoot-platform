/**
 * SKILL.md / 技能包导入解析（Agent Skills Open Standard）
 *
 * 字段映射与后端 shared/models/skill_definition.py 保持一致：
 *   name → skill_name，description → description，正文 → instructions_md，
 *   compatibility / license / allowed-tools / metadata 同名映射，
 *   display_name 为平台扩展字段（中文展示名）。
 *
 * 两种导入粒度：
 *   1. 单文件 SKILL.md —— parseSkillMarkdown
 *   2. 完整技能包（zip / 目录）—— parseSkillPackage
 *      标准布局：SKILL.md + references/ + assets/ + templates/ + scripts/
 *      references 映射到 references_json，其余目录映射到 assets_json
 *      （平台无独立脚本表，脚本按 type=script 文本存档，不在平台执行）
 *
 * frontmatter 仅覆盖标准涉及的子集：扁平标量（含引号/块标量）、
 * 内联数组、一级嵌套映射（metadata）；不引入完整 YAML 依赖。
 */

export interface ParsedSkillImport {
  skill_name: string
  display_name: string
  description: string
  instructions_md: string
  compatibility: string
  license: string
  allowed_tools: string
  meta_author: string
  meta_category: string
  meta_tags: string
  meta_version: string
}

/** 去除行尾注释（仅处理引号外的 #，避免误伤值内容） */
function stripInlineComment(raw: string): string {
  let quote: string | null = null
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (quote) {
      if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
      return raw.slice(0, i)
    }
  }
  return raw
}

/** 解析标量：支持单/双引号；其余按原样返回（trim 后） */
function parseScalar(raw: string): string {
  const value = stripInlineComment(raw).trim()
  if (value.length >= 2) {
    const first = value[0]
    const last = value[value.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      const inner = value.slice(1, -1)
      return first === '"'
        ? inner.replace(/\\(["\\nrt])/g, (_, c: string) =>
            ({ '"': '"', '\\': '\\', n: '\n', r: '\r', t: '\t' })[c] ?? c)
        : inner.replace(/''/g, "'")
    }
  }
  return value
}

/** 解析内联数组 [a, b, "c"]；非数组形式返回 null */
function parseInlineList(raw: string): string[] | null {
  const value = stripInlineComment(raw).trim()
  if (!value.startsWith('[') || !value.endsWith(']')) return null
  const inner = value.slice(1, -1).trim()
  if (!inner) return []
  return inner.split(',').map(item => parseScalar(item)).filter(Boolean)
}

interface FrontmatterEntry {
  key: string
  value: string
  children: { key: string; value: string }[]
}

/** 逐行解析 frontmatter：扁平 key: value + 一级缩进嵌套映射 + 块标量（| / >） */
function parseFrontmatterLines(lines: string[]): FrontmatterEntry[] {
  const entries: FrontmatterEntry[] = []
  let current: FrontmatterEntry | null = null
  let block: { indent: number; style: '|' | '>'; lines: string[] } | null = null

  const flushBlock = () => {
    if (!block || !current) return
    const joined = block.style === '|'
      ? block.lines.join('\n')
      : block.lines.join(' ').replace(/\s+/g, ' ').trim()
    current.value = joined
    block = null
  }

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) {
      if (block) block.lines.push('')
      continue
    }
    const indent = line.length - line.trimStart().length

    // 块标量续行：缩进更深（或空行）的行都属于块内容
    if (block) {
      if (indent > block.indent) {
        block.lines.push(line.slice(block.indent + 2))
        continue
      }
      flushBlock()
    }

    const match = line.trimStart().match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!match) continue
    const [, key, restRaw] = match
    const rest = restRaw.trim()

    if (indent === 0) {
      current = { key, value: '', children: [] }
      entries.push(current)
      if (rest === '|' || rest === '>' || rest === '|-' || rest === '>-') {
        block = { indent, style: rest[0] as '|' | '>', lines: [] }
      } else {
        current.value = parseScalar(rest)
      }
    } else if (current && rest) {
      // 一级嵌套（如 metadata 下的 author/category/tags）
      current.children.push({ key, value: parseScalar(rest) })
    }
  }
  flushBlock()
  return entries
}

/**
 * 解析 SKILL.md 全文（YAML frontmatter + Markdown 正文）。
 * 解析失败或缺少必填字段时抛出 Error，message 可直接展示给用户。
 */
export function parseSkillMarkdown(text: string): ParsedSkillImport {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const match = normalized.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/)
  if (!match) {
    throw new Error('未识别到 YAML frontmatter：文件须以 --- 包裹的元数据块开头')
  }
  const body = normalized.slice(match[0].length).replace(/^\n+/, '')

  const entries = parseFrontmatterLines(match[1].split('\n'))
  const fields = new Map(entries.map(e => [e.key, e]))
  const scalar = (key: string) => fields.get(key)?.value ?? ''

  const skillName = scalar('name')
  if (!skillName) throw new Error('frontmatter 缺少必填字段 name（技能标识）')
  const description = scalar('description')
  if (!description) throw new Error('frontmatter 缺少必填字段 description（技能描述）')

  // allowed-tools 标准允许字符串或列表，统一归一为空格分隔字符串
  const allowedEntry = fields.get('allowed-tools')
  let allowedTools = allowedEntry?.value ?? ''
  if (allowedEntry) {
    const list = parseInlineList(allowedEntry.value)
    if (list) allowedTools = list.join(' ')
  }

  const metaChildren = new Map((fields.get('metadata')?.children ?? []).map(c => [c.key, c.value]))
  const tagsRaw = metaChildren.get('tags') ?? ''
  const tagsList = parseInlineList(tagsRaw)
  const metaTags = tagsList ? tagsList.join(', ') : tagsRaw

  return {
    skill_name: skillName,
    display_name: scalar('display_name') || scalar('display-name'),
    description,
    instructions_md: body,
    compatibility: scalar('compatibility'),
    license: scalar('license'),
    allowed_tools: allowedTools,
    meta_author: metaChildren.get('author') ?? '',
    meta_category: metaChildren.get('category') ?? '',
    meta_tags: metaTags,
    meta_version: scalar('version') || metaChildren.get('version') || '',
  }
}

// ===== 技能包解析（zip / 本地目录）=====

/**
 * 导入上限。技能内容内联存储在 skill_definition 单行 JSONB 中，
 * 必须设硬上限，否则一次导入就能把列表/详情接口撑到几百 KB 以上。
 */
export const SKILL_PACKAGE_LIMITS = {
  singleFileBytes: 512 * 1024,
  totalBytes: 4 * 1024 * 1024,
  maxFiles: 500,
} as const

/** 包内条目：二进制内容约定为 text=null（由调用方解码后判断） */
export interface PackageEntry {
  /** 包内相对路径，统一使用 / 分隔 */
  path: string
  /** 文本内容；二进制为 null */
  text: string | null
}

export interface PackageReference {
  /** 相对技能根目录的完整路径，如 references/stages/vm-start.md */
  filename: string
  title: string
  content: string
}

export interface PackageAsset {
  /** 相对技能根目录的完整路径，如 scripts/bin/env_collector.sh */
  filename: string
  /** template | schema | data | script | other（script 仅存档，平台不执行） */
  type: string
  content: string
}

export interface SkippedPackageFile {
  path: string
  reason: string
}

export interface ParsedSkillPackage {
  skill: ParsedSkillImport
  references: PackageReference[]
  assets: PackageAsset[]
  skipped: SkippedPackageFile[]
  /** 包内条目总数（含目录条目） */
  totalEntries: number
  /** 实际导入的文件数 */
  importedFiles: number
  /** 实际导入内容的 UTF-8 字节数 */
  totalBytes: number
  /** 是否因超出上限而截断（尾部文件未导入） */
  truncated: boolean
}

/** 常见二进制扩展名，避免把图片/压缩包当文本塞进 JSONB */
const BINARY_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'ico', 'svgz', 'pdf',
  'zip', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'tar',
  'exe', 'dll', 'so', 'dylib', 'bin', 'o', 'a', 'jar', 'war', 'class', 'pyc',
  'woff', 'woff2', 'ttf', 'otf', 'eot',
  'mp3', 'mp4', 'avi', 'mov', 'mkv', 'wav', 'flac',
  'db', 'sqlite', 'sqlite3', 'pkl', 'parquet',
])

/** 目录条目（zip 里以 / 结尾），归一化后用于判断 */
function normalizeEntryPath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+$/, '')
}

function fileExtension(path: string): string {
  const name = path.split('/').pop() || ''
  const idx = name.lastIndexOf('.')
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : ''
}

/** 按 UTF-8 计算字节数（技能包上限按真实字节算，而非字符数） */
function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

/** 抽样判断是否为二进制内容（含 NUL 或大量控制字符） */
export function looksBinary(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, 4096)
  if (sample.length === 0) return false
  let control = 0
  for (const byte of sample) {
    if (byte === 0) return true
    if (byte < 7 || (byte > 13 && byte < 32)) control++
  }
  return control / sample.length > 0.1
}

/**
 * 修复 zip 文件名乱码。
 *
 * 部分 Windows 打包工具写文件名时不设置 UTF-8 标志位（flag bit 11），
 * 解压库按 Latin-1 输出码点，中文文件名会变成 "å¯å¨åæ°" 这类乱码。
 * 这里把码点还原成原始字节，再按 UTF-8、GBK 依次尝试严格解码。
 */
export function repairZipFileName(name: string): string {
  if (!name) return name
  // 已含非 Latin-1 字符：解压库已按 UTF-8 正确解码，直接返回
  for (const ch of name) {
    if (ch.charCodeAt(0) > 255) return name
  }
  const bytes = Uint8Array.from(name, ch => ch.charCodeAt(0))
  for (const encoding of ['utf-8', 'gbk']) {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes)
    } catch {
      // 换下一种编码继续尝试
    }
  }
  return name
}

/** 不属于标准技能目录的硬跳过项 */
function hardSkipReason(rel: string): string | null {
  const segments = rel.split('/')
  if (segments.some(seg => seg.startsWith('.'))) {
    return '隐藏文件/目录（.gitignore、.version 等）'
  }
  if (segments[0] === '__MACOSX') return 'macOS 打包元数据'
  if (segments[0] === 'reports') return '历史运行产物（reports/），不随技能导入'
  if (segments[0] === 'docs') return '说明文档目录（docs/），不属于标准技能目录'
  if (segments.length === 1) return '根目录下的散落文件，不属于标准技能目录'
  return null
}

/** 参考文档标题：取首个一级标题，回退文件名 */
function extractTitle(rel: string, text: string): string {
  const match = text.match(/^\s*#\s+(.+)$/m)
  if (match) return match[1].trim().slice(0, 120)
  return rel.split('/').pop() || rel
}

/** assets 子类型推断 */
function inferAssetType(rel: string): string {
  if (rel.startsWith('scripts/')) return 'script'
  if (rel.startsWith('templates/')) return 'template'
  if (/\.jsonl?$/i.test(rel)) return 'data'
  if (rel.startsWith('assets/data/')) return 'data'
  if (/\.(ya?ml|ini|csv)$/i.test(rel)) return 'schema'
  return 'other'
}

/**
 * 解析完整技能包（zip 或目录），返回可导入内容与跳过清单。
 *
 * 解析失败（未找到 SKILL.md、多个同级 SKILL.md、frontmatter 不合法）时抛错，
 * message 可直接展示给用户。
 */
export function parseSkillPackage(entries: PackageEntry[]): ParsedSkillPackage {
  const normalized = entries
    .map(entry => ({ entry, path: normalizeEntryPath(entry.path) }))
    .filter(item => item.path.length > 0)

  if (normalized.length === 0) {
    throw new Error('技能包为空：未找到任何文件')
  }

  // 定位 SKILL.md：允许多一层根目录（zip 常见 ./pkg/SKILL.md），取层级最浅者
  const skillCandidates = normalized.filter(
    item => (item.path.split('/').pop() || '').toLowerCase() === 'skill.md',
  )
  if (skillCandidates.length === 0) {
    throw new Error('技能包中未找到 SKILL.md：请确认包内包含标准入口文件')
  }
  const minDepth = Math.min(...skillCandidates.map(item => item.path.split('/').length))
  const shallowest = skillCandidates.filter(item => item.path.split('/').length === minDepth)
  if (shallowest.length > 1) {
    throw new Error(
      `技能包中存在多个同级 SKILL.md（${shallowest.map(i => i.path).join('、')}），请只保留一个`,
    )
  }

  const skillPath = shallowest[0].path
  const skillEntry = shallowest[0].entry
  if (skillEntry.text === null) {
    throw new Error('SKILL.md 无法按文本读取，请检查文件编码')
  }
  const skillBytes = utf8Bytes(skillEntry.text)
  if (skillBytes > SKILL_PACKAGE_LIMITS.singleFileBytes) {
    throw new Error(
      `SKILL.md 体积 ${formatBytes(skillBytes)}，超过上限 ${formatBytes(SKILL_PACKAGE_LIMITS.singleFileBytes)}，请拆分正文到 references/`,
    )
  }
  const skill = parseSkillMarkdown(skillEntry.text)

  // 技能根目录：SKILL.md 所在目录
  const root = skillPath.includes('/') ? skillPath.slice(0, skillPath.lastIndexOf('/')) : ''

  const candidates: { rel: string; entry: PackageEntry; bucket: 'references' | 'assets' }[] = []
  const skipped: SkippedPackageFile[] = []

  for (const { entry, path } of normalized) {
    if (path === skillPath) continue
    if (root && path === root) continue // 技能根目录条目本身

    let rel = path
    if (root) {
      if (!path.startsWith(`${root}/`)) {
        skipped.push({ path, reason: '不在技能根目录内' })
        continue
      }
      rel = path.slice(root.length + 1)
    }
    // 目录条目：归一化后无法区分，用原始路径结尾的 / 判断
    if (/[/\\]$/.test(entry.path)) continue

    const hardSkip = hardSkipReason(rel)
    if (hardSkip) {
      skipped.push({ path: rel, reason: hardSkip })
      continue
    }

    const top = rel.split('/')[0]
    if (top === 'references') {
      candidates.push({ rel, entry, bucket: 'references' })
    } else if (top === 'assets' || top === 'templates' || top === 'scripts') {
      candidates.push({ rel, entry, bucket: 'assets' })
    } else {
      skipped.push({ path: rel, reason: '不属于 references/assets/templates/scripts' })
    }
  }

  // 路径排序保证同一包重复导入结果稳定
  candidates.sort((a, b) => a.rel.localeCompare(b.rel))

  const references: PackageReference[] = []
  const assets: PackageAsset[] = []
  let importedFiles = 0
  let totalBytes = 0
  let truncated = false

  for (const { rel, entry, bucket } of candidates) {
    if (entry.text === null) {
      skipped.push({ path: rel, reason: '二进制文件' })
      continue
    }
    if (BINARY_EXTENSIONS.has(fileExtension(rel))) {
      skipped.push({ path: rel, reason: '二进制文件' })
      continue
    }
    const bytes = utf8Bytes(entry.text)
    if (bytes > SKILL_PACKAGE_LIMITS.singleFileBytes) {
      skipped.push({
        path: rel,
        reason: `单文件超过上限 ${formatBytes(SKILL_PACKAGE_LIMITS.singleFileBytes)}`,
      })
      continue
    }
    if (importedFiles >= SKILL_PACKAGE_LIMITS.maxFiles) {
      truncated = true
      break
    }
    if (totalBytes + bytes > SKILL_PACKAGE_LIMITS.totalBytes) {
      truncated = true
      break
    }

    if (bucket === 'references') {
      references.push({ filename: rel, title: extractTitle(rel, entry.text), content: entry.text })
    } else {
      assets.push({ filename: rel, type: inferAssetType(rel), content: entry.text })
    }
    importedFiles++
    totalBytes += bytes
  }

  if (truncated) {
    skipped.push({
      path: '（其余文件）',
      reason: `超出导入上限（单文件 ${formatBytes(SKILL_PACKAGE_LIMITS.singleFileBytes)}、总量 ${formatBytes(SKILL_PACKAGE_LIMITS.totalBytes)}、${SKILL_PACKAGE_LIMITS.maxFiles} 个文件），剩余文件未导入`,
    })
  }

  return {
    skill,
    references,
    assets,
    skipped,
    totalEntries: normalized.length,
    importedFiles,
    totalBytes,
    truncated,
  }
}