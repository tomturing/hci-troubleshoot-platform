<script setup lang="ts">
// KBD 知识条目管理页面 - 支持批量操作（重新识图、重新分类、抽取信号、通过、拒绝）
import { ref, computed, nextTick, onMounted, onUnmounted, unref, watch, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, type TableColumnCtx, type TableInstance, type UploadFile } from 'element-plus'
import { ArrowDown, ArrowUp, FullScreen, InfoFilled, Loading, Refresh, Upload } from '@element-plus/icons-vue'
import { useCategories } from '../composables/useCategories'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { OutputProcessingEditor, QfkProcessingEditor, SignalDryRunDialog } from '@/components/editors'
import SemanticProfileEditor from '@/components/editors/SemanticProfileEditor.vue'
import type { SignalV2, SignalsDoc, ChangeAnnotation } from '@/utils/kbdSignalTypes'
import { generateUUID } from '@hci/shared'
import {
  buildProduceVariableCatalog,
  effectiveProduceKey,
  findProduceVariable,
  type ProduceVariableOption,
} from '@/utils/produceVariables'
import {
  formatAssertSummary,
  formatDeriveExtractSummary,
  formatOutputProcessingFullText,
} from '@/utils/outputProcessing'
import {
  assignImportedSignalIds,
  buildImportAnnotations,
  countImportIdRegenerations,
  parseImportedSignalsJson,
  serializeSignalForExport,
  type ImportParseSuccess,
} from '@/utils/signalImport'
import {
  buildBackfillPayload,
  closureDisplay,
  conflictDisplay,
  describeBackfillResult,
  distinctivenessLevel,
  formatAcquire,
  matchKeywords,
  parseRejected,
  parseSignals,
  rejectedAnchor,
  rejectedKind,
  buildEditPayload,
  joinKeywords,
  type RootSignal,
  type RootSignalRejected,
} from '@/utils/rootSignal'
import { resolveApiErrorMessage } from '@/utils/apiError'

// ──────────────────────────────────────────────────────────────────────────────
// 类型定义
// ──────────────────────────────────────────────────────────────────────────────
interface KbdMetadata {
  sangfor_main_module?: string | null
  sangfor_sub_module?: string | null
  suite_version?: string | null
  sangfor_updated_at?: string | null
  sangfor_created_at?: string | null
  create_admin_id?: string | null
  update_admin_id?: string | null
  is_test_sample?: boolean
  sample_suite?: string | null
  sample_suite_label?: string | null
  sample_purpose?: string | null
  sample_entry_mode?: string | null
  sample_description?: string | null
  domain_hint?: string | null
  signal_tools?: string[]
  seed_version?: number
}

interface KbdEntry {
  id: number
  support_id: string
  title: string
  content_md: string
  images_json: ImageJsonItem[]  // 图片描述列表（权威数据源）
  metadata: KbdMetadata
  category_id: string | null
  ai_category_id: string | null
  ai_category_conf: number | null
  ai_category_reason: string | null
  status: string
  reviewer_id: number | null
  review_note: string | null
  created_at: string
  updated_at: string
  ai_category_label?: string | null
  // 关键信号集合：后端 GET 直出标准化 v2 文档 {schema_version, signals}（前端原生读 v2，RFC §7）
  signals_json?: SignalsDoc | null
  // 根因信号（与关键信号完全解耦的第二轨）：v2 一篇可有多条结论侧定位信号（顶层数组），AI 派生元数据、不入版本
  root_cause?: string | null
  root_signal_json?: RootSignal | RootSignal[] | null
  // 不可闭环的 executable 拒绝候选（root_signal_rejected_json，v2 顶层数组，与 accepted 分列）：审核 UI 呈现闭环失败原因
  root_signal_rejected_json?: RootSignalRejected[] | null
  signal_review_facts?: Record<string, { status: 'needs_review' | 'reviewed' }>
  latest_proposal_revision_id?: number | null
  working_revision_id?: number | null
  working_snapshot_digest?: string | null
  active_release_id?: number | null
  lock_version?: number
  maintenance_working?: boolean
  review_view?: 'entry' | 'maintenance_working'
  // 发布审核责任人
  review_owner_id?: number | null
  review_owner_name?: string | null
  // 无法发布状态相关
  unpublishable_at?: string | null
  unpublishable_by?: number | null
  unpublishable_reason?: string | null
}

interface ReviewOwner {
  id: number
  name: string
  email: string | null
  created_at: string
  updated_at: string
}

type SemanticEntryProfile = NonNullable<SignalsDoc['semantic_entry_profile']>

interface RevisionMetadata {
  id: number
  revision_no: number
  revision_type: 'proposal' | 'expert'
  checksum: string
  created_at?: string | null
  diff_from_parent?: Array<{ operation: string; path: string }>
}

interface KbdRevisionState {
  latest_proposal_revision_id: number | null
  working_revision_id: number | null
  lock_version: number
  expert_signal_edit_summary: {
    status: 'no_expert_draft' | 'unchanged' | 'modified'
    proposal_revision_id: number | null
    expert_revision_id: number | null
    changed_signal_count: number
    added_signal_ids: string[]
    removed_signal_ids: string[]
    modified_signal_ids: string[]
  }
  history: RevisionMetadata[]
  active_resource: { revision: number; checksum: string; version: string; package_snapshot_digest?: string | null; release_id?: string | null } | null
}

interface CapabilityDescriptor {
  capability_id: string
  kind: 'producer' | 'conditional_producer' | 'consumer' | 'context'
  contract_status: string
  runtime_status: string
  verification_status: string
  args_schema: Record<string, any>
}

interface SignalReviewResponse {
  status: 'ok' | 'warning' | 'error'
  publishable: boolean
  runtime_verified: boolean
  runtime_verification_required?: boolean
  signal_review?: {
    feature: string
    status: 'passed' | 'needs_review' | 'blocked' | 'empty'
    signal_count: number
    runtime_status_counts: Record<string, number>
  }
  error_count: number
  warning_count: number
  issues: Array<{
    level: string
    code: string
    location: string
    message: string
    action?: { type: string; signal_id?: string; suggested_tool?: string }
  }>
  platform_status?: Array<Record<string, unknown>>
}

interface CommandPreview {
  tool: string
  command: string
  host?: string | null
  variables?: string[]
  notice?: string
}

type KbdBatchJobStatus = 'pending' | 'running' | 'completed' | 'partial_failed' | 'failed' | 'interrupted'
type KbdBatchItemStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'interrupted'

interface KbdBatchJobItem {
  item_id: number
  kbd_id: number
  support_id: string | null
  title: string
  kbd_status: string | null
  lock_version: number | null
  status: KbdBatchItemStatus
  result_json: Record<string, unknown>
  error_json: Record<string, unknown>
  error_code: string | null
  error_message: string | null
  error_retryable: boolean
  work_total_count: number
  work_completed_count: number
  work_failed_count: number
  trace_id: string
  started_at: string | null
  completed_at: string | null
  updated_at: string | null
}

interface KbdBatchJob {
  batch_id: string
  job_type: 'reanalyze_images' | 'reclassify' | 'extract_signals' | 'extract_root_signal' | 'approve' | 'reject'
  status: KbdBatchJobStatus
  requested_kbd_ids: number[]
  request_json?: {
    reviewer_id?: number
    review_note?: string | null
    entries?: Record<string, { category_id?: string | null; lock_version?: number }>
  }
  total_count: number
  completed_count: number
  succeeded_count: number
  failed_count: number
  interrupted_count: number
  retryable_count: number
  retry_of_batch_id: string | null
  retried_by_batch_id: string | null
  work_total_count: number
  work_completed_count: number
  work_failed_count: number
  trace_id: string
  created_at: string
  started_at: string | null
  completed_at: string | null
  updated_at: string | null
  items?: KbdBatchJobItem[]
}

// ============ 关键信号 v2 数据模型 ============
// SignalV2 / SignalsDoc / ChangeAnnotation 已抽至 @/utils/kbdSignalTypes（供信号 JSON 导入/导出复用）。

interface KbdCollectionImpact {
  offline_ready: boolean
  requirements: Array<Record<string, any>>
  matched_mappings: Array<Record<string, any>>
  missing_mappings: Array<Record<string, any>>
  affected_profiles: Array<Record<string, any>>
  affected_plans: Array<Record<string, any>>
  affected_artifacts: Array<Record<string, any>>
  blockers: Array<Record<string, any>>
  change_policy: Record<string, string>
}

// 图片描述项（images_json 数组元素）
interface ImageJsonItem {
  seq: number           // 图片序号
  section: string       // 所属章节字段
  desc: string          // desc.txt v3 内容
  context_before?: string // 图片前方原文上下文（Evidence provenance）
  context_after?: string  // 图片后方原文上下文（Evidence provenance）
  evidence?: Record<string, unknown> // Vision Evidence IR
}

// 生成深信服案例原始页面 URL
const SANGFOR_BASE_URL = 'https://support.sangfor.com.cn'
function makeSupportUrl(supportId: string): string {
  return `${SANGFOR_BASE_URL}/cases/list?product_id=33&type=1&category_id=${supportId}&isOpen=true`
}

interface PendingKbdResponse {
  entries: KbdEntry[]
  total: number
  page: number
  page_size: number
}



// 截图说明解析类型
interface ScreenshotTypeInfo {
  label: string   // "告警截图"
  color: string   // 前景色
  bgColor: string // 背景色
  icon: string    // emoji 图标
}

interface ScreenshotFields {
  // ── v2 字段（PaddleOCR + LLM 双引擎新格式）─────────────────────────────────
  /** 背景颜色（黑色/白色/其他），后端 Pillow 采样决定 */
  background: string
  /** 截图类型（终端/日志/告警/任务/弹框/配置/其他截图），后端识别结果 */
  screenshotType: string
  /** PaddleOCR 全量文字行 */
  fullText: string[]
  /**
   * 截断后的可见内容（根据截图类型决定方向）：
   *   终端/日志截图 → FULL_TEXT 后 N 行（最新输出在末尾）
   *   告警/任务/弹框/配置截图 → FULL_TEXT 前 N 行（最新内容在最前）
   */
  visibleContent: string[]
  /** 历史 v2 类型相关关键内容（KEY 字段）；Evidence v3 不再生成 */
  key: string[]
  /** 历史 v2 排障建议（TIPS 字段）；Evidence v3 不再生成 */
  tips: string[]
  /** 语义描述（DESCRIPTION 字段）：是否可信由 images_json Evidence quality 决定 */
  description: string
  // ── v1 兼容字段（旧格式 0-4 字段，新条目不再写入）────────────────────────
  intro: string
  bgColorText: string
  typeName: string
  errorContent: string[]
  techTips: string[]
}

interface NormalSegment {
  type: 'normal'
  html: string
}

interface ScreenshotSegment {
  type: 'screenshot'
  typeInfo: ScreenshotTypeInfo
  errorLabel: string
  fields: ScreenshotFields
  expanded: boolean
  seq?: number
  /** 与 images_json 权威 Evidence 的关联；同一图片允许在正文中被多次引用 */
  evidence?: ParsedImageJson
}

type ContentSegment = NormalSegment | ScreenshotSegment

// ──────────────────────────────────────────────────────────────────────────────
// 响应式状态
// ──────────────────────────────────────────────────────────────────────────────
const loading = ref(false)
const entries = ref<KbdEntry[]>([])
const total = ref(0)
const categoryFilter = ref('')
const statusFilter = ref('')

const STATUS_MAP: Record<string, string> = {
  draft: '待审核', published: '已发布', rejected: '已拒绝', archived: '已归档', unpublishable: '无法发布',
}
function statusLabel(s: string) { return STATUS_MAP[s] || s }
const supportIdFilter = ref('')
const titleKeywordFilter = ref('')
const sampleSuiteFilter = ref('')
const confidenceFilter = ref('')
const sortBy = ref('updated_at')
const sortOrder = ref('desc')
const selectedEntries = ref<KbdEntry[]>([])

// ──────────────────────────────────────────────────────────────────────────────
// KBD 列表列宽拖拽调整与持久化
// el-table 开启 border 后由 Element Plus 原生支持拖拽列宽（触发 header-dragend 事件），
// 这里补充跨刷新持久化，避免用户每次进入页面都重新调整。
// ──────────────────────────────────────────────────────────────────────────────
const KBD_COLUMN_WIDTH_STORAGE_KEY = 'kbd-list-column-widths'
const kbdTableRef = ref<TableInstance>()

/** Element Plus 未公开 setColumnWidth API，通过窄化类型读取内部列配置来恢复列宽。 */
interface KbdTableStoreAccess {
  // TableStore 的 states 是「普通对象 + 各字段为 ref」，故 columns 需 unref 后才是数组。
  store: { states: { columns: Ref<TableColumnCtx<unknown>[]> } }
}

function persistKbdColumnWidth(newWidth: number, column: TableColumnCtx<unknown>): void {
  if (!column.label) return
  let widths: Record<string, number> = {}
  try {
    widths = JSON.parse(localStorage.getItem(KBD_COLUMN_WIDTH_STORAGE_KEY) || '{}')
  } catch {
    widths = {}
  }
  widths[String(column.label)] = newWidth
  try {
    localStorage.setItem(KBD_COLUMN_WIDTH_STORAGE_KEY, JSON.stringify(widths))
  } catch {
    // 存储不可用（隐私模式等）时忽略持久化，拖拽本身仍在当前会话内生效
  }
}

function restoreKbdColumnWidths(): void {
  let saved: Record<string, number>
  try {
    saved = JSON.parse(localStorage.getItem(KBD_COLUMN_WIDTH_STORAGE_KEY) || '{}')
  } catch {
    return
  }
  if (!saved || typeof saved !== 'object') return
  const table = kbdTableRef.value
  if (!table) return
  const columns = unref((table as unknown as KbdTableStoreAccess).store.states.columns)
  for (const column of columns) {
    const width = Number(saved[String(column.label || '')])
    if (!column.label || !Number.isFinite(width) || width < 24) continue
    column.width = width
    column.realWidth = width
  }
  table.doLayout()
}

function handleHeaderDragEnd(newWidth: number, _oldWidth: number, column: TableColumnCtx<unknown>): void {
  persistKbdColumnWidth(newWidth, column)
}

function handleSortChange({ prop, order }: { prop: string; order: string | null }) {
  sortBy.value = prop || 'updated_at'
  sortOrder.value = order === 'ascending' ? 'asc' : 'desc'
  catPage.value = 1
  fetchPending()
}

// ── 按 AI 分类 Tab 分组 ──
interface CategoryStat {
  category_id: string
  category_label: string
  count: number
}
const categoryStats = ref<CategoryStat[]>([])
const activeCategory = ref('__all__')      // '__all__' = 全部
const statsLoading = ref(false)

// 当前 Tab 的分页
const catPage = ref(1)
const catPageSize = ref(20)

async function fetchCategoryStats() {
  statsLoading.value = true
  try {
    const params = new URLSearchParams({ status: statusFilter.value })
    const resp = await fetch(`/api/v1/kbd/pending/stats?${params}`, { headers: authHeader })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const data = await resp.json()
    categoryStats.value = data.stats || []
  } catch {
    categoryStats.value = []
  } finally {
    statsLoading.value = false
  }
}

function onTabChange(tab: string) {
  activeCategory.value = tab
  catPage.value = 1
  fetchPending()
}

function handleCatPageChange(p: number) {
  catPage.value = p
  fetchPending()
}

const { categoryTree, leafCategoryOptions, categoriesLoading, fetchCategories } = useCategories()

// 详情弹窗
const detailDialogVisible = ref(false)
const detailFullscreen = ref(false)
const detailEntry = ref<KbdEntry | null>(null)
const canEditCurrent = computed(() =>
  detailEntry.value?.status !== 'published' || Boolean(detailEntry.value?.maintenance_working),
)
const reviewNote = ref('')
const editableCategoryId = ref('')
const collectionImpact = ref<KbdCollectionImpact | null>(null)
const collectionImpactLoading = ref(false)

// 详情弹窗 — 内容内联编辑
const editingContent = ref(false)
const inlineContent = ref('')
const inlineEditLoading = ref(false)
const parsedSegments = ref<ContentSegment[]>([])

// 解析后的 images_json 图片列表
interface ParsedImageJson {
  seq: number
  section: string
  background: string
  typeInfo: ScreenshotTypeInfo
  fullText: string[]
  visibleContent: string[]
  description: string
  contextBefore: string
  contextAfter: string
  observedFacts: string[]
  inferences: string[]
  qualityStatus: string
  needsReview: boolean
  inferenceStatus: string
  inferenceNeedsReview: boolean
  inferenceIssues: string[]
  provenance: Record<string, any>
  expanded: boolean
}
const parsedImagesJson = ref<ParsedImageJson[]>([])
interface ImageEditDraft {
  seq: number
  section: string
  background: string
  screenshotType: string
  fullText: string
  description: string
  observedFacts: string
  inferences: string
}
const editingImageSeq = ref<number | null>(null)
const imageEditDraft = ref<ImageEditDraft | null>(null)
const imageSaveLoading = ref(false)
const revisionState = ref<KbdRevisionState | null>(null)
const revisionLoading = ref(false)
const capabilityMap = ref<Record<string, CapabilityDescriptor>>({})
const produceVariableCatalog = ref<Record<string, ProduceVariableOption[]>>({})
const produceVariableCatalogReady = ref(false)
const signalReview = ref<SignalReviewResponse | null>(null)
const signalReviewLoading = ref(false)
const focusedSignalId = ref<string | null>(null)
const commandPreviews = ref<Record<string, CommandPreview | undefined>>({})
const commandPreviewErrors = ref<Record<string, string | undefined>>({})
const commandPreviewLoading = ref<Record<string, boolean | undefined>>({})
const expandedCommandPreviews = ref<Record<string, boolean | undefined>>({})

// 拒绝弹窗
const rejectDialogVisible = ref(false)
const rejectingEntry = ref<KbdEntry | null>(null)
const rejectNote = ref('')
const rejectLoading = ref(false)

// 当前部署尚未接入 Admin SSO。不得再用固定 currentUser=1 冒充真实专家；在发布/拒绝
// 等形成审核事实前，显式要求操作者填写其审核 ID，并由后端标记为 unverified。
const savedReviewerId = Number(window.localStorage.getItem('hci-admin-reviewer-id') || 0)
const currentUser = ref(Number.isInteger(savedReviewerId) && savedReviewerId > 0 ? savedReviewerId : 0)

async function ensureReviewerIdentity(): Promise<number | null> {
  if (currentUser.value > 0) return currentUser.value
  try {
    const result = await ElMessageBox.prompt(
      '当前环境尚未接入 Admin SSO。请输入你的真实审核人 ID；系统会如实记录为“未认证身份”，不会把它冒充为已认证 Expert Gold。',
      '填写审核身份',
      {
        confirmButtonText: '确认',
        cancelButtonText: '取消',
        inputPattern: /^[1-9]\d*$/,
        inputErrorMessage: '审核人 ID 必须是正整数',
      },
    )
    currentUser.value = Number(result.value)
    window.localStorage.setItem('hci-admin-reviewer-id', String(currentUser.value))
    return currentUser.value
  } catch {
    return null
  }
}

async function changeReviewerIdentity() {
  currentUser.value = 0
  await ensureReviewerIdentity()
}

// 编辑弹窗
const editDialogVisible = ref(false)
const editFullscreen = ref(false)
const editingEntry = ref<KbdEntry | null>(null)
const editTitle = ref('')
const editContent = ref('')
const editCategoryId = ref('')
const editLoading = ref(false)

// ──────────────────────────────────────────────────────────────────────────────
// API
// ──────────────────────────────────────────────────────────────────────────────
// 与其余管理页对齐：构建产物不再携带共享内部令牌，Authorization 交给 utils/auth.ts
// 的全局 fetch 拦截器注入登录签发的 JWT（避免 VITE_INTERNAL_API_TOKEN 被打进公开 JS）。
const internalToken = ''
const authHeader = {}
const diagnosisHeader = {
  ...authHeader,
  'X-Tenant-ID': import.meta.env.VITE_DIAGNOSIS_TENANT_ID || 'default',
  'X-Actor-ID': import.meta.env.VITE_DIAGNOSIS_ACTOR_ID || 'admin-ui',
}

async function loadCollectionImpact(kbdId: number): Promise<KbdCollectionImpact | null> {
  collectionImpactLoading.value = true
  try {
    const resp = await fetch(`/api/internal/kbd-collection-impact/${kbdId}`, { headers: diagnosisHeader })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    collectionImpact.value = await resp.json()
    return collectionImpact.value
  } catch {
    collectionImpact.value = null
    return null
  } finally {
    collectionImpactLoading.value = false
  }
}

function kbdEditEndpoint(entry: KbdEntry): string {
  return entry.maintenance_working
    ? `/api/v1/kbd/${entry.id}/maintenance`
    : `/api/v1/kbd/${entry.id}`
}

function applyMaintenanceResponse(entry: KbdEntry, responseBody: any): void {
  if (!responseBody?.payload) return
  Object.assign(entry, responseBody.payload)
  entry.maintenance_working = true
  entry.review_view = 'maintenance_working'
  entry.working_revision_id = responseBody.working_revision_id
  entry.lock_version = responseBody.lock_version
}

async function fetchPending() {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page: String(catPage.value),
      page_size: String(catPageSize.value),
    })
    if (statusFilter.value) {
      params.append('status', statusFilter.value)
    }
    // Tab 分类过滤（'__all__' = 不限制）
    if (activeCategory.value && activeCategory.value !== '__all__') {
      params.append('category_id', activeCategory.value)
    }
    // 额外的手动分类筛选（叠加到 Tab 之上）
    if (categoryFilter.value) {
      params.append('category_id', categoryFilter.value)
    }
    if (supportIdFilter.value) {
      params.append('support_id', supportIdFilter.value)
    }
    if (titleKeywordFilter.value) {
      params.append('title_keyword', titleKeywordFilter.value)
    }
    if (sampleSuiteFilter.value) {
      params.append('sample_suite', sampleSuiteFilter.value)
    }
    if (confidenceFilter.value) {
      const [minStr, maxStr] = confidenceFilter.value.split(',')
      if (minStr) params.append('min_confidence', minStr)
      if (maxStr) params.append('max_confidence', maxStr)
    }
    if (reviewOwnerFilter.value != null) {
      params.append('review_owner_id', String(reviewOwnerFilter.value))
    }
    params.append('sort_by', sortBy.value)
    params.append('sort_order', sortOrder.value)
    const resp = await fetch(`/api/v1/kbd/pending?${params}`, {
      headers: authHeader,
    })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const data: PendingKbdResponse = await resp.json()
    entries.value = data.entries
    total.value = data.total
    // 刷新分类统计（切换 Tab 或过滤条件变化时）
    fetchCategoryStats()
  } catch {
    ElMessage.error('加载 KBD 条目失败，请刷新重试')
  } finally {
    loading.value = false
  }
}



async function handleApprove(entry: KbdEntry) {
  if (!(await ensureReviewerIdentity())) return
  try {
    const impact = await loadCollectionImpact(entry.id)
    const offlineNotice = !impact
      ? '\n\n离线采集影响暂时无法读取；KBD 发布不受影响，发布后请在离线诊断管理页同步 KBD。'
      : impact.offline_ready
        ? '\n\n当前离线采集映射完整；发布后仍需执行增量同步以记录本次 KBD 修订。'
        : `\n\n发现 ${impact.blockers.length} 项离线采集差异；KBD 可以先发布，随后需在离线诊断管理页同步并审核候选资源。`
    await ElMessageBox.confirm(
      `确认通过此 KBD 条目？\n\n「${entry.title}」${offlineNotice}`,
      '审核通过',
      { confirmButtonText: '确认发布', cancelButtonText: '取消', type: 'success' },
    )
    const resp = await fetch(`/api/v1/kbd/${entry.id}/approve`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({
        reviewer_id: currentUser.value,
        review_note: reviewNote.value || '',
        category_id: editableCategoryId.value || entry.ai_category_id || null,
        lock_version: entry.lock_version,
      }),
    })
    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`
      try {
        const errBody = await resp.json()
        if (errBody.detail) detail = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail)
      } catch { /* ignore parse error */ }
      throw new Error(detail)
    }
    ElMessage.success('审核通过，KBD 条目已发布')
    detailDialogVisible.value = false
    await fetchPending()
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message || ''
    if (msg === 'cancel') return
    ElMessage.error(msg || '操作失败，请重试')
  }
}

async function fetchCapabilities() {
  try {
    const resp = await fetch('/api/v1/kbd/capabilities', { headers: authHeader })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const document = await resp.json()
    capabilityMap.value = Object.fromEntries(
      (document.capabilities || []).map((item: CapabilityDescriptor) => [item.capability_id, item]),
    )
  } catch {
    capabilityMap.value = {}
  }
}

/** 加载工具管理维护的 QKV 产出变量目录，供生产者信号编辑时选择。 */
async function fetchProduceVariableCatalog() {
  try {
    const resp = await fetch('/api/v1/tools', { headers: authHeader })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const tools = await resp.json()
    produceVariableCatalog.value = buildProduceVariableCatalog(Array.isArray(tools) ? tools : [])
  } catch (error) {
    // 目录加载失败不阻断 KBD 编辑；历史值仍可保留并提交，避免管理接口短暂不可用时丢稿。
    console.warn('加载产出变量目录失败:', error)
    produceVariableCatalog.value = {}
  } finally {
    produceVariableCatalogReady.value = true
  }
}

function produceVariableOptions(toolName: string, currentName = ''): Array<ProduceVariableOption & { legacy?: boolean }> {
  const options = produceVariableCatalog.value[toolName] || []
  if (!currentName || options.some((option) => option.name === currentName)) return options
  // 工具管理删除目录项后，旧 KBD 仍需可回显和保存；新建项不会自动生成历史选项。
  return [{ name: currentName, path: '', legacy: true }, ...options]
}

function updateProduceVariableName(index: number, value?: string): void {
  const produces = signalEditDraft.value.orchestrate.produces || []
  const produce = produces[index]
  if (!produce) return
  const name = value || ''
  if (!name) {
    // 清空变量名时同步清空路径与别名，避免悬空映射
    produces[index] = { ...produce, name: '', path: '', alias: '' }
    return
  }
  const option = findProduceVariable(produceVariableCatalog.value, sigTool(signalEditDraft.value), name)
  // 目录项是“变量名 → JSON 路径”的不可拆分映射，选择后必须同步写入两字段；alias 保持不动。
  produces[index] = option ? { ...produce, name: option.name, path: option.path } : { ...produce, name }
  if (name.toUpperCase() === 'END') {
    ElMessage.info('已自动派生 DATE 变量（供下游 qfk_log 按天轮转检索）')
  }
}

/** 规范化 alias 输入：强制大写，仅允许 [A-Z][A-Z0-9_]* 字符。 */
function normalizeAlias(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9_]/g, '')
}

function updateProduceAlias(index: number, raw: string): void {
  const produces = signalEditDraft.value.orchestrate.produces || []
  if (!produces[index]) return
  produces[index] = { ...produces[index], alias: normalizeAlias(raw) }
}

async function fetchRevisionState(kbdId: number) {
  revisionLoading.value = true
  try {
    const resp = await fetch(`/api/v1/kbd/${kbdId}/revisions`, { headers: authHeader })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    revisionState.value = await resp.json()
  } catch {
    revisionState.value = null
  } finally {
    revisionLoading.value = false
  }
}

async function reviewCurrentSignals(options: { silent?: boolean } = {}) {
  if (!detailEntry.value) return
  signalReviewLoading.value = true
  try {
    const resp = await fetch(`/api/v1/kbd/${detailEntry.value.id}/review-signals`, {
      method: 'POST',
      headers: authHeader,
    })
    const body = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(typeof body?.detail === 'string' ? body.detail : `HTTP ${resp.status}`)
    signalReview.value = body
    if (!options.silent) {
      if (body.status === 'ok') ElMessage.success('当前专家稿信号审查通过')
      else if (body.status === 'warning') ElMessage.warning(`有 ${body.warning_count} 项内容需要专家确认`)
      else ElMessage.error(`发现 ${body.error_count} 个阻断问题，请按提示修复`)
    }
  } catch (error) {
    signalReview.value = null
    if (!options.silent) ElMessage.error(error instanceof Error ? error.message : '信号审查失败')
  } finally {
    signalReviewLoading.value = false
  }
}

function signalDomId(signalId: string): string {
  return `kbd-signal-${signalId.replace(/[^a-zA-Z0-9_-]/g, '_')}`
}

function signalLabel(signal: SignalV2, index: number): string {
  const instruction = String(sigArgs(signal).instruction || '').trim()
  return `${sigTool(signal) || '未选择采集类型'} · ${instruction || `信号 ${index + 1}`}`
}

function reviewIssueSignal(issue: SignalReviewResponse['issues'][number]): { signal: SignalV2; index: number } | null {
  const signalId = issue.action?.signal_id
  if (!signalId) return null
  const index = signalList.value.findIndex((signal) => String(signal.id) === String(signalId))
  return index >= 0 ? { signal: signalList.value[index], index } : null
}

async function focusSignal(signalId: string): Promise<void> {
  focusedSignalId.value = signalId
  await nextTick()
  document.getElementById(signalDomId(signalId))?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function focusSignalRequestError(error: unknown): Promise<void> {
  const signalId = (error as { signalId?: string })?.signalId
  if (!signalId) return
  const index = signalList.value.findIndex((signal) => String(signal.id) === signalId)
  if (index < 0) return
  startEditSignal(index)
  await focusSignal(signalId)
}

type SignalRequestError = Error & {
  signalId?: string
  fieldPath?: string
  issue?: Record<string, any>
  code?: string
  traceId?: string
  requestId?: string
}

function buildSignalRequestError(responseBody: any, statusCode: number, headers?: Headers): SignalRequestError {
  const detail = responseBody?.detail
  const envelope = responseBody?.error && typeof responseBody.error === 'object' ? responseBody.error : undefined
  const issue = detail && typeof detail === 'object' && !Array.isArray(detail)
    ? detail as Record<string, any>
    : envelope
  const message = typeof detail === 'string'
    ? detail
    : Array.isArray(detail)
      ? detail.map((item: any) => item?.msg || item?.message || JSON.stringify(item)).join('；')
      : String(issue?.message || `HTTP ${statusCode}`)
  const location = String(issue?.location || '').trim()
  const code = String(issue?.code || '').trim()
  const traceId = headers?.get('X-Trace-Id') || headers?.get('x-trace-id') || ''
  const requestId = headers?.get('X-Request-ID') || headers?.get('x-request-id') || ''
  const diagnostics = [code && `错误码 ${code}`, (traceId || requestId) && `诊断编号 ${traceId || requestId}`].filter(Boolean).join('；')
  const error = new Error(`${location ? `${location}：` : ''}${message}${diagnostics ? `（${diagnostics}）` : ''}`) as SignalRequestError
  if (issue) {
    error.issue = issue
    if (issue.signal_id) error.signalId = String(issue.signal_id)
    if (issue.field_path) error.fieldPath = String(issue.field_path)
  }
  if (code) error.code = code
  if (traceId) error.traceId = traceId
  if (requestId) error.requestId = requestId
  return error
}

async function handleReviewAction(issue: SignalReviewResponse['issues'][number]) {
  const signalId = issue.action?.signal_id
  if (!signalId) {
    if (issue.action?.type === 'edit_signal_role' && signalList.value.length) {
      startEditSignal(0)
      await focusSignal(signalStableId(signalList.value[0], 0))
      ElMessage.info('请在“证据作用”中将至少一条可执行信号设为“必要证据”后保存')
    }
    return
  }
  const index = signalList.value.findIndex((signal) => String(signal.id) === String(signalId))
  if (index < 0) return
  startEditSignal(index)
  if (issue.action?.suggested_tool) onSignalToolChange(issue.action.suggested_tool)
  await focusSignal(String(signalId))
  ElMessage.info('已定位并按建议切换采集类型，请复核参数后保存')
}

function capabilityStatus(tool: string): 'declared' | 'missing' {
  return capabilityMap.value[tool] ? 'declared' : 'missing'
}

function openRejectDialog(entry: KbdEntry) {
  rejectingEntry.value = entry
  rejectNote.value = ''
  rejectDialogVisible.value = true
}

async function submitReject() {
  if (!rejectingEntry.value) return
  if (!(await ensureReviewerIdentity())) return
  if (!rejectNote.value.trim()) {
    ElMessage.warning('请填写拒绝原因')
    return
  }
  rejectLoading.value = true
  try {
    const resp = await fetch(`/api/v1/kbd/${rejectingEntry.value.id}/reject`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({
        reviewer_id: currentUser.value,
        review_note: rejectNote.value,
      }),
    })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    ElMessage.success('已拒绝，状态更新为 rejected')
    entries.value = entries.value.filter((e) => e.id !== rejectingEntry.value!.id)
    total.value -= 1
    rejectDialogVisible.value = false
    detailDialogVisible.value = false
  } catch {
    ElMessage.error('操作失败，请重试')
  } finally {
    rejectLoading.value = false
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 重新分类 & 重新识图（Prompt 修改后立即验证效果）
// ──────────────────────────────────────────────────────────────────────────────

const reclassifyLoading = ref<number | null>(null)  // 正在重分类的 entry.id
const reanalyzeLoading = ref<number | null>(null)   // 正在重识图的 entry.id
const reanalyzeSingleLoading = ref<{ kbdId: number; seq: number } | null>(null)  // 正在重识图的单张图片

async function handleReclassify(entry: KbdEntry) {
  try {
    await ElMessageBox.confirm(
      `确认用最新 Prompt 重新分类「${entry.title}」？`,
      '重新分类',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }
  reclassifyLoading.value = entry.id
  try {
    const resp = await fetch(`/api/v1/kbd/${entry.id}/reclassify`, {
      method: 'POST',
      headers: authHeader,
    })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const data = await resp.json()
    ElMessage.success({
      message: `分类完成：${data.category_id}（置信度 ${data.confidence?.toFixed(2) || 'N/A'}）`,
      duration: 0,
      showClose: true,
    })
    // 刷新列表中的该条目
    const idx = entries.value.findIndex(e => e.id === entry.id)
    if (idx !== -1) {
      entries.value[idx].ai_category_id = data.category_id
      entries.value[idx].ai_category_conf = data.confidence
      entries.value[idx].ai_category_reason = data.reason
    }
    // 刷新详情中的该条目
    if (detailEntry.value && detailEntry.value.id === entry.id) {
      detailEntry.value.ai_category_id = data.category_id
      detailEntry.value.ai_category_conf = data.confidence
      detailEntry.value.ai_category_reason = data.reason
    }
  } catch (err: any) {
    ElMessage.error({
      message: `重新分类失败：${err.message || '未知错误'}`,
      duration: 0,
      showClose: true,
    })
  } finally {
    reclassifyLoading.value = null
  }
}

async function handleReanalyzeImages(entry: KbdEntry) {
  try {
    await ElMessageBox.confirm(
      `确认用最新 Prompt 重新识图「${entry.title}」？\n\n注意：重新识图耗时较长，请耐心等待。`,
      '重新识图',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }
  reanalyzeLoading.value = entry.id
  try {
    // 临时修复：使用同步模式避免异步轮询未实现导致的 undefined 问题
    // TODO: 后续实现异步轮询机制以避免长时间HTTP连接超时
    const resp = await fetch(`/api/v1/kbd/${entry.id}/reanalyze-images?sync=true`, {
      method: 'POST',
      headers: authHeader,
    })
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}))
      throw new Error(resolveApiErrorMessage(errData, resp.status))
    }
    const data = await resp.json()
    if (data.total === 0) {
      ElMessage.warning({
        message: data.message || '该 KBD 无原始图片，无法重算识图',
        duration: 0,
        showClose: true,
      })
    } else {
      ElMessage.success({
        message: `识图完成：成功 ${data.done} 张，失败 ${data.failed} 张`,
        duration: 0,
        showClose: true,
      })
    }
    // 刷新详情（如果打开）
    if (detailEntry.value?.id === entry.id) {
      // 重新获取该条目详情
      const detailResp = await fetch(`/api/v1/kbd/${entry.id}`, { headers: authHeader })
      if (detailResp.ok) {
        const fresh = await detailResp.json()
        detailEntry.value = fresh
        parsedImagesJson.value = parseImagesJson(fresh.images_json || [])
        parsedSegments.value = parseContentMd(fresh.content_md || '')
        associateSegmentsWithSeq(parsedSegments.value, parsedImagesJson.value)
        // 同时更新列表里的该条目
        const idx = entries.value.findIndex(e => e.id === entry.id)
        if (idx !== -1) {
          entries.value[idx].content_md = fresh.content_md
          entries.value[idx].images_json = fresh.images_json
        }
      }
    }
  } catch (err: any) {
    ElMessage.error({
      message: `重新识图失败：${err.message || '未知错误'}`,
      duration: 0,
      showClose: true,
    })
  } finally {
    reanalyzeLoading.value = null
  }
}

// 单张图片重新识图
async function handleReanalyzeSingleImage(entry: KbdEntry, seq: number) {
  try {
    await ElMessageBox.confirm(
      `确认重新识图第 ${seq + 1} 张图片（img_${seq}）？`,
      '单张重新识图',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }
  reanalyzeSingleLoading.value = { kbdId: entry.id, seq }
  try {
    // 临时修复：使用同步模式避免异步轮询未实现导致的 undefined 问题
    // TODO: 后续实现异步轮询机制以避免长时间HTTP连接超时
    const resp = await fetch(`/api/v1/kbd/${entry.id}/reanalyze-image/${seq}?sync=true`, {
      method: 'POST',
      headers: authHeader,
    })
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}))
      throw new Error(resolveApiErrorMessage(errData, resp.status))
    }
    const data = await resp.json()
    ElMessage.success({
      message: `识图完成：${data.screenshot_type}`,
      duration: 0,  // 不自动关闭
      showClose: true,
    })
    // 刷新详情（如果打开）
    if (detailEntry.value?.id === entry.id) {
      // 重新获取该条目详情
      const detailResp = await fetch(`/api/v1/kbd/${entry.id}`, { headers: authHeader })
      if (detailResp.ok) {
        const fresh = await detailResp.json()
        detailEntry.value = fresh
        parsedImagesJson.value = parseImagesJson(fresh.images_json || [])
        parsedSegments.value = parseContentMd(fresh.content_md || '')
        associateSegmentsWithSeq(parsedSegments.value, parsedImagesJson.value)
        // 同时更新列表里的该条目
        const idx = entries.value.findIndex(e => e.id === entry.id)
        if (idx !== -1) {
          entries.value[idx].content_md = fresh.content_md
          entries.value[idx].images_json = fresh.images_json
        }
      }
    }
  } catch (err: any) {
    ElMessage.error({
      message: `重新识图失败：${err.message || '未知错误'}`,
      duration: 0,  // 不自动关闭
      showClose: true,
    })
  } finally {
    reanalyzeSingleLoading.value = null
  }
}

// 关键信号重新抽取（与"重新识图"保持一致：同步模式立等结果 + 刷新详情）
const reextractSignalsLoading = ref<number | null>(null)  // 正在重新抽取信号的 entry.id

async function handleReextractSignals(entry: KbdEntry) {
  try {
    await ElMessageBox.confirm(
      `确认用最新 Prompt 重新抽取「${entry.title}」的关键信号抽取？`,
      '重新抽取关键信号',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }
  reextractSignalsLoading.value = entry.id
  try {
    const resp = await fetch(`/api/v1/kbd/${entry.id}/extract-signals?sync=true`, {
      method: 'POST',
      headers: authHeader,
    })
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}))
      throw new Error(resolveApiErrorMessage(errData, resp.status))
    }
    const data = await resp.json()
    ElMessage.success({
      message: `关键信号抽取完成：共 ${data.signals_count ?? 0} 条（拒绝 ${data.rejected_count ?? 0} 条）`,
      duration: 0,
      showClose: true,
    })
    // 刷新详情（如果打开）
    if (detailEntry.value?.id === entry.id) {
      const detailResp = await fetch(`/api/v1/kbd/${entry.id}`, { headers: authHeader })
      if (detailResp.ok) {
        const fresh = await detailResp.json()
        detailEntry.value = fresh
      }
      // Proposal 已在服务端切换为新的审核基线；必须同步刷新 revision，不能继续
      // 使用重抽前的 history[0] Diff 误报为专家修改。
      await Promise.all([
        fetchRevisionState(entry.id),
        reviewCurrentSignals({ silent: true }),
      ])
    }
  } catch (err: any) {
    ElMessage.error({
      message: `重新抽取关键信号失败：${err.message || '未知错误'}`,
      duration: 0,
      showClose: true,
    })
  } finally {
    reextractSignalsLoading.value = null
  }
}

// ============ 根因信号（root_signal_json，与关键信号完全解耦） ============
// v2：一篇 KBD 可有多条结论侧定位信号（顶层数组，不限条数）；抽取只写 root_signal_json（AI 派生元数据），
// 不产生 kbd_revision、不影响发布盖章，故已发布条目同样可回刷。
const extractRootSignalLoading = ref<number | null>(null)
const rootSignalConflictLoading = ref(false)
// 逐条实时冲突度刷新结果（与 rootSignals 同序）+ 语料规模
const rootSignalLiveConflicts = ref<{ live: any; stored: any }[] | null>(null)
const rootSignalLiveCorpusSize = ref<number>(0)
const rootSignalBackfillDialog = ref(false)
const rootSignalBackfillLoading = ref(false)
const rootSignalBackfillForm = ref({
  statusesList: ['draft', 'published'] as string[],
  onlyMissing: true,
  categoryPrefix: '',
  limit: 100,
})

const rootSignals = computed<RootSignal[]>(() => parseSignals(detailEntry.value?.root_signal_json))
// 拒绝候选（不可闭环的 executable）：审核人据此看到「为什么这条没能进 root_signal_json」
const rootSignalRejecteds = computed<RootSignalRejected[]>(() => parseRejected(detailEntry.value?.root_signal_rejected_json))
// 审计横幅：硬拒（不可闭环）与 L3 剪枝（同篇冗余）必须分开计数，
// 否则审核人会把「合法但冗余」误读成「信号不可用」。
const rootSignalRejectedSummary = computed(() => {
  const items = rootSignalRejecteds.value
  if (!items.length) return ''
  const pruned = items.filter((item) => rejectedKind(item) === 'pruned').length
  const rejected = items.length - pruned
  const parts: string[] = []
  if (rejected) parts.push(`${rejected} 条不可闭环`)
  if (pruned) parts.push(`${pruned} 条同篇冗余已剪枝`)
  return `存在 ${items.length} 条未纳入定位信号的候选（${parts.join('／')}），仅审计留痕`
})
// 汇总徽标：只要任一条冲突即为不唯一定位（审核人一眼看出整篇冲突面）
const rootSignalSummary = computed(() => {
  const list = rootSignals.value
  if (!list.length) return conflictDisplay('unextracted')
  const levels = list.map((sig) => distinctivenessLevel(sig))
  if (levels.includes('ambiguous')) return conflictDisplay('ambiguous')
  if (levels.includes('category_only')) return conflictDisplay('category_only')
  if (levels.includes('unique')) return conflictDisplay('unique')
  return conflictDisplay('unextracted')
})

async function handleExtractRootSignal(entry: KbdEntry) {
  extractRootSignalLoading.value = entry.id
  try {
    const resp = await fetch(`/api/v1/kbd/${entry.id}/extract-root-signal?sync=true`, {
      method: 'POST',
      headers: authHeader,
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      const detail = data?.detail
      throw new Error(typeof detail === 'string' ? detail : detail?.message || `HTTP ${resp.status}`)
    }
    if (!data.success) {
      // 门禁未过：服务端不伪造也不清空，既有信号保持原值
      ElMessage.error({
        message: `根因信号未通过门禁：${data.error || '原因未知'}（原信号保留不变）`,
        duration: 0,
        showClose: true,
      })
      return
    }
    ElMessage.success({
      message: `已抽取 ${data.signals_count ?? (data.signals?.length || 0)} 条根因信号：首条 ${data.match_type}｜同类冲突 ${data.distinctiveness?.category_conflicts ?? 0}／全库冲突 ${data.distinctiveness?.global_conflicts ?? 0}`,
      duration: 0,
      showClose: true,
    })
    if (detailEntry.value?.id === entry.id) {
      const detailResp = await fetch(`/api/v1/kbd/${entry.id}`, { headers: authHeader })
      if (detailResp.ok) detailEntry.value = await detailResp.json()
      rootSignalLiveConflicts.value = null
      rootSignalLiveCorpusSize.value = 0
    }
  } catch (err: any) {
    ElMessage.error({ message: `根因信号抽取失败：${err.message || '未知错误'}`, duration: 0, showClose: true })
  } finally {
    extractRootSignalLoading.value = null
  }
}

// ── 根因信号逐条编辑（保存即全量替换，复用抽取同一硬门禁；对齐关键信号专家编辑体验）──
const rootSignalEditDialog = ref(false)
const rootSignalEditSaving = ref(false)
const rootSignalDraft = ref<any[]>([])

function openRootSignalEditor() {
  // 深拷贝当前数组 + 附 UI 辅助键（关键词逐行文本 / executable 采集参数 JSON），编辑态与落库态解耦
  rootSignalDraft.value = rootSignals.value.map((raw) => {
    const sig: any = JSON.parse(JSON.stringify(raw))
    sig.match = sig.match || { type: 'keyword', mode: 'all', expected: [] }
    sig.provenance = sig.provenance || { source_section: 'root_cause', evidence: '' }
    sig._expectedText = joinKeywords(sig.match?.expected)
    sig._argsJsonText = sig.acquire ? JSON.stringify(sig.acquire.args || {}, null, 2) : ''
    return sig
  })
  rootSignalEditDialog.value = true
}

function addRootSignalDraft() {
  rootSignalDraft.value.push({
    schema_version: 2,
    role: 'root_cause',
    match_type: 'text',
    signal_text: '',
    acquire: null,
    match: { type: 'keyword', mode: 'all', expected: [] },
    provenance: { source_section: 'root_cause', evidence: '', needs_review: true },
    _expectedText: '',
    _argsJsonText: '',
  })
}

function removeRootSignalDraft(idx: number) {
  rootSignalDraft.value.splice(idx, 1)
}

async function saveRootSignalEdits() {
  const entry = detailEntry.value
  if (!entry) return
  const payload = buildEditPayload(rootSignalDraft.value)
  if (typeof payload === 'string') {
    ElMessage.error({ message: payload, duration: 0, showClose: true })
    return
  }
  rootSignalEditSaving.value = true
  try {
    const resp = await fetch(`/api/v1/kbd/${entry.id}/root-signal`, {
      method: 'PATCH',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      const detail = data?.detail
      const msg = typeof detail === 'string' ? detail : detail?.message || `HTTP ${resp.status}`
      const which = detail && typeof detail === 'object' && detail.signal_text ? `（信号「${detail.signal_text}」）` : ''
      ElMessage.error({ message: `根因信号校验未通过${which}：${msg}`, duration: 0, showClose: true })
      return
    }
    ElMessage.success({
      message: `已保存 ${data.signals_count ?? payload.signals.length} 条根因信号`,
      duration: 0,
      showClose: true,
    })
    // 先推进展示态再关闭（与关键信号一致：成功后拉新详情、不先清编辑态）
    const detailResp = await fetch(`/api/v1/kbd/${entry.id}`, { headers: authHeader })
    if (detailResp.ok) detailEntry.value = await detailResp.json()
    rootSignalLiveConflicts.value = null
    rootSignalLiveCorpusSize.value = 0
    rootSignalEditDialog.value = false
  } catch (err: any) {
    ElMessage.error({ message: `保存根因信号失败：${err.message || '未知错误'}`, duration: 0, showClose: true })
  } finally {
    rootSignalEditSaving.value = false
  }
}


async function refreshRootSignalConflicts() {
  if (!detailEntry.value || !rootSignals.value.length) return
  rootSignalConflictLoading.value = true
  try {
    const resp = await fetch(`/api/v1/kbd/${detailEntry.value.id}/root-signal-conflicts`, { headers: authHeader })
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}))
      throw new Error(typeof data?.detail === 'string' ? data.detail : `HTTP ${resp.status}`)
    }
    const data = await resp.json()
    const list = Array.isArray(data.signals) ? data.signals : []
    rootSignalLiveConflicts.value = list.map((item: any) => ({ live: item.live_distinctiveness, stored: item.stored_distinctiveness }))
    rootSignalLiveCorpusSize.value = Number(data.corpus_size ?? 0)
    const liveGlobal = list.reduce((acc: number, item: any) => acc + Number(item.live_distinctiveness?.global_conflicts ?? 0), 0)
    ElMessage[liveGlobal > 0 ? 'warning' : 'success']({
      message: `按最新语料逐条重算：全库冲突合计 ${liveGlobal} 条（语料 ${data.corpus_size} 篇，不回写快照）`,
      duration: 0,
      showClose: true,
    })
  } catch (err: any) {
    ElMessage.error({ message: `冲突度刷新失败：${err.message || '未知错误'}`, duration: 0, showClose: true })
  } finally {
    rootSignalConflictLoading.value = false
  }
}

async function handleRootSignalBackfill() {
  const form = rootSignalBackfillForm.value
  const payload = buildBackfillPayload({
    statuses: form.statusesList,
    onlyMissing: form.onlyMissing,
    categoryPrefix: form.categoryPrefix,
    limit: form.limit,
  })
  if (typeof payload === 'string') {
    ElMessage.warning({ message: payload, duration: 0, showClose: true })
    return
  }
  rootSignalBackfillLoading.value = true
  try {
    const resp = await fetch('/api/v1/kbd/batch/extract-root-signal/backfill', {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      const detail = data?.detail
      throw new Error(typeof detail === 'string' ? detail : detail?.message || `HTTP ${resp.status}`)
    }
    ElMessage.success({ message: describeBackfillResult(data), duration: 0, showClose: true })
    rememberSubmittedBatch(data)
    rootSignalBackfillDialog.value = false
  } catch (err: any) {
    ElMessage.error({ message: `根因信号回刷提交失败：${err.message || '未知错误'}`, duration: 0, showClose: true })
  } finally {
    rootSignalBackfillLoading.value = false
  }
}

const batchReclassifyLoading = ref(false)
const batchExtractLoading = ref(false)
const batchReanalyzeLoading = ref(false)
const batchApproveLoading = ref(false)
const batchRejectLoading = ref(false)
const batchJobs = ref<KbdBatchJob[]>([])
const batchJobsLoading = ref(false)
const batchJobsPage = ref(1)
const batchJobsPageSize = ref(10)
const batchJobsTotal = ref(0)
const batchTasksCollapsed = ref(true) // 批量任务默认收起，释放首屏空间
const runningBatchJobsCount = computed(() => {
  return batchJobs.value.filter(job => job.status === 'running' || job.status === 'pending').length
})
const batchJobTypeFilter = ref<KbdBatchJob['job_type'] | ''>('')
const batchJobDetail = ref<KbdBatchJob | null>(null)
const batchJobDetailVisible = ref(false)
const batchJobDetailLoading = ref(false)
const batchRetryLoadingId = ref<string | null>(null)
const batchItemActionLoadingId = ref<number | null>(null)
const submittedBatchIds = new Set<string>()
let batchPollTimer: number | undefined

function batchJobTypeLabel(jobType: KbdBatchJob['job_type']): string {
  return {
    reanalyze_images: '批量识图',
    reclassify: '批量重新分类',
    extract_signals: '批量抽取信号',
    extract_root_signal: '批量回刷根因信号',
    approve: '批量通过',
    reject: '批量拒绝',
    set_review_owner: '批量设置审核责任人',
    set_unpublishable: '批量设为无法发布',
  }[jobType]
}

// ── 发布审核责任人相关状态 ────────────────────────────────────────────────────
const reviewOwners = ref<ReviewOwner[]>([])
const reviewOwnersLoading = ref(false)
const reviewOwnersCollapsed = ref(true) // 默认收起
const reviewOwnerFilter = ref<number | null>(null)
const batchSetOwnerLoading = ref(false)
const batchSetUnpublishableLoading = ref(false)

// 审核责任人对话框
const reviewOwnerDialogVisible = ref(false)
const reviewOwnerDialogMode = ref<'create' | 'edit'>('create')
const editingReviewOwner = ref<ReviewOwner | null>(null)
const reviewOwnerForm = ref({
  name: '',
  email: '',
})
const reviewOwnerFormLoading = ref(false)

async function fetchReviewOwners() {
  reviewOwnersLoading.value = true
  try {
    const resp = await fetch('/api/v1/kbd/review-owners', {
      headers: authHeader,
    })
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`)
    }
    const data = await resp.json()
    reviewOwners.value = data.owners || []
  } catch (error) {
    console.error('获取审核责任人列表失败:', error)
    ElMessage.error('获取审核责任人列表失败')
  } finally {
    reviewOwnersLoading.value = false
  }
}

function showAddOwnerDialog() {
  reviewOwnerDialogMode.value = 'create'
  editingReviewOwner.value = null
  reviewOwnerForm.value = { name: '', email: '' }
  reviewOwnerDialogVisible.value = true
}

function editOwner(owner: ReviewOwner) {
  reviewOwnerDialogMode.value = 'edit'
  editingReviewOwner.value = owner
  reviewOwnerForm.value = { name: owner.name, email: owner.email || '' }
  reviewOwnerDialogVisible.value = true
}

async function submitReviewOwner() {
  if (!reviewOwnerForm.value.name.trim()) {
    ElMessage.warning('请输入责任人姓名')
    return
  }

  reviewOwnerFormLoading.value = true
  try {
    const url = reviewOwnerDialogMode.value === 'create'
      ? '/api/v1/kbd/review-owners'
      : `/api/v1/kbd/review-owners/${editingReviewOwner.value?.id}`
    const method = reviewOwnerDialogMode.value === 'create' ? 'POST' : 'PUT'

    const resp = await fetch(url, {
      method,
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify(reviewOwnerForm.value),
    })

    if (!resp.ok) {
      const error = await resp.json()
      throw new Error(error.detail || `HTTP ${resp.status}`)
    }

    ElMessage.success(reviewOwnerDialogMode.value === 'create' ? '创建成功' : '更新成功')
    reviewOwnerDialogVisible.value = false
    await fetchReviewOwners()
  } catch (error) {
    console.error('保存审核责任人失败:', error)
    ElMessage.error(`保存失败: ${error instanceof Error ? error.message : '未知错误'}`)
  } finally {
    reviewOwnerFormLoading.value = false
  }
}

async function deleteOwner(owner: ReviewOwner) {
  try {
    await ElMessageBox.confirm(
      `确定要删除审核责任人"${owner.name}"吗？关联的 KBD 的审核责任人将被清空。`,
      '删除确认',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }

  try {
    const resp = await fetch(`/api/v1/kbd/review-owners/${owner.id}`, {
      method: 'DELETE',
      headers: authHeader,
    })
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`)
    }
    ElMessage.success('删除成功')
    await fetchReviewOwners()
  } catch (error) {
    console.error('删除审核责任人失败:', error)
    ElMessage.error('删除失败')
  }
}

function getReviewOwnerName(reviewOwnerId: number | null | undefined): string {
  if (!reviewOwnerId) return '—'
  const owner = reviewOwners.value.find(o => o.id === reviewOwnerId)
  return owner?.name || '—'
}

// 批量设置审核责任人对话框状态
const batchSetOwnerDialogVisible = ref(false)
const batchSetOwnerSelectedId = ref<number | null>(null)

async function handleBatchSetReviewOwner() {
  if (selectedEntries.value.length === 0) return

  if (reviewOwners.value.length === 0) {
    await fetchReviewOwners()
  }

  if (reviewOwners.value.length === 0) {
    ElMessage.warning('请先添加审核责任人')
    return
  }

  // 打开自定义对话框
  batchSetOwnerSelectedId.value = null
  batchSetOwnerDialogVisible.value = true
}

async function submitBatchSetReviewOwner() {
  if (!batchSetOwnerSelectedId.value) {
    ElMessage.warning('请选择责任人')
    return
  }

  batchSetOwnerDialogVisible.value = false
  batchSetOwnerLoading.value = true
  try {
    const resp = await fetch('/api/v1/kbd/batch/set-review-owner', {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kbd_ids: selectedEntries.value.map(e => e.id),
        review_owner_id: batchSetOwnerSelectedId.value,
      }),
    })
    if (!resp.ok) {
      const error = await resp.json()
      throw new Error(error.detail || `HTTP ${resp.status}`)
    }
    const data = await resp.json()
    ElMessage.success(`已提交批量设置审核责任人任务，批次 ID: ${data.batch_id}`)
    rememberSubmittedBatch(data)
    selectedEntries.value = []
    batchTasksCollapsed.value = false
    await loadBatchJobs()
    await fetchPending()
  } catch (error) {
    console.error('批量设置审核责任人失败:', error)
    ElMessage.error(`批量设置失败: ${error instanceof Error ? error.message : '未知错误'}`)
  } finally {
    batchSetOwnerLoading.value = false
  }
}

async function handleBatchSetUnpublishable() {
  if (selectedEntries.value.length === 0) return

  let reason = ''
  try {
    const result = await ElMessageBox.prompt(
      `将把已选的 ${selectedEntries.value.length} 条 KBD 标记为"无法发布"。请输入原因：`,
      '设为无法发布',
      {
        confirmButtonText: '确认',
        cancelButtonText: '取消',
        inputType: 'textarea',
        inputPlaceholder: '请填写无法发布的原因...',
        inputValidator: value => String(value || '').trim() ? true : '原因不能为空',
      }
    )
    reason = result.value
  } catch {
    return
  }

  batchSetUnpublishableLoading.value = true
  try {
    const resp = await fetch('/api/v1/kbd/batch/set-unpublishable', {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kbd_ids: selectedEntries.value.map(e => e.id),
        reason,
      }),
    })
    if (!resp.ok) {
      const error = await resp.json()
      throw new Error(error.detail || `HTTP ${resp.status}`)
    }
    const data = await resp.json()
    ElMessage.success(`已提交批量设为无法发布任务，批次 ID: ${data.batch_id}`)
    rememberSubmittedBatch(data)
    selectedEntries.value = []
    batchTasksCollapsed.value = false
    await loadBatchJobs()
    await fetchPending()
  } catch (error) {
    console.error('批量设为无法发布失败:', error)
    ElMessage.error(`批量设置失败: ${error instanceof Error ? error.message : '未知错误'}`)
  } finally {
    batchSetUnpublishableLoading.value = false
  }
}

async function handleSetUnpublishable(row: KbdEntry) {
  let reason = ''
  try {
    const result = await ElMessageBox.prompt(
      `将把 KBD "${row.title}" 标记为"无法发布"。请输入原因：`,
      '设为无法发布',
      {
        confirmButtonText: '确认',
        cancelButtonText: '取消',
        inputType: 'textarea',
        inputPlaceholder: '请填写无法发布的原因...',
        inputValidator: value => String(value || '').trim() ? true : '原因不能为空',
      }
    )
    reason = result.value
  } catch {
    return
  }

  try {
    const resp = await fetch(`/api/v1/kbd/${row.id}/set-unpublishable`, {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    })
    if (!resp.ok) {
      const error = await resp.json()
      throw new Error(error.detail || `HTTP ${resp.status}`)
    }
    ElMessage.success('已设为无法发布')
    await fetchPending()
  } catch (error) {
    console.error('设为无法发布失败:', error)
    ElMessage.error(`设置失败: ${error instanceof Error ? error.message : '未知错误'}`)
  }
}

function batchJobStatusLabel(status: KbdBatchJobStatus): string {
  return {
    pending: '等待处理',
    running: '处理中',
    completed: '已完成',
    partial_failed: '部分失败',
    failed: '失败',
    interrupted: '已中断',
  }[status]
}

function batchJobStatusTag(status: KbdBatchJobStatus): 'info' | 'primary' | 'success' | 'warning' | 'danger' {
  if (status === 'running') return 'primary'
  if (status === 'completed') return 'success'
  if (status === 'partial_failed') return 'warning'
  if (status === 'interrupted') return 'warning'
  if (status === 'failed') return 'danger'
  return 'info'
}

function batchItemStatusLabel(status: KbdBatchItemStatus): string {
  return {
    pending: '等待处理',
    running: '处理中',
    succeeded: '成功',
    failed: '失败',
    interrupted: '已中断',
  }[status]
}

function batchProgress(job: KbdBatchJob): number {
  if (job.total_count <= 0) return 0
  // 批次工作量只能在 KBD 开始执行后逐步发现，不能用动态工作量小计作为整批分母，
  // 否则“当前已发现 40/40、整批 KBD 40/87”会被错误显示成 100%。
  // 中断表示条目已收敛但未实际完成处理，因此不计入进度百分比。
  const processedCount = job.succeeded_count + job.failed_count
  return Math.min(100, Math.max(0, Math.round(processedCount * 100 / job.total_count)))
}

function batchProgressLabel(job: KbdBatchJob): string {
  const processedCount = job.succeeded_count + job.failed_count
  const kbdProgress = `已处理 KBD ${processedCount}/${job.total_count}`
  const interruption = job.interrupted_count > 0 ? ` · 中断 ${job.interrupted_count}` : ''
  // 重新识图保留图片处理量作为辅助信息，但不展示尚未覆盖待处理 KBD 的动态分母。
  if (job.job_type === 'reanalyze_images' && job.work_completed_count > 0) {
    return `已处理图片 ${job.work_completed_count} 张 · ${kbdProgress}${interruption}`
  }
  return `${kbdProgress}${interruption}`
}

function batchItemProgress(item: KbdBatchJobItem): string {
  if (item.work_total_count <= 0) return item.status === 'pending' ? '等待统计' : '—'
  return `${item.work_completed_count}/${item.work_total_count}`
}

function canRetryBatch(job: KbdBatchJob): boolean {
  return job.status !== 'pending'
    && job.status !== 'running'
    && job.retryable_count > 0
    && !job.retried_by_batch_id
}

async function retryUnsuccessfulBatch(job: KbdBatchJob) {
  const retryCount = job.retryable_count
  try {
    await ElMessageBox.confirm(
      `将创建一个新批次，手工重试 ${retryCount} 条失败或中断记录。业务校验失败可能再次调用模型，请确认相关规则、Prompt 或代码已经修正；原批次保持不变。是否继续？`,
      '重试未成功记录',
      { confirmButtonText: '创建重试批次', cancelButtonText: '取消', type: 'warning' },
    )
  } catch { return }

  batchRetryLoadingId.value = job.batch_id
  try {
    const resp = await fetch(`/api/v1/kbd/batch/jobs/${job.batch_id}/retry`, {
      method: 'POST',
      headers: authHeader,
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail?.message || data.detail || `HTTP ${resp.status}`)
    ElMessage.success(data.message || `已创建 ${retryCount} 条记录的重试批次`)
    rememberSubmittedBatch(data)
    if (batchJobDetailVisible.value) await loadBatchJobDetail(job.batch_id, true)
  } catch (err: any) {
    ElMessage.error({ message: `创建重试批次失败：${err.message || '未知错误'}`, duration: 0, showClose: true })
  } finally {
    batchRetryLoadingId.value = null
  }
}

function batchErrorMessage(item: KbdBatchJobItem): string {
  if (item.error_message) return item.error_message
  const message = item.error_json?.message
  if (typeof message === 'string') return message
  if (message && typeof message === 'object') {
    const nested = (message as Record<string, unknown>).message
    if (typeof nested === 'string') return nested
  }
  return message ? JSON.stringify(message) : '—'
}

function batchErrorCode(item: KbdBatchJobItem): string {
  if (item.error_code) return item.error_code
  const message = item.error_json?.message
  if (message && typeof message === 'object') {
    const nested = (message as Record<string, unknown>).code
    if (typeof nested === 'string') return nested
  }
  const code = item.error_json?.code
  return typeof code === 'string' ? code : ''
}

function batchErrorDetail(item: KbdBatchJobItem): Record<string, unknown> | null {
  if (!item.error_json || Object.keys(item.error_json).length === 0) return null
  return item.error_json
}

async function loadBatchItemKbd(item: KbdBatchJobItem): Promise<KbdEntry | null> {
  batchItemActionLoadingId.value = item.item_id
  try {
    const resp = await fetch(`/api/v1/kbd/${item.kbd_id}`, { headers: authHeader })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail?.message || data.detail || `HTTP ${resp.status}`)
    return data as KbdEntry
  } catch (err: any) {
    ElMessage.error({ message: `加载 KBD 失败：${err.message || '未知错误'}`, duration: 0, showClose: true })
    return null
  } finally {
    batchItemActionLoadingId.value = null
  }
}

async function openBatchItemDetail(item: KbdBatchJobItem) {
  const entry = await loadBatchItemKbd(item)
  if (!entry) return
  batchJobDetailVisible.value = false
  await openDetailDialog(entry, true)
}

async function editBatchItem(item: KbdBatchJobItem) {
  const entry = await loadBatchItemKbd(item)
  if (!entry) return
  batchJobDetailVisible.value = false
  openEditDialog(entry)
}

function batchRejectedCandidates(item: KbdBatchJobItem): Array<Record<string, any>> {
  const message = item.error_json?.message
  if (!message || typeof message !== 'object') return []
  const rejected = (message as Record<string, any>).rejected_candidates
  return Array.isArray(rejected) ? rejected : []
}

function batchResultSummary(item: KbdBatchJobItem): string {
  const result = item.result_json || {}
  if ('done' in result || 'failed' in result) {
    return `成功识别 ${Number(result.done || 0)} 张，失败 ${Number(result.failed || 0)} 张`
  }
  if ('category_id' in result) {
    const confidence = typeof result.confidence === 'number' ? `（${Math.round(result.confidence * 100)}%）` : ''
    return `分类为 ${String(result.category_id || '未分类')}${confidence}`
  }
  if ('signals_count' in result) {
    return `抽取 ${Number(result.signals_count || 0)} 条，拒绝 ${Number(result.rejected_count || 0)} 条`
  }
  if (result.status === 'published') return '审核通过并发布'
  if (result.status === 'rejected') return '审核拒绝'
  return item.status === 'succeeded' ? '处理成功' : '—'
}

function clearBatchPollTimer() {
  if (batchPollTimer !== undefined) {
    window.clearTimeout(batchPollTimer)
    batchPollTimer = undefined
  }
}

function scheduleBatchPolling() {
  clearBatchPollTimer()
  if (batchJobs.value.some(job => job.status === 'pending' || job.status === 'running')) {
    batchPollTimer = window.setTimeout(() => void loadBatchJobs(), 3000)
  }
}

async function loadBatchJobDetail(batchId: string, silent = false) {
  if (!silent) batchJobDetailLoading.value = true
  try {
    const resp = await fetch(`/api/v1/kbd/batch/jobs/${batchId}`, { headers: authHeader })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`)
    batchJobDetail.value = data
  } catch (err: any) {
    if (!silent) ElMessage.error(`加载任务详情失败：${err.message || '未知错误'}`)
  } finally {
    if (!silent) batchJobDetailLoading.value = false
  }
}

async function openBatchJobDetail(job: KbdBatchJob) {
  batchJobDetailVisible.value = true
  batchJobDetail.value = job
  await loadBatchJobDetail(job.batch_id)
}

async function loadBatchJobs() {
  batchJobsLoading.value = true
  let loaded = false
  try {
    const params = new URLSearchParams({
      page: String(batchJobsPage.value),
      page_size: String(batchJobsPageSize.value),
    })
    if (batchJobTypeFilter.value) params.set('job_type', batchJobTypeFilter.value)
    const resp = await fetch(`/api/v1/kbd/batch/jobs?${params}`, { headers: authHeader })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`)
    batchJobs.value = data.jobs || []
    batchJobsTotal.value = Number(data.total || 0)
    loaded = true

    for (const job of batchJobs.value) {
      if (!submittedBatchIds.has(job.batch_id)) continue
      if (job.status === 'pending' || job.status === 'running') continue
      submittedBatchIds.delete(job.batch_id)
      const summary = `${batchJobTypeLabel(job.job_type)}完成：成功 ${job.succeeded_count} 条，失败 ${job.failed_count} 条，中断 ${job.interrupted_count || 0} 条`
      if (job.failed_count > 0 || job.interrupted_count > 0) {
        ElMessage.warning({ message: summary, duration: 0, showClose: true })
      } else {
        ElMessage.success(summary)
      }
      void fetchPending()
    }

    if (
      batchJobDetailVisible.value
      && batchJobDetail.value
      && batchJobs.value.some(job => job.batch_id === batchJobDetail.value?.batch_id)
    ) {
      void loadBatchJobDetail(batchJobDetail.value.batch_id, true)
    }
  } catch (err: any) {
    clearBatchPollTimer()
    ElMessage.error(`加载批量任务失败：${err.message || '未知错误'}`)
  } finally {
    batchJobsLoading.value = false
    if (loaded) scheduleBatchPolling()
  }
}

function rememberSubmittedBatch(data: any) {
  if (typeof data.batch_id === 'string') submittedBatchIds.add(data.batch_id)
  // 新任务无论类型都应立即出现在任务区，避免被当前筛选或历史页隐藏。
  batchJobTypeFilter.value = ''
  batchJobsPage.value = 1
  batchTasksCollapsed.value = false // 提交新批量任务时自动展开，方便专家实时查看进度
  void loadBatchJobs()
}

function changeBatchJobTypeFilter() {
  batchJobsPage.value = 1
  void loadBatchJobs()
}

function changeBatchJobsPage(page: number) {
  batchJobsPage.value = page
  void loadBatchJobs()
}

async function handleBatchReanalyzeImages() {
  if (selectedEntries.value.length === 0) return
  try {
    await ElMessageBox.confirm(
      `确认对已选的 ${selectedEntries.value.length} 条 KBD 重新识图？`,
      '批量识图',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' },
    )
  } catch { return }
  batchReanalyzeLoading.value = true
  try {
    const ids = selectedEntries.value.map(e => e.id)
    const resp = await fetch('/api/v1/kbd/batch/reanalyze-images', {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ kbd_ids: ids }),
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail?.message || data.detail || `HTTP ${resp.status}`)
    ElMessage.success({
      message: data.message || `已提交 ${data.total} 条，可在批量任务区查看进度`,
    })
    rememberSubmittedBatch(data)
    selectedEntries.value = []
  } catch (err: any) {
    ElMessage.error({ message: `批量识图失败：${err.message}`, duration: 0, showClose: true })
  } finally {
    batchReanalyzeLoading.value = false
  }
}

async function handleBatchReclassify() {
  if (selectedEntries.value.length === 0) return
  try {
    await ElMessageBox.confirm(
      `确认对已选的 ${selectedEntries.value.length} 条 KBD 重新分类？`,
      '批量重新分类',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' },
    )
  } catch { return }
  batchReclassifyLoading.value = true
  try {
    const ids = selectedEntries.value.map(e => e.id)
    const resp = await fetch('/api/v1/kbd/batch/reclassify', {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ kbd_ids: ids }),
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail?.message || data.detail || `HTTP ${resp.status}`)
    ElMessage.success({
      message: data.message || `已提交 ${data.total} 条，可在批量任务区查看进度`,
    })
    rememberSubmittedBatch(data)
    selectedEntries.value = []
  } catch (err: any) {
    ElMessage.error({ message: `批量分类失败：${err.message}`, duration: 0, showClose: true })
  } finally {
    batchReclassifyLoading.value = false
  }
}

async function handleBatchExtractSignals() {
  if (selectedEntries.value.length === 0) return
  try {
    await ElMessageBox.confirm(
      `确认对已选的 ${selectedEntries.value.length} 条 KBD 重新抽取信号？`,
      '批量抽取信号',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' },
    )
  } catch { return }
  batchExtractLoading.value = true
  try {
    const ids = selectedEntries.value.map(e => e.id)
    const resp = await fetch('/api/v1/kbd/batch/extract-signals', {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ kbd_ids: ids }),
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail?.message || data.detail || `HTTP ${resp.status}`)
    ElMessage.success({
      message: data.message || `已提交 ${data.total} 条，可在批量任务区查看进度`,
    })
    rememberSubmittedBatch(data)
    selectedEntries.value = []
  } catch (err: any) {
    ElMessage.error({ message: `批量抽取失败：${err.message}`, duration: 0, showClose: true })
  } finally {
    batchExtractLoading.value = false
  }
}

async function handleBatchApprove() {
  if (selectedEntries.value.length === 0) return
  const reviewerId = await ensureReviewerIdentity()
  if (!reviewerId) return
  const nonDraft = selectedEntries.value.filter(entry => entry.status !== 'draft')
  if (nonDraft.length > 0) {
    ElMessage.warning(`批量通过只适用于待审核 KBD；当前有 ${nonDraft.length} 条不是待审核状态`)
    return
  }
  const missingVersions = selectedEntries.value.filter(entry => !Number.isInteger(entry.lock_version))
  if (missingVersions.length > 0) {
    ElMessage.error({
      message: `有 ${missingVersions.length} 条 KBD 缺少版本快照，请刷新列表后重新选择`,
      duration: 0,
      showClose: true,
    })
    return
  }
  try {
    await ElMessageBox.confirm(
      `确认批量通过并发布已选的 ${selectedEntries.value.length} 条 KBD？系统会逐条执行信号、分类、运行时和版本并发门禁；不合格条目会单独失败。`,
      '批量通过',
      { confirmButtonText: '确认发布', cancelButtonText: '取消', type: 'warning' },
    )
  } catch { return }
  batchApproveLoading.value = true
  try {
    const entriesSnapshot = Object.fromEntries(selectedEntries.value.map(entry => [String(entry.id), {
      lock_version: entry.lock_version,
      category_id: entry.category_id || entry.ai_category_id || null,
    }]))
    const resp = await fetch('/api/v1/kbd/batch/approve', {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kbd_ids: selectedEntries.value.map(entry => entry.id),
        reviewer_id: reviewerId,
        review_note: null,
        entries: entriesSnapshot,
      }),
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail?.message || data.detail || `HTTP ${resp.status}`)
    ElMessage.success(data.message || `已提交 ${data.total} 条批量通过任务`)
    rememberSubmittedBatch(data)
    selectedEntries.value = []
  } catch (err: any) {
    ElMessage.error({ message: `批量通过失败：${err.message || '未知错误'}`, duration: 0, showClose: true })
  } finally {
    batchApproveLoading.value = false
  }
}

async function handleBatchReject() {
  if (selectedEntries.value.length === 0) return
  const reviewerId = await ensureReviewerIdentity()
  if (!reviewerId) return
  const nonDraft = selectedEntries.value.filter(entry => entry.status !== 'draft')
  if (nonDraft.length > 0) {
    ElMessage.warning(`批量拒绝只适用于待审核 KBD；当前有 ${nonDraft.length} 条不是待审核状态`)
    return
  }
  let reason = ''
  try {
    const result = await ElMessageBox.prompt(
      `将以同一个原因拒绝已选的 ${selectedEntries.value.length} 条 KBD。请输入明确、可执行的拒绝原因：`,
      '批量拒绝',
      {
        confirmButtonText: '确认拒绝',
        cancelButtonText: '取消',
        inputType: 'textarea',
        inputValidator: value => String(value || '').trim() ? true : '拒绝原因不能为空',
      },
    )
    reason = String(result.value || '').trim()
  } catch { return }
  batchRejectLoading.value = true
  try {
    const resp = await fetch('/api/v1/kbd/batch/reject', {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kbd_ids: selectedEntries.value.map(entry => entry.id),
        reviewer_id: reviewerId,
        review_note: reason,
      }),
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail?.message || data.detail || `HTTP ${resp.status}`)
    ElMessage.success(data.message || `已提交 ${data.total} 条批量拒绝任务`)
    rememberSubmittedBatch(data)
    selectedEntries.value = []
  } catch (err: any) {
    ElMessage.error({ message: `批量拒绝失败：${err.message || '未知错误'}`, duration: 0, showClose: true })
  } finally {
    batchRejectLoading.value = false
  }
}

async function openDetailDialog(entry: KbdEntry, useProvidedEntry = false) {
  detailFullscreen.value = false
  detailDialogVisible.value = true
  editingContent.value = false
  clearStagedSignalEdits()
  clearLocalSignals()
  cancelEditSignal()
  revisionState.value = null
  signalReview.value = null
  focusedSignalId.value = null
  commandPreviews.value = {}
  commandPreviewErrors.value = {}
  commandPreviewLoading.value = {}
  expandedCommandPreviews.value = {}
  void fetchRevisionState(entry.id)
  collectionImpact.value = null
  void loadCollectionImpact(entry.id)
  // 批次入口已加载当前详情时直接复用；普通列表入口仍重新读取，防止使用旧分页快照。
  if (!useProvidedEntry) {
    try {
      const resp = await fetch(`/api/v1/kbd/${entry.id}`, { headers: authHeader })
      if (resp.ok) {
        entry = await resp.json()
      }
    } catch {
      // 回退到列表项
    }
  }
  detailEntry.value = entry
  reviewNote.value = entry.review_note || ''
  editableCategoryId.value = entry.category_id || entry.ai_category_id || ''
  inlineContent.value = entry.content_md || ''
  parsedSegments.value = parseContentMd(entry.content_md || '')
  parsedImagesJson.value = parseImagesJson(entry.images_json || [])
  associateSegmentsWithSeq(parsedSegments.value, parsedImagesJson.value)
  void reviewCurrentSignals({ silent: true })
}

async function refreshOpenedDetail(): Promise<void> {
  if (!detailEntry.value) return
  const response = await fetch(`/api/v1/kbd/${detailEntry.value.id}`, { headers: authHeader })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const fresh = await response.json()
  detailEntry.value = fresh
  editableCategoryId.value = fresh.category_id || fresh.ai_category_id || ''
  inlineContent.value = fresh.content_md || ''
  parsedSegments.value = parseContentMd(fresh.content_md || '')
  parsedImagesJson.value = parseImagesJson(fresh.images_json || [])
  associateSegmentsWithSeq(parsedSegments.value, parsedImagesJson.value)
  await fetchRevisionState(fresh.id)
  await reviewCurrentSignals({ silent: true })
}

async function createMaintenanceWorking() {
  if (!detailEntry.value) return
  try {
    const response = await fetch(`/api/v1/kbd/${detailEntry.value.id}/maintenance`, {
      method: 'POST',
      headers: authHeader,
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.detail?.message || body.detail || `HTTP ${response.status}`)
    applyMaintenanceResponse(detailEntry.value, body)
    await refreshOpenedDetail()
    ElMessage.success('维护工作稿已创建；Agent 继续使用当前生效版')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '创建维护工作稿失败')
  }
}

async function discardMaintenanceWorking() {
  if (!detailEntry.value) return
  try {
    await ElMessageBox.confirm(
      '确认放弃当前维护工作稿？历史 Revision 会保留，Agent 当前生效版不受影响。',
      '放弃维护工作稿',
      { type: 'warning', confirmButtonText: '确认放弃', cancelButtonText: '取消' },
    )
    const response = await fetch(`/api/v1/kbd/${detailEntry.value.id}/maintenance`, {
      method: 'DELETE',
      headers: authHeader,
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.detail || `HTTP ${response.status}`)
    await refreshOpenedDetail()
    ElMessage.success('维护工作稿已放弃，Agent 当前生效版未改变')
  } catch (error) {
    if ((error as { message?: string })?.message === 'cancel') return
    ElMessage.error(error instanceof Error ? error.message : '放弃维护工作稿失败')
  }
}

async function publishMaintenanceWorking() {
  if (!detailEntry.value) return
  if (!(await ensureReviewerIdentity())) return
  try {
    await reviewCurrentSignals()
    if (!signalReview.value?.publishable) return
    await ElMessageBox.confirm(
      '确认发布当前维护工作稿？发布成功后 Agent 将原子切换到新版本；失败时继续使用旧版本。',
      '发布维护版',
      { type: 'success', confirmButtonText: '确认发布', cancelButtonText: '取消' },
    )
    const response = await fetch(`/api/v1/kbd/${detailEntry.value.id}/maintenance/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({
        reviewer_id: currentUser.value,
        review_note: reviewNote.value || '',
        category_id: editableCategoryId.value || null,
        lock_version: detailEntry.value.lock_version,
      }),
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(body.detail?.message || body.detail || `HTTP ${response.status}`)
    ElMessage.success('维护版已发布并生效')
    await refreshOpenedDetail()
    await fetchPending()
  } catch (error) {
    if ((error as { message?: string })?.message === 'cancel') return
    ElMessage.error(error instanceof Error ? error.message : '发布维护版失败')
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 关键信号面板（signals_json）：基于 v2 文档直接渲染/编辑（RFC §7 前端原生读 v2 对象化）
// ──────────────────────────────────────────────────────────────────────────────
// v2 原生读取辅助：直接从 v2 结构各段取值，不拍平/不更名。
function sigTool(sig: SignalV2): string { return sig.acquire?.tool || '' }
function sigArgs(sig: SignalV2): Record<string, any> { return sig.acquire?.args || {} }

/** qkv_vm_console 目标变量（HOST/VM_ID）来源分析（§3.1/§4.3）。 */
function vmConsoleTargetSources(): Array<{ variable: string; source: string; ok: boolean }> {
  const doc = detailEntry.value?.signals_json as SignalsDoc | undefined
  const declared = new Set(
    Object.keys(doc?.verification_contract?.variables || {}).map((name) => name.toUpperCase()),
  )
  const producers: Record<string, string> = {}
  for (const sig of signalList.value) {
    for (const produce of sig.orchestrate?.produces || []) {
      const name = String((produce as Record<string, unknown>)?.name || '').toUpperCase()
      if (name && !producers[name]) producers[name] = String(sig.id || '未命名信号')
    }
  }
  return ['HOST', 'VM_ID'].map((variable) => {
    if (producers[variable]) return { variable, source: `上游生产者 ${producers[variable]} 产出`, ok: true }
    if (declared.has(variable)) return { variable, source: '外部声明（验证规则 variables）', ok: true }
    return { variable, source: '未声明来源——发布门禁将阻断，请补充上游生产者或外部变量声明', ok: false }
  })
}

function producerSignalCount(row: KbdEntry): number {
  const signals = (row.signals_json as any)?.signals
  if (!Array.isArray(signals)) return 0
  return signals.filter((s: any) => sigTool(s).startsWith('qkv')).length
}
function consumerSignalCount(row: KbdEntry): number {
  const signals = (row.signals_json as any)?.signals
  if (!Array.isArray(signals)) return 0
  return signals.filter((s: any) => sigTool(s).startsWith('qfk')).length
}

const semanticProfileDialogVisible = ref(false)
const semanticProfilePreviewInitiallyOpen = ref(false)
const semanticProfileDraft = ref<SemanticEntryProfile>({ schema_version: 1, diagnosis_capability: 'executable', canonical_symptoms: [], positive_anchors: [] })
const semanticSaving = ref(false)
const activeSemanticProfile = computed<SemanticEntryProfile | null>(() => {
  const profile = (detailEntry.value?.signals_json as SignalsDoc | undefined)?.semantic_entry_profile
  return profile && typeof profile === 'object' ? profile as SemanticEntryProfile : null
})
const semanticRequiredInputs = computed(() => {
  const doc = detailEntry.value?.signals_json as any
  const declared = doc?.verification_contract?.variables || {}
  const required = new Set<string>()
  for (const signal of doc?.signals || []) {
    if (sigTool(signal) === 'qkv_case_context') continue
    for (const match of JSON.stringify(signal.acquire?.args || {}).matchAll(/\{\{([A-Z][A-Z0-9_]*)\}\}/g)) {
      required.add(match[1])
    }
  }
  return [...required].sort().map((name) => ({
    name,
    type: declared[name]?.type || '未声明',
    description: declared[name]?.description || '缺少输入契约，发布门禁应阻断。',
  }))
})
const semanticConsumerSignals = computed(() => {
  const signals = (detailEntry.value?.signals_json as SignalsDoc | undefined)?.signals || []
  return signals.filter((signal) => sigTool(signal).startsWith('qfk'))
})
/**
 * 详情预览必须呈现画像的全部配置项，否则专家无法在案例详情页核对
 * 「我配了什么」与「运行时读到什么」是否一致（审核证据以预览为准）。
 */
const semanticEvidenceFields = computed(() => activeSemanticProfile.value?.manual_evidence_fields || [])
const semanticDisambiguation = computed(() => activeSemanticProfile.value?.semantic_disambiguation || [])
const semanticClarifyingQuestions = computed(() => activeSemanticProfile.value?.clarifying_questions || [])
const semanticRoutingExamples = computed(() => activeSemanticProfile.value?.routing_examples || [])
const semanticSourceEvidence = computed(() => activeSemanticProfile.value?.source_evidence || [])
const semanticRecommendation = computed(() => activeSemanticProfile.value?.semantic_recommendation || null)
const semanticScope = computed(() =>
  Object.entries(activeSemanticProfile.value?.applicability || {})
    .filter(([, values]) => Array.isArray(values) && values.length > 0)
    .map(([field, values]) => ({ field, label: semanticScopeLabel(field), values: values as string[] })),
)
const SEMANTIC_SCOPE_LABELS: Record<string, string> = {
  product: '产品',
  product_version: '版本',
  component: '组件',
  object_type: '对象类型',
  operation: '操作',
}
const SEMANTIC_EVIDENCE_FIELD_LABELS: Record<string, string> = {
  canonical_symptoms: '标准症状',
  positive_anchors: '正向锚点',
  exclusion_anchors: '排除锚点',
  manual_evidence_request: '补充证据请求',
  manual_evidence_fields: '补证据字段',
  clarifying_questions: '澄清问题',
  semantic_disambiguation: '澄清选项',
}
const SEMANTIC_SOURCE_SECTION_LABELS: Record<string, string> = {
  problem_description: '问题描述',
  alert_info: '告警信息',
  steps_text: '处理步骤',
}
function semanticScopeLabel(key: string): string {
  return SEMANTIC_SCOPE_LABELS[key] || key
}
function semanticEvidencePathLabel(path: string): string {
  const [field, index] = String(path || '').split('.')
  const label = SEMANTIC_EVIDENCE_FIELD_LABELS[field] || field
  return index === undefined || index === '' ? label : `${label} #${Number(index) + 1}`
}
function semanticSourceSectionLabel(ref: string): string {
  return SEMANTIC_SOURCE_SECTION_LABELS[ref] || ref
}
function semanticInputTypeLabel(value?: string): string {
  return value === 'textarea' ? '多行文本' : '单行文本'
}
function semanticCapabilityLabel(value?: string): string {
  return ({ executable: '可执行诊断', guidance_only: '仅人工指引', capability_gap: '能力缺口' } as Record<string, string>)[value || ''] || '未声明'
}
function openSemanticProfileEditor(previewInitiallyOpen = false): void {
  semanticProfilePreviewInitiallyOpen.value = previewInitiallyOpen
  const profile = (detailEntry.value?.signals_json as SignalsDoc | undefined)?.semantic_entry_profile
  semanticProfileDraft.value = JSON.parse(JSON.stringify(profile || {
    schema_version: 1, diagnosis_capability: 'executable', canonical_symptoms: [], positive_anchors: [],
    exclusion_anchors: [], manual_evidence_request: [],
  }))
  semanticProfileDialogVisible.value = true
}
async function previewSemanticProfile(profile: SemanticEntryProfile, context: Record<string, string>): Promise<Record<string, any>> {
  const resp = await fetch(`/api/v1/kbd/${detailEntry.value!.id}/semantic-preview`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader },
    body: JSON.stringify({ profile, context, strong_producer_status: 'no_match' }),
  })
  const body = await resp.json()
  if (!resp.ok) throw buildSignalRequestError(body, resp.status, resp.headers)
  return body
}
async function deleteSemanticEntry(options?: { skipConfirm?: boolean }): Promise<void> {
  // 语义入口成对契约：删除画像必须连同 qkv_case_context 信号一起移除，
  // 否则保存会被”只保留其中一项”的 SIGNAL_FIELD_INVALID 门禁拒绝。
  if (!detailEntry.value || semanticSaving.value) return
  const doc = JSON.parse(JSON.stringify(detailEntry.value.signals_json || { schema_version: 2, signals: [] })) as SignalsDoc
  const signals = doc.signals || []
  const entryIndex = signals.findIndex((signal) => sigTool(signal) === 'qkv_case_context')
  const entrySignal = entryIndex >= 0 ? signals[entryIndex] : null
  const signalId = entrySignal ? signalStableId(entrySignal, entryIndex) : ''

  // 如果不是跳过确认，则需要用户确认
  if (!options?.skipConfirm) {
    await ElMessageBox.confirm(
      '将同时删除语义入口画像与 qkv_case_context 信号（成对契约要求二者一起移除）。原始 KBD 正文和截图证据不受影响。',
      '删除语义入口',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  }

  semanticSaving.value = true
  try {
    // 情况一：画像为孤儿（信号已被移除）或信号仍是未保存草稿 → 本地成对移除后整稿保存
    if (!entrySignal || localSignalIds.value.has(signalId)) {
      doc.signals = signals.filter((signal) => sigTool(signal) !== 'qkv_case_context')
      delete (doc as Partial<SignalsDoc>).semantic_entry_profile
      if (entrySignal) {
        discardStagedSignalEdit(signalId)
        unmarkLocalSignal(signalId)
      }
      await persistSignalList(doc.signals, '语义入口已删除', [], doc)
      return
    }
    // 情况二：信号已写入权威工作稿 → 走 delete_signal_id，后端级联移除画像
    const annotation: ChangeAnnotation = {
      signal_id: signalId,
      reason_code: 'redundant_signal',
      note: '级联删除语义入口画像（qkv_case_context 与 semantic_entry_profile 成对移除）',
    }
    const resp = await fetch(kbdEditEndpoint(detailEntry.value), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({
        delete_signal_id: signalId,
        change_annotations: [annotation],
        lock_version: detailEntry.value.lock_version,
      }),
    })
    const responseBody = await resp.json().catch(() => ({}))
    if (!resp.ok) throw buildSignalRequestError(responseBody, resp.status, resp.headers)
    const serverDoc = (responseBody?.payload?.signals_json || responseBody?.signals_json) as SignalsDoc
    if (!serverDoc) throw new Error('服务端未返回删除后的关键信号工作稿')
    applyMaintenanceResponse(detailEntry.value, responseBody)
    detailEntry.value.lock_version = responseBody?.lock_version ?? detailEntry.value.lock_version
    detailEntry.value.signals_json = serverDoc
    const entryListIndex = entries.value.findIndex((entry) => entry.id === detailEntry.value!.id)
    if (entryListIndex !== -1) entries.value[entryListIndex].signals_json = serverDoc
    void fetchRevisionState(detailEntry.value.id)
    await reviewCurrentSignals({ silent: true })
    ElMessage.success('语义入口已删除')
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    await focusSignalRequestError(error)
    ElMessage.error(error instanceof Error ? `删除失败：${error.message}` : '删除失败，请重试')
  } finally {
    semanticSaving.value = false
  }
}

async function saveSemanticProfile(profile: SemanticEntryProfile): Promise<void> {
  if (!detailEntry.value || semanticSaving.value) return
  semanticSaving.value = true
  const doc = JSON.parse(JSON.stringify(detailEntry.value.signals_json)) as SignalsDoc
  doc.semantic_entry_profile = profile
  if (!(doc.signals || []).some((signal) => sigTool(signal) === 'qkv_case_context')) doc.signals.push(buildSignalForTool('qkv_case_context'))
  try {
    await persistSignalList(doc.signals, '语义入口画像已保存', [], doc)
    semanticProfileDialogVisible.value = false
  } catch (error) { ElMessage.error(error instanceof Error ? error.message : '保存失败') }
  finally { semanticSaving.value = false }
}

function imageTotal(row: KbdEntry): number {
  const imgs = row.images_json as any[]
  return Array.isArray(imgs) ? imgs.length : 0
}
function imageOcrOk(row: KbdEntry): number {
  const imgs = row.images_json as any[]
  if (!Array.isArray(imgs)) return 0
  return imgs.filter((img: any) => {
    if (img?.desc) return true
    const regions = img?.evidence?.regions
    if (Array.isArray(regions) && regions.some((r: any) => r?.text_lines?.length > 0)) return true
    return false
  }).length
}
function sigMatch(sig: SignalV2): Record<string, any> { return sig.match || {} }
function sigOrch(sig: SignalV2): Record<string, any> { return sig.orchestrate || {} }
function sigProvenance(sig: SignalV2): Record<string, any> { return sig.provenance || {} }
function keywordMatchModeLabel(sig: SignalV2): string {
  const mode = String(sigMatch(sig).mode || 'or').toLowerCase()
  if (sigTool(sig) === 'qfk_log' && mode === 'and') {
    return 'AND（后端最终判定；日志命令以 OR 预筛）'
  }
  return mode.toUpperCase()
}
function sigExtract(sig: SignalV2): Record<string, any> {
  return sig.match?.extract || {}
}

function isJsonExtract(extract?: Record<string, any>): boolean {
  return extract?.type === 'json'
}

function isTextSelectionExtract(extract?: Record<string, any>): boolean {
  if (!extract) return false
  return Boolean(
    extract.columns?.length
    || extract.parser
    || extract.header
    || extract.value_key
    || extract.delimiter,
  )
}

function formatExtractTypeLabel(extract?: Record<string, any>): string {
  if (!extract || !extract.type) return '完整行'
  if (extract.type === 'json') return 'JSON 路径'
  return isTextSelectionExtract(extract) ? '文本行列' : '完整行'
}

function formatCardinalityLabel(cardinality?: string): string {
  const map: Record<string, string> = {
    exactly_one: '必须唯一 (exactly_one)',
    first: '第一项 (first)',
    last: '最后一项 (last)',
    all: '全部项 (all)',
    count: '行数/数量 (count)',
  }
  return map[cardinality || ''] || (cardinality || '必须唯一')
}

function formatValueModeLabel(mode?: string): string {
  const map: Record<string, string> = {
    string: '文本 (string)',
    integer: '整数 (integer)',
    number: '数字 (number)',
    boolean: '布尔值 (boolean)',
    array: '数组 (array)',
    object: '对象 (object)',
    'array<object>': '对象数组 (array<object>)',
  }
  return map[mode || ''] || (mode || '文本')
}

function formatRowSelectionSummary(rows?: Record<string, any>): string {
  if (!rows || rows.mode === 'all') return '全部行'
  if (rows.mode === 'keywords') {
    const includes = Array.isArray(rows.include) ? rows.include.filter(Boolean) : []
    const excludes = Array.isArray(rows.exclude) ? rows.exclude.filter(Boolean) : []
    const parts: string[] = []
    if (includes.length) {
      parts.push(`包含 [${includes.join(' / ')}]（${rows.include_mode === 'all' ? '全部匹配' : '任一匹配'}）`)
    }
    if (excludes.length) {
      parts.push(`排除 [${excludes.join(' / ')}]`)
    }
    return parts.length ? parts.join('；') : '全部行'
  }
  if (rows.mode === 'indices') {
    const indices = Array.isArray(rows.indices) ? rows.indices : []
    const ranges = Array.isArray(rows.ranges) ? rows.ranges.map((r: any) => `${r.start}-${r.end}`) : []
    const items = [...indices.map(String), ...ranges]
    return items.length ? `指定行：${items.join(', ')}` : '指定行'
  }
  return '全部行'
}

function formatColumnSelectionSummary(extract?: Record<string, any>): string {
  if (!extract) return '整行'
  const parserMap: Record<string, string> = {
    whitespace_table: '空格分隔表格',
    csv: '逗号分隔 (CSV)',
    tsv: '制表符分隔 (TSV)',
    custom_delimiter: `自定义分隔符 [${extract.delimiter || ''}]`,
  }
  const parserName = parserMap[extract.parser || ''] || extract.parser || '表格解析'
  const cols = Array.isArray(extract.columns) ? extract.columns : []
  if (cols.length) {
    const colLabels = cols.map((c: any) => {
      const idx = c.selector?.by === 'index' ? `第 ${c.selector.index} 列` : (c.selector?.name || c.key || '')
      return idx
    }).filter(Boolean)
    return `${parserName}（已选 ${colLabels.join('、')}）`
  }
  return parserName
}

function formatMatcherTypeLabel(type?: string): string {
  const map: Record<string, string> = {
    keyword: '关键字匹配 (keyword)',
    regex: '正则表达式 (regex)',
    state: '状态值匹配 (state)',
    boolean: '布尔值判定 (boolean)',
    threshold: '数值阈值 (threshold)',
    delta: '差值计算 (delta)',
    trend: '趋势判断 (trend)',
    exists: '存在性判定 (exists)',
  }
  return map[type || ''] || (type || '关键字匹配')
}

function getMatcherPatterns(match?: Record<string, any>): string[] {
  if (!match) return []
  const pattern = match.pattern
  if (Array.isArray(pattern)) return pattern.filter(Boolean)
  if (typeof pattern === 'string' && pattern.trim()) return [pattern]
  return []
}

function formatComparisonCondition(match?: Record<string, any>): string {
  if (!match) return '—'
  const op = match.operator || match.direction || '=='
  const val = match.value !== undefined ? match.value : ''
  return `${op} ${val}`.trim() || '—'
}

function formatAggregationLabel(agg?: string): string {
  const map: Record<string, string> = {
    first_number: '首次出现的数值',
    last_number: '最后出现的数值',
    max: '最大值',
    min: '最小值',
    sum: '求和',
    avg: '平均值',
  }
  return map[agg || ''] || (agg || '首次出现的数值')
}

function inferredQfkLogPathLabel(sig: SignalV2): string {
  const args = sigArgs(sig)
  const file = String(args.file || '')
  const isVtLog = file === 'sfvt_vtpdaemon.log' || file.startsWith('sfvt_qemu_')
  const datePath = isVtLog ? '/sf/log/{D}/vt' : '/sf/log/{D}'
  return args.time_window
    ? `自动定位：END → ${datePath}；未解析 END 时回退 /sf/log`
    : '自动定位：/sf/log'
}
type SignalReviewTag = { label: string, type: 'success' | 'warning' }
function signalReviewTag(sig: SignalV2): SignalReviewTag | null {
  const needsReview = sigProvenance(sig).needs_review === true || sig.review?.require_human_confirm === true
  const signalId = String(sig.id || '')
  const hasLocalChange = Boolean(
    signalId
    && (localSignalIds.value.has(signalId) || Object.prototype.hasOwnProperty.call(stagedSignalEdits.value, signalId)),
  )
  if (hasLocalChange) return needsReview ? { label: '需人工复核', type: 'warning' } : null
  const reviewStatus = signalId ? detailEntry.value?.signal_review_facts?.[signalId]?.status : undefined
  if (reviewStatus === 'reviewed') return { label: '已人工复核', type: 'success' }
  if (reviewStatus === 'needs_review' || needsReview) return { label: '需人工复核', type: 'warning' }
  return null
}
function sigSourceRefs(sig: SignalV2): string[] {
  const refs = sigProvenance(sig).source_refs
  return Array.isArray(refs) ? refs.map((item) => String(item)) : []
}
function sigRoleLabel(sig: SignalV2): string {
  return ({ must: '必要证据（必须满足）', should: '增强证据（按门槛满足）', exclude: '排除证据（出现即排除）', context: '上下文证据（执行但不参与结论）' } as Record<string, string>)[sig.role || ''] || '未分配'
}
function qualityTagType(status: string): 'success' | 'warning' | 'danger' | 'info' {
  if (['success', 'manual_reviewed'].includes(status)) return 'success'
  if (status === 'failed') return 'danger'
  if (['partial', 'low_quality', 'needs_review'].includes(status)) return 'warning'
  return 'info'
}
function isBackendSig(sig: SignalV2): boolean {
  return sigTool(sig).startsWith('qfk') || sig.provenance?.category === 'backend'
}

// 一个 KBD 的多条旧信号可能同时带有管道。暂存区必须用稳定 Signal ID，而不是数组
// 下标：专家排序或删除信号后，下标会变化，继续用下标会把草稿错误套到另一条信号。
const stagedSignalEdits = ref<Record<string, SignalV2>>({})
const localSignalIds = ref<Set<string>>(new Set())

function cloneSignal(signal: SignalV2): SignalV2 {
  return JSON.parse(JSON.stringify(signal)) as SignalV2
}

function normalizeQkvOutputProcessingMatchers(signal: SignalV2): SignalV2 {
  const normalized = cloneSignal(signal)
  if (!sigTool(normalized).startsWith('qkv_')) return normalized
  const processing = normalized.orchestrate?.output_processing
  if (!Array.isArray(processing)) return normalized
  for (const item of processing) {
    if (item?.mode !== 'assert' || !item.match || typeof item.match !== 'object') continue
    // QKV 的 input 已是 produces.path 投影后的具体值；match.extract 只属于
    // QFK 顶层 Matcher，删除历史残留以满足 qkvMatch 的白名单契约。
    delete (item.match as any).extract
  }
  return normalized
}

function normalizeOptionalMatcherNulls(signal: SignalV2): SignalV2 {
  const normalized = normalizeQkvOutputProcessingMatchers(signal)
  const matcher = normalized.match
  if (!matcher || typeof matcher !== 'object') return normalized
  const requiredByType: Record<string, string[]> = {
    keyword: ['pattern'], regex: ['pattern'], state: ['pattern'],
    threshold: ['value', 'operator'], delta: ['value', 'operator'], trend: ['direction'], exists: [],
  }
  const optionalFields = ['pattern', 'mode', 'value', 'operator', 'aggregation', 'minimum_samples', 'direction']
  const required = new Set(requiredByType[String(matcher.type || '')] || [])
  for (const field of optionalFields) {
    if (!required.has(field) && matcher[field] === null) delete matcher[field]
  }
  return normalized
}

function normalizeSignalProduces(signal: SignalV2): SignalV2 {
  const normalized = cloneSignal(signal)
  const produces = normalized.orchestrate?.produces
  if (!Array.isArray(produces)) return normalized
  const isQfk = sigTool(normalized).startsWith('qfk')
  for (const produce of produces) {
    if (!produce || typeof produce !== 'object') continue
    if (isQfk && produce.extract && typeof produce.extract === 'object') {
      // QFK 使用声明式 extract；顶层 path 是旧 QKV JSON path 字段。两者并存即使
      // path 为空也违反 Schema，保存前收敛，避免专家看不见的历史草稿字段造成 422。
      delete produce.path
    }
    // 别名归一化：空字符串或纯空白移除，非空别名规整为前后无空白
    if (produce.alias !== undefined) {
      const alias = String(produce.alias).trim()
      if (!alias) {
        delete produce.alias
      } else {
        produce.alias = alias
      }
    }
  }
  // 生产者若产出 END 且未显式声明 DATE，自动持久化补齐派生的 DATE 产出变量，使前端、存储与门禁契约一致
  if (sigTool(normalized).startsWith('qkv')) {
    const hasEnd = produces.some((p: any) => p && typeof p === 'object' && ['END'].includes(String(p.name || p.alias || '').trim().toUpperCase()))
    const hasDate = produces.some((p: any) => p && typeof p === 'object' && ['DATE'].includes(String(p.name || p.alias || '').trim().toUpperCase()))
    if (hasEnd && !hasDate) {
      const endItem = produces.find((p: any) => p && typeof p === 'object' && ['END'].includes(String(p.name || p.alias || '').trim().toUpperCase()))
      produces.push({
        name: 'DATE',
        path: endItem?.path || 'end',
      })
    }
  }
  return normalized
}

function markLocalSignal(signalId: string): void {
  localSignalIds.value = new Set([...localSignalIds.value, signalId])
}

function unmarkLocalSignal(signalId: string): void {
  const next = new Set(localSignalIds.value)
  next.delete(signalId)
  localSignalIds.value = next
}

function clearLocalSignals(): void {
  localSignalIds.value = new Set()
}

const evidenceRoles = ['must', 'should', 'exclude', 'context'] as const
const changeReasonOptions = [
  ['source_missed', '原始案例遗漏'],
  ['screenshot_misread', '截图识别错误'],
  ['fact_inference_confused', '事实与推断混淆'],
  ['wrong_category', '分类错误'],
  ['wrong_capability', '工具能力错误'],
  ['invalid_argument', '工具参数错误'],
  ['missing_signal', '缺少关键信号'],
  ['redundant_signal', '冗余或示例信号'],
  ['unsafe_command', '命令不安全'],
  ['unsupported_semantics', '平台暂不支持的语义'],
  ['threshold_or_match_error', '判定或阈值错误'],
  ['wording_only', '仅表述优化'],
  ['other_expert_correction', '其他专家修正'],
] as const

/**
 * 专家只编辑每条 Signal 的“证据作用”。执行 Contract 是这份角色清单的派生
 * 投影，不能让删除/排序后的旧 signal_id 残留在 payload。后端会再次执行同一
 * 归一化，前端这一步仅用于即时预览和降低无意义的保存失败。
 */
function reconcileSignalContract(currentDoc: SignalsDoc, list: SignalV2[]): SignalsDoc {
  const payload = JSON.parse(JSON.stringify(currentDoc)) as SignalsDoc
  const previousPolicy = payload.verification_contract?.evidence_policy || {}
  const legacyRoles = Object.fromEntries(
    evidenceRoles.flatMap((role) => (previousPolicy[role] || []).map((id: unknown) => [String(id), role])),
  ) as Record<string, SignalV2['role']>
  const policy: Record<string, string[]> = Object.fromEntries(evidenceRoles.map((role) => [role, []]))
  payload.signals = list.map((raw) => {
    const signal = normalizeSignalProduces(raw)
    const id = String(signal.id || '')
    const role = evidenceRoles.includes(signal.role as typeof evidenceRoles[number])
      ? signal.role!
      : legacyRoles[id] || 'must'
    signal.role = role
    if (id) policy[role].push(id)
    return signal
  })
  const previousMinimum = Number(previousPolicy.minimum_should || 0)
  payload.verification_contract = {
    ...(payload.verification_contract || {}),
    schema_version: payload.verification_contract?.schema_version || 1,
    evidence_policy: {
      ...policy,
      minimum_should: Math.min(Math.max(0, Number.isFinite(previousMinimum) ? previousMinimum : 0), policy.should.length),
      on_missing_must: 'inconclusive',
    },
  }
  return payload
}

function signalStableId(signal: SignalV2, index: number): string {
  if (!signal.id) {
    signal.id = createSignalId()
    signal.provenance = {
      ...(signal.provenance || {}),
      needs_review: true,
      legacy_id_assigned: true,
      legacy_display_position: index + 1,
    }
  }
  return String(signal.id)
}

function createSignalId(): string {
  const random = generateUUID().replace(/-/g, '').slice(0, 12)
  return `expert_${Date.now()}_${random}`
}

function schemaDefaultArgs(tool: string): Record<string, any> {
  const schema = capabilityMap.value[tool]?.args_schema || {}
  const args: Record<string, any> = {}
  for (const [name, property] of Object.entries(schema.properties || {}) as Array<[string, Record<string, any>]>) {
    if (property.default !== undefined) args[name] = cloneSignal(property.default as any)
  }
  return args
}

function defaultProduces(tool: string): Array<Record<string, any>> {
  if (produceVariableCatalogReady.value) {
    return (produceVariableCatalog.value[tool] || []).map((option) => ({ ...option }))
  }
  // 首次加载目录前保留原有默认值，避免用户在接口返回前新建信号时出现空白编辑器。
  if (tool === 'qkv_dialog') {
    return [
      { name: 'END', path: 'end' },
      { name: 'REQUEST_ID', path: 'request_id' },
      { name: 'HOST', path: 'host' },
    ]
  }
  if (tool === 'qkv_task') {
    return [
      { name: 'VM', path: 'vm' },
      { name: 'HOST', path: 'host' },
      { name: 'END', path: 'end' },
    ]
  }
  if (tool === 'qkv_alert') {
    return [
      { name: 'HOST', path: 'host' },
      { name: 'END', path: 'end' },
    ]
  }
  if (tool === 'qkv_vm_console') {
    return [
      { name: 'VM_CONSOLE_STATE', path: 'display_state' },
      { name: 'VM_CONSOLE_SUMMARY', path: 'summary' },
      { name: 'VM_CONSOLE_CONFIDENCE', path: 'confidence' },
      { name: 'VM_CONSOLE_ARTIFACT_ID', path: 'artifact_id' },
    ]
  }
  if (tool === 'qkv_effect') {
    return [
      { name: 'EFFECT_STATUS', path: 'verdict' },
      { name: 'EFFECT_CHECKED_AT', path: 'checked_at' },
      { name: 'EFFECT_EVIDENCE', path: 'evidence_ref' },
    ]
  }
  return []
}

function buildSignalForTool(tool: string, previous?: SignalV2): SignalV2 {
  const producer = tool.startsWith('qkv')
  const oldArgs = previous?.acquire?.args || {}
  const args = schemaDefaultArgs(tool)
  if (typeof oldArgs.instruction === 'string') args.instruction = oldArgs.instruction
  if (producer && typeof oldArgs.keyword === 'string') args.keyword = oldArgs.keyword
  // qkv_task/qkv_alert/qkv_dialog 必须有 keyword，从 qkv_case_context 切换时需要初始化默认值
  if (['qkv_task', 'qkv_alert', 'qkv_dialog'].includes(tool) && !args.keyword) args.keyword = ''
  if (tool === 'qkv_task') args.is_failed = true
  if (tool === 'qkv_dialog') {
    args.paths = ['/sf/log/today', '/sf/log/today/vt']
    args.context_lines ??= 2
  }
  // qkv_vm_console：条件型生产者。目标只允许 {{HOST}}/{{VM_ID}} 占位符或
  // 受控字面量；编辑器不提供命令/路径/按键等自由字段。
  if (tool === 'qkv_vm_console') {
    args.host = typeof oldArgs.host === 'string' && oldArgs.host ? oldArgs.host : '{{HOST}}'
    args.vm_id = typeof oldArgs.vm_id === 'string' && oldArgs.vm_id ? oldArgs.vm_id : '{{VM_ID}}'
    args.capture_mode = 'baseline_then_optional_wake'
    args.timeout = 60
    delete args.keyword
  }
  // qkv_effect：条件型效果验证生产者。期望锚点必须是结构化契约数据：
  // 封闭观测通道 + 封闭 matcher + 受限窗口；编辑器不提供自由文本判定字段。
  if (tool === 'qkv_effect') {
    args.usage = oldArgs.usage === 'symptom_confirm' ? 'symptom_confirm' : 'remediation_verify'
    args.expectation =
      typeof oldArgs.expectation === 'object' && oldArgs.expectation !== null
        ? oldArgs.expectation
        : {
            observation: { tool: 'qkv_alert', args: { keyword: '' } },
            matcher: { type: 'exists', expected: false, extract: { type: 'text', rows: { mode: 'all' } } },
            settle_seconds: 120,
            window_seconds: 900,
            max_recheck: 2,
          }
    args.host = typeof oldArgs.host === 'string' && oldArgs.host ? oldArgs.host : '{{HOST}}'
    args.timeout = 60
    delete args.keyword
  }
  if (tool === 'qkv_case_context') {
    delete args.keyword
    return {
      id: previous?.id || createSignalId(), role: 'context', acquire: { tool, args: {} }, match: null,
      orchestrate: { phase: 'diagnostic', produces: [], requires: [] },
      provenance: { ...(previous?.provenance || {}), category: 'frontend', needs_review: true },
      review: { require_human_confirm: true },
    }
  }
  // qfk_system 在宿主机执行时，持久化契约通过省略 container 表达；编辑器使用
  // host 作为显式的默认选项，便于专家把已选择的 aCLI 容器恢复为宿主机。
  if (tool === 'qfk_system') args.container = 'host'
  if (tool === 'qfk_service') args.action = 'status'
  // 消费者信号 qfk_hardware/qfk_network/qfk_platform/qfk_storage/qfk_vm 必须有 command
  if (['qfk_hardware', 'qfk_network', 'qfk_platform', 'qfk_storage', 'qfk_vm'].includes(tool) && !args.command) {
    args.command = ''
  }
  // qfk_var：专家维护的变量采集原语（free shell）。command 是完整命令模板；
  // 默认必产出一条变量草稿，match=null（判定可选，不默认启用）。
  if (tool === 'qfk_var') {
    args.command = typeof oldArgs.command === 'string' ? oldArgs.command : ''
    return {
      id: previous?.id || createSignalId(),
      role: previous?.role || 'should',
      acquire: { tool, args },
      match: null,
      orchestrate: {
        phase: previous?.orchestrate?.phase || 'diagnostic',
        produces: [{
          name: '',
          type: 'string',
          extract: { type: 'text', rows: { mode: 'all' }, cardinality: 'exactly_one', source: 'stdout', value_mode: 'string' },
        }],
        requires: [],
      },
      provenance: { ...(previous?.provenance || {}), category: 'backend', needs_review: true },
      review: { require_human_confirm: true },
    }
  }
  return {
    id: previous?.id || createSignalId(),
    role: previous?.role || 'should',
    acquire: { tool, args },
    match: producer ? null : { type: 'keyword', pattern: '', mode: 'or', expected: true },
    orchestrate: {
      // qkv_effect 是 remediation phase 的只读观察信号；其余信号默认 diagnostic。
      phase: previous?.orchestrate?.phase || (tool === 'qkv_effect' ? 'remediation' : 'diagnostic'),
      produces: producer ? defaultProduces(tool) : [],
      requires: tool === 'qkv_vm_console' ? ['HOST', 'VM_ID'] : tool === 'qkv_effect' ? ['HOST'] : [],
    },
    provenance: {
      ...(previous?.provenance || {}),
      category: producer ? 'frontend' : 'backend',
      needs_review: true,
    },
    review: { require_human_confirm: true },
  }
}

async function onSignalToolChange(tool: string): Promise<void> {
  // 检测是否需要清理语义入口画像：唯一的 qkv_case_context 信号要切换为其他信号
  const oldTool = sigTool(signalEditDraft.value)
  if (oldTool === 'qkv_case_context' && tool !== 'qkv_case_context') {
    const profile = (detailEntry.value?.signals_json as SignalsDoc | undefined)?.semantic_entry_profile
    // 检查是否是唯一的 qkv_case_context 信号
    const contextSignals = signalList.value.filter((signal) => sigTool(signal) === 'qkv_case_context')
    const isOnlyContextSignal = contextSignals.length === 1 && editingSignalIndex.value !== null
      && sigTool(signalList.value[editingSignalIndex.value]) === 'qkv_case_context'

    if (profile && isOnlyContextSignal) {
      // 弹出确认对话框，提示用户需要清理语义入口画像
      try {
        await ElMessageBox.confirm(
          '当前信号是唯一的"工单上下文"信号，切换类型后将一并移除语义入口画像（成对契约要求二者共存）。信号类型将切换为新类型。原始 KBD 正文和截图证据不受影响。',
          '确认清理语义入口画像',
          { type: 'warning', confirmButtonText: '确认切换', cancelButtonText: '取消' },
        )
        // 用户确认：
        // 1. 先切换信号类型
        signalEditDraft.value = buildSignalForTool(tool, signalEditDraft.value)
        if (tool.startsWith('qfk')) syncDraftRequires()

        // 2. 保存新的信号列表（包含切换后的信号）和空的画像
        const doc = JSON.parse(JSON.stringify(detailEntry.value.signals_json)) as SignalsDoc
        // 用切换后的新信号替换原来的 qkv_case_context 信号
        const newSignalList = signalList.value.map((signal, index) => {
          if (index === editingSignalIndex.value) {
            return cloneSignal(signalEditDraft.value)
          }
          return cloneSignal(signal)
        })
        doc.signals = newSignalList
        // 清理语义入口画像
        delete (doc as Partial<SignalsDoc>).semantic_entry_profile

        // 保存
        await persistSignalList(doc.signals, '语义入口画像已清理，信号类型已切换', [], doc)

        // 关闭编辑弹窗
        cancelEditSignal()
        return
      } catch (error) {
        // 用户取消：保持原信号类型不变
        if (error === 'cancel' || error === 'close') return
        // 其他错误：显示错误信息
        ElMessage.error(error instanceof Error ? error.message : '清理语义入口失败')
        return
      }
    } else if (profile) {
      // 有画像但不只有这一条信号（理论上不应该存在，但做防御性处理）
      const msg = '检测到语义入口画像存在，但当前信号不是唯一的上下文信号。请检查信号配置或手动删除语义入口画像。'
      ElMessage.warning(msg)
    }
  }
  signalEditDraft.value = buildSignalForTool(tool, signalEditDraft.value)
  if (tool.startsWith('qfk')) syncDraftRequires()
}

function onEffectUsageChange(value: string): void {
  if (!signalEditDraft.value.orchestrate) return
  signalEditDraft.value.orchestrate.phase = value === 'symptom_confirm' ? 'diagnostic' : 'remediation'
}

function onEffectProgressChange(enabled: boolean): void {
  const expectation = signalEditDraft.value?.acquire?.args?.expectation
  if (!expectation || typeof expectation !== 'object') return
  if (enabled) {
    expectation.progress = {
      mode: 'change_required',
      idle_after_seconds: 120,
    }
    expectation.max_recheck = Math.max(Number(expectation.max_recheck || 0), 1)
  } else {
    delete expectation.progress
  }
}

function onEffectObservationToolChange(tool: string): void {
  const expectation = signalEditDraft.value?.acquire?.args?.expectation
  if (!expectation || typeof expectation !== 'object') return
  expectation.observation = tool === 'qfk_storage'
    ? { tool, args: { command: '', command_args: [], resource_keyword: '', host: '{{HOST}}', timeout: 60 } }
    : { tool, args: { keyword: '' } }
}

function supportsQfkFormatter(tool: string): boolean {
  return qfkTools.has(tool)
}

function supportsQfkSafePipeline(tool: string): boolean {
  return qfkTools.has(tool)
}

function qfkFormatterValue(args: Record<string, any>): string {
  const formatter = typeof args.formatter === 'string' ? args.formatter : ''
  return qfkFormatterOptions.some((option) => option.value === formatter) ? formatter : ''
}

function toggleQfkFormatter(args: Record<string, any>, formatter: string): void {
  if (qfkFormatterValue(args) === formatter) {
    delete args.formatter
    return
  }
  args.formatter = formatter
}

function qfkCommandText(signal: SignalV2): string {
  const args = sigArgs(signal)
  return sigTool(signal) === 'qfk_system'
    ? qfkSystemCommandText(args)
    : String(args.command || '')
}

function qfkCommandHasPipeline(signal: SignalV2): boolean {
  // qfk_var 的 free shell 命令允许管道/重定向（核心特性），不受 QFK 安全转换门禁约束。
  if (sigTool(signal) === 'qfk_var') return false
  return qfkCommandText(signal).includes('|')
}

function qfkSystemCommandText(args: Record<string, any>): string {
  return [args.command, ...(Array.isArray(args.command_args) ? args.command_args : [])]
    .filter((item) => typeof item === 'string' && item.trim())
    .join(' ')
}

function setQfkSystemCommandText(args: Record<string, any>, value: string) {
  // 后端在保存时用 shlex 做权威分词；这里保留完整编辑文本，避免前端猜测引号语义。
  args.command = value
  args.command_args = []
  syncDraftRequires()
}

function qfkSystemCommandPreview(args: Record<string, any>): string {
  const timeoutRaw = Number(args.timeout || 60)
  const timeout = Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? timeoutRaw : 60
  const cluster = args.cluster ? ' --cluster' : ''
  const formatterValue = typeof args.formatter === 'string' ? args.formatter.trim() : ''
  const formatter = formatterValue ? ` --formatter ${formatterValue}` : ''
  const containerValue = typeof args.container === 'string' ? args.container.trim() : ''
  const container = containerValue && containerValue !== 'host'
    ? ` --container ${containerValue}`
    : ''
  return `acli${cluster} --timeout ${timeout}${formatter}${container} system ${qfkSystemCommandText(args) || '<命令>'}`
}

function commandPreviewKey(signal: SignalV2, index: number): string {
  return signalStableId(signal, index)
}

function hasCommandPreview(signal: SignalV2, index: number): boolean {
  return Boolean(expandedCommandPreviews.value[commandPreviewKey(signal, index)])
}

async function loadCommandPreview(signal: SignalV2, index: number, force = false): Promise<void> {
  const key = commandPreviewKey(signal, index)
  expandedCommandPreviews.value = { ...expandedCommandPreviews.value, [key]: true }
  if (!force && (commandPreviews.value[key] || commandPreviewErrors.value[key])) return

  commandPreviewLoading.value = { ...commandPreviewLoading.value, [key]: true }
  commandPreviewErrors.value = { ...commandPreviewErrors.value, [key]: undefined }
  try {
    const resp = await fetch('/api/v1/kbd/command-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({ signal }),
    })
    const body = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      throw new Error(typeof body?.detail === 'string' ? body.detail : `HTTP ${resp.status}`)
    }
    commandPreviews.value = { ...commandPreviews.value, [key]: body as CommandPreview }
  } catch (error) {
    commandPreviewErrors.value = {
      ...commandPreviewErrors.value,
      [key]: error instanceof Error ? error.message : '命令编译预览失败',
    }
  } finally {
    commandPreviewLoading.value = { ...commandPreviewLoading.value, [key]: false }
  }
}

function toggleCommandPreview(signal: SignalV2, index: number): void {
  const key = commandPreviewKey(signal, index)
  if (expandedCommandPreviews.value[key]) {
    expandedCommandPreviews.value = { ...expandedCommandPreviews.value, [key]: false }
    return
  }
  void loadCommandPreview(signal, index)
}

async function copyCommandPreview(signal: SignalV2, index: number): Promise<void> {
  const preview = commandPreviews.value[commandPreviewKey(signal, index)]
  if (!preview?.command) return
  try {
    await navigator.clipboard.writeText(preview.command)
    ElMessage.success('完整命令已复制；请在已授权的 HCI 终端中人工核查')
  } catch {
    ElMessage.error('复制失败，请手动选择命令文本')
  }
}

function clearStagedSignalEdits() {
  stagedSignalEdits.value = {}
}

function discardStagedSignalEdit(signalId: string) {
  if (!Object.prototype.hasOwnProperty.call(stagedSignalEdits.value, signalId)) return
  const next = { ...stagedSignalEdits.value }
  delete next[signalId]
  stagedSignalEdits.value = next
}

const stagedSignalEditCount = computed(() => Object.keys(stagedSignalEdits.value).length)

function hasStagedSignalEdit(signal: SignalV2, index: number): boolean {
  return Object.prototype.hasOwnProperty.call(stagedSignalEdits.value, signalStableId(signal, index))
}

const signalList = computed<SignalV2[]>(() => {
  const source = (detailEntry.value?.signals_json as SignalsDoc | undefined)?.signals || []
  return source.map((signal, index) => stagedSignalEdits.value[signalStableId(signal, index)] || signal)
})
const signalGenerationMetadata = computed<Record<string, any>>(
  () => (detailEntry.value?.signals_json as SignalsDoc | undefined)?.generation_metadata || {},
)
const expertSignalEditSummary = computed(
  () => revisionState.value?.expert_signal_edit_summary,
)
const rejectedSignalCandidates = computed(
  () => (detailEntry.value?.signals_json as SignalsDoc | undefined)?.rejected_candidates || [],
)
const rejectedCandidateMeta = {
  write_signal: {
    label: '变更动作',
    tagType: 'danger',
    guidance: '必须审核：该候选包含真实写操作，不能直接作为 KBD Signal 执行。',
  },
  not_exists: {
    label: '命令未实现',
    tagType: 'warning',
    guidance: '需要关注：请确认命令真实存在但 catalog 尚未补充，还是模型映射错误。',
  },
  run_failed: {
    label: '验证/执行失败',
    tagType: 'danger',
    guidance: '必须重点处理：catalog 已登记也不代表可运行，请依据具体失败原因修正。',
  },
} as const

function rejectedCandidatePresentation(reasonCode?: string) {
  return rejectedCandidateMeta[reasonCode as keyof typeof rejectedCandidateMeta] || {
    label: '历史拒绝候选',
    tagType: 'info' as const,
    guidance: '历史快照没有稳定分类码，请结合原始候选与拒绝原因复核。',
  }
}
const producerSignals = computed(() =>
  signalList.value.map((s, i) => ({ sig: s, origIdx: i })).filter((x) => !isBackendSig(x.sig)),
)
const consumerSignals = computed(() =>
  signalList.value.map((s, i) => ({ sig: s, origIdx: i })).filter((x) => isBackendSig(x.sig)),
)
const shouldSignalCount = computed(() => signalList.value.filter((signal) => signal.role === 'should').length)
const minimumShouldCount = computed<number>({
  get: () => Number((detailEntry.value?.signals_json as SignalsDoc | undefined)?.verification_contract?.evidence_policy?.minimum_should || 0),
  set: (value: number) => {
    if (!detailEntry.value?.signals_json) return
    const doc = detailEntry.value.signals_json as SignalsDoc
    doc.verification_contract ||= { schema_version: 1, evidence_policy: {} }
    doc.verification_contract.evidence_policy ||= {}
    doc.verification_contract.evidence_policy.minimum_should = Math.min(
      Math.max(0, Number(value) || 0),
      shouldSignalCount.value,
    )
  },
})

async function saveMinimumShouldRule() {
  signalSaveLoading.value = true
  try {
    await persistSignalList(signalList.value.map(cloneSignal), '增强证据规则已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? `保存失败：${error.message}` : '保存失败，请重试')
  } finally {
    signalSaveLoading.value = false
  }
}

// ── QKV 生产者关键字 × 分类基线 辅助（实例/注释/软校验）───────────────────────
// 分类基线（category_baseline.yaml, 198 类）按标签语义分两性：
//   · 任务失败型故障：有任务记录走 qkv_task；纯弹框走 qkv_dialog（当前主控日志定位 END/REQUEST_ID）
//   · 告警型故障    ：标签以「告警」结尾               → acli alert get -k（qkv_alert）
// keyword 是 acli <type> get -k 的检索词，须与本案例所属分类基线标签语义一致，否则查不到记录、信号恒为假。
function qkvNatureLabel(tool: string): string {
  if (tool === 'qkv_alert') return '（告警型故障 · 分类基线）'
  if (tool === 'qkv_task' || tool === 'qkv_dialog') return '（任务失败型故障 · 分类基线）'
  if (tool === 'qkv_vm_console') return '（条件型实时视觉生产者 · Guest 内部现象）'
  if (tool === 'qkv_effect') return '（条件型效果验证生产者 · 动作成功 ≠ 效果达成）'
  if (tool === 'qkv_case_context') return '（受限工单上下文 · 不执行命令、不推断目标）'
  return ''
}
function effectExpectationSummary(expectation: any): string {
  if (!expectation || typeof expectation !== 'object') return '—'
  const obsTool = expectation?.observation?.tool || '?'
  const matcherType = expectation?.matcher?.type || '?'
  const expected = expectation?.matcher?.expected === false ? '应消失' : '应出现'
  const window = `${expectation?.settle_seconds ?? 120}s 稳定 / ${expectation?.window_seconds ?? 900}s 窗口 / ${expectation?.max_recheck ?? 2} 次复核`
  return `${obsTool} 观测 · ${matcherType} 判定（${expected}） · ${window}`
}
function qkvKeywordPlaceholder(tool: string): string {
  if (tool === 'qkv_alert') return '告警型关键字，如 虚拟机CPU或内存占用过高告警、序列号过期告警'
  if (tool === 'qkv_task') return '任务失败型关键字，如 虚拟机开机失败、虚拟机快照失败'
  if (tool === 'qkv_dialog') return '任务失败型弹框关键字，如 虚拟机创建失败、磁盘替换失败'
  return '关键字，取自分类基线，如 虚拟机开机失败 / …告警'
}
// 软校验：生产者类型 ↔ 关键字性质 是否疑似不匹配（仅报强信号，避免误报）
function qkvKeywordMismatch(sig: SignalV2): boolean {
  const tool = sigTool(sig)
  const kw = String(sigArgs(sig).keyword || '')
  if (!kw) return false
  const hasAlert = kw.includes('告警')
  const hasFailVerb = /(失败|卡住|不达预期)/.test(kw)
  // 任务型工具却用了告警标签 → 应改 qkv_alert
  if ((tool === 'qkv_task' || tool === 'qkv_dialog') && hasAlert && !hasFailVerb) return true
  // 告警型工具却用了任务失败标签 → 应改 qkv_task/qkv_dialog
  if (tool === 'qkv_alert' && hasFailVerb && !hasAlert) return true
  return false
}

const editingSignalIndex = ref<number | null>(null)
const signalEditDraft = ref<SignalV2>({
  acquire: { tool: '', args: {} },
  match: { type: 'keyword', pattern: '', mode: 'or', expected: true },
  orchestrate: {},
})
const signalEditMode = ref<'form' | 'json'>('form')
const signalJsonDraft = ref('')
const signalJsonError = ref<string | null>(null)
const signalSaveLoading = ref(false)
const pipelineConvertLoading = ref(false)
const signalDryRunVisible = ref(false)
const signalDryRunSignal = ref<SignalV2 | null>(null)
const signalDryRunIndex = ref<number | null>(null)
const signalDryRunProcessingIndex = ref<number | null>(null)

function openSignalDryRun(signal: SignalV2, index: number, processingIndex: number | null = null): void {
  // 上下文信号没有采集输出，试运行应验证画像路由，不进入 QKV 变量处理。
  if (sigTool(signal) === 'qkv_case_context') {
    signalDryRunVisible.value = false
    openSemanticProfileEditor(true)
    return
  }
  signalDryRunSignal.value = cloneSignal(signal)
  signalDryRunIndex.value = index
  signalDryRunProcessingIndex.value = processingIndex
  signalDryRunVisible.value = true
}

function handleVerificationAssetSaved(result: Record<string, unknown>): void {
  const snapshot = (result.snapshot || result.bundle || result.data || {}) as Record<string, unknown>
  const digest = String(snapshot.package_snapshot_digest || result.package_snapshot_digest || '')
  if (digest && detailEntry.value) {
    detailEntry.value.working_snapshot_digest = digest
  }
}

function onSignalEditModeChange(mode: string | number | boolean | undefined) {
  const targetMode = mode === 'json' ? 'json' : 'form'
  signalEditMode.value = targetMode
  if (targetMode === 'json') {
    if (isBackendSig(signalEditDraft.value)) syncDraftRequires()
    signalJsonDraft.value = JSON.stringify(signalEditDraft.value, null, 2)
    signalJsonError.value = null
  } else {
    tryApplySignalJson(false)
  }
}

function tryApplySignalJson(showErrorToast = true): boolean {
  const raw = signalJsonDraft.value.trim()
  if (!raw) {
    signalJsonError.value = 'JSON 内容不能为空'
    if (showErrorToast) ElMessage.error('JSON 内容不能为空')
    return false
  }
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('根节点必须是 JSON 对象')
    }
    if (!parsed.acquire || typeof parsed.acquire !== 'object' || !parsed.acquire.tool) {
      throw new Error('缺少必需的 acquire.tool 字段')
    }
    parsed.acquire.args = parsed.acquire.args || {}
    parsed.orchestrate = parsed.orchestrate || {}
    signalEditDraft.value = parsed
    signalJsonError.value = null
    return true
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'JSON 格式非法'
    signalJsonError.value = `JSON 解析错误: ${msg}`
    if (showErrorToast) ElMessage.error(`JSON 解析错误: ${msg}`)
    return false
  }
}

function formatSignalJson() {
  try {
    const parsed = JSON.parse(signalJsonDraft.value)
    signalJsonDraft.value = JSON.stringify(parsed, null, 2)
    signalJsonError.value = null
    ElMessage.success('JSON 格式化完成')
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'JSON 语法错误'
    signalJsonError.value = `格式化失败: ${msg}`
    ElMessage.error(`格式化失败: ${msg}`)
  }
}

function resetSignalJson() {
  signalJsonDraft.value = JSON.stringify(signalEditDraft.value, null, 2)
  signalJsonError.value = null
  ElMessage.info('已重置为当前表单草稿')
}

function stageCurrentSignalEdit() {
  if (editingSignalIndex.value === null) return
  const signalId = signalStableId(signalEditDraft.value, editingSignalIndex.value)
  stagedSignalEdits.value = {
    ...stagedSignalEdits.value,
    [signalId]: cloneSignal(signalEditDraft.value),
  }
}

function deriveSignalRequires(sig: SignalV2): string[] {
  const found = new Set<string>()
  const collect = (value: any) => {
    if (typeof value === 'string') {
      for (const match of value.matchAll(/\{\{([A-Z][A-Z0-9_]*(?:\.[A-Z0-9_]+)*)\}\}/g)) found.add(match[1])
    } else if (Array.isArray(value)) {
      value.forEach(collect)
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(collect)
    }
  }
  collect(sig.acquire?.args || {})
  // 数值 Matcher 的阈值可以引用变量，必须纳入自动生成的输入变量契约。
  collect(sig.match || {})
  for (const produce of sig.orchestrate?.produces || []) collect(produce?.extract || {})
  const local = new Set<string>()
  for (const produce of sig.orchestrate?.produces || []) {
    // 后处理发生在 alias 写入跨信号变量池之前，本地只能读取标准 name。
    const value = String((produce as any)?.name || '').trim().toUpperCase()
    if (value) local.add(value)
  }
  for (const processing of sig.orchestrate?.output_processing || []) {
    collect(processing?.input)
    const target = String((processing as any)?.name || (processing as any)?.target_variable || '').trim().toUpperCase()
    if (processing?.mode === 'derive' && target) local.add(target)
  }
  return [...found].filter((name) => !local.has(name.split('.')[0].toUpperCase())).sort()
}

function syncDraftRequires() {
  signalEditDraft.value.orchestrate = signalEditDraft.value.orchestrate || {}
  signalEditDraft.value.orchestrate.requires = deriveSignalRequires(signalEditDraft.value)
}

async function convertDraftPipeline() {
  const draft = signalEditDraft.value
  const command = qfkCommandText(draft)
  if (!command.includes('|')) return
  const outputMode = qfkOutputMode(draft)
  pipelineConvertLoading.value = true
  try {
    const resp = await fetch('/api/v1/kbd/tools/convert-safe-pipeline', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({ command }),
    })
    const body = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(body?.detail || `HTTP ${resp.status}`)
    const produces = (draft.orchestrate?.produces || []).filter((item: any) => item?.name)
    if (outputMode === 'produces' && produces.length !== 1) {
      throw new Error('安全转换到“产出变量”时，请先只保留一个目标变量；平台不会猜测应写入哪个变量')
    }
    const convertedExtract: Record<string, any> = JSON.parse(JSON.stringify(body.extract || {}))
    const columnKeys = Array.isArray(convertedExtract.columns) ? convertedExtract.columns.map((column: any) => String(column.key || '')).filter(Boolean) : []
    const scalarProduce = outputMode === 'produces' && !['object', 'array<object>'].includes(String(produces[0]?.type || 'string'))
    if (columnKeys.length > 1 && (outputMode === 'keyword' || scalarProduce)) {
      const { value } = await ElMessageBox.prompt(
        `安全转换识别出多列：${columnKeys.join('、')}。请选择唯一主值列，匹配模式或标量变量只会消费该列。`,
        '选择主值列',
        {
          inputValue: columnKeys[0],
          inputPlaceholder: columnKeys.join(' / '),
          inputValidator: (value) => columnKeys.includes(String(value || '').trim()) || `请输入以下列名之一：${columnKeys.join('、')}`,
          confirmButtonText: '继续预览', cancelButtonText: '取消',
        },
      )
      convertedExtract.value_key = value.trim()
    }
    const converted = cloneSignal(draft)
    if (outputMode === 'produces') {
      converted.orchestrate.produces.find((item: any) => item?.name)!.extract = convertedExtract
    } else {
      converted.match.extract = convertedExtract
    }
    converted.acquire.args.command = body.command
    const target = outputMode === 'produces' ? `变量 ${produces[0].name}` : '匹配模式'
    const preview = JSON.stringify({ command: body.command, extract: convertedExtract, conversion_id: body.conversion_id }, null, 2)
    await ElMessageBox.confirm(`将应用安全转换到${target}。\n\n${preview}`, '预览安全转换', {
      confirmButtonText: '确认应用', cancelButtonText: '取消', type: 'warning', distinguishCancelAndClose: true,
    })
    signalEditDraft.value = converted
    syncDraftRequires()
    const removed = Array.isArray(body.removed_segments) && body.removed_segments.length
      ? `；已移除：${body.removed_segments.join('、')}` : ''
    ElMessage.success(`已安全转换到“${target}”的第一步取值${removed}；转换编号：${body.conversion_id || '—'}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '管道转换失败，请人工复核')
  } finally {
    pipelineConvertLoading.value = false
  }
}

function startEditSignal(origIdx: number) {
  if (editingSignalIndex.value !== null && editingSignalIndex.value !== origIdx) {
    stageCurrentSignalEdit()
    ElMessage.info('已暂存当前信号的未保存修改，请继续修复其他信号后统一保存')
  }
  const sig = signalList.value[origIdx]
  if (!sig) return
  editingSignalIndex.value = origIdx
  signalEditMode.value = 'form'
  signalJsonDraft.value = ''
  signalJsonError.value = null
  const draft = normalizeOptionalMatcherNulls(sig)
  // 确保嵌套对象存在，便于 v-model 直接绑定 v2 字段路径
  draft.acquire = draft.acquire || { tool: '', args: {} }
  draft.acquire.args = draft.acquire.args || {}
  // 后端会把历史 container=host 归一为省略字段；进入编辑态时恢复为可见的
  // host 选项，避免空白占位与“无法取消已选容器”的歧义。
  if (sigTool(draft) === 'qfk_system') draft.acquire.args.container ??= 'host'
  if (sigTool(draft) === 'qfk_service') {
    draft.acquire.args.service ??= draft.acquire.args.resource_keyword
    draft.acquire.args.action ??= draft.acquire.args.command || 'status'
    delete draft.acquire.args.resource_keyword
    delete draft.acquire.args.command
  }
  // 所有 QKV 都是变量生产者，必须保持 match=null。旧逻辑在进入编辑态时补 keyword
  // matcher，会导致专家只改关键字也无法通过保存契约。
  if (!isBackendSig(draft)) {
    draft.match = null
    if (sigTool(draft) === 'qkv_dialog') {
      draft.acquire.args.paths ??= ['/sf/log/today', '/sf/log/today/vt']
      draft.acquire.args.context_lines ??= 2
      draft.orchestrate = draft.orchestrate || {}
      if (!Array.isArray(draft.orchestrate.produces) || draft.orchestrate.produces.length === 0) {
        draft.orchestrate.produces = [
          { name: 'END', path: 'end' },
          { name: 'REQUEST_ID', path: 'request_id' },
          { name: 'HOST', path: 'host' },
        ]
      }
    }
  }
  draft.orchestrate = draft.orchestrate || {}
  signalEditDraft.value = draft
  if (isBackendSig(draft)) syncDraftRequires()
}

function qfkOutputMode(sig: SignalV2): 'keyword' | 'produces' {
  const produces = sigOrch(sig).produces || []
  // 编辑态刚切到“产出变量”时会先创建一条 name 为空的草稿并把 match 置空。
  // 模式必须由结构状态判断，不能由尚未填写的变量名判断，否则会误切回 keyword
  // 并访问 null match，触发 Vue 运行时异常和全屏遮罩残留。
  return sig.match === null || (Array.isArray(produces) && produces.length > 0) ? 'produces' : 'keyword'
}

function setQfkOutputMode(mode: 'keyword' | 'produces') {
  const draft = signalEditDraft.value
  draft.orchestrate = draft.orchestrate || {}
  if (mode === 'produces') {
    // 输出采集不做匹配判定，命令成功后把 stdout/JSON 路径结果写入变量池。
    draft.match = null
    if (!Array.isArray(draft.orchestrate.produces) || draft.orchestrate.produces.length === 0) {
      draft.orchestrate.produces = [{
        name: '',
        type: 'string',
        extract: {
          type: 'text', rows: { mode: 'all' }, cardinality: 'exactly_one', source: 'stdout', value_mode: 'string',
        },
      }]
    }
    return
  }
  // 匹配模式不应残留输出变量，否则服务端会拒绝二义信号。
  draft.orchestrate.produces = []
  draft.match = { type: 'keyword', pattern: '', mode: 'or', expected: true }
}

function setQfkMatch(match: Record<string, any> | null): void {
  signalEditDraft.value.match = match
}

function setQfkProduces(produces: Array<Record<string, any>>): void {
  signalEditDraft.value.orchestrate = signalEditDraft.value.orchestrate || {}
  signalEditDraft.value.orchestrate.produces = produces
}

// qfk_var 专属：【产出变量】输入框与 produces[0].name 双向绑定（var 默认必产出单变量）。
const varProduceName = computed({
  get: () => String(signalEditDraft.value.orchestrate?.produces?.[0]?.name || ''),
  set: (value: string) => {
    const draft = signalEditDraft.value
    draft.orchestrate = draft.orchestrate || {}
    if (!Array.isArray(draft.orchestrate.produces) || draft.orchestrate.produces.length === 0) {
      draft.orchestrate.produces = [{
        name: '',
        type: 'string',
        extract: { type: 'text', rows: { mode: 'all' }, cardinality: 'exactly_one', source: 'stdout', value_mode: 'string' },
      }]
    }
    draft.orchestrate.produces[0] = { ...draft.orchestrate.produces[0], name: value }
  },
})

function cancelEditSignal() {
  const editingSignalId = String(signalEditDraft.value.id || '')
  if (editingSignalId && localSignalIds.value.has(editingSignalId) && detailEntry.value?.signals_json) {
    detailEntry.value.signals_json.signals = detailEntry.value.signals_json.signals.filter(
      (signal) => String(signal.id) !== editingSignalId,
    )
    unmarkLocalSignal(editingSignalId)
  }
  if (editingSignalIndex.value !== null && signalEditDraft.value.id) {
    discardStagedSignalEdit(String(signalEditDraft.value.id))
  }
  editingSignalIndex.value = null
  signalEditMode.value = 'form'
  signalJsonDraft.value = ''
  signalJsonError.value = null
  signalEditDraft.value = {
    acquire: { tool: '', args: {} },
    match: { type: 'keyword', pattern: '', mode: 'or', expected: true },
    orchestrate: {},
  }
}

async function persistSignalList(
  list: SignalV2[],
  successMessage: string,
  changeAnnotations: ChangeAnnotation[] = [],
  documentOverride?: SignalsDoc,
): Promise<boolean> {
  if (!detailEntry.value) return false
  const currentDoc = documentOverride || (detailEntry.value.signals_json || {}) as SignalsDoc
  const payload = reconcileSignalContract(
    { ...currentDoc, schema_version: 2 },
    list.map(normalizeOptionalMatcherNulls),
  )
  const resp = await fetch(kbdEditEndpoint(detailEntry.value), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeader },
    body: JSON.stringify({
      signals_json: payload,
      change_annotations: changeAnnotations,
      lock_version: detailEntry.value.lock_version,
    }),
  })
  const responseBody = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    throw buildSignalRequestError(responseBody, resp.status, resp.headers)
  }
  applyMaintenanceResponse(detailEntry.value, responseBody)
  const newDoc: SignalsDoc = responseBody?.payload?.signals_json || responseBody?.signals_json || payload
  detailEntry.value.signals_json = newDoc
  detailEntry.value.lock_version = responseBody?.lock_version ?? detailEntry.value.lock_version
  const entryIndex = entries.value.findIndex((entry) => entry.id === detailEntry.value!.id)
  if (entryIndex !== -1) entries.value[entryIndex].signals_json = newDoc
  clearStagedSignalEdits()
  clearLocalSignals()
  try {
    await refreshOpenedDetail()
  } catch {
    // Signal 已保存成功时，详情刷新失败不能反报“保存失败”；保留当前非绿色状态，
    // 直到用户重新加载并取得后端派生的审核事实。
    ElMessage.warning('保存成功，但复核标签刷新失败，请重新加载详情')
  }
  ElMessage.success(successMessage)
  return true
}

function addSignal(tool: string) {
  if (!detailEntry.value) return
  const doc = (detailEntry.value.signals_json || { schema_version: 2, signals: [] }) as SignalsDoc
  const signal = buildSignalForTool(tool)
  doc.signals = [...(doc.signals || []), signal]
  detailEntry.value.signals_json = doc
  markLocalSignal(String(signal.id))
  startEditSignal(doc.signals.length - 1)
  ElMessage.info('请补全新信号的必填项后保存')
}

const deletingSignalIndex = ref<number | null>(null)
const deleteSignalReason = ref<string>('redundant_signal')
const deleteSignalNote = ref<string>('')
const deleteSignalDialogVisible = ref(false)

// ============ 关键信号 JSON 导入/导出（2026-08-17） ============
// 导入为“仅追加”语义：不覆盖/删除现有信号，ID 冲突自动重新生成，
// 导入信号统一打 provenance.needs_review，交由 Signal Review 复核。
const importSignalsDialogVisible = ref(false)
const importSignalsText = ref('')
const importSignalsFileName = ref('')
const importSignalsErrors = ref<string[]>([])
const importSignalsPreview = ref<ImportParseSuccess | null>(null)
const importSignalsRegenCount = ref(0)
const importSignalsReason = ref<string>('missing_signal')
const importSignalsNote = ref('')

// 文本变化即作废预览，避免“预览旧内容、提交新内容”的不一致
watch(importSignalsText, () => {
  importSignalsPreview.value = null
  importSignalsErrors.value = []
})

function currentSignalIds(): Set<string> {
  return new Set(signalList.value.map((item) => String(item.id ?? '')).filter(Boolean))
}

function openImportSignalsDialog() {
  importSignalsText.value = ''
  importSignalsFileName.value = ''
  importSignalsErrors.value = []
  importSignalsPreview.value = null
  importSignalsRegenCount.value = 0
  importSignalsReason.value = 'missing_signal'
  importSignalsNote.value = ''
  importSignalsDialogVisible.value = true
}

function handleImportFileChange(uploadFile: UploadFile) {
  const raw = uploadFile?.raw
  if (!raw) return
  const reader = new FileReader()
  reader.onload = () => {
    importSignalsText.value = String(reader.result ?? '')
    importSignalsFileName.value = uploadFile.name || ''
    runImportParse()
  }
  reader.onerror = () => {
    ElMessage.error({ message: '文件读取失败，请手动粘贴 JSON 内容', duration: 0, showClose: true })
  }
  reader.readAsText(raw)
}

function runImportParse(): boolean {
  importSignalsErrors.value = []
  const result = parseImportedSignalsJson(importSignalsText.value)
  if (result.ok === false) {
    importSignalsPreview.value = null
    importSignalsRegenCount.value = 0
    importSignalsErrors.value = [result.error]
    return false
  }
  importSignalsPreview.value = result
  importSignalsRegenCount.value = countImportIdRegenerations(result.signals, currentSignalIds())
  return true
}

async function submitImportSignals() {
  if (!detailEntry.value) return
  // 提交前重新解析：文本可能在预览后被修改
  if (!runImportParse()) return
  const preview = importSignalsPreview.value
  if (!preview) return
  signalSaveLoading.value = true
  try {
    // 基线与复制/移动一致：signalList 已含暂存编辑与本地草稿，会一并提交
    const base = signalList.value.map(cloneSignal)
    const { signals: imported } = assignImportedSignalIds(
      preview.signals.map(cloneSignal),
      currentSignalIds(),
      createSignalId,
    )
    const annotations = buildImportAnnotations(imported, importSignalsReason.value, importSignalsNote.value)
    await persistSignalList([...base, ...imported], `已导入 ${imported.length} 条关键信号`, annotations)
    importSignalsDialogVisible.value = false
  } catch (error) {
    // 422/409 时弹窗不关、文本保留，供修改后重试；422 文案较长需细读，常驻提示
    await focusSignalRequestError(error)
    const message = error instanceof Error ? error.message : '导入失败，请重试'
    importSignalsErrors.value = [...importSignalsErrors.value, message]
    ElMessage.error({ message: `导入失败：${message}`, duration: 0, showClose: true })
  } finally {
    signalSaveLoading.value = false
  }
}

async function copySignalJson(signal: SignalV2) {
  // 只读操作，不受 canEditCurrent 限制；导出剥离 provenance/review 审核态字段
  const text = serializeSignalForExport(signal)
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('信号 JSON 已复制，可粘贴到其他 KBD 或文档')
  } catch {
    // clipboard 不可用（非 secure context/权限拒绝）时降级为 execCommand
    const helper = document.createElement('textarea')
    helper.value = text
    helper.style.position = 'fixed'
    helper.style.opacity = '0'
    document.body.appendChild(helper)
    helper.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(helper)
    if (copied) ElMessage.success('信号 JSON 已复制，可粘贴到其他 KBD 或文档')
    else ElMessage.error({ message: '复制失败，请在信号编辑中手动复制 JSON 内容', duration: 0, showClose: true })
  }
}

function deleteSignal(index: number) {
  if (!detailEntry.value) return
  const signal = signalList.value[index]
  const role = sigRoleLabel(signal)
  const policy = ((detailEntry.value.signals_json as SignalsDoc | undefined)?.verification_contract?.evidence_policy || {})
  const isLastMust = signal.role === 'must' && (policy.must || []).length <= 1
  const thresholdWillChange = signal.role === 'should'
    && Number(policy.minimum_should || 0) > Math.max(0, (policy.should || []).length - 1)
  const impact = [
    `“${role}”将从 Agent 的验证规则中同步移除。`,
    signalList.value.length === 1
      ? '删除最后一条信号后，可发布为仅案例推荐；按标题和问题描述检索，不自动确认根因。'
      : isLastMust ? '保留自动诊断信号时，发布前必须把至少一条可执行信号设为“必要证据”。' : '',
    thresholdWillChange ? '增强证据门槛会自动收敛，避免要求已删除的信号。' : '',
    '原始 KBD 正文和截图证据不会删除。',
  ].filter(Boolean).join('\n\n')
  deletingSignalIndex.value = index
  deleteSignalReason.value = 'redundant_signal'
  deleteSignalNote.value = ''
  deleteSignalDialogVisible.value = true
  ElMessage.info(impact)
}

async function submitDeleteSignal() {
  if (!detailEntry.value || deletingSignalIndex.value === null) return
  const index = deletingSignalIndex.value
  const signal = signalList.value[index]
  if (!signal || !deleteSignalReason.value) {
    ElMessage.warning('请选择删除原因')
    return
  }
  signalSaveLoading.value = true
  try {
    const signalId = signalStableId(signal, index)
    const currentDoc = detailEntry.value.signals_json as SignalsDoc
    const annotation = {
      signal_id: signalId,
      reason_code: deleteSignalReason.value,
      ...(deleteSignalNote.value.trim() ? { note: deleteSignalNote.value.trim() } : {}),
    }

    // “恢复并编辑”或“新增”尚未写入权威工作稿；删除它只是撤销本地草稿，
    // 不应把其他未完成编辑捆绑成一次全量 PATCH。
    if (localSignalIds.value.has(signalId)) {
      currentDoc.signals = (currentDoc.signals || []).filter((item) => String(item.id) !== signalId)
      discardStagedSignalEdit(signalId)
      unmarkLocalSignal(signalId)
      ElMessage.success('未保存的关键信号草稿已移除')
    } else {
      const localSignals = (currentDoc.signals || [])
        .filter((item) => localSignalIds.value.has(String(item.id)))
        .map(cloneSignal)
      const retainedStaged = { ...stagedSignalEdits.value }
      delete retainedStaged[signalId]

      const resp = await fetch(kbdEditEndpoint(detailEntry.value), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({
          delete_signal_id: signalId,
          change_annotations: [annotation],
          lock_version: detailEntry.value.lock_version,
        }),
      })
      const responseBody = await resp.json().catch(() => ({}))
      if (!resp.ok) {
        throw buildSignalRequestError(responseBody, resp.status, resp.headers)
      }

      const serverDoc = (responseBody?.payload?.signals_json || responseBody?.signals_json) as SignalsDoc
      if (!serverDoc) throw new Error('服务端未返回删除后的关键信号工作稿')
      applyMaintenanceResponse(detailEntry.value, responseBody)
      detailEntry.value.lock_version = responseBody?.lock_version ?? detailEntry.value.lock_version
      const combinedDoc = JSON.parse(JSON.stringify(serverDoc)) as SignalsDoc
      const serverIds = new Set((combinedDoc.signals || []).map((item) => String(item.id)))
      combinedDoc.signals = [
        ...(combinedDoc.signals || []),
        ...localSignals.filter((item) => !serverIds.has(String(item.id))),
      ]
      detailEntry.value.signals_json = combinedDoc
      stagedSignalEdits.value = retainedStaged

      const entryIndex = entries.value.findIndex((entry) => entry.id === detailEntry.value!.id)
      if (entryIndex !== -1) entries.value[entryIndex].signals_json = serverDoc
      void fetchRevisionState(detailEntry.value.id)
      await reviewCurrentSignals({ silent: true })
      ElMessage.success('关键信号已删除')
    }
    editingSignalIndex.value = null
    deleteSignalDialogVisible.value = false
    deletingSignalIndex.value = null
  } catch (error) {
    await focusSignalRequestError(error)
    ElMessage.error(error instanceof Error ? `删除失败：${error.message}` : '删除失败，请重试')
  } finally {
    signalSaveLoading.value = false
  }
}

async function duplicateSignal(index: number) {
  const source = signalList.value[index]
  if (!source) return
  const duplicate = cloneSignal(source)
  duplicate.id = createSignalId()
  duplicate.provenance = { ...(duplicate.provenance || {}), needs_review: true }
  const list = signalList.value.map(cloneSignal)
  list.splice(index + 1, 0, duplicate)
  signalSaveLoading.value = true
  try {
    await persistSignalList(list, '已复制关键信号')
  } catch (error) {
    await focusSignalRequestError(error)
    ElMessage.error(error instanceof Error ? `复制失败：${error.message}` : '复制失败，请重试')
  } finally {
    signalSaveLoading.value = false
  }
}

async function moveSignal(index: number, direction: -1 | 1) {
  const target = index + direction
  if (target < 0 || target >= signalList.value.length) return
  const list = signalList.value.map(cloneSignal)
  ;[list[index], list[target]] = [list[target], list[index]]
  signalSaveLoading.value = true
  try {
    await persistSignalList(list, '关键信号顺序已更新')
  } catch (error) {
    await focusSignalRequestError(error)
    ElMessage.error(error instanceof Error ? `排序失败：${error.message}` : '排序失败，请重试')
  } finally {
    signalSaveLoading.value = false
  }
}

function restoreRejectedCandidate(candidate: unknown) {
  if (!candidate || typeof candidate !== 'object' || !('acquire' in candidate)) {
    ElMessage.error('该候选不是可编辑的 Signal 结构，无法直接恢复')
    return
  }
  if (!detailEntry.value) return
  // 拒绝候选是审计快照，恢复时必须先复制，不能在编辑过程中修改原始候选。
  const restored = normalizeOptionalMatcherNulls(cloneSignal(candidate as SignalV2))
  restored.id = createSignalId()
  // ``provenance`` 是受 Schema 约束的来源事实，不能写入仅供前端标记的
  // ``expert_restored``。本次专家修改已经由 Expert Revision/review metadata 审计。
  restored.provenance = { ...(restored.provenance || {}), needs_review: true }
  const doc = detailEntry.value.signals_json as SignalsDoc
  doc.signals = [...(doc.signals || []), restored]
  markLocalSignal(String(restored.id))
  startEditSignal(doc.signals.length - 1)
  ElMessage.info('候选已恢复为编辑草稿，请复核并保存')
}

async function saveSignalEdit() {
  if (editingSignalIndex.value === null || !detailEntry.value) return
  if (signalEditMode.value === 'json') {
    if (!tryApplySignalJson(true)) return
  }
  if (isBackendSig(signalEditDraft.value)) {
    const isVarSignal = sigTool(signalEditDraft.value) === 'qfk_var'
    const produces = signalEditDraft.value.orchestrate?.produces || []
    const hasProduces = produces.some((item: any) => String(item?.name || '').trim())
    const hasMatch = Boolean(signalEditDraft.value.match)
    if (isVarSignal) {
      // qfk_var：产出变量必需，匹配判定可选、允许与产出共存（豁免二选一门禁）。
      if (!hasProduces) {
        ElMessage.error('qfk_var 必须配置产出变量：请在「产出变量」输入框填写大写变量名')
        return
      }
      if (!String(signalEditDraft.value.acquire?.args?.command || '').trim()) {
        ElMessage.error('qfk_var 必须填写执行命令（完整 shell 命令，可含管道/重定向）')
        return
      }
    } else if (hasProduces === hasMatch) {
      ElMessage.error('执行结果处理配置冲突：请在“匹配模式”和“产出变量”中二选一，并删除另一种模式的配置')
      return
    }
    const matcherType = String(signalEditDraft.value.match?.type || '')
    if (hasMatch && ['keyword', 'regex', 'state'].includes(matcherType)
      && !String(signalEditDraft.value.match?.pattern || '').trim()) {
      ElMessage.error('第二步“判断”缺少匹配内容：请填写关键字、正则表达式或期望状态')
      return
    }
    if (hasMatch && ['threshold', 'delta', 'trend'].includes(matcherType)
      && signalEditDraft.value.match?.value === undefined) {
      ElMessage.error('第二步“判断”缺少数值阈值：请填写阈值后再保存')
      return
    }
    if (hasMatch && !signalEditDraft.value.match?.extract) {
      ElMessage.error('第一步“取值”尚未配置：请补全取值方式、行选择和结果数量后再保存')
      return
    }
    if (qfkCommandHasPipeline(signalEditDraft.value)) {
      ElMessage.error('执行命令不能保存 Shell 管道，请先点击“安全转换管道”')
      return
    }
    if (hasProduces) {
      for (const item of produces) {
        if (!/^[A-Z][A-Z0-9_]*$/.test(String(item?.name || ''))) {
          ElMessage.error('产出变量名必须为全大写字母、数字或下划线，且不能以数字开头')
          return
        }
        if (!item?.extract || !['text', 'json'].includes(String(item.extract.type))) {
          ElMessage.error(`处理单元 ${item.name} 必须完成第一步取值配置`)
          return
        }
      }
    }
    syncDraftRequires()
  }
  signalSaveLoading.value = true
  try {
    // 暂存当前卡片，以便在同一 KBD 中逐条修复多个旧管道，不丢失已经完成的安全转换。
    stageCurrentSignalEdit()
    const list = signalList.value.map(cloneSignal)
    const pipeSignals = list
      .map((signal, index) => ({ signal, index }))
      .filter(({ signal }) => isBackendSig(signal) && qfkCommandHasPipeline(signal))
    if (pipeSignals.length) {
      const targets = pipeSignals.map(({ signal, index }) => {
        const id = String(signal.id || `sig_${index + 1}`)
        const instruction = String(signal.acquire?.args?.instruction || sigTool(signal) || '未命名信号')
        return `第 ${index + 1} 条 ${id}（${instruction}）`
      })
      ElMessage.error(`已暂存本条修改；仍有含 Shell 管道的信号：${targets.join('、')}。请点击该卡片的“编辑”逐条修复，再保存。`)
      return
    }
    await persistSignalList(list, '关键信号已保存')
    cancelEditSignal()
  } catch (error) {
    await focusSignalRequestError(error)
    const detail = error instanceof Error ? error.message : ''
    ElMessage.error(detail ? `保存失败：${detail}` : '保存失败，请重试')
  } finally {
    signalSaveLoading.value = false
  }
}

// 跳转到工具管理页（自定义 QKV/QFK 采集器），按采集器名预填搜索
const router = useRouter()
function goToToolManage(acquirer?: string) {
  const q = (acquirer || '').replace(/\./g, '_')
  router.push({ path: '/tools', query: q ? { q } : {} })
}

function resetFilters() {
  categoryFilter.value = ''
  statusFilter.value = ''
  supportIdFilter.value = ''
  titleKeywordFilter.value = ''
  sampleSuiteFilter.value = ''
  confidenceFilter.value = ''
  reviewOwnerFilter.value = null
  activeCategory.value = '__all__'
  catPage.value = 1
  fetchPending()
}

function openEditDialog(entry: KbdEntry) {
  editingEntry.value = entry
  editTitle.value = entry.title
  editContent.value = entry.content_md || ''
  editCategoryId.value = entry.category_id || entry.ai_category_id || ''
  editFullscreen.value = false
  editDialogVisible.value = true
}

async function submitEdit() {
  if (!editingEntry.value) return
  editLoading.value = true
  try {
    const payload: Record<string, unknown> = {}
    if (editTitle.value.trim() && editTitle.value !== editingEntry.value.title) {
      payload.title = editTitle.value.trim()
    }
    if (editContent.value !== editingEntry.value.content_md) {
      payload.content_md = editContent.value
    }
    if (editCategoryId.value !== (editingEntry.value.category_id || editingEntry.value.ai_category_id || '')) {
      payload.category_id = editCategoryId.value
    }
    if (Object.keys(payload).length === 0) {
      ElMessage.info('内容未变更')
      editDialogVisible.value = false
      return
    }
    if (typeof editingEntry.value.lock_version === 'number') {
      payload.lock_version = editingEntry.value.lock_version
    }
    const resp = await fetch(`/api/v1/kbd/${editingEntry.value.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify(payload),
    })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    ElMessage.success('保存成功')
    editDialogVisible.value = false
    // 刷新列表：分类变更时需要重新分组
    await fetchPending()
  } catch {
    ElMessage.error('保存失败，请重试')
  } finally {
    editLoading.value = false
  }
}

async function handleRevertToDraft(entry: KbdEntry) {
  try {
    await ElMessageBox.confirm(
      `确认将「${entry.title}」退回待审核状态？`,
      '退回待审核',
      { confirmButtonText: '确认退回', cancelButtonText: '取消', type: 'warning' },
    )
    const resp = await fetch(`/api/v1/kbd/${entry.id}/revert-to-draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader },
    })
    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`
      try { const errBody = await resp.json(); if (errBody.detail) detail = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail) } catch { /* */ }
      throw new Error(detail)
    }
    ElMessage.success('已退回待审核')
    detailDialogVisible.value = false
    await fetchPending()
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message || ''
    if (msg === 'cancel') return
    ElMessage.error(msg || '操作失败')
  }
}

async function handleArchive(entry: KbdEntry) {
  try {
    await ElMessageBox.confirm(
      `确认归档并停用「${entry.title}」？\n\n系统会保留不可变历史修订；下一次 KBD 增量同步将清理其派生的采集资源。`,
      '删除 KBD（归档）',
      { confirmButtonText: '确认删除', cancelButtonText: '取消', type: 'warning' },
    )
    const resp = await fetch(`/api/v1/kbd/${entry.id}/archive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader },
    })
    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`
      try { const errBody = await resp.json(); if (errBody.detail) detail = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail) } catch { /* */ }
      throw new Error(detail)
    }
    ElMessage.success('已删除（归档）；请执行 KBD 增量同步发布下游清理')
    detailDialogVisible.value = false
    await fetchPending()
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message || ''
    if (msg === 'cancel') return
    ElMessage.error(msg || '归档失败')
  }
}

async function handleRepublish(entry: KbdEntry) {
  if (!(await ensureReviewerIdentity())) return
  try {
    await ElMessageBox.confirm(
      `确认重新发布此 KBD 条目？\n\n「${entry.title}」\n\n将重新生成 embedding 并发布。`,
      '重新发布',
      { confirmButtonText: '确认发布', cancelButtonText: '取消', type: 'warning' },
    )
    const resp = await fetch(`/api/v1/kbd/${entry.id}/republish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({ reviewer_id: currentUser.value }),
    })
    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`
      try {
        const errBody = await resp.json()
        if (errBody.detail) detail = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail)
      } catch { /* ignore parse error */ }
      throw new Error(detail)
    }
    ElMessage.success('重新发布成功')
    detailDialogVisible.value = false
    await fetchPending()
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message || ''
    if (msg === 'cancel') return
    ElMessage.error(msg || '操作失败，请重试')
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Markdown 渲染（基于标准 AST 词法状态机解析与防注入过滤，彻底告别手写正则妥协）
// ──────────────────────────────────────────────────────────────────────────────
function renderMarkdown(md: string): string {
  if (!md) return ''
  // 使用完备的 AST 语法分析器 marked 解析 Markdown 为标准 HTML
  // 并使用 DOMPurify 彻底进行过滤防御 XSS 攻击
  return DOMPurify.sanitize(marked.parse(md) as string)
}

// ──────────────────────────────────────────────────────────────────────────────
// 截图说明解析（accordion 卡片）
// ──────────────────────────────────────────────────────────────────────────────

/** 将截图类型字符串映射为 ScreenshotTypeInfo（v2 格式，后端已判断） */
function typeNameToInfo(typeName: string): ScreenshotTypeInfo {
  if (/告警截图/.test(typeName)) return { label: '告警截图', color: '#E6A23C', bgColor: '#FEF7EC', icon: '🔔' }
  if (/任务截图/.test(typeName)) return { label: '任务截图', color: '#409EFF', bgColor: '#EEF6FF', icon: '📋' }
  if (/弹框截图/.test(typeName)) return { label: '弹框截图', color: '#F56C6C', bgColor: '#FEF0F0', icon: '💬' }
  if (/配置截图/.test(typeName)) return { label: '配置截图', color: '#00A6A6', bgColor: '#E8F8F8', icon: '⚙️' }
  if (/终端截图/.test(typeName)) return { label: '终端截图', color: '#722ED1', bgColor: '#F5EEFF', icon: '💻' }
  if (/日志截图/.test(typeName)) return { label: '日志截图', color: '#67C23A', bgColor: '#F0F9EB', icon: '📄' }
  return { label: '其他截图', color: '#909399', bgColor: '#F5F7FA', icon: '🖼️' }
}

/**
 * v1 兼容：基于内容关键词推断截图类型（旧格式 0-4 字段，TYPE 字段不存在时使用）
 */
function detectScreenshotType(fields: ScreenshotFields): ScreenshotTypeInfo {
  const isBlack = /黑/.test(fields.bgColorText)
  const isWhite = /白/.test(fields.bgColorText)
  const fullText = [...fields.visibleContent, ...fields.errorContent].join(' ')

  if (isWhite && /紧急|普通|历史告警数|未处理/.test(fullText))
    return { label: '告警截图', color: '#E6A23C', bgColor: '#FEF7EC', icon: '🔔' }
  if (isWhite && (/操作人|对象类型|行为|开始时间|结束时间/.test(fullText) || /完成|失败|进行中/.test(fullText)))
    return { label: '任务截图', color: '#409EFF', bgColor: '#EEF6FF', icon: '📋' }
  if (isBlack && /\$\s|#\s|sudo|chmod|\/var\/|\/etc\//.test(fullText))
    return { label: '终端截图', color: '#722ED1', bgColor: '#F5EEFF', icon: '💻' }
  if (isBlack && (/日志/.test(fields.typeName) || /\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}/.test(fullText)))
    return { label: '日志截图', color: '#67C23A', bgColor: '#F0F9EB', icon: '📄' }
  return { label: '其他截图', color: '#909399', bgColor: '#F5F7FA', icon: '🖼️' }
}

/** 根据截图类型决定字段2的标签名 */
function getErrorLabelByType(screenshotType: string): string {
  if (/终端截图/.test(screenshotType)) return '命令返回'
  if (/日志截图/.test(screenshotType)) return '错误日志'
  if (/告警截图/.test(screenshotType)) return '重要告警'
  if (/任务截图/.test(screenshotType)) return '失败任务'
  if (/弹框截图/.test(screenshotType)) return '弹框信息'
  if (/配置截图/.test(screenshotType)) return '配置状态'
  return '相关信息'
}

/** v1 兼容：根据内容关键词推断字段2标签名 */
function detectErrorLabel(items: string[]): string {
  const joined = items.join(' ')
  if (/告警/.test(joined)) return '告警信息'
  if (/红框|标注/.test(joined)) return '红框标注'
  if (/失败|任务/.test(joined)) return '失败任务'
  return '报错日志'
}

/** 最大展示行数（可见内容截断） */
const MAX_VISIBLE_LINES = 10

/**
 * v2 格式截图块解析器（PaddleOCR + LLM 双引擎新格式）。
 * 识别 BACKGROUND/TYPE/FULL_TEXT/KEY/TIPS 关键词 section。
 * 根据截图类型决定 FULL_TEXT 截断方向：
 *   终端/日志截图 → 取后 N 行（最新输出在末尾）
 *   告警/任务/其他截图 → 取前 N 行
 */
function parseScreenshotBlockV2(lines: string[]): ScreenshotSegment {
  let section = ''
  let background = '其他'
  let screenshotType = '其他截图'
  const fullText: string[] = []
  const key: string[] = []
  const tips: string[] = []
  const descriptionLines: string[] = []

  for (const line of lines) {
    // 剥离 "> " 前缀（v2 格式每行都以 "> " 开头，支持前面有缩进空格）
    const stripped = line.replace(/^\s*>\s*/, '').trim()
    if (!stripped) continue

    if (/^BACKGROUND:\s*/.test(stripped)) {
      background = stripped.replace(/^BACKGROUND:\s*/, '').trim()
    } else if (/^TYPE:\s*/.test(stripped)) {
      screenshotType = stripped.replace(/^TYPE:\s*/, '').trim()
    } else if (/^FULL_TEXT:$/.test(stripped)) {
      section = 'full'
    } else if (/^KEY:$/.test(stripped)) {
      section = 'key'
    } else if (/^TIPS:$/.test(stripped)) {
      section = 'tips'
    } else if (/^DESCRIPTION:$/.test(stripped)) {
      section = 'description'
    } else if (/^-\s/.test(stripped)) {
      const item = stripped.slice(2).trim()
      // 跳过占位符
      if (item === '无' || item === '（无文字）') continue
      if (section === 'full') fullText.push(item)
      else if (section === 'key') key.push(item)
      else if (section === 'tips') tips.push(item)
    } else if (section === 'description') {
      // DESCRIPTION 是纯文字段落（非 - 格式），跳过占位符
      if (stripped !== '（无描述）' && stripped !== '(无描述)') {
        descriptionLines.push(stripped)
      }
    }
  }

  // 根据 TYPE 决定 FULL_TEXT 截断方向
  const isEndFirst = /终端截图|日志截图/.test(screenshotType)
  const visibleContent = isEndFirst
    ? fullText.slice(-MAX_VISIBLE_LINES)   // 后 N 行（最新内容）
    : fullText.slice(0, MAX_VISIBLE_LINES)  // 前 N 行（最新内容在最前）

  const typeInfo = typeNameToInfo(screenshotType)
  const errorLabel = getErrorLabelByType(screenshotType)

  const fields: ScreenshotFields = {
    background,
    screenshotType,
    fullText,
    visibleContent,
    key,
    tips,
    description: descriptionLines.join('\n'),
    // v1 兼容字段（v2 条目不使用，填充 v2 值兼容旧模板引用）
    intro: '',
    bgColorText: background,
    typeName: screenshotType,
    errorContent: key,
    techTips: tips,
  }
  return { type: 'screenshot', typeInfo, errorLabel, fields, expanded: false }
}

/** 将截图说明行组解析为 ScreenshotSegment（自动检测 v1/v2 格式） */
function parseScreenshotBlock(lines: string[]): ScreenshotSegment {
  // 检测格式版本：v2 格式的行以 "> BACKGROUND:" 或 "> TYPE:" 等开头，支持前面有缩进空格
  const isV2 = lines.some(l => /^\s*>\s*(BACKGROUND|TYPE|FULL_TEXT|KEY|TIPS|DESCRIPTION):/.test(l))
  if (isV2) return parseScreenshotBlockV2(lines)

  // ── v1 兼容解析（旧格式 0-4 字段）──────────────────────────────────────────
  // 第一行: > **【截图说明】**：[可能直接是字段0内容]，支持前面有缩进空格
  const introLine = lines[0] || ''
  const introRaw = introLine.replace(/^\s*>\s*\*\*【截图说明】\*\*[：:]\s*/, '').trim()

  // 字段0 可能直接嵌在 intro 行（converter 将 desc.txt 首行拼在 "【截图说明】：" 后面）
  let bgColorText = ''
  let intro = introRaw
  const field0Match = introRaw.match(/^0[.、]\s*\*?\*?截图背景颜色\*?\*?[：:]\s*(.+)/)
  if (field0Match) {
    bgColorText = field0Match[1].replace(/\*\*/g, '').trim()
    intro = '' // 字段0已解析，不作为 intro 展示
  }

  let typeName = ''
  const visibleContent: string[] = []
  const errorContent: string[] = []
  const techTips: string[] = []
  // -1=intro之前 0=背景色 1=类型 2=可见内容 3=报错 4=技术细节
  let currentField = -1

  for (const line of lines.slice(1)) {
    const trimmed = line.trim()
    if (!trimmed) continue

    // 字段0：截图背景颜色（Vision 新增字段）
    if (/^0[.、]\s*\*?\*?截图背景颜色\*?\*?[：:]/.test(trimmed)) {
      bgColorText = trimmed.replace(/^0[.、]\s*\*?\*?截图背景颜色\*?\*?[：:]\s*/, '').replace(/\*\*/g, '').trim()
      currentField = 0
    // 字段1：界面类型
    } else if (/^1[.、]\s*\*\*截图界面类型\*\*[：:]/.test(trimmed)) {
      typeName = trimmed.replace(/^1[.、]\s*\*\*截图界面类型\*\*[：:]\s*/, '').replace(/\*\*/g, '').trim()
      currentField = 1
    } else if (/^2[.、]\s*\*\*截图中所有可见/.test(trimmed)) {
      currentField = 2
    } else if (/^3[.、]\s*\*\*截图中的报错/.test(trimmed)) {
      currentField = 3
      // 提取内联内容：如 "3. **...**：无" 中的 "无"
      const inline3 = trimmed.replace(/^3[.、]\s*\*\*[^*]+\*\*[：:]\s*/, '').trim()
      if (inline3) errorContent.push(inline3)
    } else if (/^4[.、]\s*\*\*对故障排查/.test(trimmed)) {
      currentField = 4
      // 提取内联内容：如 "4. **...**：无" 中的 "无"
      const inline4 = trimmed.replace(/^4[.、]\s*\*\*[^*]+\*\*[：:]\s*/, '').trim()
      if (inline4) techTips.push(inline4)
    } else if (/^-\s/.test(trimmed)) {
      // 子项 bullet
      const item = trimmed.slice(2).trim()
      if (currentField === 2) visibleContent.push(item)
      else if (currentField === 3) errorContent.push(item)
      else if (currentField === 4) techTips.push(item)
    } else if (currentField > 0 && !/^\d+[.、]/.test(trimmed)) {
      // 字段内的连续文本
      if (currentField === 2) visibleContent.push(trimmed)
      else if (currentField === 3) errorContent.push(trimmed)
      else if (currentField === 4) techTips.push(trimmed)
    }
  }

  const fields: ScreenshotFields = {
    // v1 字段
    intro, bgColorText, typeName, visibleContent, errorContent, techTips,
    // v2 字段（v1 格式时从旧字段映射）
    background: bgColorText,
    screenshotType: typeName,
    fullText: visibleContent,
    key: errorContent,
    tips: techTips,
    description: '',
  }
  const typeInfo = detectScreenshotType(fields)
  return {
    type: 'screenshot',
    typeInfo,
    errorLabel: detectErrorLabel(errorContent),
    fields,
    expanded: false,
  }
}

/**
 * 将 content_md 分割为普通文本段和截图说明段。
 * 截图段以 "> **【截图说明】**" 开头，包含后续编号字段（1-4）和缩进子项。
 * v3 格式：DESCRIPTION 后的纯文字段落也属于截图块（非 bullet 格式）。
 */
function parseContentMd(md: string): ContentSegment[] {
  if (!md) return []
  const lines = md.split('\n')
  const segments: ContentSegment[] = []
  let normalLines: string[] = []
  let screenshotLines: string[] = []
  let inScreenshot = false
  let inDescription = false  // v3: DESCRIPTION section 状态跟踪

  const flushNormal = () => {
    if (normalLines.length > 0) {
      const html = renderMarkdown(normalLines.join('\n'))
      if (html.trim()) segments.push({ type: 'normal', html })
      normalLines = []
    }
  }
  const flushScreenshot = () => {
    if (screenshotLines.length > 0) {
      segments.push(parseScreenshotBlock(screenshotLines))
      screenshotLines = []
    }
  }

  for (const line of lines) {
    const isScreenshotStart = line.trim().startsWith('>') && line.includes('【截图说明】')

    if (isScreenshotStart) {
      flushNormal()
      flushScreenshot()
      inScreenshot = true
      inDescription = false
      screenshotLines = [line]
      continue
    }

    if (inScreenshot) {
      const trimmed = line.trim()
      const isBlank = trimmed === ''

      // 检测截图块结束：只要是一行非空且不以 '>' 开头（且不是下一个 section 的标题 ##），
      // 那么它必然是普通排障正文，代表截图块已经结束，支持前面有缩进空格
      const isEndLine = !isBlank && !line.trim().startsWith('>') && !trimmed.startsWith('##')

      if (trimmed.startsWith('## ') || isEndLine && screenshotLines.length > 1) {
        flushScreenshot()
        inScreenshot = false
        inDescription = false
        normalLines.push(line)
      } else {
        screenshotLines.push(line)

        // 顺便更新 DESCRIPTION 状态跟踪
        if (/^>\s*DESCRIPTION:$/.test(trimmed) || /^DESCRIPTION:$/.test(trimmed)) {
          inDescription = true
        }
        if (inDescription && /^>\s*(BACKGROUND|TYPE|FULL_TEXT|KEY|TIPS):/.test(trimmed)) {
          inDescription = false
        }
      }
    } else {
      normalLines.push(line)
    }
  }
  flushNormal()
  flushScreenshot()
  return segments
}

/** 匹配并关联文档段落中的截图与 images_json 权威 Evidence。 */
function associateSegmentsWithSeq(segments: ContentSegment[], images: ParsedImageJson[]) {
  // fallback 仍按出现顺序分配，但精确内容匹配允许同一图片在不同章节重复引用。
  // 不能把 matchedIndices 应用于精确匹配，否则 KBD27123 这类重复 img_0 会被错配到 img_1。
  const matchedIndices = new Set<number>()
  segments.forEach(seg => {
    if (seg.type === 'screenshot') {
      // 优先匹配内容（DESCRIPTION / visibleContent）
      let matchIdx = images.findIndex((img) => {
        // 比较 DESCRIPTION
        if (seg.fields.description && img.description && img.description !== '（无描述）' && img.description !== '(无描述)') {
          return seg.fields.description === img.description
        }

        // 比较可见内容文字
        if (seg.fields.visibleContent && seg.fields.visibleContent.length && img.visibleContent && img.visibleContent.length) {
          return JSON.stringify(seg.fields.visibleContent) === JSON.stringify(img.visibleContent)
        }

        return false
      })

      // 兜底：若未匹配成功，分配第一个尚未被匹配的图片
      if (matchIdx === -1) {
        matchIdx = images.findIndex((_, idx) => !matchedIndices.has(idx))
      }

      if (matchIdx !== -1) {
        matchedIndices.add(matchIdx)
        seg.seq = images[matchIdx].seq
        seg.evidence = images[matchIdx]
      }
    }
  })
}

function hasImageDescription(image: ParsedImageJson): boolean {
  const description = image.description.trim()
  return Boolean(description && description !== '（无描述）' && description !== '(无描述)')
}

function isExpertConfirmed(image: ParsedImageJson): boolean {
  return image.inferenceStatus === 'expert_confirmed' && !image.inferenceNeedsReview
}

function inferenceStatusLabel(image: ParsedImageJson): string {
  if (isExpertConfirmed(image)) return '专家已确认'
  if (image.inferenceStatus === 'needs_review') return '需专家复核'
  if (image.inferenceStatus === 'not_present') return '无语义推断'
  return '模型推断 · 待确认'
}

// ──────────────────────────────────────────────────────────────────────────────
// 内联编辑（详情弹窗内直接修改 content_md）
// ──────────────────────────────────────────────────────────────────────────────
function startInlineEdit() {
  inlineContent.value = detailEntry.value?.content_md || ''
  editingContent.value = true
}

function cancelInlineEdit() {
  editingContent.value = false
}

async function saveInlineEdit() {
  if (!detailEntry.value) return
  const newContent = inlineContent.value
  if (newContent === detailEntry.value.content_md) {
    editingContent.value = false
    return
  }
  inlineEditLoading.value = true
  try {
    const resp = await fetch(kbdEditEndpoint(detailEntry.value), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({ content_md: newContent, lock_version: detailEntry.value.lock_version }),
    })
    const responseBody = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(typeof responseBody?.detail === 'string' ? responseBody.detail : `HTTP ${resp.status}`)
    // 同步更新本地状态
    applyMaintenanceResponse(detailEntry.value, responseBody)
    detailEntry.value.content_md = responseBody.payload?.content_md ?? newContent
    detailEntry.value.lock_version = responseBody?.lock_version ?? detailEntry.value.lock_version
    void fetchRevisionState(detailEntry.value.id)
    void reviewCurrentSignals({ silent: true })
    const idx = entries.value.findIndex((e) => e.id === detailEntry.value!.id)
    if (idx !== -1) entries.value[idx].content_md = newContent
    // 重新解析内容预览
    parsedSegments.value = parseContentMd(newContent)
    associateSegmentsWithSeq(parsedSegments.value, parsedImagesJson.value)
    editingContent.value = false
    ElMessage.success('内容已保存')
  } catch {
    ElMessage.error('保存失败，请重试')
  } finally {
    inlineEditLoading.value = false
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 展示辅助
// ──────────────────────────────────────────────────────────────────────────────
function confidenceColor(v: number | null): string {
  if (v === null || v === undefined) return '#909399'
  if (v >= 0.8) return '#67c23a'
  if (v >= 0.5) return '#e6a23c'
  return '#f56c6c'
}

function confidenceLabel(v: number | null): string {
  if (v === null || v === undefined) return '—'
  return `${(v * 100).toFixed(0)}%`
}

function formatDate(d: string | null): string {
  if (!d) return '—'
  return new Date(d).toLocaleString('zh-CN')
}

function metaLabel(key: keyof KbdMetadata): string {
  const map: Record<string, string> = {
    sangfor_main_module: '主模块',
    sangfor_sub_module: '子模块',
    suite_version: '套件版本',
    sangfor_updated_at: '官方更新时间',
    sangfor_created_at: '官方创建时间',
    create_admin_id: '创建工程师 ID',
    update_admin_id: '更新工程师 ID',
    sample_suite: '样例集标识',
    sample_suite_label: '样例集名称',
    sample_purpose: '样例用途',
    sample_entry_mode: '样例入口模式',
    sample_description: '样例说明',
    domain_hint: '技术域提示',
    signal_tools: '覆盖信号类型',
    seed_version: '样例版本',
  }
  return map[key] || key
}

function metaValue(value: unknown): string {
  if (Array.isArray(value)) return value.join('、')
  if (typeof value === 'boolean') return value ? '是' : '否'
  return String(value ?? '')
}

// 解析 images_json 图片描述
function parseImagesJson(images: ImageJsonItem[]): ParsedImageJson[] {
  return images.map((img) => {
    const desc = img.desc || ''

    // 解析 BACKGROUND
    const bgMatch = desc.match(/BACKGROUND:\s*(\S+)/)
    const background = bgMatch ? bgMatch[1] : '其他'

    // 解析 TYPE
    const typeMatch = desc.match(/TYPE:\s*(.+)/)
    const typeName = typeMatch ? typeMatch[1].trim() : '其他截图'
    const typeInfo = typeNameToInfo(typeName)

    // 解析 FULL_TEXT
    const fullTextMatch = desc.match(/FULL_TEXT:\s*\n((?:^-\s.+\n?)+)/m)
    let fullText: string[] = []
    if (fullTextMatch) {
      fullText = fullTextMatch[1]
        .split('\n')
        .map((line) => line.replace(/^-\s*/, '').trim())
        .filter((line) => line && line !== '（无文字）')
    }

    // 可见内容：根据截图类型决定截断方向
    const maxVisible = 12
    const isEndFirst = /终端截图|日志截图/.test(typeName)
    const visibleContent = isEndFirst
      ? fullText.slice(-maxVisible)
      : fullText.slice(0, maxVisible)

    // 解析 DESCRIPTION
    const descMatch = desc.match(/DESCRIPTION:\s*\n(.+?)(?=\n[A-Z_]+:|$)/s)
    const description = descMatch ? descMatch[1].trim() : ''
    const evidence = (img.evidence || {}) as Record<string, any>
    const regions = Array.isArray(evidence.regions) ? evidence.regions : []
    const observedFacts = regions.flatMap((region: Record<string, any>) =>
      Array.isArray(region.observed_facts) ? region.observed_facts.map((item: unknown) => String(item)) : [],
    )
    const inferences = regions.flatMap((region: Record<string, any>) =>
      Array.isArray(region.inferences) ? region.inferences.map((item: unknown) => String(item)) : [],
    )
    const quality = (evidence.quality || {}) as Record<string, any>

    const inferenceNeedsReview = typeof quality.inference_needs_review === 'boolean'
      ? quality.inference_needs_review
      : inferences.length > 0

    return {
      seq: img.seq,
      section: img.section,
      background,
      typeInfo,
      fullText,
      visibleContent,
      description: description || '（无描述）',
      contextBefore: String(img.context_before || evidence.context_before || ''),
      contextAfter: String(img.context_after || evidence.context_after || ''),
      observedFacts,
      inferences,
      qualityStatus: String(quality.status || (desc ? 'legacy' : 'failed')),
      needsReview: Boolean(quality.needs_review || !img.evidence),
      inferenceStatus: String(quality.inference_status || (inferences.length ? 'legacy_unverified' : 'not_present')),
      inferenceNeedsReview,
      inferenceIssues: Array.isArray(quality.inference_issues)
        ? quality.inference_issues.map((item: unknown) => String(item))
        : [],
      provenance: (evidence.provenance || {}) as Record<string, any>,
      expanded: false,
    }
  }).sort((a, b) => a.seq - b.seq)
}

function listToTextarea(items: string[]): string {
  return items.join('\n')
}

function textareaToList(value: string): string[] {
  return value.split('\n').map((item) => item.trim()).filter(Boolean)
}

function startEditImage(image: ParsedImageJson) {
  editingImageSeq.value = image.seq
  imageEditDraft.value = {
    seq: image.seq,
    section: image.section,
    background: image.background,
    screenshotType: image.typeInfo.label,
    fullText: listToTextarea(image.fullText),
    description: image.description === '（无描述）' ? '' : image.description,
    observedFacts: listToTextarea(image.observedFacts),
    inferences: listToTextarea(image.inferences),
  }
  image.expanded = true
}

function cancelEditImage() {
  editingImageSeq.value = null
  imageEditDraft.value = null
}

function formatExpertImageDesc(draft: ImageEditDraft): string {
  const lines = textareaToList(draft.fullText)
  return [
    `BACKGROUND: ${draft.background || '其他'}`,
    `TYPE: ${draft.screenshotType || '其他截图'}`,
    'FULL_TEXT:',
    ...(lines.length ? lines.map((line) => `- ${line}`) : ['- （无文字）']),
    'DESCRIPTION:',
    draft.description.trim() || '（无描述）',
  ].join('\n')
}

async function saveImageEdit() {
  if (!detailEntry.value || !imageEditDraft.value) return
  const draft = imageEditDraft.value
  const images = (detailEntry.value.images_json || []).map((item) => cloneSignal(item as any) as any as ImageJsonItem)
  const index = images.findIndex((item) => item.seq === draft.seq)
  if (index < 0) return
  const evidence = (images[index].evidence && typeof images[index].evidence === 'object')
    ? cloneSignal(images[index].evidence as any) as any
    : {}
  const regions = Array.isArray(evidence.regions) ? evidence.regions : []
  const primaryRegion = regions[0] && typeof regions[0] === 'object' ? { ...regions[0] } : {}
  primaryRegion.observed_facts = textareaToList(draft.observedFacts)
  primaryRegion.inferences = textareaToList(draft.inferences)
  evidence.regions = [primaryRegion, ...regions.slice(1)]
  evidence.quality = {
    ...(evidence.quality || {}),
    status: 'manual_reviewed',
    needs_review: false,
    inference_status: 'expert_confirmed',
    inference_needs_review: false,
  }
  images[index] = {
    ...images[index],
    section: draft.section,
    desc: formatExpertImageDesc(draft),
    evidence,
  }
  imageSaveLoading.value = true
  try {
    const resp = await fetch(kbdEditEndpoint(detailEntry.value), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeader },
      body: JSON.stringify({
        images_json: images,
        reviewed_image_seqs: [draft.seq],
        lock_version: detailEntry.value.lock_version,
      }),
    })
    const body = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(typeof body.detail === 'string' ? body.detail : body.detail?.message || `HTTP ${resp.status}`)
    applyMaintenanceResponse(detailEntry.value, body)
    detailEntry.value.images_json = body.payload?.images_json || body.images_json || images
    detailEntry.value.content_md = body.payload?.content_md ?? body.content_md ?? detailEntry.value.content_md
    detailEntry.value.lock_version = body.lock_version ?? detailEntry.value.lock_version
    parsedImagesJson.value = parseImagesJson(detailEntry.value.images_json)
    parsedSegments.value = parseContentMd(detailEntry.value.content_md || '')
    associateSegmentsWithSeq(parsedSegments.value, parsedImagesJson.value)
    cancelEditImage()
    void fetchRevisionState(detailEntry.value.id)
    void reviewCurrentSignals({ silent: true })
    ElMessage.success('截图 Evidence 已按专家确认保存；既有关键信号已标记为过期，请重新抽取并复核')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '截图修订保存失败')
  } finally {
    imageSaveLoading.value = false
  }
}

const metaKeys: (keyof KbdMetadata)[] = [
  'sangfor_main_module', 'sangfor_sub_module', 'suite_version',
  'sangfor_updated_at', 'sangfor_created_at',
  'create_admin_id', 'update_admin_id',
  'sample_suite', 'sample_suite_label', 'sample_purpose', 'sample_entry_mode', 'sample_description',
  'domain_hint', 'signal_tools', 'seed_version',
]

const qfkFormatterOptions = [
  { value: 'json', label: 'json' },
  { value: 'keyvalue', label: 'keyvalue' },
  { value: 'csv', label: 'csv' },
  { value: 'xml', label: 'xml' },
] as const

const qfkTools = new Set([
  'qfk_system',
  'qfk_vm',
  'qfk_network',
  'qfk_storage',
  'qfk_hardware',
  'qfk_platform',
])

onMounted(() => {
  fetchPending()
  fetchCategories()
  fetchCapabilities()
  fetchProduceVariableCatalog()
  fetchReviewOwners()
  void loadBatchJobs()
  // 表格列注册完成后恢复用户上次拖拽的列宽
  void nextTick(restoreKbdColumnWidths)
})

onUnmounted(() => clearBatchPollTimer())
</script>

<template>
  <div class="kbd-review">
    <!-- 页面头部 -->
    <div class="page-header">
      <h2 class="page-title">KBD知识条目管理</h2>
      <p class="page-desc">
        以下是从深信服技术支持门户抓取、经 AI 分类的知识条目，请逐条核实内容与分类后决定是否发布。
      </p>
    </div>

    <!-- 过滤栏 -->
    <el-card class="filter-card" shadow="never">
      <el-row :gutter="12" align="middle" class="filter-row">
        <el-col :span="2">
          <el-input
            v-model="supportIdFilter"
            placeholder="案例 ID"
            clearable
            @clear="fetchPending"
            @keyup.enter="fetchPending"
          />
        </el-col>
        <el-col :span="4">
          <el-input
            v-model="titleKeywordFilter"
            placeholder="标题关键字"
            clearable
            @clear="fetchPending"
            @keyup.enter="fetchPending"
          />
        </el-col>
        <el-col :span="3">
          <el-input
            v-model="sampleSuiteFilter"
            placeholder="样例集标识"
            clearable
            @clear="fetchPending"
            @keyup.enter="fetchPending"
          />
        </el-col>
        <el-col :span="3">
          <el-tree-select
            v-model="categoryFilter"
            :data="categoryTree"
            node-key="code"
            :props="{ label: 'label', children: 'children' }"
            filterable
            clearable
            placeholder="分类筛选"
            style="width: 100%"
            :loading="categoriesLoading"
            :render-after-expand="false"
            check-strictly
            @change="fetchPending"
          />
        </el-col>
        <el-col :span="3">
          <el-select v-model="confidenceFilter" clearable placeholder="置信度" style="width: 100%" @change="fetchPending">
            <el-option label="高 ≥0.8" value="0.8," />
            <el-option label="中 0.5-0.8" value="0.5,0.8" />
            <el-option label="低 <0.5" value=",0.5" />
          </el-select>
        </el-col>
        <el-col :span="3">
          <el-select v-model="statusFilter" @change="fetchPending" style="width: 100%" placeholder="全部">
            <el-option label="全部" value="" />
            <el-option label="待审核" value="draft" />
            <el-option label="已发布" value="published" />
            <el-option label="已拒绝" value="rejected" />
            <el-option label="已归档" value="archived" />
            <el-option label="无法发布" value="unpublishable" />
          </el-select>
        </el-col>
        <el-col :span="3">
          <el-select
            v-model="reviewOwnerFilter"
            clearable
            placeholder="审核责任人"
            style="width: 100%"
            @change="fetchPending"
            @clear="fetchPending"
          >
            <el-option
              v-for="owner in reviewOwners"
              :key="owner.id"
              :label="owner.name"
              :value="owner.id"
            />
          </el-select>
        </el-col>
        <el-col :span="2">
          <div class="filter-btn-group">
            <el-button type="primary" @click="fetchPending">搜索</el-button>
            <el-button @click="resetFilters">重置</el-button>
          </div>
        </el-col>
      </el-row>
    </el-card>

    <!-- 发布审核责任人管理：可展开/收起（默认收起） -->
    <el-card
      shadow="never"
      class="review-owners-card"
      :class="{ 'is-collapsed': reviewOwnersCollapsed }"
    >
      <template #header>
        <div
          class="review-owners-header"
          :class="{ clickable: reviewOwnersCollapsed }"
          @click="reviewOwnersCollapsed = !reviewOwnersCollapsed"
        >
          <div class="review-owners-header-title">
            <strong>发布审核责任人</strong>
            <el-tag size="small" type="info" style="margin-left: 8px">{{ reviewOwners.length }} 人</el-tag>
          </div>
          <div class="review-owners-header-actions" @click.stop>
            <el-button type="primary" link size="small" @click="showAddOwnerDialog">+ 添加</el-button>
            <el-button type="primary" link size="small" @click.stop="reviewOwnersCollapsed = !reviewOwnersCollapsed">
              {{ reviewOwnersCollapsed ? '展开' : '收起' }}
              <el-icon style="margin-left: 4px">
                <ArrowDown v-if="reviewOwnersCollapsed" />
                <ArrowUp v-else />
              </el-icon>
            </el-button>
          </div>
        </div>
      </template>
      <div v-show="!reviewOwnersCollapsed" class="review-owners-body">
        <el-table :data="reviewOwners" size="small" v-loading="reviewOwnersLoading">
          <el-table-column prop="name" label="姓名" width="200" />
          <el-table-column prop="email" label="邮箱" />
          <el-table-column label="操作" width="150" align="center">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="editOwner(row)">编辑</el-button>
              <el-button link type="danger" size="small" @click="deleteOwner(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </el-card>

    <!-- 批量任务：可展开/收起（默认收起，避免占用主视口空间） -->
    <el-card
      v-if="batchJobs.length > 0"
      shadow="never"
      class="batch-jobs-card"
      :class="{ 'is-collapsed': batchTasksCollapsed }"
    >
      <template #header>
        <div
          class="batch-jobs-header"
          :class="{ 'clickable': batchTasksCollapsed }"
          @click="batchTasksCollapsed = !batchTasksCollapsed"
        >
          <div class="batch-jobs-header-title">
            <strong>批量任务</strong>
            <span class="batch-jobs-hint">全部任务可追溯；失败原因和 KBD 查看/编辑入口位于详情中</span>
            <el-tag
              v-if="runningBatchJobsCount > 0"
              size="small"
              type="warning"
              effect="plain"
              class="batch-status-chip"
            >
              <el-icon class="is-loading" style="margin-right: 3px"><Loading /></el-icon>
              {{ runningBatchJobsCount }} 个任务处理中
            </el-tag>
            <el-tag
              v-else-if="batchTasksCollapsed"
              size="small"
              type="info"
              effect="plain"
              class="batch-status-chip"
            >
              共 {{ batchJobsTotal }} 个任务
            </el-tag>
          </div>
          <div class="batch-jobs-actions" @click.stop>
            <el-select
              v-if="!batchTasksCollapsed"
              v-model="batchJobTypeFilter"
              size="small"
              style="width: 150px"
              @change="changeBatchJobTypeFilter"
            >
              <el-option label="全部任务类型" value="" />
              <el-option label="批量识图" value="reanalyze_images" />
              <el-option label="批量重新分类" value="reclassify" />
              <el-option label="批量抽取信号" value="extract_signals" />
              <el-option label="批量回刷根因信号" value="extract_root_signal" />
              <el-option label="批量通过" value="approve" />
              <el-option label="批量拒绝" value="reject" />
            </el-select>
            <el-button size="small" :icon="Refresh" :loading="batchJobsLoading" @click="loadBatchJobs">
              刷新
            </el-button>
            <el-button
              size="small"
              type="primary"
              link
              class="batch-toggle-button"
              @click.stop="batchTasksCollapsed = !batchTasksCollapsed"
            >
              <span>{{ batchTasksCollapsed ? '展开任务' : '收起' }}</span>
              <el-icon class="toggle-icon">
                <ArrowDown v-if="batchTasksCollapsed" />
                <ArrowUp v-else />
              </el-icon>
            </el-button>
          </div>
        </div>
      </template>
      <div v-show="!batchTasksCollapsed" class="batch-jobs-body">
        <el-table :data="batchJobs" size="small" row-key="batch_id" class="batch-jobs-table">
          <el-table-column label="任务" min-width="130">
            <template #default="{ row }">
              {{ batchJobTypeLabel(row.job_type) }}
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag :type="batchJobStatusTag(row.status)" size="small">
                {{ batchJobStatusLabel(row.status) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="进度" min-width="230">
            <template #default="{ row }">
              <div class="batch-progress-cell">
                <el-progress
                  :percentage="batchProgress(row)"
                  :status="row.status === 'completed' ? 'success' : row.status === 'failed' ? 'exception' : undefined"
                />
                <span>{{ batchProgressLabel(row) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="结果" min-width="150">
            <template #default="{ row }">
              <span class="batch-success-count">成功 {{ row.succeeded_count }}</span>
              <span :class="['batch-failed-count', { active: row.failed_count > 0 }]">失败 {{ row.failed_count }}</span>
              <span v-if="row.interrupted_count > 0" class="batch-interrupted-count">中断 {{ row.interrupted_count }}</span>
            </template>
          </el-table-column>
          <el-table-column label="提交时间" width="180">
            <template #default="{ row }">{{ formatDate(row.created_at) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="190" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openBatchJobDetail(row)">详情</el-button>
              <el-button
                v-if="canRetryBatch(row)"
                link
                type="warning"
                :loading="batchRetryLoadingId === row.batch_id"
                @click="retryUnsuccessfulBatch(row)"
              >重试未成功</el-button>
              <el-tag v-else-if="row.retried_by_batch_id" size="small" type="info">已创建重试</el-tag>
            </template>
          </el-table-column>
        </el-table>
        <el-pagination
          v-if="batchJobsTotal > batchJobsPageSize"
          class="batch-jobs-pagination"
          small
          background
          layout="total, prev, pager, next"
          :total="batchJobsTotal"
          :page-size="batchJobsPageSize"
          :current-page="batchJobsPage"
          @current-change="changeBatchJobsPage"
        />
      </div>
    </el-card>

    <!-- 列表：按 AI 分类 Tab 分组 -->
    <el-card v-loading="loading" shadow="never" class="table-card">
      <div class="category-nav">
        <el-select
          v-model="activeCategory"
          filterable
          placeholder="选择分类"
          style="width: 360px"
          @change="onTabChange"
        >
          <el-option label="全部" value="__all__">
            <span>全部</span>
            <el-tag size="small" type="info" style="margin-left:8px">{{ categoryStats.reduce((s, c) => s + c.count, 0) }}</el-tag>
          </el-option>
          <el-option
            v-for="stat in categoryStats"
            :key="stat.category_id"
            :label="stat.category_label"
            :value="stat.category_id"
          >
            <span>{{ stat.category_label }}</span>
            <el-tag size="small" type="info" style="margin-left:8px">{{ stat.count }}</el-tag>
          </el-option>
        </el-select>
      </div>
      <!-- 批量操作工具栏 -->
      <div v-if="selectedEntries.length > 0" class="batch-toolbar">
        <span class="batch-info">已选 <strong>{{ selectedEntries.length }}</strong> 条</span>
        <el-button type="success" size="small" :loading="batchReanalyzeLoading" @click="handleBatchReanalyzeImages">批量识图</el-button>
        <el-button type="warning" size="small" :loading="batchReclassifyLoading" @click="handleBatchReclassify">批量重新分类</el-button>
        <el-button type="primary" size="small" :loading="batchExtractLoading" @click="handleBatchExtractSignals">批量抽取信号</el-button>
        <el-button type="primary" size="small" plain @click="rootSignalBackfillDialog = true">根因信号回刷</el-button>
        <el-button type="success" size="small" :loading="batchApproveLoading" @click="handleBatchApprove">批量通过</el-button>
        <el-button type="danger" size="small" :loading="batchRejectLoading" @click="handleBatchReject">批量拒绝</el-button>
        <el-button type="info" size="small" :loading="batchSetOwnerLoading" @click="handleBatchSetReviewOwner">设置审核责任人</el-button>
        <el-button type="warning" size="small" :loading="batchSetUnpublishableLoading" @click="handleBatchSetUnpublishable">设为无法发布</el-button>
        <el-button size="small" @click="selectedEntries = []">取消选择</el-button>
      </div>
      <el-table
        :data="entries"
        row-key="id"
        style="width: 100%"
        size="small"
        border
        allow-drag-last-column
        ref="kbdTableRef"
        class="kbd-table"
        @sort-change="handleSortChange"
        @selection-change="(rows: KbdEntry[]) => selectedEntries = rows"
        @header-dragend="handleHeaderDragEnd"
      >
        <el-table-column type="selection" width="40" />
        <!-- 案例 ID -->
        <el-table-column label="案例 ID" width="84" prop="support_id" sortable="custom">
          <template #default="{ row }">
            <span v-if="row.metadata?.is_test_sample">{{ row.support_id }}</span>
            <a v-else :href="makeSupportUrl(row.support_id)" target="_blank" rel="noopener noreferrer" class="support-link">
              {{ row.support_id }}
            </a>
          </template>
        </el-table-column>

        <!-- 标题 -->
        <el-table-column label="标题" min-width="320">
          <template #default="{ row }">
            <span class="entry-title">{{ row.title }}</span>
            <el-tag
              v-if="row.metadata?.sample_suite"
              size="small"
              type="info"
              style="margin-left: 8px"
              :title="row.metadata.sample_suite"
            >{{ row.metadata.sample_suite_label || row.metadata.sample_suite }}</el-tag>
            <el-tag
              v-if="row.metadata?.sample_entry_mode === 'semantic_fallback'"
              size="small"
              type="warning"
              effect="plain"
              style="margin-left: 6px"
              :title="row.metadata.sample_description || ''"
            >语义入口兜底</el-tag>
          </template>
        </el-table-column>

        <!-- AI 分类 -->
        <el-table-column label="AI 分类" width="220" prop="ai_category_id" sortable="custom" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="category-tag">{{ row.ai_category_label || row.ai_category_id || '—' }}</span>
          </template>
        </el-table-column>

        <!-- 置信度 -->
        <el-table-column label="置信度" width="90" align="center" prop="ai_category_conf" sortable="custom">
          <template #default="{ row }">
            <span
              :style="{ color: confidenceColor(row.ai_category_conf), fontWeight: 'bold' }"
            >
              {{ confidenceLabel(row.ai_category_conf) }}
            </span>
            <el-tag
              v-if="row.ai_category_conf !== null && row.ai_category_conf < 0.5"
              type="warning" size="small" style="margin-left: 4px"
            >低</el-tag>
          </template>
        </el-table-column>

        <!-- 状态 -->
        <el-table-column label="状态" width="80" align="center" prop="status" sortable="custom">
          <template #default="{ row }">
            <el-tooltip
              v-if="row.status === 'unpublishable' && row.unpublishable_reason"
              :content="row.unpublishable_reason"
              placement="top"
              :show-after="300"
            >
              <el-tag
                type="info"
                size="small"
                style="cursor: help;"
              >{{ statusLabel(row.status) }}</el-tag>
            </el-tooltip>
            <el-tag
              v-else
              :type="row.status === 'published' ? 'success' :
                     row.status === 'rejected'  ? 'danger'  :
                     row.status === 'archived'  ? 'info'    : 'warning'"
              size="small"
            >{{ statusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>

        <!-- 导入时间 -->
        <el-table-column label="导入时间" width="140" prop="updated_at" sortable="custom">
          <template #default="{ row }">{{ formatDate(row.updated_at) }}</template>
        </el-table-column>

        <!-- 图片数 -->
        <el-table-column label="图片" width="80" align="center" prop="image_count" sortable="custom">
          <template #default="{ row }">
            <span>{{ imageTotal(row) }}</span>
            <span v-if="imageOcrOk(row) < imageTotal(row)" style="color: var(--el-color-warning); margin-left: 2px">
              ({{ imageOcrOk(row) }})
            </span>
          </template>
        </el-table-column>
        <!-- 生产者信号数 -->
        <el-table-column label="生产者信号" width="90" align="center" prop="signal_count" sortable="custom">
          <template #default="{ row }">
            <span class="signal-count-producer">{{ producerSignalCount(row) }}</span>
          </template>
        </el-table-column>
        <!-- 消费者信号数 -->
        <el-table-column label="消费者信号" width="90" align="center" prop="signal_count" sortable="custom">
          <template #default="{ row }">
            <span class="signal-count-consumer">{{ consumerSignalCount(row) }}</span>
          </template>
        </el-table-column>
        <!-- 审核责任人 -->
        <el-table-column label="审核责任人" width="120" prop="review_owner_id" sortable="custom">
          <template #default="{ row }">
            <span>{{ getReviewOwnerName(row.review_owner_id) }}</span>
          </template>
        </el-table-column>
        <!-- 操作 -->
        <el-table-column label="操作" width="260" fixed="right">
          <template #default="{ row }">
            <div class="action-btn-group">
            <el-button type="info" size="small" text @click="openDetailDialog(row)">详情</el-button>
            <el-button type="primary" size="small" text @click="openEditDialog(row)">编辑</el-button>
            <template v-if="row.status === 'draft'">
              <el-button type="success" size="small" text @click="handleApprove(row)">通过</el-button>
              <el-button type="danger" size="small" text @click="openRejectDialog(row)">拒绝</el-button>
              <el-button type="warning" size="small" text @click="handleSetUnpublishable(row)">无法发布</el-button>
            </template>
            <template v-else-if="row.status === 'rejected'">
              <el-button type="warning" size="small" text @click="handleRepublish(row)">重新发布</el-button>
              <el-button type="info" size="small" text @click="handleRevertToDraft(row)">退回草稿</el-button>
            </template>
            <template v-else-if="row.status === 'published'">
              <el-button type="danger" size="small" text @click="handleArchive(row)">删除（归档）</el-button>
              <el-button type="info" size="small" text @click="handleRevertToDraft(row)">退回草稿</el-button>
            </template>
            <template v-else>
              <el-button type="info" size="small" text @click="handleRevertToDraft(row)">退回草稿</el-button>
            </template>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-wrapper">
        <el-pagination
          background
          layout="total, sizes, prev, pager, next"
          :total="total"
          :page-sizes="[20, 30, 40, 50, 60, 70, 80, 90, 100]"
          :page-size="catPageSize"
          :current-page="catPage"
          @current-change="handleCatPageChange"
          @size-change="(size: number) => { catPageSize = size; catPage = 1; fetchPending() }"
        />
      </div>
    </el-card>

    <!-- 详情弹窗 -->
    <el-dialog
      v-model="detailDialogVisible"
      width="90%"
      class="premium-dialog"
      :fullscreen="detailFullscreen"
      draggable
      align-center
      :close-on-click-modal="false"
    >
      <template #header>
        <div class="custom-dialog-header" style="display: flex; justify-content: space-between; align-items: center; width: 100%; padding-right: 32px; box-sizing: border-box;">
          <span class="el-dialog__title">KBD 条目详情</span>
          <el-button
            type="info"
            text
            circle
            :icon="FullScreen"
            class="fullscreen-toggle-btn"
            @click="detailFullscreen = !detailFullscreen"
            title="切换全屏"
          />
        </div>
      </template>
      <template v-if="detailEntry">
        <el-alert
          v-if="detailEntry.status === 'published'"
          type="info"
          :closable="false"
          show-icon
          title="当前生效版继续由 Agent 使用；已发布维护将通过独立工作稿完成，普通保存不会再静默热发布。"
          style="margin-bottom: 12px"
        />
        <!-- 基本信息 -->
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="案例 ID">
            <a :href="makeSupportUrl(detailEntry.support_id)" target="_blank" rel="noopener noreferrer" class="support-link">
              {{ detailEntry.support_id }}
              <el-icon style="font-size: 11px; margin-left: 3px"><Link /></el-icon>
            </a>
          </el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tooltip
              v-if="detailEntry.status === 'unpublishable' && detailEntry.unpublishable_reason"
              :content="detailEntry.unpublishable_reason"
              placement="top"
              :show-after="300"
            >
              <el-tag
                type="info"
                size="small"
                style="cursor: help;"
              >无法发布</el-tag>
            </el-tooltip>
            <el-tag
              v-else
              :type="detailEntry.status === 'published' ? 'success' :
                     detailEntry.status === 'rejected'  ? 'danger'  :
                     detailEntry.status === 'archived'  ? 'info'    : 'warning'"
              size="small"
            >{{ statusLabel(detailEntry.status) }}</el-tag>
            <div v-if="detailEntry.status === 'unpublishable' && detailEntry.unpublishable_reason" style="margin-top: 8px; color: #909399; font-size: 12px;">
              <strong>审核备注：</strong>{{ detailEntry.unpublishable_reason }}
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="标题" :span="2">
            <strong>{{ detailEntry.title }}</strong>
          </el-descriptions-item>

          <!-- AI 分类 -->
          <el-descriptions-item label="AI 建议分类">
            <el-tag v-if="detailEntry.ai_category_id" type="primary" size="small">
              {{ detailEntry.ai_category_label || detailEntry.ai_category_id }}
            </el-tag>
            <span v-else class="text-muted">—</span>
            <span
              v-if="detailEntry.ai_category_conf !== null"
              :style="{ marginLeft: '8px', color: confidenceColor(detailEntry.ai_category_conf) }"
            >{{ confidenceLabel(detailEntry.ai_category_conf) }}</span>
            <el-button
              v-if="detailEntry.status !== 'published'"
              type="warning"
              size="small"
              style="margin-left: 8px;"
              :loading="reclassifyLoading === detailEntry.id"
              :disabled="!canEditCurrent"
              @click="handleReclassify(detailEntry)"
              title="重新分类"
            >
              <el-icon style="font-size: 14px;"><Refresh /></el-icon>
              重新分类
            </el-button>
            <el-tag
              v-if="detailEntry.ai_category_conf !== null && detailEntry.ai_category_conf < 0.5"
              type="warning" size="small" style="margin-left: 4px"
            >需人工重新分类</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="确认分类（可修改）">
            <el-select
              v-model="editableCategoryId"
              size="small"
              filterable
              clearable
              placeholder="选择或搜索分类（仅叶子，如 虚拟机-001）"
              style="width: 280px"
              :loading="categoriesLoading"
              :disabled="!canEditCurrent"
            >
              <el-option
                v-for="cat in leafCategoryOptions"
                :key="cat.code"
                :value="cat.code"
                :label="`${cat.code}  ${cat.name}`"
              >
                <span style="font-family:monospace;color:#606266;font-size:12px">{{ cat.code }}</span>
                <span style="margin-left:8px;color:#909399;font-size:12px">{{ cat.name }}</span>
              </el-option>
            </el-select>
          </el-descriptions-item>

          <el-descriptions-item v-if="detailEntry.ai_category_reason" label="AI 分类理由" :span="2">
            <span class="text-muted" style="font-size: 12px">{{ detailEntry.ai_category_reason }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <div class="section-block" v-loading="revisionLoading">
          <div class="section-header-row">
            <h4 class="section-title">版本、生效与发布前检查</h4>
            <el-button
              size="small"
              type="primary"
              plain
              :loading="signalReviewLoading"
              @click="reviewCurrentSignals()"
            >检查当前内容</el-button>
          </div>
          <el-alert
            v-if="detailEntry.status === 'published' && !detailEntry.maintenance_working"
            type="info"
            :closable="false"
            show-icon
            title="当前展示的是 Agent 生效版。要修改时请先创建维护工作稿；编辑期间 Agent 继续使用此版本。"
            style="margin-bottom: 10px"
          >
            <el-button type="primary" size="small" @click="createMaintenanceWorking">创建维护工作稿</el-button>
          </el-alert>
          <el-alert
            v-else-if="detailEntry.maintenance_working"
            type="warning"
            :closable="false"
            show-icon
            title="当前正在编辑维护工作稿；保存不会影响 Agent，只有点击“发布维护版”才会生效。"
            style="margin-bottom: 10px"
          />
          <el-descriptions :column="3" border size="small">
            <el-descriptions-item label="模型 Proposal">
              <span v-if="revisionState?.latest_proposal_revision_id">#{{ revisionState.latest_proposal_revision_id }}</span>
              <span v-else class="text-muted">首次编辑/发布时自动固化</span>
            </el-descriptions-item>
            <el-descriptions-item label="专家工作稿">
              <span v-if="revisionState?.working_revision_id">#{{ revisionState.working_revision_id }}</span>
              <span v-else class="text-muted">尚未修改</span>
            </el-descriptions-item>
            <el-descriptions-item label="Agent 当前生效">
              <span v-if="revisionState?.active_resource">
                runtime r{{ revisionState.active_resource.revision }} · {{ revisionState.active_resource.checksum.slice(0, 10) }}
              </span>
              <span v-else class="text-muted">未生效</span>
            </el-descriptions-item>
          </el-descriptions>
          <div class="section-hint" style="margin-top: 8px">
            保存只形成专家工作版本；只有“{{ detailEntry.maintenance_working ? '发布维护版' : '审核通过并发布' }}”才切换 Agent 生效版本。
            <template v-if="expertSignalEditSummary">
              当前专家稿相对 AI Proposal 修改 {{ expertSignalEditSummary.changed_signal_count }} 条关键信号。
            </template>
          </div>
          <div v-if="signalReview" class="expert-validation-panel" :class="`is-${signalReview.status}`">
            <div class="validation-summary">
              <span class="validation-icon">{{ signalReview.status === 'error' ? '✕' : signalReview.status === 'warning' ? '!' : '✓' }}</span>
              <div>
                <strong>{{ signalReview.status === 'ok' ? '发布前统一信号审查已通过' : `有 ${signalReview.issues.length} 项需要专家处理` }}</strong>
                <div class="section-hint">这里检查内容与参数契约，只显示可通过编辑当前 KBD 解决的问题；真实现场执行验证仍由 Agent 测试链路负责，平台部署状态不会混入专家待办。</div>
              </div>
            </div>
            <div v-for="issue in signalReview.issues" :key="`${issue.code}-${issue.location}`" class="validation-issue">
              <div class="validation-issue-content">
                <strong>{{ issue.message }}</strong>
                <el-button
                  v-if="reviewIssueSignal(issue)"
                  class="validation-signal-link"
                  type="primary"
                  text
                  size="small"
                  @click="handleReviewAction(issue)"
                >
                  问题关键信号：{{ signalLabel(reviewIssueSignal(issue)!.signal, reviewIssueSignal(issue)!.index) }}（{{ reviewIssueSignal(issue)!.signal.id }}）
                </el-button>
                <code>{{ issue.location }}</code>
              </div>
              <el-button
                v-if="reviewIssueSignal(issue) || issue.action?.type === 'edit_signal_role'"
                type="primary"
                size="small"
                @click="handleReviewAction(issue)"
              >定位并编辑</el-button>
            </div>
          </div>
        </div>

        <!-- 元数据面板 -->
        <div class="section-block">
          <h4 class="section-title">来源元数据</h4>
          <el-descriptions :column="3" border size="small">
            <template v-for="key in metaKeys" :key="key">
              <el-descriptions-item v-if="detailEntry.metadata[key]" :label="metaLabel(key)">
                {{ metaValue(detailEntry.metadata[key]) }}
              </el-descriptions-item>
            </template>
          </el-descriptions>
        </div>

        <!-- 根因信号面板（结论侧定位信号列表，与关键信号完全解耦） -->
        <div class="section-block">
          <div class="section-header-row">
            <h4 class="section-title">根因信号（结论侧定位信号 · {{ rootSignals.length }} 条）</h4>
            <div class="section-actions">
              <el-tag :type="rootSignalSummary.type" size="small">{{ rootSignalSummary.label }}</el-tag>
              <el-button
                size="small"
                :loading="rootSignalConflictLoading"
                :disabled="!rootSignals.length"
                title="按最新全库语料逐条重算冲突度（只读预览，不回写抽取快照）"
                @click="refreshRootSignalConflicts"
              >
                刷新冲突度
              </el-button>
              <el-button
                size="small"
                type="primary"
                plain
                :disabled="!canEditCurrent"
                title="逐条编辑/删除/新增根因信号（保存即全量替换，后端复用抽取同一硬门禁逐条校验）"
                @click="openRootSignalEditor"
              >
                编辑
              </el-button>
              <el-button
                type="warning"
                size="small"
                :loading="extractRootSignalLoading === detailEntry.id"
                title="用最新 Prompt 从整篇 KBD 抽取全部可确定根因的信号（不产生新版本，不影响发布盖章）"
                @click="handleExtractRootSignal(detailEntry)"
              >
                <el-icon style="font-size: 14px;"><Refresh /></el-icon>
                {{ rootSignals.length ? '重新抽取' : '抽取根因信号' }}
              </el-button>
            </div>
          </div>

          <el-alert
            v-if="!rootSignals.length"
            type="info" :closable="false" show-icon
            title="尚未抽取根因信号。它是结论侧定位锚点（一篇可有多条，理想每条全库唯一定位），与下方关键信号（现象侧采集）互不替代。"
          />
          <div v-else class="root-signal-list">
            <el-card
              v-for="(sig, idx) in rootSignals"
              :key="idx"
              class="root-signal-card"
              shadow="never"
              :header="'信号 ' + (idx + 1)"
            >
              <el-descriptions :column="2" border size="small">
                <el-descriptions-item label="锚点描述" :span="2">{{ sig.signal_text }}</el-descriptions-item>
                <el-descriptions-item label="形态">
                  <el-tag :type="sig.match_type === 'executable' ? 'success' : 'info'" size="small">
                    {{ sig.match_type === 'executable' ? 'executable（现场自动判定）' : 'text（证据流关键词包含）' }}
                  </el-tag>
                </el-descriptions-item>
                <el-descriptions-item v-if="closureDisplay(sig.closure_status)" label="闭环态">
                  <el-tag :type="closureDisplay(sig.closure_status)?.type" size="small" effect="plain">
                    {{ closureDisplay(sig.closure_status)?.label }}
                  </el-tag>
                </el-descriptions-item>
                <el-descriptions-item v-if="sig.requires?.length || sig.resolved_by?.length" label="变量闭环" :span="2">
                  <el-tag v-for="v in sig.requires" :key="v" size="small" effect="plain" style="margin: 0 6px 4px 0">{{ v }}</el-tag>
                  <span v-if="sig.resolved_by?.length" class="field-hint">来源：<span v-for="(rb, ri) in sig.resolved_by" :key="ri">{{ rb.var }}←{{ rb.by }}{{ rb.ref ? '(' + rb.ref + ')' : '' }} </span></span>
                </el-descriptions-item>
                <el-descriptions-item label="溯源层级">
                  <el-tag :type="sig.provenance?.trace_tier === 'content' ? 'warning' : 'success'" size="small" effect="plain">
                    {{ sig.provenance?.trace_tier === 'content' ? '整篇兑底（转人工复核）' : '根因主锚' }}
                  </el-tag>
                  <span class="field-hint">{{ sig.provenance?.source_section || '-' }}</span>
                </el-descriptions-item>
                <el-descriptions-item label="待人工复核">
                  <el-tag v-if="sig.provenance?.needs_review" type="warning" size="small">需复核</el-tag>
                  <span v-else>否</span>
                </el-descriptions-item>
                <el-descriptions-item label="冲突度">
                  <el-tag :type="conflictDisplay(distinctivenessLevel(sig)).type" size="small" effect="plain">
                    {{ conflictDisplay(distinctivenessLevel(sig)).label }}
                  </el-tag>
                </el-descriptions-item>
                <el-descriptions-item v-if="formatAcquire(sig)" label="现场采集" :span="2">
                  <code>{{ formatAcquire(sig) }}</code>
                </el-descriptions-item>
                <el-descriptions-item label="判定条件" :span="2">
                  <el-tag v-for="kw in matchKeywords(sig)" :key="kw" size="small" effect="plain" style="margin: 0 6px 4px 0">{{ kw }}</el-tag>
                  <span v-if="!matchKeywords(sig).length">-</span>
                  <span class="field-hint">模式 {{ sig.match?.mode || 'all' }}／类型 {{ sig.match?.type || 'keyword' }}</span>
                </el-descriptions-item>
                <el-descriptions-item label="冲突度（抽取快照）">
                  同类 {{ sig.distinctiveness?.category_conflicts ?? '-' }} ／ 全库 {{ sig.distinctiveness?.global_conflicts ?? '-' }}
                </el-descriptions-item>
                <el-descriptions-item label="冲突度（最新语料）">
                  <template v-if="rootSignalLiveConflicts && rootSignalLiveConflicts[idx]">
                    同类 {{ rootSignalLiveConflicts[idx].live?.category_conflicts ?? '-' }} ／ 全库 {{ rootSignalLiveConflicts[idx].live?.global_conflicts ?? '-' }}
                    <span class="field-hint">语料 {{ rootSignalLiveCorpusSize }} 篇</span>
                  </template>
                  <span v-else class="field-hint">点「刷新冲突度」按最新全库语料逐条重算</span>
                </el-descriptions-item>
                <el-descriptions-item label="证据原文" :span="2">{{ sig.provenance?.evidence || '-' }}</el-descriptions-item>
                <el-descriptions-item label="Prompt 版本" :span="2">
                  <code>{{ sig.prompt_revision || '-' }}</code>
                  <span class="field-hint">置信度 {{ sig.provenance?.confidence ?? '-' }}；admin 改 Prompt 后下一次抽取即生效（热加载）</span>
                </el-descriptions-item>
              </el-descriptions>
            </el-card>
          </div>

          <!-- 未纳入的候选：硬拒（不可闭环）与 L3 剪枝（同篇冗余）同列审计留痕 -->
          <el-alert
            v-if="rootSignalRejecteds.length"
            class="root-signal-rejected"
            type="warning" :closable="false" show-icon
            :title="rootSignalRejectedSummary"
          >
            <div class="root-signal-rejected-list">
              <div v-for="(rj, rjIdx) in rootSignalRejecteds" :key="rjIdx" class="root-signal-rejected-item">
                <span class="rejected-anchor">{{ rejectedAnchor(rj) || '（无锚点描述）' }}</span>
                <el-tag v-if="rejectedKind(rj) === 'pruned'" type="info" size="small" effect="plain">同篇冗余（已剪枝）</el-tag>
                <el-tag v-if="closureDisplay(rj.closure_status)" :type="closureDisplay(rj.closure_status)?.type" size="small" effect="plain">{{ closureDisplay(rj.closure_status)?.label }}</el-tag>
                <el-tag v-if="rj.reason_code" type="info" size="small">{{ rj.reason_code }}</el-tag>
                <span v-if="rj.redundant_with" class="field-hint">被更强信号覆盖：{{ rj.redundant_with }}</span>
                <span v-if="rj.unresolved?.length" class="field-hint">悬空变量：{{ rj.unresolved.join('、') }}</span>
                <span v-if="rj.literals?.length" class="field-hint">写死实体：<span v-for="(lit, li) in rj.literals" :key="li">{{ lit.value }}{{ lit.suggested_var ? '→' + lit.suggested_var : '' }} </span></span>
                <span v-if="rj.reason" class="field-hint">{{ rj.reason }}</span>
              </div>
            </div>
          </el-alert>
        </div>

        <!-- 关键信号面板（QKV / QFK 分组） -->
        <div class="section-block">
          <div class="section-header-row">
            <h4 class="section-title">关键信号（QKV / QFK）</h4>
            <div class="section-actions">
              <el-button size="small" :disabled="!canEditCurrent" @click="openSemanticProfileEditor()">语义入口画像</el-button>
              <el-dropdown :disabled="!canEditCurrent" @command="(tool: string) => addSignal(tool)">
                <el-button type="primary" size="small">新增信号</el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="qkv_task">任务信号 qkv_task</el-dropdown-item>
                    <el-dropdown-item command="qkv_alert">告警信号 qkv_alert</el-dropdown-item>
                    <el-dropdown-item command="qkv_dialog">弹框信号 qkv_dialog</el-dropdown-item>
                    <el-dropdown-item command="qkv_case_context">工单上下文 qkv_case_context（语义兜底）</el-dropdown-item>
                    <el-dropdown-item command="qkv_vm_console">控制台截图 qkv_vm_console（条件型）</el-dropdown-item>
                    <el-dropdown-item command="qkv_effect">效果验证 qkv_effect（条件型）</el-dropdown-item>
                    <el-dropdown-item divided command="qfk_var">变量检查 qfk_var</el-dropdown-item>
                    <el-dropdown-item command="qfk_log">日志检查 qfk_log</el-dropdown-item>
                    <el-dropdown-item command="qfk_system">系统检查 qfk_system</el-dropdown-item>
                    <el-dropdown-item command="qfk_service">服务检查 qfk_service</el-dropdown-item>
                    <el-dropdown-item command="qfk_vm">虚拟机检查 qfk_vm</el-dropdown-item>
                    <el-dropdown-item command="qfk_network">网络检查 qfk_network</el-dropdown-item>
                    <el-dropdown-item command="qfk_storage">存储检查 qfk_storage</el-dropdown-item>
                    <el-dropdown-item command="qfk_hardware">硬件检查 qfk_hardware</el-dropdown-item>
                    <el-dropdown-item command="qfk_platform">平台检查 qfk_platform</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
              <el-button
                size="small"
                :icon="Upload"
                :disabled="!canEditCurrent"
                title="粘贴或上传信号 JSON，仅追加到当前信号列表"
                @click="openImportSignalsDialog"
              >
                导入信号
              </el-button>
              <el-button
                v-if="detailEntry.status !== 'published'"
                type="warning"
                size="small"
                :loading="reextractSignalsLoading === detailEntry.id"
                :disabled="!canEditCurrent"
                @click="handleReextractSignals(detailEntry)"
                title="用最新 Prompt 重新抽取关键信号抽取"
              >
                <el-icon style="font-size: 14px;"><Refresh /></el-icon>
                重新抽取
              </el-button>
            </div>
          </div>

          <el-alert
            v-if="signalList.length === 0 && !activeSemanticProfile"
            type="info" :closable="false" show-icon
            title="仅案例推荐：无信号案例也可审核发布，按标题和问题描述匹配。无需填写语义画像；不会自动确认根因或生成采集资源。抽取异常与待复核拒绝候选仍需先处理。"
          />
          <section v-if="activeSemanticProfile" class="semantic-entry-contract">
            <div class="semantic-entry-header">
              <el-alert
                type="info" :closable="false" show-icon
                :title="`语义入口契约：${semanticCapabilityLabel(activeSemanticProfile.diagnosis_capability)}。仅在任务、告警、弹框均确认未命中后，才按工单描述参与候选。`"
              />
              <el-button
                size="small" type="danger" plain :loading="semanticSaving" :disabled="!canEditCurrent"
                @click="deleteSemanticEntry"
              >删除语义入口</el-button>
            </div>
            <el-descriptions :column="2" border size="small" class="semantic-entry-summary">
              <el-descriptions-item label="入口信号">
                <code>qkv_case_context</code>（只读取工单事实，不执行命令、不推断目标）
              </el-descriptions-item>
              <el-descriptions-item label="诊断能力">
                <el-tag :type="activeSemanticProfile.diagnosis_capability === 'executable' ? 'success' : 'warning'" size="small">
                  {{ semanticCapabilityLabel(activeSemanticProfile.diagnosis_capability) }}
                </el-tag>
              </el-descriptions-item>
              <el-descriptions-item label="标准症状" :span="2">
                <el-tag v-for="item in activeSemanticProfile.canonical_symptoms" :key="item" size="small" style="margin: 0 6px 4px 0">{{ item }}</el-tag>
              </el-descriptions-item>
              <el-descriptions-item label="正向锚点">
                <el-tag v-for="item in activeSemanticProfile.positive_anchors" :key="item" type="success" effect="plain" size="small" style="margin: 0 6px 4px 0">{{ item }}</el-tag>
              </el-descriptions-item>
              <el-descriptions-item label="排除锚点">
                <template v-if="activeSemanticProfile.exclusion_anchors?.length">
                  <el-tag v-for="item in activeSemanticProfile.exclusion_anchors" :key="item" type="danger" effect="plain" size="small" style="margin: 0 6px 4px 0">{{ item }}</el-tag>
                </template>
                <span v-else>无</span>
              </el-descriptions-item>
              <el-descriptions-item label="后续消费者采集" :span="2">
                <template v-if="semanticConsumerSignals.length">
                  <el-tag v-for="signal in semanticConsumerSignals" :key="signal.id" type="primary" effect="plain" size="small" style="margin: 0 6px 4px 0">
                    {{ signal.id }} · {{ sigTool(signal) }}
                  </el-tag>
                </template>
                <span v-else class="field-hint">无可执行消费者：本案例不进入自动执行链路，命中后只请求人工补充证据。</span>
              </el-descriptions-item>
              <el-descriptions-item label="适用范围" :span="2">
                <template v-if="semanticScope.length">
                  <div v-for="scope in semanticScope" :key="scope.field" class="semantic-scope-row">
                    <span class="semantic-scope-key">{{ scope.label }}</span>
                    <el-tag v-for="item in scope.values" :key="item" type="info" effect="plain" size="small">{{ item }}</el-tag>
                  </div>
                  <span class="field-hint">留空表示不限；填写后客户侧缺少对应信息会阻止执行。</span>
                </template>
                <span v-else class="field-hint">不限（留空表示适用所有产品与版本）</span>
              </el-descriptions-item>
              <el-descriptions-item label="高置信语义推荐" :span="2">
                <template v-if="semanticRecommendation?.enabled">
                  <el-tag type="success" effect="plain" size="small">已启用</el-tag>
                  <span class="field-hint" style="margin-left: 8px">
                    第一名达 {{ semanticRecommendation.minimum_score }} 分且领先第二名 {{ semanticRecommendation.minimum_margin }} 分才展示推荐（仅为方向建议，不是根因结论）。
                  </span>
                </template>
                <span v-else class="field-hint">未启用（不主动展示推荐，仅按澄清问题收敛候选）</span>
              </el-descriptions-item>
            </el-descriptions>
            <div v-if="semanticConsumerSignals.length" class="semantic-entry-inputs">
              <strong>语义命中后的必填输入</strong>
              <span class="field-hint">这些值只能由用户填写或从已授权对象范围选择；入口信号不会自行推断。</span>
              <el-table :data="semanticRequiredInputs" size="small" border empty-text="本样例的消费者不依赖额外目标变量">
                <el-table-column prop="name" label="变量" width="140"><template #default="{ row }"><code>{{ row.name }}</code></template></el-table-column>
                <el-table-column prop="type" label="类型" width="110" />
                <el-table-column prop="description" label="填写方式" />
              </el-table>
            </div>
            <div v-if="semanticEvidenceFields.length" class="semantic-entry-inputs">
              <strong>结构化补证据字段</strong>
              <span class="field-hint">客户侧按字段提交，运行时只认结构化提交，不猜测自由文本。</span>
              <el-table :data="semanticEvidenceFields" size="small" border>
                <el-table-column prop="label" label="客户可见字段" min-width="160">
                  <template #default="{ row }">
                    {{ row.label }}
                    <code class="semantic-field-id">{{ row.id }}</code>
                  </template>
                </el-table-column>
                <el-table-column label="是否必填" width="100">
                  <template #default="{ row }">{{ row.required === false ? '选填' : '必填' }}</template>
                </el-table-column>
                <el-table-column label="填写方式" width="110">
                  <template #default="{ row }">{{ semanticInputTypeLabel(row.input_type) }}</template>
                </el-table-column>
                <el-table-column prop="placeholder" label="输入提示" />
              </el-table>
            </div>
            <div v-if="activeSemanticProfile.manual_evidence_request?.length" class="semantic-entry-inputs">
              <strong>未命中或信息不足时，请补充</strong>
              <ul><li v-for="item in activeSemanticProfile.manual_evidence_request" :key="item">{{ item }}</li></ul>
            </div>
            <div v-if="semanticDisambiguation.length" class="semantic-entry-inputs">
              <strong>语义澄清问题</strong>
              <span class="field-hint">推荐门槛未满足时启用；选项只影响候选收敛方向，不会作为执行变量。</span>
              <ul class="semantic-question-list">
                <li v-for="question in semanticDisambiguation" :key="question.id">
                  {{ question.question }}
                  <el-tag
                    v-for="choice in question.choices"
                    :key="choice.id"
                    :type="choice.effect === 'exclude' ? 'danger' : choice.effect === 'neutral' ? 'info' : 'success'"
                    effect="plain"
                    size="small"
                    style="margin-left: 6px"
                  >{{ choice.label }}（{{ choice.effect === 'exclude' ? '排除' : choice.effect === 'neutral' ? '不影响' : '支持' }}）</el-tag>
                </li>
              </ul>
            </div>
            <div v-if="semanticClarifyingQuestions.length" class="semantic-entry-inputs">
              <strong>多篇都像时先问什么</strong>
              <span class="field-hint">每行一个有区分力的问题，运行时一次只问一组。</span>
              <ul><li v-for="item in semanticClarifyingQuestions" :key="item">{{ item }}</li></ul>
            </div>
            <el-collapse v-if="semanticRoutingExamples.length || semanticSourceEvidence.length" class="semantic-profile-audit">
              <el-collapse-item
                v-if="semanticRoutingExamples.length"
                :title="`画像回归正反例（${semanticRoutingExamples.length}）：只校验文字筛选，不证明根因`"
                name="routing"
              >
                <ul>
                  <li v-for="(example, index) in semanticRoutingExamples" :key="index">
                    <el-tag :type="example.expected_match ? 'success' : 'danger'" effect="plain" size="small">
                      {{ example.expected_match ? '应进入候选' : '应被排除' }}
                    </el-tag>
                    <span class="semantic-example-text">{{ example.description }}</span>
                  </li>
                </ul>
              </el-collapse-item>
              <el-collapse-item
                v-if="semanticSourceEvidence.length"
                :title="`原文依据关联（${semanticSourceEvidence.length}）：发布时逐字回查，正文改动即失效`"
                name="evidence"
              >
                <el-table :data="semanticSourceEvidence" size="small" border>
                  <el-table-column label="画像字段" width="170">
                    <template #default="{ row }">{{ semanticEvidencePathLabel(row.field_path) }}</template>
                  </el-table-column>
                  <el-table-column label="原文章节" width="120">
                    <template #default="{ row }">{{ semanticSourceSectionLabel(row.source_ref) }}</template>
                  </el-table-column>
                  <el-table-column prop="quote" label="引用原文" />
                </el-table>
              </el-collapse-item>
            </el-collapse>
          </section>
          <el-dialog v-model="semanticProfileDialogVisible" title="语义入口画像：先找方向，再用证据验证" width="840px" append-to-body destroy-on-close>
            <SemanticProfileEditor v-if="semanticProfileDialogVisible" :initial="semanticProfileDraft" :preview-initially-open="semanticProfilePreviewInitiallyOpen" :busy="semanticSaving" :preview="previewSemanticProfile" @save="saveSemanticProfile" @cancel="semanticProfileDialogVisible = false" />
          </el-dialog>

          <el-alert v-if="stagedSignalEditCount > 0" type="warning" :closable="false" show-icon>
            <template #title>
              已暂存 {{ stagedSignalEditCount }} 条信号的修改。可继续编辑其他信号；仅当整份 signals_json 都通过校验时才会统一保存。
            </template>
            <el-button text type="primary" size="small" @click="clearStagedSignalEdits">放弃全部暂存修改</el-button>
          </el-alert>
          <el-alert
            v-if="signalGenerationMetadata.status === 'stale'"
            type="error"
            :closable="false"
            show-icon
            title="正文、截图或工具契约已变化：当前 Signal/Contract 已过期，禁止自动执行；请重新抽取或完成人工复核。"
          />
          <div v-if="signalGenerationMetadata.model_id" class="proposal-summary">
            <span>AI Proposal：{{ signalGenerationMetadata.model_id }}</span>
            <el-tag
              size="small"
              :type="signalGenerationMetadata.status === 'stale' ? 'danger' : signalGenerationMetadata.status === 'manual_reviewed' ? 'success' : 'info'"
            >{{ signalGenerationMetadata.status === 'stale' ? '已过期' : signalGenerationMetadata.status === 'manual_reviewed' ? '已人工修改' : '当前 AI Proposal' }}</el-tag>
            <span v-if="expertSignalEditSummary">
              专家修改：{{ expertSignalEditSummary.changed_signal_count }} 条关键信号
            </span>
          </div>
          <details v-if="signalGenerationMetadata.generation_fingerprint" class="generation-trace-details">
            <summary>生成追溯详情</summary>
            <div><span>模型</span><code>{{ signalGenerationMetadata.model_id || '—' }}</code></div>
            <div><span>Prompt 版本</span><code>{{ signalGenerationMetadata.prompt_revision || '—' }}</code></div>
            <div><span>生成环境指纹</span><code>{{ signalGenerationMetadata.generation_fingerprint }}</code></div>
            <div class="field-hint">用于问题追溯和模型评估，审核时通常无需处理。</div>
          </details>
          <el-alert
            v-if="rejectedSignalCandidates.length > 0"
            type="warning"
            :closable="false"
            show-icon
            :title="`本轮有 ${rejectedSignalCandidates.length} 条候选未通过工程门禁，已保留原始候选与拒绝原因供复核。`"
          />
          <el-collapse v-if="rejectedSignalCandidates.length > 0" class="rejected-candidates">
            <el-collapse-item
              v-for="(item, index) in rejectedSignalCandidates"
              :key="`rejected-${index}`"
              :title="`拒绝候选 ${index + 1}`"
              :name="`rejected-${index}`"
            >
              <div class="rejected-candidate-reason">
                <el-tag
                  size="small"
                  :type="rejectedCandidatePresentation(item.reason_code).tagType"
                >{{ rejectedCandidatePresentation(item.reason_code).label }}</el-tag>
                <strong>{{ item.reason }}</strong>
              </div>
              <div class="field-hint">{{ rejectedCandidatePresentation(item.reason_code).guidance }}</div>
              <pre class="code rejected-candidate-json">{{ JSON.stringify(item.candidate, null, 2) }}</pre>
              <el-button type="primary" size="small" @click="restoreRejectedCandidate(item.candidate)">恢复并编辑</el-button>
            </el-collapse-item>
          </el-collapse>

          <div v-if="shouldSignalCount > 0" class="evidence-policy-editor">
            <div>
              <strong>增强证据规则</strong>
              <span>共 {{ shouldSignalCount }} 条，至少满足</span>
              <el-input-number v-model="minimumShouldCount" :min="0" :max="shouldSignalCount" size="small" :disabled="!canEditCurrent" />
              <span>条</span>
              <el-button type="primary" plain size="small" :disabled="!canEditCurrent" :loading="signalSaveLoading" @click="saveMinimumShouldRule">保存规则</el-button>
            </div>
            <div class="field-hint">0 表示这些证据可有可无；1 表示至少满足一条。若 qkv_alert 与 qkv_task 二选一，请都设为“增强证据”，并把这里设为 1。</div>
          </div>

          <!-- 生产者信号（QKV） -->
          <div class="signal-group">
            <div class="signal-group-title">生产者信号（QKV：采集事实或读取工单上下文；上下文信号不产出变量）</div>
            <el-empty v-if="producerSignals.length === 0" description="暂无生产者信号" :image-size="44" />
            <div
              v-for="item in producerSignals"
              :id="signalDomId(signalStableId(item.sig, item.origIdx))"
              :key="signalStableId(item.sig, item.origIdx)"
              class="signal-card"
              :class="{ 'is-focused': focusedSignalId === signalStableId(item.sig, item.origIdx) }"
            >
              <div class="signal-card-head">
                <el-tag size="small" type="success">{{ sigTool(item.sig) || 'qkv' }}</el-tag>
                <el-tag v-if="capabilityStatus(sigTool(item.sig)) !== 'declared'" size="small" type="danger" effect="plain">能力未声明，请更换采集类型</el-tag>
                <el-tag size="small" effect="plain">{{ sigRoleLabel(item.sig) }}</el-tag>
                <el-tag v-if="signalReviewTag(item.sig)" size="small" :type="signalReviewTag(item.sig)!.type">{{ signalReviewTag(item.sig)!.label }}</el-tag>
                <el-tag v-if="hasStagedSignalEdit(item.sig, item.origIdx)" size="small" type="warning" effect="plain">已暂存</el-tag>
                <div class="signal-card-actions">
                  <el-button text size="small" :disabled="!canEditCurrent || item.origIdx === 0" @click="moveSignal(item.origIdx, -1)">上移</el-button>
                  <el-button text size="small" :disabled="!canEditCurrent || item.origIdx === signalList.length - 1" @click="moveSignal(item.origIdx, 1)">下移</el-button>
                  <el-button text size="small" :disabled="!canEditCurrent" @click="duplicateSignal(item.origIdx)">复制</el-button>
                  <el-button text size="small" title="复制该信号的 JSON，可粘贴到其他 KBD 导入" @click="copySignalJson(item.sig)">复制 JSON</el-button>
                  <el-button text type="primary" size="small" @click="openSignalDryRun(item.sig, item.origIdx)">{{ sigTool(item.sig) === 'qkv_case_context' ? '路由试运行' : '试运行' }}</el-button>
                  <el-button text type="danger" size="small" :disabled="!canEditCurrent" @click="deleteSignal(item.origIdx)">删除</el-button>
                  <el-button v-if="editingSignalIndex !== item.origIdx" text type="primary" size="small" :disabled="!canEditCurrent" @click="startEditSignal(item.origIdx)">编辑</el-button>
                  <template v-else>
                    <el-button text size="small" @click="cancelEditSignal">取消</el-button>
                    <el-button text type="primary" size="small" :loading="signalSaveLoading" @click="saveSignalEdit">保存</el-button>
                  </template>
                </div>
              </div>
              <div class="signal-card-body">
                <div v-if="editingSignalIndex !== item.origIdx">
                  <div class="signal-row"><span class="signal-k">说明</span><span class="signal-v">{{ sigArgs(item.sig).instruction || '—' }}</span></div>
                  <div v-if="sigTool(item.sig) === 'qkv_vm_console'" class="signal-row"><span class="signal-k">目标对象</span><span class="signal-v code">{{ sigArgs(item.sig).host || '—' }} / VM {{ sigArgs(item.sig).vm_id || '—' }}</span></div>
                  <div v-else-if="sigTool(item.sig) === 'qkv_effect'" class="signal-row"><span class="signal-k">期望锚点</span><span class="signal-v code">{{ effectExpectationSummary(sigArgs(item.sig).expectation) }}</span></div>
                  <div v-else class="signal-row"><span class="signal-k">关键字</span><span class="signal-v">{{ sigArgs(item.sig).keyword || '—' }}</span></div>
                  <div class="signal-row">
                    <span class="signal-k">产出变量</span>
                    <div class="signal-v">
                      <div v-if="(sigOrch(item.sig).produces || []).length" class="produces-preview-list">
                        <div v-for="(p, pIdx) in sigOrch(item.sig).produces" :key="pIdx" class="produce-preview-chip">
                          <!-- alias 存在时：显示 alias（→name），强调运行时 effective key；否则只显示 name -->
                          <span class="produce-name" :title="p.alias ? `变量名：${p.name}，运行时 key：${effectiveProduceKey(p)}` : undefined">
                            <template v-if="p.alias">
                              <span class="produce-alias-key">{{ effectiveProduceKey(p) }}</span>
                              <span class="produce-alias-arrow">→</span>
                              <span class="produce-catalog-name">{{ p.name }}</span>
                            </template>
                            <template v-else>{{ p.name }}</template>
                          </span>
                          <span v-if="p.path" class="produce-path" title="取值路径"><code>{{ p.path }}</code></span>
                        </div>
                        <!-- 若产出 END，右侧自动展示派生的 DATE 芯片 -->
                        <div
                          v-if="(sigOrch(item.sig).produces || []).some((p: any) => p.name === 'END') && !(sigOrch(item.sig).produces || []).some((p: any) => p.name === 'DATE')"
                          class="produce-preview-chip is-derived"
                          title="由 END 自动派生（YYYY-MM-DD），供下游 qfk_log 日志轮转检索使用"
                        >
                          <span class="produce-name">
                            <span class="produce-catalog-name">DATE</span>
                            <span class="derived-badge-sub">派生</span>
                          </span>
                          <span class="produce-path" title="自动派生规则"><code>derive(END, 'YYYY-MM-DD')</code></span>
                        </div>
                      </div>
                      <span v-else class="text-muted">—</span>
                    </div>
                  </div>
                  <div v-if="(sigOrch(item.sig).output_processing || []).length" class="signal-row">
                    <span class="signal-k">变量处理</span>
                    <div class="signal-v">
                      <div class="output-processing-preview-list">
                        <div
                          v-for="(processing, procIdx) in sigOrch(item.sig).output_processing"
                          :key="processing.id || procIdx"
                          class="output-processing-preview-chip"
                          :class="processing.mode === 'assert' ? 'is-assert' : 'is-derive'"
                          :title="formatOutputProcessingFullText(processing)"
                        >
                          <template v-if="processing.mode === 'assert'">
                            <span class="op-mode-tag is-assert">判断</span>
                            <span class="op-input code">{{ processing.input || '—' }}</span>
                            <span class="op-condition code">{{ formatAssertSummary(processing) }}</span>
                            <span v-if="processing.match?.expected === false" class="op-extra-badge is-negate">应不满足</span>
                          </template>
                          <template v-else>
                            <span class="op-mode-tag is-derive">提取</span>
                            <span class="op-input code">{{ processing.input || '—' }}</span>
                            <span class="op-arrow">→</span>
                            <span class="op-extract-detail">{{ formatDeriveExtractSummary(processing) }}</span>
                            <span class="op-arrow">→</span>
                            <span class="op-target-var">
                              <strong>{{ processing.name || processing.target_variable || '未命名' }}</strong>
                              <code v-if="processing.type" class="op-type">({{ processing.type }})</code>
                            </span>
                          </template>
                        </div>
                      </div>
                    </div>
                  </div>
                  <!-- 来源证据固定在信号卡片最后：它是只读溯源，不应打断专家对可执行字段的阅读。 -->
                  <details class="signal-evidence-details">
                    <summary>来源证据（默认收起，不参与编辑）</summary>
                    <div class="signal-row"><span class="signal-k">证据来源</span><span class="signal-v code">{{ sigSourceRefs(item.sig).join('、') || sigProvenance(item.sig).source_section || '—' }}</span></div>
                    <div class="signal-row"><span class="signal-k">证据原文</span><span class="signal-v">{{ sigProvenance(item.sig).evidence || '—' }}</span></div>
                  </details>
                </div>
                <div v-else>
                  <div class="signal-edit-mode-bar">
                    <el-radio-group :model-value="signalEditMode" size="small" @change="onSignalEditModeChange">
                      <el-radio-button value="form">表单编辑</el-radio-button>
                      <el-radio-button value="json">JSON 显式编辑</el-radio-button>
                    </el-radio-group>
                    <div v-if="signalEditMode === 'json'" class="json-actions">
                      <el-button size="small" text type="primary" @click="formatSignalJson">格式化 JSON</el-button>
                      <el-button size="small" text @click="resetSignalJson">重置为表单</el-button>
                    </div>
                  </div>

                  <template v-if="signalEditMode === 'json'">
                    <div class="signal-json-container">
                      <el-input
                        v-model="signalJsonDraft"
                        type="textarea"
                        :rows="16"
                        spellcheck="false"
                        class="signal-json-textarea"
                        placeholder="在此直接编辑单条信号的 JSON 结构..."
                        @input="signalJsonError = null"
                      />
                      <el-alert
                        v-if="signalJsonError"
                        :title="signalJsonError"
                        type="error"
                        :closable="false"
                        show-icon
                        class="signal-json-error-alert"
                      />
                      <div class="field-hint">
                        JSON 显式编辑模式：可直接定义 acquire（工具与参数）、orchestrate（变量生产/依赖）、role 等完整契约。
                      </div>
                    </div>
                  </template>
                  <template v-else>
                    <div class="signal-row"><span class="signal-k">说明</span><el-input v-model="signalEditDraft.acquire.args.instruction" size="small" type="textarea" :rows="2" placeholder="信号说明，如 镜像文件占用检查" /></div>
                    <div class="field-hint">信号语义说明：用自然语言描述这个采集做什么（如「镜像文件占用检查」），是人类可读标题，不是匹配条件</div>
                    <div class="signal-row"><span class="signal-k">证据作用</span><el-select v-model="signalEditDraft.role" size="small"><el-option label="必要证据（必须满足）" value="must" /><el-option label="增强证据（按门槛满足）" value="should" /><el-option label="排除证据（出现即排除）" value="exclude" /><el-option label="上下文证据（执行但不参与结论）" value="context" /></el-select></div>
                    <div class="signal-row signal-type-row"><span class="signal-k">采集类型</span><el-select :model-value="sigTool(signalEditDraft)" size="small" @change="onSignalToolChange"><el-option label="任务 qkv_task" value="qkv_task" /><el-option label="告警 qkv_alert" value="qkv_alert" /><el-option label="弹框 qkv_dialog" value="qkv_dialog" /><el-option label="工单上下文 qkv_case_context" value="qkv_case_context" /><el-option label="控制台截图 qkv_vm_console" value="qkv_vm_console" /><el-option label="效果验证 qkv_effect" value="qkv_effect" /></el-select><span class="signal-nature">{{ qkvNatureLabel(sigTool(signalEditDraft)) }}</span></div>
                    <template v-if="sigTool(signalEditDraft) === 'qkv_vm_console'">
                      <div class="signal-row"><span class="signal-k">宿主机</span><el-input v-model="signalEditDraft.acquire.args.host" size="small" placeholder="{{HOST}} 或 Inventory 规范化节点标识" /></div>
                      <div class="signal-row"><span class="signal-k">虚拟机 ID</span><el-input v-model="signalEditDraft.acquire.args.vm_id" size="small" placeholder="{{VM_ID}} 或精确数值 VMID" /></div>
                      <div class="signal-row"><span class="signal-k">采集模式</span><span class="signal-v code">baseline_then_optional_wake（固定）</span></div>
                      <div class="signal-row"><span class="signal-k">目标变量来源</span>
                        <div>
                          <div v-for="item in vmConsoleTargetSources()" :key="item.variable" style="margin-bottom: 2px">
                            <el-tag :type="item.ok ? 'success' : 'danger'" size="small">{{ item.variable }}</el-tag>
                            <span style="margin-left: 6px; font-size: 12px" :style="{ color: item.ok ? 'var(--el-text-color-secondary)' : 'var(--el-color-danger)' }">{{ item.source }}</span>
                          </div>
                        </div>
                      </div>
                      <div class="field-hint">条件型实时视觉生产者：必须先具备可信 HOST 与 VM_ID（在验证规则的外部变量中声明，或由上游生产者产出）。截图为代码固定操作；近黑唤醒（sendkey down）属受控交互，运行时必须用户确认。编辑器不提供命令、路径或按键字段。</div>
                    </template>
                    <template v-else-if="sigTool(signalEditDraft) === 'qkv_effect'">
                      <div class="signal-row"><span class="signal-k">使用模式</span><el-select v-model="signalEditDraft.acquire.args.usage" size="small" @change="onEffectUsageChange"><el-option label="操作后效果验证" value="remediation_verify" /><el-option label="S1 症状确认" value="symptom_confirm" /></el-select></div>
                      <div class="signal-row"><span class="signal-k">观测通道</span><el-select :model-value="signalEditDraft.acquire.args.expectation.observation.tool" size="small" @change="onEffectObservationToolChange"><el-option label="告警再查询 qkv_alert" value="qkv_alert" /><el-option label="任务再查询 qkv_task" value="qkv_task" /><el-option label="弹框再查询 qkv_dialog" value="qkv_dialog" /><el-option label="控制台画面 qkv_vm_console" value="qkv_vm_console" /><el-option label="存储快照 qfk_storage" value="qfk_storage" /></el-select></div>
                      <template v-if="signalEditDraft.acquire.args.expectation.observation.tool === 'qfk_storage'">
                        <div class="signal-row"><span class="signal-k">存储查询命令</span><el-input v-model="signalEditDraft.acquire.args.expectation.observation.args.command" size="small" placeholder="受控 acli storage 子命令" /></div>
                        <div class="signal-row"><span class="signal-k">资源选择器</span><el-input v-model="signalEditDraft.acquire.args.expectation.observation.args.resource_keyword" size="small" placeholder="迁移目标存储对象" /></div>
                      </template>
                      <div v-else class="signal-row"><span class="signal-k">观测关键字</span><el-input v-model="signalEditDraft.acquire.args.expectation.observation.args.keyword" size="small" placeholder="观测原语查询关键字，如 内存不足" /></div>
                      <div class="signal-row"><span class="signal-k">判定方式</span><el-select v-model="signalEditDraft.acquire.args.expectation.matcher.type" size="small"><el-option label="存在性 exists" value="exists" /><el-option label="布尔值 boolean" value="boolean" /><el-option label="关键字 keyword" value="keyword" /><el-option label="正则 regex" value="regex" /><el-option label="状态 state" value="state" /><el-option label="数值阈值 threshold" value="threshold" /><el-option label="差值 delta" value="delta" /><el-option label="趋势 trend" value="trend" /></el-select></div>
                      <div class="signal-row"><span class="signal-k">期望方向</span><el-select v-model="signalEditDraft.acquire.args.expectation.matcher.expected" size="small"><el-option label="应出现（expected=true）" :value="true" /><el-option label="应消失（expected=false，负证据）" :value="false" /></el-select></div>
                      <div class="signal-row"><span class="signal-k">稳定窗口（秒）</span><el-input-number v-model="signalEditDraft.acquire.args.expectation.settle_seconds" :min="0" :max="3600" size="small" /></div>
                      <div class="signal-row"><span class="signal-k">复核窗口（秒）</span><el-input-number v-model="signalEditDraft.acquire.args.expectation.window_seconds" :min="60" :max="86400" size="small" /></div>
                      <div class="signal-row"><span class="signal-k">复核次数</span><el-input-number v-model="signalEditDraft.acquire.args.expectation.max_recheck" :min="0" :max="5" size="small" /></div>
                      <div class="signal-row"><span class="signal-k">监控输出变化</span><el-switch :model-value="Boolean(signalEditDraft.acquire.args.expectation.progress)" @change="onEffectProgressChange" /></div>
                      <div v-if="signalEditDraft.acquire.args.expectation.progress" class="signal-row"><span class="signal-k">停滞窗口（秒）</span><el-input-number v-model="signalEditDraft.acquire.args.expectation.progress.idle_after_seconds" :min="30" :max="signalEditDraft.acquire.args.expectation.window_seconds" size="small" /></div>
                      <div class="signal-row"><span class="signal-k">目标宿主机</span><el-input v-model="signalEditDraft.acquire.args.host" size="small" placeholder="{{HOST}} 或 Inventory 规范化节点标识" /></div>
                      <div class="field-hint">启用“监控输出变化”后，平台只比较已批准观测原语的输出指纹：首次为基线，变化表示任务仍在推进，连续无变化超过停滞窗口才判定 stalled。它不开放目录、路径或 Shell 字段；要监控存储文件须先有受控存储快照观测原语。</div>
                    </template>
                    <template v-else-if="sigTool(signalEditDraft) === 'qkv_case_context'">
                      <el-alert type="info" :closable="false" show-icon title="工单上下文信号不执行任何命令，也不产出 HOST、VM_ID 等目标变量。请在下方“语义入口画像”维护症状、正向锚点和补证据指引。" />
                    </template>
                    <div v-else class="signal-row"><span class="signal-k">关键字</span><el-input v-model="signalEditDraft.acquire.args.keyword" size="small" :placeholder="qkvKeywordPlaceholder(sigTool(signalEditDraft))" /></div>
                    <div v-if="sigTool(signalEditDraft) === 'qkv_alert'" class="field-hint">告警型关键字（acli alert get -k）：取自「分类基线 · 告警型故障」（标签以「告警」结尾），如 虚拟机CPU或内存占用过高告警、主机网口丢包告警、序列号过期告警。多个用逗号分隔</div>
                    <div v-else-if="sigTool(signalEditDraft) === 'qkv_task'" class="field-hint">任务失败型关键字（acli task get -k）：取自「分类基线 · 任务失败型故障」，如 虚拟机开机失败、虚拟机快照失败、虚拟机scmt迁移失败。多个用逗号分隔</div>
                    <div v-else-if="sigTool(signalEditDraft) === 'qkv_dialog'" class="field-hint">无任务/告警承载的页面弹框原文或稳定片段。运行时在当前主控 /sf/log/today 与 /sf/log/today/vt 检索，并提取 END、REQUEST_ID、HOST；若存在对应失败任务，应优先使用 qkv_task。</div>
                    <div v-else-if="sigTool(signalEditDraft) !== 'qkv_vm_console' && sigTool(signalEditDraft) !== 'qkv_effect'" class="field-hint">前端采集匹配关键字（acli &lt;task|dialog|alert&gt; get -k）：取自「分类基线」标签。多个用逗号分隔</div>
                    <template v-if="sigTool(signalEditDraft) === 'qkv_dialog'">
                      <div class="signal-row"><span class="signal-k">搜索目录</span><span class="signal-v code">/sf/log/today、/sf/log/today/vt（固定）</span></div>
                      <div class="signal-row"><span class="signal-k">上下文行</span><el-input-number v-model="signalEditDraft.acquire.args.context_lines" :min="0" :max="10" size="small" /></div>
                      <div class="field-hint">qkv_dialog 不执行虚构的 acli dialog get；两个固定目录用于兼容不同版本的 aCLI 目录搜索深度。</div>
                    </template>
                    <div v-if="sigTool(signalEditDraft) !== 'qkv_vm_console' && sigTool(signalEditDraft) !== 'qkv_effect'" class="field-hint keyword-check" :class="{ 'is-warn': qkvKeywordMismatch(signalEditDraft) }">校验规则：关键字须与本案例「分类基线」标签语义一致——任务失败型（…失败/卡住/异常/不达预期）用 qkv_task/qkv_dialog；告警型（…告警）用 qkv_alert。类型选错会导致 acli 查不到记录、信号恒为假<template v-if="qkvKeywordMismatch(signalEditDraft)"> ⚠ 当前「{{ sigTool(signalEditDraft) }} + 该关键字」疑似类型不匹配，请复核</template></div>
                    <!-- 产出变量编辑（v2 orchestrate.produces） -->
                    <div class="signal-row">
                      <span class="signal-k">产出变量</span>
                      <div class="produces-editor-mini">
                        <div v-for="(p, idx) in (signalEditDraft.orchestrate.produces || [])" :key="idx" class="produce-item-mini">
                          <el-select
                            :model-value="p.name"
                            size="small"
                            filterable
                            clearable
                            placeholder="选择变量"
                            style="width: 180px"
                            no-data-text="请先在工具管理的产出变量中维护选项"
                            @change="(value?: string) => updateProduceVariableName(idx, value)"
                          >
                            <el-option
                              v-for="option in produceVariableOptions(sigTool(signalEditDraft), p.name)"
                              :key="`${option.legacy ? 'legacy-' : ''}${option.name}`"
                              :label="option.legacy ? `${option.name}（历史值）` : option.name"
                              :value="option.name"
                              :disabled="option.legacy"
                            />
                          </el-select>
                          <el-input v-model="p.path" size="small" placeholder="选择变量后自动填入 JSON 路径" style="flex: 1" />
                          <!-- alias：KBD 级局部别名，留空则运行时沿用 name；同一信号多个 produces 须各不相同 -->
                          <el-input
                            :model-value="p.alias || ''"
                            size="small"
                            style="width: 120px"
                            :placeholder="p.name ? `留空用 ${p.name}` : '别名（可选）'"
                            @input="(v: string) => updateProduceAlias(idx, v)"
                          />
                          <!-- 需求1：如果生产者信号被选中产出END变量，右侧自动弹出派生的DATE变量 -->
                          <transition name="el-zoom-in-center">
                            <div v-if="p.name === 'END'" class="derived-variable-tag" title="由于系统日志按天轮转存储，系统已由 END 自动派生 DATE (YYYY-MM-DD) 注入共享变量池">
                              <el-tag type="success" size="small" effect="light" round class="derived-pill">
                                派生 DATE
                              </el-tag>
                            </div>
                          </transition>
                          <el-button text type="danger" size="small" @click="signalEditDraft.orchestrate.produces?.splice(idx, 1)">删除</el-button>
                        </div>
                        <el-button text type="primary" size="small" @click="signalEditDraft.orchestrate.produces = [...(signalEditDraft.orchestrate.produces || []), { name: '', path: '', alias: '' }]">+ 添加变量</el-button>

                        <!-- 当产出变量包含 END 时，下方自动弹出派生变量提示条 -->
                        <transition name="el-fade-in-linear">
                          <div v-if="(signalEditDraft.orchestrate.produces || []).some((item: any) => item?.name === 'END')" class="derived-date-alert">
                            <el-alert
                              type="success"
                              :closable="false"
                              show-icon
                              title="已自动派生产出变量: DATE"
                              description="检测到本信号产出完整时间戳 END (YYYY-MM-DD HH:MM:SS)，系统已自动派生 DATE (YYYY-MM-DD) 注入变量池。下游 qfk_log 必须配置 -t '{{DATE}}' 进行日志轮转检索。"
                            />
                          </div>
                        </transition>
                      </div>
                    </div>
                    <div class="field-hint" v-pre>抽取后写入变量池的变量名(name)与取值路径(path)，供下游消费者信号（QFK）通过 {{变量名}} 引用；同一 KBD 两个信号产出同名变量时，填「别名」区分（如 END1/END2），别名即实际变量 key</div>
                    <OutputProcessingEditor
                      v-model="signalEditDraft.orchestrate.output_processing"
                      :produces="signalEditDraft.orchestrate.produces || []"
                      @dry-run="(processingIndex: number | null) => openSignalDryRun(signalEditDraft, editingSignalIndex ?? item.origIdx, processingIndex)"
                    />
                  </template>
                </div>
              </div>
            </div>
          </div>

          <!-- 消费者信号（QFK） -->
          <div class="signal-group">
            <div class="signal-group-title">消费者信号（QFK：后端采集+判定，读取变量池）</div>
            <el-empty v-if="consumerSignals.length === 0" description="暂无消费者信号" :image-size="44" />
            <div
              v-for="item in consumerSignals"
              :id="signalDomId(signalStableId(item.sig, item.origIdx))"
              :key="signalStableId(item.sig, item.origIdx)"
              class="signal-card"
              :class="{ 'is-focused': focusedSignalId === signalStableId(item.sig, item.origIdx) }"
            >
              <div class="signal-card-head">
                <el-tag size="small" type="warning">{{ sigTool(item.sig) || 'qfk' }}</el-tag>
                <el-tag v-if="capabilityStatus(sigTool(item.sig)) !== 'declared'" size="small" type="danger" effect="plain">能力未声明，请更换采集类型</el-tag>
                <el-tag size="small" effect="plain">{{ sigRoleLabel(item.sig) }}</el-tag>
                <el-tag v-if="signalReviewTag(item.sig)" size="small" :type="signalReviewTag(item.sig)!.type">{{ signalReviewTag(item.sig)!.label }}</el-tag>
                <el-tag v-if="hasStagedSignalEdit(item.sig, item.origIdx)" size="small" type="warning" effect="plain">已暂存</el-tag>
                <div class="signal-card-actions">
                  <el-button text size="small" :disabled="!canEditCurrent || item.origIdx === 0" @click="moveSignal(item.origIdx, -1)">上移</el-button>
                  <el-button text size="small" :disabled="!canEditCurrent || item.origIdx === signalList.length - 1" @click="moveSignal(item.origIdx, 1)">下移</el-button>
                  <el-button text size="small" :disabled="!canEditCurrent" @click="duplicateSignal(item.origIdx)">复制</el-button>
                  <el-button text size="small" title="复制该信号的 JSON，可粘贴到其他 KBD 导入" @click="copySignalJson(item.sig)">复制 JSON</el-button>
                  <el-button text type="primary" size="small" @click="openSignalDryRun(item.sig, item.origIdx)">试运行</el-button>
                  <el-button text type="danger" size="small" :disabled="!canEditCurrent" @click="deleteSignal(item.origIdx)">删除</el-button>
                  <el-button v-if="editingSignalIndex !== item.origIdx" text type="primary" size="small" :disabled="!canEditCurrent" @click="startEditSignal(item.origIdx)">编辑</el-button>
                  <template v-else>
                    <el-button text size="small" @click="cancelEditSignal">取消</el-button>
                    <el-button text type="primary" size="small" :loading="signalSaveLoading" @click="saveSignalEdit">保存</el-button>
                  </template>
                </div>
              </div>
              <div class="signal-card-body">
                <!-- 展示模式 -->
                <div v-if="editingSignalIndex !== item.origIdx">
                  <!-- 共有字段 -->
                  <div class="signal-row"><span class="signal-k">说明</span><span class="signal-v">{{ sigArgs(item.sig).instruction || '—' }}</span></div>
                  <div class="signal-row"><span class="signal-k">主机</span><span class="signal-v code">{{ sigArgs(item.sig).host || '—' }}</span></div>
                  <template v-if="sigTool(item.sig) === 'qfk_system'">
                    <div class="signal-row"><span class="signal-k">容器</span><span class="signal-v">{{ sigArgs(item.sig).container || 'host' }}</span></div>
                    <div v-if="sigArgs(item.sig).cluster" class="signal-row"><span class="signal-k">集群执行</span><span class="signal-v">是（acli --cluster）</span></div>
                  </template>
                  <div v-if="supportsQfkFormatter(sigTool(item.sig))" class="signal-row">
                    <span class="signal-k">输出格式</span>
                    <span class="signal-v code">{{ qfkFormatterValue(sigArgs(item.sig)) || '默认文本' }}</span>
                  </div>
                  <template v-if="sigTool(item.sig) === 'qfk_service'">
                    <div class="signal-row"><span class="signal-k">容器</span><span class="signal-v">{{ sigArgs(item.sig).container || 'asv' }}</span></div>
                    <div class="signal-row"><span class="signal-k">动作</span><span class="signal-v">{{ sigArgs(item.sig).action || sigArgs(item.sig).command || sigOrch(item.sig).action || 'status' }}</span></div>
                  </template>
                  <template v-if="['qfk_vm', 'qfk_network', 'qfk_storage', 'qfk_hardware', 'qfk_platform'].includes(sigTool(item.sig))">
                    <div class="signal-row"><span class="signal-k">执行命令</span><span class="signal-v code">{{ sigArgs(item.sig).command || '—' }}</span></div>
                  </template>
                  <el-alert v-if="supportsQfkSafePipeline(sigTool(item.sig)) && qfkCommandHasPipeline(item.sig)" title="历史命令含 Shell 管道，必须编辑并清理后才能统一保存" type="warning" :closable="false" show-icon />
                  <div class="signal-row"><span class="signal-k">输入变量</span><span class="signal-v code">{{ (sigOrch(item.sig).requires || []).join('、') || '—' }}</span></div>
                  <div class="signal-row"><span class="signal-k">超时时间</span><span class="signal-v">{{ sigArgs(item.sig).timeout || 60 }}s</span></div>
                  <!-- 其他工具特有字段 -->
                  <div v-if="sigTool(item.sig) === 'qfk_system'" class="signal-row"><span class="signal-k">命令字段</span><span class="signal-v code">{{ qfkSystemCommandText(sigArgs(item.sig)) || '—' }}</span></div>
                  <template v-if="sigTool(item.sig) === 'qfk_log'">
                    <div class="signal-row"><span class="signal-k">文件</span><span class="signal-v code">{{ sigArgs(item.sig).file || '—' }}</span></div>
                    <div class="signal-row"><span class="signal-k">时间</span><span class="signal-v">{{ sigArgs(item.sig).time_window || '—' }}</span></div>
                    <details class="signal-advanced-details">
                      <summary>日志定位高级设置</summary>
                      <div class="signal-row"><span class="signal-k">日志族</span><span class="signal-v">{{ sigArgs(item.sig).source_family || 'auto（按文件/路径推断）' }}</span></div>
                      <div class="signal-row"><span class="signal-k">路径</span><span class="signal-v code">{{ sigArgs(item.sig).path || inferredQfkLogPathLabel(item.sig) }}</span></div>
                      <div class="signal-row"><span class="signal-k">解析器</span><span class="signal-v code">{{ sigArgs(item.sig).parser || '自动选择' }}</span></div>
                    </details>
                  </template>
                  <template v-if="sigTool(item.sig) === 'qfk_service'">
                    <div class="signal-row"><span class="signal-k">服务</span><span class="signal-v code">{{ sigArgs(item.sig).service || sigArgs(item.sig).resource_keyword || '—' }}</span></div>
                  </template>
                  <div class="signal-row command-preview-row">
                    <span class="signal-k">完整命令</span>
                    <div class="signal-v">
                      <el-button text type="primary" size="small" :loading="commandPreviewLoading[commandPreviewKey(item.sig, item.origIdx)]" @click="toggleCommandPreview(item.sig, item.origIdx)">
                        {{ hasCommandPreview(item.sig, item.origIdx) ? '收起完整命令' : '查看完整 HCI 执行命令' }}
                      </el-button>
                      <div v-if="hasCommandPreview(item.sig, item.origIdx)" class="command-preview-panel">
                        <template v-if="commandPreviews[commandPreviewKey(item.sig, item.origIdx)]">
                          <code>{{ commandPreviews[commandPreviewKey(item.sig, item.origIdx)]!.command }}</code>
                          <div class="command-preview-meta">
                            <span>SSH 目标主机：{{ commandPreviews[commandPreviewKey(item.sig, item.origIdx)]!.host || '由运行时上下文决定' }}</span>
                            <span v-if="commandPreviews[commandPreviewKey(item.sig, item.origIdx)]!.variables?.length">执行前替换变量：{{ commandPreviews[commandPreviewKey(item.sig, item.origIdx)]!.variables!.join('、') }}</span>
                            <el-button text type="primary" size="small" @click="copyCommandPreview(item.sig, item.origIdx)">复制命令</el-button>
                          </div>
                          <div class="field-hint command-preview-notice">{{ commandPreviews[commandPreviewKey(item.sig, item.origIdx)]!.notice }}</div>
                        </template>
                        <el-alert v-else-if="commandPreviewErrors[commandPreviewKey(item.sig, item.origIdx)]" type="warning" :closable="false" show-icon :title="`无法编译完整命令：${commandPreviewErrors[commandPreviewKey(item.sig, item.origIdx)]}`">
                          <el-button text type="primary" size="small" @click="loadCommandPreview(item.sig, item.origIdx, true)">重新编译</el-button>
                        </el-alert>
                      </div>
                    </div>
                  </div>
                  <!-- 来源证据只用于追溯 LLM/原案例依据；固定放在卡片末尾，默认不展开。 -->
                  <details class="signal-evidence-details">
                    <summary>来源证据（默认收起，不参与编辑）</summary>
                    <div class="signal-row"><span class="signal-k">证据来源</span><span class="signal-v code">{{ sigSourceRefs(item.sig).join('、') || sigProvenance(item.sig).source_section || '—' }}</span></div>
                    <div class="signal-row"><span class="signal-k">证据原文</span><span class="signal-v">{{ sigProvenance(item.sig).evidence || '—' }}</span></div>
                  </details>

                  <!-- 执行结果处理（两步流程：① 先取值 → ② 再判断/产出） -->
                  <div v-if="qfkOutputMode(item.sig) === 'produces'" class="signal-processing-preview" data-output-mode="produces">
                    <div class="processing-preview-head">
                      <div class="processing-preview-title">
                        <el-icon class="title-icon"><InfoFilled /></el-icon>
                        <span>执行结果处理</span>
                      </div>
                      <el-tag size="small" effect="plain" type="success">产出变量模式</el-tag>
                    </div>

                    <div v-if="(sigOrch(item.sig).produces || []).length" class="produces-units-list">
                      <div v-for="(p, pIdx) in sigOrch(item.sig).produces" :key="pIdx" class="produce-unit-card">
                        <div class="produce-unit-header">
                          <span class="produce-unit-title">处理单元 {{ pIdx + 1 }}</span>
                          <el-tag size="small" type="success" effect="dark">{{ p.name || '未命名变量' }}</el-tag>
                        </div>

                        <!-- 第一步：取值 -->
                        <div class="processing-preview-step">
                          <div class="step-badge-row">
                            <span class="stage-number">1</span>
                            <strong class="step-title">第一步：取值</strong>
                            <small class="step-subtitle">从 {{ p.extract?.source || 'stdout' }} 取得供产出使用的数据</small>
                          </div>
                          <div class="step-details-grid">
                            <div class="preview-item">
                              <span class="preview-k">取值方式</span>
                              <span class="preview-v"><el-tag size="small" effect="light">{{ formatExtractTypeLabel(p.extract) }}</el-tag></span>
                            </div>
                            <div v-if="isJsonExtract(p.extract)" class="preview-item">
                              <span class="preview-k">JSON 路径</span>
                              <span class="preview-v code">{{ p.extract?.path || '根节点' }}</span>
                            </div>
                            <template v-else>
                              <div class="preview-item">
                                <span class="preview-k">行选择</span>
                                <span class="preview-v">{{ formatRowSelectionSummary(p.extract?.rows) }}</span>
                              </div>
                              <div v-if="isTextSelectionExtract(p.extract)" class="preview-item">
                                <span class="preview-k">列解析</span>
                                <span class="preview-v">{{ formatColumnSelectionSummary(p.extract) }}</span>
                              </div>
                            </template>
                            <div class="preview-item">
                              <span class="preview-k">结果数量</span>
                              <span class="preview-v">{{ formatCardinalityLabel(p.extract?.cardinality) }}</span>
                            </div>
                            <div class="preview-item">
                              <span class="preview-k">取值类型</span>
                              <span class="preview-v">{{ formatValueModeLabel(p.extract?.value_mode || p.type) }}</span>
                            </div>
                            <div v-if="p.extract?.ai_processing?.instruction" class="preview-item full-width">
                              <span class="preview-k">AI 提取</span>
                              <span class="preview-v ai-instruction"><code>{{ p.extract.ai_processing.instruction }}</code></span>
                            </div>
                          </div>
                        </div>

                        <div class="step-connector-icon" aria-hidden="true">↓</div>

                        <!-- 第二步：产出 -->
                        <div class="processing-preview-step">
                          <div class="step-badge-row">
                            <span class="stage-number">2</span>
                            <strong class="step-title">第二步：产出</strong>
                            <small class="step-subtitle">校验结果数量和类型后写入变量池</small>
                          </div>
                          <div class="step-details-grid">
                            <div class="preview-item">
                              <span class="preview-k">变量名</span>
                              <span class="preview-v"><strong class="highlight-var">{{ p.name || '—' }}</strong></span>
                            </div>
                            <div class="preview-item">
                              <span class="preview-k">变量类型</span>
                              <span class="preview-v"><el-tag size="small" effect="plain">{{ p.type || 'string' }}</el-tag></span>
                            </div>
                            <div class="preview-item full-width">
                              <span class="preview-k">变量值</span>
                              <span class="preview-v text-muted">使用第一步取值结果写入变量池</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <el-empty v-else description="未配置产出处理单元" :image-size="40" />
                  </div>

                  <!-- 匹配模式（keyword） -->
                  <div v-else class="signal-processing-preview" data-output-mode="keyword">
                    <div class="processing-preview-head">
                      <div class="processing-preview-title">
                        <el-icon class="title-icon"><InfoFilled /></el-icon>
                        <span>执行结果处理</span>
                      </div>
                      <el-tag size="small" effect="plain" type="primary">匹配模式</el-tag>
                    </div>

                    <!-- 第一步：取值 -->
                    <div class="processing-preview-step">
                      <div class="step-badge-row">
                        <span class="stage-number">1</span>
                        <strong class="step-title">第一步：取值</strong>
                        <small class="step-subtitle">从 {{ sigExtract(item.sig).source || 'stdout' }} 取得供判断使用的数据</small>
                      </div>
                      <div class="step-details-grid">
                        <div class="preview-item">
                          <span class="preview-k">取值方式</span>
                          <span class="preview-v"><el-tag size="small" effect="light">{{ formatExtractTypeLabel(sigExtract(item.sig)) }}</el-tag></span>
                        </div>
                        <div v-if="isJsonExtract(sigExtract(item.sig))" class="preview-item">
                          <span class="preview-k">JSON 路径</span>
                          <span class="preview-v code">{{ sigExtract(item.sig).path || '根节点' }}</span>
                        </div>
                        <template v-else>
                          <div class="preview-item">
                            <span class="preview-k">行选择</span>
                            <span class="preview-v">{{ formatRowSelectionSummary(sigExtract(item.sig).rows) }}</span>
                          </div>
                          <div v-if="isTextSelectionExtract(sigExtract(item.sig))" class="preview-item">
                            <span class="preview-k">列解析</span>
                            <span class="preview-v">{{ formatColumnSelectionSummary(sigExtract(item.sig)) }}</span>
                          </div>
                        </template>
                        <div class="preview-item">
                          <span class="preview-k">结果数量</span>
                          <span class="preview-v">{{ formatCardinalityLabel(sigExtract(item.sig).cardinality) }}</span>
                        </div>
                        <div class="preview-item">
                          <span class="preview-k">取值类型</span>
                          <span class="preview-v">{{ formatValueModeLabel(sigExtract(item.sig).value_mode) }}</span>
                        </div>
                        <div v-if="sigExtract(item.sig).ai_processing?.instruction" class="preview-item full-width">
                          <span class="preview-k">AI 提取</span>
                          <span class="preview-v ai-instruction"><code>{{ sigExtract(item.sig).ai_processing.instruction }}</code></span>
                        </div>
                      </div>
                    </div>

                    <div class="step-connector-icon" aria-hidden="true">↓</div>

                    <!-- 第二步：判断 -->
                    <div class="processing-preview-step">
                      <div class="step-badge-row">
                        <span class="stage-number">2</span>
                        <strong class="step-title">第二步：判断</strong>
                        <small class="step-subtitle">只对第一步取得的值执行规则</small>
                      </div>
                      <div class="step-details-grid">
                        <div class="preview-item">
                          <span class="preview-k">判定类型</span>
                          <span class="preview-v"><el-tag size="small" effect="light" type="warning">{{ formatMatcherTypeLabel(sigMatch(item.sig).type) }}</el-tag></span>
                        </div>
                        <div class="preview-item">
                          <span class="preview-k">期望结论</span>
                          <span class="preview-v">
                            <el-tag size="small" :type="sigMatch(item.sig).expected !== false ? 'success' : 'danger'">
                              {{ sigMatch(item.sig).expected !== false ? '存在 / 满足 (True)' : '不存在 / 不满足 (False)' }}
                            </el-tag>
                          </span>
                        </div>
                        <!-- 关键字 / 正则 / 状态模式 -->
                        <template v-if="['keyword', 'regex', 'state'].includes(sigMatch(item.sig).type || 'keyword')">
                          <div v-if="sigMatch(item.sig).type === 'keyword'" class="preview-item">
                            <span class="preview-k">组合关系</span>
                            <span class="preview-v">{{ keywordMatchModeLabel(item.sig) }}</span>
                          </div>
                          <div class="preview-item full-width">
                            <span class="preview-k">匹配内容</span>
                            <div class="preview-v pattern-container">
                              <template v-if="getMatcherPatterns(sigMatch(item.sig)).length">
                                <span v-for="(p, pIdx) in getMatcherPatterns(sigMatch(item.sig))" :key="pIdx" class="pattern-badge">
                                  <code>{{ p }}</code>
                                </span>
                              </template>
                              <span v-else class="text-muted">（未配置匹配内容）</span>
                            </div>
                          </div>
                        </template>
                        <!-- 数值阈值 / 差值 / 趋势模式 -->
                        <template v-else-if="['threshold', 'delta', 'trend'].includes(sigMatch(item.sig).type)">
                          <div class="preview-item">
                            <span class="preview-k">比较条件</span>
                            <span class="preview-v code">{{ formatComparisonCondition(sigMatch(item.sig)) }}</span>
                          </div>
                          <div v-if="sigMatch(item.sig).metric" class="preview-item">
                            <span class="preview-k">指标字段</span>
                            <span class="preview-v code">{{ sigMatch(item.sig).metric }}</span>
                          </div>
                          <div v-if="sigMatch(item.sig).type === 'threshold' && sigMatch(item.sig).aggregation" class="preview-item">
                            <span class="preview-k">聚合方式</span>
                            <span class="preview-v">{{ formatAggregationLabel(sigMatch(item.sig).aggregation) }}</span>
                          </div>
                          <div v-if="['delta', 'trend'].includes(sigMatch(item.sig).type)" class="preview-item">
                            <span class="preview-k">最小样本数</span>
                            <span class="preview-v">{{ sigMatch(item.sig).minimum_samples || (sigMatch(item.sig).type === 'delta' ? 2 : 3) }}</span>
                          </div>
                          <div v-if="sigMatch(item.sig).type === 'trend'" class="preview-item">
                            <span class="preview-k">趋势方向</span>
                            <span class="preview-v">{{ sigMatch(item.sig).direction === 'increasing' ? '单调递增' : sigMatch(item.sig).direction === 'decreasing' ? '单调递减' : sigMatch(item.sig).direction }}</span>
                          </div>
                        </template>
                        <!-- 布尔值判定 boolean -->
                        <template v-else-if="sigMatch(item.sig).type === 'boolean'">
                          <div class="preview-item full-width">
                            <span class="preview-k">判定逻辑</span>
                            <span class="preview-v">将第一步取得的布尔值与期望结论比较</span>
                          </div>
                        </template>
                        <!-- 存在性判定 exists -->
                        <template v-else-if="sigMatch(item.sig).type === 'exists'">
                          <div class="preview-item full-width">
                            <span class="preview-k">判定逻辑</span>
                            <span class="preview-v">判断第一步提取结果中是否有匹配记录</span>
                          </div>
                        </template>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- 编辑模式 -->
                <div v-else>
                  <div class="signal-edit-mode-bar">
                    <el-radio-group :model-value="signalEditMode" size="small" @change="onSignalEditModeChange">
                      <el-radio-button value="form">表单编辑</el-radio-button>
                      <el-radio-button value="json">JSON 显式编辑</el-radio-button>
                    </el-radio-group>
                    <div v-if="signalEditMode === 'json'" class="json-actions">
                      <el-button size="small" text type="primary" @click="formatSignalJson">格式化 JSON</el-button>
                      <el-button size="small" text @click="resetSignalJson">重置为表单</el-button>
                    </div>
                  </div>

                  <template v-if="signalEditMode === 'json'">
                    <div class="signal-json-container">
                      <el-input
                        v-model="signalJsonDraft"
                        type="textarea"
                        :rows="18"
                        spellcheck="false"
                        class="signal-json-textarea"
                        placeholder="在此直接编辑单条 QFK 信号的 JSON 结构..."
                        @input="signalJsonError = null"
                      />
                      <el-alert
                        v-if="signalJsonError"
                        :title="signalJsonError"
                        type="error"
                        :closable="false"
                        show-icon
                        class="signal-json-error-alert"
                      />
                      <div class="field-hint">
                        JSON 显式编辑模式：可直接定义 acquire（工具、命令、参数及只读否定容错）、match（判定器）、orchestrate（变量生产/依赖）、role 等完整契约。
                      </div>
                    </div>
                  </template>
                  <template v-else>
                    <!-- 共有字段 -->
                    <div class="signal-row"><span class="signal-k">说明</span><el-input v-model="signalEditDraft.acquire.args.instruction" size="small" placeholder="信号说明，如 镜像文件占用检查" /></div>
                    <div class="field-hint">信号语义说明：用自然语言描述这个检查/采集做什么（如「镜像文件占用检查」），是人类可读标题，不是匹配条件</div>
                    <div class="signal-row"><span class="signal-k">证据作用</span><el-select v-model="signalEditDraft.role" size="small"><el-option label="必要证据（必须满足）" value="must" /><el-option label="增强证据（按门槛满足）" value="should" /><el-option label="排除证据（出现即排除）" value="exclude" /><el-option label="上下文证据（执行但不参与结论）" value="context" /></el-select></div>
                    <div class="signal-row"><span class="signal-k">采集类型</span><el-select :model-value="sigTool(signalEditDraft)" size="small" filterable popper-class="signal-tool-popper" @change="onSignalToolChange"><el-option label="变量检查 qfk_var" value="qfk_var" /><el-option label="日志检查 qfk_log" value="qfk_log" /><el-option label="系统检查 qfk_system" value="qfk_system" /><el-option label="服务检查 qfk_service" value="qfk_service" /><el-option label="虚拟机检查 qfk_vm" value="qfk_vm" /><el-option label="网络检查 qfk_network" value="qfk_network" /><el-option label="存储检查 qfk_storage" value="qfk_storage" /><el-option label="硬件检查 qfk_hardware" value="qfk_hardware" /><el-option label="平台检查 qfk_platform" value="qfk_platform" /></el-select></div>
                    <div class="signal-row"><span class="signal-k">主机</span><el-input v-model="signalEditDraft.acquire.args.host" size="small" placeholder="{{HOST}} 或固定主机名/IP" /></div>
                    <div class="field-hint" v-pre>Terminal Bridge 通过此主机选择 SSH 会话；它不是 aCLI 参数。要遍历集群，请在下方启用“集群执行”。</div>
                  <!-- 容器与执行命令：位于输入/输出契约之前，先明确命令在哪里、执行什么。 -->
                  <template v-if="sigTool(signalEditDraft) === 'qfk_var'">
                    <div class="signal-row"><span class="signal-k">产出变量</span><el-input v-model="varProduceName" size="small" placeholder="如 NVME_COUNT（大写字母/数字/下划线）" /></div>
                    <div class="field-hint">命令 stdout 全文（去除首尾空白）写入该变量；取值来源可在下方处理单元中选择 stderr/exit_code。变量名仅限大写字母、数字、下划线，且不能以数字开头。</div>
                    <div class="signal-row"><span class="signal-k">执行命令</span><el-input v-model="signalEditDraft.acquire.args.command" type="textarea" :rows="2" size="small" placeholder="完整命令，如 acli system lsblk 或 nvme list | grep -c nvme（支持管道/重定向）" /></div>
                    <div class="field-hint" v-pre>shell 与 acli 命令均可，支持 {{VAR}} 输入变量、管道与重定向；按原样经受控 bash_exec 会话执行并全量审计，破坏性/写动作命令会在发布审查被拦截。</div>
                    <div class="signal-row"><span class="signal-k">标准输入</span><el-input v-model="signalEditDraft.acquire.args.stdin" size="small" placeholder="可选：写入命令 stdin 的内容（支持变量占位符）" /></div>
                    <div class="signal-row"><span class="signal-k">失败取值</span><el-switch v-model="signalEditDraft.acquire.args.keep_on_failure" size="small" active-text="非零退出仍取 stderr/exit_code" /></div>
                    <div class="field-hint">默认关闭：非零退出 = 执行故障，不取值不落池；开启后仅 stderr/exit_code 取值落变量，stdout 保持禁写，并走终端故障哨兵二次安全门。</div>
                  </template>
                  <template v-if="sigTool(signalEditDraft) === 'qfk_system'">
                    <div class="signal-row"><span class="signal-k">容器</span>
                      <el-select v-model="signalEditDraft.acquire.args.container" size="small" placeholder="host">
                        <el-option label="host" value="host" />
                        <el-option label="asv-con" value="asv-con" />
                        <el-option label="vn-con" value="vn-con" />
                        <el-option label="vn-agent" value="vn-agent" />
                        <el-option label="vs-cp-manager" value="vs-cp-manager" />
                      </el-select>
                    </div>
                    <div class="field-hint"><code>host</code> 表示不添加 <code>acli --container</code>；其他选项会作为 aCLI 容器参数。Terminal Bridge 始终在目标主机上启动 aCLI。</div>
                    <div class="signal-row"><span class="signal-k">集群执行</span><el-switch v-model="signalEditDraft.acquire.args.cluster" size="small" active-text="添加 acli --cluster" /></div>
                    <div class="signal-row"><span class="signal-k">执行命令</span><el-input :model-value="qfkSystemCommandText(signalEditDraft.acquire.args)" size="small" placeholder="如 ps -p {{PID}} -o cmd=（不含 acli system）" @input="(value: string) => setQfkSystemCommandText(signalEditDraft.acquire.args, value)" /></div>
                    <div class="field-hint">最终命令：<code>{{ qfkSystemCommandPreview(signalEditDraft.acquire.args) }}</code>。保存时系统会把命令安全规范化为基础命令和 argv；grep/awk/cut 的安全子集改用下方“文本取值”，不执行 Shell 管道。</div>
                  </template>
                  <template v-if="sigTool(signalEditDraft) === 'qfk_service'">
                    <div class="signal-row"><span class="signal-k">容器</span><el-input v-model="signalEditDraft.acquire.args.container" size="small" placeholder="服务容器，如 asv" /></div>
                    <div class="signal-row"><span class="signal-k">服务</span><el-input v-model="signalEditDraft.acquire.args.service" size="small" placeholder="服务名，如 asv、nginx、mgmt" /></div>
                    <div class="field-hint">目标服务名；新配置保存为 service，历史 resource_keyword 会由后端兼容读取。</div>
                    <div class="signal-row"><span class="signal-k">动作</span>
                      <el-select v-model="signalEditDraft.acquire.args.action" size="small">
                        <el-option label="status" value="status" />
                      </el-select>
                    </div>
                    <div class="field-hint">KBD 自动诊断只允许只读 status；start/stop/restart 不属于关键信号执行权限。</div>
                  </template>
                  <template v-if="sigTool(signalEditDraft) === 'qfk_log'">
                    <div class="signal-row"><span class="signal-k">时间</span><el-input v-model="signalEditDraft.acquire.args.time_window" size="small" placeholder="{{DATE}}（推荐）或 YYYY-MM-DD" /></div>
                    <div class="field-hint">推荐引用上游生产者产出并派生的 <code v-pre>{{DATE}}</code>。因 HCI 日志按自然日轮转存储，若上游已产出时间戳 END，qfk_log 未配置 <code v-pre>{{DATE}}</code> 将被门禁拦截。</div>
                    <div class="signal-row"><span class="signal-k">文件</span><el-input v-model="signalEditDraft.acquire.args.file" size="small" placeholder="安全 basename，如 sfvt_vtpdaemon.log / LOG_ifconfig.txt" /></div>
                    <div class="field-hint">只填 basename，禁止包含目录；扩展名不限。blackbox、whitebox 和其他 /sf/log 日志都使用 qfk_log。</div>
                    <div class="signal-row"><span class="signal-k">上下文行</span><el-input-number v-model="signalEditDraft.acquire.args.context_lines" :min="0" :max="50" size="small" /></div>
                  </template>
                  <template v-if="['qfk_vm', 'qfk_network', 'qfk_storage', 'qfk_hardware', 'qfk_platform'].includes(sigTool(signalEditDraft))">
                    <div class="signal-row"><span class="signal-k">执行命令</span><el-input v-model="signalEditDraft.acquire.args.command" size="small" placeholder="子命令，如 list / show / get status" /></div>
                    <div class="field-hint">acli 之后的子命令（如 list、show、get status）；命名空间由工具名（qfk_vm 等）隐含，勿含 acli 前缀</div>
                  </template>
                  <div v-if="supportsQfkSafePipeline(sigTool(signalEditDraft)) && qfkCommandHasPipeline(signalEditDraft)" class="signal-row pipeline-warning">
                    <span class="signal-k"></span>
                    <div class="signal-v">
                      <el-alert title="检测到 Shell 管道，不能直接保存" type="warning" :closable="false" show-icon />
                      <el-button type="primary" size="small" :loading="pipelineConvertLoading" @click="convertDraftPipeline">安全转换管道</el-button>
                    </div>
                  </div>
                  <div v-if="supportsQfkFormatter(sigTool(signalEditDraft))" class="signal-row qfk-formatter-row">
                    <span class="signal-k">输出格式</span>
                    <div class="signal-v qfk-formatter-control">
                      <div class="qfk-formatter-options" role="radiogroup" aria-label="输出格式">
                        <el-button
                          v-for="option in qfkFormatterOptions"
                          :key="option.value"
                          class="qfk-formatter-option"
                          size="small"
                          :type="qfkFormatterValue(signalEditDraft.acquire.args) === option.value ? 'primary' : 'default'"
                          :plain="qfkFormatterValue(signalEditDraft.acquire.args) !== option.value"
                          :aria-pressed="qfkFormatterValue(signalEditDraft.acquire.args) === option.value"
                          @click="toggleQfkFormatter(signalEditDraft.acquire.args, option.value)"
                        >{{ option.label }}</el-button>
                      </div>
                      <span v-if="!qfkFormatterValue(signalEditDraft.acquire.args)" class="qfk-formatter-default">默认文本</span>
                    </div>
                  </div>

                  <div class="signal-row command-preview-row">
                    <span class="signal-k">完整命令</span>
                    <div class="signal-v">
                      <el-button text type="primary" size="small" :loading="commandPreviewLoading[commandPreviewKey(signalEditDraft, editingSignalIndex ?? 0)]" @click="loadCommandPreview(signalEditDraft, editingSignalIndex ?? 0, true)">
                        编译当前草稿的 HCI 执行命令
                      </el-button>
                      <div v-if="commandPreviews[commandPreviewKey(signalEditDraft, editingSignalIndex ?? 0)] || commandPreviewErrors[commandPreviewKey(signalEditDraft, editingSignalIndex ?? 0)]" class="command-preview-panel">
                        <template v-if="commandPreviews[commandPreviewKey(signalEditDraft, editingSignalIndex ?? 0)]">
                          <code>{{ commandPreviews[commandPreviewKey(signalEditDraft, editingSignalIndex ?? 0)]!.command }}</code>
                          <div class="command-preview-meta">
                            <span>SSH 目标主机：{{ commandPreviews[commandPreviewKey(signalEditDraft, editingSignalIndex ?? 0)]!.host || '由运行时上下文决定' }}</span>
                            <span v-if="commandPreviews[commandPreviewKey(signalEditDraft, editingSignalIndex ?? 0)]!.variables?.length">执行前替换变量：{{ commandPreviews[commandPreviewKey(signalEditDraft, editingSignalIndex ?? 0)]!.variables!.join('、') }}</span>
                            <el-button text type="primary" size="small" @click="copyCommandPreview(signalEditDraft, editingSignalIndex ?? 0)">复制命令</el-button>
                          </div>
                        </template>
                        <el-alert v-else type="warning" :closable="false" show-icon :title="`无法编译完整命令：${commandPreviewErrors[commandPreviewKey(signalEditDraft, editingSignalIndex ?? 0)]}`" />
                      </div>
                      <div class="field-hint command-preview-notice">预览由当前 Agent Handler 编译，不执行命令；未就绪变量会以 <code v-pre>{{变量名}}</code> 形式保留。</div>
                    </div>
                  </div>

                  <!-- 输入变量由所有 {{VAR}} 占位符自动推导，避免重复维护两份契约。 -->
                  <div class="signal-row">
                    <span class="signal-k">输入变量</span>
                    <div class="signal-v variable-chips">
                      <el-tag v-for="name in deriveSignalRequires(signalEditDraft)" :key="name" size="small">{{ name }}</el-tag>
                      <span v-if="deriveSignalRequires(signalEditDraft).length === 0" class="muted">无</span>
                    </div>
                  </div>
                  <div class="field-hint" v-pre>根据主机、命令参数、筛选条件中的 {{变量名}} 自动生成，只读展示。</div>
                  <div class="signal-row"><span class="signal-k">超时时间</span><el-input-number v-model="signalEditDraft.acquire.args.timeout" :min="1" :max="300" size="small" /> 秒</div>
                  <div class="field-hint">命令在 terminal bridge 上的最大实际执行时间，范围 1–300 秒；超时后桥会停止命令并返回 timeout。</div>
                  <div v-if="sigTool(signalEditDraft).startsWith('qfk_') && sigTool(signalEditDraft) !== 'qfk_var'" class="signal-row">
                    <span class="signal-k">只读容错</span>
                    <div class="signal-v">
                      <el-switch
                        v-model="signalEditDraft.acquire.args.nonzero_exit_as_negative"
                        size="small"
                        active-text="开启（非0退出视为未命中）"
                      />
                    </div>
                  </div>
                  <div v-if="sigTool(signalEditDraft).startsWith('qfk_') && sigTool(signalEditDraft) !== 'qfk_var'" class="field-hint">
                    开启后，当 cat/grep 等只读命令因探测对象不存在返回非零退出码（如 exit 1）时，视为否定证据（未命中排除候选），避免门禁误死锁；默认由只读白名单自动推导。
                  </div>
                  <template v-if="sigTool(signalEditDraft) === 'qfk_log'">
                    <div class="signal-row"><span class="signal-k">Request ID</span><el-input v-model="signalEditDraft.acquire.args.request_id" size="small" placeholder="可选，如 {{REQUEST_ID}}" /></div>
                  </template>
                  <QfkProcessingEditor
                    :mode="qfkOutputMode(signalEditDraft)"
                    :variant="sigTool(signalEditDraft) === 'qfk_var' ? 'var' : 'standard'"
                    :match="signalEditDraft.match"
                    :produces="signalEditDraft.orchestrate.produces || []"
                    :allowed-matcher-types="sigTool(signalEditDraft) === 'qfk_log'
                      ? ['keyword', 'regex', 'state', 'boolean', 'threshold', 'delta', 'trend', 'exists']
                      : undefined"
                    @update:mode="setQfkOutputMode"
                    @update:match="setQfkMatch"
                    @update:produces="setQfkProduces"
                    @dry-run="openSignalDryRun(signalEditDraft, editingSignalIndex ?? item.origIdx)"
                  />

                  <!-- 其他工具特有字段 -->
                  <template v-if="sigTool(signalEditDraft) === 'qfk_log'">
                    <details class="signal-advanced-details">
                      <summary>日志定位高级设置（通常无需修改）</summary>
                      <div class="field-hint">留空时按文件名和默认 /sf/log 范围自动定位。只有自动定位失败或案例明确指定特殊日志域时才设置。</div>
                      <div class="signal-row"><span class="signal-k">日志族</span>
                        <el-select v-model="signalEditDraft.acquire.args.source_family" size="small" clearable placeholder="auto（按文件/路径推断）">
                          <el-option label="auto（按文件/路径推断）" value="auto" />
                          <el-option label="whitebox（白盒日志）" value="whitebox" />
                          <el-option label="blackbox（黑盒日志）" value="blackbox" />
                          <el-option label="vn_blackbox（虚拟网络黑盒）" value="vn_blackbox" />
                          <el-option label="pod（容器日志）" value="pod" />
                        </el-select>
                      </div>
                      <div class="signal-row"><span class="signal-k">路径</span><el-input v-model="signalEditDraft.acquire.args.path" size="small" placeholder="可选；留空默认搜索 /sf/log" /></div>
                      <div class="field-hint">显式路径只允许受控日志域；&lt;日期&gt;/[日期] 不是可执行路径。</div>
                      <div class="signal-row"><span class="signal-k">解析器</span>
                        <el-select v-model="signalEditDraft.acquire.args.parser" size="small" clearable placeholder="自动选择">
                          <el-option label="plain_text（普通文本）" value="plain_text" />
                          <el-option label="timestamped_lines（带时间行）" value="timestamped_lines" />
                          <el-option label="timestamped_blocks（带时间块）" value="timestamped_blocks" />
                          <el-option label="ifconfig_snapshot（网卡快照）" value="ifconfig_snapshot" />
                          <el-option label="kv_counter_snapshot（计数器快照）" value="kv_counter_snapshot" />
                          <el-option label="process_snapshot（进程快照）" value="process_snapshot" />
                        </el-select>
                      </div>
                      <div class="signal-row"><span class="signal-k">显式路径搜索 .gz</span><el-switch v-model="signalEditDraft.acquire.args.include_archives" /></div>
                      <div v-if="signalEditDraft.acquire.args.include_archives" class="signal-row"><span class="signal-k">前置检查</span><el-select v-model="signalEditDraft.acquire.args.archive_precheck" size="small"><el-option label="已确认磁盘、日期和路径" value="verified" /></el-select></div>
                      <div v-if="signalEditDraft.acquire.args.include_archives" class="field-hint">普通 whitebox 历史日志由 END + aCLI 自动定位和解压；这里只控制显式 path 下的 .gz 搜索。</div>
                    </details>
                  </template>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- content_md 渲染 -->
        <div class="section-block">
          <div class="section-header-row">
            <h4 class="section-title">内容预览</h4>
            <div class="section-actions">
              <el-button
                v-if="!editingContent && canEditCurrent"
                text type="primary" size="small"
                @click="startInlineEdit"
              >✏️ 编辑原文</el-button>
              <template v-else>
                <el-button text size="small" @click="cancelInlineEdit">取消</el-button>
                <el-button
                  text type="primary" size="small"
                  :loading="inlineEditLoading"
                  @click="saveInlineEdit"
                >保存</el-button>
              </template>
            </div>
          </div>

          <!-- 编辑模式：可直接修改 Markdown 原文 -->
          <el-input
            v-if="editingContent"
            v-model="inlineContent"
            type="textarea"
            :rows="22"
            placeholder="Markdown 格式内容"
            style="font-family: monospace; font-size: 13px; margin-top: 8px"
          />

          <!-- 预览模式：普通段 + 截图 accordion 卡片 -->
          <template v-else>
            <template v-for="(seg, i) in parsedSegments" :key="i">
              <!-- 普通 Markdown 段落 -->
              <div v-if="seg.type === 'normal'" class="md-render" v-html="seg.html" />

              <!-- 截图说明 accordion 卡片 -->
              <div
                v-else
                class="screenshot-card"
                :style="{ borderLeftColor: seg.typeInfo.color }"
              >
                <!-- 收起状态：只显示类型标签 -->
                <div
                  class="screenshot-header"
                  :style="{ backgroundColor: seg.typeInfo.bgColor }"
                  @click="seg.expanded = !seg.expanded"
                >
                  <span class="screenshot-badge" :style="{ color: seg.typeInfo.color, borderColor: seg.typeInfo.color }">
                    {{ seg.typeInfo.icon }} {{ seg.typeInfo.label }}
                  </span>
                  <span v-if="seg.fields.intro" class="screenshot-intro-preview">
                    {{ seg.fields.intro.slice(0, 30) }}{{ seg.fields.intro.length > 30 ? '…' : '' }}
                  </span>
                  <el-button
                    v-if="detailEntry.status !== 'published'"
                    type="warning"
                    size="small"
                    style="margin-right: 8px;"
                    :loading="reanalyzeSingleLoading?.kbdId === detailEntry.id && reanalyzeSingleLoading?.seq === seg.seq"
                    :disabled="!canEditCurrent"
                    @click.stop="handleReanalyzeSingleImage(detailEntry, seg.seq !== undefined ? seg.seq : 0)"
                    title="重新识图此张"
                  >
                    <el-icon style="font-size: 14px;"><Refresh /></el-icon>
                    重新识图
                  </el-button>
                  <span class="toggle-arrow">{{ seg.expanded ? '▲' : '▼' }}</span>
                </div>

                <!-- 展开内容 -->
                <div v-if="seg.expanded" class="screenshot-body">
                  <!-- 1. 可见内容（根据截图类型决定截断方向，后端已处理） -->
                  <div class="ss-field">
                    <div class="ss-field-label">1. <strong>可见内容</strong>
                      <span v-if="seg.fields.fullText.length > seg.fields.visibleContent.length" class="ss-truncate-hint">
                        （显示 {{ seg.fields.visibleContent.length }} / 共 {{ seg.fields.fullText.length }} 行）
                      </span>
                    </div>
                    <ul v-if="seg.fields.visibleContent.length" class="ss-field-list">
                      <li v-for="(item, j) in seg.fields.visibleContent" :key="j">{{ item }}</li>
                    </ul>
                    <span v-else class="ss-empty">无</span>
                  </div>
                  <!-- Evidence v3：权威事实与模型推断分栏。未确认推断只供管理端复核。 -->
                  <template v-if="seg.evidence">
                    <div class="ss-field">
                      <div class="ss-field-label evidence-label-row">
                        <span>2. <strong>Observed Facts（可作为关键信号事实）</strong></span>
                        <el-tag size="small" type="success" effect="plain">直接观察</el-tag>
                      </div>
                      <ul v-if="seg.evidence.observedFacts.length" class="ss-field-list evidence-facts">
                        <li v-for="(fact, j) in seg.evidence.observedFacts" :key="`fact-${j}`">{{ fact }}</li>
                      </ul>
                      <span v-else class="ss-empty">未生成独立 Observed Facts；关键信号仍可使用上方 FULL_TEXT/OCR 原文</span>
                    </div>
                    <div
                      v-if="hasImageDescription(seg.evidence) || seg.evidence.inferences.length"
                      class="ss-field evidence-inferences"
                    >
                      <div class="ss-field-label evidence-label-row">
                        <span>3. <strong>语义描述</strong></span>
                        <el-tag
                          size="small"
                          :type="isExpertConfirmed(seg.evidence) ? 'success' : 'warning'"
                          effect="plain"
                        >
                          {{ inferenceStatusLabel(seg.evidence) }}
                        </el-tag>
                      </div>
                      <p v-if="hasImageDescription(seg.evidence)" class="ss-description">
                        {{ seg.evidence.description }}
                      </p>
                      <ul v-else class="ss-field-list">
                        <li v-for="(inference, j) in seg.evidence.inferences" :key="`inference-${j}`">{{ inference }}</li>
                      </ul>
                      <div v-if="!isExpertConfirmed(seg.evidence)" class="evidence-boundary-note">
                        仅供专家复核；不会进入 Agent 文档，也不会参与关键信号运行参数生成。
                      </div>
                    </div>
                  </template>
                  <!-- 历史 v2：只有源数据确实包含 KEY/TIPS 时才展示，不再制造“无”字段。 -->
                  <template v-else>
                    <div v-if="seg.fields.description || seg.fields.key.length" class="ss-field">
                      <div class="ss-field-label">2. <strong>{{ seg.fields.description ? '语义描述' : seg.errorLabel }}</strong></div>
                      <p v-if="seg.fields.description" class="ss-description">{{ seg.fields.description }}</p>
                      <ul v-else class="ss-field-list">
                        <li v-for="(item, j) in seg.fields.key" :key="j">{{ item }}</li>
                      </ul>
                    </div>
                    <div v-if="seg.fields.tips.length" class="ss-field">
                      <div class="ss-field-label">3. <strong>排障建议</strong></div>
                      <ul class="ss-field-list">
                        <li v-for="(item, j) in seg.fields.tips" :key="j">{{ item }}</li>
                      </ul>
                    </div>
                  </template>
                </div>
              </div>
            </template>
          </template>
        </div>

        <!-- 图片列表（从 images_json 渲染，权威数据源） -->
        <div v-if="detailEntry?.images_json?.length" class="section-block">
          <h4 class="section-title">图片列表 ({{ detailEntry.images_json.length }} 张)</h4>
          <div class="images-json-container">
            <template v-for="(img, imgIdx) in parsedImagesJson" :key="imgIdx">
              <div
                class="screenshot-card"
                :style="{ borderLeftColor: img.typeInfo.color }"
              >
                <!-- 收起状态：序号 + 类型标签 -->
                <div
                  class="screenshot-header"
                  :style="{ backgroundColor: img.typeInfo.bgColor }"
                  @click="img.expanded = !img.expanded"
                >
                  <span class="screenshot-badge" :style="{ color: img.typeInfo.color, borderColor: img.typeInfo.color }">
                    {{ img.typeInfo.icon }} img_{{ img.seq }}: {{ img.typeInfo.label }}
                  </span>
                  <span class="screenshot-intro-preview">
                    {{ img.section }}
                  </span>
                  <el-tag :type="qualityTagType(img.qualityStatus)" size="small" effect="plain">
                    {{ img.qualityStatus }}<template v-if="img.needsReview"> · 需复核</template>
                  </el-tag>
                  <el-tag
                    v-if="hasImageDescription(img) || img.inferences.length"
                    :type="isExpertConfirmed(img) ? 'success' : 'warning'"
                    size="small"
                    effect="plain"
                  >
                    {{ inferenceStatusLabel(img) }}
                  </el-tag>
                  <el-button
                    v-if="editingImageSeq !== img.seq"
                    type="primary"
                    size="small"
                    @click.stop="startEditImage(img)"
                    :disabled="!canEditCurrent"
                  >编辑识图内容</el-button>
                  <template v-else>
                    <el-button size="small" @click.stop="cancelEditImage">取消</el-button>
                    <el-button type="primary" size="small" :loading="imageSaveLoading" @click.stop="saveImageEdit">确认并保存修订</el-button>
                  </template>
                  <el-button
                    v-if="detailEntry.status !== 'published'"
                    type="warning"
                    size="small"
                    style="margin-right: 8px;"
                    :loading="reanalyzeSingleLoading?.kbdId === detailEntry.id && reanalyzeSingleLoading?.seq === img.seq"
                    :disabled="!canEditCurrent"
                    @click.stop="handleReanalyzeSingleImage(detailEntry, img.seq)"
                    title="重新识图此张"
                  >
                    <el-icon style="font-size: 14px;"><Refresh /></el-icon>
                    重新识图
                  </el-button>
                  <span class="toggle-arrow">{{ img.expanded ? '▲' : '▼' }}</span>
                </div>

                <!-- 展开内容 -->
                <div v-if="img.expanded" class="screenshot-body">
                  <template v-if="editingImageSeq === img.seq && imageEditDraft">
                    <div class="image-evidence-editor">
                      <label>所属章节</label>
                      <el-select v-model="imageEditDraft.section" size="small">
                        <el-option label="问题描述" value="problem_description" />
                        <el-option label="告警信息" value="alert_info" />
                        <el-option label="有效排查步骤" value="steps_text" />
                        <el-option label="根因" value="root_cause" />
                        <el-option label="解决方案" value="solution" />
                        <el-option label="操作影响" value="operational_impact" />
                        <el-option label="临时方案" value="is_temporary" />
                        <el-option label="建议总结" value="recommendations" />
                      </el-select>
                      <label>截图类型</label>
                      <el-select v-model="imageEditDraft.screenshotType" size="small">
                        <el-option label="任务截图" value="任务截图" />
                        <el-option label="告警截图" value="告警截图" />
                        <el-option label="弹框截图" value="弹框截图" />
                        <el-option label="终端截图" value="终端截图" />
                        <el-option label="日志截图" value="日志截图" />
                        <el-option label="配置截图" value="配置截图" />
                        <el-option label="其他截图" value="其他截图" />
                      </el-select>
                      <label>背景</label>
                      <el-select v-model="imageEditDraft.background" size="small">
                        <el-option v-for="color in ['白色', '黑色', '灰色', '彩色', '其他']" :key="color" :label="color" :value="color" />
                      </el-select>
                      <label>截图可见文字</label>
                      <el-input v-model="imageEditDraft.fullText" type="textarea" :rows="6" placeholder="每行一条，必须忠实记录截图可见文字" />
                      <label>Observed Facts</label>
                      <el-input v-model="imageEditDraft.observedFacts" type="textarea" :rows="4" placeholder="每行一条可直接观察事实，可用于生成关键信号" />
                      <label>Inferences</label>
                      <el-input v-model="imageEditDraft.inferences" type="textarea" :rows="3" placeholder="每行一条推断；不要把推断写成直接观察事实" />
                      <label>语义描述</label>
                      <el-input v-model="imageEditDraft.description" type="textarea" :rows="4" placeholder="这张截图对排障的含义" />
                    </div>
                    <el-alert
                      type="info"
                      :closable="false"
                      show-icon
                      title="确认并保存后，该截图语义标记为 expert_confirmed，并进入当前工作稿的 Agent 文档；既有关键信号会标记为 stale，需重新抽取并复核。模型原稿仍保留在 Revision 历史中。"
                    />
                  </template>
                  <template v-else>
                  <!-- 1. 背景颜色 -->
                  <div class="ss-field">
                    <div class="ss-field-label">背景颜色</div>
                    <span>{{ img.background }}</span>
                  </div>
                  <!-- 2. 截图类型 -->
                  <div class="ss-field">
                    <div class="ss-field-label">截图类型</div>
                    <span :style="{ color: img.typeInfo.color }">{{ img.typeInfo.label }}</span>
                  </div>
                  <!-- 3. 可见内容 -->
                  <div class="ss-field">
                    <div class="ss-field-label">
                      可见内容
                      <span v-if="img.fullText.length > img.visibleContent.length" class="ss-truncate-hint">
                        （显示 {{ img.visibleContent.length }} / 共 {{ img.fullText.length }} 行）
                      </span>
                    </div>
                    <ul v-if="img.visibleContent.length" class="ss-field-list">
                      <li v-for="(item, j) in img.visibleContent" :key="j">{{ item }}</li>
                    </ul>
                    <span v-else class="ss-empty">无</span>
                  </div>
                  <!-- 4. 语义描述 -->
                  <div class="ss-field">
                    <div class="ss-field-label">语义描述</div>
                    <p v-if="img.description" class="ss-description">{{ img.description }}</p>
                    <span v-else class="ss-empty">无</span>
                  </div>
                  <!-- 5. 文档上下文：证明图片位于哪个排障步骤，不把上下文当 OCR 事实 -->
                  <div class="ss-field evidence-context">
                    <div class="ss-field-label">文档上下文（非截图 OCR）</div>
                    <div><strong>前文：</strong>{{ img.contextBefore || '—' }}</div>
                    <div><strong>后文：</strong>{{ img.contextAfter || '—' }}</div>
                  </div>
                  <!-- 6. Evidence IR：观察事实与模型推测必须分栏展示 -->
                  <div class="ss-field">
                    <div class="ss-field-label">Observed Facts（可作为信号事实）</div>
                    <ul v-if="img.observedFacts.length" class="ss-field-list evidence-facts">
                      <li v-for="(fact, j) in img.observedFacts" :key="`fact-${j}`">{{ fact }}</li>
                    </ul>
                    <span v-else class="ss-empty">无；不得据此生成事实型信号</span>
                  </div>
                  <div class="ss-field evidence-inferences">
                    <div class="ss-field-label">
                      Inferences（模型推测，不得独立生成运行参数）
                      <el-tag
                        v-if="img.inferences.length"
                        :type="isExpertConfirmed(img) ? 'success' : 'warning'"
                        size="small"
                        effect="plain"
                      >
                        {{ inferenceStatusLabel(img) }}
                      </el-tag>
                    </div>
                    <ul v-if="img.inferences.length" class="ss-field-list">
                      <li v-for="(inference, j) in img.inferences" :key="`inference-${j}`">{{ inference }}</li>
                    </ul>
                    <span v-else class="ss-empty">无</span>
                    <div v-if="img.inferenceIssues.length" class="ss-empty">
                      风险码：{{ img.inferenceIssues.join(', ') }}
                    </div>
                  </div>
                  <details class="evidence-provenance">
                    <summary>识图追溯详情</summary>
                    <div>图片摘要：<code>{{ img.provenance.image_sha256 || '—' }}</code></div>
                    <div>识图模型：<code>{{ img.provenance.vision_model || '—' }}</code></div>
                    <div>Prompt 版本：<code>{{ img.provenance.prompt_revision || '—' }}</code></div>
                    <div>图像变换：<code>{{ img.provenance.transform || '—' }}</code></div>
                  </details>
                  </template>
                </div>
              </div>
            </template>
          </div>
        </div>

        <!-- 离线采集影响 -->
        <div class="section-block" v-loading="collectionImpactLoading">
          <h4 class="section-title">Offline Collection Impact（离线采集影响）</h4>
          <el-alert
            v-if="collectionImpact"
            :type="collectionImpact.offline_ready ? 'success' : 'warning'"
            :title="collectionImpact.offline_ready
              ? '离线采集依赖完整；发布后按最终分类执行增量同步'
              : '离线采集依赖尚未生成或不完整；KBD 仍可发布，发布后需执行增量同步并审核候选资源'"
            :closable="false"
          />
          <el-alert
            title="在线诊断与离线诊断共用 KBD 最终分类作为问题场景；KBD 一经发布即自动进入离线资源同步范围，无需配置离线专属开关。"
            type="info"
            :closable="false"
            style="margin-top: 12px"
          />
          <el-descriptions v-if="collectionImpact" :column="4" border size="small" style="margin-top: 12px">
            <el-descriptions-item label="采集需求">{{ collectionImpact.requirements.length }}</el-descriptions-item>
            <el-descriptions-item label="有效映射">{{ collectionImpact.matched_mappings.length }}</el-descriptions-item>
            <el-descriptions-item label="影响画像">{{ collectionImpact.affected_profiles.length }}</el-descriptions-item>
            <el-descriptions-item label="历史计划/制品">{{ collectionImpact.affected_plans.length }} / {{ collectionImpact.affected_artifacts.length }}</el-descriptions-item>
          </el-descriptions>
          <el-table v-if="collectionImpact?.missing_mappings.length" :data="collectionImpact.missing_mappings" border size="small" style="margin-top: 12px">
            <el-table-column prop="signal_id" label="Signal ID（信号标识）" min-width="150" />
            <el-table-column prop="acquire_tool" label="Acquire Tool（采集工具）" min-width="160" />
            <el-table-column prop="command" label="命令/关键字" min-width="220" />
          </el-table>
          <el-collapse v-if="collectionImpact" style="margin-top: 12px">
            <el-collapse-item title="生命周期联动规则">
              <p v-for="(value, key) in collectionImpact.change_policy" :key="key"><strong>{{ key }}：</strong>{{ value }}</p>
            </el-collapse-item>
          </el-collapse>
        </div>

        <!-- 审核备注 -->
        <div class="section-block">
          <h4 class="section-title">审核备注</h4>
          <div class="reviewer-identity-row">
            <span>审核记录身份：</span>
            <strong>{{ currentUser > 0 ? `#${currentUser}` : '未填写' }}</strong>
            <el-tag type="warning" size="small" effect="plain">未接入 SSO，不计为认证 Expert Gold</el-tag>
            <el-button text type="primary" size="small" @click="changeReviewerIdentity">{{ currentUser > 0 ? '更换' : '填写' }}</el-button>
          </div>
          <el-input
            v-model="reviewNote"
            type="textarea"
            :rows="3"
            placeholder="可填写审核意见或修改说明（若需拒绝，点击下方「拒绝」按钮填写原因）"
          />
        </div>
      </template>

      <template #footer>
        <el-button @click="detailDialogVisible = false">关闭</el-button>
        <template v-if="detailEntry && detailEntry.status === 'draft'">
          <el-button type="danger" @click="openRejectDialog(detailEntry)">拒绝</el-button>
          <el-button type="success" @click="handleApprove(detailEntry)">审核通过并发布</el-button>
        </template>
        <template v-else-if="detailEntry && detailEntry.status === 'rejected'">
          <el-button type="warning" @click="handleRepublish(detailEntry)">重新发布</el-button>
          <el-button type="info" @click="handleRevertToDraft(detailEntry)">退回草稿</el-button>
        </template>
        <template v-else-if="detailEntry && detailEntry.status === 'published'">
          <template v-if="detailEntry.maintenance_working">
            <el-button type="danger" plain @click="discardMaintenanceWorking">放弃维护稿</el-button>
            <el-button type="success" @click="publishMaintenanceWorking">发布维护版</el-button>
          </template>
          <el-button v-else type="primary" @click="createMaintenanceWorking">创建维护工作稿</el-button>
        </template>
        <template v-else-if="detailEntry">
          <el-button type="info" @click="handleRevertToDraft(detailEntry)">退回草稿</el-button>
        </template>
      </template>
    </el-dialog>

    <el-dialog
      v-model="batchJobDetailVisible"
      width="88%"
      title="批量任务详情"
      :close-on-click-modal="false"
    >
      <div v-loading="batchJobDetailLoading">
        <el-descriptions v-if="batchJobDetail" :column="4" border size="small" class="batch-detail-summary">
          <el-descriptions-item label="任务">{{ batchJobTypeLabel(batchJobDetail.job_type) }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="batchJobStatusTag(batchJobDetail.status)" size="small">
              {{ batchJobStatusLabel(batchJobDetail.status) }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="进度">
            {{ batchProgressLabel(batchJobDetail) }}
          </el-descriptions-item>
          <el-descriptions-item label="结果">
            成功 {{ batchJobDetail.succeeded_count }}，失败 {{ batchJobDetail.failed_count }}，中断 {{ batchJobDetail.interrupted_count || 0 }}
          </el-descriptions-item>
          <el-descriptions-item label="提交时间">{{ formatDate(batchJobDetail.created_at) }}</el-descriptions-item>
          <el-descriptions-item label="完成时间">{{ formatDate(batchJobDetail.completed_at) }}</el-descriptions-item>
          <el-descriptions-item label="Batch ID（批次编号）" :span="2">
            <code>{{ batchJobDetail.batch_id }}</code>
          </el-descriptions-item>
          <el-descriptions-item v-if="batchJobDetail.retry_of_batch_id" label="来源批次" :span="2">
            <code>{{ batchJobDetail.retry_of_batch_id }}</code>
          </el-descriptions-item>
          <el-descriptions-item v-if="batchJobDetail.retried_by_batch_id" label="重试批次" :span="2">
            <code>{{ batchJobDetail.retried_by_batch_id }}</code>
          </el-descriptions-item>
          <el-descriptions-item
            v-if="batchJobDetail.request_json?.reviewer_id"
            label="审核人 ID"
          >
            #{{ batchJobDetail.request_json.reviewer_id }}
          </el-descriptions-item>
          <el-descriptions-item
            v-if="batchJobDetail.request_json?.review_note"
            :label="batchJobDetail.job_type === 'reject' ? '统一拒绝原因' : '审核备注'"
            :span="3"
          >
            {{ batchJobDetail.request_json.review_note }}
          </el-descriptions-item>
        </el-descriptions>

        <el-table
          v-if="batchJobDetail?.items"
          :data="batchJobDetail.items"
          size="small"
          row-key="item_id"
          max-height="520"
        >
          <el-table-column prop="support_id" label="案例 ID" width="110" />
          <el-table-column prop="title" label="标题" min-width="260" show-overflow-tooltip />
          <el-table-column label="任务结果" width="90">
            <template #default="{ row }">
              <el-tag
                :type="row.status === 'succeeded' ? 'success' : row.status === 'failed' ? 'danger' : row.status === 'interrupted' ? 'warning' : 'info'"
                size="small"
              >
                {{ batchItemStatusLabel(row.status) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="KBD 当前状态" width="110">
            <template #default="{ row }">
              <el-tag
                v-if="row.kbd_status"
                :type="row.kbd_status === 'published' ? 'success' : row.kbd_status === 'rejected' ? 'danger' : row.kbd_status === 'archived' ? 'info' : 'warning'"
                size="small"
                effect="plain"
              >{{ statusLabel(row.kbd_status) }}</el-tag>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column :label="batchJobDetail?.job_type === 'reanalyze_images' ? '图片进度' : '工作进度'" width="100">
            <template #default="{ row }">{{ batchItemProgress(row) }}</template>
          </el-table-column>
          <el-table-column label="处理结果" min-width="210">
            <template #default="{ row }">{{ batchResultSummary(row) }}</template>
          </el-table-column>
          <el-table-column label="失败原因" min-width="260">
            <template #default="{ row }">
              <div v-if="row.status === 'failed' || row.status === 'interrupted'" class="batch-error-summary">
                <el-tag v-if="batchErrorCode(row)" type="danger" size="small" effect="plain">
                  {{ batchErrorCode(row) }}
                </el-tag>
                <span :class="{ 'batch-error-text': row.status === 'failed', 'batch-interrupted-text': row.status === 'interrupted' }">
                  {{ batchErrorMessage(row) }}
                </span>
                <el-collapse v-if="batchErrorDetail(row)" class="batch-error-detail">
                  <el-collapse-item title="查看完整错误详情" :name="`batch-error-${row.item_id}`">
                    <pre class="code rejected-candidate-json">{{ JSON.stringify(batchErrorDetail(row), null, 2) }}</pre>
                  </el-collapse-item>
                </el-collapse>
              </div>
              <span v-else>—</span>
              <el-collapse v-if="batchRejectedCandidates(row).length > 0" class="batch-rejected-candidates">
                <el-collapse-item
                  v-for="(candidate, index) in batchRejectedCandidates(row)"
                  :key="`batch-rejected-${row.item_id}-${index}`"
                  :title="`被拒候选 ${index + 1} · ${rejectedCandidatePresentation(candidate.reason_code).label}`"
                  :name="`batch-rejected-${row.item_id}-${index}`"
                >
                  <strong>{{ candidate.reason || '未提供拒绝原因' }}</strong>
                  <div class="field-hint">{{ rejectedCandidatePresentation(candidate.reason_code).guidance }}</div>
                  <pre class="code rejected-candidate-json">{{ JSON.stringify(candidate.signal || candidate.candidate, null, 2) }}</pre>
                </el-collapse-item>
              </el-collapse>
            </template>
          </el-table-column>
          <el-table-column label="完成时间" width="180">
            <template #default="{ row }">{{ formatDate(row.completed_at) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="130" fixed="right">
            <template #default="{ row }">
              <el-button
                link
                type="primary"
                :loading="batchItemActionLoadingId === row.item_id"
                @click="openBatchItemDetail(row)"
              >查看</el-button>
              <el-button
                link
                type="primary"
                :loading="batchItemActionLoadingId === row.item_id"
                @click="editBatchItem(row)"
              >编辑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <template #footer>
        <el-button :loading="batchJobDetailLoading" @click="batchJobDetail && loadBatchJobDetail(batchJobDetail.batch_id)">
          刷新
        </el-button>
        <el-button
          v-if="batchJobDetail && canRetryBatch(batchJobDetail)"
          type="warning"
          :loading="batchRetryLoadingId === batchJobDetail.batch_id"
          @click="retryUnsuccessfulBatch(batchJobDetail)"
        >重试未成功记录</el-button>
        <el-button type="primary" @click="batchJobDetailVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 拒绝弹窗 -->
    <el-dialog
      v-model="rejectDialogVisible"
      title="拒绝 KBD 条目"
      width="500px"
    >
      <p style="color: #606266; margin-bottom: 12px">
        条目：<strong>{{ rejectingEntry?.title }}</strong>
      </p>
      <el-form>
        <el-form-item label="拒绝原因" required>
          <el-input
            v-model="rejectNote"
            type="textarea"
            :rows="4"
            placeholder="请填写拒绝原因（将记录到 review_note）"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rejectDialogVisible = false">取消</el-button>
        <el-button type="danger" :loading="rejectLoading" @click="submitReject">确认拒绝</el-button>
      </template>
    </el-dialog>

    <!-- 审核责任人编辑对话框 -->
    <el-dialog
      v-model="reviewOwnerDialogVisible"
      :title="reviewOwnerDialogMode === 'create' ? '添加审核责任人' : '编辑审核责任人'"
      width="500px"
    >
      <el-form :model="reviewOwnerForm" label-width="80px">
        <el-form-item label="姓名" required>
          <el-input v-model="reviewOwnerForm.name" placeholder="请输入责任人姓名" maxlength="100" />
        </el-form-item>
        <el-form-item label="邮箱">
          <el-input v-model="reviewOwnerForm.email" placeholder="请输入邮箱（可选）" maxlength="255" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="reviewOwnerDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="reviewOwnerFormLoading" @click="submitReviewOwner">
          {{ reviewOwnerDialogMode === 'create' ? '创建' : '更新' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 批量设置审核责任人对话框 -->
    <el-dialog
      v-model="batchSetOwnerDialogVisible"
      title="批量设置审核责任人"
      width="500px"
    >
      <p style="color: #606266; margin-bottom: 12px">
        已选择 <strong>{{ selectedEntries.length }}</strong> 条 KBD，请选择发布审核责任人：
      </p>
      <el-form label-width="100px">
        <el-form-item label="审核责任人" required>
          <el-select
            v-model="batchSetOwnerSelectedId"
            placeholder="请选择责任人"
            style="width: 100%"
            filterable
          >
            <el-option
              v-for="owner in reviewOwners"
              :key="owner.id"
              :label="owner.name"
              :value="owner.id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="batchSetOwnerDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="batchSetOwnerLoading" @click="submitBatchSetReviewOwner">
          确认设置
        </el-button>
      </template>
    </el-dialog>

    <!-- 根因信号全库回刷：服务端选型（单批上限 100），需反复提交直至 remaining=0 -->
    <!-- 根因信号逐条编辑：保存即全量替换，后端复用抽取同一硬门禁逐条校验 -->
    <el-dialog v-model="rootSignalEditDialog" title="编辑根因信号（保存即全量替换）" width="760px" :close-on-click-modal="false">
      <el-alert
        type="info" :closable="false" show-icon style="margin-bottom: 12px;"
        title="关键词/证据须逐字可溯源到本 KBD 原文；executable 型采集参数须合法且只读——不合规保存会被后端逐条拒绝并回传原因。"
      />
      <div v-if="!rootSignalDraft.length" class="field-hint" style="margin-bottom: 12px;">暂无根因信号，点“新增一条”创建。</div>
      <el-card
        v-for="(sig, idx) in rootSignalDraft"
        :key="idx"
        shadow="never"
        style="margin-bottom: 12px;"
      >
        <template #header>
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span>信号 {{ idx + 1 }}</span>
            <el-button size="small" type="danger" plain @click="removeRootSignalDraft(idx)">删除</el-button>
          </div>
        </template>
        <el-form label-width="96px" size="small">
          <el-form-item label="锚点描述">
            <el-input v-model="sig.signal_text" placeholder="一句话特性结论（须能确证根因）" />
          </el-form-item>
          <el-form-item label="形态">
            <el-select v-model="sig.match_type" style="width: 280px;">
              <el-option label="executable（现场自动判定）" value="executable" />
              <el-option label="text（证据流关键词包含）" value="text" />
            </el-select>
          </el-form-item>
          <el-form-item label="判定">
            <el-select v-model="sig.match.type" style="width: 150px;">
              <el-option label="keyword" value="keyword" />
              <el-option label="regex" value="regex" />
            </el-select>
            <el-select v-model="sig.match.mode" style="width: 150px; margin-left: 8px;">
              <el-option label="全部命中 all" value="all" />
              <el-option label="任一命中 any" value="any" />
            </el-select>
          </el-form-item>
          <el-form-item label="关键词">
            <el-input v-model="sig._expectedText" type="textarea" :rows="2" placeholder="每行一个关键词/正则" />
          </el-form-item>
          <el-form-item v-if="sig.match_type === 'executable'" label="采集参数">
            <el-input
              v-model="sig._argsJsonText" type="textarea" :rows="4"
              placeholder='acquire.args 的 JSON，例如 {"command":"...","timeout":30}'
            />
            <div class="field-hint">工具 {{ sig.acquire?.tool || '（无 acquire：改判 text 或重新抽取）' }}；仅 executable 生效。</div>
          </el-form-item>
          <el-form-item label="溯源章节">
            <el-input v-model="sig.provenance.source_section" placeholder="root_cause / solution / …（信号出自的章节）" />
          </el-form-item>
          <el-form-item label="证据原文">
            <el-input v-model="sig.provenance.evidence" type="textarea" :rows="2" placeholder="逐字摘自 KBD 原文的证据摘录（须能溯源，否则后端拒）" />
          </el-form-item>
        </el-form>
      </el-card>
      <template #footer>
        <el-button size="small" @click="addRootSignalDraft">新增一条</el-button>
        <el-button @click="rootSignalEditDialog = false">取消</el-button>
        <el-button type="primary" :loading="rootSignalEditSaving" @click="saveRootSignalEdits">保存全部</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="rootSignalBackfillDialog" title="根因信号回刷" width="620px" :close-on-click-modal="false">
      <el-alert
        type="info" :closable="false" show-icon
        title="回刷只写 root_signal_json（AI 派生元数据）：不产生 KBD 新版本、不影响发布盖章，因此已发布条目也可回刷。单批上限 100 条，刷完一批可继续提交下一批，直到余量为 0。"
      />
      <el-form label-width="120px" class="root-signal-backfill-form">
        <el-form-item label="回刷范围">
          <el-checkbox-group v-model="rootSignalBackfillForm.statusesList">
            <el-checkbox value="draft">草稿</el-checkbox>
            <el-checkbox value="published">已发布</el-checkbox>
          </el-checkbox-group>
          <div class="field-hint">archive/reject 不参与线上定位，因此不在可选范围。</div>
        </el-form-item>
        <el-form-item label="只刷未抽取">
          <el-switch v-model="rootSignalBackfillForm.onlyMissing" />
          <div class="field-hint">关闭后连已抽取的一起重刷（适用于改过 Prompt 后全库重定形态，会重新烧 LLM）。</div>
        </el-form-item>
        <el-form-item label="分类前缀">
          <el-input v-model="rootSignalBackfillForm.categoryPrefix" placeholder="留空则全库；如：虚拟机" clearable />
        </el-form-item>
        <el-form-item label="本批上限">
          <el-input-number v-model="rootSignalBackfillForm.limit" :min="1" :max="100" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rootSignalBackfillDialog = false">取消</el-button>
        <el-button type="primary" :loading="rootSignalBackfillLoading" @click="handleRootSignalBackfill">提交本批</el-button>
      </template>
    </el-dialog>

    <!-- 删除是影响模型纠错样本的重要操作：原因必须由专家显式选择，正文/截图不会删除。 -->
    <el-dialog v-model="deleteSignalDialogVisible" title="删除关键信号" width="520px" :close-on-click-modal="false">
      <p class="delete-signal-hint">
        将从 Agent 验证规则中移除此信号；原始 KBD 正文和截图证据保持不变。请选择最符合的原因，供后续模型和工具改进使用。
      </p>
      <el-form label-position="top">
        <el-form-item label="删除原因" required>
          <el-select v-model="deleteSignalReason" placeholder="请选择删除原因" style="width: 100%">
            <el-option v-for="item in changeReasonOptions" :key="item[0]" :label="item[1]" :value="item[0]" />
          </el-select>
        </el-form-item>
        <el-form-item label="补充说明（可选）">
          <el-input
            v-model="deleteSignalNote"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="例如：这是正常 GPU 主机的示例说明，不应在异常主机上执行。"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="deleteSignalDialogVisible = false">取消</el-button>
        <el-button type="danger" :loading="signalSaveLoading" @click="submitDeleteSignal">确认删除</el-button>
      </template>
    </el-dialog>

    <!-- 关键信号 JSON 导入（2026-08-17）：仅追加语义，导入信号统一 needs_review 待复核 -->
    <el-dialog v-model="importSignalsDialogVisible" title="导入关键信号（JSON）" width="720px" :close-on-click-modal="false">
      <el-alert type="info" :closable="false" style="margin-bottom: 12px;">
        <template #title>
          导入为“仅追加”：不会覆盖或删除现有信号；ID 冲突会自动改用新 ID。导入的信号统一标记“待复核”（needs_review），需经 Signal Review 确认。已有暂存修改或未保存的新信号草稿会一并保存。
        </template>
      </el-alert>
      <el-form label-position="top">
        <el-form-item label="选择文件（可选）">
          <el-upload action="#" :auto-upload="false" :show-file-list="false" accept=".json" :on-change="handleImportFileChange">
            <el-button size="small" :icon="Upload">选择 .json 文件</el-button>
          </el-upload>
          <span v-if="importSignalsFileName" style="margin-left: 8px; color: var(--el-text-color-secondary); font-size: 12px;">{{ importSignalsFileName }}</span>
        </el-form-item>
        <el-form-item label="JSON 内容">
          <el-input
            v-model="importSignalsText"
            type="textarea"
            :rows="12"
            placeholder="支持三种形态：单条信号对象（含 acquire）；信号数组；完整信号文档（含 signals 数组，其验证规则/元数据会被丢弃并由页面按证据作用重建）"
          />
        </el-form-item>
        <el-form-item v-if="importSignalsPreview" label="解析结果">
          <el-tag size="small" type="success">
            {{ importSignalsPreview.signals.length }} 条信号 ·
            {{ importSignalsPreview.shape === 'doc' ? '完整文档' : importSignalsPreview.shape === 'array' ? '信号数组' : '单条信号' }}
          </el-tag>
          <el-tag v-if="importSignalsRegenCount > 0" size="small" type="warning" style="margin-left: 8px;">
            {{ importSignalsRegenCount }} 条 ID 将自动重新生成
          </el-tag>
          <el-tag v-if="importSignalsPreview.roleFixedCount > 0" size="small" type="info" style="margin-left: 8px;">
            {{ importSignalsPreview.roleFixedCount }} 条证据作用归一为必要证据
          </el-tag>
          <el-tag v-if="importSignalsPreview.droppedDocFields.length > 0" size="small" type="info" style="margin-left: 8px;">
            丢弃文档字段：{{ importSignalsPreview.droppedDocFields.join('、') }}
          </el-tag>
          <el-tag v-if="importSignalsPreview.strippedFields.length > 0" size="small" type="warning" style="margin-left: 8px;">
            剥离不支持字段：{{ importSignalsPreview.strippedFields.map((item) => `第 ${item.index + 1} 条 ${item.keys.join('/')}`).join('；') }}
          </el-tag>
        </el-form-item>
        <el-alert
          v-for="(error, index) in importSignalsErrors"
          :key="index"
          :title="error"
          type="error"
          :closable="false"
          style="margin-bottom: 8px;"
        />
        <el-form-item label="变更原因" required>
          <el-select v-model="importSignalsReason" placeholder="请选择变更原因" style="width: 100%">
            <el-option v-for="item in changeReasonOptions" :key="item[0]" :label="item[1]" :value="item[0]" />
          </el-select>
        </el-form-item>
        <el-form-item label="补充说明（可选）">
          <el-input
            v-model="importSignalsNote"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="例如：从 KBD XXXX 迁移存储网络丢包信号模式"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="importSignalsDialogVisible = false">取消</el-button>
        <el-button @click="runImportParse">解析检查</el-button>
        <el-button type="primary" :loading="signalSaveLoading" @click="submitImportSignals">确认导入</el-button>
      </template>
    </el-dialog>

    <SignalDryRunDialog
      v-model="signalDryRunVisible"
      :support-id="detailEntry?.support_id"
      :kbd-revision="(detailEntry?.maintenance_working || revisionState?.working_revision_id)
        ? (revisionState?.history?.find(h => h.id === (revisionState?.working_revision_id || detailEntry?.working_revision_id))?.revision_no || null)
        : null"
      :signal="signalDryRunSignal"
      :signal-index="signalDryRunIndex"
      :processing-index="signalDryRunProcessingIndex"
      @saved="handleVerificationAssetSaved"
    />

    <!-- 编辑弹窗 -->
    <el-dialog
      v-model="editDialogVisible"
      width="90%"
      class="premium-dialog"
      :fullscreen="editFullscreen"
      draggable
      align-center
      :close-on-click-modal="false"
    >
      <template #header>
        <div class="custom-dialog-header" style="display: flex; justify-content: space-between; align-items: center; width: 100%; padding-right: 32px; box-sizing: border-box;">
          <span class="el-dialog__title">编辑 KBD 条目</span>
          <el-button
            type="info"
            text
            circle
            :icon="FullScreen"
            class="fullscreen-toggle-btn"
            @click="editFullscreen = !editFullscreen"
            title="切换全屏"
          />
        </div>
      </template>
      <el-form label-width="80px" class="premium-form">
        <el-form-item label="标题">
          <el-input v-model="editTitle" placeholder="条目标题" />
        </el-form-item>
        <el-form-item label="分类">
          <el-select
            v-model="editCategoryId"
            filterable
            clearable
            placeholder="选择或搜索分类（仅叶子，如 虚拟机-001）"
            style="width: 300px"
            :loading="categoriesLoading"
          >
            <el-option
              v-for="cat in leafCategoryOptions"
              :key="cat.code"
              :value="cat.code"
              :label="`${cat.code}  ${cat.name}`"
            >
              <span style="font-family:monospace;color:#606266;font-size:12px">{{ cat.code }}</span>
              <span style="margin-left:8px;color:#909399;font-size:12px">{{ cat.name }}</span>
            </el-option>
          </el-select>
        </el-form-item>
        <el-form-item label="内容" class="flex-form-item">
          <el-input
            v-model="editContent"
            type="textarea"
            :rows="18"
            placeholder="Markdown 格式内容"
            style="font-family: monospace; font-size: 13px"
            class="editor-textarea"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="editLoading" @click="submitEdit">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style>
/* 采集类型下拉（qfk_var/qfk_log/qfk_*…）一次性展示全部选项，避免内层滚动。
   popper 挂载在 body 下，scoped 样式无法命中，故使用全局块。 */
.signal-tool-popper .el-select-dropdown__wrap,
.signal-tool-popper .el-select-dropdown__list {
  max-height: 480px;
}
</style>

<style scoped>
.kbd-review {
  min-width: 0;
  padding: 16px;
}

.semantic-entry-contract {
  margin: 10px 0 14px;
  padding: 12px;
  border: 1px solid var(--el-color-info-light-5);
  border-radius: 6px;
  background: var(--el-color-info-light-9);
}

.semantic-entry-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.semantic-entry-header .el-alert {
  flex: 1;
}

.semantic-entry-summary {
  margin-top: 10px;
}

.semantic-entry-inputs {
  margin-top: 12px;
}

.semantic-entry-inputs > strong {
  display: inline-block;
  margin-right: 8px;
  font-size: 13px;
}

.semantic-entry-inputs .field-hint {
  display: inline;
  margin: 0;
}

/* .field-hint 默认带 94px 缩进（服务于信号表单布局），表格内需复位 */
.semantic-entry-summary .field-hint {
  display: inline;
  margin: 0;
}

.semantic-entry-inputs ul {
  margin: 6px 0 0;
  padding-left: 20px;
  color: var(--el-text-color-regular);
}

/* 详情预览：适用范围 / 澄清问题 / 原文关联与正反例 */
.semantic-scope-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}

.semantic-scope-key {
  min-width: 72px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.semantic-field-id {
  margin-left: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.semantic-question-list li {
  margin: 6px 0;
}

.semantic-profile-audit {
  margin-top: 12px;
}

.semantic-profile-audit ul {
  margin: 0;
  padding-left: 16px;
}

.semantic-profile-audit li {
  margin: 4px 0;
}

.semantic-example-text {
  margin-left: 8px;
  color: var(--el-text-color-regular);
}

.signal-edit-mode-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.json-actions {
  display: flex;
  gap: 8px;
}

.signal-json-container {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}

.signal-json-textarea :deep(textarea) {
  font-family: Menlo, Monaco, Consolas, 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.5;
  background-color: var(--el-fill-color-light);
}

.signal-json-error-alert {
  margin-top: 4px;
}

/* 过滤栏搜索/重置按钮容器：flex 保持同行同高 */
.filter-btn-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: nowrap;
}

/* 操作列按钮容器：nowrap 防止换行 */
.action-btn-group {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  justify-content: flex-start;
  gap: 8px;
}

.action-btn-group :deep(.el-button + .el-button) {
  margin-left: 0;
}

.batch-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 12px;
  margin-bottom: 8px;
  background: var(--el-color-primary-light-9);
  border-radius: 6px;
  flex-wrap: wrap;
}
.batch-toolbar .batch-info {
  font-size: 13px;
  color: var(--el-color-primary);
  margin-right: 8px;
}

.batch-jobs-card {
  margin-bottom: 12px;
  transition: all 0.2s ease-in-out;
}

.batch-jobs-card.is-collapsed {
  margin-bottom: 10px;
}

.batch-jobs-card.is-collapsed :deep(.el-card__body) {
  display: none !important;
  padding: 0 !important;
}

.batch-jobs-card :deep(.el-card__header) {
  padding: 10px 14px;
}

.batch-jobs-card :deep(.el-card__body) {
  padding: 0 14px 10px;
}

.review-owners-card {
  margin-bottom: 12px;
  transition: all 0.2s ease-in-out;
}

.review-owners-card.is-collapsed {
  margin-bottom: 10px;
}

.review-owners-card.is-collapsed :deep(.el-card__body) {
  display: none !important;
  padding: 0 !important;
}

.review-owners-card :deep(.el-card__header) {
  padding: 10px 14px;
}

.review-owners-card :deep(.el-card__body) {
  padding: 0 14px 10px;
}

.review-owners-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  user-select: none;
}

.review-owners-header.clickable {
  cursor: pointer;
}

.review-owners-header-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.review-owners-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.batch-jobs-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  user-select: none;
}

.batch-jobs-header.clickable {
  cursor: pointer;
}

.batch-jobs-header-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.batch-status-chip {
  margin-left: 6px;
  font-size: 11px;
}

.batch-toggle-button {
  display: inline-flex;
  align-items: center;
  font-weight: 500;
  margin-left: 4px;
}

.batch-toggle-button .toggle-icon {
  margin-left: 2px;
}

.batch-jobs-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.batch-jobs-pagination {
  justify-content: flex-end;
  margin-top: 10px;
}

.batch-error-summary {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}

.batch-error-detail {
  width: 100%;
}

.batch-jobs-hint {
  margin-left: 12px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: normal;
}

.batch-progress-cell {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) auto;
  align-items: center;
  gap: 10px;
}

.batch-success-count {
  color: var(--el-color-success);
  margin-right: 12px;
}

.batch-failed-count {
  color: var(--el-text-color-secondary);
}

.batch-failed-count.active,
.batch-error-text {
  color: var(--el-color-danger);
}

.batch-interrupted-count {
  color: var(--el-color-warning);
  margin-left: 12px;
}

.batch-interrupted-text {
  color: var(--el-color-warning);
}

.batch-detail-summary {
  margin-bottom: 14px;
}

.batch-detail-summary code {
  word-break: break-all;
}

.signal-count-producer { color: var(--el-color-warning); font-weight: 600; }
.signal-count-consumer { color: var(--el-color-primary); font-weight: 600; }

.page-header {
  margin-bottom: 14px;
}

.page-title {
  margin: 0 0 8px;
  font-size: 22px;
  color: #303133;
}

.page-desc {
  margin: 0;
  color: #666;
  font-size: 14px;
  line-height: 1.5;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.filter-card {
  margin-bottom: 12px;
}

.filter-card :deep(.el-card__body) {
  padding: 12px 14px;
}

.filter-row :deep(.el-col) {
  min-width: 0;
}

.filter-row :deep(.el-input),
.filter-row :deep(.el-select) {
  width: 100%;
}

.category-nav {
  display: flex;
  align-items: center;
  margin-bottom: 8px;
}

.category-nav :deep(.el-select) {
  max-width: 100%;
}

.category-nav :deep(.el-select-dropdown__wrap) {
  max-height: 480px;
}

.table-card {
  min-height: 400px;
}

.table-card :deep(.el-card__body) {
  padding: 12px 14px 10px;
}

.kbd-table :deep(.el-table__cell) {
  padding: 6px 0;
}

.kbd-table :deep(.cell) {
  min-width: 0;
  padding: 0 8px;
  line-height: 20px;
  white-space: nowrap;
}

.kbd-table :deep(.el-table__header .cell) {
  color: #606266;
  font-weight: 600;
}

.kbd-table :deep(.el-tag) {
  white-space: nowrap;
}


.support-link {
  color: #409eff;
  text-decoration: none;
  font-family: monospace;
  font-size: 13px;
}
.support-link:hover {
  text-decoration: underline;
}

.entry-title {
  display: block;
  max-width: 100%;
  color: #303133;
  line-height: 1.45;
  white-space: normal;
  overflow-wrap: anywhere;
}

.category-tag {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  font-size: 12px;
  color: #909399;
  background: #f5f7fa;
  padding: 2px 6px;
  border-radius: 3px;
  text-overflow: ellipsis;
  vertical-align: middle;
  white-space: nowrap;
}

.pagination-wrapper {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}

@media (max-width: 1280px) {
  .kbd-review {
    padding: 12px;
  }

  .filter-card :deep(.el-card__body),
  .table-card :deep(.el-card__body) {
    padding-right: 12px;
    padding-left: 12px;
  }

  .kbd-table :deep(.cell) {
    padding-right: 6px;
    padding-left: 6px;
  }

  .action-btn-group {
    gap: 5px;
  }
}

@media (max-width: 900px) {
  .page-desc {
    white-space: normal;
  }

  .filter-row :deep(.el-col) {
    margin-bottom: 8px;
  }
}

.section-block {
  margin-top: 20px;
}

.section-title {
  margin: 0 0 10px;
  font-size: 14px;
  font-weight: 600;
  color: #303133;
  padding-bottom: 6px;
  border-bottom: 1px solid #ebeef5;
}

.text-muted {
  color: #909399;
}

/* Markdown 渲染区 */
.md-render {
  background: #fafafa;
  border: 1px solid #ebeef5;
  border-radius: 4px;
  padding: 16px 20px;
  max-height: 480px;
  overflow-y: auto;
  font-size: 14px;
  line-height: 1.7;
  color: #303133;
}

.md-render :deep(.md-h2),
.md-render :deep(h2) {
  font-size: 16px;
  font-weight: 700;
  color: #1a1a2e;
  margin: 18px 0 8px;
  padding-bottom: 4px;
  border-bottom: 2px solid #409eff22;
}

.md-render :deep(.md-h3),
.md-render :deep(h3) {
  font-size: 14px;
  font-weight: 600;
  color: #303133;
  margin: 12px 0 6px;
}

.md-render :deep(.md-p),
.md-render :deep(p) {
  margin: 4px 0;
}

.md-render :deep(.md-blockquote),
.md-render :deep(blockquote) {
  background: #f0f9ff;
  border-left: 4px solid #409eff;
  border-radius: 0 4px 4px 0;
  padding: 8px 14px;
  margin: 8px 0;
  color: #4a6fa5;
  font-size: 13px;
}

.md-render :deep(.md-list),
.md-render :deep(ul),
.md-render :deep(ol) {
  margin: 6px 0 6px 20px;
  padding: 0;
}

.md-render :deep(.md-list li),
.md-render :deep(li) {
  margin: 3px 0;
}

.md-render :deep(code) {
  background: #f5f7fa;
  border: 1px solid #e4e7ed;
  border-radius: 3px;
  padding: 1px 5px;
  font-family: monospace;
  font-size: 13px;
  color: #c0392b;
}

.md-render :deep(strong) {
  font-weight: 700;
  color: #1a1a2e;
}

/* 内容预览：标题行（含编辑按钮） */
.section-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
.section-header-row .section-title {
  margin: 0;
  border-bottom: none;
  padding-bottom: 0;
}
.section-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.generation-fingerprint {
  margin: 8px 0;
  font-family: monospace;
  overflow-wrap: anywhere;
}

.proposal-summary {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 10px 0;
  color: #606266;
  font-size: 13px;
}

.generation-trace-details,
.evidence-provenance {
  margin: 8px 0;
  color: #606266;
  font-size: 12px;
}

.generation-trace-details summary,
.evidence-provenance summary {
  width: fit-content;
  cursor: pointer;
  color: #409eff;
}

.generation-trace-details > div,
.evidence-provenance > div {
  display: grid;
  grid-template-columns: 100px minmax(0, 1fr);
  gap: 8px;
  margin-top: 6px;
}

.evidence-policy-editor {
  margin: 10px 0 14px;
  padding: 10px 12px;
  border: 1px solid #d9ecff;
  border-radius: 6px;
  background: #f4f9ff;
}
.evidence-policy-editor > div:first-child {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.evidence-policy-editor .field-hint {
  margin-left: 0;
  margin-bottom: 0;
}

.expert-validation-panel {
  margin-top: 10px;
  padding: 12px 14px;
  border: 1px solid #b3e19d;
  border-radius: 6px;
  background: #f0f9eb;
}

.expert-validation-panel.is-warning {
  border-color: #f3d19e;
  background: #fdf6ec;
}

.expert-validation-panel.is-error {
  border-color: #fab6b6;
  background: #fef0f0;
}

.validation-summary {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.validation-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 20px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  color: #fff;
  background: #67c23a;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
}

.is-warning .validation-icon { background: #e6a23c; }
.is-error .validation-icon { background: #f56c6c; }

.validation-issue {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 10px 0 0 30px;
  padding-top: 10px;
  border-top: 1px solid rgba(144, 147, 153, 0.22);
}

.validation-issue-content {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.validation-issue-content code {
  color: #909399;
  font-size: 12px;
}

.validation-signal-link {
  align-self: flex-start;
  height: auto;
  padding: 0;
  font-family: monospace;
  line-height: 1.45;
  text-align: left;
  white-space: normal;
}

.image-evidence-editor {
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr);
  align-items: start;
  gap: 10px 12px;
  margin-bottom: 12px;
}

.image-evidence-editor > label {
  padding-top: 6px;
  color: #606266;
  font-size: 13px;
  font-weight: 600;
}

.reviewer-identity-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  color: #606266;
  font-size: 13px;
}

.delete-signal-hint {
  margin: 0 0 16px;
  color: var(--el-text-color-regular);
  line-height: 1.65;
}

/* 选中态只改变颜色和背景，不改变文字尺寸/字重，避免切换时布局跳动。 */
.signal-card :deep(.el-radio-button__inner) {
  min-width: 96px;
  height: 32px;
  padding: 7px 15px;
  font-size: 12px;
  font-weight: 400;
  line-height: 16px;
}

/* 图片列表容器（images_json 渲染） */
.images-json-container {
  margin-top: 8px;
}

/* 截图说明 accordion 卡片 */
.screenshot-card {
  border: 1px solid #e4e7ed;
  border-left: 4px solid #909399;  /* 左侧彩色竖线，由 :style 覆盖 */
  border-radius: 4px;
  margin: 8px 0;
  overflow: hidden;
}

.screenshot-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  cursor: pointer;
  user-select: none;
  transition: filter 0.15s;
}
.screenshot-header:hover {
  filter: brightness(0.97);
}

.screenshot-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  padding: 2px 8px;
  border: 1px solid currentColor;
  border-radius: 4px;
  white-space: nowrap;
}

.screenshot-intro-preview {
  flex: 1;
  font-size: 12px;
  color: #909399;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.toggle-arrow {
  font-size: 11px;
  color: #909399;
  margin-left: auto;
}

.screenshot-body {
  padding: 10px 16px 12px;
  background: #fff;
  border-top: 1px solid #ebeef5;
}

.ss-field {
  margin-bottom: 10px;
}
.ss-field:last-child {
  margin-bottom: 0;
}

.ss-field-label {
  font-size: 13px;
  color: #303133;
  margin-bottom: 4px;
}
.evidence-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ss-field-list {
  margin: 0 0 0 20px;
  padding: 0;
  list-style: disc;
}
.ss-field-list li {
  font-size: 13px;
  color: #606266;
  line-height: 1.7;
}
.evidence-context,
.evidence-provenance {
  padding: 8px 10px;
  border-radius: 4px;
  background: #f5f7fa;
  color: #606266;
  font-size: 12px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.evidence-facts {
  border-left: 3px solid #67c23a;
  padding-left: 18px;
}
.evidence-inferences {
  padding: 8px 10px;
  border: 1px solid #f3d19e;
  border-radius: 4px;
  background: #fdf6ec;
}
.evidence-boundary-note {
  margin-top: 6px;
  color: #b88230;
  font-size: 12px;
  line-height: 1.6;
}
.evidence-provenance code {
  font-size: 11px;
  word-break: break-all;
}
.ss-empty {
  font-size: 13px;
  color: #c0c4cc;
  font-style: italic;
}
.ss-truncate-hint {
  font-size: 11px;
  color: #909399;
  font-weight: normal;
  margin-left: 6px;
}

/* 关键信号面板（QKV / QFK） */
.signal-group {
  margin-bottom: 14px;
}
.signal-group-title {
  font-size: 13px;
  font-weight: 600;
  color: #606266;
  margin: 6px 0 8px;
  padding-left: 8px;
  border-left: 3px solid #409eff;
}
.signal-card {
  border: 1px solid #ebeef5;
  border-radius: 6px;
  margin-bottom: 8px;
  background: #fafafa;
  scroll-margin-top: 28px;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.signal-card.is-focused {
  border-color: #409eff;
  box-shadow: 0 0 0 3px rgba(64, 158, 255, 0.16);
}
.signal-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-bottom: 1px solid #ebeef5;
}
.signal-card-actions {
  display: flex;
  gap: 4px;
}
.signal-card-body {
  padding: 8px 10px;
}
.rejected-candidate-reason {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 4px;
}
.rejected-candidate-reason strong {
  line-height: 24px;
}
.signal-evidence-details,
.signal-advanced-details {
  margin: 7px 0 2px;
  padding: 6px 8px;
  border: 1px solid #ebeef5;
  border-radius: 5px;
  background: #fff;
  color: #606266;
  font-size: 12px;
}
.signal-evidence-details summary,
.signal-advanced-details summary {
  cursor: pointer;
  color: #409eff;
  user-select: none;
}
.signal-advanced-details .field-hint {
  margin-left: 94px;
}
.signal-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 3px 0;
  font-size: 13px;
}
.signal-row.is-multiline,
.command-preview-row {
  align-items: flex-start;
}
.signal-k {
  flex: 0 0 84px;
  width: 84px;
  color: #909399;
  line-height: 24px;
  min-height: 24px;
  display: inline-flex;
  align-items: center;
}
.signal-v {
  flex: 1;
  color: #303133;
  word-break: break-all;
  line-height: 24px;
}
.signal-v.code {
  font-family: monospace;
  background: #f0f2f5;
  padding: 0 4px;
  border-radius: 3px;
}
.command-preview-row .signal-v {
  min-width: 0;
}
.command-preview-panel {
  margin-top: 5px;
  padding: 8px 10px;
  border: 1px solid #d9ecff;
  border-radius: 5px;
  background: #f4f9ff;
}
.command-preview-panel > code {
  display: block;
  overflow-x: auto;
  padding: 7px 9px;
  border-radius: 4px;
  background: #1f2937;
  color: #e5e7eb;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
.command-preview-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  color: #606266;
  font-size: 12px;
  flex-wrap: wrap;
}
.field-hint.command-preview-notice {
  margin: 6px 0 0;
}

/* 产出变量预览胶囊 */
.produces-preview-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
/* alias 有效 key 显示样式 */
.produce-alias-key {
  font-weight: 700;
  color: #2563eb;
}
.produce-alias-arrow {
  margin: 0 3px;
  color: #94a3b8;
  font-size: 11px;
}
.produce-catalog-name {
  color: #64748b;
  font-size: 11px;
}
.produce-preview-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  font-size: 12px;
}
.produce-preview-chip .produce-name {
  font-weight: 600;
  color: #0f172a;
}
.produce-preview-chip .produce-path {
  color: #2563eb;
  font-size: 11px;
}
.produce-preview-chip .produce-path code {
  background: #e0e7ff;
  padding: 1px 4px;
  border-radius: 3px;
}
.produce-preview-chip.is-derived {
  background: #f0fdf4;
  border-color: #bbf7d0;
}
.produce-preview-chip.is-derived .produce-name {
  color: #166534;
}
.produce-preview-chip.is-derived .derived-badge-sub {
  font-size: 10px;
  background: #dcfce7;
  color: #15803d;
  padding: 0 4px;
  border-radius: 2px;
  margin-left: 2px;
}
.produce-preview-chip.is-derived .produce-path code {
  background: #dcfce7;
  color: #166534;
}
.output-processing-preview-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.output-processing-preview-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 5px;
  font-size: 12px;
  line-height: 1.4;
}
.output-processing-preview-chip.is-assert {
  background: #fefce8;
  border: 1px solid #fef08a;
  color: #854d0e;
}
.output-processing-preview-chip.is-derive {
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  color: #166534;
}
.output-processing-preview-chip .op-mode-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 5px;
  border-radius: 3px;
  color: #fff;
}
.output-processing-preview-chip .op-mode-tag.is-assert {
  background: #eab308;
}
.output-processing-preview-chip .op-mode-tag.is-derive {
  background: #22c55e;
}
.output-processing-preview-chip .op-input {
  font-family: var(--el-font-family-monospace, monospace);
  font-weight: 600;
  color: #1e293b;
  background: rgba(255, 255, 255, 0.85);
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid rgba(0, 0, 0, 0.06);
}
.output-processing-preview-chip .op-condition {
  font-family: var(--el-font-family-monospace, monospace);
  font-weight: 600;
  color: #a16207;
}
.output-processing-preview-chip .op-arrow {
  color: #94a3b8;
  font-size: 11px;
  margin: 0 1px;
}
.output-processing-preview-chip .op-extract-detail {
  color: #15803d;
  font-size: 12px;
}
.output-processing-preview-chip .op-target-var {
  color: #0f172a;
}
.output-processing-preview-chip .op-target-var strong {
  font-weight: 600;
}
.output-processing-preview-chip .op-type {
  font-size: 11px;
  color: #64748b;
  margin-left: 3px;
  background: #e2e8f0;
  padding: 1px 4px;
  border-radius: 3px;
}
.output-processing-preview-chip .op-extra-badge {
  font-size: 11px;
  padding: 1px 4px;
  border-radius: 3px;
}
.output-processing-preview-chip .op-extra-badge.is-negate {
  background: #fee2e2;
  color: #b91c1c;
}

/* 执行结果两步处理流式卡片（阅览态） */
.signal-processing-preview {
  margin: 8px 0;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
}
.processing-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid #e2e8f0;
}
.processing-preview-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}
.processing-preview-title .title-icon {
  color: #3b82f6;
  font-size: 15px;
}
.processing-preview-step {
  padding: 8px 10px;
  background: #ffffff;
  border: 1px solid #edf2f7;
  border-radius: 6px;
}
.step-badge-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.step-badge-row .stage-number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #3b82f6;
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
}
.step-badge-row .step-title {
  font-size: 12.5px;
  color: #0f172a;
}
.step-badge-row .step-subtitle {
  font-size: 11px;
  color: #64748b;
  margin-left: 2px;
}
.step-details-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 6px 14px;
}
.preview-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
  min-width: 0;
}
.preview-item.full-width {
  grid-column: 1 / -1;
}
.preview-k {
  color: #64748b;
  font-weight: 500;
  flex-shrink: 0;
  min-width: 56px;
}
.preview-v {
  color: #1e293b;
  word-break: break-all;
  min-width: 0;
}
.preview-v.code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  background: #f1f5f9;
  padding: 1px 5px;
  border-radius: 3px;
  color: #0f172a;
}
.preview-v.ai-instruction code {
  display: block;
  padding: 4px 8px;
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 4px;
  color: #475569;
  font-size: 11.5px;
  line-height: 1.5;
  white-space: pre-wrap;
}
.step-connector-icon {
  text-align: center;
  color: #3b82f6;
  font-weight: 700;
  font-size: 13px;
  line-height: 18px;
  margin: 2px 0;
  user-select: none;
}
.pattern-container {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.pattern-badge {
  display: inline-block;
  padding: 1px 6px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 3px;
  font-size: 11.5px;
  color: #0f172a;
}
.highlight-var {
  color: #16a34a;
  font-weight: 700;
}

/* 产出变量单元列表 */
.produces-units-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.produce-unit-card {
  padding: 8px 10px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
}
.produce-unit-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  padding-bottom: 4px;
  border-bottom: 1px dashed #e2e8f0;
}
.produce-unit-title {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}

/* 产出变量迷你编辑器 */
.produces-editor-mini {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.produce-item-mini {
  display: flex;
  align-items: center;
  gap: 8px;
}
.derived-variable-tag {
  display: inline-flex;
  align-items: center;
  margin-left: 2px;
}
.derived-pill {
  font-weight: 600;
  letter-spacing: 0.2px;
}
.derived-date-alert {
  margin-top: 6px;
  margin-bottom: 4px;
}
.qfk-formatter-control {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.qfk-formatter-options {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.qfk-formatter-option {
  min-width: 72px;
  margin-left: 0 !important;
  border-radius: 3px;
}
.qfk-formatter-default {
  color: #909399;
  font-size: 12px;
}
.inline-controls,
.variable-chips,
.pipeline-warning .signal-v {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.pipeline-warning .signal-v {
  align-items: flex-start;
}
.pipeline-warning .el-alert {
  flex: 1;
}
.extract-advanced {
  color: #606266;
}
.extract-advanced summary {
  cursor: pointer;
  line-height: 28px;
}
.advanced-grid {
  display: grid;
  grid-template-columns: 100px minmax(180px, 1fr);
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.muted {
  color: #909399;
}

/* 关键信号字段注释说明（实例 + 规则），对齐 MatcherEditor 视觉 */
.field-hint {
  font-size: 12px;
  color: #909399;
  line-height: 1.4;
  margin: 2px 0 6px 94px;
}

/* 根因信号面板与回刷表单：沿用 .field-hint 字号但去掉信号表单的 94px 缩进 */
.root-signal-list .field-hint,
.root-signal-backfill-form .field-hint {
  margin-left: 0;
  display: block;
}

/* v2 多信号列表：每条信号一张卡片，卡片间留白区分 */
.root-signal-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.root-signal-card :deep(.el-card__header) {
  padding: 8px 14px;
  font-weight: 600;
  font-size: 13px;
}

/* QKV 采集类型旁的「任务失败型/告警型」性质标注 */
.signal-nature {
  font-size: 12px;
  color: #909399;
  margin-left: 8px;
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
}

.signal-type-row :deep(.el-select) {
  width: min(360px, 100%);
  flex: 0 1 360px;
  min-width: 240px;
}

@media (max-width: 760px) {
  .signal-type-row {
    flex-wrap: wrap;
  }

  .signal-type-row :deep(.el-select) {
    flex-basis: min(360px, calc(100% - 94px));
  }

  .signal-type-row .signal-nature {
    flex-basis: 100%;
    margin-left: 94px;
    white-space: normal;
  }
}

/* 关键字 × 分类基线 软校验命中时高亮为告警色 */
.field-hint.keyword-check.is-warn {
  color: #e6a23c;
  font-weight: 500;
}
</style>
