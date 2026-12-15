import { caseAgent } from './case-agent.mjs'
import { caseStateContext, investigationSetting, issueContext } from './diagnosis-context.mjs'
import { claimSchema, validateClaims } from './claim-validation.mjs'
import { archiveRead, read, resolveEvidenceRoots, sqliteQuery } from './evidence-tools.mjs'
import { dumpAnalyze, etlAnalyze, evtxAnalyze, packetAnalyze, procmonAnalyze } from './specialized-tools.mjs'

export const name = 'hci-weknora-flow-gate'
export const inject = ['tools']

const ledgers = new WeakMap()
const DEFAULT_TOP_N = 3
const MAX_EVIDENCE_RECORDS = 256
const MAX_EVIDENCE_TEXT_BYTES = 8 * 1024 * 1024
const INVESTIGATION_TOOLS = new Set(['hci_quick_ask', 'hci_reasoning_ask'])
const EVIDENCE_TOOL_NAMES = new Set([
  'mcp__hci_weknora__support_read',
  'mcp__hci_weknora__support_search',
  'mcp__hci_weknora__support_archive_read',
  'mcp__hci_weknora__support_archive_search',
  'mcp__hci_weknora__support_sqlite_query',
  'mcp__hci_weknora__support_packet_analyze',
  'mcp__hci_weknora__support_dump_analyze',
  'mcp__hci_weknora__support_evtx_analyze',
  'mcp__hci_weknora__support_etl_analyze',
  'mcp__hci_weknora__support_procmon_analyze',
])
export function investigationKbSearchEnabled(agent, configuredDefault = true) {
  return investigationSetting(caseAgent(agent), configuredDefault)
}

function list(value) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean))]
}

function topN(value) {
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 20 ? parsed : DEFAULT_TOP_N
}

function sameMembers(left, right) {
  const a = [...left].sort()
  const b = [...right].sort()
  return a.length === b.length && a.every((item, index) => item === b[index])
}

function classifyScope(requested, config) {
  if (requested.length === 0) {
    if (config.caseKnowledgeBaseIds.length > 0 && config.playbookKnowledgeBaseIds.length === 0) return 'case'
    if (config.playbookKnowledgeBaseIds.length > 0 && config.caseKnowledgeBaseIds.length === 0) return 'playbook'
    return undefined
  }
  if (sameMembers(requested, config.caseKnowledgeBaseIds)) return 'case'
  if (sameMembers(requested, config.playbookKnowledgeBaseIds)) return 'playbook'
  return undefined
}

function ledger(agent) {
  const owner = caseAgent(agent)
  const { issueKey } = issueContext(owner)
  let value = ledgers.get(owner)
  if (!value || value.issueKey !== issueKey) {
    const { core, sessionId } = caseStateContext(owner)
    const stored = sessionId ? core?.getDiagnosisState?.(sessionId, issueKey, 'ledger') : undefined
    value = { issueKey, required: new Set(stored?.required), read: new Set(stored?.read), evidence: new Set(stored?.evidence), searches: stored?.searches ?? [] }
    for (const key of ['evidenceRecords', 'documents', 'originalIds', 'originalTitles', 'originalUrls']) value[key] = new Map(stored?.[key])
    value.judgments = stored?.judgments ?? []
    value.evidenceBudgetError = stored?.evidenceBudgetError
    // 恢复也必须经过同一预算边界，保留既有持久化记录供人工复核。
    const restored = value.evidenceRecords
    value.evidenceRecords = new Map()
    value.evidence = new Set()
    for (const [id, record] of restored) rememberEvidence(value, {
      citation_id: id, path: record.path, lines: record.lines.map(text => ({ text })), support_root: record.sourceRoot,
    }, record.tool, record.arguments)
    value.restoreBudgetError = restored.size > value.evidenceRecords.size
    value.mandatory = new Set(stored?.mandatory)
    value.decisions = new Map(stored?.decisions)
    if (!stored) restoreEvents(value, issueContext(owner).events)
    ledgers.set(owner, value)
  }
  return value
}

function saveLedger(agent) {
  const owner = caseAgent(agent)
  const { core, sessionId } = caseStateContext(owner)
  if (!sessionId || !core) return
  const state = ledger(owner)
  // 旧账本超预算时保留持久化原件，不能用部分恢复结果覆盖完整证据。
  if (state.restoreBudgetError) return
  const saved = { searches: state.searches, judgments: state.judgments, evidenceBudgetError: state.evidenceBudgetError }
  for (const key of ['required', 'mandatory', 'decisions', 'read', 'evidence', 'evidenceRecords', 'documents', 'originalIds', 'originalTitles', 'originalUrls']) saved[key] = [...state[key]]
  core.saveDiagnosisState(sessionId, state.issueKey, 'ledger', saved)
}

function durableContext(agent) {
  const owner = caseAgent(agent)
  const sessionId = typeof owner?.id === 'string' ? owner.id : String(owner?.session?.header?.id ?? '')
  const task = owner?.ctx?.get?.('sessionOps')?.sessionTask?.(sessionId)
  return { owner, sessionId, ticketDirectory: task?.directory }
}

function resultJson(result) {
  const value = result?.value
  if (value && typeof value === 'object' && !Array.isArray(value) && !Array.isArray(value.content)) return value
  const blocks = value?.content ?? result?.content ?? []
  const text = Array.isArray(blocks) ? blocks.find(block => block?.type === 'text')?.text : undefined
  if (typeof text !== 'string') return undefined
  try { return JSON.parse(text) } catch { return undefined }
}

function rememberEvidence(state, payload, tool, args) {
  if (typeof payload?.citation_id !== 'string' || typeof payload.path !== 'string' || !Array.isArray(payload.lines)) return
  const lines = payload.lines.map(line => line?.text).filter(line => typeof line === 'string')
  const previous = state.evidenceRecords.get(payload.citation_id)
  const textBytes = record => record.lines.reduce((size, line) => size + Buffer.byteLength(line, 'utf8'), 0)
  const currentBytes = [...state.evidenceRecords.values()].reduce((sum, record) => sum + textBytes(record), 0)
  const nextBytes = currentBytes - (previous ? textBytes(previous) : 0) + textBytes({ lines })
  if ((!previous && state.evidenceRecords.size >= MAX_EVIDENCE_RECORDS) || nextBytes > MAX_EVIDENCE_TEXT_BYTES) {
    state.evidenceBudgetError = `证据账本已达到内存预算（最多 ${MAX_EVIDENCE_RECORDS} 条或 ${MAX_EVIDENCE_TEXT_BYTES} UTF-8 字节），请先收敛当前问题或开始新的诊断问题后再读取更多证据`
    return false
  }
  state.evidence.add(payload.citation_id)
  state.evidenceRecords.set(payload.citation_id, {
    path: payload.path, lines,
    tool, arguments: args, sourceRoot: payload.support_root,
  })
  return true
}

function restoreEvents(state, events) {
  const calls = new Map()
  for (const event of events) {
    if (event.type === 'tool/call') {
      try {
        calls.set(event.data.callId, { name: event.data.name, arguments: typeof event.data.arguments === 'string' ? JSON.parse(event.data.arguments) : event.data.arguments })
      } catch { /* 历史损坏参数不能用于恢复来源，须重新回读。 */ }
    }
    if (event.type !== 'tool/result' || event.data?.message?.isError) continue
    const call = calls.get(event.data?.message?.toolCallId)
    if (!call) continue
    const payload = resultJson({ value: event.data.message })
    if (EVIDENCE_TOOL_NAMES.has(call.name)) {
      rememberEvidence(state, payload, call.name, call.arguments)
    }
    if (call.name === 'hci_kb_search') rememberDocumentLabels(state, payload)
    if (call.name === 'hci_kb_read_document' && payload && call.arguments?.knowledge_id) {
      const id = call.arguments.knowledge_id
      state.read.add(id)
      rememberDocument(state, id, payload.title)
      rememberOriginalCase(state, id, payload)
    }
  }
}

function candidateDocuments(payload, count) {
  if (!payload || !Array.isArray(payload.results)) return []
  const ids = []
  const seen = new Set()
  for (const hit of payload.results) {
    const id = hit?.knowledge_id
    if (typeof id !== 'string' || !id || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
    if (ids.length >= count) break
  }
  return ids
}

function rememberDocument(state, id, title) {
  if (typeof id !== 'string' || id === '' || typeof title !== 'string') return
  const normalized = title.trim()
  if (normalized === '' || normalized === id) return
  state.documents.set(id, normalized)
  const imported = normalized.match(/^((?:HCI[-_])?\d+)\s*\|\s*(.+)$/i)
  if (imported) {
    state.originalIds.set(id, imported[1].replace(/^HCI[-_]/i, ''))
    state.originalTitles.set(id, imported[2].trim())
  }
}

function rememberOriginalCase(state, id, payload) {
  const content = typeof payload?.content === 'string' ? payload.content : ''
  const metadata = payload?.metadata && typeof payload.metadata === 'object' ? payload.metadata : {}
  const sourceId = (typeof metadata.case_id === 'string' || typeof metadata.case_id === 'number'
    ? String(metadata.case_id) : undefined)
    ?? content.match(/(?:^|[；;\n])\s*案例\s*ID\s*[:：]\s*([A-Za-z0-9_-]+)/im)?.[1]
  if (sourceId) state.originalIds.set(id, sourceId)
  const sourceUrl = (typeof metadata.url === 'string' ? metadata.url : undefined)
    ?? (typeof payload?.url === 'string' ? payload.url : undefined)
    ?? content.match(/(?:^|[；;\n])\s*(?:原文链接|来源)\s*[:：]\s*(https?:\/\/[^\s；;]+)/im)?.[1]?.replace(/\\+_/g, '_')
  if (sourceUrl) {
    try {
      const url = new URL(sourceUrl)
      if (url.protocol === 'https:' || url.protocol === 'http:') state.originalUrls.set(id, url.href)
    } catch { /* An invalid source link cannot be cited. */ }
  }
  const heading = content.match(/^#\s+(.+)$/m)?.[1]?.trim()
  if (heading && (payload?.page === undefined || payload.page === 1)) state.originalTitles.set(id, heading)
}

function rememberDocumentLabels(state, payload) {
  for (const hit of payload?.results ?? []) {
    rememberDocument(state, hit?.knowledge_id, hit?.document)
  }
  for (const document of payload?.documents ?? []) {
    rememberDocument(state, document?.knowledge_id, document?.title)
  }
}

function documentCitations(state, ids) {
  return ids.map(id => ({
    knowledge_id: id,
    title: state.originalTitles.get(id) ?? state.documents.get(id) ?? '',
    original_id: state.originalIds.get(id) ?? '',
    original_url: state.originalUrls.get(id) ?? '',
  }))
}

function citationTemplates(documents) {
  // 仅提供已回读、元数据完整的原文引用，避免模型反复猜链接格式。
  return documents.filter(item => item.title && item.original_id && item.original_url).map(item => ({
    original_id: item.original_id,
    markdown: `${item.title}（[原始案例 ID：${item.original_id}](${item.original_url})）`,
  }))
}

const IPV4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g
const ALIAS = /\*\.\*\.\*\.\d{1,3}#IP\d{4,}/g
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function pathInSummary(summary, path) {
  if (summary.includes(path)) return true
  const parts = []
  let cursor = 0
  for (const match of path.matchAll(IPV4)) {
    parts.push(escapeRegex(path.slice(cursor, match.index)))
    const lastOctet = match[0].slice(match[0].lastIndexOf('.') + 1)
    parts.push(`\\*\\.\\*\\.\\*\\.${lastOctet}#IP\\d{4,}`)
    cursor = match.index + match[0].length
  }
  if (cursor === 0) return false
  parts.push(escapeRegex(path.slice(cursor)))
  return new RegExp(parts.join(''), 'u').test(summary)
}

function normalizedSource(text) {
  return text.replace(ALIAS, '<IP>').replace(IPV4, '<IP>')
}

function evidenceExcerptInSummary(summary, record) {
  if (!pathInSummary(summary, record.path)) return false
  const codeBlocks = [...summary.matchAll(/```[^\n]*\n([\s\S]*?)```/gu)].map(match => normalizedSource(match[1]))
  return record.lines.some(line => line.length >= 20
    && codeBlocks.some(block => block.split('\n').includes(normalizedSource(line))))
}

function rememberSearch(agent, result, kind, limits) {
  const count = kind === 'playbook' ? limits.playbookTopN : limits.caseTopN
  const payload = resultJson(result)
  const ids = candidateDocuments(payload, count)
  const state = ledger(agent)
  rememberDocumentLabels(state, payload)
  // 当前搜索替换尚未采用的候选；已回读文档仍留在账本供追问复用。
  state.required = new Set([...state.mandatory, ...ids])
  state.searches.push({ kind, ids })
}

export function validateSummary(agent, summary, rootCauseStatus = 'undetermined', outputKind = 'report') {
  const state = ledger(agent)
  let missing = [...state.required].filter(id => !state.read.has(id))
  const citations = documentCitations(state, [...new Set([...state.required, ...state.read])])
  const caseLinkPattern = /\[原始案例\s*ID\s*[:：]\s*([A-Za-z0-9_-]+)\]\((https?:\/\/[^)\s]+)\)/giu
  const linkedCaseReferences = [...summary.matchAll(caseLinkPattern)]
  const summaryWithoutCaseLinks = summary.replace(caseLinkPattern, '')
  const unlinkedCaseReferences = [...summaryWithoutCaseLinks.matchAll(/(?:原始案例\s*ID|案例\s*(?:ID|号))\s*[:：]?\s*([A-Za-z0-9_-]+)/giu)]
  const citationByOriginalId = new Map(citations.filter(item => item.original_id).map(item => [item.original_id, item]))
  const unverifiedCaseLinks = linkedCaseReferences.filter(match => {
    const citation = citationByOriginalId.get(match[1])
    return !citation || citation.original_url !== match[2]
  })
  const cited = citations.filter(item => (item.title && summary.includes(item.title))
    || (item.original_id && new RegExp(`(?:^|[^A-Za-z0-9_-])${escapeRegex(item.original_id)}(?![A-Za-z0-9_-])`, 'u').test(summary)))
  if (outputKind === 'answer') missing = missing.filter(id => cited.some(item => item.knowledge_id === id))
  const missingOriginalIds = cited.filter(item => item.original_id === '')
  const missingCitations = cited.filter(item => item.original_id
    && !linkedCaseReferences.some(match => match[1] === item.original_id))
  const missingUrls = cited.filter(item => item.original_id && !item.original_url)
  const missingLinks = cited.filter(item => {
    if (!item.original_id || !item.original_url) return false
    // 接受同一契约允许的中英文冒号与空白，不因排版差异要求重写整份报告。
    return !linkedCaseReferences.some(match => match[1] === item.original_id && match[2] === item.original_url)
      || unlinkedCaseReferences.some(match => match[1] === item.original_id)
  })
  const missingTitles = citations.filter(item => item.original_id
    && (linkedCaseReferences.some(match => match[1] === item.original_id)
      || unlinkedCaseReferences.some(match => match[1] === item.original_id))
    && item.title && !summary.includes(item.title))
  const exposedKnowledgeIds = citations.filter(item => summary.includes(item.knowledge_id))
  const errors = []
  if (state.evidenceBudgetError) errors.push(state.evidenceBudgetError)
  if (missing.length) errors.push(`必须通过 hci_kb_read_document 回读这些候选后才能收尾: ${missing.join(', ')}`)
  if (unlinkedCaseReferences.length) errors.push(`报告中的案例 ID 必须使用正文原文链接: ${[...new Set(unlinkedCaseReferences.map(match => match[1]))].join(', ')}`)
  if (unverifiedCaseLinks.length) errors.push(`报告中的案例链接必须先通过 hci_kb_read_document 回读核验: ${[...new Set(unverifiedCaseLinks.map(match => match[1]))].join(', ')}`)
  if (missingOriginalIds.length) errors.push(`这些案例缺少可核验的原始案例 ID，不能用 knowledge_id 代替: ${missingOriginalIds.map(item => item.knowledge_id).join(', ')}`)
  if (missingCitations.length) errors.push(`最终报告必须展示原始案例 ID: ${missingCitations.map(item => item.original_id).join(', ')}`)
  if (missingUrls.length) errors.push(`这些案例回读正文缺少有效原文链接，不能编造链接: ${missingUrls.map(item => item.original_id).join(', ')}`)
  if (missingLinks.length) errors.push(`原始案例 ID 必须链接到回读正文中的原文地址: ${missingLinks.map(item => item.original_id).join(', ')}`)
  if (missingTitles.length) {
    errors.push(`最终报告必须展示案例原名: ${missingTitles.map(item => item.title).join(', ')}`)
  }
  if (exposedKnowledgeIds.length) errors.push('面向用户的报告不得展示 WeKnora knowledge_id')
  if (/<kb\b|knowledge_id\s*[:：]/i.test(summary)) errors.push('面向用户的报告不得展示 WeKnora 内部引用标记')
  const evidenceCited = [...state.evidenceRecords.values()].some(record => evidenceExcerptInSummary(summary, record))
  if (state.evidence.size > 0 && !evidenceCited && (outputKind !== 'answer' || rootCauseStatus !== 'undetermined')) errors.push('最终报告必须包含已读取支持包的日志路径及代码块中的逐行原文摘录')
  if (/\bE:[0-9a-f]{20}:[0-9a-f]{12}:[0-9a-f]{16}:L\d+-\d+\b/u.test(summary)) errors.push('面向用户的报告不得展示 E 哈希引用')
  if (rootCauseStatus !== 'undetermined' && state.evidence.size === 0) {
    errors.push('没有当前支持包 E 证据时，root_cause_status 只能是 undetermined')
  }
  return {
    valid: errors.length === 0,
    errors,
    required: [...state.required],
    read: [...state.read],
    documents: citations,
    evidence: [...state.evidence],
    rootCauseStatus,
    searches: state.searches,
  }
}

export function apply(ctx, config = {}) {
  const caseCore = ctx.root?.get?.('hciCaseCore') ?? ctx.get?.('hciCaseCore')
  const limits = {
    caseTopN: topN(config.caseTopN),
    playbookTopN: topN(config.playbookTopN),
    caseKnowledgeBaseIds: list(config.caseKnowledgeBaseIds),
    playbookKnowledgeBaseIds: list(config.playbookKnowledgeBaseIds),
    investigationKbSearchEnabled: config.investigationKbSearchEnabled !== false,
  }

  ctx.tools.guard(exec => {
    if (INVESTIGATION_TOOLS.has(exec.name)
      && !investigationKbSearchEnabled(exec.agent, limits.investigationKbSearchEnabled)) {
      return '当前机器人消息已关闭排查思路检索；请仅使用当前支持包 E 证据定位问题。当 E 支持根因方向后，仍可使用 hci_kb_search 和 hci_kb_read_document 检索并回读解决方案。'
    }
    if (exec.name !== 'hci_kb_search') return undefined
    if (limits.caseKnowledgeBaseIds.length === 0 && limits.playbookKnowledgeBaseIds.length === 0) {
      return 'Configure an HCI knowledge base before HCI knowledge search'
    }
    const requested = list(exec.arguments?.knowledge_base_ids)
    const kind = classifyScope(requested, limits)
    if (!kind) {
      return 'HCI knowledge search must explicitly select exactly the configured Case KB ids or exactly the configured Playbook KB ids; do not mix both types in one search'
    }
    return undefined
  })

  ctx.on('tools/execute', async (exec, next) => {
    const result = await next()
    if (!exec.agent) return result
    const durable = durableContext(exec.agent)
    try {
      caseCore?.recordTool?.(durable.sessionId, exec.name, exec.arguments, resultJson(result) ?? result, result.isError === true, durable.ticketDirectory)
    } catch { /* Durable operations must not hide the tool result from the active diagnosis. */ }
    if (exec.name === 'hci_kb_search' && !result.isError) {
      const kind = classifyScope(list(exec.arguments?.knowledge_base_ids), limits)
      if (kind) rememberSearch(exec.agent, result, kind, limits)
    }
    if (exec.name === 'hci_kb_read_document' && !result.isError) {
      const id = exec.arguments?.knowledge_id
      if (typeof id === 'string' && id) {
        const state = ledger(exec.agent)
        state.read.add(id)
        const payload = resultJson(result)
        rememberDocument(state, id, payload?.title)
        rememberOriginalCase(state, id, payload)
        try {
          caseCore?.recordKnowledge?.(durable.sessionId, documentCitations(state, [id])[0], durable.ticketDirectory)
        } catch { /* The in-memory gate remains authoritative for the active turn. */ }
      }
    }
    if (EVIDENCE_TOOL_NAMES.has(exec.name) && !result.isError) {
      const payload = resultJson(result)
      const state = ledger(exec.agent)
      if (typeof payload?.citation_id === 'string') {
        if (rememberEvidence(state, payload, exec.name, exec.arguments) === false) {
          saveLedger(exec.agent)
          return { ...result, isError: true, value: { error: 'EVIDENCE_BUDGET_EXCEEDED', message: state.evidenceBudgetError } }
        }
        try { caseCore?.recordEvidence?.(durable.sessionId, payload, durable.ticketDirectory) } catch { /* best effort */ }
      }
    }
    try { saveLedger(exec.agent) } catch (error) {
      ctx.logger?.(name)?.warn('诊断状态持久化失败，重启恢复可能不完整：%s', String(error))
    }
    return result
  })

  ctx.tools.register({
    name: 'hci_evidence_status',
    description: 'Check HCI evidence and KB-read coverage before drafting the final report. Call this before hci_finalize to avoid rewriting a report around missing reads.',
    parameters: { type: 'object', properties: {
      output_kind: { type: 'string', enum: ['report', 'answer'] },
      knowledge_ids: { type: 'array', items: { type: 'string' }, description: 'For a focused answer, only check knowledge documents used by this answer.' },
      candidate_decisions: { type: 'array', items: {
        type: 'object', additionalProperties: false,
        properties: { knowledge_id: { type: 'string' }, disposition: { type: 'string', enum: ['adopt', 'exclude', 'irrelevant'] }, reason: { type: 'string', minLength: 1 } },
        required: ['knowledge_id', 'disposition', 'reason'],
      } },
    }, additionalProperties: false },
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      const state = ledger(exec.agent)
      for (const decision of args.candidate_decisions ?? []) {
        if ((!state.required.has(decision.knowledge_id) && !state.documents.has(decision.knowledge_id)) || !decision.reason?.trim()) continue
        // 采用项与关键排除项仍需回读；仅无关候选可以有理由地解除义务。
        state.decisions.set(decision.knowledge_id, decision)
        if (decision.disposition === 'irrelevant') {
          if (!state.mandatory.has(decision.knowledge_id)) state.required.delete(decision.knowledge_id)
        } else {
          state.mandatory.add(decision.knowledge_id)
          state.required.add(decision.knowledge_id)
        }
      }
      saveLedger(exec.agent)
      const required = args.output_kind === 'answer' ? list(args.knowledge_ids) : [...state.required]
      const documents = documentCitations(state, [...new Set([...required, ...state.read])])
      const missing = required.filter(id => !state.read.has(id))
      const citationMissing = documents.filter(item => required.includes(item.knowledge_id) && (!item.title || !item.original_id || !item.original_url))
      return {
        ready: !state.evidenceBudgetError && missing.length === 0 && citationMissing.length === 0,
        required,
        read: [...state.read],
        missing,
        citation_missing: citationMissing,
        documents,
        citation_templates: citationTemplates(documents),
        instruction: '先补齐 missing/citation_missing，再使用 citation_templates 原样引用；只列入与判断有关的案例，重复提及案例 ID 时也使用同一链接。报告先完成一次检查，再提交 hci_finalize。',
        evidence: [...state.evidence],
        evidence_records: [...state.evidenceRecords].map(([id, record]) => ({ citation_id: id, path: record.path })),
        // 工具返回值必须是无损 JSON；没有预算错误时显式返回 null，不能把 undefined 交给运行时。
        evidence_budget_error: state.evidenceBudgetError ?? null,
        judgments: state.judgments,
        candidate_decisions: [...state.decisions.values()],
        issue: issueContext(caseAgent(exec.agent)).issueKey,
      }
    },
  })

  ctx.tools.register({
    name: 'hci_finalize',
    description: 'Validate the complete HCI report before final output. Cited cases must show their original title and a linked original case ID. Current support-package evidence must show its file path and verbatim log text without E hashes or source line-number prefixes.'
      + (caseCore?.dispatchRepair ? ' 企微群绑定工单后，使用人员明确回复「确认返修」即可登记 Windows DSH 返修。诊断报告可以说明依据，但不要代替使用人员确认或宣称已经执行。' : ''),
    parameters: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'The complete final Markdown report.' },
        root_cause_status: {
          type: 'string',
          enum: ['confirmed', 'probable', 'undetermined', 'multiple'],
          description: 'Evidence-qualified conclusion status. Without current E evidence this must be undetermined.',
        },
        output_kind: { type: 'string', enum: ['report', 'answer'], description: 'Use answer for a focused follow-up; this still validates evidence but does not publish a full report revision.' },
        claims: { ...claimSchema, description: 'List the principal judgments, scoped objects and actual evidence ids. Required for confirmed/probable/multiple conclusions; detection time is not occurrence time. Do not infer all-node power loss from partial-node restart evidence.' },
      },
      required: ['summary', 'root_cause_status'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      const summary = String(args.summary ?? '')
      const result = validateSummary(exec.agent, summary, String(args.root_cause_status ?? ''), args.output_kind)
      const durable = durableContext(exec.agent)
      const directory = durable.owner?.session?.header?.wecomTaskDirectory ?? durable.ticketDirectory
      const state = ledger(exec.agent)
      const claims = args.claims ?? []
      if (args.root_cause_status !== 'undetermined' && claims.length === 0) result.errors.push('有确定程度的判断必须提交 claims，逐条关联对象与已回读证据')
      result.errors.push(...validateClaims(claims, state.evidenceRecords, summary))
      for (const claim of claims) {
        if (claim.status !== 'undetermined' && !(claim.evidence_ids ?? []).some(id => {
          const record = state.evidenceRecords.get(id)
          return record && evidenceExcerptInSummary(summary, record)
        })) result.errors.push(`判断“${claim.statement}”缺少本项支持证据的路径与原文，不能用其他判断的摘录替代`)
      }
      // 当前授权绑定重新解析，不能按历史记录中的根目录跨案件读取。
      const selectedIds = new Set(claims.flatMap(claim => [...(claim.evidence_ids ?? []), ...(claim.counter_evidence_ids ?? [])]))
      for (const id of selectedIds) {
        const record = state.evidenceRecords.get(id)
        if (!record?.sourceRoot) continue
        try {
          const roots = await resolveEvidenceRoots(exec.agent, config)
          const reader = record.tool.endsWith('support_archive_read') ? archiveRead
            : record.tool.endsWith('support_sqlite_query') ? sqliteQuery
              : record.tool.endsWith('support_packet_analyze') ? (roots, args) => packetAnalyze(roots, args, config)
                : record.tool.endsWith('support_dump_analyze') ? (roots, args) => dumpAnalyze(roots, args, config)
                  : record.tool.endsWith('support_evtx_analyze') ? (roots, args) => evtxAnalyze(roots, args, config)
                    : record.tool.endsWith('support_etl_analyze') ? (roots, args) => etlAnalyze(roots, args, config)
                      : record.tool.endsWith('support_procmon_analyze') ? (roots, args) => procmonAnalyze(roots, args, config)
                        : read
          const current = await reader(roots, record.arguments)
          if (current.citation_id !== id) result.errors.push(`证据 ${id} 来源已变化，请回读并修订受影响判断`)
        } catch (error) { result.errors.push(`证据 ${id} 当前无法核验：${String(error)}`) }
      }
      result.valid = result.errors.length === 0
      result.claims = claims
      result.issue_key = state.issueKey
      if (!result.valid) {
        return { validated: false, ...result, citation_templates: citationTemplates(result.documents), instruction: '一次性修复 errors；案例引用使用 citation_templates 原样替换，包括重复提及处。保留已经核验的正文，只改错误段落；缺少回读时先调用 hci_evidence_status 补齐，再提交 hci_finalize。' }
      }
      let published
      state.judgments = claims
      saveLedger(exec.agent)
      if (args.output_kind === 'answer') return { validated: true, ...result, instruction: '局部答复校验通过，直接输出 summary，不重复完整报告。' }
      try {
        published = caseCore?.publishReport?.(durable.sessionId, summary, String(args.root_cause_status ?? ''), result, durable.ticketDirectory)
      } catch (error) {
        return { validated: false, ...result, publication_error: String(error), instruction: '证据校验通过但报告保存失败；保留正文，重试保存，不要重新调查或声称报告已发布。' }
      }
      return { validated: true, ...result, ...(published ?? {}), instruction: '门禁通过，可以输出与 summary 完全一致的报告。' }
    },
  })
}
