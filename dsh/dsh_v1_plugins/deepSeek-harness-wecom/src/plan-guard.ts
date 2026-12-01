import type { Context } from '@deepseek-ai/cordis'

const DIAGNOSIS_REQUEST = /(?:查原因|排查|诊断|根因|故障|失败|异常|报错|无响应|卡顿|离线|拒绝连接)/u
const PROTECTED_TOOLS = new Set(['bash', 'pwsh', 'read', 'glob', 'grep', 'workflow', 'subagent', 'subagent_fork'])

interface PlanEvent {
  type?: string
  data?: {
    source?: { kind?: string }
    content?: Array<{ type?: string; text?: string }>
    message?: { source?: { kind?: string }; content?: Array<{ type?: string; text?: string }> }
  }
}

interface PlanAgent {
  session?: {
    header?: { origin?: string; delegationDepth?: number }
    snapshotEvents?: () => readonly PlanEvent[]
    events?: readonly PlanEvent[]
  }
}

function text(event: PlanEvent): string {
  const message = event.data?.message ?? event.data
  return (message?.content ?? []).filter(block => block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text as string).join('\n')
}

function turnEvents(agent: PlanAgent): readonly PlanEvent[] {
  const all = agent.session?.snapshotEvents?.() ?? agent.session?.events ?? []
  let start = 0
  for (let index = all.length - 1; index >= 0; index -= 1) {
    const event = all[index]
    const message = event?.data?.message ?? event?.data
    if (event?.type === 'user/message' && message?.source?.kind === 'user') {
      start = index
      break
    }
  }
  return all.slice(start)
}

export function ordinaryVisiblePlanReady(agent: PlanAgent): { required: boolean; ready: boolean } {
  const current = turnEvents(agent)
  const user = current.filter(event => event.type === 'user/message').map(text).join('\n')
  const boundTask = /\[WeCom log task directory:/u.test(user) || /(?:^|[；;])\s*目录\s*[:：]\s*Q\d+/u.test(user)
  const required = boundTask && DIAGNOSIS_REQUEST.test(user)
  const assistant = current.filter(event => event.type === 'assistant/message').map(text).join('\n')
  const ready = !required || (/##\s*初始排查计划/u.test(assistant)
    && /诊断起点/u.test(assistant)
    && /Harness\s*(?:初步)?推测/iu.test(assistant)
    && /可能原因/u.test(assistant)
    && /验证目标/u.test(assistant))
  return { required, ready }
}

export function ordinaryPlanGuardReason(exec: { name: string; agent?: PlanAgent }): string | undefined {
  const header = exec.agent?.session?.header
  if (header?.origin === 'subagent' || (header?.delegationDepth ?? 0) > 0) return undefined
  const state = ordinaryVisiblePlanReady(exec.agent ?? {})
  if (!state.required || state.ready || !PROTECTED_TOOLS.has(exec.name)) return undefined
  return '普通 DSH 诊断必须在任何日志/文件/Workflow 工具调用前，先向用户展示“## 初始排查计划”，其中包含“### 诊断起点”与“### Harness 初步推测”、可能原因、验证目标与区分判据。普通实例不生成或伪造 WeKnora 案例候选。计划可与下一次工具调用放在同一条 Assistant 消息中。'
}

export function installOrdinaryPlanGuard(ctx: Context): void {
  ctx.tools.guard(exec => ordinaryPlanGuardReason(exec as unknown as { name: string; agent?: PlanAgent }))
}

