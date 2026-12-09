import { createHash } from 'node:crypto'
import type { BaseMessage } from '@wecom/aibot-node-sdk'

/** Deterministic, non-identifying DSH session id for one WeCom conversation. */
export function sessionIdFor(
  accountId: string,
  message: Pick<BaseMessage, 'chattype' | 'chatid' | 'from'>,
): string {
  const scope = message.chattype === 'group' ? 'group' : 'single'
  const peer = scope === 'group' ? message.chatid : message.from.userid
  if (peer === undefined || peer.length === 0) throw new Error(`WeCom ${scope} message has no peer identifier`)
  const digest = createHash('sha256').update(`${accountId}\0${scope}\0${peer}`).digest('hex').slice(0, 32)
  return `wecom-v2-${scope}-${digest}`
}

/** Target id accepted by WeCom proactive-send APIs. */
export function chatTarget(message: Pick<BaseMessage, 'chattype' | 'chatid' | 'from'>): string {
  const target = message.chattype === 'group' ? message.chatid : message.from.userid
  if (target === undefined || target.length === 0) throw new Error('WeCom message has no outbound chat target')
  return target
}

/**
 * 企微对外消息只展示业务名称，不暴露内部检索产品名（WeKnora）、运行时名（Harness）和模型品牌（DeepSeek）。
 * 模型可能把系统提示里的产品名带进计划正文，必须在发送边界兜底，不能只靠提示词约束。
 */
export function sanitizeWeComText(text: string): string {
  return text
    .replace(/[（(][ \t\u3000]*(?:harness|weknora)[ \t\u3000]*[）)]/giu, '')
    .replace(/(?:harness|weknora)[ \t\u3000]*(排查思路检索|初步推测)/giu, (_match, word: string) =>
      word === '初步推测' ? '云小服 初步推测' : '排查思路检索')
    .replace(/deepseek[ \t\u3000-]*harness/giu, '平台')
    .replace(/[ \t\u3000]*weknora[ \t\u3000]*/giu, '')
    .replace(/[ \t\u3000]*deepseek[ \t\u3000]*/giu, '平台')
    .replace(/[ \t\u3000]*harness[ \t\u3000]*/giu, '平台')
}

/** Bound UTF-8 text to a WeCom byte limit without splitting a code point. */
export function truncateUtf8(text: string, maxBytes: number, suffix = '\n\n[回复已截断]'): string {
  const normalized = text.trim()
  if (Buffer.byteLength(normalized) <= maxBytes) return normalized
  const suffixBytes = Buffer.byteLength(suffix)
  const available = Math.max(0, maxBytes - suffixBytes)
  let result = ''
  let bytes = 0
  for (const codePoint of normalized) {
    const size = Buffer.byteLength(codePoint)
    if (bytes + size > available) break
    result += codePoint
    bytes += size
  }
  return result + (suffixBytes <= maxBytes ? suffix : '')
}

/** Promise timeout with a stable, caller-facing label. */
export async function withTimeout<T>(task: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      task,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** Bounded insertion-ordered duplicate detector. */
export class SeenMessageIds {
  private readonly ids = new Set<string>()

  constructor(private readonly limit: number) {}

  /** Return true for a duplicate; record a new id otherwise. */
  hasOrAdd(id: string): boolean {
    if (this.ids.has(id)) return true
    this.ids.add(id)
    while (this.ids.size > this.limit) {
      const oldest = this.ids.values().next().value as string | undefined
      if (oldest === undefined) break
      this.ids.delete(oldest)
    }
    return false
  }
}
