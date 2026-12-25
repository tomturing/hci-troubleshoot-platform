/**
 * acli 安装前的 HCI 版本门禁（前端强制确认弹框 + 未知保守放行 warn 留痕）。
 *
 * 第一性原理：版本来自节点只读文件（/sf/version 等），与 acli 是否安装无关；
 * acli 1.0.x 需要 HCI >= 6.3.0 才能可靠分发内置插件，低版本即使安装器
 * exit 0 也会留下 plugin/manifest 缺失的半残安装（Q2026122201451）。
 * 对抗性审查：三段主次版本按整数逐位比较（6.10.0 > 6.3.0，字典序会翻车），
 * 后缀 _R1/_CSSP4.0.12 仅用于展示；读不到版本时保守放行并记 warn，
 * 同源 WARN 由 bridge 同步落 bridge_execution_logs 供运营分析。
 */
import { ElMessageBox } from 'element-plus'

export const MIN_SUPPORTED_HCI_VERSION = '6.3.0'
export const HCI_VERSION_UNSUPPORTED_CODE = 'LC-INSTALL-013'
export const HCI_VERSION_COMMAND =
  "if [ -r /sf/version ]; then head -n 1 /sf/version; " +
  "elif [ -r /etc/version ]; then head -n 1 /etc/version; " +
  "elif [ -r /sf/version/bin/version.cfg ]; then grep -E '^(VERSION|ProductVersion)=' /sf/version/bin/version.cfg | head -n 2; fi"

export type HciVersionGateState = 'supported' | 'unsupported' | 'unknown'

export interface HciVersionGate {
  state: HciVersionGateState
  version: string
  required_version: string
}

const VERSION_PATTERN = /^\d+\.\d+\.\d+[A-Za-z0-9._-]*/
const MIN_MAJOR = 5
const MAX_LEN = 32

/** 与 bridge 同口径：取首个主版本 >= 5 的 x.y.z，保留 _R 补丁后缀。 */
export function parseHciVersionOutput(output: string): string {
  for (const raw of output.replace(/\r/g, '').split('\n')) {
    let line = raw.trim()
    if (!line) continue
    const eq = line.indexOf('=')
    if (eq > 0) {
      const key = line.slice(0, eq).trim()
      if (!/[ .]/.test(key)) line = line.slice(eq + 1).trim()
    }
    const match = line.match(VERSION_PATTERN)
    if (!match) continue
    if (Number(match[0].split('.')[0]) < MIN_MAJOR) continue
    return match[0].slice(0, MAX_LEN)
  }
  return ''
}

/** 按 major.minor.patch 整数逐位比较；返回 -1/0/1，无法解析返回 null。 */
export function compareHciVersion(version: string, required: string): number | null {
  const a = tripleOf(version)
  const b = tripleOf(required)
  if (!a || !b) return null
  for (let i = 0; i < 3; i += 1) {
    if (a[i] < b[i]) return -1
    if (a[i] > b[i]) return 1
  }
  return 0
}

/** 三态判定：未知不算不支持，由调用方保守放行并记 warn 上报。 */
export function evaluateHciVersion(version: string | null | undefined): HciVersionGate {
  const clean = typeof version === 'string' ? version.trim() : ''
  if (!clean) return { state: 'unknown', version: '', required_version: MIN_SUPPORTED_HCI_VERSION }
  const cmp = compareHciVersion(clean, MIN_SUPPORTED_HCI_VERSION)
  if (cmp === null) {
    return { state: 'unknown', version: clean, required_version: MIN_SUPPORTED_HCI_VERSION }
  }
  return {
    state: cmp < 0 ? 'unsupported' : 'supported',
    version: clean,
    required_version: MIN_SUPPORTED_HCI_VERSION,
  }
}

export interface HciVersionGateContext {
  caseId?: string
  nodeIp?: string
  traceId?: string
  action?: 'install' | 'reinstall' | 'retry' | 'case_create'
}

/** 门禁判定留痕：unknown 一律 WARN，便于与 bridge_execution_logs 对账。 */
export function reportHciVersionGate(gate: HciVersionGate, context: HciVersionGateContext = {}): void {
  const payload = {
    event: 'hci_version_gate',
    code: gate.state === 'unsupported' ? HCI_VERSION_UNSUPPORTED_CODE : undefined,
    ...gate,
    ...context,
  }
  if (gate.state === 'unknown') {
    console.warn('[hci-version-gate] 未读到 HCI 版本，保守放行并同步留痕', payload)
  } else if (gate.state === 'unsupported') {
    console.warn('[hci-version-gate] HCI 版本低于支持下限，已阻断', payload)
  }
}

/** 错误弹框正文：含实测版本、下限、影响与处置建议（用户确认口径）。 */
export function hciVersionUnsupportedMessage(version: string): string {
  return (
    `当前 HCI 版本：${version || '未知'}\n` +
    `acli 支持要求：HCI >= ${MIN_SUPPORTED_HCI_VERSION}\n\n` +
    '当前版本低于支持下限，无法安装 acli，也无法继续日志收集。' +
    '本次操作已阻断，节点未做任何变更。\n\n' +
    `处理建议：请先将集群升级至 HCI ${MIN_SUPPORTED_HCI_VERSION} 及以上版本，` +
    '再回到本页面执行「重新安装 / 重新采集」或 上升「人工处理」。'
  )
}

/**
 * 安装前强制门禁：支持直接放行；不支持弹必须确认才能关闭的错误框并抛错；
 * 未知保守放行并记 WARN（同一次探测的 WARN 由 bridge 同步上报）。
 */
export async function assertHciVersionSupported(
  hciVersion: string | null | undefined,
  context: HciVersionGateContext = {},
): Promise<HciVersionGate> {
  const gate = evaluateHciVersion(hciVersion)
  reportHciVersionGate(gate, context)
  if (gate.state === 'unsupported') {
    await ElMessageBox.alert(hciVersionUnsupportedMessage(gate.version), 'HCI 版本不支持安装 acli', {
      confirmButtonText: '我知道了',
      showCancelButton: false,
      showClose: false,
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'error',
    })
    const error = new Error(
      `HCI 版本低于 acli 支持下限（${gate.version} < ${MIN_SUPPORTED_HCI_VERSION}）：${HCI_VERSION_UNSUPPORTED_CODE}`,
    ) as Error & { code?: string }
    error.code = HCI_VERSION_UNSUPPORTED_CODE
    throw error
  }
  return gate
}

function tripleOf(version: string): [number, number, number] | null {
  const match = VERSION_PATTERN.exec(version.trim())
  if (!match) return null
  const parts = match[0].split('.')
  if (parts.length < 3) return null
  // 第三段可能带 _R1 / _CSSP4.0.12 后缀，只取前导数字。
  const patch = /^\d+/.exec(parts[2])?.[0] ?? ''
  const nums = [Number(parts[0]), Number(parts[1]), Number(patch)]
  if (nums.some((n) => !Number.isInteger(n) || n < 0)) return null
  return [nums[0], nums[1], nums[2]]
}
