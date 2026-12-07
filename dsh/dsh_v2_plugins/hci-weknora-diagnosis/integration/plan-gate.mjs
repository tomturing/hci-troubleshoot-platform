import { caseStateContext, investigationSetting, issueContext, isHuman, messageText } from './diagnosis-context.mjs'

const PRE_PLAN_LIMITS = new Map([
  ['hci_kb_list_knowledge_bases', 1],
  ['hci_quick_ask', 1],
  ['mcp__hci_weknora__support_inventory', 3],
  ['mcp__hci_weknora__rule_inventory', 1],
  ['mcp__hci_weknora__rule_read', 3],
  ['mcp__hci_weknora__rule_asset_inventory', 1],
  ['mcp__hci_weknora__rule_asset_read', 3],
])

const PROTECTED_TOOLS = new Set([
  'workflow',
  'hci_windows_consult',
  'hci_reasoning_ask',
  'hci_kb_search',
  'hci_kb_read_document',
  'hci_kb_find_document',
  'hci_evidence_status',
  'hci_finalize',
  'mcp__hci_weknora__support_search',
  'mcp__hci_weknora__support_read',
  'mcp__hci_weknora__support_archive_inventory',
  'mcp__hci_weknora__support_archive_search',
  'mcp__hci_weknora__support_archive_read',
  'mcp__hci_weknora__support_sqlite_schema',
  'mcp__hci_weknora__support_sqlite_query',
])

export function visiblePlanState(agent, configuredDefault = true) {
  const context = issueContext(agent)
  const weknora = investigationSetting(agent, configuredDefault)
  const { core, sessionId } = caseStateContext(agent)
  let ready = core?.getDiagnosisState?.(sessionId, context.issueKey, 'plan')?.ready === true
  const required = context.diagnosis || ready
  if (ready) return { required, weknora, ready, issueKey: context.issueKey, mode: context.mode }
  let enabled = configuredDefault
  for (const event of context.events) {
    if (isHuman(event)) enabled = investigationSetting({ session: { events: [event] } }, configuredDefault)
    if (event.type !== 'assistant/message') continue
    const text = messageText(event)
    // 计划按单条可见消息确认，不把多轮不相关标题拼成一份计划。
    if (/##\s*(?:初始排查计划|排查计划|诊断起点)/u.test(text) && /诊断起点/u.test(text)
      && /云小服\s*(?:初步)?推测/iu.test(text) && /可能原因/u.test(text) && /验证目标/u.test(text)
      && (!enabled || /案例候选|案例检索.*(?:失败|不可用|无命中)/u.test(text))) ready = true
  }
  if (ready && sessionId) core?.saveDiagnosisState?.(sessionId, context.issueKey, 'plan', { ready: true })
  return { required, weknora, ready: !required || ready, issueKey: context.issueKey, mode: context.mode }
}

export function createPlanGate(configuredDefault = true) {
  const counts = new WeakMap()
  return exec => {
    const header = exec.agent?.session?.header
    if (header?.origin === 'subagent' || (header?.delegationDepth ?? 0) > 0) return undefined
    const state = visiblePlanState(exec.agent, configuredDefault)
    if (!state.required || state.ready) return undefined

    const limit = PRE_PLAN_LIMITS.get(exec.name)
    if (limit !== undefined) {
      let counter = counts.get(exec.agent)
      const { core, sessionId } = caseStateContext(exec.agent)
      if (counter?.issueKey !== state.issueKey) {
        const stored = sessionId ? core?.getDiagnosisState?.(sessionId, state.issueKey, 'preflight') : undefined
        counter = { issueKey: state.issueKey, tools: new Map(stored?.tools) }
      }
      const current = counter.tools
      const used = current.get(exec.name) ?? 0
      if (used < limit) {
        current.set(exec.name, used + 1)
        counts.set(exec.agent, counter)
        if (sessionId) core?.saveDiagnosisState?.(sessionId, state.issueKey, 'preflight', { tools: [...current] })
        return undefined
      }
    }
    if (!PROTECTED_TOOLS.has(exec.name) && limit === undefined) return undefined

    const caseRequirement = state.weknora
      ? '新问题默认先做一次 hci_quick_ask，再展示“### 案例候选”；已调用或检索失败时复用结果或注明限制，不要重试已耗尽的预检额度。'
      : '本轮已关闭 WeKnora 排查思路检索，计划中注明该状态即可。'
    return `正式取证前必须先向用户展示“## 初始排查计划”，包含“### 诊断起点”与“### 云小服 初步推测”、可能原因、验证目标与区分判据。${caseRequirement}计划可与下一次工具调用放在同一条 Assistant 消息中。`
  }
}

