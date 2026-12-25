"""
共享 Prometheus 指标定义

所有服务通过导入此模块获取统一的指标对象，避免重复注册。
HTTP 层指标（http_request_duration_seconds / http_requests_total）依赖
Prometheus scrape job 区分来源；业务指标（hci_* 前缀）通过 labelnames 区分。
"""

import contextlib
import time

from fastapi import Request
from prometheus_client import Counter, Gauge, Histogram
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

# ──────────────────────────────────────────────
#  HTTP 层指标 (标准 SRE 黄金信号)
# ──────────────────────────────────────────────

# HTTP 请求延迟直方图（Prometheus 标准名称，供 HighApiLatency 告警使用）
HTTP_REQUEST_DURATION_SECONDS = Histogram(
    "http_request_duration_seconds",
    "HTTP 请求处理耗时（秒）",
    labelnames=["method", "route"],
    buckets=[0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, float("inf")],
)

# HTTP 请求总数（status 为 HTTP 状态码字符串，如 "200"、"500"）
HTTP_REQUESTS_TOTAL = Counter(
    "http_requests_total",
    "HTTP 请求总数",
    labelnames=["method", "status"],
)

# 鉴权/安全审计：共享令牌→admin 回退命中计数（仅在 AUTHN_ENFORCE_ADMIN 关闭期间产生）。
# 关后门（PR-D）前的实测判据：该计数持续为 0，表明无合法调用方依赖"共享令牌自动获得 admin"，
# 可安全翻 AUTHN_ENFORCE_ADMIN=true。完整 path/IP/UA 等取证字段仅进结构化日志，
# 指标只按低基数 method 聚合，避免任意请求路径造成 Prometheus 高基数。
AUTHZ_SHARED_TOKEN_ADMIN_TOTAL = Counter(
    "hci_authz_shared_token_admin_total",
    "共享令牌被回退赋予 admin 身份的命中次数（关后门实测判据，持续为 0=无合法依赖）",
    labelnames=["method"],
)

# SSE 空闲保活心跳发送次数（防止反向代理 proxy_read_timeout 因长耗时诊断空闲而掐断连接）。
# stream: message（诊断主链路）/ resume（页面刷新重接续写流）。
SSE_KEEPALIVE_TOTAL = Counter(
    "hci_sse_keepalive_total",
    "SSE 空闲保活心跳发送次数，反映长耗时诊断期间连接保活活动",
    labelnames=["stream"],
)

KBD_SIGNAL_VALIDATION_TOTAL = Counter(
    "hci_kbd_signal_validation_total",
    "KBD 关键信号校验失败次数",
    labelnames=["code", "operation"],
)

KBD_WORKFLOW_ITEMS_TOTAL = Counter(
    "hci_kbd_workflow_items_total",
    "KBD 工作流逐项执行结果",
    labelnames=["workflow", "stage", "status", "error_code"],
)

KBD_WORKFLOW_DURATION_SECONDS = Histogram(
    "hci_kbd_workflow_duration_seconds",
    "KBD 工作流阶段耗时（秒）",
    labelnames=["workflow", "stage"],
    buckets=[0.1, 0.5, 1.0, 5.0, 15.0, 30.0, 60.0, 120.0, 300.0, 900.0, float("inf")],
)

QFK_EXECUTIONS_TOTAL = Counter(
    "hci_qfk_executions_total",
    "QFK 关键信号执行终态计数",
    labelnames=["namespace", "mode", "status", "error_code"],
)

QFK_EXECUTION_DURATION_SECONDS = Histogram(
    "hci_qfk_execution_duration_seconds",
    "QFK 关键信号端到端执行耗时（秒）",
    labelnames=["namespace", "mode", "status"],
    buckets=[0.05, 0.1, 0.5, 1.0, 2.5, 5.0, 15.0, 30.0, 60.0, 120.0, 300.0, float("inf")],
)

QFK_AI_PROCESSINGS_TOTAL = Counter(
    "hci_qfk_ai_processings_total",
    "QFK AI 处理终态计数",
    labelnames=["mode", "status", "error_code"],
)

QFK_AI_PROCESSING_DURATION_SECONDS = Histogram(
    "hci_qfk_ai_processing_duration_seconds",
    "QFK AI 处理耗时（秒）",
    labelnames=["mode", "status"],
    buckets=[0.05, 0.1, 0.5, 1.0, 2.5, 5.0, 15.0, 30.0, 60.0, float("inf")],
)

# Signal 试运行是独立于现场执行的只读处理链。按范围和终态拆分，便于发现配置
# 漂移、输入质量不足及 AI 依赖不可用，绝不把试运行计入生产 QFK 执行指标。
SIGNAL_DRY_RUN_TOTAL = Counter(
    "hci_signal_dry_run_total",
    "Signal 试运行终态计数",
    labelnames=["scope", "verification_scope", "status", "error_code"],
)

SIGNAL_DRY_RUN_DURATION_SECONDS = Histogram(
    "hci_signal_dry_run_duration_seconds",
    "Signal 试运行处理耗时（秒）",
    labelnames=["scope", "status"],
    buckets=[0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 15.0, 30.0, 60.0, float("inf")],
)

AI_PROCESSING_VALIDATION_FAILURES_TOTAL = Counter(
    "hci_ai_processing_validation_failures_total",
    "AI 统一输出契约校验失败次数",
    labelnames=["reason", "mode", "output_type"],
)

KBD_LLM_REQUESTS_TOTAL = Counter(
    "hci_kbd_llm_requests_total",
    "KBD LLM 请求次数",
    labelnames=["operation", "model", "status", "finish_reason"],
)

KBD_LLM_TOKENS_TOTAL = Counter(
    "hci_kbd_llm_tokens_total",
    "KBD LLM Token 用量",
    labelnames=["operation", "model", "type"],
)

# 根因抽取闭环（§8）：按四态分维的闭包评估计数与不可闭环拒绝候选计数（对齐关键信号拒绝候选指标口径）。
ROOT_SIGNAL_CLOSURE_TOTAL = Counter(
    "hci_root_signal_closure_total",
    "根因信号闭环评估终态计数",
    labelnames=["status"],
)

ROOT_SIGNAL_REJECTED_TOTAL = Counter(
    "hci_root_signal_rejected_total",
    "根因信号不可闭环拒绝候选计数",
    labelnames=["reason_code"],
)

# L3 最少性剪枝（与「拒绝」分开计量）：信号本身合法且可闭环，只是同篇内被判据更强的
# 信号完全蕴含。计入拒绝会让「门禁失败率」被结构性剪枝污染，故独立成指标。
ROOT_SIGNAL_PRUNED_TOTAL = Counter(
    "hci_root_signal_pruned_total",
    "根因信号最少性剪枝计数",
    labelnames=["reason_code"],
)

# 发布门禁根因闭包软告警（§7 先软后硬）：按原因分维，仅观测不阻断（blocks_publish=False），
# 待实测拒绝率收敛后再切硬 422。
ROOT_SIGNAL_PUBLISH_GATE_TOTAL = Counter(
    "hci_root_signal_publish_gate_total",
    "根因闭包发布门禁软告警计数",
    labelnames=["reason"],
)

OFFLINE_RESOURCE_SYNC_TOTAL = Counter(
    "hci_offline_resource_sync_total",
    "离线资源同步检测次数",
    labelnames=["mode", "status"],
)

OFFLINE_RESOURCE_SYNC_CHANGES_TOTAL = Counter(
    "hci_offline_resource_sync_changes_total",
    "离线资源同步差异数量",
    labelnames=["mode", "resource_type", "change_type"],
)

OFFLINE_RESOURCE_SYNC_DURATION_SECONDS = Histogram(
    "hci_offline_resource_sync_duration_seconds",
    "离线资源同步阶段耗时（秒）",
    labelnames=["mode", "phase"],
    buckets=[0.05, 0.1, 0.5, 1.0, 2.5, 5.0, 15.0, 30.0, 60.0, 300.0, float("inf")],
)

# Catalog 基线在线保存成功次数（按 filename / status 区分）
CATALOG_SAVE_TOTAL = Counter(
    "hci_catalog_save_total",
    "Resolution Catalog 基线在线保存次数",
    labelnames=["filename", "status"],  # status: success | error
)

# Catalog 基线写磁盘失败次数（持久化/权限/IO 异常）
CATALOG_SAVE_ERRORS = Counter(
    "hci_catalog_save_errors_total",
    "Resolution Catalog 基线写回失败次数（PV 未挂载或 IO 异常时上升）",
    labelnames=["filename", "error_type"],
)

# 契约门禁：结构兼容性演进（旧契约结构指纹不等但旧信号仍可通过当前 schema 校验）-> 放行 + 观测，不阻断。
KBD_CONTRACT_SOFT_STALE_TOTAL = Counter(
    "hci_kbd_contract_soft_stale_total",
    "KBD 契约语义漂移（结构兼容、可继续执行）次数，提示建议重新发布但不阻断",
    labelnames=["support_id", "category"],
)

# 契约门禁：结构破坏性变更（结构指纹不等且旧信号无法在新契约下执行）-> 真阻断。
KBD_CONTRACT_HARD_BREAK_TOTAL = Counter(
    "hci_kbd_contract_hard_break_total",
    "KBD 契约结构性破坏（旧信号无法在新契约下执行，必须重新发布）次数",
    labelnames=["support_id", "category"],
)

KBD_PACKAGE_SNAPSHOT_TOTAL = Counter(
    "hci_kbd_package_snapshot_total",
    "KBD PackageSnapshot 创建或幂等复用次数",
    labelnames=["result"],
)

KBD_PACKAGE_CAS_CONFLICTS_TOTAL = Counter(
    "hci_kbd_package_cas_conflicts_total",
    "KBD 工作快照 CAS 冲突次数",
)

KBD_VERIFICATION_ASSET_ATTACH_TOTAL = Counter(
    "hci_kbd_verification_asset_attach_total",
    "KBD 验证资产附着次数",
    labelnames=["status"],
)


class HTTPMetricsMiddleware(BaseHTTPMiddleware):
    """HTTP 请求指标采集中间件

    为所有服务提供统一的 HTTP 延迟和请求计数指标，
    支持 Prometheus 告警规则 HighApiLatency 和 HighErrorRate。
    路由模板（如 /api/cases/{case_id}）优先于实际路径，避免高基数。
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        start = time.monotonic()
        status_code = "500"
        try:
            response = await call_next(request)
            status_code = str(response.status_code)
        finally:
            duration = time.monotonic() - start

            # 优先使用 FastAPI 路由模板，避免动态路径导致高基数；
            # 无匹配路由时（404/探测路径）统一归类为 "unmatched"
            route = "unmatched"
            with contextlib.suppress(KeyError, AttributeError):
                route = request.scope["route"].path

            HTTP_REQUEST_DURATION_SECONDS.labels(
                method=request.method,
                route=route,
            ).observe(duration)
            HTTP_REQUESTS_TOTAL.labels(
                method=request.method,
                status=status_code,
            ).inc()

        return response


# ──────────────────────────────────────────────
#  AI 层指标 (O-1)
# ──────────────────────────────────────────────

# AI 统一治理重试计数器
AI_GOVERNANCE_RETRIES_TOTAL = Counter(
    "hci_ai_governance_retries_total",
    "AI 统一治理层重试次数",
    labelnames=["operation", "error_type"],
)

# AI 统一治理重试耗尽失败计数器
AI_GOVERNANCE_EXHAUSTED_TOTAL = Counter(
    "hci_ai_governance_exhausted_total",
    "AI 统一治理层重试耗尽失败次数",
    labelnames=["operation", "error_type"],
)

# AI 统一治理并发槽位等待耗时直方图
AI_GOVERNANCE_CONCURRENCY_WAIT_SECONDS = Histogram(
    "hci_ai_governance_concurrency_wait_seconds",
    "AI 统一治理并发槽位排队等待耗时（秒）",
    labelnames=["operation"],
    buckets=[0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1.0, 5.0, 15.0, float("inf")],
)

# 首 Token 延迟直方图 (TTFT)
AI_TTFT_SECONDS = Histogram(
    "hci_ai_ttft_seconds",
    "AI 助手首 Token 延迟（秒）",
    labelnames=["assistant_type"],
    buckets=[0.1, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0, float("inf")],
)

# AI 请求计数器（区分成功 / 错误）
AI_REQUESTS_TOTAL = Counter(
    "hci_ai_requests_total",
    "AI 请求总次数",
    labelnames=["assistant_type", "status"],  # status: success | error
)

SOP_FALLBACK_PROMPTS_TOTAL = Counter(
    "hci_sop_fallback_prompts_total",
    "SOP 退出选择卡生成次数",
    labelnames=["sop_status", "stage"],
)

SOP_FALLBACK_DECISIONS_TOTAL = Counter(
    "hci_sop_fallback_decisions_total",
    "SOP 退出选择处理结果",
    labelnames=["choice", "status"],
)

# KB 检索耗时直方图
KB_SEARCH_DURATION_SECONDS = Histogram(
    "hci_kb_search_seconds",
    "知识库检索耗时（秒）",
    buckets=[0.05, 0.1, 0.25, 0.5, 1.0, 3.0, float("inf")],
)

# ──────────────────────────────────────────────
#  qkv_vm_console 控制台截图指标（设计文档 §10.2）
# ──────────────────────────────────────────────

# 各阶段成功/失败率（stage: inventory/baseline/recapture/wake/vision/...）
VM_CONSOLE_CAPTURE_TOTAL = Counter(
    "hci_vm_console_capture_total",
    "虚拟机控制台截图各阶段结果计数",
    labelnames=["stage", "status", "mode"],  # mode: online | offline
)

# 截图/上传/识图时延
VM_CONSOLE_CAPTURE_DURATION_SECONDS = Histogram(
    "hci_vm_console_capture_duration_seconds",
    "虚拟机控制台截图阶段耗时（秒）",
    labelnames=["stage", "mode"],
    buckets=[0.1, 0.5, 1.0, 2.5, 5.0, 10.0, 20.0, 30.0, 60.0, 120.0, float("inf")],
)

# 熄屏/黑屏发生比例
VM_CONSOLE_NEAR_BLACK_TOTAL = Counter(
    "hci_vm_console_near_black_total",
    "控制台截图近黑判定计数",
    labelnames=["near_black", "mode"],
)

# 唤醒确认、拒绝和结果（decision: confirmed/declined/non_interactive/timed_out；result: success/failed/not_attempted）
VM_CONSOLE_WAKE_TOTAL = Counter(
    "hci_vm_console_wake_total",
    "控制台近黑唤醒决定与结果计数",
    labelnames=["decision", "result", "mode"],
)

# 识别状态与置信度分布（confidence_band: high/medium/low）
VM_CONSOLE_VISION_TOTAL = Counter(
    "hci_vm_console_vision_total",
    "控制台视觉提取结果计数",
    labelnames=["state", "confidence_band", "mode"],
)

# 制品大小和成本控制（累计字节）
VM_CONSOLE_ARTIFACT_BYTES_TOTAL = Counter(
    "hci_vm_console_artifact_bytes_total",
    "控制台截图制品累计字节数",
    labelnames=["kind", "mode"],  # kind: ppm | png
)

# 权属/参数/哈希安全拒绝
VM_CONSOLE_SECURITY_REJECTION_TOTAL = Counter(
    "hci_vm_console_security_rejection_total",
    "控制台截图安全拒绝计数",
    labelnames=["reason", "mode"],
)


def vm_console_confidence_band(confidence: float) -> str:
    """视觉置信度分档（用于指标标签，避免高基数）。"""

    if confidence >= 0.8:
        return "high"
    if confidence >= 0.5:
        return "medium"
    return "low"


# ──────────────────────────────────────────────
#  Pod 池指标 (O-2)
# ──────────────────────────────────────────────

# Pod 池空闲数
POD_POOL_IDLE = Gauge(
    "hci_pod_pool_idle",
    "Pod 池空闲数量",
    labelnames=["assistant_type"],
)

# Pod 池活跃数
POD_POOL_ACTIVE = Gauge(
    "hci_pod_pool_active",
    "Pod 池活跃数量",
    labelnames=["assistant_type"],
)

# ──────────────────────────────────────────────
#  日志收集契约可观测性（PR #1510）
#  只登记有真实埋点的指标：没有埋点的指标会产生空序列，告警永远不 firing
#  （node-exporter 缺失时磁盘/内存告警长期静默就是这么来的）。
# ──────────────────────────────────────────────

# 归因来源：declared=节点直报规范码 / derived=平台按文案推断 / unattributed=未归因。
# code 是契约里的有限枚举（91 个），不是任意文本，基数可控。
LOG_COLLECT_ATTRIBUTION_TOTAL = Counter(
    "hci_log_collect_attribution_total",
    "日志收集错误归因来源计数（declared 节点直报 / derived 文案推断 / unattributed 未归因）",
    labelnames=["source", "code"],
)

# 落库码不在契约中：契约唯一出处被绕过的直接证据，正常应长期为 0。
LOG_COLLECT_CONTRACT_DRIFT_TOTAL = Counter(
    "hci_log_collect_contract_drift_total",
    "日志收集落库 error_code 不在契约码表中的次数（应为 0）",
    labelnames=["service"],
)

# 调用链缺口：任务缺少 trace_id，无法按一条链路复原全路径。
LOG_COLLECT_TRACE_FALLBACK_TOTAL = Counter(
    "hci_log_collect_trace_fallback_total",
    "日志收集任务缺少唯一调用链的次数",
    labelnames=["reason"],
)

# log-server 三域对账指标（入口快检 + 周期批量刷新）
LOG_COLLECT_RECONCILE_TOTAL = Counter(
    "hci_log_collect_reconcile_total",
    "日志收集与 log-server 状态对账结果计数",
    labelnames=["trigger", "outcome"],
)

# log-server 手工上传归档自动补录计数
LOG_COLLECT_MANUAL_BACKFILL_TOTAL = Counter(
    "hci_log_collect_manual_backfill_total",
    "log-server 手动上传归档自动回填到 HTP 的任务计数",
    labelnames=["trigger"],
)

# 工单多客户端接管计数
LOG_COLLECT_CLIENT_TAKEOVER_TOTAL = Counter(
    "hci_log_collect_client_takeover_total",
    "日志收集工单客户端接管次数",
    labelnames=["reason"],
)

# 后台对账与复核耗时直方图（按子循环拆分：relays / running_cases / p1_archives）
LOG_COLLECT_RECONCILE_DURATION_SECONDS = Histogram(
    "hci_log_collect_reconcile_duration_seconds",
    "日志收集后台对账/复核单轮耗时（秒）",
    labelnames=["job", "outcome"],
    buckets=[0.05, 0.2, 0.5, 1.0, 2.5, 5.0, 10.0, 20.0, 30.0, 60.0, float("inf")],
)

# 周期批量对账单轮积压未扫工单数（活跃工单超过单轮上限时告警）
LOG_COLLECT_RECONCILE_STARVED_CASES = Gauge(
    "hci_log_collect_reconcile_starved_cases",
    "日志收集周期批量对账本轮尚未覆盖的积压工单数",
)

# DSH 会话归档后台入库单轮耗时。与对账直方图分开：会话扫描是「读文件 + 解压」，
# 耗时量级（秒到十几秒）与 DB 对账（毫秒级）完全不同，混在一起会把两条 SLO 搅乱。
DSH_SESSIONS_INGEST_DURATION_SECONDS = Histogram(
    "hci_dsh_sessions_ingest_duration_seconds",
    "DSH 会话归档后台增量入库单轮耗时（秒）",
    labelnames=["outcome"],
    buckets=[0.1, 0.5, 1.0, 2.5, 5.0, 10.0, 20.0, 30.0, 60.0, float("inf")],
)

# 4443 客户面自适应滑动验证码判定/核销次数（低基数 outcome 标签）
CAPTCHA_DECISION_TOTAL = Counter(
    "hci_captcha_decision_total",
    "4443 自适应滑动验证码判定与核销次数",
    labelnames=["outcome"],
)
