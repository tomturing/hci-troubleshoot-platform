import { bridgeConfig, readResult } from './windows-provider.mjs'

export const ticketPattern = /^Q\d{8,32}$/u

export function ticketFromDirectory(directory) {
  const ticket = typeof directory === 'string' ? directory.split(/[\\/]/u).at(-1) : undefined
  return ticketPattern.test(ticket ?? '') ? ticket : undefined
}

export function classifyRepair(body, ticketId) {
  const sessionId = typeof body?.sessionId === 'string' && /^[a-f0-9-]{36}$/u.test(body.sessionId) ? body.sessionId : undefined
  if (body?.interaction === true) return { status: 'abnormal', reason: 'interaction', sessionId }
  if (body?.stopReason !== 'completed' || !sessionId || typeof body.text !== 'string') {
    return { status: 'abnormal', reason: 'remote_incomplete', sessionId }
  }
  const text = body.text.trim()
  if ([`返修成功 ${ticketId}`, `返修工单${ticketId}成功`, '返修成功'].includes(text)) return { status: 'succeeded', sessionId }
  if ([`返修失败 ${ticketId}`, `返修工单${ticketId}失败`, '返修失败'].includes(text)) return { status: 'failed', reason: 'remote_failed', sessionId }
  return { status: 'abnormal', reason: 'unconfirmed_result', sessionId }
}

export function repairPollInterval(env = process.env) {
  const raw = env.HCI_WINDOWS_REPAIR_POLL_INTERVAL_MS
  if (raw === undefined || raw === '') return 10_000
  const interval = Number(raw)
  if (!Number.isSafeInteger(interval) || interval < 1000 || interval > 300_000) {
    throw new Error('HCI_WINDOWS_REPAIR_POLL_INTERVAL_MS 必须是 1000–300000 毫秒的整数')
  }
  return interval
}

export function repairClient(config, fetcher = fetch, pollIntervalMs) {
  const resolvedConfig = config === undefined ? bridgeConfig() : config
  if (!resolvedConfig) return undefined
  const interval = pollIntervalMs ?? repairPollInterval()
  return async (job, signal) => {
    if (signal.aborted) return { status: 'abnormal', reason: 'interrupted' }
    const endpoint = resolvedConfig.url.replace(/\/tasks$/u, '/repairs') + '/' + job.id
    const traceId = job.id.replaceAll('-', '')
    const headers = { authorization: `Bearer ${resolvedConfig.token}`, traceparent: `00-${traceId}-${traceId.slice(0, 16)}-01` }
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(10_000)])
    try {
      const response = await fetcher(endpoint, {
        method: 'PUT', redirect: 'error', signal: requestSignal,
        headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ ticketId: job.ticket_id }),
      })
      if (response.status !== 202 && response.status !== 200) {
        await response.body?.cancel()
        return { status: 'abnormal', reason: `http_${response.status}` }
      }
      const accepted = await readResult(response)
      if (accepted.sessionId !== job.id) return { status: 'abnormal', reason: 'remote_session_mismatch' }
      if (accepted.status !== 'running') return classifyRepair(accepted, job.ticket_id)
    } catch {
      // 首次受理未建立连接时无法确认 Windows 是否接收任务，立即标记异常，避免错误地址让企微任务长期悬挂。
      return { status: 'abnormal', reason: signal.aborted ? 'interrupted' : 'transport_acceptance_unknown' }
    }
    const expiresAt = Date.now() + 24 * 60 * 60 * 1000
    while (!signal.aborted && Date.now() < expiresAt) {
      try {
        const response = await fetcher(endpoint, { method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(10_000) })
        if (response.status === 200) {
          const body = await readResult(response)
          if (body.sessionId !== job.id) return { status: 'abnormal', reason: 'remote_session_mismatch' }
          if (body.status !== 'running') return classifyRepair(body, job.ticket_id)
        } else {
          await response.body?.cancel()
          if (response.status === 404) return { status: 'abnormal', reason: 'remote_task_missing' }
        }
      } catch { /* 临时网络中断后继续查询已受理的任务。 */ }
      await new Promise(resolve => {
        const stop = () => { clearTimeout(timer); signal.removeEventListener('abort', stop); resolve() }
        const timer = setTimeout(stop, interval)
        signal.addEventListener('abort', stop, { once: true })
      })
    }
    return { status: 'abnormal', reason: signal.aborted ? 'interrupted' : 'deadline' }
  }
}

/**
 * 按工单复用 Windows DSH 会话的转发客户端。
 * PUT 只负责首次建立工单会话，POST 继续向同一会话发送后续企微消息；
 * Windows 是否创建一张或多张实际返修单不在平台侧解释。
 */
export function repairSessionClient(config, fetcher = fetch) {
  const resolvedConfig = config === undefined ? bridgeConfig() : config
  if (!resolvedConfig) return undefined
  const send = async ({ ticketId, requestId, message, existing = false }, signal) => {
    if (!ticketPattern.test(ticketId)) return { status: 'abnormal', reason: 'invalid_ticket' }
    if (signal.aborted) return { status: 'abnormal', reason: 'interrupted' }
    const endpoint = resolvedConfig.url.replace(/\/tasks$/u, '/repair-sessions') + '/' + ticketId
    const traceId = requestId.replaceAll('-', '').slice(0, 32).padEnd(32, '0')
    const headers = {
      authorization: `Bearer ${resolvedConfig.token}`,
      traceparent: `00-${traceId}-${traceId.slice(0, 16)}-01`,
      'content-type': 'application/json',
    }
    try {
      const response = await fetcher(endpoint, {
        method: existing ? 'POST' : 'PUT', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
        headers, body: JSON.stringify({ requestId, message }),
      })
      const body = response.body === undefined ? {} : await readResult(response, 512 * 1024)
      if (response.status !== 200 && response.status !== 202) {
        return { status: 'abnormal', reason: `http_${response.status}`, ...(body && typeof body === 'object' ? body : {}) }
      }
      if (body?.status === 'error') return { status: 'abnormal', reason: body.reason ?? 'remote_message_rejected', ...(body && typeof body === 'object' ? body : {}) }
      if (typeof body?.sessionId !== 'string') return { status: 'abnormal', reason: 'remote_session_missing' }
      return { status: 'accepted', ticket: ticketId, sessionId: body.sessionId, ...(typeof body.text === 'string' ? { text: body.text } : {}), ...(body.stopReason ? { stopReason: body.stopReason } : {}) }
    } catch {
      return { status: 'abnormal', reason: signal.aborted ? 'interrupted' : 'transport_acceptance_unknown' }
    }
  }
  send.status = async ({ ticketId }, signal) => {
    if (!ticketPattern.test(ticketId)) return { status: 'abnormal', reason: 'invalid_ticket' }
    const endpoint = resolvedConfig.url.replace(/\/tasks$/u, '/repair-sessions') + '/' + ticketId
    try {
      const response = await fetcher(endpoint, { method: 'GET', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]), headers: { authorization: `Bearer ${resolvedConfig.token}` } })
      if (response.status === 404) return { status: 'not_found', ticket: ticketId }
      const body = await readResult(response, 512 * 1024)
      return response.ok ? { status: 'accepted', ticket: ticketId, ...body } : { status: 'abnormal', reason: `http_${response.status}`, ...body }
    } catch {
      return { status: 'abnormal', reason: signal.aborted ? 'interrupted' : 'transport' }
    }
  }
  send.ack = async ({ ticketId, ids }, signal) => {
    const endpoint = resolvedConfig.url.replace(/\/tasks$/u, '/repair-sessions') + '/' + ticketId + '/ack'
    try {
      const response = await fetcher(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]), headers: { authorization: `Bearer ${resolvedConfig.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ ids }) })
      const body = await readResult(response)
      return response.ok ? { status: 'accepted', ...body } : { status: 'abnormal', reason: `http_${response.status}`, ...body }
    } catch {
      return { status: signal.aborted ? 'interrupted' : 'transport' }
    }
  }
  return send
}
