/**
 * 日志收集「收集脚本」库管理端 API。
 *
 * 语义与默认场景完全一致：
 * - `customized=false` 的行是随镜像发布的平台默认快照，只读；
 * - 编辑任一行 → 生成新 revision（覆写内置脚本 / 平台新增脚本继续迭代）；
 * - 恢复默认 → 删除该 code 的全部覆写行，退回快照。
 *
 * 路径参数一律走 query：`code` 是节点文件名，基线里含子目录条目，
 * 塞进 path 段会被 URL 编码规则吃掉。
 *
 * 双架构（2026-12）：同一个 code 可以同时有 `x86_64` 与 `aarch64` 两份内容，
 * 版本键是 `(code, arch, revision)`。界面上仍然只显示「一个脚本」，
 * 变体挂在 `variants` 里——场景清单只写一个 path，架构由 bridge 按节点 uname 选。
 */
import { createApiClient } from '@hci/shared'
import { getAccessToken } from '@/utils/auth'

const client = createApiClient('/api/v1', undefined, getAccessToken)
const BASE = '/log-collect-scripts'

/** any = 架构无关（文本脚本的常态）；x86_64 / aarch64 = 架构专属（二进制）。 */
export type LogCollectScriptArch = 'any' | 'x86_64' | 'aarch64'

export interface LogCollectScriptVariant {
  arch: LogCollectScriptArch | string
  revision: number
  name: string
  interpreter: string
  content_bytes: number
  content_sha256: string
  binary: boolean
  enabled: boolean
  customized: boolean
  source: string
  updated_at?: string | null
  change_note?: string | null
}

export interface LogCollectScriptSummary {
  code: string
  name: string
  interpreter: string
  content_bytes: number
  content_sha256: string
  revision: number
  customized: boolean
  source: string
  enabled: boolean
  binary: boolean
  ref_usable: boolean
  in_baseline: boolean
  updated_at?: string | null
  change_note?: string | null
  /** 主变体架构（any 优先）；顶层字段描述的就是它。 */
  arch?: LogCollectScriptArch | string
  /** 同一 code 的全部架构变体（含主变体）。空数组=仅基线元数据。 */
  variants?: LogCollectScriptVariant[]
}

export interface LogCollectScriptDetail extends LogCollectScriptSummary {
  /** 文本脚本正文；二进制为 null（正文走 base64 或不返回）。 */
  content: string | null
  content_b64?: string | null
}

export interface LogCollectScriptRevision {
  code: string
  revision: number
  arch?: LogCollectScriptArch | string
  name: string
  interpreter: string
  content_sha256: string
  content_md5?: string
  content_bytes: number
  binary?: boolean
  change_note?: string | null
  source: string
  enabled: boolean
  created_by?: string | null
  created_at?: string | null
  content?: string
}

export interface LogCollectScriptList {
  scripts: LogCollectScriptSummary[]
  total: number
  baseline_total: number
  /** demo = 仓库示例；env = 环境注入的真实清单；missing = 两者都没有 */
  baseline_source: 'demo' | 'env' | 'missing' | string
}

export interface LogCollectScriptValidation {
  ok: boolean
  code: string
  interpreter: string
  // shebang / suffix / default / manual：界面用它解释"为什么是这个解释器"
  interpreter_source?: string
  content_sha256: string
  content_bytes: number
  issues: string[]
  // 不阻断保存的提示（后缀与 shebang 冲突、无 shebang 默认 bash 等）
  warnings?: string[]
}

export interface LogCollectScriptReference {
  kind: 'default' | 'custom'
  target: string
  revision: number
}

export interface LogCollectScriptSavePayload {
  code: string
  content: string
  name?: string | null
  interpreter?: string | null
  change_note?: string | null
  source?: 'manual' | 'import'
  /** 架构维度：不传等价于 any（架构无关文本），与旧调用方兼容。 */
  arch?: LogCollectScriptArch | string | null
}

export async function listScripts(): Promise<LogCollectScriptList> {
  const { data } = await client.get(BASE)
  return {
    scripts: data?.scripts ?? [],
    total: data?.total ?? 0,
    baseline_total: data?.baseline_total ?? 0,
    baseline_source: data?.baseline_source ?? 'demo',
  }
}

// 读取详情/历史版本会内联 8MB 级脚本正文，默认 30s 在慢链路上会误判超时。
const SCRIPT_READ_TIMEOUT_MS = 120_000

export async function getScript(
  code: string,
  revision?: number,
  arch?: LogCollectScriptArch | string,
): Promise<LogCollectScriptDetail> {
  const { data } = await client.get(`${BASE}/detail`, {
    params: { code, revision, arch },
    timeout: SCRIPT_READ_TIMEOUT_MS,
  })
  return data
}

export async function listScriptRevisions(
  code: string,
  arch?: LogCollectScriptArch | string,
): Promise<LogCollectScriptRevision[]> {
  const { data } = await client.get(`${BASE}/revisions`, { params: { code, arch } })
  return data?.revisions ?? []
}

export async function getScriptRevision(
  code: string,
  revision: number,
  arch?: LogCollectScriptArch | string,
): Promise<LogCollectScriptRevision> {
  const { data } = await client.get(`${BASE}/revision`, {
    params: { code, revision, arch },
    timeout: SCRIPT_READ_TIMEOUT_MS,
  })
  return data
}

const SCRIPT_WRITE_TIMEOUT_MS = 120_000

export async function validateScript(payload: LogCollectScriptSavePayload): Promise<LogCollectScriptValidation> {
  const { data } = await client.post(`${BASE}/validate`, payload, { timeout: SCRIPT_WRITE_TIMEOUT_MS })
  return data
}

export async function createScript(payload: LogCollectScriptSavePayload) {
  const { data } = await client.post(`${BASE}/create`, payload, { timeout: SCRIPT_WRITE_TIMEOUT_MS })
  return data
}

export async function importScript(payload: LogCollectScriptSavePayload) {
  const { data } = await client.post(`${BASE}/import`, { ...payload, source: 'import' }, { timeout: SCRIPT_WRITE_TIMEOUT_MS })
  return data
}

export async function saveScript(payload: LogCollectScriptSavePayload) {
  const { data } = await client.post(`${BASE}/save`, payload, { timeout: SCRIPT_WRITE_TIMEOUT_MS })
  return data
}

/**
 * 二进制变体上传：请求体是原始字节，不是 JSON。
 *
 * 为什么不走 base64 JSON：网关控制面有 1MiB 量级的请求体上限，base64 还要再膨胀
 * 约 1.37 倍，大体积 ELF 会在门口就被 413 拦掉，而且报错发生在离事实最远的地方。
 * 当前单脚本上限 8MB，网关对 /api/v1/log-collect-scripts/ 整族豁免到 32MB。
 */
export async function uploadScriptBinary(options: {
  code: string
  arch: LogCollectScriptArch | string
  data: ArrayBuffer | Blob
  mode: 'create' | 'save'
  name?: string | null
  change_note?: string | null
}) {
  const { data } = await client.post(`${BASE}/binary`, options.data, {
    params: {
      code: options.code,
      arch: options.arch,
      mode: options.mode,
      name: options.name ?? undefined,
      change_note: options.change_note ?? undefined,
    },
    headers: { 'Content-Type': 'application/octet-stream' },
    timeout: SCRIPT_WRITE_TIMEOUT_MS,
  })
  return data
}

export async function resetScript(code: string, arch?: LogCollectScriptArch | string) {
  const { data } = await client.post(`${BASE}/reset`, null, { params: { code, arch } })
  return data
}

export async function setScriptEnabled(
  code: string,
  enabled: boolean,
  arch?: LogCollectScriptArch | string,
) {
  const { data } = await client.patch(`${BASE}/enabled`, null, { params: { code, enabled, arch } })
  return data
}

export async function listScriptReferences(code: string): Promise<LogCollectScriptReference[]> {
  const { data } = await client.get(`${BASE}/references`, { params: { code } })
  return data?.references ?? []
}

export async function deleteScript(code: string, arch?: LogCollectScriptArch | string) {
  const { data } = await client.delete(BASE, { params: { code, arch } })
  return data
}
