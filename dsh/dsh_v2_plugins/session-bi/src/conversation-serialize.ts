// 会话事件的序列化：把 DSH 原始 SessionEvent 转成 BI 面板可渲染的事件行。
// 输入用结构化最小类型，便于 vitest 直接覆盖，不依赖 cordis / dsh-session 运行时。

export interface RawConversationEvent {
  type: string
  time: number
  data: unknown
}

export function serializeConversationEvent(event: RawConversationEvent): Record<string, unknown> {
  const data = (event.data ?? {}) as Record<string, unknown>
  const message = (data.message ?? data) as Record<string, unknown>
  const content = Array.isArray(message.content) ? message.content : []
  const blocks = content.map(block => {
    const value = block as Record<string, unknown>
    return {
      type: typeof value.type === 'string' ? value.type : 'unknown',
      text: typeof value.text === 'string' ? value.text.slice(0, 12000) : undefined,
      name: typeof value.name === 'string' ? value.name : undefined,
      arguments: typeof value.arguments === 'string' ? value.arguments.slice(0, 4000) : undefined,
    }
  })
  // tool/call 事件把工具名与原始参数放在事件 data 顶层，而不是 message.content。
  // 只读取 content 会把这类事件序列化成空 blocks，前端因此渲染出整列空白「工具调用」卡片。
  if (event.type === 'tool/call' && !blocks.some(block => block.type === 'tool-call')) {
    blocks.push({
      type: 'tool-call',
      text: undefined,
      name: typeof data.name === 'string' ? data.name : undefined,
      arguments: typeof data.arguments === 'string' ? data.arguments.slice(0, 4000) : undefined,
    })
  }
  const error = data.error as Record<string, unknown> | undefined
  const callId = typeof data.callId === 'string' ? data.callId
    : typeof message.toolCallId === 'string' ? message.toolCallId : undefined
  return {
    type: event.type,
    time: event.time,
    turn: typeof data.turn === 'number' ? data.turn : undefined,
    step: typeof data.step === 'number' ? data.step : undefined,
    callId,
    // tool/result 的失败信号在 message.isError / data.error，turn/end 的结束原因在 data.reason.kind。
    isError: message.isError === true || error !== undefined,
    errorReason: typeof error?.reason === 'string' ? error.reason
      : typeof error?.code === 'string' ? error.code : undefined,
    reason: typeof (data.reason as Record<string, unknown> | undefined)?.kind === 'string'
      ? (data.reason as Record<string, unknown>).kind : undefined,
    blocks,
  }
}
