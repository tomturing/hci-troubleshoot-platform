import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  countEvents, dialogTurns, eventKind, eventLabel, formatArguments, groupByTurn, isLifecycle,
  matchesFilter, previewText, type ConversationEventRow, type DialogTurn, type EventFilter,
} from './conversation-model.js'
import { renderMarkdown } from './markdown.js'

interface ConversationPaneProps {
  sessionId: string
  colors: Record<string, string>
  formatTime: (value: number) => string
}

const LONG_TEXT_LIMIT = 700

export function ConversationPane({ sessionId, colors, formatTime }: ConversationPaneProps) {
  const [events, setEvents] = useState<ConversationEventRow[]>([])
  const [error, setError] = useState<string>()
  const [tab, setTab] = useState<'dialog' | 'events'>('dialog')
  const [filter, setFilter] = useState<EventFilter>('all')
  const [query, setQuery] = useState('')
  const [showLifecycle, setShowLifecycle] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const bodyRef = useRef<HTMLDivElement>(null)
  const indexRef = useRef<Map<ConversationEventRow, number>>(new Map())

  useEffect(() => {
    let active = true
    fetch('/api/session-bi/conversation?sessionId=' + encodeURIComponent(sessionId), { credentials: 'same-origin', cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('会话读取失败（HTTP ' + response.status + '）')
        return response.json() as Promise<{ events: ConversationEventRow[] }>
      })
      .then(value => {
        if (!active) return
        setEvents(value.events)
        indexRef.current = new Map(value.events.map((event, index) => [event, index]))
      })
      .catch(reason => { if (active) setError(String(reason.message ?? reason)) })
    return () => { active = false }
  }, [sessionId])

  const counts = useMemo(() => countEvents(events), [events])
  const turns = useMemo(() => dialogTurns(events), [events])
  const visible = useMemo(
    () => events.filter(event => (showLifecycle || !isLifecycle(event)) && matchesFilter(event, filter, query)),
    [events, filter, query, showLifecycle],
  )
  const groups = useMemo(() => groupByTurn(visible), [visible])
  const keyOf = (event: ConversationEventRow) => `ev-${indexRef.current.get(event) ?? 0}`

  const toggle = (key: string) => setExpanded(previous => {
    const next = new Set(previous)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const expandAll = () => {
    if (expanded.size > 0) { setExpanded(new Set()); return }
    const keys = new Set<string>()
    events.forEach((event, index) => event.blocks.forEach((_, blockIndex) => keys.add(`ev-${index}-b${blockIndex}`)))
    setExpanded(keys)
  }

  const chips: Array<{ key: EventFilter; label: string; count: number }> = [
    { key: 'all', label: '全部', count: counts.all },
    { key: 'user', label: '用户', count: counts.user },
    { key: 'assistant', label: '模型', count: counts.assistant },
    { key: 'tool', label: '工具', count: counts.tool },
    { key: 'error', label: '错误', count: counts.error },
  ]

  return <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: '#fbfcfe', overflow: 'hidden' }}>
    <div style={{ flexShrink: 0, display: 'flex', gap: 2, padding: '7px 12px 0', background: '#fafbfd', borderBottom: `1px solid ${colors.line}` }}>
      <button onClick={() => setTab('dialog')} style={tabStyle(tab === 'dialog', colors)}>企微交互</button>
      <button onClick={() => setTab('events')} style={tabStyle(tab === 'events', colors)}>会话事件（含工具）</button>
    </div>
    {tab === 'dialog' && <div style={{ flexShrink: 0, padding: '8px 12px 0', color: colors.muted, fontSize: 11, lineHeight: 1.5 }}>
      只显示企微群真实发来的用户消息与不含工具调用的模型回复（诊断报告），Markdown 已渲染；系统设定、运行时上下文、工具调用与结果、思考过程均不展示。
    </div>}
    {tab === 'events' && <div style={{ flexShrink: 0, padding: '9px 12px', background: '#fff', borderBottom: `1px solid ${colors.line}` }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        {chips.map(chip => <button key={chip.key} onClick={() => setFilter(chip.key)} style={chipStyle(filter === chip.key, colors, chip.key === 'error' ? colors.red : colors.blue)}>
          {chip.label}<span style={{ marginLeft: 5, opacity: .65, fontSize: 10 }}>{chip.count}</span>
        </button>)}
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索消息 / 工具 / 参数" aria-label="搜索会话事件" style={{ flex: '1 1 150px', minWidth: 130, height: 28, border: `1px solid ${colors.line}`, borderRadius: 7, padding: '0 9px', color: colors.ink, background: '#fff', fontSize: 12 }} />
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 7, color: colors.muted, fontSize: 11 }}>
        <span>显示 {visible.length} / {events.length} 条</span>
        <button onClick={() => setShowLifecycle(value => !value)} style={linkButton(colors, showLifecycle)}>{showLifecycle ? '隐藏步骤事件' : '显示步骤事件'}</button>
        <button onClick={expandAll} style={linkButton(colors, expanded.size > 0)}>{expanded.size > 0 ? '收起全文' : '展开全文'}</button>
        <button onClick={() => bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight })} style={linkButton(colors, false)}>跳到最新 ↓</button>
      </div>
    </div>}
    <div ref={bodyRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: tab === 'dialog' ? '14px 16px' : '0 12px 14px' }}>
      {error !== undefined && <div style={{ color: colors.red, fontSize: 12, padding: 12 }}>{error}</div>}
      {events.length === 0 && error === undefined && <div style={{ color: colors.muted, fontSize: 12, padding: 12 }}>正在读取会话过程…</div>}
      {tab === 'dialog' && events.length > 0 && <DialogView turns={turns} colors={colors} formatTime={formatTime} />}
      {tab === 'events' && <>
        {events.length > 0 && visible.length === 0 && <div style={{ color: colors.muted, fontSize: 12, padding: 12 }}>没有符合筛选条件的事件</div>}
        {groups.map(group => <div key={group.key} style={{ marginTop: 12 }}>
          <div style={{ position: 'sticky', top: 0, zIndex: 1, background: '#fbfcfe', padding: '6px 2px', color: colors.muted, fontSize: 11, fontWeight: 700, borderBottom: `1px solid ${colors.line}` }}>
            {group.turn === undefined ? '会话初始化' : `第 ${group.turn} 轮`}
            <span style={{ marginLeft: 8, fontWeight: 400 }}>{group.events.length} 条事件</span>
            {group.events[0]?.time !== undefined && <span style={{ marginLeft: 8, fontWeight: 400 }}>{formatTime(group.events[0].time)}</span>}
          </div>
          <div style={{ display: 'grid', gap: 7, marginTop: 7 }}>
            {group.events.map(event => <EventCard
              key={keyOf(event)}
              event={event}
              colors={colors}
              formatTime={formatTime}
              expanded={expanded}
              toggle={toggle}
              blockKey={(blockIndex: number) => `${keyOf(event)}-b${blockIndex}`}
            />)}
          </div>
        </div>)}
      </>}
    </div>
  </div>
}

function DialogView({ turns, colors, formatTime }: {
  turns: DialogTurn[]
  colors: Record<string, string>
  formatTime: (value: number) => string
}) {
  if (turns.length === 0) return <div style={{ color: colors.muted, fontSize: 12, padding: 12 }}>本次会话没有企微来回交互内容</div>
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
    {turns.map((turn, index) => <div key={index} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexDirection: turn.role === 'user' ? 'row-reverse' : 'row' }}>
      <div style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800, color: '#fff', background: turn.role === 'user' ? colors.blue : colors.green }}>
        {turn.role === 'user' ? '企' : '云'}
      </div>
      <div style={{ maxWidth: '80%', minWidth: 0, padding: '11px 14px', borderRadius: 10, border: `1px solid ${colors.line}`, background: turn.role === 'user' ? '#eef4ff' : '#fff', overflowWrap: 'anywhere' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 7, fontSize: 11, color: colors.muted }}>
          <b style={{ color: colors.ink, fontSize: 12 }}>{turn.role === 'user' ? '企微用户' : '云小服（模型回复）'}</b>
          <span>{turn.time ? formatTime(turn.time) : ''}</span>
        </div>
        <div style={{ fontSize: 13 }}>
          {turn.role === 'user'
            ? <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>{turn.text}</div>
            : renderMarkdown(turn.text, colors)}
        </div>
      </div>
    </div>)}
  </div>
}

function EventCard({ event, colors, formatTime, expanded, toggle, blockKey }: {
  event: ConversationEventRow
  colors: Record<string, string>
  formatTime: (value: number) => string
  expanded: Set<string>
  toggle: (key: string) => void
  blockKey: (index: number) => string
}) {
  if (isLifecycle(event)) {
    return <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 6px', color: colors.muted, fontSize: 11 }}>
      <span style={{ width: 4, height: 4, borderRadius: '50%', background: colors.line, flexShrink: 0 }} />
      <span>{eventLabel(event)}</span>
      <span style={{ marginLeft: 'auto' }}>{event.time ? formatTime(event.time) : ''}</span>
    </div>
  }
  const kind = eventKind(event)
  const accent = kind === 'error' ? colors.red : kind === 'user' ? colors.blue : kind === 'assistant' ? colors.purple : kind === 'tool' ? colors.amber : colors.muted
  return <div style={{ background: '#fff', border: `1px solid ${colors.line}`, borderLeft: `3px solid ${accent}`, borderRadius: 8, padding: '9px 11px' }}>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: event.blocks.length ? 7 : 0 }}>
      <span style={{ background: `${accent}18`, color: accent, borderRadius: 5, padding: '2px 6px', fontSize: 10, fontWeight: 700 }}>{eventLabel(event)}</span>
      {typeof event.step === 'number' && <span style={{ color: colors.muted, fontSize: 10 }}>Step {event.step}</span>}
      <span style={{ marginLeft: 'auto', color: colors.muted, fontSize: 10 }}>{event.time ? formatTime(event.time) : ''}</span>
    </div>
    {event.errorReason && <div style={{ color: colors.red, fontSize: 11, marginBottom: 6 }}>{event.errorReason}</div>}
    {event.blocks.map((block, blockIndex) => {
      const key = blockKey(blockIndex)
      if (block.type === 'tool-call') return <ToolCallBlock key={key} block={block} colors={colors} expanded={expanded.has(key)} onToggle={() => toggle(key)} />
      if (block.text) return <TextBlock key={key} text={block.text} colors={colors} label={block.type === 'reasoning' ? '思考' : undefined} expanded={expanded.has(key)} onToggle={() => toggle(key)} />
      return null
    })}
  </div>
}

function TextBlock({ text, colors, label, expanded, onToggle }: {
  text: string
  colors: Record<string, string>
  label?: string
  expanded: boolean
  onToggle: () => void
}) {
  const preview = previewText(text, LONG_TEXT_LIMIT)
  const isReasoning = label === '思考'
  const bodyStyle: CSSProperties = {
    whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12, lineHeight: 1.65,
    color: isReasoning ? colors.muted : colors.ink,
    background: isReasoning ? '#f8f9fc' : 'transparent',
    borderLeft: isReasoning ? `2px solid ${colors.line}` : undefined,
    padding: isReasoning ? '6px 9px' : 0,
    borderRadius: isReasoning ? 6 : 0,
    fontStyle: isReasoning ? 'italic' : 'normal',
  }
  return <div style={{ marginTop: 4 }}>
    {label && <div style={{ color: colors.muted, fontSize: 10, fontWeight: 700, marginBottom: 3 }}>{label}</div>}
    <div style={bodyStyle}>{expanded ? text : preview.text}{preview.truncated && !expanded ? ' …' : ''}</div>
    {preview.truncated && <button onClick={onToggle} style={linkButton(colors, expanded)}>{expanded ? '收起' : `展开全文（${preview.fullLength.toLocaleString()} 字）`}</button>}
  </div>
}

function ToolCallBlock({ block, colors, expanded, onToggle }: {
  block: { name?: string; arguments?: string }
  colors: Record<string, string>
  expanded: boolean
  onToggle: () => void
}) {
  const args = formatArguments(block.arguments)
  const preview = previewText(args, LONG_TEXT_LIMIT)
  return <div style={{ marginTop: 4, background: '#f7f8fb', borderRadius: 6, padding: '7px 9px' }}>
    <div style={{ color: colors.purple, fontSize: 11, fontWeight: 700 }}>工具：{block.name ?? '未命名'}</div>
    {args && <pre style={{ margin: '5px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 11, lineHeight: 1.55, color: '#475569', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }}>{expanded ? args : preview.text}{preview.truncated && !expanded ? ' …' : ''}</pre>}
    {preview.truncated && <button onClick={onToggle} style={linkButton(colors, expanded)}>{expanded ? '收起参数' : `展开参数（${preview.fullLength.toLocaleString()} 字）`}</button>}
  </div>
}

function chipStyle(active: boolean, colors: Record<string, string>, activeColor: string): CSSProperties {
  return { border: `1px solid ${active ? activeColor : colors.line}`, background: active ? activeColor : '#fff', color: active ? '#fff' : colors.ink, borderRadius: 6, padding: '5px 9px', fontSize: 11, fontWeight: 650, cursor: 'pointer' }
}

function linkButton(colors: Record<string, string>, active: boolean): CSSProperties {
  return { border: 0, padding: 0, background: 'transparent', color: active ? colors.blue : colors.muted, fontSize: 11, cursor: 'pointer', textDecoration: 'underline' }
}

function tabStyle(active: boolean, colors: Record<string, string>): CSSProperties {
  return { padding: '8px 14px', fontSize: 13, fontWeight: 650, color: active ? colors.blue : colors.muted, cursor: 'pointer', border: `1px solid ${active ? colors.line : 'transparent'}`, borderBottom: active ? '2px solid ' + colors.blue : '2px solid transparent', borderRadius: '8px 8px 0 0', background: active ? '#fff' : 'transparent' }
}
