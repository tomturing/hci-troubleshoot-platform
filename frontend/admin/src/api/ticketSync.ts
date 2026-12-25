/**
 * 工单日志同步服务的调用封装。
 *
 * 服务跑在宿主机（systemd + uvicorn :18080），由同源 nginx 的 /ticket-sync/
 * 反代过来，因此这里沿用管理端 JWT：服务本身不校验，但保持与其他管理接口
 * 一致的请求形态，nginx 侧也无需为它开特例。
 */

import { createApiClient } from '@hci/shared'
import { getAccessToken } from '@/utils/auth'

// 与服务端 ^Q\d{13}$ 完全一致：Q + YYYYMMDD + 5 位当天序号，共 14 字符。
export const TICKET_ID_PATTERN = /^Q\d{13}$/

export type SyncPhase =
  | 'queued'
  | 'fetching'
  | 'extracting'
  | 'ready'
  | 'failed'
  | 'cancelled'
  // 服务重启导致任务中途消失。与 failed 区分：重新触发通常就能成功，
  // 不应提示用户去排查日志源。
  | 'interrupted'
  // 曾同步成功、产物已按保留期或磁盘水位清理掉。
  // 这是"可以重新拉取"的状态，不是失败——原件仍在日志源服务器上。
  | 'cleaned'

/** 仍在推进的阶段：轮询与「取消」按钮只在此时有意义。 */
export const RUNNING_PHASES: readonly SyncPhase[] = ['queued', 'fetching', 'extracting']

export interface SyncJob {
  ticketId: string
  phase: SyncPhase
  receivedBytes: number
  totalBytes: number
  extractedBytes: number
  fileCount: number
  currentArchive: string | null
  errorCode: string | null
  message: string | null
  classification?: {
    kind?: string
    mode?: string
    status?: string
    reason?: string
    component?: string
    os?: string | null
    roots?: string[]
    candidates?: Array<{ component?: string; os?: string | null; roots?: string[] }>
    ipCandidates?: string[]
    classificationEvidence?: string[]
  } | null
  acceptedAt: string
  startedAt: string | null
  updatedAt: string
}

export interface SyncArtifact {
  ticketId: string
  phase: SyncPhase
  directoryReady: boolean
  directoryUpdatedAt: string | null
  /** 解压后占用的空间（artifacts.bytes）。任务进行中时取 job 的实时值。 */
  extractedBytes?: number | null
  /** 同步完成时刻（artifacts.completed_at），不是目录 mtime。 */
  completedAt?: string | null
  /** 墓碑里的原同步时刻，仅已清理条目有值。 */
  syncedAt?: string | null
  job: SyncJob | null
  /** 产物被清理的时刻（仅 phase === 'cleaned' 时有值）。 */
  cleanedAt?: string | null
  /** 清理原因标识。manual 表示管理员显式删除，自动巡检不会再拉回。 */
  cleanupReason?: string | null
}

/** /artifacts 的响应：root 是服务端真实产物根目录。 */
export interface SyncArtifactList {
  items: SyncArtifact[]
  materials?: TicketMaterials[]
  root: string | null
}

export interface TicketMaterials {
  ticketId: string
  hci: {
    available: boolean
    path: string | null
    completedAt: number | null
    bytes: number | null
    collectionTaskCount?: number | null
    collectionParamsKnownCount?: number | null
    collectionTasksFetchedAt?: string | null
    guestBatchCount?: number
    guestLatestBatch?: { batchId: string; sourceName?: string; fileCount?: number; bytes?: number } | null
  }
  vdi: {
    available: boolean
    path: string | null
    batchCount: number
    receiptStatus: 'committed' | 'unregistered' | 'absent'
    latestBatch: {
      batchId: string
      component: string
      uploadedAt: string
      fileCount: number
      bytes: number
      sourceName?: string
      sourceSha256?: string
      sourceBytes?: number
      instance?: string | null
      windowStart?: string | null
      windowEnd?: string | null
    } | null
    classificationRequired?: Record<string, unknown> | null
  }
}

export interface VdiUploadReceipt {
  batchId: string
  component: string
  sourceName: string
  sourceSha256: string
  sourceBytes: number
  uploadedAt: string
  fileCount: number
  bytes: number
}

export interface VdiUploadProgress {
  loaded: number
  total: number
  percent: number
}

export interface VdiImportSpec {
  component: string
  os?: string
  ip?: string
  vmid?: string
  username?: string
  computer?: string
  instances?: Record<string, Partial<VdiImportSpec>>
}

export interface VdiImportPreview {
  component: string
  matched: string[]
  groups: { root: string; matched: string[]; files: number }[]
  files: number
  suggestedIp?: string | null
  ipCandidates?: string[]
  ipSources?: { ip: string; source: string }[]
}

interface VdiUploadSession {
  sessionId: string
  chunkSize: number
  chunkCount: number
  receivedChunks: number[]
  status: string
  result: { vdi?: VdiUploadReceipt; preview?: VdiImportPreview; previewToken?: string } | null
}

async function digestHex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

async function fileFingerprint(file: File): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer())
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 64 * 1024)).arrayBuffer())
  const metadata = new TextEncoder().encode(`${file.size}:${file.lastModified}:`)
  const input = new Uint8Array(metadata.length + head.length + tail.length)
  input.set(metadata)
  input.set(head, metadata.length)
  input.set(tail, metadata.length + head.length)
  if (globalThis.crypto?.subtle) return digestHex(input.buffer)
  // HTTP 内网地址可能没有 WebCrypto；指纹仅用于寻找可续传会话，分片内容由服务端校验。
  const seeds = [0xcbf29ce484222325n, 0x84222325cbf29ce4n, 0x9e3779b97f4a7c15n, 0x6a09e667f3bcc909n]
  return seeds.map(seed => {
    let value = seed
    for (const byte of input) value = BigInt.asUintN(64, (value ^ BigInt(byte)) * 0x100000001b3n)
    return value.toString(16).padStart(16, '0')
  }).join('')
}

async function transferVdiFile(
  ticketId: string, file: File, preview: boolean, spec?: VdiImportSpec,
  onProgress?: (progress: VdiUploadProgress) => void,
): Promise<{ vdi?: VdiUploadReceipt; preview?: VdiImportPreview; previewToken?: string }> {
  const fingerprint = await fileFingerprint(file)
  const created = await client.post('/vdi-upload-sessions', {
    ticket_id: ticketId, filename: file.name, size: file.size, fingerprint, preview,
    component: spec?.component, os: spec?.os,
    import_spec: preview ? undefined : spec,
  }, { timeout: 0 })
  const session = created.data as VdiUploadSession
  if (session.status === 'done' && session.result) return session.result
  const received = new Set(session.receivedChunks)
  let completedBytes = session.receivedChunks.reduce((total, index) =>
    total + Math.min(session.chunkSize, file.size - index * session.chunkSize), 0)
  const report = (loaded: number) => onProgress?.({
    loaded, total: file.size, percent: Math.min(100, Math.round(loaded / file.size * 100)),
  })
  report(completedBytes)
  for (let index = 0; index < session.chunkCount; index++) {
    if (received.has(index)) continue
    const chunk = file.slice(index * session.chunkSize, Math.min(file.size, (index + 1) * session.chunkSize))
    const bytes = await chunk.arrayBuffer()
    const sha256 = globalThis.crypto?.subtle ? await digestHex(bytes) : undefined
    await client.put(`/vdi-upload-sessions/${session.sessionId}/chunks/${index}`, bytes, {
      headers: { 'Content-Type': 'application/octet-stream', ...(sha256 ? { 'X-Chunk-SHA256': sha256 } : {}) },
      timeout: 0,
      onUploadProgress: event => report(Math.min(file.size, completedBytes + event.loaded)),
    })
    completedBytes += chunk.size
    report(completedBytes)
  }
  const completed = await client.post(`/vdi-upload-sessions/${session.sessionId}/complete`, undefined, { timeout: 0 })
  return completed.data as { vdi?: VdiUploadReceipt; preview?: VdiImportPreview; previewToken?: string }
}

/**
 * 把 VDI 上传失败归类为用户能采取行动的原因，避免只显示 axios 的状态码。
 * 服务端错误响应同时存在 error/message 与 detail 两种历史形态，这里按优先级兼容。
 */
export function formatVdiUploadFailure(error: unknown): string {
  const candidate = error as {
    message?: unknown
    code?: unknown
    response?: { status?: number; data?: Record<string, unknown> }
    problem?: { code?: string; detail?: string }
  } | null
  const response = candidate?.response
  const payload = response?.data
  const code = String(payload?.error ?? candidate?.problem?.code ?? candidate?.code ?? '')
  const status = response?.status
  const detail = String(
    payload?.message ?? payload?.detail ?? candidate?.problem?.detail ?? candidate?.message ?? '',
  ).trim()

  let category = '服务端失败'
  if (code === 'vdi-upload-invalid' || code === 'too-large' || status === 400) {
    category = '规则或文件校验失败'
  } else if (code === 'no-space' || status === 507) {
    category = '磁盘空间不足'
  } else if (status === 413) {
    category = '网关拒绝：请求体超过入口限制'
  } else if (status === 401 || status === 403) {
    category = '权限或登录失败'
  } else if (!response || status === 408 || status === 504) {
    category = '网络或连接失败'
  }

  let reason = detail && detail !== code ? detail : code
  if (!reason) reason = status ? `HTTP ${status}` : '连接未建立或服务无响应'
  return `【${category}】${reason}`
}

/** 一次自动清理动作的流水记录。 */
export interface CleanupEvent {
  id: number
  kind: string
  ticketId: string | null
  bytes: number
  freeBytes: number | null
  detail: string | null
  occurredAt: string
}

export interface CleanupThresholds {
  evictFreeBytes: number
  minFreeBytes: number
  retentionDays: number
  minKeepDays: number
  maxTotalBytes: number
}

export interface CleanupSummaryItem {
  count: number
  bytes: number
}

export interface CleanupEventList {
  items: CleanupEvent[]
  last24h: Record<string, CleanupSummaryItem>
  thresholds: CleanupThresholds
}

export const PHASE_TEXT: Record<SyncPhase, string> = {
  queued: '排队中',
  fetching: '拉取中',
  extracting: '解压中',
  ready: '已就绪',
  failed: '失败',
  cancelled: '已取消',
  // 服务重启导致任务中途消失。文案刻意与"失败"区分：重新触发通常就能成功，
  // 不该让用户去排查日志源。
  interrupted: '已中断',
  // 清理不是失败：原件还在日志源服务器上，点一次就能重新同步回来。
  // 文案必须说清这一点，否则用户会以为数据永久丢了。
  cleaned: '已清理',
}

/** 清理动作类型到用户可读文案。未知类型回退为原始值，避免新增类型时页面空白。 */
export const CLEANUP_KIND_TEXT: Record<string, string> = {
  retention: '保留期到期',
  capacity: '磁盘容量淘汰',
  reconcile: '幽灵记账对账',
  'stale-tmp': '半成品临时目录回收',
  trash: '回收站清空',
  waterline: '磁盘水位熔断',
  // 手动删除不是"被系统清掉了"：文案必须说清后续不会自动同步，
  // 否则管理员会以为等一会儿就自己恢复。
  manual: '手动删除',
}

export function cleanupKindText(kind: string): string {
  return CLEANUP_KIND_TEXT[kind] ?? kind
}

/** 阶段文案。未知阶段回退为原始值，避免后端新增阶段时页面出现空白标签。 */
export function phaseText(phase: SyncPhase): string {
  return PHASE_TEXT[phase] ?? phase
}

// 错误码到用户可读文案的映射，与服务端文档第 8 章一一对应。
// quota/depth 两码此前写作"体积异常""层级异常"，把服务自身的阈值说成了
// 数据问题，用户会误以为包坏了。这里改为"超出服务上限"，具体数值由
// 服务端 message 补充（见 errorText 的拼接逻辑）。
const ERROR_TEXT: Record<string, string> = {
  'invalid-ticket-id': '工单号格式错误，应为 Q + 13 位数字',
  'not-found': '该工单在日志源服务器上不存在',
  'too-large': '工单包过大，超过单工单上限',
  'bad-password': '归档密码错误，请联系运维',
  'archive-corrupt': '压缩包已损坏（采集端可能生成了空包）',
  'no-space': '服务器磁盘空间不足',
  // 与 no-space 区分：这是写入**之前**被水位闸门拦下（预防），
  // 不是已经写坏了数据。文案要给出"等清理跑完再点一次"的行动指引。
  'low-disk': '磁盘余量低于安全水位，已暂停写入（自动清理执行中，稍后重试）',
  'quota-exceeded': '超出服务解压上限',
  'depth-exceeded': '超出服务层级上限',
  'ssh-failed': '无法连接日志源服务器',
  'extract-failed': '解压失败，请查看服务日志',
  'non-log-payload': '该工单包不是日志包（仅含转储文件），已跳过',
  'vdi-classification-required': '归档内容无法自动归类，请确认 HCI/VDI 类型并补充组件、端类型或实例信息后重试',
}

/** 固定文案的"结论主体"：去掉尾部的括号补充，只留一句话的主干。 */
function headlineOf(text: string): string {
  const index = text.search(/[（(]/)
  return (index > 0 ? text.slice(0, index) : text).trim()
}

export function errorText(code: string | null, fallback: string | null = null): string {
  const base = code ? ERROR_TEXT[code] : null
  if (base) {
    if (!fallback || fallback === base) return base
    // 服务端 message 若以同一句结论开头（实测 archive-corrupt 的固定文案是
    // "压缩包已损坏（采集端可能生成了空包）"，而 message 是"压缩包已损坏
    // （已停止自动重试，可手动重试）"），直接拼接会把同一件事说两遍：
    // "…：压缩包已损坏…"。此时结论只保留固定文案（它更扼要），只接 message
    // 里补充的那一段。
    const headline = headlineOf(base)
    if (headline && fallback.startsWith(headline)) {
      const rest = fallback.slice(headline.length).trim()
      if (!rest) return base
      // 补充内容通常整体包在一对括号里，取括号内文本；括号不成对时原样使用，
      // 宁可多说一句，也不能把服务端给出的依据吞掉。
      const wrapped = /^[（(]\s*([\s\S]*?)\s*[）)]$/.exec(rest)
      const extra = (wrapped ? wrapped[1] : rest).trim()
      return extra ? `${base}：${extra}` : base
    }
    // 服务端 message 带具体依据（如"解压后文件数 107185 超过上限 50000"）。
    // 固定文案给结论、message 给依据，拼接而不是互相覆盖，
    // 否则用户永远只能看到一句无法行动的话。
    // 但 message 可能整段重述固定文案（实测 low-disk：
    // "磁盘剩余 244.1 GiB，低于安全水位 250 GiB，已暂停写入（自动清理执行中，稍后重试）"），
    // 直接拼会把同一句行动指引说两遍、把真正有用的磁盘数值挤到后面。
    // 这里只做两件确定的事：先剔掉与固定文案尾部括号完全相同的提示，
    // 再逐段（按逗号）去掉末尾与固定文案重复的分句；其余内容一律保留。
    const trailing = /[（(][^（()）]*[）)]\s*$/.exec(base)
    let evidence = trailing ? fallback.split(trailing[0]).join('') : fallback
    const parts = evidence.split(/[，,]/)
    // 逐段（含只剩一段的情况）去掉与固定文案重复的分句：整段都被去掉时
    // 说明 message 没有带来任何新信息，只保留固定文案。
    while (
      parts.length > 0 &&
      base.includes(parts[parts.length - 1].replace(/[（(][\s\S]*$/, '').trim())
    ) {
      parts.pop()
    }
    evidence = parts.join('，').replace(/[，,、\s]+$/, '').trim()
    return evidence ? `${base}：${evidence}` : base
  }
  return fallback || '同步失败，请稍后重试'
}

export function isRunning(phase: SyncPhase | undefined): boolean {
  return phase !== undefined && RUNNING_PHASES.includes(phase)
}

/** 拉取进度百分比；总字节数未知时返回 0，由调用方决定是否展示进度条。 */
export function fetchPercent(job: SyncJob): number {
  if (job.totalBytes <= 0) return 0
  return Math.min(100, Math.round((job.receivedBytes / job.totalBytes) * 100))
}

export function mib(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`
}

const client = createApiClient('/ticket-sync', undefined, getAccessToken)

/** 受理同步任务。400/409 由调用方按 error 字段转成提示。 */
export async function createSyncJob(ticketId: string, classification?: VdiImportSpec): Promise<void> {
  await client.post('/jobs', { ticketId, classification })
}

/** 查询任务；服务重启后任务表为空，404 视为「无任务」而不是错误。 */
export async function fetchSyncJob(ticketId: string): Promise<SyncJob | null> {
  try {
    const res = await client.get(`/jobs/${ticketId}`)
    return res.data as SyncJob
  } catch (error: any) {
    if (error?.response?.status === 404) return null
    throw error
  }
}

/** 查询本地已同步工单目录、进行中任务与已清理工单。 */
export async function fetchSyncArtifacts(): Promise<SyncArtifactList> {
  const res = await client.get('/artifacts')
  return {
    items: (res.data?.items ?? []) as SyncArtifact[],
    materials: (res.data?.materials ?? []) as TicketMaterials[],
    // root 由服务端回传：界面上的目录路径必须与真实根目录一致，
    // 硬编码路径会把用户引到错误的位置去清理。
    root: (res.data?.root ?? null) as string | null,
  }
}

/** 断点续传根目录为 vdi/ 的压缩包，完成后原子发布。 */
export async function uploadVdiArchive(
  ticketId: string,
  file: File,
  onProgress?: (progress: VdiUploadProgress) => void,
  importSpec?: VdiImportSpec,
): Promise<VdiUploadReceipt> {
  const result = await transferVdiFile(ticketId, file, false, importSpec, onProgress)
  if (!result.vdi) throw new Error('上传完成但未取得 VDI 回执')
  return result.vdi
}

export async function previewVdiImport(
  ticketId: string, file: File, spec: VdiImportSpec,
  onProgress?: (progress: VdiUploadProgress) => void,
): Promise<{ preview: VdiImportPreview; previewToken: string }> {
  const result = await transferVdiFile(ticketId, file, true, spec, onProgress)
  if (!result.preview || !result.previewToken) throw new Error('上传完成但未取得 VDI 预览')
  return { preview: result.preview, previewToken: result.previewToken }
}

export async function commitVdiImport(ticketId: string, previewToken: string, filename: string, spec: VdiImportSpec): Promise<VdiUploadReceipt> {
  const res = await client.post('/vdi-import-commit', {
    ticket_id: ticketId,
    preview_token: previewToken,
    filename,
    import_spec: spec,
  }, { timeout: 0 })
  return res.data.vdi as VdiUploadReceipt
}

/** 一个压缩包可包含多台 Guest；页面可连续提交多个包。 */
export async function uploadHciGuestArchive(ticketId: string, file: File): Promise<{ fileCount: number; batchId: string }> {
  const res = await client.post('/hci-guest-upload', file, {
    params: { ticket_id: ticketId, filename: file.name },
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    timeout: 0,
  })
  return res.data?.guest
}

/** 查询自动清理动作流水（保留期删除、水位淘汰、幽灵行对账、熔断拒绝）。 */
export async function fetchCleanupEvents(limit = 100): Promise<CleanupEventList> {
  const res = await client.get('/cleanup-events', { params: { limit } })
  return {
    items: (res.data?.items ?? []) as CleanupEvent[],
    last24h: (res.data?.last24h ?? {}) as Record<string, CleanupSummaryItem>,
    thresholds: res.data?.thresholds as CleanupThresholds,
  }
}

/** 取消任务。已结束的任务服务端幂等返回 204。 */
export async function cancelSyncJob(ticketId: string): Promise<void> {
  await client.delete(`/jobs/${ticketId}`)
}

/** 删除工单的本地同步解压副本并写墓碑；服务端 404 表示该工单没有本地副本。 */
export async function deleteSyncArtifact(ticketId: string): Promise<void> {
  await client.delete(`/artifacts/${encodeURIComponent(ticketId)}`)
}
