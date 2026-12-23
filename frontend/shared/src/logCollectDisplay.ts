/**
 * 自动生成，请勿手改。
 *
 * 源：contracts/log_collect_display.json
 * 生成：python3 scripts/gen_log_collect_display.py
 */

export const CONCLUSION_LABELS = {
  "cancelled": "已取消",
  "failed": "失败",
  "partial": "已交付 · 有疑点",
  "pending": "进行中",
  "success": "已交付",
  "unfinished": "未完成 · 待补交付"
} as const

export const CONCLUSION_TONES = {
  "cancelled": "info",
  "failed": "error",
  "partial": "warning",
  "pending": "info",
  "success": "success",
  "unfinished": "warning"
} as const

export const PHASE_LABELS = {
  "collecting": "采集中",
  "fetching": "拉取中",
  "queued": "排队中",
  "relaying": "代传中",
  "settled": "已结束",
  "uploading": "上传中",
  "verifying": "核验中"
} as const

export const CONDITION_LABELS = {
  "archive_unconfirmed": "归档链尾未确认",
  "artifact_missing": "未取到有效日志",
  "artifact_suspect": "产物可疑",
  "artifact_uninspected": "包内容未探测",
  "artifact_verified": "产物已校验",
  "bridge_outdated": "桥接端版本较旧",
  "case_archive_verified": "本工单已有权威归档",
  "collect_alert_observed": "采集时有部分日志未收全",
  "delivered_unverified": "已交付未核验",
  "delivery_stalled": "交付长时间零字节",
  "handoff_pending": "采集完成但未交付",
  "integrity_mismatch": "完整性不一致",
  "network_degraded": "网络质量不佳",
  "package_failed": "压缩包未能生成",
  "progress_stalled": "进度长时间未变化",
  "stalled": "传输已停滞",
  "synthetic_test": "验证 / 压测任务",
  "task_stalled": "任务长时间无进展",
  "verifying_archive": "正在核验归档件"
} as const

export const ARTIFACT_QUALITY_LABELS = {
  "incomplete": "不完整",
  "invalid": "无效",
  "ok": "有效",
  "suspect": "可疑",
  "unknown": "未知"
} as const

export const ARTIFACT_REASON_LABELS = {
  "content_too_small": "包内日志内容偏少",
  "empty_archive": "压缩包内没有条目",
  "entry_count_low": "条目数量明显低于预期",
  "metadata_only": "仅含配置元数据，没有日志内容",
  "missing": "未取到压缩包",
  "missing_hosts": "缺少部分目标节点的产物",
  "not_inspected": "尚未探测包内容",
  "ok": "内容校验通过",
  "too_small": "压缩包体积异常偏小",
  "unreadable": "包内容无法读取"
} as const

export const ARTIFACT_REASON_CODES = {
  "content_too_small": "LC-TRANSFER-013",
  "empty_archive": "LC-TRANSFER-012",
  "entry_count_low": "LC-TRANSFER-013",
  "metadata_only": "LC-TRANSFER-012",
  "missing": "LC-TRANSFER-001",
  "missing_hosts": "LC-TRANSFER-011",
  "not_inspected": "",
  "ok": "",
  "too_small": "LC-TRANSFER-013",
  "unreadable": "LC-TRANSFER-014"
} as const

export const NETWORK_GRADE_LABELS = {
  "fair": "一般",
  "good": "良好",
  "poor": "较差",
  "unknown": "未知"
} as const

export const TRANSFER_STAGE_LABELS = {
  "fetching": "拉取",
  "relaying": "代传",
  "uploading": "上传",
  "waiting": "等待采集"
} as const

export const UPLOAD_MODE_LABELS = {
  "acli_direct": "P1 直传日志服务器",
  "bridge_relay": "P2 经平台中转",
  "unknown": "未定"
} as const

export type Conclusion = keyof typeof CONCLUSION_LABELS
export type Phase = keyof typeof PHASE_LABELS
export type Condition = keyof typeof CONDITION_LABELS
export type ArtifactQuality = keyof typeof ARTIFACT_QUALITY_LABELS
export type ArtifactReason = keyof typeof ARTIFACT_REASON_LABELS
export type NetworkGrade = keyof typeof NETWORK_GRADE_LABELS
export type TransferStage = keyof typeof TRANSFER_STAGE_LABELS

export const SIZE_UNITS = ["B", "KiB", "MiB", "GiB", "TiB"] as const
export const SIZE_BASE = 1024
export const SIZE_ZERO_TEXT = "0 B"
export const SIZE_MISSING_TEXT = "—"
export const SIZE_DIGITS_LT_10 = 2
export const SIZE_DIGITS_LT_100 = 1
export const SIZE_DIGITS_GTE_100 = 0

export const THRESHOLDS = {
  "archive_verify_wait_minutes": 10,
  "delivery_zero_byte_minutes": 30,
  "max_process_log_file_bytes": 2097152,
  "max_process_log_task_bytes": 20971520,
  "min_archive_bytes": 1048576,
  "progress_stall_minutes": 20,
  "stall_seconds": 60,
  "task_stall_hours": 24
} as const

export const PROGRESS_BANDS = {
  "collect_end": 60,
  "delivery_end": 90
} as const

export const MIN_ARCHIVE_BYTES = 1048576
export const MAX_PROCESS_LOG_FILE_BYTES = 2097152
export const MAX_PROCESS_LOG_TASK_BYTES = 20971520
export const STALL_SECONDS = 60
export const COLLECT_BAND_END = 60
export const DELIVERY_BAND_END = 90

export const SCOPE_LABELS = {
  "cloud": "云端",
  "intranet": "内网",
  "local": "本地"
} as const

export const COMPONENTS = {
  "acli": {
    "duty": "版本、下发、采集进度、压缩、直传动作",
    "label": "acli工具",
    "scope": "intranet",
    "tag": "[内网·acli工具]"
  },
  "bridge": {
    "duty": "协议解析、任务下发、证据上报、P2 中继",
    "label": "terminal_bridge",
    "scope": "local",
    "tag": "[本地·terminal_bridge]"
  },
  "hci": {
    "duty": "主机、SSH/cgroup、磁盘、产物落盘路径",
    "label": "HCI环境",
    "scope": "intranet",
    "tag": "[内网·HCI环境]"
  },
  "htp": {
    "duty": "任务状态、归档回查、结论派生、界面",
    "label": "htp平台",
    "scope": "cloud",
    "tag": "[云端·htp平台]"
  },
  "log_server": {
    "duty": "收包、归档命名、票据校验",
    "label": "日志服务器5888",
    "scope": "cloud",
    "tag": "[云端·日志服务器5888]"
  }
} as const

export const COMPONENT_ORDER = ["hci", "acli", "bridge", "htp", "log_server"] as const

export const STAGES = {
  "S1": {
    "components": [
      "hci"
    ],
    "criteria": "probe.hosts_count / available_mb / architecture",
    "label": "环境探测",
    "scope_label": "内网",
    "scopes": [
      "intranet"
    ]
  },
  "S2": {
    "components": [
      "acli"
    ],
    "criteria": "acli_sync.install_done / acli_build_time",
    "label": "工具就绪",
    "scope_label": "内网",
    "scopes": [
      "intranet"
    ]
  },
  "S3": {
    "components": [
      "bridge"
    ],
    "criteria": "create_ack=confirmed、exit_code=0",
    "label": "任务下发",
    "scope_label": "本地",
    "scopes": [
      "local"
    ]
  },
  "S4": {
    "components": [
      "hci",
      "acli"
    ],
    "criteria": "percent/done/total、archive_path/size",
    "label": "采集打包",
    "scope_label": "内网",
    "scopes": [
      "intranet"
    ]
  },
  "S5": {
    "components": [
      "acli",
      "bridge",
      "htp",
      "log_server"
    ],
    "criteria": "5888 UploadComplete / relay 分片",
    "label": "交付传输",
    "note": "P1：acli→5888；P2：bridge→htp→5888",
    "scope_label": "内网 → 云端",
    "scopes": [
      "intranet",
      "cloud"
    ]
  },
  "S6": {
    "components": [
      "htp",
      "log_server"
    ],
    "criteria": "p1_archive_check.verified、/archive_status",
    "label": "归档核验",
    "scope_label": "云端",
    "scopes": [
      "cloud"
    ]
  },
  "S7": {
    "components": [
      "bridge",
      "htp"
    ],
    "criteria": "4443 /api/direct/log-collect 四类端点、四张证据表；回传成功即成功，包内容质量由 artifact 单独表达",
    "label": "证据回传",
    "scope_label": "本地 → 云端",
    "scopes": [
      "local",
      "cloud"
    ]
  },
  "S8": {
    "components": [
      "htp"
    ],
    "criteria": "derive() 输出、横幅/抽屉",
    "label": "结论呈现",
    "scope_label": "云端",
    "scopes": [
      "cloud"
    ]
  }
} as const

export const STAGE_STATUS_LABELS = {
  "failed": "失败",
  "running": "进行中",
  "skipped": "未启用",
  "success": "成功",
  "unknown": "未知",
  "waiting": "等待中"
} as const

export const TASK_SOURCE_LABELS = {
  "adopted_acli": "节点任务接管",
  "manual_log_server": "日志服务器手动上传",
  "platform": "平台发起"
} as const

export const LIFECYCLE_LABELS = {
  "ended": "已结束",
  "running": "进行中"
} as const

export const CUSTOMER_STAGE_ORDER = ["S1", "S2", "S3", "S4", "S5", "S6"] as const

export const FAULT_CATALOG = {
  "LC-5888-001": {
    "action": "请联系管理员核对日志服务器鉴权配置",
    "admin_detail": "5888 upload_server.log 出现「鉴权失败: /init_upload」且无 [P1] 票据通过；当前阶段一 relaxed 匿名放行，切换强鉴权前必须确认 [P1] 票据通过。",
    "check": [],
    "component": "log_server",
    "evidence": "upload_server.log 鉴权失败 / [P1] 票据通过",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "上传票据校验失败(401)",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S5",
    "title_zh": "上传票据校验失败(401)",
    "tone": "error"
  },
  "LC-5888-002": {
    "action": "请检查节点到 5888 的网络连通性；P2 平台中转同样经由该端口，切换交付路径不能绕过。",
    "admin_detail": "probe.log_server_reachable=false 或 network_probe target=log_server reachable=false；注意 P2 代传落点仍是同一个 5888。",
    "check": [],
    "component": "log_server",
    "evidence": "detail.probe.log_server_reachable、log_collect_network_probe",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "日志服务器不可达",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S5",
    "title_zh": "日志服务器不可达",
    "tone": "error"
  },
  "LC-5888-003": {
    "action": "请联系管理员按上传ID核对，不要直接覆盖归档件",
    "admin_detail": "verify-archive reason=size_mismatch：包在任务窗口内发布但体积小于任务记录，疑似截断；reason=stale_archive 说明规范名仍挂着上一轮旧包（新包可能仍在上传），按等待/超时口径处理（LC-HTP-001 / LC-5888-004），不报本码。",
    "check": [],
    "component": "log_server",
    "evidence": "p1_archive_check.expected_size / archived_size / stored_name",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "归档件大小不一致",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S6",
    "title_zh": "归档件大小不一致",
    "tone": "warning"
  },
  "LC-5888-004": {
    "action": "请截图本页并联系管理员核对日志服务器，不要重复收集",
    "admin_detail": "p1_archive_check.reason=archive_missing / stale_archive 且 checked_at 已超过 archive_verify_wait_minutes（窗口内规范名仍挂旧包属竞态，超窗才归因未发布）；先查 5888 upload_server.log 的 UploadComplete 与 /sf/log 规范归档名，再决定重传还是补归档，禁止直接重新采集。",
    "check": [],
    "component": "log_server",
    "evidence": "detail.p1_archive_check.checked_at / reason、5888 upload_server.log",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "等待10分钟后日志服务器仍未发布归档件",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S6",
    "title_zh": "等待10分钟后日志服务器仍未发布归档件",
    "tone": "error"
  },
  "LC-ACLI-001": {
    "action": "请在HCI后台执行acli --version确认acli版本",
    "admin_detail": "acli 1.0.0 不同 build 的子命令集合不同；比对 detail.probe.acli_build_time 与 log_collect.create.command / output_preview，确认下发命令是否被该 build 支持。",
    "check": [],
    "component": "acli",
    "evidence": "log_collect.create.output_preview、detail.probe.acli_build_time",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "未知的命令或者命名空间(log collect create)",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "未知的命令或者命名空间(log collect create)",
    "tone": "error"
  },
  "LC-ACLI-002": {
    "action": "请联系管理员升级acli后重试，不要重复下发",
    "admin_detail": "看 acli_sync.version_outdated / install_done；旧 build 可能不支持 -m other 或 -H 票据头。",
    "check": [],
    "component": "acli",
    "evidence": "acli_sync.version_check.current_build / remote_build",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "acli版本过低或缺少日志收集插件",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "acli版本过低或缺少日志收集插件",
    "tone": "error"
  },
  "LC-ACLI-003": {
    "action": "请联系管理员更新桥接端解析规则，暂不要重复下发",
    "admin_detail": "log_collect.progress.parse_ok=false；中英文输出差异指纹为 catalog_source=platform_default + parse_ok=false。",
    "check": [],
    "component": "acli",
    "evidence": "parse_ok、status_text、catalog_source",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "采集进度无法解析",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "采集进度无法解析",
    "tone": "warning"
  },
  "LC-ACLI-004": {
    "action": "请核对采集时间范围与场景后重新收集",
    "admin_detail": "archive_size < min_archive_bytes 或 manifest 仅含配置条目；608 字节空壳包先例说明 sha256 一致不等于内容有效。",
    "check": [],
    "component": "acli",
    "evidence": "archive_size、artifact_manifest.entry_count / entry_total_bytes",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "压缩包体积异常偏小",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "压缩包体积异常偏小",
    "tone": "error"
  },
  "LC-ACLI-005": {
    "action": "请点「上传到平台」经平台中转补交付；压缩包已不在节点时再重新收集",
    "admin_detail": "节点自报 upload_state=失败（detail.p1_upload_check，来源 verify-archive 或 runtime-state），且日志服务器无归档件。常见于 acli 直传请求未携带认证头被 5888 以 401 拒绝（见 docs/solution/events/2026-12-17-acli-log_collect直传认证头修复说明.md）。节点已明确上传失败，直接归因本码，不走 10 分钟等待窗口，也不归因 LC-5888-004；节点包仍在时经平台中转补交付，包已不在时重新收集。",
    "check": [],
    "component": "acli",
    "evidence": "detail.p1_upload_check.upload_state / upload_error / observed_at、detail.p1_archive_check.reason",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "customer",
    "problem": "节点直传日志服务器失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S5",
    "title_zh": "节点直传日志服务器失败",
    "tone": "error"
  },
  "LC-BRIDGE-001": {
    "action": "请确认本地桥接端已启动，刷新页面后重试",
    "admin_detail": "本地 WS 未监听或 exe 过旧；查 bridge_startup.service.version 与 capabilities.log_collect_evidence。",
    "check": [],
    "component": "bridge",
    "evidence": "openSocket 错误、BRIDGE_CHANNEL_LOST",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "无法连接terminal_bridge",
    "retryable": "manual",
    "scope": "local",
    "stage": "S3",
    "title_zh": "无法连接terminal_bridge",
    "tone": "error"
  },
  "LC-BRIDGE-002": {
    "action": "日志已交付，请联系管理员更新桥接端后补传证据",
    "admin_detail": "4443 自签 CA 不在客户机系统信任库；create 的 tls_insecure 依赖浏览器会话显式授权，P1 场景永不触发，证据通道需遇 x509 自动放宽一次并留痕（只放宽证书校验，不动票据鉴权）。",
    "check": [],
    "component": "bridge",
    "evidence": "log_collect.network_probe_failed.error、log_collect.node_manifest_failed.error",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "证据上报失败：平台证书不受信",
    "retryable": "manual",
    "scope": "local",
    "stage": "S7",
    "title_zh": "证据上报失败：平台证书不受信",
    "tone": "warning"
  },
  "LC-BRIDGE-003": {
    "action": "请联系管理员更新桥接端exe，日志本身不受影响",
    "admin_detail": "capabilities.log_collect_evidence 缺失；四张证据表 0 行是能力缺失，不是采集失败，界面禁止显示 0 或空白。",
    "check": [],
    "component": "bridge",
    "evidence": "log_collect.capabilities、log_collect.evidence_enabled",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "桥接端版本较旧，暂无该数据",
    "retryable": "manual",
    "scope": "local",
    "stage": "S7",
    "title_zh": "桥接端版本较旧，暂无该数据",
    "tone": "warning"
  },
  "LC-BRIDGE-004": {
    "action": "请点「上传到平台」重试，不需要重新采集",
    "admin_detail": "看 relay_status / relay_last_error；分片已落平台可续传，failed 后需人工点一次。",
    "check": [],
    "component": "bridge",
    "evidence": "delivery.job_finished、relay_last_error",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "P2平台中转失败",
    "retryable": "manual",
    "scope": "local",
    "stage": "S5",
    "title_zh": "P2平台中转失败",
    "tone": "error"
  },
  "LC-BRIDGE-005": {
    "action": "证据链路失败，日志包本身可能已到日志服务器；请联系管理员按调用链排查，不要重新收集",
    "admin_detail": "看 detail.evidence_error（kind/error/http_code，由桥显式上报）判定失败类型；S7 只表达「证据有没有回传到平台」，包内容是否可读由 artifact.quality/reason 单独表达。按优先级查：① HTTP 404 → ingress 是否把 /api/direct/log-collect/ 直连 case-service；② HTTP 500/422 → case-service 证据端点报错（带 request_id）；③ evidence_tls_relaxed 是否出现（自签 x509）；④ 桥日志 *_failed.error。别让用户重采。",
    "check": [],
    "component": "bridge",
    "evidence": "detail.evidence_error、log_collect_artifact_manifest 行数、bridge_execution_logs 的 *_failed.error HTTP 状态码、ingress 中 /api/direct/log-collect/ 路由",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "证据上报明确失败（桥已上报错误码）",
    "retryable": "manual",
    "scope": "local",
    "stage": "S7",
    "title_zh": "证据上报明确失败",
    "tone": "warning"
  },
  "LC-BRIDGE-006": {
    "action": "请查看下方诊断并截图联系管理员，不要重复下发",
    "admin_detail": "create 阶段 create_ack 非 confirmed 或 exit_code 非 0；比对 detail.create_output 与 probe.acli_build_time，重复下发会在节点上叠加多个采集任务。",
    "check": [],
    "component": "bridge",
    "evidence": "log_collect.create.output_preview、create_ack、exit_code",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "任务下发失败",
    "retryable": "manual",
    "scope": "local",
    "stage": "S3",
    "title_zh": "任务下发失败",
    "tone": "error"
  },
  "LC-BRIDGE-007": {
    "action": "请从平台下载最新版 terminal_bridge.exe 安装到发起节点，重启桥接程序后重试。节点目录无需改动。",
    "admin_detail": "case_log_collect_client.bridge_version 低于修复版本，且错误码属于已知由旧版桥误判/阻断的集合。只在这些条件同时成立时改判，避免把真实节点问题甩给版本。detail.bridge_version_attribution 记录了原码、版本与命中规则。",
    "business_stage": "create",
    "check": [
      "在工单详情确认当前桥版本与平台分发版本不一致。",
      "升级后重新发起采集，确认错误码不再出现。"
    ],
    "component": "bridge",
    "evidence": "case_log_collect_client.bridge_version、detail.bridge_version_attribution、bridge_execution_logs",
    "fix": [
      "下载最新版 terminal_bridge.exe 并安装到发起节点。",
      "重启桥接程序后重新连接工单。",
      "重新发起日志收集，无需改动节点场景清单目录。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "BRIDGE",
    "match_keywords": [
      "桥接端版本过旧导致采集失败",
      "terminal_bridge.exe 版本过旧"
    ],
    "owner": "customer",
    "problem": "terminal_bridge.exe 版本过旧，本次失败由旧版判定逻辑造成",
    "retryable": "manual",
    "scope": "local",
    "stage": "S3",
    "title_zh": "桥接端版本过旧导致采集失败",
    "tone": "error"
  },
  "LC-COLLECT-001": {
    "action": "包已送达，但可能缺少个别日志；请重新收集一次以获取完整日志",
    "admin_detail": "节点 collection_log.log 出现 `failed add ... to tar ... [Errno 5] Input/output error`；tarfile.add 已写 header 但 copyfileobj 中途失败，后续条目接在残数据后，导致内层 tgz 出现坏块（GNU tar: Skipping to next header）。证据原文、文件名与行号见 detail.collect_alerts[].evidence；完整上下文在 log_collect_process_log.content_gz。",
    "business_stage": "package",
    "check": [
      "查看任务详情的「采集告警」一行，确认是否提示“部分日志未收全”。",
      "记录错误码 LC-COLLECT-001 与工单号，便于支持定位。"
    ],
    "component": "acli",
    "evidence": "detail.collect_alerts[] (code=LC-COLLECT-001, source, node_ip, line, collected_at)、log_collect_process_log.content_gz",
    "fix": [
      "请重新收集一次；本次压缩包虽已归档，但不能保证包含全部日志。",
      "若反复出现，请把工单号和错误码反馈给技术支持，不要反复重试覆盖现场。"
    ],
    "http_status": 200,
    "kind": "runtime",
    "layer": "COLLECT",
    "match_keywords": [
      "部分日志未收全",
      "Input/output error",
      "Errno 5"
    ],
    "owner": "customer",
    "problem": "采集过程中读取部分文件时出错，压缩包可能不完整",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "部分日志未收全",
    "tone": "warning"
  },
  "LC-COLLECT-002": {
    "action": "本次日志仍可使用；若怀疑缺少某个具体文件，请重新收集",
    "admin_detail": "节点 collection_log.log 出现 `failed add ... to tar, error: file: ... -> ... not exists`：软链目标缺失或文件已被移除。此类跳过不破坏 tar 流结构，与 LC-COLLECT-001 的 EIO 损坏不同，故仅 warning。逐条文件名见 detail.collect_alerts[].evidence。",
    "business_stage": "package",
    "check": [
      "查看任务详情的「采集告警」一行，确认提示的是“个别文件未纳入”。",
      "如需确认具体文件名，请联系支持人员查看任务进展。"
    ],
    "component": "acli",
    "evidence": "detail.collect_alerts[] (code=LC-COLLECT-002, source, node_ip, line, collected_at)",
    "fix": [
      "通常无需处理，本次压缩包可用。",
      "若排查依赖被跳过的文件，请修复节点上的失效链接后重新收集。"
    ],
    "http_status": 200,
    "kind": "runtime",
    "layer": "COLLECT",
    "match_keywords": [
      "个别文件未纳入压缩包",
      "not exists"
    ],
    "owner": "customer",
    "problem": "采集时有少量文件未能加入压缩包（多为失效链接或已移除的文件）",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "个别文件未纳入压缩包",
    "tone": "warning"
  },
  "LC-COLLECT-003": {
    "action": "先在任务详情查看「产物状态」：若显示压缩包已生成且可读，无需重新采集，请按交付环节的提示处理；若确实没有产物，再精简所选专项后重新收集",
    "admin_detail": "节点 collection_log.log 出现 `use zip compress dir: <dir>, code: <n>, error:` 且 code 非 0，须按退出码分流：① 写盘类 14=ZE_WRITE（磁盘满/配额/只读）、15=ZE_CREAT（父目录缺失或权限）、18=ZE_READ（读源失败），紧随的 `chmod ... <case>.zip` 报 cannot access 是第二处证据，此时确实没有产物（2026-12-03 Q2026120301306）；② 信号类 143=SIGTERM（插件 zip 1000 秒超时）、137=SIGKILL、130=SIGINT，只是命令被中断，**不代表包未生成**——Q2026121000717 的 zip 143 之后包照样落盘 25 GB、19 条目可读，真正卡点在客户机临时目录仅余 38 MiB（需 24.4 GiB）与 nodeIP 为空导致重连失败。判定产物是否存在一律以 archive_bytes / artifact_manifest 为准，不得仅凭退出码。证据原文见 log_collect_process_log.content_gz 的 collection_log.log 终态快照。 进度查询输出含 ENOSPC/EPERM/zip code 14/15/18 或 LC-COLLECT-003 时，桥侧按本码/LC-ENV-004 归因，不再压成 LC-EXEC-003；已失败任务在采集告警到达后由证据旁路把 LC-EXEC-003 订正为本码。",
    "business_stage": "package",
    "check": [
      "查看任务详情的「采集告警」一行，确认退出码：14/15/18 属写盘类失败，143/137/130 属超时或被中断。",
      "查看任务详情的「产物状态」与「采集告警」下方证据，确认包是否已生成，不要仅凭退出码判断。",
      "记录错误码 LC-COLLECT-003 与工单号，便于支持定位。"
    ],
    "component": "acli",
    "evidence": "detail.collect_alerts[] (code=LC-COLLECT-003, source, node_ip, line, collected_at)、log_collect_process_log.content_gz",
    "fix": [
      "产物已生成：不要重新采集。若交付未完成，请按「上传到平台」的提示处理（常见为客户机临时目录空间不足或 SSH 连接断开）。",
      "确无产物且退出码为 14/15/18：精简所选专项缩小打包体积后重新收集；节点磁盘不足时由管理员确认 /sf/data 可用空间，平台不提供删除命令。",
      "退出码为 143/137/130：属于打包超时或被中断，包可能仍在生成；先刷新任务详情确认产物状态，不要立即重采，也不要在同一目录反复覆盖现场。",
      "若反复出现，请把工单号与错误码反馈给技术支持。"
    ],
    "http_status": 200,
    "kind": "runtime",
    "layer": "COLLECT",
    "match_keywords": [
      "压缩包未能生成",
      "use zip compress dir",
      "code: 14"
    ],
    "owner": "customer",
    "problem": "采集已完成，但打包命令未正常结束（退出码非 0，常见于节点磁盘写满 ENOSPC/权限不足 EPERM 或 zip 写盘失败）；是否已生成可交付的压缩包，以任务详情中的产物状态为准",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "打包命令未成功结束",
    "tone": "error"
  },
  "LC-ENV-001": {
    "action": "当前 HCI 节点架构不在支持范围（仅 x86_64 / aarch64），请确认节点类型。",
    "admin_detail": "检查 uname -m；若为客户定制架构需产品侧适配。",
    "business_stage": "probe",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（ENV 层原始输出）",
    "fix": [
      "当前 HCI 节点架构不在支持范围（仅 x86_64 / aarch64），请确认节点类型。"
    ],
    "http_status": 422,
    "kind": "runtime",
    "layer": "ENV",
    "match_keywords": [
      "不支持的硬件架构"
    ],
    "owner": "customer",
    "problem": "不支持的硬件架构",
    "retryable": false,
    "scope": "intranet",
    "stage": "S1",
    "title_zh": "不支持的硬件架构",
    "tone": "error"
  },
  "LC-ENV-002": {
    "action": "无法读取节点架构，请确认 SSH 连接正常后重试。",
    "admin_detail": "检查 uname -m 退出码与 SSH 通道；偶发超时可直接重试。",
    "business_stage": "probe",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（ENV 层原始输出）",
    "fix": [
      "无法读取节点架构，请确认 SSH 连接正常后重试。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "ENV",
    "match_keywords": [
      "获取系统架构失败"
    ],
    "owner": "customer",
    "problem": "获取系统架构失败",
    "retryable": true,
    "scope": "intranet",
    "stage": "S1",
    "title_zh": "获取系统架构失败",
    "tone": "error"
  },
  "LC-ENV-003": {
    "action": "目标节点未安装 acli，请先执行安装。",
    "admin_detail": "acli --version 非零或无输出；引导走安装流程（acli_sync）。",
    "business_stage": "probe",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（ENV 层原始输出）",
    "fix": [
      "目标节点未安装 acli，请先执行安装。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "ENV",
    "match_keywords": [
      "acli 未安装"
    ],
    "owner": "customer",
    "problem": "acli 未安装",
    "retryable": true,
    "scope": "intranet",
    "stage": "S1",
    "title_zh": "acli 未安装",
    "tone": "error"
  },
  "LC-ENV-004": {
    "action": "/sf/data/local 空间不足（平台按目标节点数 × 天数 × 专项数保守估算，且不低于 acli 的 6GB 下限），请清理后重试或减少采集范围。",
    "admin_detail": "df -P -m /sf/data/local；安装下限 200MB（LC-INSTALL-011），采集按 320MB/节点/专项/天 + 1GB 固定余量且不低于 6GB 保守估算（preflight 事件含 estimated_required_mb 与 estimate_basis）。进度查询输出含 ENOSPC/EPERM/zip 失败时由桥侧按真实根因归类，不再落 LC-EXEC-003。",
    "business_stage": "probe",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（ENV 层原始输出）",
    "fix": [
      "/sf/data/local 空间不足（平台按目标节点数 × 天数 × 专项数保守估算，且不低于 acli 的 6GB 下限），请清理后重试或减少采集范围。"
    ],
    "http_status": 507,
    "kind": "runtime",
    "layer": "ENV",
    "match_keywords": [
      "磁盘空间不足"
    ],
    "owner": "customer",
    "problem": "磁盘空间不足",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S1",
    "title_zh": "磁盘空间不足",
    "tone": "error"
  },
  "LC-ENV-005": {
    "action": "当前环境无法直连日志服务器，平台会自动改用中转上传（P2），一般无需处理。",
    "admin_detail": "curl 探测 http_code；2xx/3xx/4xx 视为可达，5xx 或连接失败为不可达。",
    "business_stage": "probe",
    "check": [
      "若同时提示上传失败，请在任务详情查看交付记录。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（ENV 层原始输出）",
    "fix": [
      "保持页面开启，让平台完成中转上传；无需重新采集。"
    ],
    "http_status": 503,
    "kind": "runtime",
    "layer": "ENV",
    "match_keywords": [
      "日志服务器直连不可用",
      "日志服务器不可达"
    ],
    "owner": "customer",
    "problem": "日志服务器直连不可用",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S1",
    "title_zh": "日志服务器直连不可用",
    "tone": "warning"
  },
  "LC-ENV-006": {
    "action": "SSH 连接已断开，请重新连接后重试。",
    "admin_detail": "bridge 未找到 case/node 对应会话；先 ssh_connect。",
    "business_stage": "exec",
    "check": [
      "确认页面底部 SSH 连接状态。",
      "确认节点未被重启或会话未被回收。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（ENV 层原始输出）",
    "fix": [
      "重新连接 SSH 后重试。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "ENV",
    "match_keywords": [
      "SSH 会话不存在"
    ],
    "owner": "platform",
    "problem": "SSH 会话不存在",
    "retryable": true,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "SSH 会话不存在",
    "tone": "warning"
  },
  "LC-ENV-007": {
    "action": "SSH 认证失败，请检查账号或密钥。",
    "admin_detail": "区分密码错误、密钥不匹配、账号锁定。",
    "business_stage": "exec",
    "check": [
      "核对登录账号与密钥。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（ENV 层原始输出）",
    "fix": [
      "重新登录/配置免密后重试。"
    ],
    "http_status": 401,
    "kind": "runtime",
    "layer": "ENV",
    "match_keywords": [
      "SSH 认证失败"
    ],
    "owner": "customer",
    "problem": "SSH 认证失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "SSH 认证失败",
    "tone": "error"
  },
  "LC-ENV-008": {
    "action": "部分目标节点离线，已跳过；如需完整采集请恢复节点后重试。",
    "admin_detail": "插件进度会把离线节点标记为 failed/host offline。",
    "business_stage": "collect",
    "check": [
      "确认节点电源与网络。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（ENV 层原始输出）",
    "fix": [
      "节点恢复在线后重试。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "ENV",
    "match_keywords": [
      "目标节点离线"
    ],
    "owner": "customer",
    "problem": "目标节点离线",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "节点离线",
    "tone": "error"
  },
  "LC-ENV-009": {
    "action": "节点环境缺少文件探测命令，平台无法确认压缩包是否存在；请确认节点是否裁剪了系统命令后重试。",
    "admin_detail": "两级探测（stat -c %s 与 ls -l）均返回 126/127 或命令缺失文本；与通道异常、权限拒绝严格区分，后者仍走 LC-TRANSFER-006。",
    "business_stage": "package",
    "check": [
      "在节点上执行 stat 与 ls，确认两条命令都存在。",
      "确认节点是否使用了受控/受限 shell 白名单。"
    ],
    "component": "hci",
    "evidence": "bridge_execution_logs（stat/ls 逐级 exit 与 stderr）",
    "fix": [
      "恢复系统命令或放开白名单后重试。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "ENV",
    "match_keywords": [
      "缺少探测命令",
      "探测命令不可用"
    ],
    "owner": "customer",
    "problem": "节点 shell 里 stat 与 ls 都不可用，无法确认压缩包状态",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "节点缺少文件探测命令",
    "tone": "error"
  },
  "LC-EXEC-001": {
    "action": "目标节点不允许分配终端，命令无法执行（该命令必须使用 PTY）。",
    "admin_detail": "sshd 拒绝 RequestPty；不得降级为无 PTY（会导致退出码 0 的静默失败）。",
    "business_stage": "exec",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（EXEC 层原始输出）",
    "fix": [
      "目标节点不允许分配终端，命令无法执行（该命令必须使用 PTY）。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "EXEC",
    "match_keywords": [
      "申请伪终端失败"
    ],
    "owner": "customer",
    "problem": "申请伪终端失败",
    "retryable": false,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "申请伪终端失败",
    "tone": "error"
  },
  "LC-EXEC-002": {
    "action": "命令执行超时，请检查节点负载或缩小采集范围。",
    "admin_detail": "区分 create（下行）与 progress（查询）的超时预算。",
    "business_stage": "exec",
    "check": [
      "确认节点负载、磁盘与 SSH 通道是否正常。",
      "任务详情里有对应阶段的输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（EXEC 层原始输出）",
    "fix": [
      "恢复后重试；连续超时按节点异常处理。"
    ],
    "http_status": 504,
    "kind": "runtime",
    "layer": "EXEC",
    "match_keywords": [
      "命令执行超时"
    ],
    "owner": "customer",
    "problem": "命令执行超时",
    "retryable": true,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "命令执行超时",
    "tone": "error"
  },
  "LC-EXEC-003": {
    "action": "节点明确拒绝了本次命令（参数/版本类），任务没有开始采集；进度查询的瞬态非零已自动重试，不直接落本码。",
    "admin_detail": "仅用于无磁盘/打包/权限等已知根因的确定性非零退出；ENOSPC 归 LC-ENV-004、EPERM 归 LC-PLUGIN-010、zip 写盘失败归 LC-COLLECT-003；前端对单次进度查询失败最多重试 2 次后再判失败。",
    "business_stage": "exec",
    "check": [
      "在任务详情查看节点返回的原始输出。",
      "确认输出是否为“专项不存在”“参数非法”等明确原因。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（EXEC 层原始输出）",
    "fix": [
      "按提示修正采集配置后重试，无需重装 acli。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "EXEC",
    "match_keywords": [
      "命令返回非零退出码"
    ],
    "owner": "product",
    "problem": "命令返回非零退出码",
    "retryable": false,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "命令返回非零",
    "tone": "error"
  },
  "LC-EXEC-004": {
    "action": "命令启动失败，请重试。",
    "admin_detail": "session.Start 失败，多为会话已关闭或同时打开过多 session。",
    "business_stage": "exec",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（EXEC 层原始输出）",
    "fix": [
      "命令启动失败，请重试。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "EXEC",
    "match_keywords": [
      "启动命令失败"
    ],
    "owner": "customer",
    "problem": "启动命令失败",
    "retryable": true,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "启动命令失败",
    "tone": "error"
  },
  "LC-EXEC-005": {
    "action": "连接中断，未能取回执行结果。",
    "admin_detail": "session.Wait 异常；检查网络抖动与节点负载。",
    "business_stage": "exec",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（EXEC 层原始输出）",
    "fix": [
      "连接中断，未能取回执行结果。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "EXEC",
    "match_keywords": [
      "SSH 等待结果失败"
    ],
    "owner": "customer",
    "problem": "SSH 等待结果失败",
    "retryable": true,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "SSH 等待结果失败",
    "tone": "error"
  },
  "LC-HCI-001": {
    "action": "请尝试其他终端连接HCI验证连接是否正常",
    "admin_detail": "检查 bridge_execution_logs 的 ssh.connected / ssh.disconnected(reason) / conn.role，并核对节点 22 端口与凭据；内网主机 SSH 端口可能是 22468。",
    "check": [],
    "component": "hci",
    "evidence": "ssh.disconnected.reason、ssh.output.output_preview",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "SSH连接失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S1",
    "title_zh": "SSH连接失败",
    "tone": "error"
  },
  "LC-HCI-002": {
    "action": "清理不必要的文件或者减少收集专项",
    "admin_detail": "用 probe.available_mb 与 archive_size 比对；磁盘压力会触发 Pod 驱逐并造成全栈中断，禁止在界面给出删除命令。注意 probe 是探测时刻的快照，采集/打包失败后插件会清理中间文件，事后 df 会恢复——不得用事后 df 否定事发时刻的满盘（2026-12-03 Q2026120301306：/sf/data 8.0M 挂载点 100% 满，/sf/log 20G 用 16G，zip 两次以 ZE_WRITE 失败，仅采「其他」单模块 1.25GiB 即成功）。",
    "check": [],
    "component": "hci",
    "evidence": "log_collect.probe.available_mb、archive_size_probe.diag",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "磁盘空间不足，请检查/sf/data/local可用空间",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "磁盘空间不足",
    "tone": "error"
  },
  "LC-HCI-003": {
    "action": "请重新连接SSH；已完成的日志包无需重新收集",
    "admin_detail": "TMOUT auto-logout 后 session.shell_respawned 自动重生；核对断连时间是否晚于 5888 UploadComplete，晚于则不影响交付。",
    "check": [],
    "component": "hci",
    "evidence": "ssh.output.output_preview、session.shell_respawned.respawns",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "HCI会话超时断开",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "HCI会话超时断开",
    "tone": "warning"
  },
  "LC-HTP-001": {
    "action": "请等待最多10分钟或点「重新核验归档」，不要重新收集",
    "admin_detail": "P1 UploadComplete 与 5888 发布规范归档名之间存在竞态（现场实测约 31 秒，大包按上传时长放宽）；verify-archive 返回 archive_missing / stale_archive（规范名仍挂旧包、新包在传）只写快照不写终态，等待窗口内结论应为 pending。",
    "check": [],
    "component": "htp",
    "evidence": "detail.p1_archive_check.reason=archive_missing / stale_archive / checked_at、case-service P1 归档核验日志",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "归档核验未完成，正在等待日志服务器发布归档名",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S6",
    "title_zh": "归档核验未完成，正在等待日志服务器发布归档名",
    "tone": "info"
  },
  "LC-HTP-002": {
    "action": "请打开下方诊断卡查看具体原因，并附上调用链ID反馈；不要反复重试",
    "admin_detail": "error_code 与 error_message 已有值但未命中契约关键词；请按 trace_id 串 bridge_execution_logs 与四张证据表定位，禁止据此推断为平台无数据。",
    "check": [],
    "component": "htp",
    "evidence": "trace_id、detail.write_audit",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "本次失败未能自动归因",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "本次失败未能自动归因",
    "tone": "warning"
  },
  "LC-HTP-003": {
    "action": "请刷新页面后重试；若持续失败请截图本页并联系管理员",
    "admin_detail": "客户端 GET /log-collect/tasks 或 /progress 失败；按 trace_id 查 case-service 与网关日志，重点排除 502/503/504「结果未知」，不要把一次轮询失败写成任务终态。",
    "check": [],
    "component": "htp",
    "evidence": "case-service 访问日志、网关状态码、trace_id",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [],
    "owner": "platform",
    "problem": "任务状态或进度查询失败",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "任务状态或进度查询失败",
    "tone": "error"
  },
  "LC-HTP-004": {
    "action": "无需处理；运营看板默认隐藏此类任务",
    "admin_detail": "error_message 命中 pentest-cleanup / test_cleanup / ssrf_test_cleanup / ssrf_probe_cleanup 等验证标记；这是测试清理动作，不是采集失败。需要核对时打开「包含验证/压测」开关，并按 trace_id 串联原始记录。",
    "check": [],
    "component": "htp",
    "evidence": "log_collect_task.error_message、detail.cancel_action、trace_id",
    "fix": [],
    "http_status": 200,
    "kind": "signal",
    "layer": "ATTRIBUTION",
    "match_keywords": [
      "pentest-cleanup",
      "test_cleanup",
      "ssrf_test_cleanup",
      "ssrf_probe_cleanup"
    ],
    "owner": "platform",
    "problem": "该任务由验证或压测清理产生",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "验证 / 压测清理",
    "tone": "info"
  },
  "LC-INSTALL-001": {
    "action": "安装包下载请求构造失败，请重试或使用离线安装包。",
    "admin_detail": "检查下载 URL 配置与客户端构造逻辑。",
    "business_stage": "install",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（INSTALL 层原始输出）",
    "fix": [
      "安装包下载请求构造失败，请重试或使用离线安装包。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "创建下载请求失败"
    ],
    "owner": "platform",
    "problem": "创建下载请求失败",
    "retryable": true,
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "创建下载请求失败",
    "tone": "warning"
  },
  "LC-INSTALL-002": {
    "action": "无法从官方源下载 acli 安装包，请检查客户侧网络或使用离线包。",
    "admin_detail": "检查 DNS/代理/出口策略；官方源 1110 端口。",
    "business_stage": "install",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（INSTALL 层原始输出）",
    "fix": [
      "无法从官方源下载 acli 安装包，请检查客户侧网络或使用离线包。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "下载安装包失败"
    ],
    "owner": "customer",
    "problem": "下载安装包失败",
    "retryable": true,
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "下载安装包失败",
    "tone": "error"
  },
  "LC-INSTALL-003": {
    "action": "安装包下载链路返回异常状态码。先按诊断字段区分本机代理、出口网关与下载源，再按「如何检查」处理。",
    "admin_detail": "以 bridge_execution_logs 的 acli_sync.download_failed / acli_sync.probe_failed 为准：status_code、proxy_mode、target_host、remote_ip、response_headers、duration_ms（到响应头的耗时，不含 body 读取）。003 只保留给确认到达下载源的异常状态；本机环境代理或透明网关产生的 502 出 LC-INSTALL-012，责任归 customer。target_host 是本地地址时不得按回环判据误判成代理故障。",
    "business_stage": "install",
    "check": [
      "在任务进展里查看 acli_sync.download_failed 或 acli_sync.probe_failed 的 status_code / proxy_mode / target_host / remote_ip / response_headers，确认异常响应由谁产生。",
      "确认官方下载域名在发起日志收集的电脑上是否可直连；本机代理或出口网关产生的异常不看本码，按 LC-INSTALL-012 处理。"
    ],
    "component": "acli",
    "evidence": "bridge_execution_logs（acli_sync.download_failed / acli_sync.probe_failed 的 status_code/proxy_mode/target_host/remote_ip/response_headers）",
    "fix": [
      "确认异常来自下载源后，记录工单号与调用链 ID 反馈支持；不要在配置不变时反复重试。",
      "若确认由本机代理或出口网关产生，请按 LC-INSTALL-012 的指引配置直连后再重试。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "下载源返回异常状态码"
    ],
    "owner": "platform",
    "problem": "安装包下载链路返回非 200/206 状态码；本机代理、出口网关与下载源都可能产生，必须按链路诊断字段定责",
    "retryable": true,
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "下载源返回异常状态码",
    "tone": "warning"
  },
  "LC-INSTALL-004": {
    "action": "安装包传输到节点失败，请检查 SSH 通道稳定性。",
    "admin_detail": "uploadStream 走 SSH stdin，中断多为网络或磁盘写失败。",
    "business_stage": "install",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（INSTALL 层原始输出）",
    "fix": [
      "安装包传输到节点失败，请检查 SSH 通道稳定性。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "安装包上传到 HCI 失败"
    ],
    "owner": "customer",
    "problem": "安装包上传到 HCI 失败",
    "retryable": true,
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "安装包上传到 HCI 失败",
    "tone": "error"
  },
  "LC-INSTALL-005": {
    "action": "acli 安装器执行失败，请查看节点安装日志。",
    "admin_detail": "安装器会集群分发，失败常见于节点不可达或版本不兼容。",
    "business_stage": "install",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（INSTALL 层原始输出）",
    "fix": [
      "acli 安装器执行失败，请查看节点安装日志。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "acli 安装命令失败"
    ],
    "owner": "customer",
    "problem": "acli 安装命令失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "acli 安装命令失败",
    "tone": "error"
  },
  "LC-INSTALL-006": {
    "action": "acli 安装完成但无法执行，请联系技术支持。",
    "admin_detail": "检查 /sf/sbin/acli wrapper 与容器状态。",
    "business_stage": "install",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（INSTALL 层原始输出）",
    "fix": [
      "acli 安装完成但无法执行，请联系技术支持。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "安装后版本验证失败"
    ],
    "owner": "product",
    "problem": "安装后版本验证失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "安装后版本验证失败",
    "tone": "error"
  },
  "LC-INSTALL-007": {
    "action": "上传到节点的安装包与本地校验值不一致（残包已自动丢弃），可点击重试重新上传。",
    "admin_detail": "比对远端 size 与 sha256/md5；不一致常见于链路截断、同名覆盖或历史残留半包。",
    "business_stage": "verify",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（INSTALL 层原始输出）",
    "fix": [
      "上传到节点的安装包与本地校验值不一致（残包已自动丢弃），可点击重试重新上传。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "安装包落盘校验失败"
    ],
    "owner": "customer",
    "problem": "安装包落盘校验失败",
    "retryable": true,
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "安装包落盘校验失败",
    "tone": "error"
  },
  "LC-INSTALL-008": {
    "action": "下载到的安装包字节数与服务端声明不一致，请重试。",
    "admin_detail": "比对 Content-Length 与实收字节数；差异常见于代理截断或并发中断。",
    "business_stage": "install",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（INSTALL 层原始输出）",
    "fix": [
      "下载到的安装包字节数与服务端声明不一致，请重试。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "安装包下载不完整"
    ],
    "owner": "customer",
    "problem": "安装包下载不完整",
    "retryable": true,
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "安装包下载不完整",
    "tone": "error"
  },
  "LC-INSTALL-009": {
    "action": "上一次上传仍在进行，请稍候再试（重复点击会被拒绝，避免并发写坏同名安装包）。",
    "admin_detail": "同一 caseID@nodeIP 单飞互斥，见 acli_sync.busy 日志。",
    "business_stage": "install",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（INSTALL 层原始输出）",
    "fix": [
      "上一次上传仍在进行，请稍候再试（重复点击会被拒绝，避免并发写坏同名安装包）。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "安装包传输进行中"
    ],
    "owner": "platform",
    "problem": "安装包传输进行中",
    "retryable": true,
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "安装包传输进行中",
    "tone": "warning"
  },
  "LC-INSTALL-010": {
    "action": "节点插件目录缺少本次采集需要的文件（常见为场景清单 spc 目录为空）。继续采集必然失败，请点下方「重新安装」用平台版本覆盖安装后再收集。",
    "admin_detail": "安装器 exit 0 不代表集群分发完整；create 前逐节点校验 plugin/manifest 与本次所选场景的 spc 原件，缺失即判安装失败。证据看 detail.plugin_findings 与 acli.log。",
    "business_stage": "verify",
    "check": [
      "确认节点 /sf/data/local/acli/plugins/log_collect/ 下 plugin、manifest.json 都存在且非空。",
      "确认该目录下 tools/lmt_collect_info/support_bundle_cluster/spc/ 存在本次所选场景的 <专项>.json，且文件非空。",
      "查看 acli.log 中 built_in_plugin 初始化是否报磁盘不足或 rsync/unlinkat 失败。"
    ],
    "component": "acli",
    "evidence": "detail.failure_snapshot / bridge_execution_logs（INSTALL 层原始输出）",
    "fix": [
      "点下方「重新安装」，用平台当前版本覆盖安装并重新分发插件；安装完成后点「重新收集」验证。",
      "若 acli.log 报「磁盘空间不足」，先清理 /sf/data/local 再点「重新安装」，否则重装仍会失败。",
      "若重装后仍提示本错误，请再点一次「重新安装」；连续两次仍缺插件，再按 acli 内置插件安装缺陷反馈厂商。"
    ],
    "http_status": 503,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "内置插件不完整",
      "插件缺失"
    ],
    "owner": "customer",
    "problem": "acli 安装器返回成功，但节点上的内置插件文件不完整（缺可执行文件、manifest 或场景清单原件）",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "安装后内置插件不完整",
    "tone": "error"
  },
  "LC-INSTALL-011": {
    "action": "节点插件目录所在分区空间不足（可用低于 200MB），acli 无法解压场景清单等原件。请先清理该分区，再点下方「重新安装」；只清理不重装，残缺的插件目录不会自动补齐。",
    "admin_detail": "acli 内置插件安装对 /sf/data/local 有硬要求（单个插件约 100MB，7 个合计约 700MB）。create 前 preflight 逐台检查该分区可用空间与场景原件，低于阈值即出本码；证据见 detail.plugin_findings 与节点 acli.log 的 Insufficient disk space。",
    "business_stage": "install",
    "check": [
      "在节点执行 df -h /sf/data/local，确认可用空间大于 200MB。",
      "查看 /sf/log/today/acli/acli.log 是否出现 Insufficient disk space in /sf/data/local/acli/plugins。",
      "确认 .../log_collect/tools/lmt_collect_info/support_bundle_cluster/spc/ 下场景原件是否为空。"
    ],
    "component": "acli",
    "evidence": "detail.plugin_findings / bridge_execution_logs（INSTALL 层预检输出）",
    "fix": [
      "清理 /sf/data/local 后点「重新安装」，用平台版本覆盖安装并重新分发插件。",
      "安装完成后点「重新收集」验证；空间未恢复时重装仍会失败。"
    ],
    "http_status": 503,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "插件目录空间不足",
      "插件未安装完整"
    ],
    "owner": "customer",
    "problem": "节点 /sf/data/local 可用空间不足，acli 内置插件（含日志收集）未能完整安装",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "插件目录空间不足，插件未安装完整",
    "tone": "error"
  },
  "LC-INSTALL-012": {
    "action": "安装包下载被本机代理或出口网关拦截。请先为官方下载域名配置直连（或关闭本机代理），确认后再重试。",
    "admin_detail": "判据是 proxy_mode=env、响应头含 Proxy-Connection、或目标为公网域名却连到回环地址；三者任一成立即说明请求没到下载源，502 由客户机本机代理或出口网关生成，下载源应用日志无对应请求。target_host 本来就是 localhost/回环地址时排除回环判据，避免把显式配置的本地镜像源误判成代理故障。桥默认对官方源禁用环境代理，只有显式设置 HCI_BRIDGE_ACLI_USE_ENV_PROXY=1 时才恢复使用环境代理。duration_ms 是到响应头的耗时，不含 body 读取。",
    "business_stage": "install",
    "check": [
      "在任务进展里查看 acli_sync.download_failed 或 acli_sync.probe_failed 的 proxy_mode / target_host / remote_ip / response_headers：proxy_mode=env、公网域名却连到回环地址、或响应头含 Proxy-Connection 即为本机代理链路。",
      "在发起日志收集的电脑上检查代理软件与 HTTP_PROXY / HTTPS_PROXY 环境变量；确认该域名直连是否正常。"
    ],
    "component": "acli",
    "evidence": "bridge_execution_logs（acli_sync.download_failed / acli_sync.probe_failed 的 proxy_mode/target_host/remote_ip/response_headers/duration_ms）",
    "fix": [
      "为本机代理添加官方下载域名的直连规则，或关闭本机代理后重启桥接程序，再点「从头重试（重新下载并校验）」。",
      "若现场必须走代理才能出网，联系支持人员为该域名配置可转发的代理规则；不要在配置不变时反复重试。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "本机代理",
      "出口网关拦截下载"
    ],
    "owner": "customer",
    "problem": "本机 HTTP 代理或出口网关在请求到达官方下载源之前返回异常状态码，下载源应用没有收到该请求",
    "retryable": true,
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "本机代理或出口网关拦截安装包下载",
    "tone": "error"
  },
  "LC-INSTALL-013": {
    "action": "请先将集群升级至 HCI 6.3.0 及以上版本，再回到本页面执行「重新安装 / 重新采集」或 上升「人工处理」。",
    "admin_detail": "acli 安装要求 HCI >= 6.3.0；低于该版本时前端弹框、桥侧 acli_sync 与平台 create/ticket 接口三层一致拦截。版本来源按 probe.hci_version → environment.hci_version → 节点只读版本文件 (/sf/version、/etc/version、version.cfg) 顺序取值；三段数值比较忽略 _R 补丁后缀，读不到版本时保守放行并记 warn 日志同步上报。证据看 bridge_execution_logs 的 acli_sync.hci_version_unsupported / hci_version_unknown。",
    "business_stage": "verify",
    "check": [
      "在 SSH 终端执行 cat /sf/version 核对当前 HCI 版本，确认低于 6.3.0。",
      "在任务进展里查看 acli_sync.hci_version_unsupported 或 hci_version_gate 的 hci_version / required_version 字段。"
    ],
    "component": "acli",
    "evidence": "bridge_execution_logs（acli_sync.hci_version_unsupported / hci_version_unknown）与 detail.probe.hci_version",
    "fix": [
      "请先将集群升级至 HCI 6.3.0 及以上版本，再回到本页面执行「重新安装 / 重新采集」或 上升「人工处理」。",
      "升级完成后重新打开日志收集面板，重新安装 acli 并重新采集；不要在低版本上反复点「重新安装」。"
    ],
    "http_status": 503,
    "kind": "runtime",
    "layer": "INSTALL",
    "match_keywords": [
      "HCI 版本低于",
      "HCI 版本不支持"
    ],
    "owner": "customer",
    "problem": "当前 HCI 版本低于 acli 安装所需的最低版本 6.3.0，安装器即使返回成功也无法可靠分发内置插件",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S2",
    "title_zh": "HCI 版本低于 acli 支持下限",
    "tone": "error"
  },
  "LC-PLATFORM-001": {
    "action": "登录状态失效，请重新登录。",
    "admin_detail": "网关签名 X-Client-ID 缺失或无效。",
    "business_stage": "api",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "登录状态失效，请重新登录。"
    ],
    "http_status": 401,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "身份校验失败"
    ],
    "owner": "platform",
    "problem": "身份校验失败",
    "retryable": true,
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "身份校验失败",
    "tone": "warning"
  },
  "LC-PLATFORM-002": {
    "action": "未找到该工单。",
    "admin_detail": "BOLA 防护：不存在与非归属统一 404，避免泄露存在性。",
    "business_stage": "api",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "未找到该工单。"
    ],
    "http_status": 404,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "工单归属校验失败"
    ],
    "owner": "platform",
    "problem": "工单归属校验失败",
    "retryable": false,
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "工单归属校验失败",
    "tone": "warning"
  },
  "LC-PLATFORM-003": {
    "action": "任务状态已变化，请刷新后重试。",
    "admin_detail": "终态不可复活；阶段不可倒退。",
    "business_stage": "api",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "任务状态已变化，请刷新后重试。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "非法状态转换"
    ],
    "owner": "platform",
    "problem": "非法状态转换",
    "retryable": false,
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "非法状态转换",
    "tone": "warning"
  },
  "LC-PLATFORM-004": {
    "action": "进度数据异常，请刷新。",
    "admin_detail": "回退通常意味着轮询路由到了错误节点。",
    "business_stage": "api",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "进度数据异常，请刷新。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "进度回退"
    ],
    "owner": "platform",
    "problem": "进度回退",
    "retryable": false,
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "进度回退",
    "tone": "warning"
  },
  "LC-PLATFORM-005": {
    "action": "该工单已有进行中的任务。",
    "admin_detail": "数据库部分唯一索引兜底并发窗口。",
    "business_stage": "api",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "该工单已有进行中的任务。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "重复活跃任务"
    ],
    "owner": "platform",
    "problem": "重复活跃任务",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "重复活跃任务",
    "tone": "warning"
  },
  "LC-PLATFORM-006": {
    "action": "服务暂时不可用，请稍后重试。",
    "admin_detail": "连接池耗尽或数据库故障；结合健康探针判断。",
    "business_stage": "api",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "服务暂时不可用，请稍后重试。"
    ],
    "http_status": 503,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "数据库不可用"
    ],
    "owner": "platform",
    "problem": "数据库不可用",
    "retryable": true,
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "数据库不可用",
    "tone": "warning"
  },
  "LC-PLATFORM-007": {
    "action": "平台日志存储目录不可写（错误详情已给出目录路径、运行用户与原因），请联系运维确认容器已挂载可写卷后重试。",
    "admin_detail": "检查 LOG_COLLECT_STORAGE_ROOT 是否指向已挂载卷、Pod fsGroup=1000 是否生效；在容器内用 `id` 与 `touch <dir>/.probe` 可直接复现权限。",
    "business_stage": "upload",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "平台日志存储目录不可写（错误详情已给出目录路径、运行用户与原因），请联系运维确认容器已挂载可写卷后重试。"
    ],
    "http_status": 503,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "日志存储目录不可写"
    ],
    "owner": "platform",
    "problem": "日志存储目录不可写",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S5",
    "title_zh": "日志存储目录不可写",
    "tone": "warning"
  },
  "LC-PLATFORM-008": {
    "action": "平台日志存储空间不足（错误详情已给出所需与可用空间），请清理平台日志存储或扩容后重试。",
    "admin_detail": "合并阶段需要与包体等量的临时空间（峰值约 2 倍包体）；检查 LOG_COLLECT_STORAGE_ROOT 所在卷剩余容量。",
    "business_stage": "upload",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "平台日志存储空间不足（错误详情已给出所需与可用空间），请清理平台日志存储或扩容后重试。"
    ],
    "http_status": 503,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "日志存储空间不足"
    ],
    "owner": "platform",
    "problem": "日志存储空间不足",
    "retryable": true,
    "scope": "cloud",
    "stage": "S5",
    "title_zh": "日志存储空间不足",
    "tone": "warning"
  },
  "LC-PLATFORM-009": {
    "action": "该任务正在上传或代传中，请等待当前进度结束后再点上传。",
    "admin_detail": "delivery_status 处于 pulling/uploading/relaying；长时间不动请查 bridge 交付作业日志与 relay_status。",
    "business_stage": "api",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "该任务正在上传或代传中，请等待当前进度结束后再点上传。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "任务正在交付中"
    ],
    "owner": "customer",
    "problem": "任务正在交付中",
    "retryable": true,
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "任务正在交付中",
    "tone": "error"
  },
  "LC-PLATFORM-010": {
    "action": "与终端 bridge 的连接已断开，节点操作未送达；请刷新页面确认节点在线后重试。",
    "admin_detail": "查 terminal_bridge 是否重启/OOM、WSS 心跳是否超时；未送达意味着节点侧没有留下任何任务，重试是安全的。",
    "business_stage": "api",
    "check": [
      "确认桌面端 bridge 是否仍在运行、页面是否重连。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "重连 bridge 后重试；该任务的操作未送达节点。"
    ],
    "http_status": 503,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "与 bridge 的通道断开"
    ],
    "owner": "platform",
    "problem": "与 bridge 的通道断开",
    "retryable": true,
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "与 terminal_bridge 的连接已断开",
    "tone": "warning"
  },
  "LC-PLATFORM-011": {
    "action": "这次失败没有记录到具体原因；请先点「刷新进度」重试一次，仍失败请把工单号反馈给平台侧。",
    "admin_detail": "失败落库时 error_message 无法匹配任何已知模式，平台按兜底码落库。该码数量上涨说明某个上游在失败时没带原因，需按 trace_id 回溯补码。",
    "business_stage": "api",
    "check": [
      "在任务详情查看失败信息与节点输出。",
      "记录工单号与失败时间，便于平台侧定位。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "先重试一次；反复出现请把工单号反馈给平台侧。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "失败原因未归因"
    ],
    "owner": "platform",
    "problem": "失败原因未归因",
    "retryable": "manual",
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "失败原因未归因",
    "tone": "warning"
  },
  "LC-PLATFORM-012": {
    "action": "平台这次没有把请求处理完；请稍后点「刷新进度」重试，反复失败请把工单号反馈给平台侧。",
    "admin_detail": "平台返回 5xx 且非存储/数据库专项码。查 case-service 日志中同一 trace_id 的堆栈；若集中在收尾接口，优先看并发与超时预算。",
    "business_stage": "api",
    "check": [
      "确认页面上的任务状态在重试后是否有变化。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "稍后点「刷新进度」重试；反复失败请把工单号反馈给平台侧。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "平台内部错误"
    ],
    "owner": "platform",
    "problem": "平台处理中断",
    "retryable": true,
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "平台处理中断",
    "tone": "warning"
  },
  "LC-PLATFORM-013": {
    "action": "采集已经结束，但这次上传没有真正开始；请点「上传到平台」重新上传，不需要重新采集。",
    "admin_detail": "采集终态后 delivery_status 长期停留在 queued，bridge 侧无对应作业。多为通道断开或节点侧任务已结束未回报；历史欠账由 061 清理脚本订正。",
    "business_stage": "api",
    "check": [
      "确认任务详情里显示采集已完成且有压缩包。"
    ],
    "component": "htp",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLATFORM 层原始输出）",
    "fix": [
      "点「上传到平台」重新上传，不需要重新采集。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "PLATFORM",
    "match_keywords": [
      "交付会话未被执行"
    ],
    "owner": "platform",
    "problem": "上传没有真正执行",
    "retryable": true,
    "scope": "cloud",
    "stage": "S8",
    "title_zh": "上传没有真正执行",
    "tone": "warning"
  },
  "LC-PLUGIN-001": {
    "action": "工单号只允许字母、数字、下划线与连字符（最长 32 位）。",
    "admin_detail": "插件会把 -s 拼进产物路径与 shell 命令，必须白名单。",
    "business_stage": "create",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "工单号只允许字母、数字、下划线与连字符（最长 32 位）。"
    ],
    "http_status": 400,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "工单号非法"
    ],
    "owner": "platform",
    "problem": "工单号非法",
    "retryable": false,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "工单号非法",
    "tone": "warning"
  },
  "LC-PLUGIN-002": {
    "action": "所选收集专项不受支持，请重新选择。",
    "admin_detail": "枚举：other/system/slowdisk/network/storage/vm_start/vm_suspend/host_offline/performance/core/asyscol。",
    "business_stage": "create",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "所选收集专项不受支持，请重新选择。"
    ],
    "http_status": 400,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "收集专项非法"
    ],
    "owner": "platform",
    "problem": "收集专项非法",
    "retryable": false,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "收集专项非法",
    "tone": "warning"
  },
  "LC-PLUGIN-003": {
    "action": "日期格式或范围不合法（最长 30 天，且不得晚于今天）。",
    "admin_detail": "acli -d 只支持天粒度，不支持小时/分钟。",
    "business_stage": "create",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "日期格式或范围不合法（最长 30 天，且不得晚于今天）。"
    ],
    "http_status": 400,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "收集日期非法"
    ],
    "owner": "platform",
    "problem": "收集日期非法",
    "retryable": false,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "收集日期非法",
    "tone": "warning"
  },
  "LC-PLUGIN-004": {
    "action": "目标主机列表包含非法 IP。",
    "admin_detail": "仅允许 all 或逗号分隔 IPv4。",
    "business_stage": "create",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "目标主机列表包含非法 IP。"
    ],
    "http_status": 400,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "目标主机非法"
    ],
    "owner": "platform",
    "problem": "目标主机非法",
    "retryable": false,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "目标主机非法",
    "tone": "warning"
  },
  "LC-PLUGIN-005": {
    "action": "额外路径必须是绝对路径，且不能包含 .. 或特殊字符。",
    "admin_detail": "插件把 -p 直接拼进 nohup 命令，属注入高危面。",
    "business_stage": "create",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "额外路径必须是绝对路径，且不能包含 .. 或特殊字符。"
    ],
    "http_status": 400,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "额外收集路径非法"
    ],
    "owner": "platform",
    "problem": "额外收集路径非法",
    "retryable": false,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "额外收集路径非法",
    "tone": "warning"
  },
  "LC-PLUGIN-006": {
    "action": "上传地址必须以 http:// 或 https:// 开头。",
    "admin_detail": "插件只认深信服日志服务器域名白名单，平台不能冒充。",
    "business_stage": "create",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "上传地址必须以 http:// 或 https:// 开头。"
    ],
    "http_status": 400,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "上传地址非法"
    ],
    "owner": "platform",
    "problem": "上传地址非法",
    "retryable": false,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "上传地址非法",
    "tone": "warning"
  },
  "LC-PLUGIN-007": {
    "action": "该工单已有一个进行中的日志收集任务，请等待完成或先取消。",
    "admin_detail": "并发采集会互相 kill 并覆盖产物目录，必须有唯一约束。",
    "business_stage": "create",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "该工单已有一个进行中的日志收集任务，请等待完成或先取消。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "已有进行中的任务"
    ],
    "owner": "platform",
    "problem": "已有进行中的任务",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "已有进行中的任务",
    "tone": "warning"
  },
  "LC-PLUGIN-008": {
    "action": "未找到对应的日志收集任务。",
    "admin_detail": "progress 只反映发起节点；路由到错误节点会误报不存在。",
    "business_stage": "progress",
    "check": [
      "核对任务 ID 是否属于本工单、是否已被取消/清理。",
      "确认查询的节点与创建任务的节点一致。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "重新创建任务；不要复用已结束的任务 ID。"
    ],
    "http_status": 404,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "任务不存在"
    ],
    "owner": "platform",
    "problem": "任务不存在",
    "retryable": false,
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "任务不存在或已完成",
    "tone": "warning"
  },
  "LC-PLUGIN-009": {
    "action": "进度信息格式有变化，已展示原始输出。",
    "admin_detail": "非失败：parse_ok=false 时前端展示 raw，不得据此判任务失败。",
    "business_stage": "progress",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "进度信息格式有变化，已展示原始输出。"
    ],
    "http_status": 200,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "进度解析降级"
    ],
    "owner": "product",
    "problem": "进度解析降级",
    "retryable": false,
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "进度解析降级",
    "tone": "error"
  },
  "LC-PLUGIN-010": {
    "action": "日志采集执行失败，请结合节点状态排查。",
    "admin_detail": "插件返回非零；常见于磁盘不足、目标节点离线、专项脚本异常；写入 progress.json/result 等被 EPERM 拒绝也归本码。",
    "business_stage": "collect",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "日志采集执行失败，请结合节点状态排查。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "日志采集失败"
    ],
    "owner": "customer",
    "problem": "日志采集失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "日志采集失败",
    "tone": "error"
  },
  "LC-PLUGIN-011": {
    "action": "取消采集失败，采集进程可能仍在运行。",
    "admin_detail": "插件在无进度文件时抛 IOError；需与平台状态对账。",
    "business_stage": "cancel",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "取消采集失败，采集进程可能仍在运行。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "取消任务失败"
    ],
    "owner": "customer",
    "problem": "取消任务失败",
    "retryable": true,
    "scope": "intranet",
    "stage": "S8",
    "title_zh": "取消任务失败",
    "tone": "error"
  },
  "LC-PLUGIN-012": {
    "action": "部分主机采集失败，日志包可能不完整。",
    "admin_detail": "根据 detail.hosts 定位失败节点；离线节点会被标记 host offline。",
    "business_stage": "collect",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "部分主机采集失败，日志包可能不完整。"
    ],
    "http_status": 200,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "部分主机采集失败"
    ],
    "owner": "customer",
    "problem": "部分主机采集失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "部分主机采集失败",
    "tone": "error"
  },
  "LC-PLUGIN-013": {
    "action": "不支持的操作类型。",
    "admin_detail": "log_action 仅支持 probe / create / progress / cancel。",
    "business_stage": "create",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "不支持的操作类型。"
    ],
    "http_status": 400,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "非法操作类型"
    ],
    "owner": "platform",
    "problem": "非法操作类型",
    "retryable": false,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "非法操作类型",
    "tone": "warning"
  },
  "LC-PLUGIN-014": {
    "action": "日志收集任务 ID 缺失，无法确定场景清单备份归属。",
    "admin_detail": "create 消息必须携带平台任务 ID（exec_id），需匹配正则 ^[A-Za-z0-9._-]{1,64}$；核对前端 create 载荷与建任务响应。",
    "business_stage": "create",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "日志收集任务 ID 缺失，无法确定场景清单备份归属。"
    ],
    "http_status": 400,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "任务 ID 缺失或非法"
    ],
    "owner": "platform",
    "problem": "任务 ID 缺失或非法",
    "retryable": false,
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "任务 ID 缺失或非法",
    "tone": "warning"
  },
  "LC-PLUGIN-015": {
    "action": "任务已下发，但节点上始终没有建立采集任务；可能是节点采集脚本 sfd_main.py 启动后静默退出（未写出日志/进度），也可能是节点 acli 版本与所选专项不匹配。",
    "admin_detail": "先排查节点采集脚本 sfd_main.py 静默退出（如 ssh localhost:25022 Connection refused、/cfs_ro/.members 不存在、collection_log.log 为 0 字节），再核对节点 acli 版本与所选专项（完整节点输出见任务详情 create_output）。不要按任务 ID 不存在处理。",
    "business_stage": "progress",
    "check": [
      "检查节点 /sf/log/today/acli/plugins/log_collect/collection_log.log 是否为 0 字节，以及 log_collect.log 是否有 localhost:25022 Connection refused 或 /cfs_ro/.members 缺失。",
      "核对节点 acli 版本与所选专项是否匹配，并在任务详情展开节点返回的完整输出。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "若专项齐全且 collection_log.log 为空，登录节点前台执行 sfd_main.py 获取 traceback 并修复节点环境异常。",
      "若存在版本能力差异，换用节点内置专项做 A/B 对照后重试。这是下发未生效，不是任务被删除。"
    ],
    "http_status": 200,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "下发后节点未建立采集任务"
    ],
    "owner": "customer",
    "problem": "下发后节点未建立采集任务",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S4",
    "title_zh": "下发后节点未建立采集任务",
    "tone": "error"
  },
  "LC-PLUGIN-016": {
    "action": "acli 明确拒绝：内置清单里没有该专项。通常是节点 acli 版本低于平台场景配置，不是场景名写错。",
    "admin_detail": "acli help 未列出该专项，属于版本能力差异。若 help 有该专项但节点 spc 目录缺原件，应出 LC-INSTALL-010，不要按本码处理。",
    "business_stage": "create",
    "check": [
      "在节点执行 acli log_collect help，确认输出的专项清单里是否有该专项。",
      "核对节点 acli 版本与平台场景配置要求的版本。"
    ],
    "component": "acli",
    "evidence": "detail.spc_hosts / bridge_execution_logs（PLUGIN 层原始输出）",
    "fix": [
      "升级节点 acli 到支持该专项的版本后重试。",
      "或改用节点已支持的专项重新收集；重装同版本 acli 不会补出该专项。"
    ],
    "http_status": 422,
    "kind": "runtime",
    "layer": "PLUGIN",
    "match_keywords": [
      "节点上没有所选专项"
    ],
    "owner": "customer",
    "problem": "节点 acli 内置清单里没有所选专项",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "节点 acli 不支持所选专项",
    "tone": "error"
  },
  "LC-SCRIPT-001": {
    "action": "平台要把收集脚本写到节点，但该目录不存在且无法创建（通常是日志收集插件未安装或被清理）。",
    "admin_detail": "在报错 IP 上确认插件脚本目录（与场景清单目录同级）是否存在；error_detail 带实际探测输出。",
    "business_stage": "create",
    "check": [
      "登录提示里的节点，确认日志收集插件的脚本目录存在。",
      "确认该目录对当前 SSH 账号可写。"
    ],
    "component": "hci",
    "evidence": "bridge_execution_logs（SCRIPT 层原始输出）",
    "fix": [
      "重新安装日志收集插件后重试。",
      "若目录被人为清理，先还原目录结构再重试。"
    ],
    "http_status": 422,
    "kind": "runtime",
    "layer": "SCRIPT",
    "match_keywords": [
      "脚本目录不存在"
    ],
    "owner": "customer",
    "problem": "脚本目录不存在",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "脚本目录不存在",
    "tone": "error"
  },
  "LC-SCRIPT-002": {
    "action": "写入前需要先把节点上的同名脚本备份为还原源，备份或保真校验失败。",
    "admin_detail": "检查节点磁盘空间与目录权限；确认备份文件 <script>.platform.<task_id>.bak 是否可写。",
    "business_stage": "create",
    "check": [
      "确认节点磁盘剩余空间充足。",
      "确认脚本目录对当前 SSH 账号可写。"
    ],
    "component": "hci",
    "evidence": "bridge_execution_logs（SCRIPT 层原始输出）",
    "fix": [
      "清理节点磁盘后重试。",
      "仍失败时按任务详情里的备份路径人工核对目录权限。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "SCRIPT",
    "match_keywords": [
      "脚本备份失败"
    ],
    "owner": "customer",
    "problem": "脚本备份失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "脚本备份失败",
    "tone": "error"
  },
  "LC-SCRIPT-003": {
    "action": "分块写入或落盘校验未通过，节点上的原脚本已回滚，不会留下半截脚本。",
    "admin_detail": "查看任务详情里的节点输出；确认磁盘空间与 sha256sum/wc 等基础工具可用后重试。",
    "business_stage": "create",
    "check": [
      "查看任务详情里该节点的输出，确认失败发生在写入还是校验阶段。",
      "确认磁盘空间与 sha256sum/wc 等基础工具可用。"
    ],
    "component": "hci",
    "evidence": "bridge_execution_logs（SCRIPT 层原始输出）",
    "fix": [
      "补齐磁盘空间或基础工具后重试。",
      "重试仍失败时换节点验证是否为单机问题。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "SCRIPT",
    "match_keywords": [
      "脚本写入失败"
    ],
    "owner": "customer",
    "problem": "脚本写入失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "脚本写入失败",
    "tone": "error"
  },
  "LC-SCRIPT-004": {
    "action": "采集结束后未能把节点脚本恢复成插件原件，节点可能残留平台脚本。",
    "admin_detail": "按任务详情里的备份路径人工恢复；确认节点在线且目录可写。残留平台脚本会影响后续采集行为。",
    "business_stage": "create",
    "check": [
      "确认节点在线且脚本目录可写。",
      "确认备份文件仍在节点上。"
    ],
    "component": "hci",
    "evidence": "bridge_execution_logs（SCRIPT 层还原记录）、script_restore_status",
    "fix": [
      "按任务详情里的备份路径人工恢复。",
      "恢复后重新触发一次采集以校验脚本已回到原件。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "SCRIPT",
    "match_keywords": [
      "脚本还原失败"
    ],
    "owner": "customer",
    "problem": "脚本还原失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "脚本还原失败",
    "tone": "error"
  },
  "LC-SCRIPT-005": {
    "action": "多台目标节点写入脚本失败且原因不同，逐台原因见任务详情。",
    "admin_detail": "按脚本主机明细逐台排查 SSH 连通性、目录权限与磁盘空间。",
    "business_stage": "create",
    "check": [
      "在任务详情里逐台查看失败节点与原因。",
      "对比成功与失败节点的账号权限、磁盘空间与 SSH 连通性。"
    ],
    "component": "hci",
    "evidence": "bridge_execution_logs（SCRIPT 层逐台输出）、script_hosts",
    "fix": [
      "按逐台原因分别处理后重试。",
      "无法修复的节点先移出目标列表再下发。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "SCRIPT",
    "match_keywords": [
      "多台节点脚本写入失败"
    ],
    "owner": "customer",
    "problem": "多台节点脚本写入失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "多台节点脚本写入失败",
    "tone": "error"
  },
  "LC-SCRIPT-006": {
    "action": "同名脚本在平台上只有部分架构的版本，本次目标节点里存在没有对应变体的架构，无法选择要下发的文件。",
    "admin_detail": "平台脚本库按 (code, arch) 存变体；缺失架构时桥拒绝下发而不是退回其它架构（错架构二进制在节点上只会得到 exec format error）。补传对应架构变体即可。",
    "business_stage": "create",
    "check": [
      "在任务详情里查看失败节点与其架构（x86_64 / aarch64）。",
      "在管理端收集脚本库里确认该脚本已上传这些架构的变体。"
    ],
    "component": "hci",
    "evidence": "bridge_execution_logs（log_collect.script_arch_unresolved）、script_hosts",
    "fix": [
      "为该架构补传一份同名脚本变体后重新发起采集。",
      "确实不需要该架构节点时，先把它们移出目标列表再下发。"
    ],
    "http_status": 422,
    "kind": "runtime",
    "layer": "SCRIPT",
    "match_keywords": [
      "脚本缺少该架构变体",
      "缺少架构变体"
    ],
    "owner": "customer",
    "problem": "脚本缺少目标节点架构对应的变体",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "脚本缺少该架构变体",
    "tone": "error"
  },
  "LC-SPC-001": {
    "action": "目标节点上找不到平台场景清单目录。节点可能未安装对应平台版本，或目录被移动/清理。",
    "admin_detail": "在报错 IP 上确认平台场景清单目录存在且只有一份；error_detail 带实际探测输出。确认节点版本与平台匹配后重试。",
    "business_stage": "create",
    "check": [
      "按提示里的节点 IP 登录节点，确认平台场景清单目录存在且只有一份。",
      "核对节点平台版本与发起侧是否一致。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "补齐/恢复场景清单目录后重新下发。",
      "若目录被移动，先还原再重试；不要用新建空目录代替。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "场景清单目录缺失"
    ],
    "owner": "customer",
    "problem": "场景清单目录缺失",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "场景清单目录缺失",
    "tone": "error"
  },
  "LC-SPC-002": {
    "action": "目标节点上存在多份平台场景清单目录，无法判断应该写入哪一份。",
    "admin_detail": "在报错 IP 上合并或清理多余目录，只保留一份后重试；error_detail 会给出候选目录。",
    "business_stage": "create",
    "check": [
      "按提示 IP 检查节点上是否同时存在多份场景清单目录。",
      "任务详情里的 error_detail 会给出候选目录。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "合并或清理多余目录，只保留一份后重试。",
      "无法判断哪份有效时联系运维确认，避免写错清单。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "场景清单目录不唯一"
    ],
    "owner": "customer",
    "problem": "场景清单目录不唯一",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "场景清单目录不唯一",
    "tone": "error"
  },
  "LC-SPC-003": {
    "action": "写入前无法备份原有场景清单，通常是目录不可写、磁盘空间不足或权限不足。",
    "admin_detail": "在报错 IP 上检查目标目录可写与磁盘余量；error_detail 带备份命令输出。修复后重试。",
    "business_stage": "create",
    "check": [
      "确认场景清单目录可写、磁盘余量充足。",
      "查看任务详情 error_detail 中的备份命令输出。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "释放磁盘空间或修复目录权限后重试。",
      "只读文件系统需先恢复可写，重试不会自动变好。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "场景清单备份失败"
    ],
    "owner": "customer",
    "problem": "场景清单备份失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "场景清单备份失败",
    "tone": "error"
  },
  "LC-SPC-004": {
    "action": "场景清单写入后回读校验不一致，可能是磁盘只读、空间不足或并发改写。",
    "admin_detail": "检查节点磁盘与文件系统状态，确认没有其它进程同时修改场景清单；error_detail 带校验命令输出。",
    "business_stage": "create",
    "check": [
      "确认节点磁盘未满、文件系统可写。",
      "确认没有其它任务或人工操作同时修改场景清单。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "排除磁盘/并发问题后重试。",
      "重复失败时保留 error_detail，提交支持定位。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "场景清单写入或校验失败"
    ],
    "owner": "customer",
    "problem": "场景清单写入或校验失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "场景清单写入或校验失败",
    "tone": "error"
  },
  "LC-SPC-005": {
    "action": "写入未通过后回滚也失败，节点上可能残留平台清单，重试前必须先人工核对。",
    "admin_detail": "按 detail.spc_hosts 的 IP 与备份信息核对残留；确认清理/还原后再重试，避免带残留清单采集。",
    "business_stage": "create",
    "check": [
      "按提示 IP 核对节点上是否残留平台场景清单。",
      "确认原清单备份是否仍可还原。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "先人工还原/清理残留清单，再重新下发。",
      "未核对前不要反复重试，避免带残留清单采集。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "场景清单回滚失败"
    ],
    "owner": "customer",
    "problem": "场景清单回滚失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "场景清单回滚失败",
    "tone": "error"
  },
  "LC-SPC-006": {
    "action": "从发起节点 SSH 到目标节点失败：连接被拒、路由不可达或主机密钥变化。",
    "admin_detail": "在发起节点用同一账号执行 ssh <目标IP> 复现；检查防火墙、节点状态与 known_hosts。error_detail 带原始错误。",
    "business_stage": "create",
    "check": [
      "在发起节点用同一账号执行 ssh <目标IP>，确认能否建立连接。",
      "检查节点是否在线、防火墙与 known_hosts 主机密钥是否变化。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "恢复节点网络/主机密钥后重试。",
      "主机密钥变化需人工确认后再更新，不能盲目跳过校验。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "目标节点 SSH 连接失败"
    ],
    "owner": "customer",
    "problem": "目标节点 SSH 连接失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "目标节点 SSH 连接失败",
    "tone": "error"
  },
  "LC-SPC-007": {
    "action": "SSH 认证失败：免密未配置、密钥变更或账号不一致。",
    "admin_detail": "确认发起节点到目标节点同账号免密登录可用（ssh -o BatchMode=yes <IP> true）；修复后重试。",
    "business_stage": "create",
    "check": [
      "确认发起节点到目标节点使用同一账号免密登录可用。",
      "核对近期是否更换过密钥或账号。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "重新配置免密登录后重试。",
      "认证问题与采集参数无关，改专项配置不会恢复。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "目标节点 SSH 认证失败"
    ],
    "owner": "customer",
    "problem": "目标节点 SSH 认证失败",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "目标节点 SSH 认证失败",
    "tone": "error"
  },
  "LC-SPC-008": {
    "action": "目标节点命令超过超时时间未返回，通常是节点负载高或磁盘 IO 卡住。",
    "admin_detail": "检查目标节点负载与磁盘 IO，恢复后重试；持续超时需按节点异常处理。",
    "business_stage": "create",
    "check": [
      "检查目标节点负载与磁盘 IO 是否异常。",
      "确认节点没有卡在其它重操作上。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "负载恢复后重试。",
      "持续超时按节点异常处理，不要连续重试加重负载。"
    ],
    "http_status": 504,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "目标节点命令执行超时"
    ],
    "owner": "customer",
    "problem": "目标节点命令执行超时",
    "retryable": "true",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "目标节点命令执行超时",
    "tone": "error"
  },
  "LC-SPC-009": {
    "action": "场景清单目录存在，但所选槽位的清单文件缺失或命名异常。",
    "admin_detail": "在目标节点确认对应槽位清单文件存在；核对平台场景配置与节点版本是否匹配。",
    "business_stage": "create",
    "check": [
      "确认所选槽位对应的清单文件存在且命名正确。",
      "核对平台场景配置与节点版本是否匹配。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "补齐槽位清单文件或修正场景配置后重试。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "场景清单文件缺失"
    ],
    "owner": "customer",
    "problem": "场景清单文件缺失",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "场景清单文件缺失",
    "tone": "error"
  },
  "LC-SPC-010": {
    "action": "逐台原因见任务详情，先按具体原因处理后再重新下发。",
    "admin_detail": "按 detail.spc_hosts[].error_code 与 error_detail 逐台处置；先修 SSH/认证类，再处理目录与写入类。",
    "business_stage": "create",
    "check": [
      "任务详情 detail.spc_hosts 里逐台查看 error_code 与 error_detail。",
      "先区分 SSH/认证类与目录/写入类。"
    ],
    "component": "hci",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "按逐台原因分别修复后再重新下发。",
      "不要只按聚合码排查，每台原因可能不同。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "场景清单写入未通过",
      "场景未能写入全部目标节点"
    ],
    "owner": "customer",
    "problem": "场景清单写入未通过",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "场景清单写入未通过",
    "tone": "error"
  },
  "LC-SPC-011": {
    "action": "该节点已有另一次场景写入在进行，稍后重试即可，无需人工干预。",
    "admin_detail": "桥侧按主机键串行化场景写入（B3 互斥），后到任务在该节点被拒绝；等待先到的写入/还原完成即可重试，责任在桥侧编排而非客户环境。",
    "business_stage": "create",
    "check": [
      "任务详情 detail.spc_hosts 里确认该节点 error_code 为 LC-SPC-011。",
      "核对该节点是否有并发的自定义场景采集任务。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / bridge_execution_logs（SPC 层原始输出）",
    "fix": [
      "等待进行中的写入完成后重新下发。",
      "不要并发下发写同一节点的自定义场景任务。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "目标节点场景写入进行中"
    ],
    "owner": "platform",
    "problem": "目标节点场景写入进行中",
    "retryable": "true",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "目标节点场景写入进行中",
    "tone": "warning"
  },
  "LC-SPC-012": {
    "action": "请手动填写具体节点 IP 后重试；选择「全部节点」会因同一原因继续失败。",
    "admin_detail": "create 阶段解析 ips=all 时 SpcNodeList 返回空（桥侧 error_type=spc_hosts_unknown）。细分原因见 probe 快照 hosts_error：acli 输出校验失败（如 alert 字段 integer 与 schema 的 [string,null] 不符）会把整批节点判废，此时集群并非没有节点。与 LC-PLATFORM-011 的区别：后者是文案匹配不到任何规则的兜底码；本码是已定位到「节点清单获取失败」的精确原因。",
    "business_stage": "create",
    "check": [
      "在发起节点执行 acli 的 node list 子命令，确认是否返回节点；留意是否出现 HTTP 400（读取配置失败）、HTTP 408 请求超时，或 Invalid option / 输出校验失败。",
      "查 bridge_execution_logs 的 log_collect.spc_hosts_detail / log_collect.probe.hosts_error：spc_hosts_invalid_output=输出被校验拒绝，spc_hosts_empty_output=命令成功但无节点，spc_hosts_command_failed=命令失败或超时。"
    ],
    "component": "bridge",
    "evidence": "bridge_execution_logs 的 log_collect.config_rejected（error_type=spc_hosts_unknown）、log_collect.probe.hosts_count 与 hosts_error",
    "fix": [
      "改为手动填写目标节点 IP 后重新下发采集（现场已验证可用）。",
      "输出被校验拒绝时按 acli 字段类型容错缺陷上报，不要按客户集群无节点处理。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "SPC",
    "match_keywords": [
      "节点清单为空",
      "节点清单获取失败"
    ],
    "owner": "platform",
    "problem": "无法把「全部节点」展开为具体 IP：acli 节点枚举输出被校验拒绝、命令无输出，或集群未返回任何节点。",
    "retryable": "manual",
    "scope": "intranet",
    "stage": "S3",
    "title_zh": "节点清单获取失败",
    "tone": "error"
  },
  "LC-TRANSFER-001": {
    "action": "请先看任务详情的采集过程日志确认打包结果，再重新收集一次",
    "admin_detail": "产物不存在有两种来源，处置相同（重采）但死因不同：① 打包阶段写盘失败——collection_log.log 有 `use zip compress dir ... code: 14/15/18` 且 chmod 报 cannot access，对应 detail.collect_alerts 的 LC-COLLECT-003；② 包曾被清理或从未落盘。注意插件完成信号早于打包/上传，`cluster task collect success!` 不代表有产物（2026-12-03 Q2026120301306）。",
    "business_stage": "package",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。",
      "若「采集告警」显示「压缩包未能生成」，说明是打包阶段写盘失败。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / detail.collect_alerts / bridge_execution_logs（TRANSFER 层原始输出）",
    "fix": [
      "先看任务详情里的采集过程日志确认打包是否失败，再重新收集一次。",
      "若反复出现，请把工单号与错误码反馈给技术支持。"
    ],
    "http_status": 404,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "压缩包不存在"
    ],
    "owner": "customer",
    "problem": "节点上没有可交付的压缩包",
    "retryable": "manual",
    "scope": "local",
    "stage": "S4",
    "title_zh": "压缩包不存在",
    "tone": "error"
  },
  "LC-TRANSFER-002": {
    "action": "文件传输校验失败，请重试。",
    "admin_detail": "比对 size 与 sha256；不一致时删除半成品，禁止继续使用。",
    "business_stage": "upload",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / bridge_execution_logs（TRANSFER 层原始输出）",
    "fix": [
      "文件传输校验失败，请重试。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "制品校验和不一致"
    ],
    "owner": "platform",
    "problem": "制品校验和不一致",
    "retryable": true,
    "scope": "local",
    "stage": "S5",
    "title_zh": "制品校验和不一致",
    "tone": "warning"
  },
  "LC-TRANSFER-003": {
    "action": "日志包上传中断，可重试续传。",
    "admin_detail": "记录已传 offset 与块数，支持断点续传。",
    "business_stage": "upload",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / bridge_execution_logs（TRANSFER 层原始输出）",
    "fix": [
      "日志包上传中断，可重试续传。"
    ],
    "http_status": 502,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "分块上传失败"
    ],
    "owner": "customer",
    "problem": "分块上传失败",
    "retryable": true,
    "scope": "local",
    "stage": "S5",
    "title_zh": "分块上传失败",
    "tone": "error"
  },
  "LC-TRANSFER-004": {
    "action": "续传状态异常，请重新上传。",
    "admin_detail": "upload_id 过期或 offset 不连续。",
    "business_stage": "upload",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / bridge_execution_logs（TRANSFER 层原始输出）",
    "fix": [
      "续传状态异常，请重新上传。"
    ],
    "http_status": 500,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "断点续传失败"
    ],
    "owner": "platform",
    "problem": "断点续传失败",
    "retryable": "manual",
    "scope": "local",
    "stage": "S5",
    "title_zh": "断点续传失败",
    "tone": "warning"
  },
  "LC-TRANSFER-005": {
    "action": "日志包超过平台上限，请联系技术支持。",
    "admin_detail": "分块上传需放宽单请求体积，避免 413。",
    "business_stage": "upload",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / bridge_execution_logs（TRANSFER 层原始输出）",
    "fix": [
      "日志包超过平台上限，请联系技术支持。"
    ],
    "http_status": 413,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "超出大小限制"
    ],
    "owner": "platform",
    "problem": "超出大小限制",
    "retryable": false,
    "scope": "local",
    "stage": "S5",
    "title_zh": "超出大小限制",
    "tone": "warning"
  },
  "LC-TRANSFER-006": {
    "action": "节点暂时无法执行文件探测命令，无法确认日志包是否还在；请稍后重试。",
    "admin_detail": "aSV 受限 shell 可能没有 stat（exit 127），必须走 ls -l 兜底；各级 exit/stderr 写入 archive_probe_diag。",
    "business_stage": "package",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / bridge_execution_logs（TRANSFER 层原始输出）",
    "fix": [
      "节点暂时无法执行文件探测命令，无法确认日志包是否还在；请稍后重试。"
    ],
    "http_status": 503,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "压缩包状态无法确认"
    ],
    "owner": "customer",
    "problem": "压缩包状态无法确认",
    "retryable": true,
    "scope": "local",
    "stage": "S4",
    "title_zh": "压缩包状态无法确认",
    "tone": "error"
  },
  "LC-TRANSFER-007": {
    "action": "节点报告已直传成功，但日志服务器上没有找到一致的归档件；请重新采集一次，或改用「上传到平台」走中转。",
    "admin_detail": "比对 5888 GET /archive_status 的 found/size/mtime 与节点报告的 archive_size；P1 成功后插件会自动删包，核验不通过时节点已无源包，无法补交付。",
    "business_stage": "upload",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / bridge_execution_logs（TRANSFER 层原始输出）",
    "fix": [
      "节点报告已直传成功，但日志服务器上没有找到一致的归档件；请重新采集一次，或改用「上传到平台」走中转。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "直传归档核验未通过"
    ],
    "owner": "customer",
    "problem": "直传归档核验未通过",
    "retryable": false,
    "scope": "local",
    "stage": "S5",
    "title_zh": "直传归档核验未通过",
    "tone": "error"
  },
  "LC-TRANSFER-008": {
    "action": "日志包需要先落到本机临时目录再上传，当前可用空间不足（即使节点侧采集已完成，本地副本也尚未写入）；请清理临时文件后点「上传到平台」重试，无需重新采集。",
    "admin_detail": "P2 中转副本默认位于 %TEMP%/hci-log-collect（Windows: C:\\Users\\<user>\\AppData\\Local\\Temp\\hci-log-collect）。清理历史 zip 后重试；bridge 侧 delivery.job_finished 会带 need/free/path。",
    "business_stage": "package",
    "check": [
      "确认本机磁盘剩余空间与临时目录占用。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / bridge_execution_logs（TRANSFER 层原始输出）",
    "fix": [
      "清理本机临时目录里的历史日志包后重试，无需重新采集。"
    ],
    "http_status": 507,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "客户机磁盘空间不足"
    ],
    "owner": "customer",
    "problem": "本机磁盘空间不足",
    "retryable": "manual",
    "scope": "local",
    "stage": "S4",
    "title_zh": "本机磁盘空间不足",
    "tone": "error"
  },
  "LC-TRANSFER-009": {
    "action": "本机上还有其它上传任务未完成，临时空间不足以同时容纳本次交付；请等待其它任务完成后再重试，无需重新采集。",
    "admin_detail": "并发准入：同目录进行中作业未落地字节之和 + 本次需求 > 可用空间。可调低 HCI_BRIDGE_DELIVERY_CONCURRENCY 或清理 %TEMP%/hci-log-collect；delivery.disk_precheck 事件带 reserved_bytes。",
    "business_stage": "package",
    "check": [
      "确认本机是否有其它日志包正在上传。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / bridge_execution_logs（TRANSFER 层原始输出）",
    "fix": [
      "等其它任务上传完成后再点「上传到平台」，无需重新采集。"
    ],
    "http_status": 507,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "客户机交付并发容量不足"
    ],
    "owner": "customer",
    "problem": "本机同时上传的任务过多",
    "retryable": "manual",
    "scope": "local",
    "stage": "S4",
    "title_zh": "本机同时上传的任务过多",
    "tone": "error"
  },
  "LC-TRANSFER-010": {
    "action": "节点上的压缩包还没写完（采集已到 100%，但 zip 仍在收尾或被重新生成）。此时建立的上传会话按旧大小校验，继续传每片都会失败；请等包大小不再变化后再点「上传到平台」，要最新内容请重新采集。",
    "admin_detail": "bridge 侧 delivery.* 事件可查：waitArchiveSettled 超时、pull 期间大小变化（拉取前/当前字节数）、sourceSizeGuard 命中。排查节点 zip 是否仍被 acli 写入，或是否被重复采集覆盖；确认包稳定后重开上传会话（新会话=新基线）。",
    "business_stage": "package",
    "check": [
      "按页面提示里的节点 IP 与错误码，在任务详情中核对原始输出。"
    ],
    "component": "bridge",
    "evidence": "detail.spc_hosts / bridge_execution_logs（TRANSFER 层原始输出）",
    "fix": [
      "节点上的压缩包还没写完（采集已到 100%，但 zip 仍在收尾或被重新生成）。此时建立的上传会话按旧大小校验，继续传每片都会失败；请等包大小不再变化后再点「上传到平台」，要最新内容请重新采集。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "源包仍在写入"
    ],
    "owner": "customer",
    "problem": "源包仍在写入",
    "retryable": "manual",
    "scope": "local",
    "stage": "S4",
    "title_zh": "源包仍在写入",
    "tone": "error"
  },
  "LC-TRANSFER-011": {
    "action": "请先确认节点时间是否准确；如需交付已采集完成的包，请使用「上传到平台」补交付；需要本轮最新内容请重新采集。",
    "admin_detail": "bridge 侧 delivery.archive_age_probe 给出 node_now/mtime/mtime_on_bridge/job_started_at/age_sec/threshold_sec/clock_offset_sec/verdict；只有节点内年龄超过 30 分钟且校正后仍早于作业创建时间 5 分钟以上才判旧包。不要按磁盘空间不足处置，无需清理 /sf/data/local。",
    "business_stage": "package",
    "check": [
      "核对任务详情中的节点时间与包生成时间，确认节点时间是否准确。"
    ],
    "component": "bridge",
    "evidence": "bridge_execution_logs（delivery.archive_age_probe / delivery.job_finished）",
    "fix": [
      "若节点时间不准，先校准节点时间；然后重新采集本轮内容；如需交付已采集完成的包，请使用「上传到平台」补交付。"
    ],
    "http_status": 409,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "按节点本地时间",
      "超过允许的交付时效",
      "早于本次采集开始"
    ],
    "owner": "customer",
    "problem": "按节点本地时间，压缩包生成于较早时刻；校正节点时钟偏差后仍早于本次交付作业创建时间",
    "retryable": "manual",
    "scope": "local",
    "stage": "S4",
    "title_zh": "节点产物超出交付时效",
    "tone": "error"
  },
  "LC-TRANSFER-012": {
    "action": "这次采集产出的压缩包里没有日志条目（空包或只含配置元数据）；请核对采集时间范围与场景后重新收集。",
    "admin_detail": "平台 derive_manifest_quality 判 empty_archive/metadata_only：entry_count<=0，或 entry_total_bytes 极小且条目数<=2。只读 zip 中央目录，不解压、不校验收密条目。",
    "business_stage": "package",
    "check": [
      "确认所选时间范围内节点确实产生了日志。",
      "确认所选场景包含需要排查的专项日志。"
    ],
    "component": "bridge",
    "evidence": "detail.artifact_manifest.entry_count / entry_total_bytes、artifact_evidence",
    "fix": [
      "放宽时间范围或改选包含对应日志的场景后重新收集。"
    ],
    "http_status": 200,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "采集包内没有有效日志",
      "包内没有日志内容",
      "空壳包"
    ],
    "owner": "customer",
    "problem": "采集包内没有有效日志",
    "retryable": "manual",
    "scope": "local",
    "stage": "S6",
    "title_zh": "采集包内没有有效日志",
    "tone": "error"
  },
  "LC-TRANSFER-013": {
    "action": "这次采集产出的压缩包体积明显小于有效阈值，多半只打进了配置或空目录；请核对时间范围与场景后重新收集。",
    "admin_detail": "平台 derive_manifest_quality 判 too_small/content_too_small/entry_count_low：archive_size 或 entry_total_bytes 低于 thresholds.min_archive_bytes，或条目数 <3。",
    "business_stage": "package",
    "check": [
      "确认所选时间范围内节点确实产生了日志。",
      "在任务详情查看产物大小与包内容探测结论。"
    ],
    "component": "bridge",
    "evidence": "archive_size、detail.artifact_manifest.entry_count / entry_total_bytes",
    "fix": [
      "放宽时间范围或改选包含对应日志的场景后重新收集。"
    ],
    "http_status": 200,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "采集包体积异常偏小",
      "压缩包体积异常偏小",
      "内容偏少"
    ],
    "owner": "customer",
    "problem": "采集包体积异常偏小",
    "retryable": "manual",
    "scope": "local",
    "stage": "S6",
    "title_zh": "采集包体积异常偏小",
    "tone": "warning"
  },
  "LC-TRANSFER-014": {
    "action": "平台读不出这次压缩包的目录信息，无法判断包里到底有没有日志；请重新收集一次，连续出现请反馈工单号。",
    "admin_detail": "bridge 上报 readable=false（zip 中央目录不可解析，或包尾为空/体积未知）。平台据此判 invalid/unreadable，不做解压校验，避免加密包被误判损坏。",
    "business_stage": "package",
    "check": [
      "确认压缩包是否被中途清理或覆盖。",
      "在任务详情查看产物大小与探测时间。"
    ],
    "component": "bridge",
    "evidence": "detail.artifact_manifest.readable、artifact_evidence.reason",
    "fix": [
      "重新收集一次；连续失败请把工单号反馈给平台侧。"
    ],
    "http_status": 200,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "采集包内容无法读取",
      "包内容无法读取"
    ],
    "owner": "customer",
    "problem": "采集包内容无法读取",
    "retryable": "manual",
    "scope": "local",
    "stage": "S6",
    "title_zh": "采集包内容无法读取",
    "tone": "error"
  },
  "LC-TRANSFER-015": {
    "action": "节点 SSH 会话已被系统登出，bridge 会尝试自动重连；若持续失败请重新连接 SSH 后重试。",
    "admin_detail": "交付域获取会话时命中了已关闭的僵尸会话，或连续命令 no-session。检查节点 TMOUT 与 only_session_for_case 兜底是否落到另一节点。",
    "business_stage": "upload",
    "check": [
      "确认页面底部 SSH 连接状态。",
      "确认节点未被重启、空闲策略未提前登出。"
    ],
    "component": "bridge",
    "evidence": "bridge_execution_logs 的 delivery.node_unreachable / session.destroyed",
    "fix": [
      "重新连接 SSH 后重试；已采集的包与已传分片均保留，不需要重新采集。"
    ],
    "http_status": 503,
    "kind": "runtime",
    "layer": "TRANSFER",
    "match_keywords": [
      "no-session",
      "节点命令连续",
      "会话可能已被节点空闲登出"
    ],
    "owner": "customer",
    "problem": "交付作业连续拿不到可用的 SSH 会话",
    "retryable": true,
    "scope": "local",
    "stage": "S4",
    "title_zh": "交付会话已失效",
    "tone": "warning"
  }
} as const

export const FAULT_MATCHERS = [
  {
    "code": "LC-HTP-004",
    "keywords": [
      "pentest-cleanup",
      "test_cleanup",
      "ssrf_test_cleanup",
      "ssrf_probe_cleanup"
    ]
  },
  {
    "code": "LC-BRIDGE-002",
    "keywords": [
      "x509",
      "certificate signed by unknown authority",
      "证书不受信",
      "tls: failed to verify certificate"
    ]
  },
  {
    "code": "LC-ACLI-001",
    "keywords": [
      "未知的命令或者命名空间",
      "unknown command",
      "log collect create",
      "log_collect create"
    ]
  },
  {
    "code": "LC-5888-001",
    "keywords": [
      "上传票据校验失败",
      "票据校验失败",
      "鉴权失败",
      "[P1] 票据",
      "401 unauthorized"
    ]
  },
  {
    "code": "LC-ACLI-002",
    "keywords": [
      "acli版本过低",
      "version_outdated",
      "缺少日志收集插件",
      "acli 安装重试失败",
      "acli 重试失败",
      "acli安装失败"
    ]
  },
  {
    "code": "LC-ACLI-003",
    "keywords": [
      "parse_ok=false",
      "采集进度无法解析",
      "进度解析失败"
    ]
  },
  {
    "code": "LC-ACLI-004",
    "keywords": [
      "压缩包体积异常偏小",
      "metadata_only",
      "包内没有日志内容",
      "空壳包"
    ]
  },
  {
    "code": "LC-ACLI-005",
    "keywords": [
      "节点直传日志服务器失败",
      "日志服务器上传失败",
      "直传日志服务器失败"
    ]
  },
  {
    "code": "LC-HCI-001",
    "keywords": [
      "SSH连接失败",
      "ssh: connect",
      "connection refused",
      "无法连接SSH",
      "ssh_exchange_identification"
    ]
  },
  {
    "code": "LC-HCI-002",
    "keywords": [
      "磁盘空间不足",
      "no space left",
      "DiskPressure",
      "磁盘压力"
    ]
  },
  {
    "code": "LC-HCI-003",
    "keywords": [
      "auto-logout",
      "会话已断开",
      "SSH 会话已断开",
      "TMOUT"
    ]
  },
  {
    "code": "LC-BRIDGE-001",
    "keywords": [
      "无法连接本地服务",
      "BRIDGE_CHANNEL_LOST",
      "连接 terminal_bridge 超时",
      "本地桥接端未启动",
      "websocket connection",
      "WebSocket 连接失败",
      "无法连接桥接端"
    ]
  },
  {
    "code": "LC-BRIDGE-003",
    "keywords": [
      "桥接端版本较旧",
      "capabilities.log_collect_evidence=false",
      "暂无该数据"
    ]
  },
  {
    "code": "LC-BRIDGE-004",
    "keywords": [
      "代传失败",
      "relay_last_error",
      "P2平台中转失败"
    ]
  },
  {
    "code": "LC-BRIDGE-006",
    "keywords": [
      "下发失败",
      "任务下发失败",
      "log_collect create 失败"
    ]
  },
  {
    "code": "LC-HTP-001",
    "keywords": [
      "archive_missing",
      "stale_archive",
      "未核验到归档件",
      "归档核验未完成"
    ]
  },
  {
    "code": "LC-HTP-003",
    "keywords": [
      "任务状态加载失败",
      "任务进度查询失败",
      "任务状态查询失败"
    ]
  },
  {
    "code": "LC-BRIDGE-005",
    "keywords": [
      "包内容未探测",
      "artifact_uninspected",
      "包内容清单未回传"
    ]
  },
  {
    "code": "LC-5888-002",
    "keywords": [
      "日志服务器不可达",
      "log_server_reachable=false",
      "5888不可达"
    ]
  },
  {
    "code": "LC-5888-003",
    "keywords": [
      "size_mismatch",
      "归档件大小不一致"
    ]
  },
  {
    "code": "LC-5888-004",
    "keywords": [
      "归档核验等待超时",
      "archive_verify_timeout",
      "始终未发布归档件"
    ]
  },
  {
    "code": "LC-HTP-002",
    "keywords": [
      "未给出可识别的错误码",
      "未返回具体原因"
    ]
  },
  {
    "code": "LC-SPC-001",
    "keywords": [
      "场景清单目录缺失"
    ]
  },
  {
    "code": "LC-SPC-002",
    "keywords": [
      "场景清单目录不唯一"
    ]
  },
  {
    "code": "LC-SPC-003",
    "keywords": [
      "场景清单备份回读不一致",
      "场景清单备份失败"
    ]
  },
  {
    "code": "LC-SPC-004",
    "keywords": [
      "场景清单写入后校验不一致",
      "场景清单写入被拒绝",
      "场景清单写入失败"
    ]
  },
  {
    "code": "LC-SPC-009",
    "keywords": [
      "场景清单文件缺失"
    ]
  },
  {
    "code": "LC-SPC-005",
    "keywords": [
      "场景清单回滚失败"
    ]
  },
  {
    "code": "LC-SPC-007",
    "keywords": [
      "节点 SSH 认证失败"
    ]
  },
  {
    "code": "LC-SPC-008",
    "keywords": [
      "节点命令执行超时"
    ]
  },
  {
    "code": "LC-SPC-006",
    "keywords": [
      "节点 SSH 连接失败"
    ]
  },
  {
    "code": "LC-SPC-010",
    "keywords": [
      "场景清单写入未通过",
      "场景未能写入全部目标节点"
    ]
  },
  {
    "code": "LC-PLUGIN-016",
    "keywords": [
      "收集专项",
      "节点上没有所选专项"
    ]
  },
  {
    "code": "LC-PLUGIN-015",
    "keywords": [
      "未建立采集任务"
    ]
  },
  {
    "code": "LC-PLATFORM-007",
    "keywords": [
      "存储目录不可写",
      "不可写"
    ]
  },
  {
    "code": "LC-PLATFORM-008",
    "keywords": [
      "存储空间不足"
    ]
  },
  {
    "code": "LC-PLATFORM-013",
    "keywords": [
      "判定为僵尸会话已清理"
    ]
  },
  {
    "code": "LC-PLATFORM-012",
    "keywords": [
      "平台收尾失败",
      "INTERNAL_ERROR",
      "服务内部错误",
      "status code 5"
    ]
  },
  {
    "code": "LC-TRANSFER-009",
    "keywords": [
      "客户机还有其它交付任务",
      "并发容量不足"
    ]
  },
  {
    "code": "LC-TRANSFER-008",
    "keywords": [
      "客户机磁盘空间不足",
      "临时目录空间不足",
      "写入本地文件失败",
      "%TEMP%"
    ]
  },
  {
    "code": "LC-ENV-004",
    "keywords": [
      "磁盘空间不足",
      "可用空间"
    ]
  },
  {
    "code": "LC-TRANSFER-011",
    "keywords": [
      "按节点本地时间",
      "超过允许的交付时效",
      "早于本次采集开始",
      "上一次任务的产物",
      "节点上的压缩包"
    ]
  },
  {
    "code": "LC-ENV-006",
    "keywords": [
      "SSH 会话不存在",
      "ssh_connect",
      "需重新连接节点",
      "重新连接 SSH",
      "交付需要重新认证"
    ]
  },
  {
    "code": "LC-TRANSFER-012",
    "keywords": [
      "no-session",
      "节点命令连续",
      "会话可能已被节点空闲登出"
    ]
  },
  {
    "code": "LC-ENV-007",
    "keywords": [
      "SSH 认证失败"
    ]
  },
  {
    "code": "LC-ENV-008",
    "keywords": [
      "节点离线",
      "host offline"
    ]
  },
  {
    "code": "LC-ENV-009",
    "keywords": [
      "缺少探测命令",
      "探测命令不可用"
    ]
  },
  {
    "code": "LC-ENV-005",
    "keywords": [
      "日志服务器不可达"
    ]
  },
  {
    "code": "LC-EXEC-003",
    "keywords": [
      "acli: command not found",
      "未知的命令或者命名空间",
      "plugin: no such file",
      "命令返回非零"
    ]
  },
  {
    "code": "LC-EXEC-002",
    "keywords": [
      "命令执行超时",
      "超时"
    ]
  },
  {
    "code": "LC-EXEC-005",
    "keywords": [
      "SSH 等待结果失败"
    ]
  },
  {
    "code": "LC-INSTALL-002",
    "keywords": [
      "下载安装包失败"
    ]
  },
  {
    "code": "LC-INSTALL-004",
    "keywords": [
      "安装包上传到 HCI 失败"
    ]
  },
  {
    "code": "LC-INSTALL-005",
    "keywords": [
      "acli 安装命令失败"
    ]
  },
  {
    "code": "LC-INSTALL-006",
    "keywords": [
      "安装后版本验证失败"
    ]
  },
  {
    "code": "LC-INSTALL-007",
    "keywords": [
      "落盘校验失败"
    ]
  },
  {
    "code": "LC-PLUGIN-007",
    "keywords": [
      "已有进行中的任务",
      "正在执行",
      "已有采集在跑"
    ]
  },
  {
    "code": "LC-PLUGIN-008",
    "keywords": [
      "节点上已无任务",
      "任务不存在",
      "未找到对应的日志收集任务"
    ]
  },
  {
    "code": "LC-PLUGIN-010",
    "keywords": [
      "采集未完成",
      "日志采集执行失败"
    ]
  },
  {
    "code": "LC-PLUGIN-011",
    "keywords": [
      "取消采集失败"
    ]
  },
  {
    "code": "LC-PLUGIN-012",
    "keywords": [
      "部分主机采集失败"
    ]
  },
  {
    "code": "LC-TRANSFER-010",
    "keywords": [
      "源包已变化",
      "源包仍在写入",
      "仍未写完",
      "会话已被新代替代",
      "上传会话大小不一致",
      "按新基线重建"
    ]
  },
  {
    "code": "LC-TRANSFER-001",
    "keywords": [
      "压缩包不存在",
      "源包可能已被清理",
      "本地副本不存在",
      "未找到采集产物"
    ]
  },
  {
    "code": "LC-TRANSFER-002",
    "keywords": [
      "校验和不一致"
    ]
  },
  {
    "code": "LC-TRANSFER-003",
    "keywords": [
      "上传中断",
      "分块上传失败",
      "片）",
      "归档到日志服务器失败"
    ]
  },
  {
    "code": "LC-TRANSFER-006",
    "keywords": [
      "无法确认日志包"
    ]
  },
  {
    "code": "LC-TRANSFER-007",
    "keywords": [
      "归档核验未通过",
      "直传归档核验"
    ]
  },
  {
    "code": "LC-PLATFORM-010",
    "keywords": [
      "与 terminal_bridge 的连接已断开",
      "bridge 连接已断开"
    ]
  },
  {
    "code": "LC-INSTALL-013",
    "keywords": [
      "HCI 版本低于",
      "HCI 版本不支持"
    ]
  }
] as const

export const FAULT_ATTRIBUTION = {
  "api_field_case": "snake_case",
  "customer_format": "{component_label}：{problem}；{action}",
  "customer_stage_order": [
    "S1",
    "S2",
    "S3",
    "S4",
    "S5",
    "S6"
  ],
  "default_code": "LC-HTP-002",
  "fields": [
    "code",
    "scope",
    "scope_label",
    "component",
    "component_label",
    "component_tag",
    "stage",
    "stage_label",
    "problem",
    "action",
    "customer_text",
    "admin_detail",
    "evidence",
    "trace_id"
  ],
  "match_policy": "longest_keyword",
  "note": "首个异常点按 stage_order 取第一个 failed/waiting 阶段；结论本身不是异常点。归类取最长命中关键词，泛词不得抢走更具体的证据；前后端 API 字段一律 snake_case。",
  "stage_order": [
    "S1",
    "S2",
    "S3",
    "S4",
    "S5",
    "S6",
    "S7",
    "S8"
  ]
} as const

export const FAULT_DEFAULT_CODE = "LC-HTP-002" as const
export const ARCHIVE_VERIFY_WAIT_MINUTES = 10

export type ScopeKey = keyof typeof SCOPE_LABELS
export type ComponentKey = keyof typeof COMPONENTS
export type StageKey = keyof typeof STAGES
export type FaultCode = keyof typeof FAULT_CATALOG


/** 统一的体积展示口径（与后端 format_size 逐字对齐）。 */
export function formatLogCollectSize(value: number | null | undefined): string {
  if (value === null || value === undefined) return SIZE_MISSING_TEXT
  const size = Number(value)
  if (!Number.isFinite(size) || size < 0) return SIZE_MISSING_TEXT
  if (size < SIZE_BASE) return `${Math.round(size)} B`
  let index = 0
  let scaled = size
  while (scaled >= SIZE_BASE && index < SIZE_UNITS.length - 1) {
    scaled /= SIZE_BASE
    index += 1
  }
  const digits = scaled < 10 ? SIZE_DIGITS_LT_10 : scaled < 100 ? SIZE_DIGITS_LT_100 : SIZE_DIGITS_GTE_100
  return `${scaled.toFixed(digits)} ${SIZE_UNITS[index]}`
}

/** 客户侧错误文案：组件标签：问题描述；建议动作。 */
export function formatFaultText(code: string): string {
  const item = FAULT_CATALOG[code as FaultCode] ?? FAULT_CATALOG[FAULT_DEFAULT_CODE]
  const component = COMPONENTS[item.component as ComponentKey]
  return `${component.label}：${item.problem}；${item.action}`
}

/** 把任意错误载荷规整为可匹配文本（与后端 _fault_text 行为对齐）。 */
function faultText(message: unknown): string {
  if (Array.isArray(message)) return message.slice(0, 8).map((part) => String(part)).join(' ')
  if (message && typeof message === 'object') {
    const record = message as Record<string, unknown>
    return ['error', 'message', 'reason', 'detail']
      .map((key) => record[key])
      .filter((part) => part !== undefined && part !== null && part !== '')
      .map((part) => String(part))
      .join(' ')
  }
  return String(message ?? '')
}

/** 把原始错误文本归类到组件错误码，取最长命中关键词（与后端 classify_fault 行为对齐）。 */
export function classifyFault(message: unknown): FaultCode {
  const text = faultText(message).toLowerCase()
  let bestCode = FAULT_DEFAULT_CODE as FaultCode
  let bestLength = 0
  for (const matcher of FAULT_MATCHERS) {
    let hit = 0
    for (const keyword of matcher.keywords) {
      if (text.includes(keyword.toLowerCase())) hit = Math.max(hit, keyword.length)
    }
    if (hit > bestLength) {
      bestLength = hit
      bestCode = matcher.code as FaultCode
    }
  }
  return bestCode
}

/** 首个异常点的完整归因；字段名与后端 API 一致，统一 snake_case。 */
export function faultDetail(code: string, traceId?: string | null) {
  const resolved: FaultCode = (code in FAULT_CATALOG ? code : FAULT_DEFAULT_CODE) as FaultCode
  const item = FAULT_CATALOG[resolved]
  const component = COMPONENTS[item.component as ComponentKey]
  const stage = STAGES[item.stage as StageKey]
  return {
    code: resolved,
    scope: component.scope,
    scope_label: SCOPE_LABELS[component.scope as ScopeKey] ?? SCOPE_LABELS.cloud,
    component: item.component,
    component_label: component.label,
    component_tag: component.tag,
    stage: item.stage,
    stage_label: stage.label,
    problem: item.problem,
    action: item.action,
    customer_text: formatFaultText(resolved),
    admin_detail: item.admin_detail,
    evidence: item.evidence,
    trace_id: traceId ?? null,
  }
}
