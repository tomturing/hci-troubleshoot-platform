import { useEffect, useState, type CSSProperties } from 'react'

interface ConversationEventRow {
  type: string
  time?: number
  reason?: string
  blocks: Array<{ type: string; text?: string; name?: string; arguments?: string }>
}

export function ConversationPane({ sessionId, colors, formatTime }: { sessionId: string; colors: Record<string, string>; formatTime: (value: number) => string }) {
  const [events, setEvents] = useState<ConversationEventRow[]>([])
  const [error, setError] = useState<string>()
  useEffect(() => {
    let active = true
    fetch('/api/session-bi/conversation?sessionId=' + encodeURIComponent(sessionId), { credentials: 'same-origin', cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('会话读取失败（HTTP ' + response.status + '）')
        return response.json() as Promise<{ events: ConversationEventRow[] }>
      })
      .then(value => { if (active) setEvents(value.events) })
      .catch(reason => { if (active) setError(String(reason.message ?? reason)) })
    return () => { active = false }
  }, [sessionId])
  return <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 14, background: '#fbfcfe' }}>
    {error !== undefined && <div style={{ color: colors.red, fontSize: 12 }}>{error}</div>}
    {events.length === 0 && error === undefined && <div style={{ color: colors.muted, fontSize: 12 }}>正在读取会话过程…</div>}
    <div style={{ display: 'grid', gap: 10 }}>
      {events.map((event, index) => <div key={event.type + '-' + index} style={{ background: '#fff', border: '1px solid ' + colors.line, borderRadius: 8, padding: '9px 11px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, color: colors.muted, fontSize: 10, marginBottom: 6 }}><span>{eventLabel(event)}</span><span>{event.time ? formatTime(event.time) : ''}</span></div>
        {event.blocks.map((block, blockIndex) => <div key={blockIndex} style={{ marginTop: blockIndex ? 7 : 0 }}>
          {block.type === 'tool-call' ? <><strong style={{ color: colors.purple, fontSize: 11 }}>工具：{block.name ?? '未命名'}</strong>{block.arguments && <pre style={preStyle}>{block.arguments}</pre>}</>
            : block.type === 'tool-result' ? <pre style={{ ...preStyle, color: '#59677d' }}>{block.text ?? ''}</pre>
              : block.text && <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12, lineHeight: 1.55 }}>{block.text}</div>}
        </div>)}
      </div>)}
    </div>
  </div>
}

function eventLabel(event: ConversationEventRow): string {
  if (event.type === 'user/message') return '用户消息'
  if (event.type === 'assistant/message') return event.blocks.some(block => block.type === 'reasoning') ? '模型思考与回复' : '模型回复'
  if (event.type === 'tool/call') return '工具调用'
  if (event.type === 'tool/result') return event.reason === 'error' ? '工具错误' : '工具结果'
  if (event.type === 'turn/end') return '本轮结束' + (event.reason ? '：' + event.reason : '')
  return event.type
}

const preStyle: CSSProperties = { margin: '6px 0 0', padding: 8, background: '#f5f7fb', borderRadius: 6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 10, maxHeight: 180, overflowY: 'auto' }
