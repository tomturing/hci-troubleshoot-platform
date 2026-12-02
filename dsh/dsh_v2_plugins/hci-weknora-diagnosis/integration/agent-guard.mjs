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
  'mcp__hci_weknora__rule_asset_inventory',
  'mcp__hci_weknora__rule_asset_read',
  'hci_evidence_status',
]

const FORBIDDEN = new Set(['subagent', 'subagent_fork'])
const UNSCOPED = new Set(['bash', 'pwsh', 'read', 'write', 'edit', 'glob', 'grep'])
const CHILD_TOOLS = new Set([...TOOL_NAMES.filter(name => name !== 'hci_evidence_status'), 'structured_output'])

export function apply(ctx) {
  ctx.on('agent/created', ({ agent }) => {
    agent.ctx.systemPrompt.section({
      name: 'hci:investigation-efficiency',
      order: agent.ctx.systemPrompt.getSectionOrder('TOOL_WORKFLOW'),
      text: '取证效率：同一材料批次复用 inventory 文件清单，材料更新才 refresh。先按组件/节点/文件 pattern 缩小范围；同一批文件的多个字面关键词合并到 support_search.queries，并明确 any/all。已有命中只回读必要上下文，不为精确总数重复全扫。独立检查只有净收益明确才按现有 workflow 限额并行；有依赖的先完成前置检查。覆盖不足保持 partial，不因预算到时推定排除。关键机制、必要前提及影响处置的竞争解释已核对后收口，不扩大旁路调查。报告前调用 hci_evidence_status，一次补齐缺失项，使用 citation_templates 的原名和链接，避免重复生成全文修正引用。',
    })
    agent.ctx.systemPrompt.section({
      name: 'tool:workflow',
      order: agent.ctx.systemPrompt.getSectionOrder('TOOL_WORKFLOW'),
      text: '诊断任务正式取证前必须先给用户展示“## 初始排查计划”，包含“### 诊断起点”与“### Harness 初步推测”。默认开启 WeKnora 排查思路检索：计划前最多做一次 hci_quick_ask 和少量 support_inventory/rule_read/rule_asset_read；计划必须分别列出“### Harness 初步推测”和“### 案例候选”，并给出验证目标与区分判据。明确关闭 WeKnora 时只列 Harness 推测并注明关闭。计划可与下一次工具调用放在同一条 Assistant 消息中。独立只读取证有明确并行收益时才使用 workflow，最多三个直接子 Agent，等待并核对全部结果后再收尾。',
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
