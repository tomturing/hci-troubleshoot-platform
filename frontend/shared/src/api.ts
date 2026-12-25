/**
 * API 客户端 - Axios 封装
 * 自动注入 X-Client-ID 和 traceparent 头
 */

import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios'
import { generateUUID } from './utils/crypto'
import type {
  CaseCreate,
  CloseReason,
  CaseResponse,
  CaseListResponse,
  CaseStatsResponse,
  ClientListResponse,
  ConversationResponse,
  MessageResponse,
  AssistantInfo,
  AssistantsResponse,
  EnvType,
  EnvironmentCreate,
  EnvironmentResponse,
  EnvironmentListResponse,
  EnvironmentContextResponse,
  CaseUpdate,
  DiagnosisSession,
  DiagnosisWorkspace,
  DiagnosisUploadSession,
  CollectionPlan,
  CollectorArtifact,
  EvidenceAssessment,
  SupplementPlan,
  EvidenceBundle,
  DiagnosisRun,
  SignalEvaluation,
  DiagnosisCandidate,
  DiagnosisReport,
  DiagnosisTimelineEvent,
  LegalHold,
  DeletionJob,
  OfflineScenario,
  OfflineScenarioOption,
  CollectorDefinition,
  CollectorDefinitionWrite,
  CollectorReviewStatus,
  OfflineSignalMapping,
  OfflineSignalMappingWrite,
  ManagedDiagnosisSessionList,
  DiagnosisManagementRecord,
  DiagnosisManagementAction,
  CollectorTrustStore,
  CollectorRevocationList,
  CollectionProfileSnapshot,
  KbdCollectionImpact,
  OfflineResourceSyncBatch,
  OfflineResourceSyncHistory,
} from './types'

/** RFC 7807 子集：case-service 的日志收集错误即此结构（见 log_collect_errors.py）。 */
export interface ApiProblem {
  code?: string
  title?: string
  detail?: string
  user_hint?: string
  ops_hint?: string
  status?: number
  retryable?: string
  request_id?: string
}

/**
 * 把 FastAPI 参数校验错误的 `detail` 数组压成一行人话。
 *
 * `RequestValidationError` 的 detail 是数组，元素形如
 * `{ type, loc, msg, ctx: { error } }`。它此前被当成普通对象展开：
 * `problem.detail` / `problem.message` 都不存在，得到一个全空 problem，
 * `formatApiProblem` 返回空串，`error.message` 于是原样保留 axios 的
 * `Request failed with status code 422`。
 * 2026-11-11 Q2026111100469 即此：真实原因「收集范围不能超过 30 天」被整段吞掉，
 * 现场只能看到一个没有任何信息量的状态码，只能靠翻服务端日志才还原。
 */
function extractValidationMessages(items: unknown[]): string {
  const messages: string[] = []
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const entry = item as Record<string, unknown>
    const ctx = entry.ctx as Record<string, unknown> | undefined
    // Pydantic v2 把原始 ValueError 放在 ctx.error；msg 会多一个 `Value error, ` 前缀。
    // 优先取原文，去掉框架前缀后再展示，客户才看得懂该改什么。
    const raw = typeof ctx?.error === 'string' && ctx.error.trim() ? ctx.error : entry.msg
    if (typeof raw !== 'string') continue
    const text = raw.replace(/^Value error,\s*/, '').trim()
    if (text) messages.push(text)
  }
  // 同一批校验里多个字段常报同一条错：去重后按出现顺序拼接，不重复刷屏
  return Array.from(new Set(messages)).join('；')
}

/**
 * 从错误响应中提取结构化 problem。
 *
 * 兼容四种后端形态：
 * - `{"detail": {code,title,detail,user_hint}}`（case-service 业务错误）
 * - `{"detail": "..."}`（FastAPI 默认）
 * - `{"detail": [{type,loc,msg,ctx}]}`（FastAPI 参数校验 422）
 * - `{"error": {code,message,request_id}}`（shared 兜底 500）
 */
export function extractApiProblem(data: unknown): ApiProblem | null {
  if (!data || typeof data !== 'object') return null
  const payload = data as Record<string, unknown>
  const candidate = payload.detail ?? payload.error
  if (typeof candidate === 'string') return { detail: candidate }
  // 数组必须在对象分支之前判：数组 typeof 也是 'object'，会漏进下面的展开逻辑
  if (Array.isArray(candidate)) {
    const detail = extractValidationMessages(candidate)
    // 解析不出任何原因时返回 null：宁可保留 axios 原文，也不要造一个空 problem
    return detail ? { detail } : null
  }
  if (!candidate || typeof candidate !== 'object') return null
  const problem = candidate as Record<string, unknown>
  const detail = problem.detail ?? problem.message
  return {
    ...(problem as ApiProblem),
    detail: typeof detail === 'string' ? detail : '',
  }
}

/**
 * 把 problem 格式化成"一眼看出具体问题"的一行文案。
 *
 * 现场教训（2026-10-27）：上传接口抛 PermissionError 时前端只显示
 * `Request failed with status code 500`，工单里无法判断是存储、权限还是网络。
 * 因此这里固定输出 `[码] 标题；详情；建议：…`，缺什么就省什么，绝不返回空串。
 */
export function formatApiProblem(problem: ApiProblem): string {
  const detail = (problem.detail || '').trim()
  const title = (problem.title || '').trim()
  const codeTag = problem.code ? `[${problem.code}]` : ''
  // detail 往往已经以标题开头（后端为了自解释会重复一次），此时不再拼标题。
  const showTitle = Boolean(title) && !detail.startsWith(title)

  let text = [codeTag, showTitle ? title : ''].filter(Boolean).join(' ')
  if (text && detail) {
    text += (showTitle ? '；' : ' ') + detail
  } else if (detail) {
    text = detail
  }

  const hint = (problem.user_hint || '').trim()
  if (hint && !detail.includes(hint)) {
    text = text ? `${text}；建议：${hint}` : `建议：${hint}`
  }
  if (!text && problem.request_id) {
    text = `请求编号 ${problem.request_id}`
  }
  return text
}

/** 管理端登录失效/无权限信号（由 createApiClient 统一识别后上抛）。 */
export interface AuthErrorDetail {
  status: number
  /** 服务端 detail 文案，如「需要管理员凭证」；用于区分登录失效与普通权限不足。 */
  detail: string
  url: string
}

/**
 * 4443 自适应滑动验证码求解器注册点。
 *
 * 只在 4443 网关返回 429 + X-Captcha-Required: 1 时调用；正常请求与
 * 4888 管理端完全不触发，因此不引入登录、不改变既有交互。
 */
type CaptchaSolver = () => Promise<boolean>
let captchaSolver: CaptchaSolver | null = null

export function registerCaptchaSolver(solver: CaptchaSolver | null): void {
  captchaSolver = solver
}

/**
 * 创建带通用拦截器的 Axios 实例
 *
 * @param baseURL  API 基础路径
 * @param clientId 客户端标识（注入 X-Client-ID，客户侧使用）
 * @param getToken 同源身份令牌读取器（注入 Authorization: Bearer）。axios 不经 window.fetch
 *                 全局拦截器，管理端须显式传入以携带登录 JWT；客户侧不传则继续走 Cookie 身份。
 * @param onAuthError 管理端 401/403 的统一处置回调。不传时派发 `hci:auth-error` 全局事件，
 *                    由应用入口集中清 token 并跳登录——避免每个页面各自把 403 吞成「保存失败」。
 */
export function createApiClient(
  baseURL: string,
  clientId?: string,
  getToken?: () => string | null | undefined,
  onAuthError?: (info: AuthErrorDetail) => void,
): AxiosInstance {
  const client = axios.create({
    baseURL,
    timeout: 30000,
    headers: { 'Content-Type': 'application/json' },
  })

  // 请求拦截：注入 X-Client-ID 与同源身份令牌（管理端 JWT）
  client.interceptors.request.use((config) => {
    if (clientId) {
      config.headers['X-Client-ID'] = clientId
    }
    const token = getToken?.()
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`
    }
    return config
  })

  // 响应拦截：统一错误处理
  //
  // 关键：把服务端 problem 提升成 error.message。axios 默认消息只有
  // `Request failed with status code 500`，业务码/原因/建议全部丢失，
  // 前端各调用点只能原样展示这句空话（2026-10-27 工单现场即此）。
  // 只做"增强"：拿不到结构化 problem 时保持 axios 原行为，不改变控制流。
  client.interceptors.response.use(
    (res) => res,
    (error) => {
      const problem = extractApiProblem(error.response?.data)
      if (problem) {
        const text = formatApiProblem(problem)
        if (text) {
          error.problem = problem
          error.message = text
        }
      }
      const status = error.response?.status
      // 4443 高频探测触发自适应滑块：求解成功后自动重放原请求一次（只重放一次，避免死循环）
      const retryConfig = error.config as (AxiosRequestConfig & { __captchaRetried?: boolean }) | undefined
      const captchaRequired = String(error.response?.headers?.['x-captcha-required'] || '') === '1'
      if (status === 429 && captchaRequired && captchaSolver && retryConfig && !retryConfig.__captchaRetried) {
        retryConfig.__captchaRetried = true
        return captchaSolver().then((ok) => {
          if (!ok) return Promise.reject(error)
          return client(retryConfig)
        })
      }
      // 管理端（传了 getToken）的 401/403 是「登录失效 / 无管理权限」信号：
      // 统一上抛，由入口清 token 并跳登录。否则页面只能把 403 显示成
      // 「保存失败」这类通用文案，用户会误以为是自己填的内容有错（2026-11-24 现场）。
      if (getToken && (status === 401 || status === 403)) {
        const info: AuthErrorDetail = {
          status,
          detail: problem?.detail || '',
          url: String(error.config?.url || ''),
        }
        if (onAuthError) {
          onAuthError(info)
        } else if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent<AuthErrorDetail>('hci:auth-error', { detail: info }))
        }
      }
      console.error('[API Error]', error.response?.status, error.response?.data)
      return Promise.reject(error)
    },
  )

  return client
}

/** Case API 方法集合 */
export function createCaseApi(client: AxiosInstance) {
  return {
    /** 创建工单 */
    create(data: CaseCreate) {
      return client.post<CaseResponse>('/cases/', data)
    },

    /** 获取工单详情 */
    getById(caseId: string) {
      return client.get<CaseResponse>(`/cases/${caseId}`)
    },

    /** 查询客户端的工单列表（支持分页；limit 上限由网关强制） */
    listByClient(clientId: string, options: { limit?: number; offset?: number } = {}) {
      const { limit = 50, offset = 0 } = options
      return client.get<CaseResponse[]>('/cases/', {
        params: { client_id: clientId, limit, offset },
      })
    },

    /** 确认工单 */
    confirm(caseId: string) {
      return client.put<CaseResponse>(`/cases/${caseId}/confirm`)
    },

    /** 关闭工单 */
    close(caseId: string, data?: { close_reason?: CloseReason }) {
      return client.put<CaseResponse>(`/cases/${caseId}/close`, data)
    },

    // ---- Admin ----

    /** [Admin] 所有工单列表 */
    listAll(params?: {
      skip?: number
      limit?: number
      status?: string
      client_id?: string
      case_id?: string
      title?: string
      start_time?: string
      end_time?: string
    }) {
      return client.get<CaseListResponse>('/cases/all', { params })
    },

    /** [Admin] 获取任意工单详情（admin 专用路由，不执行客户归属校验） */
    getByIdAdmin(caseId: string) {
      return client.get<CaseResponse>(`/cases/admin/${caseId}`)
    },

    /** [Admin] 编辑工单 */
    update(caseId: string, data: CaseUpdate) {
      return client.put<CaseResponse>(`/cases/${caseId}`, data)
    },

    /** [Admin] 工单统计 */
    stats() {
      return client.get<CaseStatsResponse>('/cases/stats')
    },

    /** [Admin] 客户端列表 */
    clients() {
      return client.get<ClientListResponse>('/cases/clients')
    },
  }
}

/** Assistant API 方法集合 */
export function createAssistantApi(client: AxiosInstance) {
  return {
    /** 获取可用 AI 助手列表（v2.1：结构化响应）*/
    list() {
      return client.get<AssistantsResponse>('/assistants/')
    },
  }
}

/** Conversation API 方法集合 */
export function createConversationApi(client: AxiosInstance) {
  return {
    /** 创建会话（case_id 通过 query parameter 传递） */
    create(caseId: string, assistantType?: string) {
      return client.post<ConversationResponse>('/conversations/', null, {
        params: {
          case_id: caseId,
          ...(assistantType ? { assistant_type: assistantType } : {}),
        },
      })
    },

    /** 获取会话消息历史 */
    getMessages(conversationId: string) {
      return client.get<MessageResponse[]>(`/conversations/${conversationId}/messages`)
    },

    /** 发送消息并接收 SSE 流 */
    sendMessageStream(conversationId: string, content: string): EventSource {
      const params = new URLSearchParams({ content })
      const url = `/api/conversations/${conversationId}/message?${params.toString()}`
      // 使用 POST 方式需要通过 fetch，因 EventSource 仅支持 GET
      // 所以后端 SSE 端点需用 POST，这里改用 fetch + ReadableStream
      // 为与现有后端一致，直接返回 URL，让调用方自行处理
      return new EventSource(url)
    },
  }
}

/** PromptAudit API 方法集合（Admin 专用） */
export function createPromptAuditApi(client: AxiosInstance) {
  return {
    /** [Admin] 获取工单的 PromptAudit 记录列表 */
    listByCaseId(caseId: string, params?: { limit?: number; offset?: number; include_messages?: boolean }) {
      return client.get<{
        total: number
        limit: number
        offset: number
        items: Array<any>
      }>('/audit-logs/prompts', { params: { case_id: caseId, ...params } }).then((res) => {
        const items = res.data?.items || []
        const records = items.map((item: any) => {
          const payload = item.payload || {}
          return {
            audit_id: item.id,
            conversation_id: item.conversation_id,
            assistant_type: payload.assistant_type || null,
            model: payload.model || null,
            has_sop: payload.has_sop ?? null,
            kb_chunks_count: payload.kb_chunks_count ?? null,
            kb_top_score: payload.kb_top_score ?? null,
            system_prompt_chars: payload.total_chars ?? payload.system_prompt_chars ?? null,
            message_count: payload.message_count ?? null,
            user_rating: payload.user_rating ?? null,
            captured_at: item.started_at || null,
            messages: payload.messages || [],
          }
        })
        return {
          ...res,
          data: {
            case_id: caseId,
            total: res.data?.total ?? records.length,
            offset: params?.offset || 0,
            limit: params?.limit || 50,
            records,
          },
        }
      })
    },
  }
}

/** AuditLog API 方法集合（Admin 专用） */
export function createAuditLogApi(client: AxiosInstance) {
  return {
    /** [Admin] 查询工具调用审计日志 */
    list(params?: {
      session_id?: string
      tool_name?: string
      risk_level?: number
      limit?: number
      offset?: number
    }) {
      return client.get<{
        total: number
        limit: number
        offset: number
        items: Array<{
          id: string
          session_id: string
          tool_name: string
          tool_args: any
          risk_level: number
          policy: string | null
          authorized_by: string | null
          result: any
          error: string | null
          started_at: string | null
          completed_at: string | null
          duration_ms: number | null
          trace_id: string | null
        }>
      }>('/audit-logs', { params })
    },
  }
}

/** Offline Diagnosis（离线诊断）控制面和直传数据面 API */
export function createOfflineDiagnosisApi(
  client: AxiosInstance,
  identity: { token?: string | (() => string | undefined); tenantId?: string; actorId?: string },
) {
  const accessToken = () => (typeof identity.token === 'function' ? identity.token() : identity.token)
  const headers = () => {
    const token = accessToken()
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(identity.tenantId ? { 'X-Tenant-ID': identity.tenantId } : {}),
      ...(identity.actorId ? { 'X-Actor-ID': identity.actorId } : {}),
    }
  }
  return {
    createSession(data: {
      case_id: string
      selected_scenario: OfflineScenario
      selected_category?: string
      incident: { start_time: string; end_time: string; timezone: string }
      affected_objects: Array<{ type: string; id?: string; name?: string; source_node?: string }>
      impact_scope: string
      current_status: 'ongoing' | 'recovered' | 'intermittent'
      recent_change_description?: string
    }, idempotencyKey?: string) {
      return client.post<DiagnosisSession>('/diagnosis-sessions', data, {
        headers: { ...headers(), 'Idempotency-Key': idempotencyKey || generateUUID() },
      })
    },
    listScenarios() {
      return client.get<OfflineScenarioOption[]>('/diagnosis-scenarios', { headers: headers() })
    },
    listSemanticAdviceCategories() {
      return client.get<{ category_id: string; display_name: string }[]>('/diagnosis-scenarios/semantic-advice', { headers: headers() })
    },
    getSemanticAdvice(context: Record<string, string>) {
      return client.post<Record<string, any>>('/diagnosis-scenarios/semantic-advice', context, { headers: headers() })
    },
    getSession(sessionId: string) {
      return client.get<DiagnosisSession>(`/diagnosis-sessions/${sessionId}`, { headers: headers() })
    },
    resumeWorkspace(caseId: string) {
      return client.get<DiagnosisWorkspace>(`/diagnosis-sessions/by-case/${encodeURIComponent(caseId)}/workspace`, {
        headers: headers(),
      })
    },
    createPlan(sessionId: string, productVersion: string, idempotencyKey?: string, context: Record<string, unknown> = {}) {
      return client.post<CollectionPlan>(
        `/diagnosis-sessions/${sessionId}/collection-plans`,
        { product_version: productVersion, context },
        { headers: { ...headers(), 'Idempotency-Key': idempotencyKey || generateUUID() } },
      )
    },
    getPlan(sessionId: string, planId: string) {
      return client.get<CollectionPlan>(`/diagnosis-sessions/${sessionId}/collection-plans/${planId}`, {
        headers: headers(),
      })
    },
    createArtifact(sessionId: string, planId: string, targetNode?: string, idempotencyKey?: string) {
      return client.post<CollectorArtifact>(
        `/diagnosis-sessions/${sessionId}/collector-artifacts`,
        { collection_plan_id: planId, target_node: targetNode || undefined, parameters_by_item: {} },
        { headers: { ...headers(), 'Idempotency-Key': idempotencyKey || generateUUID() } },
      )
    },
    getArtifact(sessionId: string, artifactId: string) {
      return client.get<CollectorArtifact>(
        `/diagnosis-sessions/${sessionId}/collector-artifacts/${artifactId}`,
        { headers: headers() },
      )
    },
    createUpload(
      sessionId: string,
      data: {
        bundle_type: 'initial' | 'supplement'
        parent_bundle_id?: string
        collection_plan_id: string
        collector_artifact_id: string
        file_name: string
        media_type: 'application/vnd.hci.evidence'
        total_size_bytes: number
        sha256?: string
      },
    ) {
      return client.post<DiagnosisUploadSession>(`/diagnosis-sessions/${sessionId}/uploads`, data, {
        headers: { ...headers(), 'Idempotency-Key': generateUUID() },
      })
    },
    async uploadFile(
      upload: DiagnosisUploadSession,
      file: File,
      onProgress: (percent: number) => void,
      uploadedParts: number[] = [],
    ) {
      if (!upload.upload_token) throw new Error('上传会话未返回一次性直传令牌')
      const completed = [...uploadedParts]
      for (const target of upload.upload_targets) {
        if (completed.includes(target.part_number)) continue
        const start = (target.part_number - 1) * upload.chunk_size_bytes
        const end = Math.min(file.size, start + upload.chunk_size_bytes)
        await axios.put(target.upload_url, file.slice(start, end), {
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Upload-Token': upload.upload_token,
          },
          timeout: 10 * 60 * 1000,
        })
        completed.push(target.part_number)
        onProgress(Math.round((completed.length / upload.part_count) * 100))
      }
      return completed
    },
    getUpload(sessionId: string, uploadId: string) {
      return client.get<DiagnosisUploadSession>(`/diagnosis-sessions/${sessionId}/uploads/${uploadId}`, {
        headers: headers(),
      })
    },
    abortUpload(sessionId: string, uploadId: string) {
      return client.post<{ upload_id: string; status: string }>(
        `/diagnosis-sessions/${sessionId}/uploads/${uploadId}/abort`,
        undefined,
        { headers: headers() },
      )
    },
    completeUpload(sessionId: string, uploadId: string, parts: number[]) {
      return client.post<EvidenceBundle>(
        `/diagnosis-sessions/${sessionId}/uploads/${uploadId}/complete`,
        { parts },
        { headers: headers() },
      )
    },
    listBundles(sessionId: string) {
      return client.get<EvidenceBundle[]>(`/diagnosis-sessions/${sessionId}/bundles`, { headers: headers() })
    },
    getAssessment(sessionId: string) {
      return client.get<EvidenceAssessment>(`/diagnosis-sessions/${sessionId}/assessment`, { headers: headers() })
    },
    getSupplementPlan(sessionId: string) {
      return client.get<SupplementPlan>(`/diagnosis-sessions/${sessionId}/supplement-plan`, {
        headers: headers(),
      })
    },
    listRuns(sessionId: string) {
      return client.get<DiagnosisRun[]>(`/diagnosis-sessions/${sessionId}/runs`, { headers: headers() })
    },
    loadOriginalRuleSnapshot(sessionId: string) {
      return client.post<DiagnosisRun>(
        `/internal/diagnosis-sessions/${sessionId}/diagnose`,
        { use_latest_rules: false },
        { headers: headers() },
      )
    },
    listSignals(sessionId: string, runId: string) {
      return client.get<SignalEvaluation[]>(`/diagnosis-sessions/${sessionId}/runs/${runId}/signals`, {
        headers: headers(),
      })
    },
    listCandidates(sessionId: string, runId: string) {
      return client.get<DiagnosisCandidate[]>(`/diagnosis-sessions/${sessionId}/runs/${runId}/candidates`, {
        headers: headers(),
      })
    },
    listReports(sessionId: string) {
      return client.get<DiagnosisReport[]>(`/diagnosis-sessions/${sessionId}/reports`, { headers: headers() })
    },
    reviewReport(
      sessionId: string,
      report: DiagnosisReport,
      action: 'submit_review' | 'confirm' | 'publish' | 'reject' | 'return_to_draft',
      reason: string,
      edits?: { summary?: string; recommended_recovery?: Array<Record<string, unknown>> },
    ) {
      return client.post<DiagnosisReport>(
        `/diagnosis-sessions/${sessionId}/reports/${report.report_id}/review`,
        { action, reason, ...edits },
        { headers: { ...headers(), 'If-Match': `"${report.version}"` } },
      )
    },
    getTimeline(sessionId: string) {
      return client.get<DiagnosisTimelineEvent[]>(`/diagnosis-sessions/${sessionId}/timeline`, {
        headers: headers(),
      })
    },
    getLegalHold(sessionId: string) {
      return client.get<LegalHold>(`/diagnosis-sessions/${sessionId}/legal-hold`, { headers: headers() })
    },
    updateLegalHold(sessionId: string, action: 'apply' | 'release', reason: string) {
      return client.post<LegalHold>(
        `/diagnosis-sessions/${sessionId}/legal-hold`,
        { action, reason },
        { headers: headers() },
      )
    },
    requestDeletion(sessionId: string, reason: string) {
      return client.post<DeletionJob>(
        `/diagnosis-sessions/${sessionId}/deletion`,
        { reason },
        { headers: headers() },
      )
    },
    getDeletion(sessionId: string) {
      return client.get<DeletionJob>(`/diagnosis-sessions/${sessionId}/deletion`, { headers: headers() })
    },
    executeDeletion(sessionId: string) {
      return client.post<DeletionJob>(
        `/internal/diagnosis-sessions/${sessionId}/deletion/execute`,
        undefined,
        { headers: headers() },
      )
    },
    listManagedSessions(params?: { query?: string; status?: string; assigned_to?: string; offset?: number; limit?: number }) {
      return client.get<ManagedDiagnosisSessionList>('/internal/diagnosis-sessions', {
        headers: headers(),
        params,
      })
    },
    assignSession(sessionId: string, assignedTo: string) {
      return client.post<DiagnosisManagementAction>(
        `/internal/diagnosis-sessions/${sessionId}/assign`,
        { assigned_to: assignedTo },
        { headers: headers() },
      )
    },
    terminateSession(sessionId: string, reason: string) {
      return client.post<DiagnosisManagementAction>(
        `/internal/diagnosis-sessions/${sessionId}/terminate`,
        { reason },
        { headers: headers() },
      )
    },
    retrySessionProcessing(sessionId: string) {
      return client.post<DiagnosisManagementAction>(
        `/internal/diagnosis-sessions/${sessionId}/retry-processing`,
        undefined,
        { headers: headers() },
      )
    },
    listReportReviews() {
      return client.get<DiagnosisManagementRecord[]>('/internal/diagnosis-sessions/report-reviews', {
        headers: headers(),
      })
    },
    listSecurityEvents() {
      return client.get<DiagnosisManagementRecord[]>('/internal/diagnosis-security/events', {
        headers: headers(),
      })
    },
    reviewSecurityEvent(bundleId: string, action: 'acknowledge' | 'clear', note: string) {
      return client.post<DiagnosisManagementAction>(
        `/internal/diagnosis-security/events/${bundleId}/review`,
        { action, note },
        { headers: headers() },
      )
    },
    listDiagnosisGovernance() {
      return client.get<DiagnosisManagementRecord[]>('/internal/diagnosis-sessions/governance', {
        headers: headers(),
      })
    },
    listDiagnosisAudit(limit = 200) {
      return client.get<DiagnosisManagementRecord[]>('/internal/diagnosis-sessions/audit', {
        headers: headers(),
        params: { limit },
      })
    },
    getCollectorTrustStore() {
      return client.get<CollectorTrustStore>('/internal/collectors/security/trust-store', {
        headers: headers(),
      })
    },
    getCollectorRevocations() {
      return client.get<CollectorRevocationList>('/internal/collectors/security/revocations', {
        headers: headers(),
      })
    },
    listCollectionProfiles() {
      return client.get<CollectionProfileSnapshot[]>('/internal/collection-profiles', {
        headers: headers(),
      })
    },
    saveCollectionProfile(profile: CollectionProfileSnapshot['profile'], version: string, lockVersion?: number) {
      return client.put<CollectionProfileSnapshot>(
        `/internal/collection-profiles/${encodeURIComponent(profile.profile_id)}`,
        { version, profile },
        { headers: { ...headers(), ...(lockVersion ? { 'If-Match': `"${lockVersion}"` } : {}) } },
      )
    },
    reviewCollectionProfile(profile: CollectionProfileSnapshot, approved: boolean, reason?: string) {
      return client.post<CollectionProfileSnapshot>(
        `/internal/collection-profiles/${encodeURIComponent(profile.profile.profile_id)}/review`,
        { approved, reason: reason || undefined },
        { headers: { ...headers(), 'If-Match': `"${profile.lock_version}"` } },
      )
    },
    disableCollectionProfile(profile: CollectionProfileSnapshot) {
      return client.post<CollectionProfileSnapshot>(
        `/internal/collection-profiles/${encodeURIComponent(profile.profile.profile_id)}/disable`,
        undefined,
        { headers: { ...headers(), 'If-Match': `"${profile.lock_version}"` } },
      )
    },
    listCollectionPlans(params?: { status?: string; session_id?: string }) {
      return client.get<CollectionPlan[]>('/internal/collection-plans', { headers: headers(), params })
    },
    regenerateCollectionPlan(planId: string, reason: string) {
      return client.post<CollectionPlan>(
        `/internal/collection-plans/${planId}/regenerate`,
        { reason },
        { headers: { ...headers(), 'Idempotency-Key': generateUUID() } },
      )
    },
    listCollectorArtifacts(params?: { status?: string; session_id?: string }) {
      return client.get<CollectorArtifact[]>('/internal/collector-artifacts', { headers: headers(), params })
    },
    revokeManagedArtifact(artifactId: string, reason: string) {
      return client.post<CollectorArtifact>(
        `/internal/collector-artifacts/${artifactId}/revoke`,
        { reason },
        { headers: headers() },
      )
    },
    getKbdCollectionImpact(kbdId: number) {
      return client.get<KbdCollectionImpact>(`/internal/kbd-collection-impact/${kbdId}`, {
        headers: headers(),
      })
    },
    previewOfflineResourceSync(mode: 'incremental' | 'full' = 'incremental') {
      return client.post<OfflineResourceSyncBatch>(
        '/internal/offline-resource-sync/preview',
        { mode },
        { headers: headers() },
      )
    },
    listOfflineResourceSyncHistory(offset = 0, limit = 50) {
      return client.get<OfflineResourceSyncHistory>('/internal/offline-resource-sync/history', {
        headers: headers(),
        params: { offset, limit },
      })
    },
    getOfflineResourceSyncBatch(batchId: string) {
      return client.get<OfflineResourceSyncBatch>(`/internal/offline-resource-sync/${batchId}`, {
        headers: headers(),
      })
    },
    publishOfflineResourceSync(batchId: string, reason: string) {
      return client.post<OfflineResourceSyncBatch>(
        `/internal/offline-resource-sync/${batchId}/publish`,
        { reason },
        { headers: headers() },
      )
    },
    rejectOfflineResourceSync(batchId: string, reason: string) {
      return client.post<OfflineResourceSyncBatch>(
        `/internal/offline-resource-sync/${batchId}/reject`,
        { reason },
        { headers: headers() },
      )
    },
    rollbackOfflineResourceSync(batchId: string, reason: string) {
      return client.post<OfflineResourceSyncBatch>(
        `/internal/offline-resource-sync/${batchId}/rollback`,
        { reason },
        { headers: headers() },
      )
    },
    listCollectors(params?: { review_status?: CollectorReviewStatus; is_enabled?: boolean }) {
      return client.get<CollectorDefinition[]>('/internal/collectors', {
        headers: headers(),
        params,
      })
    },
    getCollector(collectorId: string) {
      return client.get<CollectorDefinition>(`/internal/collectors/${encodeURIComponent(collectorId)}`, {
        headers: headers(),
      })
    },
    saveCollector(data: CollectorDefinitionWrite, lockVersion?: number) {
      return client.put<CollectorDefinition>(
        `/internal/collectors/${encodeURIComponent(data.collector_id)}`,
        data,
        {
          headers: {
            ...headers(),
            ...(lockVersion ? { 'If-Match': `"${lockVersion}"` } : {}),
          },
        },
      )
    },
    reviewCollector(collector: CollectorDefinition, approved: boolean, reason?: string) {
      return client.post<CollectorDefinition>(
        `/internal/collectors/${encodeURIComponent(collector.collector_id)}/review`,
        { approved, reason: reason || undefined },
        { headers: { ...headers(), 'If-Match': `"${collector.lock_version}"` } },
      )
    },
    disableCollector(collector: CollectorDefinition) {
      return client.post<CollectorDefinition>(
        `/internal/collectors/${encodeURIComponent(collector.collector_id)}/disable`,
        undefined,
        { headers: { ...headers(), 'If-Match': `"${collector.lock_version}"` } },
      )
    },
    listSignalMappings() {
      return client.get<OfflineSignalMapping[]>('/internal/offline-signal-mappings', { headers: headers() })
    },
    saveSignalMapping(mappingId: string, data: OfflineSignalMappingWrite, lockVersion?: number) {
      return client.put<OfflineSignalMapping>(`/internal/offline-signal-mappings/${mappingId}`, data, {
        headers: {
          ...headers(),
          ...(lockVersion ? { 'If-Match': `"${lockVersion}"` } : {}),
        },
      })
    },
  }
}

/** Environment API 方法集合（Custom-UI 数据采集） */
export function createEnvironmentApi(client: AxiosInstance) {
  return {
    /** 创建环境数据（alert/task/environment 采集） */
    create(data: EnvironmentCreate) {
      return client.post<EnvironmentResponse>('/environments/', data)
    },

    /** 获取工单所有环境数据 */
    listByCase(caseId: string) {
      return client.get<EnvironmentListResponse>(`/environments/case/${caseId}`)
    },

    /** 获取指定类型环境数据 */
    getByType(caseId: string, envType: EnvType) {
      return client.get<EnvironmentResponse>(`/environments/case/${caseId}/type/${envType}`)
    },

    /**
     * upsert 环境数据（幂等：有则更新，无则创建）
     * 业界最佳实践：REST PUT 幂等语义，多次调用结果相同
     * URL path 已指定资源位置，body 仅含 env_data 和可选的 collected_at
     */
    upsert(caseId: string, envType: EnvType, envData: Record<string, unknown>, collectedAt?: string) {
      return client.put<EnvironmentResponse>(`/environments/case/${caseId}/type/${envType}`, {
        env_data: envData,
        ...(collectedAt ? { collected_at: collectedAt } : {}),
      })
    },

    /** 获取 S0 阶段 Prompt 构建所需的环境上下文 */
    getContext(caseId: string) {
      return client.get<EnvironmentContextResponse>(`/environments/case/${caseId}/context`)
    },
  }
}
