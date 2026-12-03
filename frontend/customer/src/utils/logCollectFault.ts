/**
 * 客户侧报错文案的唯一出口。
 *
 * 格式固定为「组件标签：问题描述；建议动作」。三段五组件、问题描述、建议动作
 * 全部来自 contracts/log_collect_display.json 的 codegen 产物，前端不另写第二份；
 * 管理员侧另用 faultDetail() 取判据、证据与调用链。
 *
 * 为什么不逐处手写文案：同一句 x509 错误曾在横幅、弹框、重试提示里出现三种
 * 说法，客户截图回来仍要人肉反查是哪一层。统一出口后，任何报错都能一眼定界。
 */
import { ElMessage } from 'element-plus'
import { FAULT_CATALOG, FAULT_DEFAULT_CODE, UI_TEXT, classifyFault, formatFaultText } from '@hci/shared'

/**
 * 让异常对象自带规范错误码。
 *
 * 为什么必须挂在 Error 上而不是靠调用点逐个传：桥侧失败是 throw 出来的，码在
 * 异常链里天然会丢；调用点只能拿到 message，于是退回关键词猜测——而 message
 * 往往是**平台自己写的解释文案**，里面提到"磁盘空间不足""超时"这类词，猜出来
 * 的码与真实原因无关（Q2026120301306：文案里一句"常见原因可能是磁盘满"，被归类成
 * LC-HCI-002，页面顶部弹出「HCI环境：HCI磁盘空间不足；请联系管理员确认/sf可用空间」
 * （该横幅原文，现行文案已改为指引检查 /sf/data/local 并精简专项），而节点 df 可用
 * 24G、全程无 ENOSPC）。
 * 码跟着异常走，任何 catch 都能拿到权威归因。
 */
export type FaultCodedError = Error & { errorCode?: string }

export function withFaultCode(error: unknown, code?: string | null): FaultCodedError {
  const err: FaultCodedError = error instanceof Error ? error : new Error(String(error ?? ''))
  const key = String(code || '').trim().toUpperCase()
  if (key && key in FAULT_CATALOG) err.errorCode = key
  return err
}

/** 取异常上携带的权威码；没有则返回空串。 */
export function faultCodeOf(error: unknown): string {
  const code = (error as FaultCodedError | null | undefined)?.errorCode
  return typeof code === 'string' ? code.trim().toUpperCase() : ''
}

/** 已知错误码优先（调用点比文本更清楚是哪一段），否则按契约关键词归类。 */
export function customerFaultText(error: unknown, preferredCode?: string | null): string {
  // 优先级：调用点显式给的码 > 异常自带的码 > 文本关键词归类。
  // 异常自带的码是桥/后端的归因结论，永远比"从说明文案里猜"可靠。
  const authoritative = faultCodeOf(error)
  for (const code of [preferredCode, authoritative]) {
    const key = String(code || '').trim().toUpperCase()
    if (key && key in FAULT_CATALOG) return formatFaultText(key)
  }
  const guessed = classifyFault(error)
  // 没有权威码时，不能把「未命中关键词」说成「平台没给码」：
  // 诊断卡与任务详情里已有完整原因，这里只引导去看，不编造结论。
  if (guessed === FAULT_DEFAULT_CODE) return UI_TEXT.fallback.no_code
  return formatFaultText(guessed)
}

/** 常驻错误提示的句柄：调用方可精准关闭本次错误，不能用 closeAll 误伤其他提示。 */
export type CustomerFaultToast = ReturnType<typeof ElMessage.error>

/** 链路故障弹框：客户截图反馈时，这一行就是定位所需的全部信息。 */
export function showCustomerFault(
  error: unknown,
  preferredCode?: string | null,
): CustomerFaultToast {
  return ElMessage.error(customerFaultText(error, preferredCode))
}
