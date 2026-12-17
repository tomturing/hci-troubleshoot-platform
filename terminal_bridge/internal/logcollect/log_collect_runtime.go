package logcollect

// 日志收集三域状态机：bridge 后台持续运行态上报与 S4/S5 阶段探测（inspect_active）。
//
// 第一性原理：
//   1. 浏览器可能随时关闭、刷新、切换标签或换设备，但只要 terminal_bridge 与 HCI 会话存活，
//      bridge 就是内网/本地事实的持续生产者，必须独立于前端页面主动向 HTP
//      `POST /api/direct/log-collect/tasks/{task_id}/runtime-state` 回写最新运行态；
//   2. 失败权威口径（对抗性审查）：
//      - 可自愈异常（网络抖动、SSH 临时断开可重连、P1 失败可走 P2 补传）必须标记
//        `recoverable=true`，绝不将 HTP 任务推入 `failed`；
//      - 只有明确不可自愈的失败（节点磁盘不足、插件报错退出、acli 报 abnormal）才标记
//        `recoverable=false` + `status="failed"`；
//   3. 终态保护：一旦 HTP 返回 `ignored=true` + `reason="terminal_protected"`（说明云端
//      log-server 已归档完成或用户已手动取消），后台观测协程立即退出，不再做无用轮询。

import (
	"context"
	"strings"
	"sync"
	"terminal_bridge/internal/shared/acliout"
	"terminal_bridge/internal/shared/evidence"
	"terminal_bridge/internal/shared/models"
	"terminal_bridge/internal/sshx"
	"terminal_bridge/internal/sshx/session"
	"time"
)

// RuntimeStatePayload 与后端 case-service 的 RuntimeStateIn 契约逐字段对齐。
type RuntimeStatePayload struct {
	Stage        string           `json:"stage"`
	Status       string           `json:"status,omitempty"`
	Progress     *int             `json:"progress,omitempty"`
	Recoverable  bool             `json:"recoverable"`
	UploadMode   string           `json:"upload_mode,omitempty"`
	ArchivePath  string           `json:"archive_path,omitempty"`
	ArchiveSize  *int64           `json:"archive_size,omitempty"`
	ArchiveSHA   string           `json:"archive_sha256,omitempty"`
	ErrorCode    string           `json:"error_code,omitempty"`
	ErrorMessage string           `json:"error_message,omitempty"`
	Source       string           `json:"source"`
	HostsDetail  []map[string]any `json:"hosts_detail,omitempty"`
	ObservedAt   string           `json:"observed_at,omitempty"`
	// UploadState / UploadError 是节点 acli progress 的上传自述原文。
	// 平台据此持久化 detail.p1_upload_check：浏览器关闭时也能把「节点已明确
	// 上传失败」落库，直接归因节点直传失败而不必等 10 分钟归档核验窗口。
	UploadState string `json:"upload_state,omitempty"`
	UploadError string `json:"upload_error,omitempty"`
}

// InspectActiveResult 是 `log_action=inspect_active` 的响应结构，用于在 HTP 显示
// 「进行中」且 log-server 尚未收到归档/上传会话时，由本地 bridge 精确区分 S4 还是 S5。
type InspectActiveResult struct {
	TaskID        string         `json:"task_id,omitempty"`
	DetectedStage string         `json:"detected_stage"` // S4 | S5 | S6 | failed | unknown
	NodeState     string         `json:"node_state"`
	StatusText    string         `json:"status_text,omitempty"`
	Percent       int            `json:"percent"`
	Done          int            `json:"done"`
	Total         int            `json:"total"`
	UploadState   string         `json:"upload_state,omitempty"`
	UploadError   string         `json:"upload_error,omitempty"`
	ArchivePath   string         `json:"archive_path,omitempty"`
	ArchiveSize   int64          `json:"archive_size,omitempty"`
	ArchiveExists *bool          `json:"archive_exists,omitempty"`
	Hosts         []acliout.Host `json:"hosts,omitempty"`
	RuntimePushed bool           `json:"runtime_pushed"`
	Recoverable   bool           `json:"recoverable"`
	ObservedAt    string         `json:"observed_at"`
}

const (
	// 2 小时会截断大集群的长采集/长交付；观测协程应随任务终态退出，而不是固定墙钟。
	runtimeWatchMaxDuration  = 6 * time.Hour
	runtimePushTimeout       = 5 * time.Second
	runtimeMetricMinInterval = 10 * time.Second
)

// runtimeWatchInterval 允许单测调短以快速验证后台上报循环。
var runtimeWatchInterval = 10 * time.Second

// runtimeWatcherEntry 持有单个后台观测协程的取消句柄，用于 CompareAndDelete 精确清理。
type runtimeWatcherEntry struct {
	cancel context.CancelFunc
}

// runtimeWatchers 按 task_id 保存正在运行的后台观测协程句柄，防止重复启动与泄漏。
var runtimeWatchers sync.Map // task_id -> *runtimeWatcherEntry

// runtimeLastMetricPush 记录 P2 交付指标顺带上报 runtime-state 的节流时间与上次阶段。
type runtimeMetricStamp struct {
	at    time.Time
	stage string
}

var runtimeMetricStamps sync.Map // task_id -> runtimeMetricStamp

func intPtr(v int) *int { return &v }

func int64Ptr(v int64) *int64 { return &v }

func isAcliUploadInProgress(uploadState string) bool {
	lower := strings.ToLower(strings.TrimSpace(uploadState))
	if lower == "" {
		return false
	}
	return strings.Contains(lower, "上传中") ||
		strings.Contains(lower, "发送中") ||
		strings.Contains(lower, "uploading") ||
		strings.Contains(lower, "sending") ||
		strings.Contains(lower, "in progress")
}

func isAcliUploadSucceeded(uploadState string) bool {
	lower := strings.ToLower(strings.TrimSpace(uploadState))
	if lower == "" {
		return false
	}
	return strings.Contains(lower, "成功") ||
		strings.Contains(lower, "完成") ||
		strings.Contains(lower, "success") ||
		strings.Contains(lower, "succeeded") ||
		strings.Contains(lower, "completed")
}

func isAcliUploadFailed(uploadState string) bool {
	lower := strings.ToLower(strings.TrimSpace(uploadState))
	if lower == "" {
		return false
	}
	return strings.Contains(lower, "失败") ||
		strings.Contains(lower, "异常") ||
		strings.Contains(lower, "fail") ||
		strings.Contains(lower, "error")
}

// truncateRunes 按字符截断，避免超长原文触发平台运行态端点 422 校验失败。
func truncateRunes(value string, max int) string {
	if max <= 0 {
		return ""
	}
	runes := []rune(value)
	if len(runes) <= max {
		return value
	}
	return string(runes[:max])
}

func serializeHostsDetail(hosts []acliout.Host) []map[string]any {
	if len(hosts) == 0 {
		return nil
	}
	out := make([]map[string]any, 0, len(hosts))
	for _, h := range hosts {
		item := map[string]any{
			"ip":     h.IP,
			"status": h.Status,
		}
		if strings.TrimSpace(h.Percent) != "" {
			item["percent"] = h.Percent
		}
		out = append(out, item)
	}
	return out
}

// ClassifyRuntimeFromProgress 将节点 acli progress 快照归一化为 HTP 三域状态机运行态载荷。
//
// 纯函数设计，便于覆盖全部分支的单测验证：
//   - 本地 bridge 正在执行 P2 拉取/上传 → S5 + uploading + recoverable=true
//   - 节点 running 且未开始上传 → S4 + collecting + recoverable=true
//   - 节点 running 且已有上传中信号 → S5 + uploading + recoverable=true
//   - 节点 completed（P1 上传中）→ S5 + uploading
//   - 节点 completed（P1 已报成功）→ S6 + completed（等待 log-server 权威落盘核验）
//   - 节点 completed（P1 报错）→ S5 + completed + recoverable=true（保留补传/核验机会）
//   - 节点 completed（P2 中转）→ S5 + completed（等待/进行本地中转上传）
//   - 节点 abnormal → S4 + failed + recoverable=false（不可自愈，推进失败终态）
//   - 节点 none / unknown → S4 + status="" + recoverable=true（不臆断失败）
func ClassifyRuntimeFromProgress(
	progress acliout.Progress,
	uploadMode string,
	hasActiveLocalTransfer bool,
	source string,
) RuntimeStatePayload {
	if strings.TrimSpace(source) == "" {
		source = "acli_progress"
	}
	payload := RuntimeStatePayload{
		Stage:       "S4",
		Recoverable: true,
		UploadMode:  uploadMode,
		ArchivePath: strings.TrimSpace(progress.ArchivePath),
		Source:      source,
		HostsDetail: serializeHostsDetail(progress.Hosts),
		ObservedAt:  time.Now().UTC().Format(time.RFC3339),
		UploadState: truncateRunes(strings.TrimSpace(progress.UploadState), 100),
		UploadError: truncateRunes(strings.TrimSpace(progress.UploadError), 300),
	}
	if progress.ArchiveSize > 0 && !progress.ArchiveResidual {
		payload.ArchiveSize = int64Ptr(progress.ArchiveSize)
	}

	if hasActiveLocalTransfer {
		payload.Stage = "S5"
		payload.Status = "uploading"
		pct := progress.Percent
		if pct < 0 {
			pct = 0
		} else if pct > 99 {
			pct = 99
		}
		payload.Progress = intPtr(pct)
		return payload
	}

	nodeState := strings.TrimSpace(progress.NodeState)
	if nodeState == "" {
		nodeState = acliout.ClassifyNodeState(progress)
	}

	switch nodeState {
	case acliout.NodeCompleted:
		if uploadMode == "acli_direct" {
			switch {
			case isAcliUploadInProgress(progress.UploadState):
				payload.Stage = "S5"
				payload.Status = "uploading"
				payload.Progress = intPtr(95)
			case isAcliUploadFailed(progress.UploadState):
				// 对抗性审查：节点 P1 报错时，log-server 可能已收齐或本地可走 P2 补交付，
				// 因此保持 recoverable=true 与 status=completed，由 S6/P2 兜底而非直接判死。
				payload.Stage = "S5"
				payload.Status = "completed"
				payload.Progress = intPtr(100)
				payload.Recoverable = true
				payload.ErrorMessage = firstNonEmpty(strings.TrimSpace(progress.UploadError), strings.TrimSpace(progress.UploadState))
			case isAcliUploadSucceeded(progress.UploadState):
				payload.Stage = "S6"
				payload.Status = "completed"
				payload.Progress = intPtr(100)
			default:
				// P1 采集 100%，等待上传结束或 log-server 归档核验
				payload.Stage = "S6"
				payload.Status = "completed"
				payload.Progress = intPtr(100)
			}
		} else {
			// P2 中转：节点打包结束，进入 S5 交付传输阶段
			payload.Stage = "S5"
			payload.Status = "completed"
			payload.Progress = intPtr(100)
		}

	case acliout.NodeRunning:
		pct := progress.Percent
		if pct < 0 {
			pct = 0
		} else if pct > 99 {
			pct = 99
		}
		payload.Progress = intPtr(pct)
		if isAcliUploadInProgress(progress.UploadState) {
			payload.Stage = "S5"
			payload.Status = "uploading"
		} else {
			payload.Stage = "S4"
			payload.Status = "collecting"
		}

	case acliout.NodeAbnormal:
		// 节点 acli 明确异常退出（不可自愈）
		payload.Stage = "S4"
		payload.Status = "failed"
		payload.Recoverable = false
		payload.ErrorMessage = firstNonEmpty(strings.TrimSpace(progress.Status), "节点采集任务状态异常")

	default:
		// none / unknown：不得覆盖平台任务为 failed，仅留痕当前观测时间戳
		payload.Stage = "S4"
		payload.Status = ""
		payload.Recoverable = true
	}

	return payload
}

// ReportRuntimeState 向 HTP 直连数据面推送运行态快照。
// 返回 terminalProtected=true 表示平台已进入终态保护（已归档或已取消），调用方应停止后续推送。
func ReportRuntimeState(ctx context.Context, cfg EvidenceConfig, payload RuntimeStatePayload) (bool, error) {
	if strings.TrimSpace(cfg.TaskID) == "" || strings.TrimSpace(cfg.Ticket) == "" || strings.TrimSpace(cfg.PlatformURL) == "" {
		return false, nil
	}
	if strings.TrimSpace(payload.ObservedAt) == "" {
		payload.ObservedAt = time.Now().UTC().Format(time.RFC3339)
	}
	if strings.TrimSpace(payload.Source) == "" {
		payload.Source = "acli_progress"
	}
	postCtx, cancel := context.WithTimeout(ctx, runtimePushTimeout)
	defer cancel()

	ack, err := cfg.PostEvidence(postCtx, cfg.TaskPath("runtime-state"), payload, "")
	if err != nil {
		evidence.Emit("WARN", "log_collect.runtime_state_failed", "运行态上报失败", cfg.TraceID, cfg.CaseID, cfg.NodeIP, cfg.CustomUI, map[string]any{
			"task_id": cfg.TaskID, "stage": payload.Stage, "status": payload.Status,
			"recoverable": payload.Recoverable, "source": payload.Source, "error": err.Error(),
		})
		return false, err
	}

	ignored, _ := ack["ignored"].(bool)
	reason, _ := ack["reason"].(string)
	terminalProtected := ignored && reason == "terminal_protected"
	evidence.Emit("INFO", "log_collect.runtime_state_reported", "运行态已上报 HTP", cfg.TraceID, cfg.CaseID, cfg.NodeIP, cfg.CustomUI, map[string]any{
		"task_id": cfg.TaskID, "stage": payload.Stage, "status": payload.Status,
		"recoverable": payload.Recoverable, "source": payload.Source,
		"terminal_protected": terminalProtected,
	})
	return terminalProtected, nil
}

// StopRuntimeWatcher 停止指定任务的后台运行态持续上报协程。
func StopRuntimeWatcher(taskID string) {
	tid := strings.TrimSpace(taskID)
	if tid == "" {
		return
	}
	if prev, ok := runtimeWatchers.LoadAndDelete(tid); ok {
		if entry, ok := prev.(*runtimeWatcherEntry); ok && entry != nil && entry.cancel != nil {
			entry.cancel()
		}
	}
	runtimeMetricStamps.Delete(tid)
	deleteRuntimeWatcherRecord(tid)
}

// StartRuntimeWatcher 启动任务级后台协程，持续通过 acli progress 观测节点状态并推送至 HTP DB。
//
// 生命周期与浏览器 WebSocket 完全解耦：即使客户关闭浏览器或切换设备，只要本地
// terminal_bridge 与 HCI 会话存活，HTP 数据库中的阶段与进度仍每 10 秒刷新一次。
func StartRuntimeWatcher(b *session.Hub, s *sshx.SSHSession, reconnect ReconnectFunc, cfg EvidenceConfig) {
	tid := strings.TrimSpace(cfg.TaskID)
	if tid == "" || strings.TrimSpace(cfg.Ticket) == "" || strings.TrimSpace(cfg.PlatformURL) == "" {
		return
	}
	if s == nil && reconnect == nil {
		return
	}

	// 同一 task_id 仅保留一个观测协程，避免重复下发或多次接管造成协程堆积。
	StopRuntimeWatcher(tid)

	ctx, cancel := context.WithTimeout(context.Background(), runtimeWatchMaxDuration)
	entry := &runtimeWatcherEntry{cancel: cancel}
	runtimeWatchers.Store(tid, entry)
	// 落盘记录活跃观测任务，bridge 异常重启并在同节点重连 SSH 后自动恢复上报。
	saveRuntimeWatcherRecord(cfg)

	go runRuntimeWatcherLoop(ctx, entry, b, s, reconnect, cfg)
}

func runRuntimeWatcherLoop(
	ctx context.Context,
	entry *runtimeWatcherEntry,
	b *session.Hub,
	initialSession *sshx.SSHSession,
	reconnect ReconnectFunc,
	cfg EvidenceConfig,
) {
	defer func() {
		entry.cancel()
		runtimeWatchers.CompareAndDelete(cfg.TaskID, entry)
	}()

	evidence.Emit("INFO", "log_collect.runtime_watcher_started", "启动后台运行态持续上报协程", cfg.TraceID, cfg.CaseID, cfg.NodeIP, cfg.CustomUI, map[string]any{
		"task_id": cfg.TaskID, "interval_ms": runtimeWatchInterval.Milliseconds(), "upload_mode": cfg.UploadMode,
	})

	sess := initialSession
	ticker := time.NewTicker(runtimeWatchInterval)
	defer ticker.Stop()

	consecutiveNone := 0
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if sess == nil && reconnect != nil && cfg.CaseID != "" && cfg.NodeIP != "" {
				if rebuilt, err := reconnect(cfg.CaseID, cfg.NodeIP, "runtime-watcher-auto"); err == nil && rebuilt != nil {
					sess = rebuilt
				}
			}
			if sess == nil {
				// SSH 暂不可用属于可自愈态：跳过本轮，绝不将任务标为 failed
				continue
			}

			sess.MarkBusy()
			if b != nil && cfg.CaseID != "" && cfg.NodeIP != "" {
				b.Pin(session.SessionKey(cfg.CaseID, cfg.NodeIP), session.SessionPinTTL())
			}

			output, exitCode, err := sess.RunCommandPty(ctx, logCollectAcliInvoke("log_collect progress"), logCollectProgressTimeout)
			if err != nil || exitCode != 0 {
				// 尝试自愈重建 SSH 会话，本轮记为可自愈异常（绝不判失败）
				if reconnect != nil && cfg.CaseID != "" && cfg.NodeIP != "" {
					if rebuilt, recErr := reconnect(cfg.CaseID, cfg.NodeIP, "runtime-watcher-recover"); recErr == nil && rebuilt != nil {
						sess = rebuilt
					}
				}
				continue
			}

			prog := ParseLogCollectProgress(output)
			prog.NodeState = classifyLogCollectNodeState(prog)
			probePath := prog.ArchivePath
			if strings.TrimSpace(probePath) == "" {
				probePath = fallbackLogCollectArchivePath(cfg.CaseID)
			}
			if strings.TrimSpace(probePath) != "" {
				probed := ProbeLogCollectArchive(ctx, sshx.NewSSHRunner(sess), probePath)
				prog.ArchiveSize = probed.Size
				prog.ArchiveExists = probed.Exists
			}

			payload := ClassifyRuntimeFromProgress(prog, cfg.UploadMode, false, "acli_progress")
			if payload.Status == "" {
				consecutiveNone++
				// acli 重启/升级期间 progress 可能连续多轮解析不到任务；5 分钟仍无事实才退出，
				// 退出时留 WARN 事件，避免「协程悄悄停了」只能靠事后猜。
				if consecutiveNone >= 30 {
					evidence.Emit("WARN", "log_collect.runtime_watcher_idle_stopped", "连续 5 分钟无任务状态，停止后台观测", cfg.TraceID, cfg.CaseID, cfg.NodeIP, cfg.CustomUI, map[string]any{
						"task_id": cfg.TaskID, "consecutive_none": consecutiveNone,
					})
					StopRuntimeWatcher(cfg.TaskID)
					return
				}
				continue
			}
			consecutiveNone = 0

			terminalProtected, pushErr := ReportRuntimeState(ctx, cfg, payload)
			if pushErr == nil && terminalProtected {
				// HTP 已进入终态保护（已归档或已取消），立即退出观测协程
				StopRuntimeWatcher(cfg.TaskID)
				return
			}
			if !payload.Recoverable && payload.Status == "failed" {
				// 不可自愈失败已上报落库，退出观测协程
				StopRuntimeWatcher(cfg.TaskID)
				return
			}
			// P1 直传阶段 acli 报完成并进入 S6 后，由 HTP 与 log-server 对账收敛，可优雅结束节点轮询
			if prog.NodeState == acliout.NodeCompleted && cfg.UploadMode == "acli_direct" && payload.Stage == "S6" {
				StopRuntimeWatcher(cfg.TaskID)
				return
			}
		}
	}
}

// ReportTransferRuntimeStateThrottled 供 P2 交付指标链路顺带刷新 HTP 的 S5 进度（按 10s 或阶段变化节流）。
func ReportTransferRuntimeStateThrottled(ctx context.Context, cfg EvidenceConfig, metric evidence.TransferMetric) {
	if strings.TrimSpace(cfg.TaskID) == "" {
		return
	}
	stageName := strings.TrimSpace(metric.Stage)
	now := time.Now()
	if raw, ok := runtimeMetricStamps.Load(cfg.TaskID); ok {
		stamp := raw.(runtimeMetricStamp)
		if stamp.stage == stageName && now.Sub(stamp.at) < runtimeMetricMinInterval {
			return
		}
	}
	runtimeMetricStamps.Store(cfg.TaskID, runtimeMetricStamp{at: now, stage: stageName})

	payload := RuntimeStatePayload{
		Stage:       "S5",
		Status:      "uploading",
		Recoverable: true,
		UploadMode:  "bridge_relay",
		Source:      "bridge_relay",
		ObservedAt:  now.UTC().Format(time.RFC3339),
	}
	if metric.Percent != nil {
		pct := int(*metric.Percent)
		if pct < 0 {
			pct = 0
		} else if pct > 99 {
			pct = 99
		}
		payload.Progress = intPtr(pct)
	}
	if metric.BytesTotal != nil && *metric.BytesTotal > 0 {
		payload.ArchiveSize = int64Ptr(*metric.BytesTotal)
	}
	go func() {
		_, _ = ReportRuntimeState(context.Background(), cfg, payload)
	}()
}

// handleInspectActive 响应 `log_action=inspect_active`：
// 当 HTP 显示任务进行中且 log-server 尚无归档与在途上传会话时，由 bridge 查询节点 acli
// 明确判定当前处于 S4（采集打包）还是 S5（交付传输），并将最新运行态主动推回 HTP 数据库；
// 同时在携带有效票据时自动接管/启动后台持续上报协程（覆盖跨浏览器/换设备接管场景）。
func handleInspectActive(
	b *session.Hub,
	ctx context.Context,
	s *sshx.SSHSession,
	msg models.InMessage,
	cui string,
	traceID string,
	reconnect ReconnectFunc,
) (InspectActiveResult, string, error) {
	// 接管/补票：若前端通过 /sync-entry 或 /takeover 拿到了 active_task_evidence_ticket，
	// 在此注入/刷新内存凭据并拉起后台观测协程。
	if strings.TrimSpace(msg.ExecID) != "" && strings.TrimSpace(msg.EvidenceTicket) != "" && strings.TrimSpace(msg.PlatformURL) != "" {
		if base, err := ValidatePlatformURL(msg.PlatformURL); err == nil {
			mode := "bridge_relay"
			if strings.TrimSpace(msg.RemoteURL) != "" {
				mode = "acli_direct"
			}
			cfg := EvidenceConfig{
				TaskID:       strings.TrimSpace(msg.ExecID),
				CaseID:       strings.TrimSpace(msg.CaseID),
				PlatformURL:  base,
				Ticket:       strings.TrimSpace(msg.EvidenceTicket),
				TraceID:      traceID,
				TLSInsecure:  msg.TransferTLSInsecure,
				LogServerURL: strings.TrimSpace(msg.RemoteURL),
				UploadMode:   mode,
				NodeIP:       strings.TrimSpace(msg.NodeIP),
				CustomUI:     cui,
			}
			EvidenceConfigs.Store(cfg.TaskID, cfg)
			StartRuntimeWatcher(b, s, reconnect, cfg)
		}
	}

	output, exitCode, err := s.RunCommandPty(ctx, logCollectAcliInvoke("log_collect progress"), logCollectProgressTimeout)
	if err != nil || exitCode != 0 {
		return InspectActiveResult{
			TaskID:        strings.TrimSpace(msg.ExecID),
			DetectedStage: "unknown",
			NodeState:     acliout.NodeUnknown,
			Recoverable:   true,
			ObservedAt:    time.Now().UTC().Format(time.RFC3339),
		}, output, err
	}

	prog := ParseLogCollectProgress(output)
	prog.NodeState = classifyLogCollectNodeState(prog)
	probePath := prog.ArchivePath
	if strings.TrimSpace(probePath) == "" {
		probePath = fallbackLogCollectArchivePath(msg.CaseID)
	}
	if strings.TrimSpace(probePath) != "" {
		probed := ProbeLogCollectArchive(ctx, sshx.NewSSHRunner(s), probePath)
		prog.ArchiveSize = probed.Size
		prog.ArchiveExists = probed.Exists
	}

	cfg, hasEvidence := EvidenceForByCase(msg.ExecID, msg.CaseID)
	uploadMode := cfg.UploadMode
	if uploadMode == "" {
		if strings.TrimSpace(msg.RemoteURL) != "" {
			uploadMode = "acli_direct"
		} else {
			uploadMode = "bridge_relay"
		}
	}
	payload := ClassifyRuntimeFromProgress(prog, uploadMode, false, "inspect_active")

	detectedStage := payload.Stage
	if payload.Status == "failed" && !payload.Recoverable {
		detectedStage = "failed"
	} else if payload.Status == "" {
		detectedStage = "unknown"
	}

	pushed := false
	if hasEvidence && payload.Status != "" {
		if _, pushErr := ReportRuntimeState(ctx, cfg, payload); pushErr == nil {
			pushed = true
		}
	}

	return InspectActiveResult{
		TaskID:        strings.TrimSpace(msg.ExecID),
		DetectedStage: detectedStage,
		NodeState:     prog.NodeState,
		StatusText:    prog.Status,
		Percent:       prog.Percent,
		Done:          prog.Done,
		Total:         prog.Total,
		UploadState:   prog.UploadState,
		UploadError:   prog.UploadError,
		ArchivePath:   prog.ArchivePath,
		ArchiveSize:   prog.ArchiveSize,
		ArchiveExists: prog.ArchiveExists,
		Hosts:         prog.Hosts,
		RuntimePushed: pushed,
		Recoverable:   payload.Recoverable,
		ObservedAt:    payload.ObservedAt,
	}, output, nil
}
