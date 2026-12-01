import { createPlanGate } from './plan-gate.mjs'

export const name = 'hci-weknora-agent-guard'
export const inject = ['tools', 'systemPrompt']

export const TOOL_NAMES = [
  'hci_kb_list_knowledge_bases',
  'hci_kb_search',
  'hci_kb_read_document',
  'hci_kb_find_document',
  'hci_quick_ask',
  'hci_reasoning_ask',
  'mcp__hci_weknora__support_inventory',
  'mcp__hci_weknora__support_read',
  'mcp__hci_weknora__support_search',
  'mcp__hci_weknora__support_archive_inventory',
  'mcp__hci_weknora__support_archive_search',
  'mcp__hci_weknora__support_archive_read',
  'mcp__hci_weknora__support_sqlite_schema',
  'mcp__hci_weknora__support_sqlite_query',
  'mcp__hci_weknora__rule_inventory',
  'mcp__hci_weknora__rule_read',
  'hci_evidence_status',
]

const FORBIDDEN = new Set(['subagent', 'subagent_fork'])
const UNSCOPED = new Set(['bash', 'pwsh', 'read', 'write', 'edit', 'glob', 'grep'])
const CHILD_TOOLS = new Set([...TOOL_NAMES.filter(name => name !== 'hci_evidence_status'), 'structured_output'])

export function apply(ctx) {
  ctx.on('agent/created', ({ agent }) => {
    agent.ctx.systemPrompt.section({
      name: 'tool:workflow',
      order: agent.ctx.systemPrompt.getSectionOrder('TOOL_WORKFLOW'),
      text: '诊断任务正式取证前必须先给用户展示“## 初始排查计划”，包含“### 诊断起点”与“### Harness 初步推测”。默认开启 WeKnora 排查思路检索：计划前最多做一次 hci_quick_ask 和少量 support_inventory/rule_read；计划必须分别列出“### Harness 初步推测”和“### WeKnora 案例候选”，并给出验证目标与区分判据。明确关闭 WeKnora 时只列 Harness 推测并注明关闭。计划可与下一次工具调用放在同一条 Assistant 消息中。独立只读取证有明确并行收益时才使用 workflow，最多三个直接子 Agent，等待并核对全部结果后再收尾。',
    })
  })
  if (typeof ctx.tools.presentAs === 'function') ctx.tools.presentAs('native')
  const inherited = ctx.tools.schemas().map(tool => tool.name)
  const denied = inherited.filter(name => FORBIDDEN.has(name) || UNSCOPED.has(name))
  if (denied.length) ctx.tools.restrict({ deny: denied })
  ctx.tools.guard(exec => {
    if (FORBIDDEN.has(exec.name)) {
      return 'HCI diagnosis delegates only through the bounded workflow tool'
    }
    const header = exec.agent?.session?.header
    if (header?.origin === 'subagent' || (header?.delegationDepth ?? 0) > 0) {
      if (header?.origin !== 'subagent' || header?.delegationDepth !== 1 || !header?.parentSession) {
        return 'HCI diagnosis only permits direct workflow children of the root agent'
      }
      if (!CHILD_TOOLS.has(exec.name)) {
        return 'HCI workflow children may only use task-bound read-only evidence and knowledge tools'
      }
    }
    if (UNSCOPED.has(exec.name)) {
      return 'HCI diagnosis must use the task-bound support tools; unscoped shell and filesystem tools are disabled'
    }
    return undefined
  })
  ctx.tools.guard(createPlanGate(true))
}
