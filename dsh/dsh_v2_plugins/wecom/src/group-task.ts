import { randomUUID } from 'node:crypto'
import { readdir, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import {
  inferTicketRegion,
  isRemoteRegionEnabledForChat,
  loadRemoteRegionConfig,
  parseTicketRegion,
  recordLocalRouteHit,
  recordRemoteRouteHit,
  recordRemoteRouteSkipped,
  resolveRemoteTicketDirectory,
  type RemoteRegionConfig,
  type RemoteTicketProber,
  type TicketRegion,
} from './remote-region.js'

/** One validated group log-analysis task rooted below the shared workspace. */
export interface GroupTaskBinding {
  /** Canonical path relative to the shared workspace. */
  relativeDirectory: string
  /** Canonical absolute directory used in model instructions. */
  absoluteDirectory: string
  /** 工单所在区域：sz（深圳本地）或 my（马来远端）。 */
  region?: TicketRegion
  /** 马来远端真实绝对路径（仅 region='my' 时存在）。 */
  remoteDirectory?: string
  /** 本次路由的唯一调用链 ID。 */
  traceId?: string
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
  /** 可选显式指定分析区域（深圳 / 马来）。 */
  region?: TicketRegion
  rulePackage?: string
  responsiblePerson?: string
  responsibleGroup?: string
  weknoraInvestigationKbSearch?: boolean
}

/** 目录解析扩展选项（用于跨区域路由与灰度白名单）。 */
export interface ResolveGroupTaskOptions {
  readonly requestedRegion?: TicketRegion
  readonly chatId?: string
  readonly chatName?: string
  readonly traceId?: string
  readonly remoteConfig?: RemoteRegionConfig
  readonly remoteProber?: RemoteTicketProber
}

/** Result of recognizing the optional structured group-task envelope. */
export type GroupTaskParseResult =
  | { kind: 'none' }
  | { kind: 'invalid'; message: string }
  | { kind: 'task'; task: GroupTaskRequest }

/** User-facing routing failure that the bridge returns without invoking the model. */
export class GroupTaskRoutingError extends Error {}

const TASK_PREFIX = /^\s*(?:责任人\s*[:：]|责任人小组\s*[:：]|责任小组\s*[:：]|区域\s*[:：]|目录\s*[:：]|规则包\s*[:：]|weknora排查思路是否检索\s*[:：])/iu
const TASK_FIELD = /^\s*(责任人|责任人小组|责任小组|区域|目录|规则包|weknora排查思路是否检索)\s*[:：]\s*([^；;\r\n]+)\s*$/iu
const TASK_PROBLEM = /(?:^|[；;])\s*问题(?:描述)?\s*[:：]\s*/iu
const SEARCH_SETTING = /^(?:开启|关闭|true|false|yes|no|on|off|是|否|开|关|1|0)$/iu
const TASK_USAGE = '请使用完整格式：目录：{工单号}；问题：{需要分析的问题}。目录是日志目录下已有 HCI 或 VDI 资料的工单目录名。'
/** 工单日志目录命名规则（支持国内 Q 与马来 GQ）；仅用于在报错时筛出可复制的真实目录名。 */
const TASK_DIRECTORY_NAME = /^(?:G?Q)\d{8,}$/u
const AVAILABLE_DIRECTORY_LIMIT = 10

/** Remove the display-name mention that WeCom group clients may retain in text content. */
export function stripLeadingBotMention(text: string): string {
  return text.replace(/^\s*@[^\s\u00a0]+[\s\u00a0]+/u, '').trimStart()
}

/** Model-visible durable marker for one group's canonical log directory. */
export function groupTaskMessagePrefix(task: GroupTaskBinding): string {
  const regionPart = task.region === 'my' && task.remoteDirectory
    ? `; region: "my"; remote path: ${JSON.stringify(task.remoteDirectory)}`
    : ''
  return `[WeCom log task directory: ${JSON.stringify(task.relativeDirectory)}; `
    + `absolute path: ${JSON.stringify(task.absoluteDirectory)}${regionPart}]`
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
  const rawRegion = fields.get('区域')
  const region = rawRegion === undefined ? undefined : parseTicketRegion(rawRegion)
  if (rawRegion !== undefined && region === undefined) {
    return { kind: 'invalid', message: `不支持的区域取值 ${JSON.stringify(rawRegion)}，可选值：深圳、马来。${TASK_USAGE}` }
  }
  const directory = fields.get('目录') ?? ''
  const rulePackage = fields.get('规则包')
  const searchSetting = fields.get('weknora排查思路是否检索')?.toLowerCase()
  if (!directory || !question) return { kind: 'invalid', message: `目录和问题都不能为空。${TASK_USAGE}` }
  return { kind: 'task', task: {
    directory,
    question,
    ...(region === undefined ? {} : { region }),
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
 * 列出 workspace 下已有材料的工单目录，供「找不到目录」时直接抄写。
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
  options: ResolveGroupTaskOptions = {},
): Promise<GroupTaskBinding> {
  if (isAbsolute(requestedDirectory)) throw unavailable('只能填写公共 workspace 下的相对目录')
  const traceId = options.traceId ?? randomUUID()
  const remoteConfig = options.remoteConfig ?? loadRemoteRegionConfig()
  const remoteEnabled = isRemoteRegionEnabledForChat(remoteConfig, options.chatId)

  // 显式指定马来区域：跳过深圳本地，直接探测马来节点（未启用时明确报错）
  if (options.requestedRegion === 'my') {
    if (!remoteEnabled) {
      throw unavailable(`当前群未开启马来节点分析能力（trace_id=${traceId}）`)
    }
    const remote = await resolveRemoteTicketDirectory(requestedDirectory, {
      config: remoteConfig,
      ...(options.chatId === undefined ? {} : { chatId: options.chatId }),
      traceId,
      ...(options.remoteProber === undefined ? {} : { prober: options.remoteProber }),
    })
    if (remote.kind === 'found' && remote.relativeDirectory && remote.absoluteDirectory) {
      recordRemoteRouteHit(remote.relativeDirectory, traceId)
      return {
        relativeDirectory: remote.relativeDirectory,
        absoluteDirectory: remote.absoluteDirectory,
        region: 'my',
        ...(remote.remoteDirectory === undefined ? {} : { remoteDirectory: remote.remoteDirectory }),
        traceId,
      }
    }
    if (remote.kind === 'unavailable') {
      throw unavailable(remote.reason ?? `马来分析节点暂不可用（trace_id=${traceId}）`)
    }
    throw unavailable(`马来节点未找到目录 ${JSON.stringify(requestedDirectory)}（trace_id=${traceId}）`)
  }

  // 默认优先检查深圳本地目录（两地同时存在时默认走深圳）
  let root: string
  try {
    root = await realpath(workspaceRoot)
  } catch {
    throw unavailable(`公共 workspace 不存在：${JSON.stringify(workspaceRoot)}`)
  }
  let target: string | undefined
  try {
    target = await realpath(resolve(root, requestedDirectory))
  } catch (error) {
    const code = errorCode(error)
    if (code === 'EACCES' || code === 'EPERM') {
      throw unavailable(`无权限读取 ${JSON.stringify(requestedDirectory)}`)
    }
    // 深圳未找到且未显式限定深圳：根据工单号/群名特征及探测能力决定是否回落马来节点。
    // 企微 AI Bot WebSocket 消息体通常不带群名，且马来落盘目录本身常不带 G 前缀（如 Q2026122800011）；
    // 因此当配置了轻量 HTTPS 元数据探测（DSH_MY_METADATA_URL）时，禁止按 Q 前缀短路跳过马来探测。
    const inferredRegion = inferTicketRegion(requestedDirectory, options.chatName)
    if (options.requestedRegion !== 'sz' && remoteEnabled) {
      if (inferredRegion === 'sz' && !remoteConfig.metadataUrl) {
        recordRemoteRouteSkipped(requestedDirectory, 'domestic_ticket_prefix', traceId)
      } else {
        const remote = await resolveRemoteTicketDirectory(requestedDirectory, {
          config: remoteConfig,
          ...(options.chatId === undefined ? {} : { chatId: options.chatId }),
          traceId,
          ...(options.remoteProber === undefined ? {} : { prober: options.remoteProber }),
        })
        if (remote.kind === 'found' && remote.relativeDirectory && remote.absoluteDirectory) {
          recordRemoteRouteHit(remote.relativeDirectory, traceId)
          return {
            relativeDirectory: remote.relativeDirectory,
            absoluteDirectory: remote.absoluteDirectory,
            region: 'my',
            ...(remote.remoteDirectory === undefined ? {} : { remoteDirectory: remote.remoteDirectory }),
            traceId,
          }
        }
        if (remote.kind === 'unavailable') {
          // 熔断期间且非明确马来工单时，降级返回本地未找到提示，避免马来故障阻断非马来工单提示
          if (!(remote.circuitOpen && inferredRegion !== 'my')) {
            const detail = remote.reason ?? `马来分析节点暂不可用（trace_id=${traceId}）`
            throw unavailable(
              `深圳本地未找到 ${JSON.stringify(requestedDirectory)}；尝试回落探测失败：${detail}。若为国内工单请确认资料已同步，或加上「区域：深圳」重试`,
            )
          }
        }
      }
    }
    const available = await availableTaskDirectories(root)
    const hint = available.length > 0
      ? `当前有日志资料的工单目录：${available.join('、')}`
      : '当前公共 workspace 下没有工单日志目录，请先完成 HCI 同步或 VDI 上传'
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
  const relativeDirectory = relative(root, target)
  recordLocalRouteHit(relativeDirectory, traceId)
  return {
    relativeDirectory,
    absoluteDirectory: target,
  }
}

/** Standard prompt shown before a group has selected its permanent log directory. */
export function groupTaskRequiredMessage(): string {
  return `当前群尚未绑定日志目录。${TASK_USAGE}`
}
