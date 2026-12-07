// 消息轮次只影响本轮开关；诊断问题边界必须由用户明确声明，不能凭故障关键词重置。
const NEW_ISSUE = /(?:^|\n)\s*(?:新问题|新的故障|新诊断问题|重新开始诊断)\s*[:：]/u
export const DIAGNOSIS_REQUEST = /(?:查原因|排查|诊断|根因|故障|失败|异常|报错|无响应|卡顿|离线|拒绝连接)/u
const SEARCH_SETTING = /(?:^|[\r\n；;])\s*(?:[-*]\s*)?weknora排查思路是否检索\s*[:：]\s*(开启|关闭|true|false|yes|no|on|off|是|否|开|关|1|0)(?=\s*(?:$|[\r\n；;]))/giu

export const eventMessage = event => event?.data?.message ?? event?.data
export const messageText = event => (eventMessage(event)?.content ?? [])
  .filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n')
export const sessionEvents = agent => agent?.session?.snapshotEvents?.() ?? agent?.session?.events ?? []
export const isHuman = event => event?.type === 'user/message'
  && (eventMessage(event)?.source ?? event?.data?.source)?.kind === 'user'

export function issueContext(agent) {
  const all = sessionEvents(agent)
  const groupSessionId = String(agent?.id ?? agent?.session?.header?.id ?? '')
  const groupBound = /^wecom-v2-group-[a-f0-9]{32}(?:-n[1-9][0-9]*)?$/u.test(groupSessionId)
  let start = 0
  for (let index = 0; index < all.length; index += 1) {
    if (!groupBound && isHuman(all[index]) && NEW_ISSUE.test(messageText(all[index]))) start = index
  }
  const events = all.slice(start)
  const humans = events.filter(isHuman)
  const first = humans[0]
  const latest = humans.at(-1)
  const text = messageText(latest)
  const { core, sessionId } = caseStateContext(agent)
  const previous = sessionId ? core?.getDiagnosisState?.(sessionId, 'session', 'active_issue') : undefined
  const explicit = !groupBound && first && NEW_ISSUE.test(messageText(first))
  const issueKey = groupBound ? 'initial'
    : explicit ? String(eventMessage(first)?.id ?? first?.seq ?? `message-${start}`) : previous?.issueKey ?? 'initial'
  if (sessionId && explicit && previous?.issueKey !== issueKey) core?.saveDiagnosisState?.(sessionId, 'session', 'active_issue', { issueKey })
  const mode = humans.length <= 1 ? 'initial'
    : /^(?:@\S+\s+)?(?:继续|接着|恢复)(?:[。！!\s]|$)/u.test(text.replace(/^\[WeCom[^\n]*\]\n/gu, '')) ? 'resume'
      : /(?:日志.*(?:齐|上传|补充)|新增.*(?:日志|材料)|重新.*排查|全面.*排查)/u.test(text) ? 'material_update'
        : /(?:是不是|是否.*搞错|怎么判断|有没有可能|不对|质疑|确认下)/u.test(text) ? 'review' : 'followup'
  return { events, issueKey, mode, text, groupBound,
    diagnosis: humans.some(event => DIAGNOSIS_REQUEST.test(messageText(event))) }
}

export function investigationSetting(agent, configuredDefault = true) {
  const latest = sessionEvents(agent).filter(isHuman).at(-1)
  let override
  for (const match of messageText(latest).matchAll(SEARCH_SETTING)) {
    override = !['false', 'no', 'off', '否', '关', '关闭', '0'].includes(match[1].toLowerCase())
  }
  return override ?? configuredDefault
}

export function caseStateContext(agent) {
  const sessionId = String(agent?.id ?? agent?.session?.header?.id ?? '')
  const core = agent?.ctx?.root?.get?.('hciCaseCore') ?? agent?.ctx?.get?.('hciCaseCore')
  return { sessionId, core }
}
