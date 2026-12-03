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
  for (let index = 0; index < all.length; index += 1) {
    const event = all[index]
    const message = event?.data?.message ?? event?.data
    if (event?.type === 'user/message' && message?.source?.kind === 'user'
      && /(?:^|\n)\s*(?:新问题|新的故障|新诊断问题|重新开始诊断)\s*[:：]/u.test(text(event))) {
      start = index
    }
  }
  return all.slice(start)
}

export function ordinaryVisiblePlanReady(agent: PlanAgent): { required: boolean; ready: boolean } {
  const current = turnEvents(agent)
  const user = current.filter(event => event.type === 'user/message').map(text).join('\n')
  const bindingText = (agent.session?.snapshotEvents?.() ?? agent.session?.events ?? [])
    .filter(event => event.type === 'user/message').map(text).join('\n')
  const boundTask = /\[WeCom log task directory:/u.test(bindingText) || /(?:^|[；;])\s*目录\s*[:：]\s*Q\d+/u.test(bindingText)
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
  return '普通 DSH 诊断必须在任何日志/文件/Workflow 工具调用前，先向用户展示“## 初始排查计划”，其中包含“### 诊断起点”与“### Harness 初步推测”、可能原因、验证目标与区分判据。普通实例不生成或伪造案例候选。计划可与下一次工具调用放在同一条 Assistant 消息中。'
}

export function installOrdinaryPlanGuard(ctx: Context): void {
  ctx.on('agent/created', ({ agent }) => {
    agent.ctx.systemPrompt.section({
      name: 'ordinary:investigation-efficiency',
      order: 190,
      text: '普通 DSH 取证效率：首次读取规则入口后直接定位组件日志，按已确认对象、节点与时间窗口查询；同一批文件合并关键词，一次发现后复用文件清单。对大量任务文件先按文件名筛选，不反复遍历全目录；不要在逐文件循环中启动 date/stat/cut 等进程，优先使用已有工具的一次批处理能力。只为会改变判断的未知追加查询，不为精确计数或历史全景重复扫描。达到工具前台等待上限仅表示转后台，不代表进程已结束；保存 job_id，复用进度与结果，避免重启同一任务。收尾前检查仍在运行的本会话 job，按实际提供的工具收集必要结果或取消无关任务，并核实终态；不能把已返回的工具结果当成 job 完成。关键机制、必要前提及影响处置的竞争解释有据后交付，未覆盖范围明确保留。',
    })
    agent.ctx.systemPrompt.section({
      name: 'ordinary:continuation', order: 195,
      text: '同一诊断问题只输出一次初始排查计划。继续、中断恢复、质疑和补充日志均复用已有计划；新增材料只说明本轮复核重点，局部追问直接回答。只有用户明确以“新问题：”“新的故障：”“新诊断问题：”“重新开始诊断：”开始独立问题才新建计划。检测时间不等于发生时间，部分节点证据不得扩展为全部节点已确认。',
    })
  })
  ctx.tools.guard(exec => ordinaryPlanGuardReason(exec as unknown as { name: string; agent?: PlanAgent }))
}

