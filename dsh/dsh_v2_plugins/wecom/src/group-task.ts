import { readdir, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { SessionEvent } from '@deepseek-ai/dsh-session'

/** One validated group log-analysis task rooted below the shared workspace. */
export interface GroupTaskBinding {
  /** Canonical path relative to the shared workspace. */
  relativeDirectory: string
  /** Canonical absolute directory used in model instructions. */
  absoluteDirectory: string
  /** Optional exact rule package key selected for this new task. */
  rulePackage?: string
  responsiblePerson?: string
  responsibleGroup?: string
  question?: string
}

/** A structured first message that binds a WeCom group to one log directory. */
export interface GroupTaskRequest {
  directory: string
  question: string
  rulePackage?: string
  responsiblePerson?: string
  responsibleGroup?: string
  weknoraInvestigationKbSearch?: boolean
}

/** Result of recognizing the optional structured group-task envelope. */
export type GroupTaskParseResult =
  | { kind: 'none' }
  | { kind: 'invalid'; message: string }
  | { kind: 'task'; task: GroupTaskRequest }

/** User-facing routing failure that the bridge returns without invoking the model. */
export class GroupTaskRoutingError extends Error {}

const TASK_PREFIX = /^\s*(?:责任人\s*[:：]|责任人小组\s*[:：]|责任小组\s*[:：]|目录\s*[:：]|规则包\s*[:：]|weknora排查思路是否检索\s*[:：])/iu
const TASK_FIELD = /^\s*(责任人|责任人小组|责任小组|目录|规则包|weknora排查思路是否检索)\s*[:：]\s*([^；;\r\n]+)\s*$/iu
const TASK_PROBLEM = /(?:^|[；;])\s*问题(?:描述)?\s*[:：]\s*/iu
const SEARCH_SETTING = /^(?:开启|关闭|true|false|yes|no|on|off|是|否|开|关|1|0)$/iu
const TASK_USAGE = '请使用完整格式：责任人：{责任人}；责任小组：{小组名}；目录：{工单号}；规则包：{规则包名}@{版本}；weknora排查思路是否检索：是；问题：{需要分析的问题}。责任人、责任小组、规则包和 WeKnora 排查思路检索开关可省略；检索开关默认为“是”。也兼容字段名“责任人小组”。目录是公共 workspace 下已同步的工单日志目录名。'
/** 工单日志目录命名规则；仅用于在报错时筛出可复制的真实目录名。 */
const TASK_DIRECTORY_NAME = /^Q\d{8,}$/u
const AVAILABLE_DIRECTORY_LIMIT = 10

/** Remove the display-name mention that WeCom group clients may retain in text content. */
export function stripLeadingBotMention(text: string): string {
  return text.replace(/^\s*@[^\s\u00a0]+[\s\u00a0]+/u, '').trimStart()
}

/** Model-visible durable marker for one group's canonical log directory. */
export function groupTaskMessagePrefix(task: GroupTaskBinding): string {
  return `[WeCom log task directory: ${JSON.stringify(task.relativeDirectory)}; `
    + `absolute path: ${JSON.stringify(task.absoluteDirectory)}]`
}

function eventText(event: SessionEvent): string[] {
  const data = event.data as {
    content?: Array<{ type?: string; text?: string }>
    message?: { content?: Array<{ type?: string; text?: string }> }
  }
  const content = data.content ?? data.message?.content ?? []
  return content.filter(block => block.type === 'text' && typeof block.text === 'string').map(block => block.text as string)
}

/** Recover a group directory from durable user markers or older channel system prompts. */
export function recoverGroupTaskDirectory(events: readonly SessionEvent[]): string | undefined {
  const patterns = [
    /\[WeCom log task directory: ("(?:\\.|[^"\\])*");/u,
    /This WeCom group is permanently bound to log directory ("(?:\\.|[^"\\])*") at/u,
  ]
  for (const event of [...events].reverse()) {
    for (const text of eventText(event)) {
      for (const pattern of patterns) {
        const encoded = pattern.exec(text)?.[1]
        if (encoded === undefined) continue
        const value = JSON.parse(encoded) as string
        if (value.trim()) return value
      }
    }
  }
  return undefined
}

/** Parse the structured first-task envelope while leaving ordinary follow-up text untouched. */
export function parseGroupTaskEnvelope(text: string | undefined): GroupTaskParseResult {
  if (text === undefined) return { kind: 'none' }
  const normalized = stripLeadingBotMention(text)
  if (!TASK_PREFIX.test(normalized)) return { kind: 'none' }
  const problemMatch = TASK_PROBLEM.exec(normalized)
  if (problemMatch === null) return { kind: 'invalid', message: `任务格式不正确。${TASK_USAGE}` }
  const question = normalized.slice(problemMatch.index + problemMatch[0].length).trim()
  const prefix = normalized.slice(0, problemMatch.index).replace(/[；;]\s*$/u, '')
  const fields = new Map<string, string>()
  for (const segment of prefix.split(/[；;]/u).map(value => value.trim()).filter(Boolean)) {
    const match = TASK_FIELD.exec(segment)
    if (match === null) return { kind: 'invalid', message: `任务格式不正确。${TASK_USAGE}` }
    const rawName = match[1] ?? ''
    const key = rawName.toLowerCase() === '责任人小组' ? '责任小组' : rawName.toLowerCase()
    const value = (match[2] ?? '').trim()
    if (fields.has(key) || !value || (key === 'weknora排查思路是否检索' && !SEARCH_SETTING.test(value))) {
      return { kind: 'invalid', message: `任务字段重复、为空或取值无效。${TASK_USAGE}` }
    }
    fields.set(key, value)
  }
  const responsiblePerson = fields.get('责任人')
  const responsibleGroup = fields.get('责任小组')
  const directory = fields.get('目录') ?? ''
  const rulePackage = fields.get('规则包')
  const searchSetting = fields.get('weknora排查思路是否检索')?.toLowerCase()
  if (!directory || !question) return { kind: 'invalid', message: `目录和问题都不能为空。${TASK_USAGE}` }
  return { kind: 'task', task: {
    directory,
    question,
    ...(rulePackage === undefined ? {} : { rulePackage }),
    ...(responsiblePerson === undefined ? {} : { responsiblePerson }),
    ...(responsibleGroup === undefined ? {} : { responsibleGroup }),
    ...(searchSetting === undefined ? {} : {
      weknoraInvestigationKbSearch: !['关闭', 'false', 'no', 'off', '否', '关', '0'].includes(searchSetting),
    }),
  } }
}

function inside(root: string, candidate: string): boolean {
  return candidate.startsWith(root.endsWith(sep) ? root : root + sep)
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return String((error as NodeJS.ErrnoException).code)
}

/**
 * 列出 workspace 下已同步的工单目录，供「找不到目录」时直接抄写。
 *
 * 只展示符合工单号命名的目录，避免把 knowledge/workflows 等固定目录混进来；
 * 目录数可能达数千，因此只取按名称倒序的前若干个（工单号含日期，天然最新在前）。
 */
async function availableTaskDirectories(root: string): Promise<string[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true })
    return entries
      .filter(entry => entry.isDirectory() && TASK_DIRECTORY_NAME.test(entry.name))
      .map(entry => entry.name)
      .sort((left, right) => right.localeCompare(left))
      .slice(0, AVAILABLE_DIRECTORY_LIMIT)
  } catch {
    return []
  }
}

function unavailable(message: string): GroupTaskRoutingError {
  return new GroupTaskRoutingError(`目录不可用：${message}。${TASK_USAGE}`)
}

/** Resolve a user-supplied relative log directory without permitting workspace escape. */
export async function resolveGroupTaskDirectory(
  workspaceRoot: string,
  requestedDirectory: string,
): Promise<GroupTaskBinding> {
  if (isAbsolute(requestedDirectory)) throw unavailable('只能填写公共 workspace 下的相对目录')
  let root: string
  try {
    root = await realpath(workspaceRoot)
  } catch {
    throw unavailable(`公共 workspace 不存在：${JSON.stringify(workspaceRoot)}`)
  }
  let target: string
  try {
    target = await realpath(resolve(root, requestedDirectory))
  } catch (error) {
    const code = errorCode(error)
    if (code === 'EACCES' || code === 'EPERM') {
      throw unavailable(`无权限读取 ${JSON.stringify(requestedDirectory)}`)
    }
    const available = await availableTaskDirectories(root)
    const hint = available.length > 0
      ? `当前已同步的工单目录：${available.join('、')}`
      : '当前公共 workspace 下没有已同步的工单目录，请先同步工单日志后再试'
    throw unavailable(`找不到 ${JSON.stringify(requestedDirectory)}；${hint}`)
  }
  if (target === root || !inside(root, target)) {
    throw unavailable(`${JSON.stringify(requestedDirectory)} 必须是公共 workspace 内的子目录`)
  }
  let info
  try {
    info = await stat(target)
  } catch (error) {
    const code = errorCode(error)
    throw unavailable(
      code === 'EACCES' || code === 'EPERM'
        ? `无权限读取 ${JSON.stringify(requestedDirectory)}`
        : `无法读取 ${JSON.stringify(requestedDirectory)}`,
    )
  }
  if (!info.isDirectory()) throw unavailable(`${JSON.stringify(requestedDirectory)} 不是目录`)
  return {
    relativeDirectory: relative(root, target),
    absoluteDirectory: target,
  }
}

/** Standard prompt shown before a group has selected its permanent log directory. */
export function groupTaskRequiredMessage(): string {
  return `当前群尚未绑定日志目录。${TASK_USAGE}`
}
