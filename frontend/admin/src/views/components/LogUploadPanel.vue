<script setup lang="ts">
/**
 * 管理端「日志上传」：展示所有工单（P1/P2）的日志收集与上传情况；保留 HCI 同步、
 * 本地副本管理和 VDI 压缩包上传等明确受控操作。
 *
 * 第一性原理：列表里的「平台状态」与「日志服务器状态」是两套独立事实。
 * 平台查不到 5888 上的会话，只能说明"暂时没有记录"——会话 24h 过期、
 * acli 还没 init_upload、旧版 5888 没部署进度端点，都会造成同样的空结果。
 * 因此进度列只陈述观测结果，绝不写「失败」；只有 done + target_path 才算收妥。
 *
 * 刷新策略（已确认）：列表 10s 自动刷新；30s 真实进度轮询只对「进行中」的行，
 * 且并发分批，避免 N 个任务 × 轮询把单进程 5888 打爆。首次加载/查询时额外对
 * 已交付但尚无观测的行做一次性补查并缓存，让终态 P1 的归档结果可见，之后不再请求。
 * 组件卸载必须清定时器。
 */
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { TableInstance } from 'element-plus'
import { Delete, Document, Refresh, Upload } from '@element-plus/icons-vue'
import {
  BUCKET_LABELS,
  CONCLUSION_TONES,
  DELIVERY_TEXT,
  MISSING_DATA_TEXT,
  MODE_TEXT,
  STATUS_TEXT,
  UI_TEXT,
  formatAcliVersion,
  formatLogCollectSize,
  formatVersionArchitecture,
} from '@hci/shared'
import LogCollectAttribution from './LogCollectAttribution.vue'

import {
  getAdminTask,
  getArtifactManifest,
  getDestinationProgress,
  getHostResults,
  getNetworkProbe,
  getProcessLogContent,
  getProcessLogs,
  getTaskEnvironmentHciVersion,
  getTransferMetrics,
  listAdminTasks,
  type AdminLogCollectTask,
  type AdminTaskDetail,
  type AdminTaskFilters,
  type AdminTaskSummary,
  type ArtifactManifestItem,
  type DestinationProgress,
  type HostResultItem,
  type NetworkInfo,
  type ProcessLogItem,
  type TransferInfo,
  type TransferMetricsResponse,
} from '@/api/logCollectAdminTasks'
import {
  RUNNING_PHASES,
  TICKET_ID_PATTERN,
  cancelSyncJob,
  cleanupKindText,
  createSyncJob,
  deleteSyncArtifact,
  errorText as syncErrorText,
  fetchCleanupEvents,
  fetchSyncArtifacts,
  formatVdiUploadFailure,
  mib,
  phaseText,
  uploadVdiArchive,
  previewVdiImport,
  commitVdiImport,
  type VdiImportSpec,
  type VdiImportPreview,
  uploadHciGuestArchive,
  type CleanupEvent,
  type CleanupThresholds,
  type SyncArtifact,
  type TicketMaterials,
  type VdiUploadProgress,
} from '@/api/ticketSync'

const LIST_REFRESH_MS = 10_000
const PROGRESS_REFRESH_MS = 30_000
const PROGRESS_CONCURRENCY = 5
// 手动同步的进度轮询：2 秒一次与 DSH 同步面板一致；最多跟踪 30 分钟，
// 到点主动停表，避免服务端卡死时页面里留一个永远在跑的定时器。
const MANUAL_SYNC_POLL_MS = 2_000
const MANUAL_SYNC_MAX_TICKS = 900

const rows = ref<AdminLogCollectTask[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const loading = ref(false)
const summary = ref<AdminTaskSummary | null>(null)
const progressMap = ref<Record<string, DestinationProgress>>({})
// 同步解压状态来自宿主机 ticket-sync（/ticket-sync/artifacts），按 case_id
// 关联。它与任务列表是两个系统：不能从 AdminLogCollectTask 里读这些字段。
const syncArtifacts = ref<Record<string, SyncArtifact>>({})
const ticketMaterials = ref<Record<string, TicketMaterials>>({})
const vdiOnlyTickets = computed(() =>
  Object.values(ticketMaterials.value).filter(material => material.vdi.available && !material.hci.available),
)
const hciOnlyTickets = computed(() =>
  Object.values(ticketMaterials.value).filter(material => material.hci.available && !material.vdi.available),
)
let syncSeq = 0
// 按工单号手动同步：面向「手工上传到日志服务器、任务进展里没有采集任务行」的日志包。
// 工单号复用顶部筛选框，不另起一个输入框——同一个工单号在页面上只能有一份输入。
const manualSync = reactive({
  ticketId: '',
  text: '',
  tone: 'info' as 'info' | 'success' | 'warning' | 'danger',
  running: false,
})
const manualSyncBusy = ref(false)
let manualSyncTimer: number | null = null
let manualSyncTicks = 0
const classificationDialogVisible = ref(false)
const classificationBusy = ref(false)
const classificationTicketId = ref('')
const classificationReason = ref('')
const classificationEvidence = ref<string[]>([])
const classificationCandidates = ref<Array<{ component?: string; os?: string | null; roots?: string[] }>>([])
const classificationRoots = ref<string[]>([])
const classificationInstances = reactive<Record<string, { ip: string }>>({})
const classificationSpec = reactive<VdiImportSpec>({ component: 'client', os: 'linux', ip: '' })
const vdiUploadDialogVisible = ref(false)
const vdiUploadBusy = ref(false)
const vdiUploadTicketId = ref('')
const vdiUploadFile = ref<File | null>(null)
const vdiImportMode = ref(false)
type VdiImportRow = {
  id: number
  file: File
  spec: VdiImportSpec
  preview: VdiImportPreview | null
  token: string
  status: 'pending' | 'previewing' | 'previewed' | 'publishing' | 'published'
  percent: number
  error: string
}
const vdiImportRows = ref<VdiImportRow[]>([])
let vdiImportRowId = 0
const vdiBatchComponent = ref('client')
const vdiBatchOs = ref('windows')
const VDI_CLIENT_TYPES = ['windows', 'linux', 'mac', 'debian-client', 'android-client', 'tci-client', 'iphone', 'aphone']
const VDI_GUEST_TYPES = ['windows', 'linux']
const vdiRowsNeedPreview = computed(() => vdiImportRows.value.some(row => row.status !== 'published' && !row.preview))
const vdiRowsCanPublish = computed(() => vdiImportRows.value.some(row => row.preview && row.status !== 'published'))
watch(vdiUploadTicketId, () => {
  for (const row of vdiImportRows.value) {
    if (row.status !== 'published') resetVdiRowPreview(row)
  }
})
const vdiFileInput = ref<HTMLInputElement | null>(null)
type VdiUploadPhase = 'idle' | 'uploading' | 'processing' | 'failed'
const vdiUploadState = reactive({
  phase: 'idle' as VdiUploadPhase,
  loaded: 0,
  total: 0,
  percent: 0,
  speedBytesPerSecond: 0,
  etaSeconds: null as number | null,
  elapsedSeconds: 0,
  startedAt: 0,
  error: '',
})
let vdiUploadTimer: number | null = null
const guestDialogVisible = ref(false)
const guestTicketId = ref('')
const guestFiles = ref<File[]>([])
const guestInput = ref<HTMLInputElement | null>(null)
const guestBusy = ref(false)
const guestProgress = ref('')
// 批量删除本地副本：同步服务只提供单工单 DELETE，批量由前端串行发起。
// 勾选只对「有可删副本」的行开放，避免选了却什么都不发生。
const tableRef = ref<TableInstance | null>(null)
const selectedRows = ref<AdminLogCollectTask[]>([])
const batchDeleting = ref(false)
const batchProgress = ref('')
// 自动清理记录：宿主机 ticket-sync 每 30 秒按保留期与磁盘余量清理本地副本，有动作才写流水。
// 入口放在本页而不是 DSH 页：本地副本的删除与补同步都在这里，用户问「我的日志去哪了」
// 必须能在同一页拿到答案。弹窗只呈现流水与阈值，不给任何删除命令或清理建议。
const cleanupDialogVisible = ref(false)
const cleanupLoading = ref(false)
const cleanupError = ref('')
const cleanupEvents = ref<CleanupEvent[]>([])
const cleanupThresholds = ref<CleanupThresholds | null>(null)
const detailVisible = ref(false)
const detailTask = ref<AdminLogCollectTask | null>(null)
const detailData = ref<AdminTaskDetail | null>(null)
const detailHciVersion = ref<string | null>(null)
const detailTab = ref('transfer')

const evidenceLoading = ref(false)
const evidenceError = ref('')
const transferMetrics = ref<TransferMetricsResponse | null>(null)
const hostResults = ref<HostResultItem[]>([])
const hostResultsError = ref('')
const networkInfo = ref<NetworkInfo | null>(null)
const networkLoaded = ref(false)
const artifactManifests = ref<ArtifactManifestItem[]>([])
const processLogs = ref<ProcessLogItem[]>([])
const processLogContent = ref<Record<string, string>>({})
const processLogTruncated = ref<Record<string, boolean>>({})
const errorText = ref('')

// 进程日志轮次标签：三轮证据都展示，不静默隐藏任何一轮（对抗性审查：
// 只显示终态轮会让管理员误以为初始化轮丢失）。存量行 phase 缺省 terminal。
function processLogPhaseLabel(phase: string | undefined): string {
  if (phase === 'init') return '初始化轮'
  if (phase === 'terminal_failed') return '失败终态轮'
  return '终态轮'
}

const filters = reactive({
  // 默认「当天」：管理员进入页面第一诉求是看今天的任务；近 7 天会把昨天的行混进来。
  days: 1,
  case_id: '',
  upload_mode: '',
  status: '',
  delivery_status: '',
  // 运营看板默认隐藏验证/压测任务；需要核对时显式打开。
  includeSynthetic: false,
})

let listTimer: ReturnType<typeof setInterval> | undefined
let progressTimer: ReturnType<typeof setInterval> | undefined
let destroyed = false
let progressSeq = 0
let loadSeq = 0

// 状态/交付/模式/统计桶的文案全部来自 contracts/log_collect_display.json 的生成物，
// 管理端不再自建映射表：历史漂移（P1 直传 vs P1 直传日志服务器）就是从两份表来的。

/** 只有还在途的任务才值得查 5888：终态任务再查只会制造无效请求。
 * 口径与后端 _TRANSFERRING 一致（2026-11-12 修复）：
 * 采集活跃且交付未终结，或采集未终态且交付在途。
 * 旧口径用 OR 导致采集已 failed/completed/cancelled 但 delivery=queued 的僵尸被算入传输中。 */
const ACTIVE_STATUSES = ['collecting', 'packaging', 'uploading']
const TERMINAL_STATUSES = ['failed', 'cancelled', 'completed']
const IN_TRANSIT_DELIVERY = ['queued', 'pulling', 'uploading', 'relaying']
const TERMINAL_DELIVERY = ['delivered', 'failed']

function isActive(task: AdminLogCollectTask): boolean {
  // 结论只有平台一个来源：有 display 时直接用 conclusion，前端不再复算状态口径。
  // 旧后端/旧前端缓存没有 display 时才退回本地兼容判定。
  if (task.display) return task.display.conclusion === 'pending'
  // A: 采集活跃且交付未终结
  if (ACTIVE_STATUSES.includes(task.status) && !TERMINAL_DELIVERY.includes(task.delivery_status)) {
    return true
  }
  // B: 采集未终态且交付在途
  if (!TERMINAL_STATUSES.includes(task.status) && IN_TRANSIT_DELIVERY.includes(task.delivery_status)) {
    return true
  }
  return false
}

function buildQuery(): AdminTaskFilters {
  return {
    page: page.value,
    page_size: pageSize.value,
    days: filters.days,
    case_id: filters.case_id.trim() || undefined,
    upload_mode: filters.upload_mode || undefined,
    status: filters.status || undefined,
    delivery_status: filters.delivery_status || undefined,
    include_synthetic: filters.includeSynthetic || undefined,
  }
}

async function load(opts: { clearOnError?: boolean } = {}) {
  // 10s 自动刷新会与翻页/查询并发。只有最后一次发出的请求能写回表格：
  // 否则慢查询后到时会把用户刚翻到的第 N 页盖回旧页，页码与内容对不上。
  const seq = ++loadSeq
  loading.value = true
  try {
    const result = await listAdminTasks(buildQuery())
    if (destroyed || seq !== loadSeq) return
    rows.value = result.items
    total.value = result.total
    summary.value = result.summary
    errorText.value = ''
    void loadSyncArtifacts()
  } catch (error: any) {
    if (destroyed || seq !== loadSeq) return
    // 查询失败时旧表格不能冒充新条件的结果：这正是「过滤没反应」错觉的来源。
    const message = `加载失败：${error?.response?.data?.detail ?? error?.message ?? error}`
    errorText.value = message
    ElMessage.error(message)
    if (opts.clearOnError) {
      rows.value = []
      total.value = 0
      summary.value = null
      progressMap.value = {}
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

/**
 * 同步解压信息单独取一次并缓存：/artifacts 会扫宿主机目录，不能对每行发请求。
 * 同步服务不可用时保留上一次结果，让列表继续可用；缺失项统一显示「未同步」。
 */
async function loadSyncArtifacts() {
  const seq = ++syncSeq
  try {
    const list = await fetchSyncArtifacts()
    if (destroyed || seq !== syncSeq) return
    const next: Record<string, SyncArtifact> = {}
    for (const item of list.items ?? []) next[item.ticketId] = item
    syncArtifacts.value = next
    const materialMap: Record<string, TicketMaterials> = {}
    for (const material of list.materials ?? []) materialMap[material.ticketId] = material
    ticketMaterials.value = materialMap
  } catch {
    // 不弹错误：这是附加列，同步服务故障不能盖掉任务列表本身。
  }
}

/** 清理流水按 GiB 陈述：管理员只关心「释放了多少 / 当时还剩多少」。 */
function gib(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—'
  return `${(bytes / 1024 ** 3).toFixed(1)} GiB`
}

/**
 * 打开自动清理记录。
 * 查询失败必须说「读不到」，不能落进「暂无清理记录」的空态：
 * 把服务未响应伪装成「没有清理过」会让管理员误判本地副本是被谁删的。
 */
async function openCleanupEvents() {
  cleanupDialogVisible.value = true
  cleanupLoading.value = true
  cleanupError.value = ''
  try {
    const data = await fetchCleanupEvents(100)
    cleanupEvents.value = data.items
    cleanupThresholds.value = data.thresholds ?? null
  } catch {
    cleanupEvents.value = []
    cleanupThresholds.value = null
    cleanupError.value = '无法读取清理记录：同步服务未响应，请稍后重试'
  } finally {
    cleanupLoading.value = false
  }
}

async function pollProgress(includeDelivered = false) {
  // 30s 定时器只查在途行（已确认策略，避免 N 个任务 × 轮询打爆单进程 5888）。
  // 首次加载/查询时额外对「已交付但尚无观测」的行做一次性补查：否则终态
  // 的 P1 永远不在轮询里，进度列会一直停在「查询中…」，用户看不到归档结果。
  // 结果写入 progressMap 缓存后不再请求，平台侧还有 10s TTL 缓存兜底。
  const targets = rows.value
    .filter((task) => isActive(task)
      || (includeDelivered
        && (task.delivery_status === 'delivered' || task.display?.conclusion === 'failed')
        && !progressMap.value[task.task_id]))
    .map((task) => task.task_id)
  if (!targets.length || destroyed) return
  const seq = ++progressSeq
  for (let i = 0; i < targets.length; i += PROGRESS_CONCURRENCY) {
    const batch = targets.slice(i, i + PROGRESS_CONCURRENCY)
    const results = await Promise.allSettled(batch.map((id) => getDestinationProgress(id)))
    if (destroyed || seq !== progressSeq) return
    const next = { ...progressMap.value }
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') next[batch[index]] = result.value
    })
    progressMap.value = next
  }
}

/**
 * 换查询条件或翻页即换了一批行：勾选必须清空。
 * 表格开启了 reserve-selection（防止 10s 自动刷新把勾选清掉），代价是跨页保留，
 * 所以这里必须显式清，避免用户删掉"当前根本看不见"的工单。
 */
function clearRowSelection() {
  tableRef.value?.clearSelection()
  selectedRows.value = []
}

function search() {
  page.value = 1
  progressSeq += 1
  clearRowSelection()
  void load({ clearOnError: true }).then(() => pollProgress(true))
}

/**
 * 翻页：v-model 已把新页码写进 page，这里只按新页码取数。
 * 绝不能复用 search()——search() 会把页码重置为 1，点「2」会被立刻打回第 1 页，
 * 分页看起来完全失灵（2026-12-01 现场反馈：翻页无效且像是自动刷新引起的）。
 * 页码被后端总数收敛（当前页超出页数）时 Element Plus 也走这里，正好补取新页。
 */
function handlePageChange(nextPage: number) {
  page.value = nextPage
  progressSeq += 1
  clearRowSelection()
  void load().then(() => pollProgress(true))
}

/** 每页条数变化等于换了一组行：页码必须回到第 1 页，且只发一次请求。 */
function handlePageSizeChange(nextSize: number) {
  pageSize.value = nextSize
  page.value = 1
  progressSeq += 1
  clearRowSelection()
  void load().then(() => pollProgress(true))
}

function resetFilters() {
  Object.assign(filters, {
    days: 1, case_id: '', upload_mode: '', status: '', delivery_status: '',
    includeSynthetic: false,
  })
  search()
}

onMounted(() => {
  void load().then(() => pollProgress(true))
  listTimer = setInterval(() => void load(), LIST_REFRESH_MS)
  progressTimer = setInterval(() => void pollProgress(), PROGRESS_REFRESH_MS)
})

onUnmounted(() => {
  destroyed = true
  if (listTimer) clearInterval(listTimer)
  if (progressTimer) clearInterval(progressTimer)
  // 手动同步的轮询同样必须随页面卸载停掉，否则离开页面后仍在打同步服务。
  stopManualSyncPolling()
  stopVdiUploadProgress()
  progressSeq += 1
})

/** 体积口径唯一来源：与后端 format_size / 客户面板共用契约生成的函数。 */
function formatBytes(value: number | null | undefined): string {
  return formatLogCollectSize(value)
}

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds} 秒`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} 分 ${seconds % 60} 秒`
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`
}

function formatEta(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—'
  return formatDuration(seconds * 1000)
}

function elapsedText(task: AdminLogCollectTask): string {
  const start = task.created_at ? new Date(task.created_at).getTime() : NaN
  const end = task.delivery_finished_at || task.finished_at
  if (!Number.isFinite(start)) return '—'
  return formatDuration((end ? new Date(end).getTime() : Date.now()) - start)
}

function toneToTag(tone: string | undefined): 'success' | 'warning' | 'danger' | 'info' {
  if (tone === 'success') return 'success'
  if (tone === 'warning') return 'warning'
  if (tone === 'error') return 'danger'
  return 'info'
}

/** 交付事实是独立于采集结论的维度：已交付绿、失败红、待补交付橙、在途蓝、未开始/取消灰。
 * 不复用「环节 / 结论」的语气色，避免两种事实被同一种颜色混淆。 */
function deliveryTagType(status: string): 'success' | 'primary' | 'warning' | 'danger' | 'info' {
  if (status === 'delivered') return 'success'
  if (status === 'failed') return 'danger'
  if (status === 'queued') return 'warning'
  if (status === 'pulling' || status === 'uploading' || status === 'relaying') return 'primary'
  return 'info'
}

/**
 * 没有证据时说清楚「为什么没有」，而不是拿 0/100 或绿色成功顶替。
 * 判据与 custom-ui 共用同一份契约：未进入该环节 ≠ 桥接端版本较旧 ≠ 上报失败。
 * 证据上报 404 与「任务没走到这一步」是两回事，管理员要能凭调用链查前者。
 */
function evidenceEmptyText(): string {
  const display = detailTask.value?.display
  if (!display) return MISSING_DATA_TEXT.genuinely_empty
  if (display.conditions?.some(item => item.key === 'bridge_outdated')) {
    return MISSING_DATA_TEXT.bridge_outdated
  }
  const s7 = display.stages?.find(item => item.key === 'S7')
  if (display.fault_attribution?.code === 'LC-BRIDGE-005' || s7?.status === 'failed') {
    const trace = display.trace_id ?? detailTask.value?.trace_id
    return trace
      ? `${MISSING_DATA_TEXT.report_failed}（${UI_TEXT.labels.trace_id} ${trace}）`
      : MISSING_DATA_TEXT.report_failed
  }
  if (display.conclusion === 'failed' && !transferMetrics.value?.items?.length) {
    return MISSING_DATA_TEXT.not_reached
  }
  return MISSING_DATA_TEXT.genuinely_empty
}

/**
 * 逐台明细：新桥把 acli 进度原文解析成 hosts 落到桥日志，平台只读最新一份；
 * 老桥没有该证据时留空，不拿 hosts_count 或 error_message 拼一行假数据。
 */
const hostRows = computed<HostResultItem[]>(() => hostResults.value)

/** 结构化原文：列表只带证据白名单，完整 detail 必须来自单任务详情接口。 */
const structuredDetail = computed<Record<string, unknown>>(() => {
  const detail = detailTask.value?.detail
  return detail && typeof detail === 'object' && !Array.isArray(detail) ? detail : {}
})
const structuredKeys = computed(() => Object.keys(structuredDetail.value))
const structuredJson = computed(() => JSON.stringify(structuredDetail.value, null, 2))

/**
 * 详情里的架构/acli 字段由单任务接口回写，列表行只有部分证据键；
 * 因此在详情打开前它们为空，界面显示「—」而不是拿列表行拼半截事实。
 */
const detailForProbe = computed<AdminTaskDetail | null>(
  () => detailTask.value as AdminTaskDetail | null,
)

/**
 * 版本架构：arch 来自任务快照，HCI 版本优先取工单环境上下文。
 *
 * 兜底：环境接口失败或该工单从未有过环境记录时，用任务探测快照里的
 * `probe.hci_version`（新桥从节点版本文件读取）。两条链都空才只剩架构，
 * 不让「环境表少一行」把已采集到的事实一起吞掉。
 */
const versionArchitectureText = computed(() =>
  formatVersionArchitecture(
    detailForProbe.value?.arch,
    detailHciVersion.value
      || structuredDetail.value.hci_version
      || (structuredDetail.value.probe as Record<string, unknown> | undefined)?.hci_version,
  ),
)

/** 与 customer-ui 默认场景目录对齐的中文映射；未知枚举保留原值不隐藏。 */
const MODULE_LABEL_MAP: Record<string, string> = {
  vm_suspend: '虚拟机挂起',
  vm_start: '虚拟机开机失败',
  host_offline: '主机离线',
  network: '主机网络异常',
  storage: '虚拟存储异常',
  slowdisk: '卡慢盘告警',
  performance: '性能异常',
  core: 'core文件',
  system: '中台专项',
  asyscol: '外置存储专项',
  other: '默认收集专项',
}

const TASK_SOURCE_TEXT: Record<string, string> = {
  platform: '平台下发',
  manual_log_server: '日志服务器手工上传',
  adopted_acli: '纳管已有任务',
}

/** 故障场景类型：有 custom_scenario_id 或 detail.scenario.kind=custom 即自定义场景。 */
const scenarioKindLabel = computed(() => {
  const detail = detailForProbe.value
  if (!detail) return ''
  const rawScenario = structuredDetail.value.scenario as Record<string, unknown> | undefined
  if (detail.custom_scenario_id || rawScenario?.kind === 'custom') return '自定义场景'
  return '默认场景'
})

/** 故障场景/收集专项明细：中文名 + 原始枚举码，方便与 customer-ui 表单逐项核对。 */
const moduleLabelItems = computed(() => {
  const detail = detailForProbe.value
  if (!detail || !Array.isArray(detail.modules) || !detail.modules.length) return []
  return detail.modules.map((code) => ({
    code,
    label: MODULE_LABEL_MAP[code] ? `${MODULE_LABEL_MAP[code]} (${code})` : code,
  }))
})

/** 自定义场景说明：优先展示场景名，其次场景 ID 与修订号。 */
const customScenarioText = computed(() => {
  const detail = detailForProbe.value
  if (!detail) return ''
  const rawScenario = structuredDetail.value.scenario as Record<string, unknown> | undefined
  const name = detail.custom_scenario_name
    || (typeof rawScenario?.label === 'string' ? rawScenario.label : '')
  const id = detail.custom_scenario_id || ''
  const rev = detail.custom_scenario_revision != null ? ` r${detail.custom_scenario_revision}` : ''
  if (!name && !id) return ''
  return name ? `${name}${rev}${id ? `（${id}）` : ''}` : `${id}${rev}`
})

/** 时间范围：展示客户选择的 date_from ~ date_to 与跨度天数。 */
const dateRangeText = computed(() => {
  const detail = detailForProbe.value
  if (!detail) return ''
  if (structuredDetail.value.collection_window_unknown) return '未知（纳管/手工上传未记录时间范围）'
  if (!detail.date_from && !detail.date_to) return ''
  const from = detail.date_from || '?'
  const to = detail.date_to || '?'
  const fromMs = Date.parse(from)
  const toMs = Date.parse(to)
  if (Number.isFinite(fromMs) && Number.isFinite(toMs) && toMs >= fromMs) {
    const days = Math.round((toMs - fromMs) / 86_400_000) + 1
    return `${from} ~ ${to}（共 ${days} 天）`
  }
  return `${from} ~ ${to}`
})

/** 目标主机：all 时明确标注等价全部在线节点，并附上 probe 探测到的主机数与 IP 列表。 */
const targetHostsSummary = computed(() => {
  const detail = detailForProbe.value
  if (!detail) return { isAll: false, summary: '', ips: [] as string[] }
  const probe = structuredDetail.value.probe as Record<string, unknown> | undefined
  const probedIps = Array.isArray(probe?.host_ips)
    ? probe.host_ips.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
  const probedCount = typeof probe?.hosts_count === 'number' ? probe.hosts_count : probedIps.length
  const ips = Array.isArray(detail.ips) ? detail.ips.filter(Boolean) : []
  if (!ips.length || (ips.length === 1 && ips[0] === 'all')) {
    return {
      isAll: true,
      summary: probedCount > 0 ? `全部在线节点（all，探测时共 ${probedCount} 台）` : '全部在线节点（all）',
      ips: probedIps,
    }
  }
  return {
    isAll: false,
    summary: `指定 ${ips.length} 台主机`,
    ips,
  }
})

/** 高级选项：额外收集路径。 */
const extraPathsList = computed(() => {
  const detail = detailForProbe.value
  if (!detail || !Array.isArray(detail.extra_paths)) return []
  return detail.extra_paths.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
})

/** 预检缺失路径：非空表示下发前节点上未命中这些路径。 */
const preflightMissingList = computed(() => {
  const detail = detailForProbe.value
  if (!detail || !Array.isArray(detail.preflight_missing)) return []
  return detail.preflight_missing.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
})

const taskSourceText = computed(() => {
  const source = detailForProbe.value?.task_source
  if (!source) return '—'
  return TASK_SOURCE_TEXT[source] ?? source
})

const collectionModulesExtrasText = computed(() => {
  const detail = detailForProbe.value
  if (!detail) return ''
  const parts: string[] = []
  if (Array.isArray(detail.spc_slots) && detail.spc_slots.length) {
    parts.push(`SPC: ${detail.spc_slots.join(', ')}`)
  }
  if (Array.isArray(detail.script_codes) && detail.script_codes.length) {
    parts.push(`脚本: ${detail.script_codes.join(', ')}`)
  }
  if (detail.path_count != null) {
    parts.push(`配置路径数: ${detail.path_count}`)
  }
  return parts.join(' / ')
})

/** acli 版本：顶层版本号 + detail.probe 里的 build 时间，口径与客户侧探测卡一致。 */
const acliVersionText = computed(() => {
  const detail = detailForProbe.value
  if (!detail) return ''
  const probe = structuredDetail.value.probe
  const buildTime = probe && typeof probe === 'object'
    ? (probe as Record<string, unknown>).acli_build_time
    : undefined
  return formatAcliVersion(detail.acli_version, buildTime)
})

/** 采集告警原文：只给 admin 看（客户侧只有三问文案）；file/line 是定位坏包的关键。 */
interface CollectAlertRow {
  code?: string
  source?: string
  node_ip?: string
  file?: string
  line?: string
  collected_at?: string
  trace_id?: string
}
const collectAlertRows = computed<CollectAlertRow[]>(() => {
  const raw = structuredDetail.value.collect_alerts
  if (!Array.isArray(raw)) return []
  return raw.filter((item): item is CollectAlertRow => !!item && typeof item === 'object')
})

/**
 * 可解释性：错误码是节点直报的，还是平台按文案推断的。
 * 推断出来的码不能当成权威事实展示，管理员必须能一眼分辨。
 */
const attributionSource = computed<string>(() => {
  const detail = detailTask.value?.detail
  const derivation = detail?.error_code_derivation
  if (derivation && typeof derivation === 'object') return UI_TEXT.admin.attribution_derived
  return detailTask.value?.error_code
    ? UI_TEXT.admin.attribution_declared
    : UI_TEXT.admin.attribution_fallback
})

function formatTime(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 只陈述观测结果：查不到就是查不到，不替日志服务器下"失败"结论。 */
function progressText(task: AdminLogCollectTask): string {
  const item = progressMap.value[task.task_id]
  // 终态行不在 30s 轮询里；没有观测记录就留白，不能显示「查询中…」——
  // 那个结果永远等不到，会把「已交付」误呈现成「卡住」。
  if (!isActive(task) && !item) return '—'
  if (!item) return '查询中…'
  if (item.state === 'done') {
    // 平台没有做服务端摘要与源包的逐字比对，不能声称「一致」；只转述服务端记录。
    return item.sha256 ? `日志服务器已收妥（服务端 sha256: ${item.sha256.slice(0, 12)}…）` : '日志服务器已收妥'
  }
  if (item.state === 'uploading') {
    const received = formatBytes(item.uploaded_size)
    const totalSize = formatBytes(item.file_size)
    const chunks = item.chunk_total ? `，第 ${item.received_chunks ?? 0}/${item.chunk_total} 片` : ''
    return `日志服务器已收到 ${received}/${totalSize}（${item.progress ?? 0}%）${chunks}`
  }
  if (item.state === 'unsupported') return '该日志服务器不支持进度查询'
  if (item.state === 'unavailable') return '日志服务器暂时不可用，请稍后再查'
  return '日志服务器上还没有这次上传的记录'
}

/** 工单归档事实与最近一次尝试结论相互独立，成功记录不能被后续失败重试覆盖。 */
function hasArchiveFact(task: AdminLogCollectTask): boolean {
  if (progressMap.value[task.task_id]?.state === 'done') return true
  const check = task.archive_check as { verified?: boolean } | null | undefined
  return check?.verified === true
}

/** 最近一次 DSH 诊断会话活动；缺失即「该工单没有已归档会话」，不拿任务时间兜底。 */
function dshActivityText(task: AdminLogCollectTask): string {
  return task.dsh_last_activity_at ? formatTime(task.dsh_last_activity_at) : '无会话'
}

/** 会话条数只在确实有会话时展示，避免在有值/无值之间来回跳一行空白。 */
function dshSessionCountText(task: AdminLogCollectTask): string {
  const count = task.dsh_session_count ?? 0
  return count > 0 ? `${count} 个会话` : ''
}

/** 结论/环节/条件一律来自平台派生字段；缺失时降级为兼容文案，不自己拼。 */
function conclusionOf(task: AdminLogCollectTask) {
  const display = task.display
  const fallback = task.delivery_status === 'delivered' ? 'success' : 'pending'
  return {
    label: display?.conclusion_label ?? (fallback === 'success' ? '已交付' : '进行中'),
    tone: toneToTag(display?.conclusion_tone ?? CONCLUSION_TONES[fallback]),
    phase: display?.phase_label ?? '—',
    progress: display?.progress_percent ?? null,
    conditions: display?.conditions ?? [],
  }
}

function artifactText(task: AdminLogCollectTask): string {
  return task.artifact?.size_text ?? formatBytes(task.archive_size)
}

/** 任务与同步副本按工单号关联；非 Q+13 位的任务不可能有同步副本。 */
function syncOf(row: AdminLogCollectTask): SyncArtifact | null {
  const caseId = row.case_id ?? ''
  return TICKET_ID_PATTERN.test(caseId) ? syncArtifacts.value[caseId] ?? null : null
}

/** 同步副本状态 → 一句结论。列内展示与「按工单号手动同步」共用，避免两处口径漂移。 */
function syncPhaseLabel(item: SyncArtifact | null): string {
  if (!item) return '未同步'
  // 手动删除必须说清"不再自动同步"，否则用户会等它自己恢复。
  if (item.phase === 'cleaned' && item.cleanupReason === 'manual') {
    return `${cleanupKindText(item.cleanupReason)} · 不再自动同步`
  }
  if (item.phase === 'cleaned') return '已清理 · 可手动同步'
  if (item.phase === 'ready' && item.directoryReady) return '已同步解压'
  if (item.phase === 'ready') return '已同步 · 目录已清理'
  // 失败原因由 syncFailureOf 单独渲染：这里只留结论，避免同一句话在列里出现两遍。
  if (item.phase === 'failed') return '同步失败 · 可手动重试'
  if (item.phase === 'cancelled' || item.phase === 'interrupted') return '已中断 · 可手动同步'
  return `同步中 · ${phaseText(item.phase)}`
}

function syncStatusText(row: AdminLogCollectTask): string {
  return syncPhaseLabel(syncOf(row))
}

function vdiStatusText(row: AdminLogCollectTask): string {
  const material = ticketMaterials.value[row.case_id]
  if (!material?.vdi.available) return '未上传'
  if (material.vdi.receiptStatus === 'unregistered') return '已发现资料 · 缺上传回执'
  return `已上传 ${material.vdi.batchCount} 批`
}

function hciTaskRecordText(row: AdminLogCollectTask): string {
  const hci = ticketMaterials.value[row.case_id]?.hci
  if (!hci?.available) return ''
  const guest = hci.guestBatchCount ? `Guest 补传 ${hci.guestBatchCount} 批` : ''
  if (!hci.collectionTaskCount) return guest ? `${guest} · 采集参数未登记` : '采集参数未登记'
  const known = hci.collectionParamsKnownCount ?? 0
  return [guest, `采集任务 ${hci.collectionTaskCount} 条 · 参数已知 ${known} 条`].filter(Boolean).join(' · ')
}

function vdiOnlyStatusText(material: TicketMaterials): string {
  return material.vdi.receiptStatus === 'committed'
    ? `已登记 ${material.vdi.batchCount} 批`
    : '未登记批次'
}

/**
 * 同步失败的可解释信息。
 *
 * 为什么不能只留一句「同步失败 · 可手动重试」：那句话在每种失败下都一样，
 * 管理员无法判断是磁盘水位、密码、包损坏还是 SSH 不通，只能去翻服务日志。
 * 服务端已经把具体依据写在 job.message（例如「解压后文件数 107185 超过上限 50000」），
 * 错误码写在 job.errorCode；两者都必须上屏，且要能追溯到失败时刻。
 */
function syncFailureOf(
  row: AdminLogCollectTask,
): { reason: string; code: string | null; at: string | null } | null {
  const item = syncOf(row)
  if (!item || item.phase !== 'failed') return null
  const code = item.job?.errorCode ?? null
  const message = item.job?.message ?? null
  return {
    reason: syncErrorText(code, message),
    code,
    at: item.job?.updatedAt ?? null,
  }
}

function syncSizeText(row: AdminLogCollectTask): string {
  const value = syncOf(row)?.extractedBytes
  return typeof value === 'number' && value > 0 ? `解压占用 ${mib(value)}` : ''
}

function syncTimeText(row: AdminLogCollectTask): string {
  const item = syncOf(row)
  const value = item?.completedAt ?? item?.syncedAt ?? null
  return value ? formatTime(value) : ''
}

function canDeleteSync(row: AdminLogCollectTask): boolean {
  const item = syncOf(row)
  return !!item && item.phase === 'ready' && item.directoryReady
}

function canManualSync(row: AdminLogCollectTask): boolean {
  const item = syncOf(row)
  if (!item || canDeleteSync(row)) return false
  return !RUNNING_PHASES.includes(item.phase)
}

function canClassifySync(row: AdminLogCollectTask): boolean {
  const item = syncOf(row)
  return !!item && item.phase === 'failed' && item.job?.errorCode === 'vdi-classification-required'
}

function openClassificationDialog(row: AdminLogCollectTask) {
  const item = syncOf(row)
  const classification = item?.job?.classification
  if (!item || !classification || !row.case_id) return
  classificationTicketId.value = row.case_id
  classificationReason.value = classification.reason ?? item.job?.message ?? '归档内容无法自动归类'
  classificationEvidence.value = classification.classificationEvidence ?? []
  classificationCandidates.value = classification.candidates ?? []
  classificationRoots.value = classification.roots ?? classification.candidates?.[0]?.roots ?? []
  for (const key of Object.keys(classificationInstances)) delete classificationInstances[key]
  for (const root of classificationRoots.value) classificationInstances[root] = { ip: '' }
  classificationSpec.component = classification.component ?? classification.candidates?.[0]?.component ?? 'client'
  classificationSpec.os = classification.os ?? classification.candidates?.[0]?.os ?? undefined
  classificationSpec.ip = classification.ipCandidates?.length === 1 ? classification.ipCandidates[0] : ''
  if (classificationRoots.value.length === 1 && classificationSpec.ip) {
    classificationInstances[classificationRoots.value[0]].ip = classificationSpec.ip
  }
  classificationDialogVisible.value = true
}

async function submitClassification() {
  const ticketId = classificationTicketId.value
  if (!ticketId || !classificationSpec.component) return
  if (['client', 'guest'].includes(classificationSpec.component) && !classificationSpec.os) {
    ElMessage.warning('请选择端类型')
    return
  }
  if (classificationSpec.component !== 'other' && classificationRoots.value.length > 1) {
    if (classificationRoots.value.some(root => !classificationInstances[root]?.ip)) {
      ElMessage.warning('请补充每个实例的 IP')
      return
    }
    classificationSpec.instances = Object.fromEntries(
      classificationRoots.value.map(root => [root, { ip: classificationInstances[root].ip }]),
    )
  } else if (classificationSpec.component !== 'other' && !classificationSpec.ip) {
    ElMessage.warning('请补充实例 IP')
    return
  }
  classificationBusy.value = true
  try {
    await createSyncJob(ticketId, { ...classificationSpec })
    classificationDialogVisible.value = false
    manualSync.ticketId = ticketId
    manualSync.text = '已提交人工归类，等待同步服务接单'
    manualSync.tone = 'info'
    ElMessage.success(`已提交工单 ${ticketId} 的人工归类同步`)
    void trackManualSync(ticketId)
  } catch (error: any) {
    ElMessage.error(`人工归类提交失败：${error?.response?.data?.message ?? error?.message ?? error}`)
  } finally {
    classificationBusy.value = false
  }
}

/** 已被手动删除：本地副本没了，原件仍在日志源服务器上，且不会再被自动拉回。 */
function isManuallyDeleted(row: AdminLogCollectTask): boolean {
  const item = syncOf(row)
  return !!item && item.phase === 'cleaned' && item.cleanupReason === 'manual'
}

/** 选中行里真正可删的工单号（去重：同一工单可能对应多条任务行）。 */
const deletableSelectedIds = computed(() => {
  const ids = new Set<string>()
  for (const row of selectedRows.value) {
    if (canDeleteSync(row) && row.case_id) ids.add(row.case_id)
  }
  return [...ids]
})

function handleSelectionChange(selection: AdminLogCollectTask[]) {
  selectedRows.value = selection
}

function stopManualSyncPolling() {
  if (manualSyncTimer !== null) {
    window.clearInterval(manualSyncTimer)
    manualSyncTimer = null
  }
  manualSync.running = false
}

/** 手动同步的进度文案：要能回答"现在到哪一步、还要多久、结果是什么"。 */
function describeManualSync(item: SyncArtifact | null): { text: string; tone: 'info' | 'success' | 'warning' | 'danger' } {
  // 提交成功后服务端可能还没把它写进 /artifacts：此时显示"未同步"会让人以为没提交上。
  if (!item) return { text: '已提交，等待同步服务接单', tone: 'info' }
  if (item.phase === 'ready') {
    const size = typeof item.extractedBytes === 'number' && item.extractedBytes > 0
      ? ` · 解压占用 ${mib(item.extractedBytes)}`
      : ''
    // 服务端在"没有新归档"时也会给出 ready：这句话是判断"为什么这么快"的唯一依据，
    // 不能只显示一句"已同步解压"让人以为刚拉完一份新包。
    const message = item.job?.message?.trim()
    return { text: `已同步解压${size}${message ? `（${message}）` : ''}`, tone: 'success' }
  }
  if (item.phase === 'failed') {
    return { text: `同步失败：${syncErrorText(item.job?.errorCode ?? null, item.job?.message ?? null)}`, tone: 'danger' }
  }
  if (item.phase === 'cleaned') {
    const reason = item.cleanupReason ? `（${cleanupKindText(item.cleanupReason)}）` : ''
    return { text: `本地副本已清理${reason}`, tone: 'info' }
  }
  if (item.phase === 'cancelled' || item.phase === 'interrupted') {
    return { text: `${phaseText(item.phase)}，可再次同步`, tone: 'warning' }
  }
  if (item.phase === 'fetching') {
    const job = item.job
    const total = job?.totalBytes ?? 0
    if (job && total > 0) {
      const percent = Math.min(100, Math.round((job.receivedBytes / total) * 100))
      return { text: `拉取中 ${percent}% · ${mib(job.receivedBytes)} / ${mib(total)}`, tone: 'warning' }
    }
    return { text: `拉取中 · ${mib(job?.receivedBytes ?? 0)}`, tone: 'warning' }
  }
  if (item.phase === 'extracting') {
    return { text: `解压中 · ${mib(item.job?.extractedBytes ?? item.extractedBytes ?? 0)}`, tone: 'warning' }
  }
  return { text: '排队中', tone: 'warning' }
}

/**
 * 按工单号跟踪刚提交的同步任务。
 * 工单可能在任务进展里没有对应行（手工上传到 5888 的包），所以结果只能挂在按钮旁，
 * 不能指望某一行自己变绿。
 */
async function trackManualSync(ticketId: string) {
  stopManualSyncPolling()
  manualSyncTicks = 0
  manualSync.running = true

  const tick = async () => {
    manualSyncTicks += 1
    await loadSyncArtifacts()
    // 用户改点了另一个工单：旧轮询必须立刻退出，否则会覆盖新工单的状态。
    if (manualSync.ticketId !== ticketId) {
      stopManualSyncPolling()
      return
    }
    const item = syncArtifacts.value[ticketId] ?? null
    const described = describeManualSync(item)
    manualSync.text = described.text
    manualSync.tone = described.tone
    const finished = !!item && !RUNNING_PHASES.includes(item.phase)
    if (finished) {
      stopManualSyncPolling()
      if (item!.phase === 'ready') ElMessage.success(`工单 ${ticketId} 已同步并解压`)
      else if (item!.phase === 'failed') ElMessage.error(`工单 ${ticketId} 同步失败`)
      // 该工单若在列表里，任务行的「包大小 / 产物」列要跟着变，不能等 10s 自动刷新。
      void load()
      return
    }
    if (manualSyncTicks >= MANUAL_SYNC_MAX_TICKS) {
      stopManualSyncPolling()
      manualSync.text = '跟踪超时，已停止自动刷新；请点「刷新」查看最新状态'
      manualSync.tone = 'warning'
    }
  }

  await tick()
  // tick 已经在终态时自己停表，这里只负责启动后续轮询。
  if (manualSync.running && manualSyncTimer === null) {
    manualSyncTimer = window.setInterval(() => void tick(), MANUAL_SYNC_POLL_MS)
  }
}

/** 取消正在跑的同步：新入口能启动几十 GB 的拉取，误点必须能就地止损。 */
async function handleManualSyncCancel() {
  const ticketId = manualSync.ticketId
  if (!ticketId || !manualSync.running) return
  try {
    await cancelSyncJob(ticketId)
    ElMessage.info(`已提交取消请求：工单 ${ticketId}`)
    // 取消不是瞬时完成：继续跟到 cancelled 终态再停表，避免状态行停在"拉取中"。
  } catch (error: any) {
    ElMessage.error(`取消失败：${error?.response?.data?.message ?? error?.message ?? error}`)
  }
}

async function handleToolbarSync() {
  // 工单号复用工单号筛选框：手工上传到日志服务器的包在任务进展里没有行，
  // 只能按工单号发起同步。格式错误当场拦下，不发无意义的请求。
  const ticketId = filters.case_id.trim()
  if (!ticketId) {
    ElMessage.warning('请先在工单号输入框填入工单号')
    return
  }
  if (!TICKET_ID_PATTERN.test(ticketId)) {
    ElMessage.warning('工单号格式错误，应为 Q + 13 位数字')
    return
  }
  manualSyncBusy.value = true
  try {
    await createSyncJob(ticketId)
    manualSync.ticketId = ticketId
    manualSync.text = '已提交，等待同步服务接单'
    manualSync.tone = 'info'
    ElMessage.success(`已提交工单 ${ticketId} 的同步任务`)
    void trackManualSync(ticketId)
  } catch (error: any) {
    // 409 表示该工单已有在跑的任务：不是失败，直接接着跟踪它的进度。
    if (error?.response?.status === 409) {
      manualSync.ticketId = ticketId
      manualSync.text = '该工单正在同步中'
      manualSync.tone = 'warning'
      ElMessage.info('该工单正在同步中，已开始跟踪进度')
      void trackManualSync(ticketId)
      return
    }
    ElMessage.error(`提交失败：${error?.response?.data?.message ?? error?.message ?? error}`)
  } finally {
    manualSyncBusy.value = false
  }
}

function openVdiUpload() {
  vdiUploadTicketId.value = filters.case_id.trim()
  vdiUploadFile.value = null
  vdiImportRows.value = []
  vdiBatchComponent.value = 'client'
  vdiBatchOs.value = 'windows'
  resetVdiUploadState()
  vdiUploadDialogVisible.value = true
}

function resetVdiUploadState() {
  if (vdiUploadTimer) {
    clearInterval(vdiUploadTimer)
    vdiUploadTimer = null
  }
  Object.assign(vdiUploadState, {
    phase: 'idle', loaded: 0, total: 0, percent: 0, speedBytesPerSecond: 0,
    etaSeconds: null, elapsedSeconds: 0, startedAt: 0, error: '',
  })
}

function refreshVdiUploadEstimate() {
  const startedAt = vdiUploadState.startedAt
  if (!startedAt) return
  const elapsedSeconds = Math.max(0, (Date.now() - startedAt) / 1000)
  vdiUploadState.elapsedSeconds = elapsedSeconds
  if (vdiUploadState.loaded <= 0 || elapsedSeconds <= 0) return
  vdiUploadState.speedBytesPerSecond = vdiUploadState.loaded / elapsedSeconds
  if (vdiUploadState.total > vdiUploadState.loaded && vdiUploadState.speedBytesPerSecond > 0) {
    vdiUploadState.etaSeconds = (vdiUploadState.total - vdiUploadState.loaded) / vdiUploadState.speedBytesPerSecond
  } else {
    vdiUploadState.etaSeconds = 0
  }
}

function startVdiUploadProgress() {
  resetVdiUploadState()
  Object.assign(vdiUploadState, { phase: 'uploading', startedAt: Date.now() })
  vdiUploadTimer = window.setInterval(refreshVdiUploadEstimate, 1000)
}

function updateVdiUploadProgress(progress: VdiUploadProgress) {
  vdiUploadState.loaded = progress.loaded
  vdiUploadState.total = progress.total
  vdiUploadState.percent = progress.percent
  if (progress.total > 0 && progress.loaded >= progress.total) {
    vdiUploadState.phase = 'processing'
    vdiUploadState.etaSeconds = null
  }
  refreshVdiUploadEstimate()
}

function stopVdiUploadProgress() {
  if (vdiUploadTimer) {
    clearInterval(vdiUploadTimer)
    vdiUploadTimer = null
  }
}

function vdiUploadSpeedText(): string {
  return vdiUploadState.speedBytesPerSecond > 0 ? `${formatBytes(vdiUploadState.speedBytesPerSecond)}/秒` : '计算中'
}

function vdiUploadPhaseText(): string {
  if (vdiUploadState.phase === 'uploading') return '正在上传压缩包'
  if (vdiUploadState.phase === 'processing') return '服务端正在校验、解压并发布'
  if (vdiUploadState.phase === 'failed') return '上传失败，可修正后重试'
  return ''
}

function chooseVdiFile() {
  vdiFileInput.value?.click()
}

function handleVdiFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  if (vdiImportMode.value) {
    vdiImportRows.value.push(...files.map(file => ({
      id: ++vdiImportRowId,
      file,
      spec: { component: vdiBatchComponent.value, os: vdiBatchOs.value, ip: '', vmid: '', username: '', computer: '' },
      preview: null, token: '', status: 'pending' as const, percent: 0, error: '',
    })))
    vdiUploadFile.value = files[0] ?? vdiUploadFile.value
  } else {
    vdiUploadFile.value = files[0] ?? null
    vdiImportRows.value = files.slice(0, 1).map(file => ({
      id: ++vdiImportRowId,
      file,
      spec: { component: 'client', os: 'windows', ip: '', vmid: '', username: '', computer: '' },
      preview: null, token: '', status: 'pending' as const, percent: 0, error: '',
    }))
  }
  resetVdiUploadState()
  input.value = ''
}

function resetVdiRowPreview(row: VdiImportRow) {
  row.preview = null
  row.token = ''
  row.status = 'pending'
  row.percent = 0
  row.error = ''
  row.spec.instances = undefined
}

function removeVdiRow(id: number) {
  vdiImportRows.value = vdiImportRows.value.filter(row => row.id !== id)
  vdiUploadFile.value = vdiImportRows.value[0]?.file ?? null
}

function applyVdiBatchType() {
  if (vdiBatchComponent.value === 'guest' && !VDI_GUEST_TYPES.includes(vdiBatchOs.value)) {
    vdiBatchOs.value = 'windows'
  }
  for (const row of vdiImportRows.value) {
    if (row.status === 'published') continue
    row.spec.component = vdiBatchComponent.value
    row.spec.os = vdiBatchOs.value
    resetVdiRowPreview(row)
  }
}

function changeVdiRowComponent(row: VdiImportRow) {
  if (row.spec.component === 'guest' && !VDI_GUEST_TYPES.includes(row.spec.os ?? '')) {
    row.spec.os = 'windows'
  }
  resetVdiRowPreview(row)
}

async function previewVdiRows(ticketId: string) {
  vdiUploadBusy.value = true
  try {
    for (const row of vdiImportRows.value) {
      if (row.preview || row.status === 'published') continue
      row.error = ''
      row.status = 'previewing'
      try {
        const result = await previewVdiImport(ticketId, row.file, row.spec, progress => {
          row.percent = progress.percent
        })
        row.preview = result.preview
        row.token = result.previewToken
        row.status = 'previewed'
        if (!row.spec.ip && result.preview.suggestedIp) row.spec.ip = result.preview.suggestedIp
        if (result.preview.groups.length > 1) {
          row.spec.instances = Object.fromEntries(result.preview.groups.map(group => [group.root, {
            ip: result.preview.suggestedIp ?? row.spec.ip, vmid: row.spec.vmid,
            username: row.spec.username, computer: row.spec.computer,
          }]))
        }
      } catch (error) {
        row.status = 'pending'
        row.error = formatVdiUploadFailure(error)
      }
    }
  } finally {
    vdiUploadBusy.value = false
  }
}

async function publishVdiRows(ticketId: string) {
  vdiUploadBusy.value = true
  let published = 0
  try {
    for (const row of vdiImportRows.value) {
      if (!row.preview || row.status === 'published') continue
      row.error = ''
      row.status = 'publishing'
      try {
        await commitVdiImport(ticketId, row.token, row.file.name, { ...row.spec })
        row.status = 'published'
        published++
      } catch (error) {
        row.status = 'previewed'
        row.error = formatVdiUploadFailure(error)
      }
    }
    if (published) {
      ElMessage.success(`已发布 ${published} 个 VDI 压缩包到 ${ticketId}/vdi/`)
      void loadSyncArtifacts()
      if (vdiImportRows.value.length > 0 && vdiImportRows.value.every(row => row.status === 'published')) {
        vdiUploadDialogVisible.value = false
        vdiImportRows.value = []
        vdiUploadFile.value = null
        resetVdiUploadState()
      }
    }
  } finally {
    vdiUploadBusy.value = false
  }
}

async function handleVdiBatch(preview: boolean) {
  const ticketId = vdiUploadTicketId.value.trim()
  if (!TICKET_ID_PATTERN.test(ticketId)) {
    ElMessage.warning('工单号格式错误，应为 Q + 13 位数字')
    return
  }
  if (!vdiImportRows.value.length) {
    ElMessage.warning('请选择 VDI 压缩包')
    return
  }
  if (preview) await previewVdiRows(ticketId)
  else await publishVdiRows(ticketId)
}

async function handleVdiUpload() {
  const ticketId = vdiUploadTicketId.value.trim()
  if (!TICKET_ID_PATTERN.test(ticketId)) {
    vdiUploadState.phase = 'failed'
    vdiUploadState.error = '【规则校验失败】工单号格式错误，应为 Q + 13 位数字'
    ElMessage.warning(vdiUploadState.error)
    return
  }
  const file = vdiUploadFile.value
  if (!file) {
    vdiUploadState.phase = 'failed'
    vdiUploadState.error = '【规则校验失败】请选择 VDI 压缩包'
    ElMessage.warning(vdiUploadState.error)
    return
  }
  vdiUploadBusy.value = true
  startVdiUploadProgress()
  try {
    const receipt = await uploadVdiArchive(ticketId, file, updateVdiUploadProgress)
    ElMessage.success(`VDI 已解压到 ${ticketId}/vdi/，共 ${receipt.fileCount} 个文件`)
    vdiUploadDialogVisible.value = false
    vdiUploadFile.value = null
    vdiImportRows.value = []
    resetVdiUploadState()
    void loadSyncArtifacts()
  } catch (error: any) {
    vdiUploadState.phase = 'failed'
    vdiUploadState.error = formatVdiUploadFailure(error)
    ElMessage.error(vdiUploadState.error)
  } finally {
    vdiUploadBusy.value = false
    stopVdiUploadProgress()
  }
}

function openGuestUpload() {
  guestTicketId.value = filters.case_id.trim()
  guestFiles.value = []
  guestProgress.value = ''
  guestDialogVisible.value = true
}

function selectGuestFiles(event: Event) {
  const input = event.target as HTMLInputElement
  guestFiles.value = Array.from(input.files ?? [])
  input.value = ''
}

async function submitGuestFiles() {
  const ticketId = guestTicketId.value.trim()
  if (!TICKET_ID_PATTERN.test(ticketId)) {
    ElMessage.warning('工单号格式错误，应为 Q + 13 位数字')
    return
  }
  if (!guestFiles.value.length) {
    ElMessage.warning('请选择虚机 Guest 压缩包')
    return
  }
  guestBusy.value = true
  let uploaded = 0
  try {
    for (const file of guestFiles.value) {
      guestProgress.value = `${uploaded + 1}/${guestFiles.value.length} ${file.name}`
      await uploadHciGuestArchive(ticketId, file)
      uploaded++
    }
    guestDialogVisible.value = false
    guestFiles.value = []
    ElMessage.success(`已将 ${uploaded} 个 Guest 包合入 ${ticketId}/hci/`)
    void loadSyncArtifacts()
  } catch (error: any) {
    guestFiles.value = guestFiles.value.slice(uploaded)
    ElMessage.error(`已完成 ${uploaded} 个包，当前包失败：${error?.response?.data?.message ?? error?.message ?? error}`)
    void loadSyncArtifacts()
  } finally {
    guestBusy.value = false
    guestProgress.value = ''
  }
}

async function handleDeleteSync(row: AdminLogCollectTask) {
  const item = syncOf(row)
  if (!item) return
  try {
    // 只描述本地副本和后续影响，不展示文件系统路径，也不出现任何删除命令：
    // 错误路径或命令摆到界面上会直接引导用户删错数据。
    await ElMessageBox.confirm(
      `将删除工单 ${row.case_id} 在平台本地的同步解压副本（同一工单的其它任务也会失去本地副本）；日志源服务器上的原件不受影响。删除后不再自动同步，需要恢复请点「手动同步」。`,
      '删除本地副本',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await deleteSyncArtifact(item.ticketId)
    ElMessage.success('本地副本已删除，后续不再自动同步')
    // 立即回写本地状态，避免等下一轮轮询按钮还停留在"删除副本"。
    markManuallyDeleted(item.ticketId)
  } catch (error: any) {
    ElMessage.error(`删除失败：${error?.response?.data?.message ?? error?.message ?? error}`)
  } finally {
    void loadSyncArtifacts()
  }
}

/** 本地先把工单标成「手动删除」：删除接口已返回，界面不必等下一轮 /artifacts 扫描。 */
function markManuallyDeleted(ticketId: string) {
  const item = syncArtifacts.value[ticketId]
  if (!item) return
  const now = new Date().toISOString()
  syncArtifacts.value = {
    ...syncArtifacts.value,
    [ticketId]: {
      ...item,
      phase: 'cleaned',
      directoryReady: false,
      extractedBytes: null,
      completedAt: null,
      // 墓碑里的原同步时刻：删掉 completedAt 之后，界面上仍能说清"什么时候同步过"。
      syncedAt: item.completedAt ?? item.syncedAt ?? now,
      cleanedAt: now,
      cleanupReason: 'manual',
    },
  }
}

/**
 * 批量删除本地副本。
 *
 * 同步服务只有单工单 DELETE，没有批量端点；前端串行发起即可：
 * 每次删除在服务端是「移入回收站 + 后台清空」，并发发起只会放大磁盘抖动，
 * 也不会带来任何原子性收益（每个工单本来就是独立事务）。
 */
async function handleBatchDelete() {
  const ids = deletableSelectedIds.value
  if (!ids.length || batchDeleting.value) return
  try {
    // 与单条删除同一套约束：只说本地副本与后续影响，不出现路径与删除命令。
    await ElMessageBox.confirm(
      `将删除选中的 ${ids.length} 个工单在平台本地的同步解压副本（同一工单的其它任务也会失去本地副本）；日志源服务器上的原件不受影响。删除后这些工单不再自动同步，需要恢复请逐个点「手动同步」。`,
      `批量删除本地副本（${ids.length} 个工单）`,
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  batchDeleting.value = true
  const failed: Array<{ id: string; reason: string }> = []
  let alreadyGone = 0
  try {
    for (let index = 0; index < ids.length; index += 1) {
      const ticketId = ids[index]
      batchProgress.value = `${index + 1}/${ids.length}`
      try {
        await deleteSyncArtifact(ticketId)
        markManuallyDeleted(ticketId)
      } catch (error: any) {
        // 404 = 期间被自动清理或别人删掉了：不是失败，单独计数，别吓用户。
        if (error?.response?.status === 404) {
          alreadyGone += 1
          continue
        }
        failed.push({ id: ticketId, reason: error?.response?.data?.message ?? error?.message ?? String(error) })
      }
    }
  } finally {
    batchDeleting.value = false
    batchProgress.value = ''
  }

  const deleted = ids.length - failed.length - alreadyGone
  if (failed.length) {
    ElMessage.warning(
      `已删除 ${deleted} 个，${failed.length} 个失败：${failed[0].id} ${failed[0].reason}`,
    )
  } else if (deleted === 0) {
    ElMessage.info('所选工单的本地副本已被清理，无需重复删除')
  } else {
    ElMessage.success(`已删除 ${deleted} 个本地副本，此后不再自动同步`)
  }
  tableRef.value?.clearSelection()
  selectedRows.value = []
  // 服务端是唯一事实源：批量结束后以 /artifacts 为准，不被本地推断长期覆盖。
  void loadSyncArtifacts()
  void load()
}

async function handleManualSync(row: AdminLogCollectTask) {
  const item = syncOf(row)
  if (!item) return
  try {
    await createSyncJob(item.ticketId)
    ElMessage.success('已提交手动同步任务，成功后恢复自动同步')
  } catch (error: any) {
    ElMessage.error(`提交失败：${error?.response?.data?.message ?? error?.message ?? error}`)
  } finally {
    void loadSyncArtifacts()
  }
}

function rateText(transfer: TransferInfo | null | undefined): string {
  if (!transfer) return evidenceEmptyText()
  if (transfer.stalled) return `已停滞 ${transfer.stalled_seconds ?? 0} 秒`
  return transfer.rate_text ?? '—'
}

function etaText(transfer: TransferInfo | null | undefined): string {
  if (!transfer) return '—'
  return formatEta(transfer.eta_sec)
}

async function loadEvidence(tab: string) {
  const task = detailTask.value
  if (!task) return
  evidenceLoading.value = true
  evidenceError.value = ''
  try {
    if (tab === 'transfer' && !transferMetrics.value) {
      transferMetrics.value = await getTransferMetrics(task.task_id)
    } else if (tab === 'artifact' && !artifactManifests.value.length) {
      artifactManifests.value = (await getArtifactManifest(task.task_id)).items
    } else if (tab === 'network' && !networkInfo.value && !networkLoaded.value) {
      const response = await getNetworkProbe(task.task_id)
      networkInfo.value = response.network
      networkLoaded.value = true
    } else if (tab === 'process' && !processLogs.value.length) {
      processLogs.value = (await getProcessLogs(task.task_id)).items
    }
  } catch (error: any) {
    evidenceError.value = `证据读取失败：${error?.response?.data?.detail ?? error?.message ?? error}`
  } finally {
    evidenceLoading.value = false
  }
}

async function loadProcessLogContent(logId: string) {
  const task = detailTask.value
  if (!task || processLogContent.value[logId] !== undefined) return
  try {
    const data = await getProcessLogContent(task.task_id, logId)
    processLogContent.value = { ...processLogContent.value, [logId]: data.content || '（空文件）' }
    processLogTruncated.value = { ...processLogTruncated.value, [logId]: data.truncated }
  } catch (error: any) {
    processLogContent.value = {
      ...processLogContent.value,
      [logId]: `读取失败：${error?.response?.data?.detail ?? error?.message ?? error}`,
    }
  }
}

function openDetail(task: AdminLogCollectTask) {
  detailTask.value = task
  detailData.value = null
  detailHciVersion.value = null
  detailTab.value = 'transfer'
  transferMetrics.value = null
  hostResults.value = []
  hostResultsError.value = ''
  networkInfo.value = null
  artifactManifests.value = []
  processLogs.value = []
  processLogContent.value = {}
  processLogTruncated.value = {}
  networkLoaded.value = false
  evidenceError.value = ''
  detailVisible.value = true
  void loadEvidence('transfer')
  const openedTaskId = task.task_id
  // 逐台明细由桥端在采集完成时上报；请求失败必须显式提示，不能伪装成「旧版桥未上报」。
  void getHostResults(openedTaskId)
    .then((data) => {
      if (!detailVisible.value || detailTask.value?.task_id !== openedTaskId) return
      hostResults.value = data.items
      hostResultsError.value = ''
    })
    .catch((err) => {
      if (!detailVisible.value || detailTask.value?.task_id !== openedTaskId) return
      hostResults.value = []
      const status = (err as { response?: { status?: number } })?.response?.status
      hostResultsError.value = status ? `HTTP ${status}` : '请求失败'
    })
  // 单任务详情带最新传输样本与网络结论；接口不可用时其它页签仍能独立展示。
  void getAdminTask(openedTaskId)
    .then((data) => {
      // 切单或关抽屉后旧请求不得覆盖新任务，否则管理员会看到别人的 detail。
      if (!detailVisible.value || detailTask.value?.task_id !== openedTaskId) return
      // 列表行只带 6 个证据键；完整 detail 回写后，逐台明细与结构化原文才有数据可读。
      detailTask.value = { ...detailTask.value!, ...data }
      detailData.value = data
      if (data.network) {
        networkInfo.value = data.network
        networkLoaded.value = true
      }
      if (data.transfer && !transferMetrics.value) {
        transferMetrics.value = { task_id: openedTaskId, items: [], latest: data.transfer }
      }
    })
    .catch(() => { detailData.value = null })
  // HCI 版本来自工单环境快照；接口不可用或归属校验失败时只显示架构，不阻断详情。
  if (task.case_id && task.client_id) {
    void getTaskEnvironmentHciVersion(task.case_id, task.client_id)
      .then((version) => {
        // 切单或关抽屉后旧请求不得覆盖新任务，与 getAdminTask 同一保护。
        if (!detailVisible.value || detailTask.value?.task_id !== openedTaskId) return
        detailHciVersion.value = version
      })
      .catch(() => { detailHciVersion.value = null })
  }
}

watch(detailTab, (tab) => void loadEvidence(tab))

async function copyPath(value: string | null) {
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    ElMessage.success('路径已复制')
  } catch {
    ElMessage.warning('浏览器不允许复制，请手动选中路径文本')
  }
}

const bucketKeys = ['pending', 'success', 'partial', 'unfinished', 'failed', 'cancelled'] as const
// 统计桶标签同样只认契约：口径层与展示层必须能对账，前后端不能各写一份。
const bucketLabels = BUCKET_LABELS

/** 统计条只展示后端五桶，且现场给出可对账数字；口径不一致时显式告警。 */
const conclusionBuckets = computed(() => {
  const s = summary.value
  if (s?.by_conclusion) return s.by_conclusion
  return {
    pending: s?.transferring ?? 0,
    success: s?.delivered ?? 0,
    partial: 0,
    unfinished: 0,
    failed: s?.failed ?? 0,
    cancelled: 0,
  }
})

const bucketSum = computed(() =>
  bucketKeys.reduce((sum, key) => sum + (conclusionBuckets.value[key] ?? 0), 0),
)

const summaryIdentityOk = computed(() => {
  const s = summary.value
  if (!s?.by_conclusion) return true
  return bucketSum.value === s.total
})

const summaryCells = computed(() => [
  { label: '总数', value: summary.value?.total ?? 0 },
  ...bucketKeys.map((key) => ({ label: bucketLabels[key], value: conclusionBuckets.value[key] ?? 0 })),
])
</script>

<template>
  <div class="upload-panel">
    <div class="upload-summary">
      <div v-for="cell in summaryCells" :key="cell.label" class="upload-summary-cell">
        <div class="upload-summary-value">{{ cell.value }}</div>
        <div class="upload-sub">{{ cell.label }}</div>
      </div>
      <div class="upload-summary-cell">
        <div class="upload-summary-value">{{ summary?.p1.total ?? 0 }} / {{ summary?.p2.total ?? 0 }}</div>
        <div class="upload-sub">P1 直传 / P2 中转</div>
      </div>
      <div class="upload-summary-cell">
        <div class="upload-summary-value">{{ summary?.p1.transferring ?? 0 }} / {{ summary?.p2.transferring ?? 0 }}</div>
        <div class="upload-sub">传输中 P1 / P2</div>
      </div>
    </div>
    <div v-if="vdiOnlyTickets.length" class="upload-sub">
      仅有 VDI 资料的工单：
      <span v-for="(material, index) in vdiOnlyTickets" :key="material.ticketId">
        {{ index ? '、' : '' }}{{ material.ticketId }}（{{ vdiOnlyStatusText(material) }}）
      </span>
    </div>
    <div v-if="hciOnlyTickets.length" class="upload-sub">
      仅有 HCI/Guest 资料的工单：
      <span v-for="(material, index) in hciOnlyTickets" :key="material.ticketId">
        {{ index ? '、' : '' }}{{ material.ticketId }}（HCI 已同步{{ material.hci.guestBatchCount ? `，Guest 补传 ${material.hci.guestBatchCount} 批` : '' }}）
      </span>
    </div>
    <div v-if="!summaryIdentityOk" class="upload-error">
      统计恒等式异常：五桶合计 {{ bucketSum }}，总数 {{ summary?.total ?? 0 }}；请刷新重试。
    </div>
    <div v-else-if="summary?.by_conclusion" class="upload-sub">
      统计口径可对账：进行中 + 已交付 + 有疑点 + 失败 + 已取消 = {{ bucketSum }} = 总数 {{ summary.total }}
    </div>

    <el-card shadow="never">
      <div class="upload-toolbar">
        <!-- 周期切换即查询：选择后直接走与「查询」同一函数，避免用户忘记点按钮看到旧数据。 -->
        <el-select v-model="filters.days" style="width: 92px" @change="search">
          <el-option :value="1" label="当天" />
          <el-option :value="7" label="近 7 天" />
          <el-option :value="14" label="近 14 天" />
          <el-option :value="30" label="近 30 天" />
          <el-option :value="0" label="全部" />
        </el-select>
        <el-input
          v-model="filters.case_id"
          placeholder="工单号"
          clearable
          style="width: 124px"
          @keyup.enter="search"
        />
        <el-select
          v-model="filters.upload_mode"
          clearable
          placeholder="交付路径"
          style="width: 100px"
          @change="search"
        >
          <el-option value="acli_direct" label="P1 直传" />
          <el-option value="bridge_relay" label="P2 中转" />
        </el-select>
        <el-select
          v-model="filters.status"
          clearable
          placeholder="采集状态"
          style="width: 100px"
          @change="search"
        >
          <el-option v-for="(text, value) in STATUS_TEXT" :key="value" :value="value" :label="text" />
        </el-select>
        <el-select
          v-model="filters.delivery_status"
          clearable
          placeholder="交付结论"
          style="width: 100px"
          @change="search"
        >
          <el-option v-for="(text, value) in DELIVERY_TEXT" :key="value" :value="value" :label="text" />
        </el-select>
        <el-checkbox v-model="filters.includeSynthetic" @change="search">包含验证/压测</el-checkbox>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="resetFilters">重置</el-button>
        <!-- 按工单号手动同步：手工上传到日志服务器的包在任务进展里没有采集任务行，
             只能用这个入口补一次同步。工单号复用左侧筛选框，不另设输入框。 -->
        <el-button
          type="primary"
          plain
          :loading="manualSyncBusy"
          title="按工单号手动同步日志：用于手工上传到日志服务器、任务进展里没有采集任务的包"
          @click="handleToolbarSync"
        >同步</el-button>
        <el-button type="success" plain @click="openVdiUpload">
          <el-icon><Upload /></el-icon>
          上传 VDI
        </el-button>
        <el-button type="primary" plain @click="openGuestUpload">上传 HCI 虚机日志</el-button>
        <div class="upload-toolbar-right">
          <!-- 三个次要操作收成图标 + 悬停提示：筛选条件较多，文字按钮会把这一行挤到
               第二行；图标不换行，删除数量用角标继续可见。 -->
          <el-tooltip content="自动清理记录" placement="top">
            <el-button class="upload-icon-btn" circle aria-label="清理记录" @click="openCleanupEvents">
              <el-icon><Document /></el-icon>
            </el-button>
          </el-tooltip>
          <el-tooltip
            :content="deletableSelectedIds.length
              ? `批量删除所选 ${deletableSelectedIds.length} 个工单的本地副本`
              : '勾选可删行后批量删除本地副本'"
            placement="top"
          >
            <el-badge
              class="upload-icon-btn upload-batch-badge"
              :value="batchDeleting ? batchProgress : deletableSelectedIds.length"
              :hidden="!deletableSelectedIds.length"
              :offset="[-4, 2]"
            >
              <el-button
                type="danger"
                plain
                circle
                aria-label="批量删除副本"
                :loading="batchDeleting"
                :disabled="!deletableSelectedIds.length || batchDeleting"
                @click="handleBatchDelete"
              >
                <el-icon><Delete /></el-icon>
              </el-button>
            </el-badge>
          </el-tooltip>
          <el-tooltip content="刷新列表" placement="top">
            <el-button class="upload-icon-btn" circle aria-label="刷新" @click="load">
              <el-icon><Refresh /></el-icon>
            </el-button>
          </el-tooltip>
        </div>
      </div>

      <div v-if="manualSync.ticketId" class="upload-sync-line">
        <span class="upload-sub">同步 {{ manualSync.ticketId }}</span>
        <el-tag :type="manualSync.tone" size="small" :effect="manualSync.running ? 'plain' : 'light'">
          {{ manualSync.text }}
        </el-tag>
        <el-button v-if="manualSync.running" link type="danger" size="small" @click="handleManualSyncCancel">
          取消同步
        </el-button>
      </div>

      <div v-if="errorText" class="upload-error">{{ errorText }}</div>

      <input
        ref="vdiFileInput"
        class="vdi-file-input"
        type="file"
        :multiple="vdiImportMode"
        accept=".zip,.tar,.tgz,.tar.gz,.tar.xz,.tar.bz2,.tar.zst"
        @change="handleVdiFileChange"
      >
      <input ref="guestInput" class="vdi-file-input" type="file" multiple
        accept=".zip,.tar,.tgz,.tar.gz,.tar.xz,.tar.bz2" @change="selectGuestFiles">

      <el-dialog v-model="guestDialogVisible" title="批量上传 HCI 虚机日志" width="560px" :close-on-click-modal="!guestBusy">
        <div class="vdi-upload-form">
          <el-input v-model="guestTicketId" placeholder="工单号，例如 Q2026010100001" :disabled="guestBusy">
            <template #prepend>工单号</template>
          </el-input>
          <div class="vdi-upload-file-row">
            <el-button :disabled="guestBusy" @click="guestInput?.click()">选择多个压缩包</el-button>
            <span class="upload-sub">已选 {{ guestFiles.length }} 个包</span>
          </div>
          <div class="upload-sub">每个包以 hci/ 为根，仅包含 windows_&lt;VMID&gt;_&lt;IP&gt;/、linux_&lt;VMID&gt;_&lt;IP&gt;/ 虚机目录。一个包也可以放多台虚机。</div>
          <div v-if="guestProgress" class="upload-sub">正在上传 {{ guestProgress }}</div>
        </div>
        <template #footer>
          <el-button :disabled="guestBusy" @click="guestDialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="guestBusy" @click="submitGuestFiles">上传并合入</el-button>
        </template>
      </el-dialog>

      <el-dialog
        v-model="classificationDialogVisible"
        title="人工归类远端 VDI 日志"
        width="560px"
        :close-on-click-modal="!classificationBusy"
        :close-on-press-escape="!classificationBusy"
      >
        <el-alert type="warning" :closable="false" :title="classificationReason" />
        <div v-if="classificationEvidence.length" class="upload-sub classification-evidence">
          识别证据：{{ classificationEvidence.join('、') }}
        </div>
        <div class="vdi-upload-form classification-form">
          <el-select v-model="classificationSpec.component" placeholder="选择组件" :disabled="classificationBusy">
            <el-option label="客户端日志" value="client" />
            <el-option label="虚拟机 OS 日志" value="guest" />
            <el-option label="VDC 日志" value="vdc" />
            <el-option label="SBC 服务器日志" value="sbc" />
            <el-option label="PC 纳管服务器日志" value="pc" />
            <el-option label="IOM 日志" value="iom" />
            <el-option label="aspace 日志" value="aspace" />
            <el-option label="Other 日志" value="other" />
          </el-select>
          <el-select v-if="['client', 'guest'].includes(classificationSpec.component ?? '')"
            v-model="classificationSpec.os" placeholder="选择端类型" :disabled="classificationBusy">
            <el-option v-for="osType in (classificationSpec.component === 'guest' ? VDI_GUEST_TYPES : VDI_CLIENT_TYPES)"
              :key="osType" :label="osType" :value="osType" />
          </el-select>
          <el-input v-if="classificationSpec.component !== 'other' && classificationRoots.length <= 1" v-model="classificationSpec.ip"
            placeholder="实例 IP" :disabled="classificationBusy" />
          <template v-if="classificationSpec.component !== 'other' && classificationRoots.length > 1">
            <div v-for="root in classificationRoots" :key="root">
              <div class="upload-sub">实例：{{ root }}</div>
              <el-input v-model="classificationInstances[root].ip" placeholder="实例 IP" :disabled="classificationBusy" />
            </div>
          </template>
          <div v-if="classificationCandidates.length" class="upload-sub">
            自动候选：{{ classificationCandidates.map(candidate => `${candidate.component ?? '未知'} / ${candidate.os ?? '未区分'}`).join('、') }}
          </div>
        </div>
        <template #footer>
          <el-button :disabled="classificationBusy" @click="classificationDialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="classificationBusy" @click="submitClassification">确认并重新同步</el-button>
        </template>
      </el-dialog>

      <el-dialog
        v-model="vdiUploadDialogVisible"
        title="上传 VDI 日志压缩包"
        width="720px"
        :show-close="!vdiUploadBusy"
        :close-on-click-modal="!vdiUploadBusy"
        :close-on-press-escape="!vdiUploadBusy"
      >
        <div class="vdi-upload-form">
          <el-input v-model="vdiUploadTicketId" placeholder="工单号，例如 Q2026010100001"
            :disabled="vdiUploadBusy || vdiImportRows.some(row => row.status === 'published')" clearable>
            <template #prepend>工单号</template>
          </el-input>
          <div class="vdi-upload-file-row">
            <el-button :disabled="vdiUploadBusy" @click="chooseVdiFile">{{ vdiImportMode ? '选择多个压缩包' : '选择压缩包' }}</el-button>
            <span class="upload-sub">{{ vdiImportMode ? `已选 ${vdiImportRows.length} 个包` : (vdiUploadFile?.name ?? '尚未选择文件') }}</span>
          </div>
          <el-radio-group v-model="vdiImportMode" :disabled="vdiUploadBusy || vdiImportRows.some(row => row.status === 'published')">
            <el-radio :value="false">已整理的 vdi 整包</el-radio>
            <el-radio :value="true">组件原始日志包</el-radio>
          </el-radio-group>
          <template v-if="vdiImportMode">
            <div v-if="vdiImportRows.length > 1" class="vdi-upload-file-row">
              <el-select v-model="vdiBatchComponent" aria-label="批量组件" placeholder="批量设置组件">
                <el-option label="客户端日志" value="client" />
                <el-option label="虚拟机 OS 日志" value="guest" />
                <el-option label="VDC 日志" value="vdc" />
                <el-option label="SBC 服务器日志" value="sbc" />
                <el-option label="PC 纳管服务器日志" value="pc" />
                <el-option label="IOM 日志" value="iom" />
                <el-option label="aspace 日志" value="aspace" />
                <el-option label="Other 日志" value="other" />
              </el-select>
              <el-select v-if="['client', 'guest'].includes(vdiBatchComponent)" v-model="vdiBatchOs" aria-label="批量端类型" placeholder="批量设置端类型">
                <el-option v-for="osType in (vdiBatchComponent === 'guest' ? VDI_GUEST_TYPES : VDI_CLIENT_TYPES)" :key="osType" :label="osType" :value="osType" />
              </el-select>
              <el-button :disabled="vdiUploadBusy" @click="applyVdiBatchType">应用到未发布包</el-button>
            </div>
            <div class="vdi-import-list">
            <div v-for="row in vdiImportRows" :key="row.id" class="vdi-import-row">
              <div class="vdi-upload-file-row">
                <strong>{{ row.file.name }}</strong>
                <el-tag :type="row.status === 'published' ? 'success' : row.error ? 'danger' : 'info'" size="small">
                  {{ row.status === 'published' ? '已发布' : row.status === 'previewing' ? `预览中 ${row.percent}%` : row.status === 'publishing' ? '发布中' : row.error ? '需处理' : row.preview ? '待发布' : '待预览' }}
                </el-tag>
                <el-button v-if="row.status !== 'published'" link type="danger" :disabled="vdiUploadBusy"
                  @click="removeVdiRow(row.id)">移除</el-button>
              </div>
            <el-select v-model="row.spec.component" placeholder="选择组件" :disabled="vdiUploadBusy || row.status === 'published'" @change="changeVdiRowComponent(row)">
              <el-option label="客户端日志" value="client" />
              <el-option label="虚拟机 OS 日志" value="guest" />
              <el-option label="VDC 日志" value="vdc" />
              <el-option label="SBC 服务器日志" value="sbc" />
              <el-option label="PC 纳管服务器日志" value="pc" />
              <el-option label="IOM 日志" value="iom" />
              <el-option label="aspace 日志" value="aspace" />
              <el-option label="Other 日志" value="other" />
            </el-select>
            <el-select v-if="['client', 'guest'].includes(row.spec.component)" v-model="row.spec.os" placeholder="选择端类型" :disabled="vdiUploadBusy || row.status === 'published'" @change="resetVdiRowPreview(row)">
              <el-option v-for="osType in (row.spec.component === 'guest' ? VDI_GUEST_TYPES : VDI_CLIENT_TYPES)" :key="osType" :label="osType" :value="osType" />
            </el-select>
            <el-alert v-if="row.error" type="error" :closable="false" :title="row.error" />
            <el-alert v-if="row.preview" type="info" :closable="false"
              :title="`识别到 ${row.preview.matched.join('、') || 'Other 附件'}，共 ${row.preview.files} 个文件`" />
            <el-alert v-if="row.preview?.suggestedIp" type="success" :closable="false"
              :title="`已从${row.preview.ipSources?.[0]?.source ?? '日志目录'}自动识别 IP：${row.preview.suggestedIp}${(row.preview.ipCandidates?.length ?? 0) > 1 ? `（候选：${row.preview.ipCandidates?.join('、')}）` : ''}`" />
            <template v-if="row.preview && row.preview.groups.length === 1 && row.status !== 'published'">
              <el-input v-if="row.spec.component !== 'other'" v-model="row.spec.ip" placeholder="实例 IP" :disabled="vdiUploadBusy" />
            </template>
            <div v-for="group in row.preview && row.preview.groups.length > 1 ? row.preview.groups : []" :key="group.root" class="vdi-import-group">
              <div>{{ group.root }}（{{ group.files }} 个文件）</div>
              <template v-if="row.spec.instances?.[group.root] && row.status !== 'published'">
                <el-input v-if="row.spec.component !== 'other'" v-model="row.spec.instances[group.root].ip" placeholder="实例 IP" :disabled="vdiUploadBusy" />
              </template>
            </div>
            </div>
            </div>
          </template>
          <div v-else class="upload-sub">压缩包根目录必须为 vdi/，上传后发布到工单号/vdi/。</div>
          <div v-if="!vdiImportMode && vdiUploadState.phase !== 'idle'" class="vdi-upload-status">
            <div class="vdi-upload-status-head">
              <span>{{ vdiUploadPhaseText() }}</span>
              <span v-if="vdiUploadState.phase === 'uploading'">{{ vdiUploadState.percent }}%</span>
            </div>
            <el-progress
              :percentage="vdiUploadState.percent"
              :status="vdiUploadState.phase === 'failed' ? 'exception' : undefined"
              :indeterminate="vdiUploadState.phase === 'processing'"
              :duration="2"
            />
            <div class="upload-sub vdi-upload-progress-detail">
              <span>已上传 {{ formatBytes(vdiUploadState.loaded) }} / {{ formatBytes(vdiUploadState.total) }}</span>
              <span v-if="vdiUploadState.phase === 'uploading'">速度 {{ vdiUploadSpeedText() }}</span>
              <span v-if="vdiUploadState.phase === 'uploading'">预计剩余 {{ formatEta(vdiUploadState.etaSeconds) }}</span>
              <span v-if="vdiUploadState.phase === 'processing'">服务端处理时间取决于文件数量和解压耗时</span>
            </div>
            <el-alert v-if="vdiUploadState.error" type="error" :closable="false" :title="vdiUploadState.error" />
          </div>
        </div>
        <template #footer>
          <el-button :disabled="vdiUploadBusy" @click="vdiUploadDialogVisible = false">取消</el-button>
          <template v-if="vdiImportMode">
            <el-button :disabled="vdiUploadBusy || !vdiRowsNeedPreview" @click="handleVdiBatch(true)">{{ vdiRowsCanPublish ? '预览剩余包' : '上传并预览' }}</el-button>
            <el-button type="primary" :loading="vdiUploadBusy" :disabled="!vdiRowsCanPublish" @click="handleVdiBatch(false)">确认并发布</el-button>
          </template>
          <el-button v-else type="primary" :loading="vdiUploadBusy" @click="handleVdiUpload">上传并解压</el-button>
        </template>
      </el-dialog>

      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="rows"
        row-key="task_id"
        size="small"
        border
        empty-text="所选时间范围内没有日志收集任务"
        @selection-change="handleSelectionChange"
      >
        <!-- 只有「已有本地副本可删」的行才能勾选：否则用户会选中一堆删不掉的工单。
             reserve-selection 让 10s 自动刷新不会清掉勾选（换查询/翻页时显式清）。
             勾选列只放一个 14px 复选框：实测 30 起复选框左右留白各 8px 且不被裁，
             再宽只是把空白加到右侧，故取 30（原 34）。 -->
        <el-table-column type="selection" width="30" :selectable="canDeleteSync" reserve-selection />
        <!-- 固定列宽公式：列宽 = 最长内容自然宽 + 18px（cell 左右内边距各 8px + 两侧 1px 边框）。
             少给这 18px 就会折行，多给则全部变成右侧空白——这正是原来每列右边空一截的成因。
             实测（1440 视口 / 11.5px 等宽字体）：工单号自然宽 97px → 97+18=115，取 116。 -->
        <el-table-column label="工单号" width="116">
          <template #default="{ row }"><code class="upload-code">{{ row.case_id }}</code></template>
        </el-table-column>
        <!-- 下限由表头自己决定：表头「创建 / 完成 / 活动」粗体实测 92px，
             正文三行都是「YYYY-MM-DD HH:mm」，实测 90.3px，取 112 两行都单行且左右各留 8~10px。 -->
        <el-table-column label="创建 / 完成 / 活动" width="112">
          <template #default="{ row }">
            <!-- 三行同一格式、同一字号，纵向对比才成立：创建 → 完成 → 最近诊断活动。 -->
            <div class="upload-sub" title="任务创建时间">{{ formatTime(row.created_at) }}</div>
            <div class="upload-sub" title="任务完成时间">{{ formatTime(row.finished_at) }}</div>
            <div
              class="upload-sub upload-activity"
              :title="`最近 DSH 会话活动：${dshActivityText(row)}${dshSessionCountText(row) ? `（${dshSessionCountText(row)}）` : ''}`"
            >{{ dshActivityText(row) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="错误" min-width="110">
          <template #default="{ row }">
            <span class="upload-sub">{{ row.error_code || row.error_message || '—' }}</span>
          </template>
        </el-table-column>
        <!-- 交付路径：标签文案固定为「P1 直传日志服务器」（9 字 + 左右各 7px 内边距
             + 1px 边框 ≈ 117px），列内边距左右各 8px，故最小 135px。
             旧值 100 / 88 都会把标签裁掉后半截，属于「收窄过头的回归」。 -->
        <el-table-column label="交付路径" width="136">
          <template #default="{ row }">
            <el-tag size="small" :type="row.upload_mode === 'acli_direct' ? 'warning' : 'info'">
              {{ MODE_TEXT[row.upload_mode] ?? '未定' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="环节 / 结论" min-width="150">
          <template #default="{ row }">
            <div>
              <span class="upload-sub">{{ conclusionOf(row).phase }} · </span>
              <el-tag size="small" :type="conclusionOf(row).tone">{{ conclusionOf(row).label }}</el-tag>
            </div>
            <div v-if="conclusionOf(row).progress !== null" class="upload-sub">
              合成进度 {{ conclusionOf(row).progress }}%
            </div>
            <div v-else class="upload-sub">合成进度 —</div>
            <div v-if="conclusionOf(row).conditions.length" class="upload-sub">
              {{ conclusionOf(row).conditions.map(item => item.label).join('、') }}
            </div>
            <div v-if="hasArchiveFact(row)" class="upload-sub">
              <el-tag size="small" type="success">本工单已有归档</el-tag>
            </div>
          </template>
        </el-table-column>
        <!-- 下限由表头「日志服务器真实进度」决定：粗体实测 108px + 18 = 126，取 128 留 2px 抗字体差异。
             正文最长是「日志服务器已收妥（服务端 sha256: …）」，本身就要折行；
             与其为它留 180 再让别的行大片留白，不如按表头定宽、让长句自然折行。 -->
        <el-table-column label="日志服务器真实进度" width="128">
          <template #default="{ row }"><span class="upload-sub">{{ progressText(row) }}</span></template>
        </el-table-column>
        <!-- 「包大小 / 产物」是本次唯一要加宽的列：同步失败行要同时放下
             「原因：…」与「错误码 xxx · 时间 失败」两行，窄列会把原因折成两行、
             整格堆到 6~7 行。实测原因句最长 319.4px，340 才刚好单行；客户机字体
             （非本机的 Times New Roman 回退）普遍略宽，故取 360 留出余量，
             保证「原因」不被折行，其余行的排版不受影响。 -->
        <el-table-column label="包大小 / 产物" width="360">
          <template #default="{ row }">
            <!-- 两个体积数字（压缩包、解压占用）共用 .upload-size，数量级对比要一眼可见，
                 状态与时间才是次要信息。 -->
            <div class="upload-size">压缩包 {{ artifactText(row) }}</div>
            <div v-if="syncSizeText(row)" class="upload-size">{{ syncSizeText(row) }}</div>
            <div v-if="row.artifact" class="upload-sub">
              {{ row.artifact.quality_label }} · {{ row.artifact.reason_text }}
            </div>
            <div v-else class="upload-sub">包内容未探测</div>
            <div class="upload-sub">同步：<span v-if="isManuallyDeleted(row)"><el-tag size="small" type="info">副本已删除</el-tag> 不再自动同步</span><span v-else>{{ syncStatusText(row) }}</span></div>
            <div class="upload-sub">VDI：{{ vdiStatusText(row) }}</div>
            <div v-if="hciTaskRecordText(row)" class="upload-sub">HCI：{{ hciTaskRecordText(row) }}</div>
            <!-- 失败原因必须在这里展开：只给「可手动重试」等于把排查成本转给管理员。 -->
            <div v-if="syncFailureOf(row)" class="upload-sub upload-sync-error">
              原因：{{ syncFailureOf(row)!.reason }}
            </div>
            <div v-if="syncFailureOf(row)?.code" class="upload-sub upload-sync-error">
              错误码 {{ syncFailureOf(row)!.code }}
              <template v-if="syncFailureOf(row)!.at">· {{ formatTime(syncFailureOf(row)!.at) }} 失败</template>
            </div>
            <div v-if="syncTimeText(row)" class="upload-sub">
              {{ isManuallyDeleted(row) ? '原同步完成' : '同步完成' }} {{ syncTimeText(row) }}
            </div>
          </template>
        </el-table-column>
        <!-- 两行：「该环节尚无上报记录」103.5px、「预计完成 99 小时 59 分」116.3px，
             取 138 = 116.3 + 18 + 余量，两行都单行；旧值 150 右空 34px。 -->
        <el-table-column label="速率 / ETA" width="138">
          <template #default="{ row }">
            <div class="upload-sub">{{ rateText(row.transfer) }}</div>
            <div class="upload-sub">预计完成 {{ etaText(row.transfer) }}</div>
          </template>
        </el-table-column>
        <!-- 耗时最长是「99 小时 59 分」67.8px + 18 = 86；旧值 100 右侧空 34px。 -->
        <el-table-column label="耗时" width="88">
          <template #default="{ row }"><span class="upload-sub">{{ elapsedText(row) }}</span></template>
        </el-table-column>
        <el-table-column label="交付事实" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="deliveryTagType(row.delivery_status)">
              {{ DELIVERY_TEXT[row.delivery_status] ?? row.delivery_status }}
            </el-tag>
          </template>
        </el-table-column>
        <!-- 最近核验只有一行「YYYY-MM-DD HH:mm」，真实渲染宽 90px（不是字面推算的 82.7），
             故 90 + 18 = 108；旧值 126 右侧空 31px 且日期被折成两行。 -->
        <el-table-column label="最近核验" width="108">
          <template #default="{ row }">
            <span class="upload-sub">
              {{ formatTime((row.archive_check?.checked_at as string) ?? row.delivery_finished_at) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="客户 / client_id" min-width="150">
          <template #default="{ row }">
            <div>{{ row.customer_name || '未关联客户' }}</div>
            <div class="upload-sub">{{ row.client_id || '—' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="发起节点" width="118">
          <template #default="{ row }"><span class="upload-sub">{{ row.origin_node_ip || '—' }}</span></template>
        </el-table-column>
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openDetail(row)">详情</el-button>
            <el-button
              v-if="canDeleteSync(row)"
              link
              type="danger"
              size="small"
              @click="handleDeleteSync(row)"
            >删除副本</el-button>
            <el-button
              v-if="canClassifySync(row)"
              link
              type="warning"
              size="small"
              @click="openClassificationDialog(row)"
            >人工归类</el-button>
            <el-button
              v-else-if="canManualSync(row)"
              link
              type="primary"
              size="small"
              @click="handleManualSync(row)"
            >手动同步</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-pagination
        v-model:current-page="page"
        v-model:page-size="pageSize"
        :total="total"
        :page-sizes="[20, 50, 100]"
        layout="total, sizes, prev, pager, next"
        class="upload-pagination"
        @current-change="handlePageChange"
        @size-change="handlePageSizeChange"
      />
    </el-card>

    <!-- 左缘拖拽手柄由 el-drawer 的 resizable 提供：不自建 mousedown 监听，
         否则会与组件内部 size / isResizing 状态互相重置。 -->
    <el-drawer
      v-model="detailVisible"
      title="日志收集任务详情（只读）"
      size="46%"
      resizable
      destroy-on-close
    >
      <template v-if="detailTask">
        <el-descriptions :column="1" size="small" border>
          <el-descriptions-item label="任务 ID">{{ detailTask.task_id }}</el-descriptions-item>
          <el-descriptions-item label="工单号">{{ detailTask.case_id }}</el-descriptions-item>
          <el-descriptions-item label="客户名">{{ detailTask.customer_name || '未关联客户' }}</el-descriptions-item>
          <el-descriptions-item label="client_id">{{ detailTask.client_id || '—' }}</el-descriptions-item>
          <el-descriptions-item label="任务来源">{{ taskSourceText }}</el-descriptions-item>
          <el-descriptions-item label="版本架构">{{ versionArchitectureText || '—' }}</el-descriptions-item>
          <el-descriptions-item label="acli版本">{{ acliVersionText || '—' }}</el-descriptions-item>
          <el-descriptions-item label="采集状态">{{ STATUS_TEXT[detailTask.status] ?? detailTask.status }}（{{ detailTask.progress }}%）</el-descriptions-item>
          <el-descriptions-item label="交付结论">{{ DELIVERY_TEXT[detailTask.delivery_status] ?? detailTask.delivery_status }}</el-descriptions-item>
          <el-descriptions-item label="代传状态">{{ detailTask.relay_status }}</el-descriptions-item>
          <el-descriptions-item label="压缩包大小">{{ formatBytes(detailTask.archive_size) }}</el-descriptions-item>
          <el-descriptions-item label="日志服务器进度">{{ progressText(detailTask) }}</el-descriptions-item>
          <el-descriptions-item label="错误码 / 原因">{{ detailTask.error_code || '—' }} {{ detailTask.error_message || '' }}</el-descriptions-item>
          <el-descriptions-item label="调用链 trace_id">{{ detailTask.trace_id || '—' }}</el-descriptions-item>
          <el-descriptions-item :label="UI_TEXT.admin.attribution_source">{{ attributionSource }}</el-descriptions-item>
          <el-descriptions-item label="创建 / 完成 / 交付完成">
            {{ formatTime(detailTask.created_at) }} / {{ formatTime(detailTask.finished_at) }} /
            {{ formatTime(detailTask.delivery_finished_at) }}
          </el-descriptions-item>
        </el-descriptions>

        <el-divider content-position="left">客户下发参数（与客户侧界面一致）</el-divider>
        <el-descriptions :column="1" size="small" border>
          <el-descriptions-item label="故障场景">
            <div class="upload-param-block">
              <el-tag size="small" :type="scenarioKindLabel === '自定义场景' ? 'warning' : 'primary'" effect="plain">
                {{ scenarioKindLabel }}
              </el-tag>
              <span v-if="customScenarioText" class="upload-sub">{{ customScenarioText }}</span>
              <el-tag
                v-for="mod in moduleLabelItems"
                :key="mod.code"
                size="small"
                effect="plain"
              >{{ mod.label }}</el-tag>
              <span v-if="!moduleLabelItems.length && !customScenarioText" class="upload-sub">—</span>
            </div>
            <div v-if="collectionModulesExtrasText" class="upload-sub upload-param-meta">
              {{ collectionModulesExtrasText }}
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="时间范围">{{ dateRangeText || '—' }}</el-descriptions-item>
          <el-descriptions-item label="交付路径">
            {{ MODE_TEXT[detailTask.upload_mode] ?? '未定' }}
            <div v-if="detailForProbe?.remote_url" class="upload-sub">
              上传目标：<code class="upload-code">{{ detailForProbe.remote_url }}</code>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="发起节点">{{ detailTask.origin_node_ip || '—' }}</el-descriptions-item>
          <el-descriptions-item label="目标主机">
            <div>{{ targetHostsSummary.summary || '—' }}</div>
            <div v-if="targetHostsSummary.ips.length" class="upload-param-block upload-param-meta">
              <code v-for="ip in targetHostsSummary.ips" :key="ip" class="upload-code">{{ ip }}</code>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="额外收集路径">
            <div v-if="extraPathsList.length" class="upload-param-block">
              <code v-for="p in extraPathsList" :key="p" class="upload-code">{{ p }}</code>
            </div>
            <span v-else class="upload-sub">未填写</span>
          </el-descriptions-item>
          <el-descriptions-item v-if="preflightMissingList.length" label="预检未命中路径">
            <div class="upload-param-block">
              <code v-for="p in preflightMissingList" :key="p" class="upload-code">{{ p }}</code>
            </div>
          </el-descriptions-item>
        </el-descriptions>

        <div class="upload-detail-paths">
          <div v-if="progressMap[detailTask.task_id]?.target_path" class="upload-path-row">
            <span class="upload-sub">日志服务器归档路径</span>
            <code class="upload-code">{{ progressMap[detailTask.task_id].target_path }}</code>
            <el-button size="small" @click="copyPath(progressMap[detailTask.task_id].target_path)">复制路径</el-button>
          </div>
          <div v-if="detailTask.archive_check" class="upload-sub">
            最近一次归档核验：{{ JSON.stringify(detailTask.archive_check) }}
          </div>
        </div>

        <div class="upload-conclusion">
          <span class="upload-sub">平台结论</span>
          <el-tag size="small" :type="conclusionOf(detailTask).tone">{{ conclusionOf(detailTask).label }}</el-tag>
          <span class="upload-sub">{{ conclusionOf(detailTask).phase }}</span>
          <el-tag
            v-for="item in conclusionOf(detailTask).conditions"
            :key="item.key"
            size="small"
            type="warning"
            effect="plain"
          >{{ item.label }}</el-tag>
        </div>

        <!--
          链路定界摘要：无论停在哪一个证据页签，管理员都能先看到首个异常点。
          客户只看到 customer_text；判据、证据入口与调用链只在管理端展开。
        -->
        <LogCollectAttribution
          variant="summary"
          :display="detailTask?.display"
          :error-code="detailTask?.error_code"
          :fallback-trace-id="detailTask?.trace_id"
        />

        <!-- S1-S8 是工单派生结果，常驻展示；固定设计说明收进标题旁的感叹号弹框。 -->
        <LogCollectAttribution variant="panel" :display="detailTask?.display" />

        <!--
          可解释性分区：逐台明细来自桥端解析后的 acli 进度原文（节点 IP / 状态 / 百分比），
          结构化原文保留 detail jsonb 全貌。两者都不参与结论判定。
        -->
        <el-collapse class="upload-structured">
          <el-collapse-item :title="UI_TEXT.admin.per_host_section" name="hosts">
            <div v-if="hostRows.length">
              <div v-for="host in hostRows" :key="host.ip" class="upload-host-row">
                <code>{{ host.ip }}</code>
                <span>{{ host.status }}</span>
                <span v-if="host.percent" class="upload-sub">进度 {{ host.percent }}</span>
                <span v-if="host.error" class="upload-sub">{{ host.error }}</span>
              </div>
            </div>
            <div v-else-if="hostResultsError" class="upload-sub">
              逐台明细读取失败（{{ hostResultsError }}），请稍后重试或联系管理员排查网关/后端接口。
            </div>
            <div v-else class="upload-sub">
              该任务未上报逐台明细：需新版本 terminal_bridge 重新采集；旧版桥只回传聚合的
              hosts_count，不会产生该证据。日志包交付不依赖此项。
            </div>
          </el-collapse-item>
          <el-collapse-item :title="UI_TEXT.admin.raw_section" name="raw">
            <div class="upload-sub">以下为详情接口返回的 detail 原文（只读）。</div>
            <div v-if="!structuredKeys.length" class="upload-sub">
              详情接口未返回结构化字段；如需核对请按调用链
              {{ detailTask.trace_id || '—' }} 查询桥日志。
            </div>
            <pre v-else class="upload-raw">{{ structuredJson }}</pre>
          </el-collapse-item>
          <!--
            采集告警原文：客户侧只看到「是什么问题 + 三问」；
            这里给专家看文件名、原始日志行、节点与采集时刻，用于定位坏包来源。
          -->
          <el-collapse-item name="collect-alerts">
            <template #title>
              采集告警原文<span v-if="collectAlertRows.length">（{{ collectAlertRows.length }} 条）</span>
            </template>
            <div v-if="!collectAlertRows.length" class="upload-sub">本次采集未发现告警证据</div>
            <el-table v-else :data="collectAlertRows" size="small" border>
              <el-table-column prop="code" label="错误码" width="150" />
              <el-table-column prop="node_ip" label="节点" width="130" />
              <el-table-column prop="file" label="涉及文件" min-width="180" show-overflow-tooltip />
              <el-table-column prop="line" label="原始日志行" min-width="260" show-overflow-tooltip />
              <el-table-column prop="source" label="日志来源" min-width="180" show-overflow-tooltip />
              <el-table-column prop="collected_at" label="采集时刻" width="170" />
            </el-table>
            <div class="upload-sub">
              调用链：<code>{{ collectAlertRows[0]?.trace_id || detailTask?.trace_id || '—' }}</code>
              （完整上下文见「进程日志」页签的 collection_log.log）
            </div>
          </el-collapse-item>
        </el-collapse>

        <el-tabs v-model="detailTab" class="upload-tabs">
          <el-tab-pane label="传输时间线" name="transfer">
            <div v-if="evidenceError" class="upload-error">{{ evidenceError }}</div>
            <div v-if="!transferMetrics?.items?.length" class="upload-sub">{{ evidenceEmptyText() }}</div>
            <el-timeline v-else>
              <el-timeline-item
                v-for="(sample, index) in transferMetrics.items"
                :key="`${sample.updated_at ?? 'sample'}-${index}`"
                :timestamp="formatTime(sample.updated_at)"
              >
                <div>{{ sample.stage_label ?? '—' }} · {{ sample.percent ?? '—' }}%</div>
                <div class="upload-sub">
                  {{ formatBytes(sample.bytes_done) }} / {{ formatBytes(sample.bytes_total) }} ·
                  速率 {{ sample.rate_text ?? '—' }} · 耗时 {{ formatDuration(sample.elapsed_ms) }} ·
                  预计完成 {{ formatEta(sample.eta_sec) }}
                </div>
                <div v-if="sample.stalled" class="upload-error">
                  传输已停滞 {{ sample.stalled_seconds ?? 0 }} 秒（阈值 {{ sample.stall_threshold_seconds }} 秒）
                </div>
              </el-timeline-item>
            </el-timeline>
          </el-tab-pane>

          <el-tab-pane label="产物证据" name="artifact">
            <el-descriptions :column="1" size="small" border>
              <el-descriptions-item label="产物质量">
                {{ detailTask.artifact?.quality_label ?? '未探测' }} ·
                {{ detailTask.artifact?.reason_text ?? '包内容未探测' }}
              </el-descriptions-item>
              <el-descriptions-item label="包体积">{{ artifactText(detailTask) }}</el-descriptions-item>
              <el-descriptions-item label="条目数">
                {{ detailTask.artifact?.entry_count ?? '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="条目总字节">
                {{ detailTask.artifact?.entry_total_text ?? '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="证据来源">{{ detailTask.artifact?.source ?? '—' }}</el-descriptions-item>
            </el-descriptions>
            <div v-if="!artifactManifests.length" class="upload-sub">{{ evidenceEmptyText() }}</div>
            <div v-for="item in artifactManifests" :key="`${item.source}-${item.inspected_at}`" class="upload-manifest">
              <div>{{ item.source }} · {{ item.quality_label }} · {{ item.entry_count ?? 0 }} 条 ·
                {{ item.entry_total_text ?? '—' }}</div>
              <div class="upload-sub">{{ item.reason_text ?? '—' }} · 探测时间 {{ formatTime(item.inspected_at) }}</div>
              <div v-if="item.entries" class="upload-sub">
                前 {{ item.entries.length }} 条{{ item.entries_truncated ? '（已截断展示）' : '' }}：
                {{ JSON.stringify(item.entries.slice(0, 20)) }}
              </div>
            </div>
          </el-tab-pane>

          <el-tab-pane label="网络探测" name="network">
            <div v-if="!networkInfo" class="upload-sub">{{ evidenceEmptyText() }}</div>
            <template v-else>
              <div>网络质量：{{ networkInfo.grade_label }}（相关目标 {{ networkInfo.relevant_target ?? '未定' }}）</div>
              <div v-for="target in networkInfo.targets" :key="target.target" class="upload-network">
                <div>{{ target.target }} · {{ target.grade_label }} · 可达 {{ target.reachable === null ? '—' : (target.reachable ? '是' : '否') }}</div>
                <div class="upload-sub">
                  RTT {{ target.rtt_avg_ms ?? '—' }} ms · 抖动 {{ target.jitter_ms ?? '—' }} ms ·
                  丢包 {{ target.loss_rate ?? '—' }} · 上行 {{ target.up_text ?? '—' }} · 下行 {{ target.down_text ?? '—' }}
                </div>
                <div v-if="target.advice" class="upload-sub">{{ target.advice }}</div>
              </div>
            </template>
          </el-tab-pane>

          <el-tab-pane label="进程日志" name="process">
            <div v-if="!processLogs.length" class="upload-sub">{{ evidenceEmptyText() }}</div>
            <div v-for="item in processLogs" :key="item.log_id" class="upload-process-log">
              <div class="upload-path-row">
                <el-button size="small" @click="loadProcessLogContent(item.log_id)">查看内容</el-button>
                <code class="upload-code">{{ item.host }} · {{ item.path }}</code>
                <span class="upload-sub">{{ processLogPhaseLabel(item.phase) }} · {{ item.size_text ?? '—' }} · {{ item.status }}</span>
              </div>
              <div v-if="item.error" class="upload-error">{{ item.error }}</div>
              <pre v-if="processLogContent[item.log_id] !== undefined" class="upload-log-content">{{ processLogContent[item.log_id] }}</pre>
              <div v-if="processLogTruncated[item.log_id]" class="upload-sub">内容已按上限截断展示</div>
            </div>
          </el-tab-pane>
        </el-tabs>
      </template>
    </el-drawer>

    <!-- 自动清理记录：审计视角的只读流水，只讲动作、工单、释放体积与当时余量；不提供任何删除命令。 -->
    <el-dialog v-model="cleanupDialogVisible" title="自动清理记录" width="860px">
      <div v-loading="cleanupLoading" class="upload-cleanup-body">
        <div v-if="cleanupThresholds" class="upload-cleanup-thresholds">
          <span>保留期 {{ cleanupThresholds.retentionDays }} 天（判据为同步完成时刻，非工单日期）</span>
          <span>最短保留 {{ cleanupThresholds.minKeepDays }} 天</span>
          <span>余量软阈值 {{ gib(cleanupThresholds.evictFreeBytes) }}</span>
          <span>余量硬阈值 {{ gib(cleanupThresholds.minFreeBytes) }}</span>
          <span>产物总量上限 {{ gib(cleanupThresholds.maxTotalBytes) }}</span>
        </div>
        <div v-if="cleanupError" class="upload-error">{{ cleanupError }}</div>
        <el-empty
          v-else-if="!cleanupLoading && cleanupEvents.length === 0"
          :image-size="48"
          description="暂无清理记录（每 30 秒检查一次，无动作时不写流水）"
        />
        <el-table v-else :data="cleanupEvents" size="small" max-height="420">
          <el-table-column prop="occurredAt" label="时间" width="150">
            <template #default="{ row }">{{ formatTime(row.occurredAt) }}</template>
          </el-table-column>
          <el-table-column label="动作" width="140">
            <template #default="{ row }">{{ cleanupKindText(row.kind) }}</template>
          </el-table-column>
          <el-table-column prop="ticketId" label="工单" width="150">
            <template #default="{ row }">{{ row.ticketId || '—' }}</template>
          </el-table-column>
          <el-table-column label="释放" width="85">
            <template #default="{ row }">{{ gib(row.bytes) }}</template>
          </el-table-column>
          <el-table-column label="当时余量" width="100">
            <template #default="{ row }">{{ gib(row.freeBytes) }}</template>
          </el-table-column>
          <!-- 依据是服务端审计原文（可能含 root=… 的准确路径），用于定责；平台不据此给操作建议。 -->
          <el-table-column prop="detail" label="依据" min-width="220" show-overflow-tooltip />
        </el-table>
      </div>
    </el-dialog>
  </div>
</template>

<style scoped>
.upload-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
/* 链路定界：摘要卡 + 段/组件表 + 阶段时间线 */
.upload-attribution {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color);
  border-left: 4px solid var(--el-color-warning);
  border-radius: 6px;
}
.upload-attribution-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.upload-attribution-line {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.6;
  word-break: break-word;
}
.upload-attribution .upload-sub {
  word-break: break-word;
}
.upload-section-title {
  margin: 14px 0 8px;
  font-size: 13px;
}
.upload-intro {
  font-size: 12px;
  line-height: 1.6;
}
.upload-summary {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.upload-summary-cell {
  flex: 1 1 110px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  padding: 10px 12px;
  background: var(--el-bg-color);
}
.upload-summary-value {
  font-size: 20px;
  font-weight: 600;
}
.upload-size {
  font-size: var(--el-font-size-base, 14px);
  color: var(--el-text-color-regular);
  line-height: 1.6;
}
.upload-sub {
  font-size: 11.5px;
  color: var(--el-text-color-secondary);
  line-height: 1.5;
}
.upload-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.upload-toolbar-right {
  /* 次要操作收成图标后仍排在行尾；gap 负责间距，两个按钮不再靠 margin 挤在一起。 */
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.vdi-file-input {
  display: none;
}

.vdi-upload-form {
  display: grid;
  gap: 16px;
}

.classification-evidence {
  margin-top: 10px;
}

.classification-form {
  margin-top: 16px;
}

.vdi-import-row,
.vdi-import-group {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
}

.vdi-import-list {
  display: grid;
  gap: 12px;
  max-height: 55vh;
  overflow-y: auto;
}

.vdi-upload-file-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.vdi-upload-file-row .upload-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vdi-upload-status {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
}
.vdi-upload-status-head,
.vdi-upload-progress-detail {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.upload-toolbar-right .el-button + .el-button {
  margin-left: 0;
}
.upload-icon-btn {
  flex: none;
}
/* 批量删除的数量角标：删除入口是图标，数量必须继续可见。 */
.upload-batch-badge :deep(.el-badge__content) {
  font-size: 10px;
  height: 15px;
  line-height: 15px;
  padding: 0 4px;
}
/* 手动同步的结果行：工单号沿用次要文字，状态用 tag，避免和筛选条件混在一起。 */
.upload-sync-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
/* 清理记录弹窗：阈值一行铺开，流水表格按时间倒序由后端给出。 */
.upload-cleanup-body {
  min-height: 120px;
}
.upload-cleanup-thresholds {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin-bottom: 12px;
  padding: 8px 12px;
  background: var(--el-fill-color-light);
  border-radius: 4px;
  color: var(--el-text-color-regular);
  font-size: 12px;
  line-height: 1.6;
}
.upload-code {
  font-family: Consolas, Monaco, monospace;
  font-size: 11.5px;
  word-break: break-all;
}
/* 最近诊断活动是「同一列里的第三个时间」，但要能和上面两个任务时间区分：
   用比 .upload-sub 稍深的颜色标记它来自另一套系统（DSH 会话），不额外加图标。 */
.upload-activity {
  color: var(--el-text-color-regular);
}
/* 同步失败原因允许换行：截断会把"解压后文件数 107185 超过上限 50000"这类
   唯一的行动依据吃掉，而那正是这一行存在的意义。 */
.upload-sync-error {
  color: var(--el-color-danger);
  word-break: break-word;
}
.upload-error {
  color: var(--el-color-danger);
  font-size: 12px;
  margin-bottom: 8px;
}
.upload-pagination {
  margin-top: 12px;
  justify-content: flex-end;
}
.upload-detail-paths {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.upload-path-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.upload-conclusion {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}
.upload-tabs {
  margin-top: 10px;
}
.upload-manifest,
.upload-network,
.upload-process-log {
  margin-top: 10px;
  padding: 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}
.upload-param-block {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.upload-param-meta {
  margin-top: 4px;
}
.upload-log-content {
  max-height: 320px;
  overflow: auto;
  padding: 8px;
  background: var(--el-fill-color-light);
  font-family: Consolas, Monaco, monospace;
  font-size: 11.5px;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
