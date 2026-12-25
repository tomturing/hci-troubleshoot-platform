import assert from 'node:assert/strict'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const EXPECTED_DSH_VERSION = '0.2.1-rc.3'
const EXPECTED_WORKSPACE_FILES_VERSION = '0.2.1-rc.3'
const PATCH_MARKER = 'hci_workspace_files_symlink_patch'

/**
 * 判断目录的未跟随链接路径是否从工作区根向下延伸。
 *
 * `FsTarget.displayPath` 保留了请求在工作区中的词法路径，而 `contains`
 * 比较的是解析后的真实目标。软链接指向工作区外时，前者仍然可以证明
 * 这是工作区内登记的目录；但 `..` 不能作为这种证明，必须拒绝。
 */
export function workspaceDescent(rootDisplayPath, targetDisplayPath) {
  if (typeof rootDisplayPath !== 'string' || typeof targetDisplayPath !== 'string') return undefined
  const windows = rootDisplayPath.includes('\\') || /^[A-Za-z]:[\\/]/u.test(rootDisplayPath)
  const separator = windows ? '\\' : '/'
  const normalizeSpelling = value => {
    const normalized = value.replace(/[\\/]+/gu, separator)
    if (normalized.length > 1 && normalized.endsWith(separator) && !(windows && normalized.length === 3)) {
      return normalized.slice(0, -1)
    }
    return normalized
  }
  const root = normalizeSpelling(rootDisplayPath)
  const target = normalizeSpelling(targetDisplayPath)
  const comparable = value => windows ? value.toLowerCase() : value
  const rootComparable = comparable(root)
  const targetComparable = comparable(target)
  if (targetComparable === rootComparable) return ''
  const prefix = `${root}${separator}`
  if (!targetComparable.startsWith(comparable(prefix))) return undefined
  const relative = target.slice(prefix.length)
  const segments = relative.split(separator)
  if (segments.includes('..')) return undefined
  return segments.filter(segment => segment && segment !== '.').join('/')
}

function replaceOnce(source, original, replacement, description) {
  assert.equal(source.split(original).length, 2, `上游工作区文件包结构变化：${description}`)
  return source.replace(original, replacement)
}

function injectHelper(source, anchor) {
  return replaceOnce(source, anchor, `${anchor}\n\n${workspaceDescent.toString()}`, '注入软链接路径判定函数')
}

function patchMain(source) {
  assert.equal(source.includes(PATCH_MARKER), false, '工作区文件包已经应用过软链接补丁')
  source = injectHelper(source, 'import { Deque } from "@deepseek-ai/dsh-deque";')
  source = source.replace('function workspaceDescent(rootDisplayPath, targetDisplayPath) {', `function workspaceDescent(rootDisplayPath, targetDisplayPath) { // ${PATCH_MARKER}`)
  source = replaceOnce(
    source,
    'if (info?.type === "directory" && !this.ctx.fs.contains(root, target)) throw new RemoteError("workspace-file/outside-workspace", "Directory is outside the workspace", { path });',
    'if (info?.type === "directory" && !this.ctx.fs.contains(root, target) && workspaceDescent(root.displayPath, target.displayPath) === undefined) throw new RemoteError("workspace-file/outside-workspace", "Directory is outside the workspace", { path });',
    'changes 目录越界检查',
  )
  source = replaceOnce(
    source,
    'const target = await this.confine(root, workspaceRoot, path, signal);',
    'const { target, workspacePath } = await this.confine(root, workspaceRoot, path, signal);',
    'list 接收软链接目录路径',
  )
  source = replaceOnce(
    source,
    'path: workspacePathOf(this.ctx.fs.fileUrl(root), this.ctx.fs.fileUrl(target)),',
    'path: workspacePath,',
    'list 返回软链接目录的工作区路径',
  )
  source = replaceOnce(
    source,
    `if (!this.ctx.fs.contains(root, target)) throw new RemoteError("workspace-file/outside-workspace", \`"\${path}" is outside the workspace\`, { path });
			return target;`,
    `if (this.ctx.fs.contains(root, target)) return { target, workspacePath: workspacePathOf(this.ctx.fs.fileUrl(root), this.ctx.fs.fileUrl(target)) };
			const workspacePath = workspaceDescent(root.displayPath, target.displayPath);
			if (workspacePath === undefined) throw new RemoteError("workspace-file/outside-workspace", \`"\${path}" is outside the workspace\`, { path });
			return { target, workspacePath };`,
    'confine 允许工作区内软链接指向外部目录',
  )
  return source
}

function patchTypesIndex(source) {
  assert.equal(source.includes(PATCH_MARKER), false, '工作区文件包类型入口已经应用过软链接补丁')
  source = injectHelper(source, 'import { WorkspaceChangeFeed } from "./changes.js";')
  source = source.replace('function workspaceDescent(rootDisplayPath, targetDisplayPath) {', `function workspaceDescent(rootDisplayPath, targetDisplayPath) { // ${PATCH_MARKER}`)
  source = replaceOnce(source, 'const target = await this.confine(root, workspaceRoot, path, signal);', 'const { target, workspacePath } = await this.confine(root, workspaceRoot, path, signal);', '类型入口接收软链接目录路径')
  source = replaceOnce(source, 'path: workspacePathOf(this.ctx.fs.fileUrl(root), this.ctx.fs.fileUrl(target)),', 'path: workspacePath,', '类型入口返回软链接目录的工作区路径')
  source = replaceOnce(
    source,
    `if (!this.ctx.fs.contains(root, target)) {
                throw new RemoteError('workspace-file/outside-workspace', \`"\${path}" is outside the workspace\`, { path });
            }
            return target;`,
    `if (this.ctx.fs.contains(root, target)) {
                return { target, workspacePath: workspacePathOf(this.ctx.fs.fileUrl(root), this.ctx.fs.fileUrl(target)) };
            }
            const workspacePath = workspaceDescent(root.displayPath, target.displayPath);
            if (workspacePath === undefined) {
                throw new RemoteError('workspace-file/outside-workspace', \`"\${path}" is outside the workspace\`, { path });
            }
            return { target, workspacePath };`,
    '类型入口允许工作区内软链接指向外部目录',
  )
  return source
}

function patchChanges(source) {
  assert.equal(source.includes(PATCH_MARKER), false, '工作区文件变更流已经应用过软链接补丁')
  source = `${workspaceDescent.toString().replace('{', `{ // ${PATCH_MARKER}`)}\n${source}`
  return replaceOnce(
    source,
    `if (info?.type === 'directory' && !this.ctx.fs.contains(root, target)) {
                    throw new RemoteError('workspace-file/outside-workspace', 'Directory is outside the workspace', { path });
                }`,
    `if (info?.type === 'directory' && !this.ctx.fs.contains(root, target) && workspaceDescent(root.displayPath, target.displayPath) === undefined) {
                    throw new RemoteError('workspace-file/outside-workspace', 'Directory is outside the workspace', { path });
                }`,
    '变更流目录越界检查',
  )
}

async function patchWorkspaceFiles({ dshRoot, packageRoot }) {
  const dshManifest = JSON.parse(await fsp.readFile(path.join(dshRoot, 'package.json'), 'utf8'))
  assert.equal(dshManifest.version, EXPECTED_DSH_VERSION, 'DSH 版本已变化，必须重新审查工作区文件补丁')
  const packageManifest = JSON.parse(await fsp.readFile(path.join(packageRoot, 'package.json'), 'utf8'))
  assert.equal(packageManifest.version, EXPECTED_WORKSPACE_FILES_VERSION, '工作区文件包版本已变化，必须重新审查补丁')

  const mainFile = path.join(packageRoot, 'lib/index.js')
  const typesIndexFile = path.join(packageRoot, 'lib/types/index.js')
  const changesFile = path.join(packageRoot, 'lib/types/changes.js')
  await fsp.writeFile(mainFile, patchMain(await fsp.readFile(mainFile, 'utf8')))
  await fsp.writeFile(typesIndexFile, patchTypesIndex(await fsp.readFile(typesIndexFile, 'utf8')))
  await fsp.writeFile(changesFile, patchChanges(await fsp.readFile(changesFile, 'utf8')))

  assert.equal(workspaceDescent('/workspaces/session', '/workspaces/session/logs'), 'logs')
  assert.equal(workspaceDescent('/workspaces/session', '/data/tickets/Q1'), undefined)
  assert.equal(workspaceDescent('/workspaces/session', '/workspaces/session/../other'), undefined)
  console.log('workspace-files 软链接目录浏览补丁已应用')
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const dshRoot = process.env.DSH_ROOT || '/usr/local/lib/node_modules/@deepseek-ai/dsh'
  const candidates = [
    process.env.DSH_WORKSPACE_FILES_PACKAGE_ROOT,
    path.join(dshRoot, 'node_modules/@deepseek-ai/dsh-api-workspace-files'),
    path.join(dshRoot, 'node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-api-workspace-files'),
  ].filter(Boolean)
  const packageRoot = candidates.find(candidate => fs.existsSync(path.join(candidate, 'package.json')))
  assert.ok(packageRoot, '未找到 @deepseek-ai/dsh-api-workspace-files')
  await patchWorkspaceFiles({ dshRoot, packageRoot })
}
