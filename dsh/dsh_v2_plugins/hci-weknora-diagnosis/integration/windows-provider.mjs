import { randomBytes, randomUUID } from 'node:crypto'

export const name = 'hci-windows-subagent-provider'
export const inject = ['subagents']
export const providerName = 'windows-dsh'
export const maxQuestionLength = 1000
const stopReasons = new Set(['completed', 'aborted', 'error', 'max-tokens', 'refusal'])

export async function readResult(response, maxBytes = 64 * 1024) {
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.byteLength
    if (bytes > maxBytes) throw new Error('Windows DSH 响应过大')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function bridgeConfig(env = process.env) {
  const address = env.HCI_WINDOWS_SUBAGENT_URL?.trim()
  if (!address) return undefined
  const url = new URL(address)
  const token = env.HCI_WINDOWS_SUBAGENT_TOKEN
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash
    || !/\/v1\/tasks\/?$/.test(url.pathname)) {
    throw new Error('HCI_WINDOWS_SUBAGENT_URL 必须是无凭据和参数、以 /v1/tasks 结尾的 HTTP 或 HTTPS 地址')
  }
  if (!token || !/^[A-Za-z0-9_-]{32,}$/.test(token)) {
    throw new Error('HCI_WINDOWS_SUBAGENT_TOKEN 必须至少包含 32 个 URL 安全字符')
  }
  return { url: url.href.replace(/\/$/, ''), token }
}

/** Windows 接入是可选能力，配置错误时由调用方禁用该能力并继续启动主流程。 */
export function optionalBridgeConfig(env = process.env) {
  try { return bridgeConfig(env) } catch { return undefined }
}

export function createProvider(config, logger, fetcher = fetch) {
  return {
    name: providerName,
    inheritsParentContext: false,
    capabilities: { agentOptions: false, agentPreset: false, outputSchema: false, depthLimit: false },
    async start(request) {
      request.signal.throwIfAborted()
      const [block] = request.prompt
      const question = request.prompt.length === 1 && block?.type === 'text' ? block.text.trim() : ''
      if (!question || question.length > maxQuestionLength) throw new Error('Windows 复核仅接受一条简短文本问题')
      const id = randomUUID()
      const traceId = id.replaceAll('-', '')
      const started = performance.now()
      const endpoint = `${config.url}/${id}`
      const headers = {
        authorization: `Bearer ${config.token}`,
        traceparent: `00-${traceId}-${randomBytes(8).toString('hex')}-01`,
      }
      const cancellation = new AbortController()
      const deadline = AbortSignal.timeout(75_000)
      const signal = AbortSignal.any([request.signal, cancellation.signal, deadline])
      let confirmed = false
      let disposal
      const result = (async () => {
        let stopReason = 'error'
        let output = []
        let diagnostic = 'Windows 复核请求失败'
        try {
          const response = await fetcher(endpoint, {
            method: 'PUT', headers: { ...headers, 'content-type': 'application/json' },
            body: JSON.stringify({ question }), signal, redirect: 'error',
          })
          if (!response.ok) {
            await response.body?.cancel()
            diagnostic = `Windows 复核返回 HTTP ${response.status}`
            if ([400, 401, 404, 405, 413, 429].includes(response.status)) confirmed = true
          } else {
            const body = await readResult(response)
            if (!stopReasons.has(body.stopReason) || typeof body.text !== 'string' || body.text.length > 8000) {
              throw new Error('Windows 复核响应格式无效')
            }
            confirmed = true
            stopReason = body.stopReason
            if (stopReason === 'completed' && body.text.trim()) output = [{ type: 'text', text: body.text }]
            else if (stopReason === 'completed') stopReason = 'error'
            diagnostic = `Windows 复核终态 ${stopReason}`
          }
        } catch {
          if (request.signal.aborted || cancellation.signal.aborted) stopReason = 'aborted'
          if (deadline.aborted) diagnostic = 'Windows 复核超时'
        }
        logger.info(`trace_id=${traceId} windows_subagent=${stopReason} duration_ms=${Math.round(performance.now() - started)} detail=${diagnostic}`)
        return { output, stopReason, ...(stopReason === 'completed' ? {} : { diagnostic }) }
      })()
      return {
        id, result,
        dispose() {
          disposal ??= (async () => {
            if (confirmed) return
            cancellation.abort()
            await result
            if (confirmed) return
            try {
              const response = await fetcher(endpoint, {
                method: 'DELETE', headers, signal: AbortSignal.timeout(5000), redirect: 'error',
              })
              await response.body?.cancel()
              if (response.status !== 204) throw new Error('取消未确认')
            } catch {
              logger.warn(`trace_id=${traceId} windows_subagent=cleanup_unconfirmed`)
              throw new Error('Windows 复核任务清理未确认')
            }
          })()
          return disposal
        },
      }
    },
  }
}

export function apply(ctx) {
  const config = bridgeConfig()
  if (config) ctx.subagents.registerProvider(createProvider(config, ctx.logger))
}
