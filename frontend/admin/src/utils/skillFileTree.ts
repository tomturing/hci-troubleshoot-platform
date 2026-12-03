/**
 * 技能文件工作台的纯函数：把技能管理服务的扁平文件清单变成目录树，
 * 并按扩展名决定渲染方式（Markdown 预览 / 脚本语法高亮 / 纯文本）。
 *
 * 这里刻意不依赖组件状态，便于单测覆盖空路径、根文件、多层目录与排序边界。
 */

export interface SkillFileEntry {
  path: string
  size?: number
}

export interface SkillFileTreeNode {
  /** 目录为规范化后的目录路径，文件为完整相对路径。 */
  path: string
  name: string
  type: 'dir' | 'file'
  size?: number
  children?: SkillFileTreeNode[]
}

/** 目录在前、同类按名称排序，与 DSH 工作台文件面板的阅读顺序一致。 */
function compareNodes(a: SkillFileTreeNode, b: SkillFileTreeNode): number {
  if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
  return a.name.localeCompare(b.name, 'zh-CN', { numeric: true })
}

/** 扁平路径 → 可展开目录树；同目录多文件不会重复建节点。 */
export function buildSkillFileTree(files: SkillFileEntry[]): SkillFileTreeNode[] {
  const roots: SkillFileTreeNode[] = []
  const dirs = new Map<string, SkillFileTreeNode>()

  for (const file of files) {
    // 服务端 safeJoin 会拒绝 '.'/'..'，这里同样过滤，避免树里出现幽灵节点。
    const parts = file.path.split('/').filter((part) => part && part !== '.' && part !== '..')
    if (parts.length === 0) continue
    let siblings = roots
    let currentDir = ''
    for (let i = 0; i < parts.length - 1; i += 1) {
      currentDir = currentDir ? `${currentDir}/${parts[i]}` : parts[i]
      let node = dirs.get(currentDir)
      if (!node) {
        node = { path: currentDir, name: parts[i], type: 'dir', children: [] }
        dirs.set(currentDir, node)
        siblings.push(node)
      }
      siblings = node.children!
    }
    siblings.push({
      path: parts.join('/'),
      name: parts[parts.length - 1],
      type: 'file',
      size: file.size,
    })
  }

  const sort = (nodes: SkillFileTreeNode[]) => {
    nodes.sort(compareNodes)
    for (const node of nodes) if (node.children) sort(node.children)
  }
  sort(roots)
  return roots
}

export type SkillFileKind = 'markdown' | 'script' | 'text'

const SCRIPT_EXTENSIONS = new Set([
  'sh', 'bash', 'zsh', 'py', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
  'go', 'java', 'rb', 'php', 'pl', 'lua', 'rs', 'c', 'h', 'cc', 'cpp',
  'sql', 'json', 'yaml', 'yml', 'toml', 'ini', 'conf', 'cfg', 'xml',
])

export function fileKind(path: string): SkillFileKind {
  const name = path.split('/').pop() || ''
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  if (SCRIPT_EXTENSIONS.has(ext) || name === 'Dockerfile' || name === 'Makefile') return 'script'
  return 'text'
}

/** highlight.js 的语言名；未注册的扩展名返回空串，渲染时退化为转义纯文本。 */
export function highlightLanguage(path: string): string {
  const name = path.split('/').pop() || ''
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  if (name === 'Dockerfile') return 'dockerfile'
  if (name === 'Makefile') return 'makefile'
  const map: Record<string, string> = {
    sh: 'bash', bash: 'bash', zsh: 'bash', py: 'python', js: 'javascript',
    mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript',
    jsx: 'javascript', json: 'json', yaml: 'yaml', yml: 'yaml', toml: 'ini',
    ini: 'ini', conf: 'ini', cfg: 'ini', sql: 'sql', go: 'go', java: 'java',
    rb: 'ruby', php: 'php', pl: 'perl', lua: 'lua', rs: 'rust', c: 'c',
    h: 'c', cc: 'cpp', cpp: 'cpp', xml: 'xml', md: 'markdown',
  }
  return map[ext] || ''
}

export function basename(path: string): string {
  return path.split('/').pop() || path
}

/** Markdown 预览时隐藏 SKILL.md 的 YAML frontmatter；编辑态仍能看到完整原文。 */
export function stripFrontmatter(content: string): string {
  return content.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '')
}
