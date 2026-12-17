import { accuracyText, REVIEW_TEXT_FIELDS, REVIEW_ACCURACY_FIELDS, type SessionReview } from '../operations.js'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ConversationPane } from './conversation-pane.js'

// 存量记录的 directory 可能是登记时的原始路径（如 /data/tickets/Q2026…）；台账与弹窗统一展示工单号。
function ticketIdOf(directory: string | undefined): string | undefined {
  if (directory === undefined) return undefined
  const index = Math.max(directory.lastIndexOf('/'), directory.lastIndexOf('\\'))
  return index >= 0 ? directory.slice(index + 1) : directory
}

interface RecordRow extends SessionReview {
  sessionId: string; createdAt: number; updatedAt: number
  sessionType: 'log_analysis' | 'repair'
  status: 'active' | 'completed' | 'cancelled' | 'error'
  registrationStatus: 'pending' | 'registered' | 'invalid'
  responsiblePerson?: string; responsibleGroup?: string; productLine?: string; problemStatus?: string; handlingDurationRange?: string; hardwareAssistance?: string; researchEscalation?: string; repair?: string; repairGroupId?: string; repairRemoteSessionId?: string; repairTimeline?: Array<{ direction: 'inbound' | 'outbound' | 'system'; text: string; at: number; actor?: string; requestId?: string; eventId?: string; deliveryStatus?: string; attempts?: number }>; directory?: string; problemDescription?: string; firstWecomSenderId?: string
  firstResponseAt?: number; completedAt?: number; lastError?: string
  rulePackage?: string
  ticketStatus: 'new' | 'analyzing' | 'waiting-material' | 'waiting-validation' | 'resolved' | 'closed-unresolved'
  operationalQuality?: 'usable' | 'partial' | 'unusable'
  issueLabels: string[]; nextAction?: string
  feedbacks: Array<{ id?: string; rating: 'accurate' | 'inaccurate' | 'cancelled' | 'unknown'; content?: string; reasons: string[]; userId?: string; createdAt: number }>
  turns: number; userMessages: number; assistantMessages: number; toolCalls: number; toolErrors: number; totalDurationMs?: number
}
interface Analytics {
  teams: Array<{ name: string; sessions: number; active: number; completed: number; errors: number; completionRate: number; averageDurationMs: number }>
  trend: Array<{ date: string; created: number; completed: number }>
  efficiencyTrend: Array<{ date: string; sessions: number; completed: number; averageFirstResponseMs: number; averageDurationMs: number; completionRate: number }>
  efficiency: { averageFirstResponseMs: number; averageDurationMs: number; completionRate: number; registeredRate: number }
  feedback: { total: number; accurate: number; inaccurate: number; cancelled: number; accuracyRate: number }
  labelCounts: Array<{ key: string; count: number }>
}
interface QueryResponse {
  generatedAt: number; total: number; records: RecordRow[]
  summary: { total: number; active: number; completed: number; cancelled: number; errors: number; invalidRegistration: number; averageDurationMs: number }
  analytics: Analytics
}
interface RulePackageSummary { packageId: string; version: string; description?: string; createdAt: number; source: string; default: boolean; path: string }
interface IssueLabelDefinition { key: string; name: string; category: string; description: string; action: string }
interface HciCaseRow { session_id: string; ticket_directory?: string; created_at: number; updated_at: number; run_status?: string; report_id?: string }

const colors = { ink: '#172033', muted: '#738096', line: '#e7ebf2', blue: '#3767e8', green: '#159871', amber: '#b87916', red: '#cf4c5a', purple: '#7655d8' }
const statusLabels: Record<RecordRow['status'], string> = { active: '进行中', completed: '已完成', cancelled: '已取消', error: '异常' }
const emptyAnalytics: Analytics = { teams: [], trend: [], efficiencyTrend: [], efficiency: { averageFirstResponseMs: 0, averageDurationMs: 0, completionRate: 0, registeredRate: 0 }, feedback: { total: 0, accurate: 0, inaccurate: 0, cancelled: 0, accuracyRate: 0 }, labelCounts: [] }

export function SessionBiApp() {
  const [view, setView] = useState<'overview' | 'ledger' | 'repair' | 'cases' | 'teams' | 'efficiency' | 'rules' | 'tags' | 'metrics'>('overview')
  const [query, setQuery] = useState(''); const [ticketId, setTicketId] = useState(''); const [group, setGroup] = useState(''); const [status, setStatus] = useState(''); const [tag, setTag] = useState(''); const [rulePackage, setRulePackage] = useState(''); const [fromDate, setFromDate] = useState(''); const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(0); const [response, setResponse] = useState<QueryResponse | undefined>(); const [selected, setSelected] = useState<RecordRow | undefined>()
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | undefined>(); const [refresh, setRefresh] = useState(0); const [exporting, setExporting] = useState(false); const [importing, setImporting] = useState(false)
  const [syncing, setSyncing] = useState(false); const [syncProgress, setSyncProgress] = useState<string | undefined>()
  const [rules, setRules] = useState<RulePackageSummary[]>([]); const [ruleError, setRuleError] = useState<string | undefined>(); const [labels, setLabels] = useState<IssueLabelDefinition[]>([])
  const [cases, setCases] = useState<HciCaseRow[]>([]); const [caseError, setCaseError] = useState<string | undefined>()
  const rootRef = useRef<HTMLDivElement>(null); const importInputRef = useRef<HTMLInputElement>(null)
  const pageSize = 10
  // 拉取签名（筛选条件 + 页码）：用于区分用户主动变更与 5 秒后台轮询
  const fetchKey = [view, query, ticketId, group, status, tag, rulePackage, fromDate, toDate, page].join('\u0000')
  const lastFetchKeyRef = useRef<string | null>(null)
  // 台账查询与 Excel 导出共用同一套筛选参数，避免导出结果与面板筛选口径不一致。
  const buildFilterParams = (): URLSearchParams => {
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim()); if (ticketId.trim()) params.set('ticketId', ticketId.trim()); if (group) params.set('group', group); if (status) params.set('status', status); if (tag) params.set('tag', tag); if (rulePackage) params.set('rulePackage', rulePackage)
    if (fromDate) params.set('from', String(new Date(`${fromDate}T00:00:00`).getTime())); if (toDate) params.set('to', String(new Date(`${toDate}T23:59:59.999`).getTime() + 1))
    params.set('sessionType', view === 'repair' ? 'repair' : 'log_analysis')
    return params
  }
  useEffect(() => { setPage(0); rootRef.current?.scrollTo({ top: 0, behavior: 'auto' }) }, [view, query, ticketId, group, status, tag, rulePackage, fromDate, toDate])
  useEffect(() => {
    fetch('/api/session-bi/rules', { credentials: 'same-origin', cache: 'no-store' })
      .then(async result => { if (!result.ok) throw new Error(`规则包查询失败（HTTP ${result.status}）`); return result.json() as Promise<RulePackageSummary[]> })
      .then(value => { setRules(value); setRuleError(undefined) })
      .catch(reason => setRuleError(String(reason.message ?? reason)))
  }, [refresh])
  useEffect(() => { fetch('/api/session-bi/labels', { credentials: 'same-origin', cache: 'no-store' }).then(result => result.json() as Promise<IssueLabelDefinition[]>).then(setLabels).catch(() => undefined) }, [refresh])
  useEffect(() => {
    fetch('/api/hci-cases?limit=200', { credentials: 'same-origin', cache: 'no-store' })
      .then(async result => { if (!result.ok) throw new Error(`案件查询失败（HTTP ${result.status}）`); return result.json() as Promise<HciCaseRow[]> })
      .then(value => { setCases(value); setCaseError(undefined) }).catch(reason => setCaseError(String(reason.message ?? reason)))
  }, [refresh])
  useEffect(() => {
    const controller = new AbortController(); const params = buildFilterParams()
    params.set('limit', String(pageSize)); params.set('offset', String(page * pageSize))
    // 后台轮询（fetchKey 未变）不进入加载态：沿用旧数据渲染，表格不塌缩，滚动位置不受影响
    if (lastFetchKeyRef.current !== fetchKey) setLoading(true)
    fetch(`/api/session-bi/records?${params.toString()}`, { signal: controller.signal, credentials: 'same-origin', cache: 'no-store' })
      .then(async result => { if (!result.ok) throw new Error(`查询失败（HTTP ${result.status}）`); return result.json() as Promise<QueryResponse> })
      .then(value => { setResponse(value); setError(undefined) })
      .catch(reason => { if (reason.name !== 'AbortError') setError(String(reason.message ?? reason)) })
      .finally(() => { lastFetchKeyRef.current = fetchKey; setLoading(false) })
    return () => controller.abort()
  }, [fetchKey, refresh])
  useEffect(() => {
    const timer = window.setInterval(() => setRefresh(value => value + 1), 5000)
    return () => window.clearInterval(timer)
  }, [])
  const summary = response?.summary ?? { total: 0, active: 0, completed: 0, cancelled: 0, errors: 0, invalidRegistration: 0, averageDurationMs: 0 }
  const analytics = response?.analytics ?? emptyAnalytics
  const groups = useMemo(() => analytics.teams.map(team => team.name), [analytics])
  const rulePackageOptions = useMemo(() => rules.map(item => `${item.packageId}@${item.version}`), [rules])
  const totalPages = Math.max(1, Math.ceil((response?.total ?? 0) / pageSize))
  const clearFilters = () => { setQuery(''); setTicketId(''); setGroup(''); setStatus(''); setTag(''); setRulePackage(''); setFromDate(''); setToDate('') }
  // 导出当前筛选条件下的全部会话（不受分页限制），由服务端生成 xlsx。
  const exportExcel = async () => {
    setExporting(true)
    try {
      const result = await fetch(`/api/session-bi/records/export?${buildFilterParams().toString()}`, { credentials: 'same-origin', cache: 'no-store' })
      if (!result.ok) throw new Error(`导出失败（HTTP ${result.status}）`)
      const blob = await result.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `日志分析会话-${new Date().toLocaleDateString('sv-SE')}.xlsx`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (reason) {
      window.alert(String(reason instanceof Error ? reason.message : reason))
    } finally { setExporting(false) }
  }
  const importIssueExcel = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      window.alert('目前仅支持 .xlsx 文件，请将 Excel 另存为 .xlsx 后再导入。')
      return
    }
    setImporting(true)
    try {
      const body = new FormData()
      body.set('file', file)
      const result = await fetch('/api/session-bi/records/import', { method: 'POST', body, credentials: 'same-origin', cache: 'no-store' })
      const data = await result.json().catch(() => ({})) as { error?: string; sourceRows?: number; matchedRows?: number; updatedRecords?: number; unmatchedIssueNumbers?: string[] }
      if (!result.ok) throw new Error(data.error ?? `导入失败（HTTP ${result.status}）`)
      setRefresh(value => value + 1)
      const unmatched = data.unmatchedIssueNumbers?.length ?? 0
      window.alert(`导入完成：Excel ${data.sourceRows ?? 0} 行，匹配 ${data.matchedRows ?? 0} 个问题编号，更新 ${data.updatedRecords ?? 0} 条会话记录${unmatched ? `，未匹配 ${unmatched} 个问题编号` : ''}。`)
    } catch (reason) {
      window.alert(String(reason instanceof Error ? reason.message : reason))
    } finally { setImporting(false) }
  }
  // 手动批量补全：分页调用服务端接口，逐个会话从 zstd 日志重建台账。
  const syncFromSource = async () => {
    if (syncing) return
    if (!window.confirm('将从 Session 持久化日志批量重建所有日志分析会话的台账（保留责任人、工单、反馈等运营字段）。历史会话较多时可能需要几分钟，是否继续？')) return
    setSyncing(true); setSyncProgress('准备从源批量补全…')
    let offset = 0; let total = 0; let hydrated = 0; let skipped = 0; let failed = 0
    try {
      while (true) {
        const result = await fetch('/api/session-bi/records/sync', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ offset, limit: 20, force: true }),
        })
        if (!result.ok) {
          const text = await result.text().catch(() => '')
          throw new Error(`批量补全失败（HTTP ${result.status}）${text ? `：${text}` : ''}`)
        }
        const data = await result.json() as { hydrated: number; skipped: number; failed: number; total: number; processed: number; nextOffset: number; done: boolean }
        total = data.total; hydrated += data.hydrated; skipped += data.skipped; failed += data.failed; offset = data.nextOffset
        setSyncProgress(`正在从源批量补全：${Math.min(offset, total)} / ${total}，已重建 ${hydrated}，失败 ${failed}`)
        if (data.done || data.processed === 0) break
      }
      setRefresh(value => value + 1)
      window.alert(`批量补全完成：重建 ${hydrated} 条，跳过 ${skipped} 条，失败 ${failed} 条。`)
    } catch (reason) {
      window.alert(String(reason instanceof Error ? reason.message : reason))
    } finally { setSyncing(false); setSyncProgress(undefined) }
  }
  const openSession = (sessionId: string) => {
    window.localStorage.setItem('dsh.sessions.current', JSON.stringify({ sessionId }))
    window.location.reload()
  }
  return <div ref={rootRef} style={{ height: '100%', minHeight: 0, boxSizing: 'border-box', overflowY: 'auto', overflowX: 'hidden', background: '#f5f7fb', color: colors.ink, padding: '28px 34px 42px', fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', gap: 20, alignItems: 'flex-start', marginBottom: 20 }}><div><div style={{ color: colors.blue, fontSize: 12, fontWeight: 750, letterSpacing: '.08em' }}>SESSION OPERATIONS</div><h1 style={{ fontSize: 27, margin: '7px 0 5px', letterSpacing: '-.03em' }}>{viewTitle(view)}</h1><p style={{ color: colors.muted, margin: 0 }}>{viewSubtitle(view)}</p></div><button onClick={() => setRefresh(value => value + 1)} style={buttonStyle(true)}>↻ 刷新数据</button></header>
    <nav style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 18 }}>{([['overview', '运营总览'], ['ledger', '日志分析会话'], ['repair', '返修会话'], ['cases', '诊断案件'], ['teams', '团队分析'], ['efficiency', '效率趋势'], ['rules', '规则包管理'], ['tags', '问题标签'], ['metrics', '指标配置']] as const).map(([key, label]) => <button key={key} onClick={() => setView(key)} style={{ ...buttonStyle(view === key), padding: '8px 12px' }}>{label}</button>)}</nav>
    {view === 'overview' && <Overview summary={summary} analytics={analytics} />}
    {view === 'teams' && <Teams analytics={analytics} />}
    {view === 'efficiency' && <Efficiency analytics={analytics} />}
    {view === 'rules' && <Rules packages={rules} error={ruleError} onRefresh={() => setRefresh(value => value + 1)} />}
    {view === 'cases' && <Cases rows={cases} error={caseError} onOpenSession={openSession} />}
    {view === 'tags' && <Tags labels={labels} counts={analytics.labelCounts} />}
    {view === 'metrics' && <Metrics />}
    {(view === 'overview' || view === 'ledger' || view === 'repair') && <section style={{ background: '#fff', border: `1px solid ${colors.line}`, borderRadius: 13, overflow: 'hidden', boxShadow: '0 12px 30px rgba(31,47,79,.06)', marginTop: 18 }}><div style={{ padding: 16, borderBottom: `1px solid ${colors.line}`, display: 'flex', gap: 9, flexWrap: 'wrap', alignItems: 'center' }}><input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索 KB案例ID或 Session ID" style={inputStyle(250)} /><input value={ticketId} onChange={event => setTicketId(event.target.value)} placeholder="按工单ID筛选" style={inputStyle(180)} /><select value={group} onChange={event => setGroup(event.target.value)} style={inputStyle(170)}><option value="">全部责任人小组</option>{groups.map(value => <option key={value} value={value}>{value}</option>)}</select><select value={status} onChange={event => setStatus(event.target.value)} style={inputStyle(130)}><option value="">全部状态</option><option value="active">进行中</option><option value="completed">已完成</option><option value="cancelled">已取消</option><option value="error">异常</option></select><select value={tag} onChange={event => setTag(event.target.value)} style={inputStyle(150)}><option value="">全部问题标签</option>{labels.map(label => <option key={label.key} value={label.key}>{label.name}</option>)}</select><select value={rulePackage} onChange={event => setRulePackage(event.target.value)} style={inputStyle(190)}><option value="">全部规则包</option>{rulePackageOptions.map(value => <option key={value} value={value}>{value}</option>)}</select><label style={{ color: colors.muted, fontSize: 11 }}>开始 <input type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} style={{ ...inputStyle(140), marginLeft: 4 }} /></label><label style={{ color: colors.muted, fontSize: 11 }}>结束 <input type="date" value={toDate} onChange={event => setToDate(event.target.value)} style={{ ...inputStyle(140), marginLeft: 4 }} /></label><button onClick={clearFilters} style={{ ...buttonStyle(false), marginLeft: 'auto' }}>清空筛选</button>{view === 'ledger' && <><button onClick={() => void syncFromSource()} disabled={syncing} title="从 Session 日志批量重建日志分析台账；保留责任人、工单、反馈等运营字段" style={{ ...buttonStyle(false), opacity: syncing ? .6 : 1, cursor: syncing ? 'default' : 'pointer' }}>{syncing ? '补全中…' : '⇩ 从源批量补全'}</button><input ref={importInputRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style={{ display: 'none' }} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file !== undefined) void importIssueExcel(file) }} /><button onClick={() => importInputRef.current?.click()} disabled={importing} title="按问题编号覆盖指定会话字段；Excel 其它列会忽略" style={{ ...buttonStyle(false), opacity: importing ? .6 : 1, cursor: importing ? 'default' : 'pointer' }}>{importing ? '导入中…' : '⇧ 导入问题 Excel'}</button></>}{view === 'ledger' && <button onClick={() => void exportExcel()} disabled={exporting} title="按当前筛选条件导出全部日志分析会话（不受分页限制）" style={{ ...buttonStyle(true), opacity: exporting ? .6 : 1, cursor: exporting ? 'default' : 'pointer' }}>{exporting ? '导出中…' : '⇩ 导出 Excel'}</button>}</div>{syncing && <div role="status" style={{ padding: '9px 16px', color: colors.blue, background: '#f0f5ff', borderBottom: `1px solid ${colors.line}` }}>{syncProgress ?? '准备从源批量补全…'}</div>}{error !== undefined && <div style={{ padding: 16, color: colors.red }}>无法读取会话运营数据：{error}</div>}{view === 'repair' && <div style={{ padding: '10px 16px', color: colors.amber, background: '#fff8e8', borderBottom: `1px solid ${colors.line}` }}>返修会话独立展示；实际返修单数量及业务结果以 Windows DSH 原回显为准。</div>}{view === 'repair' ? <RepairLedger records={response?.records ?? []} total={response?.total ?? 0} loading={loading} onSelect={setSelected} page={page} totalPages={totalPages} setPage={setPage} /> : <Ledger records={response?.records ?? []} total={response?.total ?? 0} loading={loading} onSelect={setSelected} onOpenSession={openSession} page={page} totalPages={totalPages} setPage={setPage} />}</section>}
    {selected !== undefined && (selected.sessionType === 'repair'
      ? <RepairDetail key={selected.sessionId} record={selected} onClose={() => setSelected(undefined)} />
      : <Detail key={selected.sessionId} record={selected} labels={labels} onSaved={record => { setSelected(record); setRefresh(value => value + 1) }} onClose={() => setSelected(undefined)} />)}
  </div>
}

function Overview({ summary, analytics }: { summary: QueryResponse['summary']; analytics: Analytics }) { return <><div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 14, marginBottom: 18 }}><Metric label="总会话数" value={summary.total} note="当前筛选范围" /><Metric label="进行中" value={summary.active} note="需要持续跟进" tone="amber" /><Metric label="平均处理时长" value={Math.round(summary.averageDurationMs / 60000)} suffix=" min" note="已完成会话" tone="green" /><Metric label="完成率" value={analytics.efficiency.completionRate} suffix="%" note="已完成 / 总会话" tone="purple" /><Metric label="回答准确率" value={analytics.feedback.accuracyRate} suffix="%" note={`${analytics.feedback.accurate} 准确 / ${analytics.feedback.inaccurate} 不准确`} tone="green" /></div><div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 18 }}><Panel title="会话趋势" subtitle="按创建日期统计新增会话，并按完成日期统计完成会话；数据随当前筛选条件变化"><TrendBars trend={analytics.trend} /></Panel><Panel title="小组工作量" subtitle="按当前筛选范围的会话数排序"><TeamBars teams={analytics.teams.slice(0, 5)} /></Panel></div></> }

function TrendBars({ trend }: { trend: Analytics['trend'] }) {
  if (trend.length === 0) return <EmptyChart text="当前筛选范围暂无趋势数据" />
  const max = Math.max(1, ...trend.flatMap(point => [point.created, point.completed]))
  const tickStep = Math.max(1, Math.ceil(max / 4))
  const axisMax = tickStep * 4
  const ticks = [4, 3, 2, 1, 0].map(index => index * tickStep)
  return <>
    <div style={{ display: 'flex', gap: 8, padding: '20px 10px 0' }}>
      <div aria-label="会话数纵轴" style={{ height: 160, minWidth: 30, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', color: colors.muted, fontSize: 10, textAlign: 'right' }}>
        {ticks.map(value => <span key={value}>{value}</span>)}
      </div>
      <div style={{ display: 'flex', flex: 1, gap: 8, height: 190, minWidth: 0 }}>
        {trend.slice(-14).map(point => <div key={point.date} title={`${point.date} 新增 ${point.created} / 完成 ${point.completed}`} style={{ flex: 1, minWidth: 18, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'end', justifyContent: 'center', gap: 3, height: 160, borderBottom: `1px solid ${colors.line}` }}>
            <div style={{ width: '42%', height: `${point.created / axisMax * 100}%`, background: colors.blue, borderRadius: '4px 4px 0 0' }} />
            <div style={{ width: '42%', height: `${point.completed / axisMax * 100}%`, background: '#9edfc4', borderRadius: '4px 4px 0 0' }} />
          </div>
          <div style={{ color: colors.muted, fontSize: 10, textAlign: 'center', marginTop: 7, whiteSpace: 'nowrap' }}>{point.date.slice(5)}</div>
        </div>)}
      </div>
    </div>
    <div style={{ display: 'flex', gap: 14, color: colors.muted, fontSize: 11, padding: '14px 10px 0' }}><span><i style={{ display: 'inline-block', width: 8, height: 8, background: colors.blue, borderRadius: 2, marginRight: 5 }} />新增</span><span><i style={{ display: 'inline-block', width: 8, height: 8, background: '#9edfc4', borderRadius: 2, marginRight: 5 }} />完成</span><span style={{ marginLeft: 'auto' }}>纵轴单位：会话数</span></div>
  </>
}

function EmptyChart({ text }: { text: string }) { return <div style={{ height: 190, display: 'grid', placeItems: 'center', color: colors.muted, fontSize: 12 }}>{text}</div> }

function RepairLedger({ records, total, loading, onSelect, page, totalPages, setPage }: { records: RecordRow[]; total: number; loading: boolean; onSelect: (record: RecordRow) => void; page: number; totalPages: number; setPage: (page: number) => void }) {
  return <><div style={{ overflowX: 'auto' }}><table style={{ width: '100%', minWidth: 760, borderCollapse: 'collapse' }}><thead><tr>{['工单 / 创建时间', '原群', '发起人', '状态', '最近转发消息', '最近活动', '操作'].map(label => <th key={label} style={thStyle}>{label}</th>)}</tr></thead><tbody>{loading && <tr><td colSpan={7} style={{ padding: 34, textAlign: 'center', color: colors.muted }}>正在读取返修会话…</td></tr>}{!loading && records.length === 0 && <tr><td colSpan={7} style={{ padding: 34, textAlign: 'center', color: colors.muted }}>没有找到返修会话</td></tr>}{!loading && records.map(record => <tr key={record.sessionId} onClick={() => onSelect(record)} style={{ cursor: 'pointer' }}><td style={tdStyle}><strong style={{ color: colors.blue }}>{ticketIdOf(record.directory) ?? '—'}</strong><div style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>{formatTime(record.createdAt)}</div><code style={{ color: colors.muted, fontSize: 10 }}>{record.sessionId}</code></td><td style={tdStyle}>{record.repairGroupId ?? '—'}</td><td style={tdStyle}>{record.firstWecomSenderId ?? '—'}</td><td style={tdStyle}><Status record={record} /></td><td style={{ ...tdStyle, maxWidth: 360, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{record.problemDescription ?? '—'}</td><td style={{ ...tdStyle, color: colors.muted }}>{formatTime(record.updatedAt)}</td><td style={tdStyle}><button onClick={event => { event.stopPropagation(); onSelect(record) }} style={{ ...buttonStyle(false), padding: '5px 12px', fontWeight: 650 }}>详情</button></td></tr>)}</tbody></table></div><Pagination total={total} page={page} totalPages={totalPages} setPage={setPage} /></>
}

function Ledger({ records, total, loading, onSelect, onOpenSession, page, totalPages, setPage }: { records: RecordRow[]; total: number; loading: boolean; onSelect: (record: RecordRow) => void; onOpenSession: (sessionId: string) => void; page: number; totalPages: number; setPage: (page: number) => void }) {
  return <><div style={{ overflowX: 'auto' }}><table style={{ width: '100%', minWidth: 1240, borderCollapse: 'collapse' }}><thead><tr>{['会话 / 创建时间', '责任人', '责任人小组', '工单ID', '产品线', '问题状态', '是否硬件协助 / 是否升级研发 / 是否返修', '规则包', '状态', '反馈', 'KB 关联', '首轮判断', '轮次', '最近活动', '操作'].map(label => <th key={label} style={thStyle}>{label}</th>)}</tr></thead><tbody>{loading && <tr><td colSpan={15} style={{ padding: 34, textAlign: 'center', color: colors.muted }}>正在读取 Harness 会话记录…</td></tr>}{!loading && records.length === 0 && <tr><td colSpan={15} style={{ padding: 34, textAlign: 'center', color: colors.muted }}>没有找到匹配的会话记录</td></tr>}{!loading && records.map(record => <tr key={record.sessionId} onClick={() => onSelect(record)} style={{ cursor: 'pointer' }}><td style={tdStyle}><button onClick={event => { event.stopPropagation(); onOpenSession(record.sessionId) }} title="打开会话对话" style={{ border: 0, padding: 0, background: 'transparent', color: colors.blue, cursor: 'pointer', textAlign: 'left' }}><code style={{ fontSize: 11, color: colors.blue, textDecoration: 'underline' }}>{record.sessionId}</code></button><div style={{ fontSize: 11, color: colors.muted, marginTop: 4 }}>{formatTime(record.createdAt)}</div></td><td style={tdStyle}><strong>{record.responsiblePerson ?? '未登记'}</strong></td><td style={tdStyle}>{record.repairGroupId ?? record.responsibleGroup ?? '—'}</td><td style={{ ...tdStyle, color: colors.blue, fontWeight: 700 }} title={record.directory}>{ticketIdOf(record.directory) ?? '—'}</td><td style={tdStyle}>{record.productLine ?? '—'}</td><td style={tdStyle}>{record.problemStatus ?? '—'}</td><td style={{ ...tdStyle, whiteSpace: 'nowrap' }}><div>硬件：{record.hardwareAssistance ?? '—'}</div><div>升级研发：{record.researchEscalation ?? '—'}</div><div>返修：{record.repair ?? '—'}</div></td><td style={{ ...tdStyle, color: colors.purple, fontSize: 11 }}>{record.rulePackage ?? '未绑定'}</td><td style={tdStyle}><Status record={record} /></td><td style={tdStyle}>{feedbackText(record.feedbacks)}</td><td style={{ ...tdStyle, minWidth: 190, maxWidth: 260 }}><ReviewSummary record={record} /></td><td style={{ ...tdStyle, minWidth: 155 }}><ReviewAccuracy rootCause={record.firstRootCauseAccurate} solution={record.firstSolutionAccurate} /></td><td style={tdStyle}>{record.turns}</td><td style={{ ...tdStyle, color: colors.muted }}>{formatTime(record.updatedAt)}</td><td style={{ ...tdStyle, whiteSpace: 'nowrap' }}><button onClick={event => { event.stopPropagation(); onSelect(record) }} title="打开运营维护面板" style={{ ...buttonStyle(false), padding: '5px 12px', fontWeight: 650 }}>查看</button></td></tr>)}</tbody></table></div><Pagination total={total} page={page} totalPages={totalPages} setPage={setPage} /></>
}

function ReviewSummary({ record }: { record: RecordRow }): React.ReactNode {
  const reason = record.kbCaseAssociationReason?.trim()
  return <><div style={{ color: record.kbCaseId ? colors.blue : colors.muted, fontWeight: 700 }}>{record.kbCaseId || '未关联 KB'}</div><div style={{ color: colors.muted, marginTop: 4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{reason || '暂无关联原因'}</div></>
}

function ReviewAccuracy({ rootCause, solution }: { rootCause: RecordRow['firstRootCauseAccurate']; solution: RecordRow['firstSolutionAccurate'] }): React.ReactNode {
  return <div style={{ display: 'grid', gap: 5 }}><AccuracyBadge label="根因" value={rootCause} /><AccuracyBadge label="方案" value={solution} /></div>
}

function AccuracyBadge({ label, value }: { label: string; value: boolean | null | undefined }): React.ReactNode {
  const color = value === true ? colors.green : value === false ? colors.red : colors.muted
  const text = value === true ? '准确' : value === false ? '不准确' : '未评价'
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color, fontSize: 11 }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: color }} />{label}：{text}</span>
}

function Pagination({ total, page, totalPages, setPage }: { total: number; page: number; totalPages: number; setPage: (page: number) => void }) {
  const [jump, setJump] = useState(String(page + 1))
  useEffect(() => setJump(String(page + 1)), [page])
  const go = (value: number) => setPage(Math.max(0, Math.min(totalPages - 1, value)))
  const submitJump = () => {
    const value = Number(jump)
    if (Number.isSafeInteger(value) && value >= 1 && value <= totalPages) go(value - 1)
    else setJump(String(page + 1))
  }
  const pages = [...new Set([0, 1, page - 1, page, page + 1, totalPages - 2, totalPages - 1])]
    .filter(value => value >= 0 && value < totalPages)
    .sort((a, b) => a - b)
  return <div style={{ position: 'sticky', bottom: 0, zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '13px 18px', borderTop: `1px solid ${colors.line}`, background: 'rgba(255,255,255,.97)', color: colors.muted, fontSize: 12, flexWrap: 'wrap' }}><span>共 {total.toLocaleString()} 条 · 每页 10 条 · 第 {Math.min(page + 1, totalPages)} / {totalPages} 页</span><div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}><button onClick={() => go(0)} disabled={page === 0} style={pageButtonStyle(page === 0)}>首页</button><button onClick={() => go(page - 1)} disabled={page === 0} style={pageButtonStyle(page === 0)}>上一页</button>{pages.map((value, index) => <span key={value}>{index > 0 && value > pages[index - 1]! + 1 ? <span style={{ padding: '0 3px' }}>…</span> : null}<button onClick={() => go(value)} style={{ ...pageButtonStyle(false), background: value === page ? colors.blue : '#fff', color: value === page ? '#fff' : colors.ink, borderColor: value === page ? colors.blue : colors.line }}>{value + 1}</button></span>)}<button onClick={() => go(page + 1)} disabled={page >= totalPages - 1} style={pageButtonStyle(page >= totalPages - 1)}>下一页</button><button onClick={() => go(totalPages - 1)} disabled={page >= totalPages - 1} style={pageButtonStyle(page >= totalPages - 1)}>末页</button><span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 4 }}>跳到 <input value={jump} onChange={event => setJump(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') submitJump() }} inputMode="numeric" aria-label="跳转页码" style={{ ...inputStyle(58), height: 28, padding: '0 7px' }} /> 页 <button onClick={submitJump} style={{ ...buttonStyle(false), padding: '5px 8px' }}>确定</button></span></div></div>
}

function Teams({ analytics }: { analytics: Analytics }) { return <><div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14, marginBottom: 18 }}><Metric label="活跃小组" value={analytics.teams.length} note="当前筛选范围" /><Metric label="最高工作量" value={analytics.teams[0]?.sessions ?? 0} note={analytics.teams[0]?.name ?? '暂无数据'} /><Metric label="最高完成率" value={Math.max(0, ...analytics.teams.map(team => team.completionRate))} suffix="%" note="团队完成率" tone="green" /></div><Panel title="团队工作量与健康度" subtitle="实时统计责任人小组的会话负载"><table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr>{['小组', '会话数', '进行中', '已完成', '异常', '完成率', '平均时长'].map(label => <th key={label} style={thStyle}>{label}</th>)}</tr></thead><tbody>{analytics.teams.map(team => <tr key={team.name}><td style={tdStyle}><strong>{team.name}</strong></td><td style={tdStyle}>{team.sessions}</td><td style={tdStyle}>{team.active}</td><td style={tdStyle}>{team.completed}</td><td style={{ ...tdStyle, color: team.errors ? colors.red : colors.muted }}>{team.errors}</td><td style={{ ...tdStyle, color: colors.green, fontWeight: 700 }}>{team.completionRate}%</td><td style={tdStyle}>{formatDuration(team.averageDurationMs)}</td></tr>)}</tbody></table></Panel></> }

function Efficiency({ analytics }: { analytics: Analytics }) { return <><div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14, marginBottom: 18 }}><Metric label="平均首次响应" value={Math.round(analytics.efficiency.averageFirstResponseMs / 60000)} suffix=" min" note="从会话创建到首次回复" /><Metric label="平均处理时长" value={Math.round(analytics.efficiency.averageDurationMs / 60000)} suffix=" min" note="已完成会话" tone="green" /><Metric label="完成率" value={analytics.efficiency.completionRate} suffix="%" note="已完成 / 总会话" tone="purple" /><Metric label="登记完整率" value={analytics.efficiency.registeredRate} suffix="%" note="责任人与问题信息完整" /></div><Panel title="效率趋势" subtitle="按会话创建日期统计平均首次响应、平均处理时长和完成率；指标不足时显示为未计算"><EfficiencyTrend rows={analytics.efficiencyTrend} /></Panel></> }

function EfficiencyTrend({ rows }: { rows: Analytics['efficiencyTrend'] }) { if (rows.length === 0) return <EmptyChart text="当前筛选范围暂无效率数据" />; const maxMinutes = Math.max(1, ...rows.flatMap(row => [row.averageFirstResponseMs, row.averageDurationMs]).map(value => value / 60000)); return <><div style={{ display: 'flex', alignItems: 'end', gap: 8, height: 190, padding: '20px 10px 0' }}>{rows.slice(-14).map(row => <div key={row.date} title={`${row.date} 响应 ${formatDuration(row.averageFirstResponseMs)} / 处理 ${formatDuration(row.averageDurationMs)} / 完成率 ${row.completionRate}%`} style={{ flex: 1, minWidth: 20, display: 'flex', flexDirection: 'column', justifyContent: 'end', height: '100%' }}><div style={{ display: 'flex', alignItems: 'end', justifyContent: 'center', gap: 3, height: '100%' }}><div style={{ width: '42%', height: `${Math.max(3, row.averageFirstResponseMs / 60000 / maxMinutes * 100)}%`, background: colors.blue, borderRadius: '4px 4px 0 0' }} /><div style={{ width: '42%', height: `${Math.max(3, row.averageDurationMs / 60000 / maxMinutes * 100)}%`, background: colors.purple, borderRadius: '4px 4px 0 0' }} /></div><div style={{ color: colors.muted, fontSize: 10, textAlign: 'center', marginTop: 7, whiteSpace: 'nowrap', transform: 'translateX(-8px)' }}>{row.date.slice(5)}</div></div>)}</div><div style={{ display: 'flex', gap: 14, color: colors.muted, fontSize: 11, padding: '14px 10px' }}><span><i style={{ display: 'inline-block', width: 8, height: 8, background: colors.blue, borderRadius: 2, marginRight: 5 }} />首次响应</span><span><i style={{ display: 'inline-block', width: 8, height: 8, background: colors.purple, borderRadius: 2, marginRight: 5 }} />处理时长</span><span style={{ marginLeft: 'auto' }}>柱高单位：分钟</span></div><table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr>{['日期', '会话数', '完成数', '平均首次响应', '平均处理时长', '完成率'].map(label => <th key={label} style={thStyle}>{label}</th>)}</tr></thead><tbody>{rows.slice(-14).map(row => <tr key={row.date}><td style={tdStyle}>{row.date}</td><td style={tdStyle}>{row.sessions}</td><td style={tdStyle}>{row.completed}</td><td style={tdStyle}>{row.averageFirstResponseMs ? formatDuration(row.averageFirstResponseMs) : '未计算'}</td><td style={tdStyle}>{row.averageDurationMs ? formatDuration(row.averageDurationMs) : '未计算'}</td><td style={tdStyle}>{row.completionRate}%</td></tr>)}</tbody></table></> }

function Tags({ labels, counts }: { labels: IssueLabelDefinition[]; counts: Array<{ key: string; count: number }> }) {
  const countOf = (key: string) => counts.find(item => item.key === key)?.count ?? 0
  return <Panel title="问题标签目录" subtitle="标签用于补证、规则、质量和交付改进；一张工单可以有多个标签"><table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr>{['标签', '类别', '含义', '建议动作', '当前数量'].map(label => <th key={label} style={thStyle}>{label}</th>)}</tr></thead><tbody>{labels.map(label => <tr key={label.key}><td style={tdStyle}><strong>{label.name}</strong><div style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>{label.key}</div></td><td style={tdStyle}>{label.category}</td><td style={{ ...tdStyle, maxWidth: 300 }}>{label.description}</td><td style={{ ...tdStyle, color: colors.blue }}>{label.action}</td><td style={{ ...tdStyle, fontWeight: 750 }}>{countOf(label.key)}</td></tr>)}</tbody></table></Panel>
}

function Rules({ packages, error, onRefresh }: { packages: RulePackageSummary[]; error?: string; onRefresh: () => void }) {
  const [saving, setSaving] = useState<string | undefined>(); const [packageId, setPackageId] = useState('hci-diagnosis'); const [version, setVersion] = useState('1.0.0'); const [description, setDescription] = useState(''); const [zip, setZip] = useState<File | undefined>(); const [editingKey, setEditingKey] = useState<string | undefined>(); const [editingDescription, setEditingDescription] = useState('')
  const setDefault = async (key: string) => {
    setSaving(key)
    try {
      const result = await fetch('/api/session-bi/rules/default', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) })
      if (!result.ok) throw new Error(`保存失败（HTTP ${result.status}）`)
      onRefresh()
    } catch (reason) { window.alert(String(reason instanceof Error ? reason.message : reason)) } finally { setSaving(undefined) }
  }
  const importPackage = async () => {
    setSaving('import')
    try {
      if (zip === undefined) throw new Error('请选择规则 ZIP 文件')
      const form = new FormData(); form.append('file', zip); form.append('packageId', packageId); form.append('version', version); form.append('description', description)
      const result = await fetch('/api/session-bi/rules/upload', { method: 'POST', credentials: 'same-origin', body: form })
      if (!result.ok) throw new Error(`导入失败（HTTP ${result.status}）`)
      onRefresh()
    } catch (reason) { window.alert(String(reason instanceof Error ? reason.message : reason)) } finally { setSaving(undefined) }
  }
  const downloadPackage = async (item: RulePackageSummary) => { const response = await fetch(`/api/session-bi/rules/download?key=${encodeURIComponent(`${item.packageId}@${item.version}`)}`, { credentials: 'same-origin' }); if (!response.ok) { window.alert(await response.text()); return }; const blob = await response.blob(); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `${item.packageId}-${item.version}.zip`; link.click(); URL.revokeObjectURL(url) }
  const saveDescription = async (key: string) => { setSaving(`edit:${key}`); try { const response = await fetch('/api/session-bi/rules', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'update', key, description: editingDescription }) }); if (!response.ok) throw new Error(await response.text()); setEditingKey(undefined); onRefresh() } catch (reason) { window.alert(String(reason instanceof Error ? reason.message : reason)) } finally { setSaving(undefined) } }
  const deletePackage = async (item: RulePackageSummary) => { const key = `${item.packageId}@${item.version}`; if (!window.confirm(`确认删除规则包 ${key}？已被会话引用的版本不能删除。`)) return; setSaving(`delete:${key}`); try { const response = await fetch('/api/session-bi/rules', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'delete', key }) }); if (!response.ok) throw new Error(await response.text()); onRefresh() } catch (reason) { window.alert(String(reason instanceof Error ? reason.message : reason)) } finally { setSaving(undefined) } }
  return <Panel title="规则包管理" subtitle="支持 ZIP 下载、说明编辑和安全删除；规则内容修改请下载后上传新版本"><div style={{ padding: 16, background: '#fbfcfe', borderBottom: `1px solid ${colors.line}`, display: 'flex', gap: 8, flexWrap: 'wrap' }}><input type="file" accept=".zip,application/zip" onChange={event => setZip(event.target.files?.[0])} style={{ width: 220 }} /><input value={packageId} onChange={event => setPackageId(event.target.value)} placeholder="包名" style={inputStyle(150)} /><input value={version} onChange={event => setVersion(event.target.value)} placeholder="版本" style={inputStyle(120)} /><input value={description} onChange={event => setDescription(event.target.value)} placeholder="版本说明（可选）" style={inputStyle(220)} /><button disabled={saving !== undefined} onClick={() => void importPackage()} style={buttonStyle(true)}>{saving === 'import' ? '上传中…' : '上传规则 ZIP'}</button></div><div style={{ padding: error === undefined ? 0 : 16, color: colors.red }}>{error}</div>{packages.length === 0 && error === undefined && <div style={{ padding: 25, color: colors.muted }}>暂未发现规则包。首次启动会从当前 Workspace 初始化默认包。</div>}{packages.map(item => { const key = `${item.packageId}@${item.version}`; return <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20, padding: '17px 20px', borderBottom: `1px solid ${colors.line}` }}><div style={{ flex: 1 }}><div style={{ fontWeight: 750 }}>{key} {item.default && <span style={{ color: colors.green, fontSize: 11, marginLeft: 8 }}>默认版本</span>}</div>{editingKey === key ? <div style={{ display: 'flex', gap: 7, marginTop: 7 }}><input autoFocus value={editingDescription} onChange={event => setEditingDescription(event.target.value)} style={{ ...inputStyle(280), height: 30 }} /><button disabled={saving !== undefined} onClick={() => void saveDescription(key)} style={{ ...buttonStyle(true), padding: '5px 9px' }}>保存</button><button onClick={() => setEditingKey(undefined)} style={{ ...buttonStyle(false), padding: '5px 9px' }}>取消</button></div> : <div style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>{item.description ?? (item.source === 'workspace-seed' ? '从当前 Workspace 初始化' : 'ZIP 上传版本')} · {item.path}</div>}</div><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}><button onClick={() => void downloadPackage(item)} style={{ ...buttonStyle(false), padding: '6px 9px' }}>下载 ZIP</button><button onClick={() => { setEditingKey(key); setEditingDescription(item.description ?? '') }} style={{ ...buttonStyle(false), padding: '6px 9px' }}>编辑说明</button>{item.default ? <span style={{ color: colors.muted, fontSize: 12, padding: '7px 4px' }}>当前默认</span> : <><button disabled={saving !== undefined} onClick={() => void setDefault(key)} style={{ ...buttonStyle(false), padding: '6px 9px' }}>{saving === key ? '保存中…' : '设为默认'}</button><button disabled={saving !== undefined} onClick={() => void deletePackage(item)} style={{ ...buttonStyle(false), padding: '6px 9px', color: colors.red }}>{saving === `delete:${key}` ? '删除中…' : '删除'}</button></>}</div></div> })}</Panel>
}

function Metrics() { const [target, setTarget] = useState('90'); const [stale, setStale] = useState('24'); const [saved, setSaved] = useState(false); return <><div style={{ padding: 16, border: '1px solid #dbe5ff', background: '#f6f8ff', borderRadius: 9, color: '#4e659d', fontSize: 12, lineHeight: 1.7, marginBottom: 18 }}>当前为运营指标配置原型。正式版本可把这些配置写入 Harness Profile 设置，并影响总览、团队分析和效率趋势的统计口径。</div><Panel title="指标配置" subtitle="调整 BI 页面使用的统计目标"><Setting title="完成率目标" desc="用于团队健康度和总览指标卡。"><input value={target} onChange={event => setTarget(event.target.value)} style={inputStyle(100)} /> %</Setting><Setting title="未活动阈值" desc="超过该时间没有事件时标记为待跟进。"><input value={stale} onChange={event => setStale(event.target.value)} style={inputStyle(100)} /> 小时</Setting><Setting title="纳入登记异常会话" desc="保留格式错误的首条消息，便于运营补录。"><Toggle /></Setting><Setting title="记录工具错误次数" desc="从 Session Event 统计 tool/result 错误。"><Toggle on /></Setting></Panel><button onClick={() => setSaved(true)} style={{ ...buttonStyle(true), marginTop: 16 }}>{saved ? '已保存（原型）' : '保存配置'}</button></> }
function Setting({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) { return <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20, padding: '17px 20px', borderBottom: `1px solid ${colors.line}` }}><div><div style={{ fontWeight: 700 }}>{title}</div><div style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>{desc}</div></div><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{children}</div></div> }
function Toggle({ on = false }: { on?: boolean }) { const [enabled, setEnabled] = useState(on); return <button onClick={() => setEnabled(value => !value)} style={{ width: 38, height: 22, border: 0, borderRadius: 20, padding: 2, background: enabled ? colors.blue : '#d9dfeb', display: 'flex', justifyContent: enabled ? 'flex-end' : 'flex-start' }}><i style={{ width: 18, height: 18, borderRadius: '50%', background: '#fff' }} /></button> }
function Panel({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) { return <section style={{ background: '#fff', border: `1px solid ${colors.line}`, borderRadius: 13, overflow: 'hidden', boxShadow: '0 12px 30px rgba(31,47,79,.06)' }}><div style={{ padding: '18px 20px 12px' }}><div style={{ fontWeight: 750 }}>{title}</div><div style={{ color: colors.muted, fontSize: 12, marginTop: 3 }}>{subtitle}</div></div>{children}</section> }
function TeamBars({ teams }: { teams: Analytics['teams'] }) { const max = Math.max(1, ...teams.map(team => team.sessions)); return <div style={{ padding: '4px 20px 18px' }}>{teams.map(team => <div key={team.name} style={{ display: 'grid', gridTemplateColumns: '100px 1fr 48px', gap: 10, alignItems: 'center', margin: '14px 0' }}><span style={{ fontSize: 12, fontWeight: 650 }}>{team.name}</span><div style={{ height: 9, borderRadius: 9, background: '#edf0f5' }}><div style={{ width: `${Math.round(team.sessions / max * 100)}%`, height: '100%', borderRadius: 9, background: colors.blue }} /></div><strong style={{ fontSize: 12, textAlign: 'right' }}>{team.sessions}</strong></div>)}</div> }
function Metric({ label, value, note, suffix = '', tone = 'blue' }: { label: string; value: number; note: string; suffix?: string; tone?: 'blue' | 'green' | 'amber' | 'red' | 'purple' }) { const toneColor = tone === 'green' ? colors.green : tone === 'amber' ? colors.amber : tone === 'red' ? colors.red : tone === 'purple' ? colors.purple : colors.blue; return <div style={{ background: '#fff', border: `1px solid ${colors.line}`, borderRadius: 13, padding: 17, boxShadow: '0 12px 30px rgba(31,47,79,.06)' }}><div style={{ color: colors.muted, fontSize: 12, fontWeight: 650 }}>{label}</div><div style={{ fontSize: 29, fontWeight: 800, margin: '13px 0 7px', letterSpacing: '-.04em' }}>{value.toLocaleString()}{suffix}</div><div style={{ color: toneColor, fontSize: 12 }}>{note}</div></div> }
function Cases({ rows, error, onOpenSession }: { rows: HciCaseRow[]; error?: string; onOpenSession: (sessionId: string) => void }) { return <section style={{ background: '#fff', border: `1px solid ${colors.line}`, borderRadius: 13, overflow: 'hidden', boxShadow: '0 12px 30px rgba(31,47,79,.06)' }}>{error && <div style={{ padding: 16, color: colors.red }}>{error}</div>}<table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr>{['会话', '工单目录', '运行状态', '报告', '最近活动'].map(label => <th key={label} style={thStyle}>{label}</th>)}</tr></thead><tbody>{rows.length === 0 && !error && <tr><td colSpan={5} style={{ ...tdStyle, textAlign: 'center', color: colors.muted }}>暂无持久诊断案件</td></tr>}{rows.map(row => <tr key={row.session_id}><td style={tdStyle}><button onClick={() => onOpenSession(row.session_id)} style={{ border: 0, padding: 0, background: 'transparent', color: colors.blue, cursor: 'pointer', textDecoration: 'underline' }}><code>{row.session_id}</code></button></td><td style={tdStyle}>{row.ticket_directory ?? '—'}</td><td style={tdStyle}>{row.run_status ?? '—'}</td><td style={tdStyle}>{row.report_id ?? '—'}</td><td style={tdStyle}>{formatTime(row.updated_at)}</td></tr>)}</tbody></table></section> }
function Status({ record }: { record: RecordRow }) { const color = record.status === 'completed' ? colors.green : record.status === 'error' ? colors.red : record.status === 'active' ? colors.blue : colors.amber; return <span style={{ background: `${color}18`, color, borderRadius: 20, padding: '4px 8px', fontSize: 11, fontWeight: 750 }}>{record.registrationStatus === 'invalid' ? '登记异常' : (statusLabels[record.status] ?? '—')}</span> }
function Detail({ record, labels, onSaved, onClose }: { record: RecordRow; labels: IssueLabelDefinition[]; onSaved: (record: RecordRow) => void; onClose: () => void }) { return <div style={{ position: 'fixed', inset: 0, background: 'rgba(13,22,39,.35)', zIndex: 10 }} onClick={event => { if (event.target === event.currentTarget) onClose() }}><div role="dialog" aria-label="会话运营维护" style={{ position: 'absolute', inset: '3vh 2vw', boxSizing: 'border-box', background: '#fff', borderRadius: 14, boxShadow: '0 24px 70px rgba(18,29,51,.25)', padding: 14, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(360px, 1fr)', gap: 14, overflow: 'hidden' }}><section aria-label="会话 Conversation 页面" style={{ minWidth: 0, minHeight: 0, overflow: 'hidden', border: `1px solid ${colors.line}`, borderRadius: 10, display: 'flex', flexDirection: 'column' }}><div style={{ padding: '9px 12px', borderBottom: `1px solid ${colors.line}`, color: colors.muted, fontSize: 12, fontWeight: 700 }}>Conversation</div><ConversationPane sessionId={record.sessionId} colors={colors} formatTime={formatTime} /></section><section aria-label="会话运营页面" style={{ minWidth: 0, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', border: `1px solid ${colors.line}`, borderRadius: 10, padding: '12px 16px 28px' }}><button onClick={onClose} aria-label="关闭会话运营维护" style={{ float: 'right', border: 0, background: '#f3f5f8', borderRadius: 7, width: 34, height: 34, fontSize: 22, color: colors.muted }}>×</button><div style={{ color: colors.blue, fontSize: 11, fontWeight: 750, letterSpacing: '.08em' }}>SESSION DETAIL</div><h2 title={record.problemDescription} style={{ fontSize: 20, lineHeight: 1.35, margin: '10px 0 5px', maxWidth: 'calc(100% - 48px)', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>{record.problemDescription ?? '未登记问题'}</h2><code style={{ color: colors.muted, fontSize: 11 }}>{record.sessionId}</code><div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '6px 34px', alignItems: 'start' }}><div><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 13 }}>{[['责任人', record.responsiblePerson ?? '未登记'], ['责任人小组', record.responsibleGroup ?? '未登记'], ['工单ID', ticketIdOf(record.directory) ?? '未登记'], ['产品线', record.productLine ?? '未登记'], ['问题状态', record.problemStatus ?? '未登记'], ['处理时长区间', record.handlingDurationRange ?? '未登记'], ['是否硬件协助', record.hardwareAssistance ?? '未登记'], ['是否升级研发', record.researchEscalation ?? '未登记'], ['是否返修', record.repair ?? '未登记'], ['首轮企微发送人ID', record.firstWecomSenderId ?? '未记录'], ['规则包', record.rulePackage ?? '未绑定'], ['状态', statusLabels[record.status]], ['工单状态', record.ticketStatus], ['结果质量', record.operationalQuality === 'usable' ? '可用' : record.operationalQuality === 'partial' ? '部分可用' : record.operationalQuality === 'unusable' ? '不可用' : '未评价'], ['轮次', `${record.turns} 轮`], ['工具调用', `${record.toolCalls} 次`], ['工具错误', `${record.toolErrors} 次`], ['处理时长', formatDuration(record.totalDurationMs)]].map(([label, value]) => <div key={label}><div style={{ color: colors.muted, fontSize: 11 }}>{label}</div><div style={{ fontWeight: 700, marginTop: 4, overflowWrap: 'anywhere' }}>{value}</div></div>)}</div><div style={{ marginTop: 22, borderTop: `1px solid ${colors.line}`, paddingTop: 17 }}><div style={{ fontWeight: 750 }}>企微回答反馈</div><div style={{ color: colors.muted, marginTop: 6 }}>{feedbackText(record.feedbacks)} · 共 {record.feedbacks.length} 次</div>{record.feedbacks.length > 0 && <div style={{ maxHeight: 190, overflowY: 'auto' }}>{record.feedbacks.slice().reverse().map((feedback, index) => <div key={`${feedback.id ?? 'feedback'}-${index}`} style={{ marginTop: 10, padding: 10, background: '#f8f9fc', borderRadius: 8 }}><strong>{feedback.rating === 'accurate' ? '准确' : feedback.rating === 'inaccurate' ? '不准确' : feedback.rating === 'cancelled' ? '取消反馈' : '未知反馈'}</strong><span style={{ color: colors.muted, marginLeft: 8 }}>{formatTime(feedback.createdAt)}</span>{feedback.reasons.length > 0 && <div style={{ color: colors.muted, marginTop: 5, overflowWrap: 'anywhere' }}>原因：{feedback.reasons.join('、')}</div>}{feedback.content !== undefined && <div style={{ marginTop: 5, overflowWrap: 'anywhere' }}>{feedback.content}</div>}</div>)}</div>}</div></div><div><LabelsEditor record={record} labels={labels} onSaved={onSaved} />{record.lastError !== undefined && <div style={{ marginTop: 16, padding: 13, borderRadius: 8, background: '#fff0f1', color: colors.red, fontSize: 12, overflowWrap: 'anywhere' }}>最近错误：{record.lastError}</div>}</div></div></section></div></div> }

function LabelsEditor({ record, labels, onSaved }: { record: RecordRow; labels: IssueLabelDefinition[]; onSaved: (record: RecordRow) => void }) { const [owner, setOwner] = useState(record.responsiblePerson ?? ''); const [ownerGroup, setOwnerGroup] = useState(record.responsibleGroup ?? ''); const [selected, setSelected] = useState<string[]>(record.issueLabels); const [ticketStatus, setTicketStatus] = useState(record.ticketStatus); const [nextAction, setNextAction] = useState(record.nextAction ?? ''); const [review, setReview] = useState<SessionReview>(() => Object.fromEntries([...REVIEW_TEXT_FIELDS, ...REVIEW_ACCURACY_FIELDS].map(([key]) => [key, record[key] ?? (REVIEW_ACCURACY_FIELDS.some(([field]) => field === key) ? null : '')]))); const [saved, setSaved] = useState(false); const [saving, setSaving] = useState(false); const save = async () => { setSaved(false); setSaving(true); try { const response = await fetch('/api/session-bi/ticket', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: record.sessionId, responsiblePerson: owner, responsibleGroup: ownerGroup, status: ticketStatus, labels: selected, nextAction, ...review }) }); if (!response.ok) throw new Error(`保存失败：${await response.text() || `HTTP ${response.status}`}`); const updated = await response.json() as RecordRow; onSaved(updated); setSaved(true) } catch (error) { window.alert(String(error instanceof Error ? error.message : error)) } finally { setSaving(false) } }; return <div style={{ marginTop: 2 }}><div style={{ fontWeight: 750, marginBottom: 9 }}>责任人与运营跟进</div><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}><input value={owner} onChange={event => setOwner(event.target.value)} placeholder="责任人" style={inputStyle(185)} /><input value={ownerGroup} onChange={event => setOwnerGroup(event.target.value)} placeholder="责任人小组" style={inputStyle(185)} /></div><div style={{ display: 'flex', gap: 8, marginBottom: 9 }}><select value={ticketStatus} onChange={event => setTicketStatus(event.target.value as RecordRow['ticketStatus'])} style={{ ...inputStyle(190), flex: '0 0 190px', marginBottom: 0 }}><option value="new">待分析</option><option value="analyzing">分析中</option><option value="waiting-material">待补充材料</option><option value="waiting-validation">待验证</option><option value="resolved">已解决</option><option value="closed-unresolved">关闭未解决</option></select><input value={nextAction} onChange={event => setNextAction(event.target.value)} placeholder="下一步动作（可选）" style={{ ...inputStyle(0), flex: 1, minWidth: 0, boxSizing: 'border-box', marginTop: 0 }} /></div><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 6 }}>{labels.map(label => <label key={label.key} style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 12 }}><input type="checkbox" checked={selected.includes(label.key)} onChange={event => setSelected(value => event.target.checked ? [...value, label.key] : value.filter(item => item !== label.key))} />{label.name}</label>)}</div><ReviewEditor review={review} onChange={value => { setReview(value); setSaved(false) }} /><button disabled={saving} onClick={() => void save()} style={{ ...buttonStyle(true), marginTop: 10 }}>{saving ? '保存中…' : '保存运营状态'}</button>{saved && <span role="status" style={{ color: colors.green, marginLeft: 10 }}>已保存</span>}</div> }

const reviewLabelStyle: CSSProperties = { display: 'grid', gap: 5, fontSize: 12 }
const reviewCardStyle: CSSProperties = { background: '#f8f9fc', borderRadius: 8, padding: '10px 12px', display: 'grid', gap: 8, alignContent: 'start' }
const reviewTextareaStyle: CSSProperties = { ...inputStyle(0), width: '100%', maxWidth: '100%', height: 'auto', minHeight: 56, maxHeight: 170, boxSizing: 'border-box', padding: 8, lineHeight: 1.5, resize: 'vertical', overflowY: 'auto' }

function ReviewEditor({ review, onChange }: { review: SessionReview; onChange: (value: SessionReview) => void }) {
  const [kbCaseIdKey, kbCaseIdLabel, kbCaseIdMaxLength] = REVIEW_TEXT_FIELDS[0]
  const [kbReasonKey, kbReasonLabel, kbReasonMaxLength] = REVIEW_TEXT_FIELDS[1]
  const [issueLabelNoteKey, issueLabelNoteLabel, issueLabelNoteMaxLength] = REVIEW_TEXT_FIELDS[4]
  const [expandedKey, setExpandedKey] = useState<keyof SessionReview | undefined>()
  const expandedField = expandedKey === undefined ? undefined : REVIEW_TEXT_FIELDS.find(([key]) => key === expandedKey)
  const updateText = (key: keyof SessionReview, value: string) => onChange({ ...review, [key]: value })
  const textField = (key: keyof SessionReview, label: string, maxLength: number, rows = 2): React.ReactNode => <label style={reviewLabelStyle}>{label}<div style={{ position: 'relative' }}><textarea value={typeof review[key] === 'string' ? review[key] : ''} maxLength={maxLength} rows={rows} onChange={event => updateText(key, event.target.value)} style={reviewTextareaStyle} /><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}><span style={{ color: colors.muted, fontSize: 10 }}>{(typeof review[key] === 'string' ? review[key] : '').length.toLocaleString()} / {maxLength.toLocaleString()} 字</span>{(typeof review[key] === 'string' ? review[key] : '').length > 120 && <button type="button" onClick={() => setExpandedKey(key)} style={{ border: 0, padding: 0, background: 'transparent', color: colors.blue, fontSize: 11 }}>展开全部内容 ↗</button>}</div></div></label>
  return <fieldset style={{ border: 0, borderTop: `1px solid ${colors.line}`, margin: '14px 0 0', padding: '14px 0 0' }}>
    <legend style={{ fontWeight: 750 }}>知识关联与首轮评价</legend>
    <div style={{ ...reviewCardStyle, marginBottom: 10 }}>{textField(issueLabelNoteKey, issueLabelNoteLabel, issueLabelNoteMaxLength, 3)}</div>
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ ...reviewCardStyle, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, alignItems: 'start', overflow: 'hidden' }}>
        <label style={{ ...reviewLabelStyle, minWidth: 0 }}>{kbCaseIdLabel}<input value={review[kbCaseIdKey] ?? ''} maxLength={kbCaseIdMaxLength} onChange={event => onChange({ ...review, [kbCaseIdKey]: event.target.value })} style={{ ...inputStyle(0), width: '100%', minWidth: 0, boxSizing: 'border-box' }} /></label>
        <div style={{ minWidth: 0 }}>{textField(kbReasonKey, kbReasonLabel, kbReasonMaxLength)}</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
        {REVIEW_ACCURACY_FIELDS.map(([key, label], index) => {
          const [reasonKey, reasonLabel, maxLength] = REVIEW_TEXT_FIELDS[index + 2]!
          return <div key={key} style={reviewCardStyle}>
            <label style={reviewLabelStyle}>{label}<select value={review[key] === true ? 'true' : review[key] === false ? 'false' : ''} onChange={event => onChange({ ...review, [key]: event.target.value === '' ? null : event.target.value === 'true' })} style={{ ...inputStyle(0), width: '100%' }}><option value="">未评价</option><option value="true">准确</option><option value="false">不准确</option></select></label>
            {textField(reasonKey, reasonLabel, maxLength)}
          </div>
        })}
      </div>
    </div>
    {expandedField !== undefined && expandedKey !== undefined && <ExpandedReviewField label={expandedField[1]} value={typeof review[expandedKey] === 'string' ? review[expandedKey] : ''} maxLength={expandedField[2]} onChange={value => updateText(expandedKey, value)} onClose={() => setExpandedKey(undefined)} />}
  </fieldset>
}

function ExpandedReviewField({ label, value, maxLength, onChange, onClose }: { label: string; value: string; maxLength: number; onChange: (value: string) => void; onClose: () => void }): React.ReactNode {
  return <div role="presentation" onClick={event => { if (event.target === event.currentTarget) onClose() }} style={{ position: 'fixed', inset: 0, zIndex: 30, background: 'rgba(13,22,39,.42)', display: 'grid', placeItems: 'center', padding: 20 }}><div role="dialog" aria-modal="true" aria-label={`${label}全文编辑`} style={{ width: 'min(760px, 100%)', maxHeight: 'min(720px, 92vh)', overflow: 'auto', background: '#fff', borderRadius: 13, padding: 22, boxShadow: '0 24px 70px rgba(18,29,51,.3)' }}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}><strong style={{ fontSize: 16 }}>{label}</strong><button type="button" onClick={onClose} aria-label="关闭全文编辑" style={{ border: 0, background: '#f3f5f8', color: colors.muted, borderRadius: 7, width: 30, height: 30, fontSize: 20 }}>×</button></div><textarea autoFocus value={value} maxLength={maxLength} onChange={event => onChange(event.target.value)} style={{ ...reviewTextareaStyle, minHeight: 300, maxHeight: '55vh', resize: 'vertical' }} /><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 7, color: colors.muted, fontSize: 11 }}><span>完整内容编辑不会改变其他运营字段</span><span>{value.length.toLocaleString()} / {maxLength.toLocaleString()} 字</span></div><div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button type="button" onClick={onClose} style={{ ...buttonStyle(true), padding: '8px 15px' }}>完成</button></div></div></div>
}

function viewTitle(view: string): string { return ({ overview: '会话运营总览', ledger: '日志分析会话台账', repair: '返修会话', cases: '诊断案件', teams: '团队分析', efficiency: '效率趋势', rules: '规则包管理', metrics: '指标配置' } as Record<string, string>)[view] ?? '会话运营 BI' }
function viewSubtitle(view: string): string { return ({ overview: '跟踪日志分析会话的接入、处理与交付状态', ledger: '按业务登记信息和会话状态管理日志分析会话', repair: '独立查看工单返修转发会话、连接和送达状态', cases: '查看持久化的诊断运行、报告版本与交付状态', teams: '比较不同责任人小组的工作负载和完成率', efficiency: '观察响应、处理时长和交付质量变化', rules: '查看可用版本并选择新会话的默认规则包', tags: '统一缺口、质量和交付标签，驱动后续运营改进', metrics: '定义运营总览和分析页面使用的统计口径' } as Record<string, string>)[view] ?? '' }
function buttonStyle(primary: boolean): React.CSSProperties { return { border: `1px solid ${primary ? colors.blue : colors.line}`, background: primary ? colors.blue : '#fff', color: primary ? '#fff' : colors.ink, borderRadius: 8, padding: '9px 14px', fontWeight: 700, cursor: 'pointer' } }
function pageButtonStyle(disabled: boolean): React.CSSProperties { return { ...buttonStyle(false), padding: '5px 10px', opacity: disabled ? .45 : 1, cursor: disabled ? 'default' : 'pointer' } }
function inputStyle(width: number): React.CSSProperties { return { width, height: 34, border: `1px solid ${colors.line}`, borderRadius: 7, padding: '0 10px', color: colors.ink, background: '#fff' } }
const thStyle: React.CSSProperties = { textAlign: 'left', color: '#7f8ba0', fontSize: 11, fontWeight: 750, background: '#fbfcfe', padding: '12px 18px', borderBottom: `1px solid ${colors.line}`, whiteSpace: 'nowrap' }
const tdStyle: React.CSSProperties = { padding: '14px 18px', borderBottom: '1px solid #f0f2f6', verticalAlign: 'middle', fontSize: 12 }
function formatTime(value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '—'
  return new Date(value).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
function formatDuration(value: number | undefined): string { return value === undefined ? '进行中' : `${Math.round(value / 60000)} 分钟` }
function feedbackText(feedbacks: RecordRow['feedbacks']): string { const accurate = feedbacks.filter(item => item.rating === 'accurate').length; const inaccurate = feedbacks.filter(item => item.rating === 'inaccurate').length; return feedbacks.length === 0 ? '未反馈' : `准确 ${accurate} / 不准确 ${inaccurate}` }

function RepairDetail({ record, onClose }: { record: RecordRow; onClose: () => void }) {
 return <div style={{ position: 'fixed', inset: 0, background: 'rgba(13,22,39,.35)', zIndex: 10 }} onClick={event => { if (event.target === event.currentTarget) onClose() }}><div role="dialog" aria-label="返修会话详情" style={{ position: 'absolute', top: 0, right: 0, width: 'min(760px, 100%)', height: '100%', boxSizing: 'border-box', background: '#fff', padding: '26px 30px 42px', overflow: 'auto' }}><button onClick={onClose} aria-label="关闭返修会话详情" style={{ float: 'right', border: 0, background: '#f3f5f8', borderRadius: 7, width: 34, height: 34, fontSize: 22, color: colors.muted }}>×</button><div style={{ color: colors.amber, fontSize: 11, fontWeight: 750 }}>REPAIR SESSION</div><h2 style={{ fontSize: 20, margin: '10px 0 5px' }}>返修会话 · {ticketIdOf(record.directory) ?? '未登记'}</h2><code style={{ color: colors.muted, fontSize: 11 }}>{record.sessionId}</code><div style={{ marginTop: 22, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>{[['原群', record.repairGroupId ?? '未记录'], ['发起人', record.firstWecomSenderId ?? '未记录'], ['状态', statusLabels[record.status]], ['远端 Windows Session', record.repairRemoteSessionId ?? '未确认'], ['固定工作区', 'Windows 返修固定工作区'], ['最近活动', formatTime(record.updatedAt)], ['最近消息', record.problemDescription ?? '未记录'], ['最近错误', record.lastError ?? '无']].map(([label, value]) => <div key={label}><div style={{ color: colors.muted, fontSize: 11 }}>{label}</div><div style={{ marginTop: 5, fontWeight: 700, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{value}</div></div>)}</div><div style={{ marginTop: 24, fontWeight: 750 }}>转发时间线</div><div style={{ marginTop: 8, display: 'grid', gap: 8 }}>{(record.repairTimeline ?? []).map((item, index) => <div key={`${item.at}-${index}`} style={{ padding: 10, borderRadius: 8, background: item.direction === 'outbound' ? '#fff8e8' : '#f5f7fb', fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><div style={{ color: colors.muted, fontSize: 11 }}>{item.direction === 'outbound' ? 'Windows DSH 回显' : `企微输入${item.actor ? ` · ${item.actor}` : ''}`} · {formatTime(item.at)}{item.requestId ? ` · requestId ${item.requestId}` : ''}{item.eventId ? ` · eventId ${item.eventId}` : ''}{item.deliveryStatus ? ` · ${item.deliveryStatus}` : ''}{item.attempts ? ` · ${item.attempts} 次` : ''}</div><div style={{ marginTop: 4 }}>{item.text}</div></div>)}</div><div style={{ marginTop: 24, padding: 14, background: '#fff8e8', borderRadius: 9, color: colors.amber, fontSize: 12 }}>平台仅负责消息转发。实际返修单数量、业务状态和结果以 Windows DSH 原始回显为准；本页面为只读观察入口。</div></div></div>
}
