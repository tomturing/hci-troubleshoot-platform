// 后端错误响应 → 可读文案的统一解析（纯前端逻辑，便于单测）。
//
// 背景：FastAPI 的 HTTPException.detail 既可能是字符串，也可能是结构化对象
// （如 422 {code, message, review:{issues:[...]}}），还可能是参数校验的**数组**
// （422 [{type, loc, msg, ctx:{error}, input}]）。若直接把对象/数组交给 UI，
// 真实失败原因会被整个吞掉：对象渲染成 [object Object]，数组更会被 Element Plus
// 的 normalizeOptions 当成 options 展开，`message` 落到默认空串，现场只剩一个
// 红色叉号、一个字都没有（2026-12-18「校验并预览」空弹框即此）。
// 这里按优先级提取人类可读信息，兜底才回退到 HTTP 状态码或调用点给的文案。

/** axios 在拿不到响应体时的通用文案：出现它说明共享拦截器没压出结构化原因，应继续下钻 detail。 */
const AXIOS_GENERIC = /^Request failed with status code\b/

export function resolveApiErrorMessage(
  errData: unknown,
  status: number,
  fallback = `HTTP ${status}`,
): string {
  const detail = (errData as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim()
  }
  // FastAPI 422 参数校验：detail 是数组，元素含 msg 或 ctx.error。
  // Pydantic v2 给 msg 加了 `Value error, ` 前缀，优先取 ctx.error 原文并去掉前缀。
  if (Array.isArray(detail)) {
    const texts = detail
      .map((item) => {
        const entry = item as { msg?: unknown; ctx?: { error?: unknown } } | null
        const raw = typeof entry?.ctx?.error === 'string' && entry.ctx.error.trim()
          ? entry.ctx.error
          : entry?.msg
        return typeof raw === 'string' ? raw.replace(/^Value error,\s*/, '').trim() : ''
      })
      .filter(Boolean)
    // 数组本身就走文案/兜底两条路，绝不落到下面的对象 JSON.stringify 分支
    return texts.length ? Array.from(new Set(texts)).join('；') : fallback
  }
  if (detail && typeof detail === 'object') {
    const record = detail as {
      message?: unknown
      review?: { issues?: Array<{ message?: unknown }> }
    }
    const reviewMsg = Array.isArray(record.review?.issues)
      ? record.review!.issues!.map((issue) => issue?.message).filter((m): m is string => Boolean(m)).join('；')
      : ''
    const message = typeof record.message === 'string' && record.message.trim() ? record.message.trim() : ''
    return message || reviewMsg || JSON.stringify(detail)
  }
  return fallback
}

/**
 * 请求错误（axios / 原生抛错）→ 可直接交给 ElMessage 的非空文案。
 *
 * 共享 axios 拦截器已把结构化错误压成 error.message；这里优先复用它，避免在
 * 每个 catch 块里各写一遍 `error.response.data.detail || error.message`——后者
 * 一旦拿到数组/对象 detail 就会产生空弹框或 [object Object]。
 */
export function resolveRequestError(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown } | null)?.message
  if (typeof message === 'string' && message.trim() && !AXIOS_GENERIC.test(message)) {
    return message.trim()
  }
  const response = (error as { response?: { data?: unknown; status?: number } } | null)?.response
  return resolveApiErrorMessage(response?.data, Number(response?.status) || 0, fallback)
}
