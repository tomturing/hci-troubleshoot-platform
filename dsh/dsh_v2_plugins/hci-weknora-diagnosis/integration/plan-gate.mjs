const DIAGNOSIS_REQUEST = /(?:查原因|排查|诊断|根因|故障|失败|异常|报错|无响应|卡顿|离线|拒绝连接)/u
const SEARCH_SETTING = /(?:^|[\r\n；;])\s*weknora排查思路是否检索\s*[:：]\s*(开启|关闭|true|false|yes|no|on|off|是|否|开|关|1|0)(?=\s*(?:$|[\r\n；;]))/giu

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

function messageText(event) {
  const message = event?.data?.message ?? event?.data
  const content = Array.isArray(message?.content) ? message.content : []
  return content
    .filter(block => block?.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
}

function events(agent) {
  const session = agent?.session
  return typeof session?.snapshotEvents === 'function'
    ? session.snapshotEvents()
    : Array.isArray(session?.events) ? session.events : []
}

function currentTurn(eventsList) {
  let start = 0
  for (let index = eventsList.length - 1; index >= 0; index -= 1) {
    const event = eventsList[index]
    if (event?.type !== 'user/message') continue
    const message = event.data?.message ?? event.data
    if (message?.source?.kind !== 'user') continue
    start = index
    break
  }
  return eventsList.slice(start)
}

function weKnoraEnabled(turnEvents, configuredDefault = true) {
  const userText = turnEvents
    .filter(event => event?.type === 'user/message' && (event.data?.message ?? event.data)?.source?.kind === 'user')
    .map(messageText).join('\n')
  let override
  for (const match of userText.matchAll(SEARCH_SETTING)) {
    override = !['false', 'no', 'off', '否', '关', '关闭', '0'].includes(match[1].toLowerCase())
  }
  return override ?? configuredDefault
}

export function visiblePlanState(agent, configuredDefault = true) {
  const turnEvents = currentTurn(events(agent))
  const userText = turnEvents
    .filter(event => event?.type === 'user/message' && (event.data?.message ?? event.data)?.source?.kind === 'user')
    .map(messageText).join('\n')
  const required = DIAGNOSIS_REQUEST.test(userText)
  const weknora = weKnoraEnabled(turnEvents, configuredDefault)
  const assistantText = turnEvents.filter(event => event?.type === 'assistant/message').map(messageText).join('\n')
  const common = /##\s*初始排查计划/u.test(assistantText)
    && /诊断起点/u.test(assistantText)
    && /Harness\s*(?:初步)?推测/iu.test(assistantText)
    && /可能原因/u.test(assistantText)
    && /验证目标/u.test(assistantText)
  const caseCandidates = !weknora || /案例候选/u.test(assistantText)
  return { required, weknora, ready: !required || (common && caseCandidates) }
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
      const current = counts.get(exec.agent) ?? new Map()
      const used = current.get(exec.name) ?? 0
      if (used < limit) {
        current.set(exec.name, used + 1)
        counts.set(exec.agent, current)
        return undefined
      }
    }
    if (!PROTECTED_TOOLS.has(exec.name) && limit === undefined) return undefined

    const caseRequirement = state.weknora
      ? '还必须先调用一次 hci_quick_ask，并在计划中展示“### 案例候选”。'
      : '本轮已关闭 WeKnora 排查思路检索，计划中注明该状态即可。'
    return `正式取证前必须先向用户展示“## 初始排查计划”，包含“### 诊断起点”与“### Harness 初步推测”、可能原因、验证目标与区分判据。${caseRequirement}计划可与下一次工具调用放在同一条 Assistant 消息中。`
  }
}

