package delivery

// 交付作业的 WS 入口：submit / status / resume / cancel。
//
// 与旧 `transfer` 的差别：旧实现让前端 `sendAndWait` 等满 2 小时，断线即不可恢复；
// 新实现立刻返回 job_id，前端改为轮询 status。执行权在 bridge，页面关掉也继续。
// 旧 `transfer` 保留为兼容路径（老前端仍可用）。

import (
	"strings"
	"terminal_bridge/internal/shared/evidence"
	"terminal_bridge/internal/shared/logcontract"
	"terminal_bridge/internal/shared/models"
	"time"

	"golang.org/x/net/websocket"
	"terminal_bridge/internal/shared/remote"
	"terminal_bridge/internal/shared/uplink"
)

// deliveryJobView 是回给前端的快照：字段名与前端约定保持一致。
type deliveryJobView struct {
	JobID         string `json:"job_id"`
	TaskID        string `json:"task_id"`
	Phase         string `json:"phase"`
	Progress      int    `json:"progress"`
	SourceSize    int64  `json:"source_size"`
	PulledBytes   int64  `json:"pulled_bytes"`
	PartCount     int    `json:"part_count"`
	UploadedParts int    `json:"uploaded_parts"`
	Attempt       int    `json:"attempt"`
	NeedsReauth   bool   `json:"needs_reauth"`
	// TokenStale 只表示平台上传令牌需要续签：节点连接完好，已传分片保留。
	// 前端据此走「刷新令牌 + 重提作业」而不是「请重新连接 SSH」。
	TokenStale    bool   `json:"token_stale,omitempty"`
	LastError     string `json:"last_error"`
	// ErrorCode 让前端不必解析 LastError 文本就能分支（如 LC-TRANSFER-008 → 磁盘清理指引）。
	ErrorCode    string `json:"error_code,omitempty"`
	LocalDeleted bool   `json:"local_deleted,omitempty"`
	// 完整性结论随作业一起回传：前端据此显示"已校验/未校验"，
	// 不允许把 unverified 渲染成成功徽标。
	Integrity     string `json:"integrity,omitempty"`
	IntegrityNote string `json:"integrity_note,omitempty"`
	SourceSHA256  string `json:"source_sha256,omitempty"`
	LocalSHA256   string `json:"local_sha256,omitempty"`
}

func toDeliveryJobView(job *deliveryJob) deliveryJobView {
	if job == nil {
		return deliveryJobView{}
	}
	view := deliveryJobView{
		JobID: job.JobID, TaskID: job.TaskID, Phase: string(job.Phase),
		Progress: job.progress(), SourceSize: job.SourceSize, PulledBytes: job.PulledBytes,
		PartCount: job.PartCount, UploadedParts: len(job.UploadedParts),
		Attempt: job.Attempt, NeedsReauth: job.NeedsReauth, LastError: job.LastError,
		TokenStale: job.TokenStale, ErrorCode: job.LastErrorCode, LocalDeleted: job.LocalDeletedAt != "",
		Integrity: job.Integrity, IntegrityNote: job.IntegrityNote,
		SourceSHA256: job.SourceSHA256, LocalSHA256: job.LocalSHA256,
	}
	// 被顶替的旧作业不得对外给出「可归因的失败」：前端会按 error_code 把这条
	// 过期结论写回平台任务，污染新会话的状态（Q2026110601054）。
	if job.Superseded {
		view.ErrorCode = ""
		view.LastError = "源包已变化 / 会话已被新代替代（旧作业已作废）"
	}
	return view
}

// HandleDeliverySubmit 接收交付请求：校验参数、落盘、入队，立即返回 job_id。
func HandleDeliverySubmit(ws *websocket.Conn, msg models.InMessage, cui string) {
	traceID := strings.TrimSpace(msg.TraceID)
	taskID := strings.TrimSpace(msg.ExecID)
	sourcePath, err := remote.NormalizeArchivePath(msg.TransferSourcePath)
	if err != nil {
		models.SendMsg(ws, models.OutMessage{
			Type: "delivery_result", CaseID: msg.CaseID, LogAction: "submit",
			Status: "error", ErrorType: "invalid_path", ErrorCode: logcontract.ErrTransferArchiveMissing,
			Message: err.Error(), TraceID: traceID, CustomUI: cui,
		})
		return
	}
	if err := remote.ValidateArchiveOwnership(sourcePath, msg.CaseID); err != nil {
		evidence.Emit("WARN", "delivery.archive_path_case_mismatch", "归档包文件名与本工单不一致，拒绝交付", traceID, msg.CaseID, msg.NodeIP, cui, map[string]any{
			"source_path": sourcePath, "case_id": msg.CaseID,
		})
		models.SendMsg(ws, models.OutMessage{
			Type: "delivery_result", CaseID: msg.CaseID, LogAction: "submit",
			Status: "error", ErrorType: "archive_case_mismatch", ErrorCode: logcontract.ErrTransferArchiveMissing,
			Message: err.Error(), TraceID: traceID, CustomUI: cui,
		})
		return
	}
	platformURL, err := uplink.ValidateURL(msg.PlatformURL)
	if err != nil {
		models.SendMsg(ws, models.OutMessage{
			Type: "delivery_result", CaseID: msg.CaseID, LogAction: "submit",
			Status: "error", ErrorType: "invalid_platform_url", ErrorCode: logcontract.ErrTransferChunkFailed,
			Message: err.Error(), TraceID: traceID, CustomUI: cui,
		})
		return
	}
	if taskID == "" || strings.TrimSpace(msg.TransferToken) == "" {
		models.SendMsg(ws, models.OutMessage{
			Type: "delivery_result", CaseID: msg.CaseID, LogAction: "submit",
			Status: "error", ErrorType: "missing_params", ErrorCode: logcontract.ErrTransferChunkFailed,
			Message: "task_id 与 upload_token 必填", TraceID: traceID, CustomUI: cui,
		})
		return
	}
	if DeliveryRunnerInstance == nil {
		models.SendMsg(ws, models.OutMessage{
			Type: "delivery_result", CaseID: msg.CaseID, LogAction: "submit",
			Status: "error", ErrorType: "runner_unavailable", ErrorCode: logcontract.ErrTransferChunkFailed,
			Message: "交付执行器未启动", TraceID: traceID, CustomUI: cui,
		})
		return
	}

	job := &deliveryJob{
		JobID:       "dj-" + taskID,
		TaskID:      taskID,
		CaseID:      msg.CaseID,
		NodeIP:      msg.NodeIP,
		SourcePath:  sourcePath,
		LocalPath:   strings.TrimSpace(msg.TransferLocalPath),
		PlatformURL: platformURL,
		UploadToken: strings.TrimSpace(msg.TransferToken),
		ChunkSize:   msg.TransferChunkSize,
		PartCount:   msg.TransferPartCount,
		SourceSize:  msg.TransferTotalSize,
		// 会话基线只在这里写一次：SourceSize 后续会被节点真实大小覆盖，
		// 只有这份快照能判断\"平台会话对应的还是不是同一个包\"。
		SubmittedSize: msg.TransferTotalSize,
		UploadedParts: append([]int(nil), msg.TransferUploadedParts...),
		Direct:        deliveryModeIsDirect(msg.TransferDeliveryMode),
		TLSInsecure:   msg.TransferTLSInsecure,
		DeliveryEpoch: msg.TransferDeliveryEpoch,
	}
	if job.LastError == "" {
		job.LastError = ""
	}
	submitted := DeliveryRunnerInstance.submit(job)

	evidence.Emit("INFO", "delivery.submit", "收到交付作业请求", traceID, msg.CaseID, msg.NodeIP, cui, map[string]any{
		"job_id": submitted.JobID, "task_id": taskID, "source_path": sourcePath,
		"part_count": job.PartCount, "chunk_size": job.ChunkSize, "direct": job.Direct,
	})
	models.SendMsg(ws, models.OutMessage{
		Type: "delivery_result", CaseID: msg.CaseID, LogAction: "submit", Status: "ok",
		Message: "已接管交付，浏览器可关闭", TraceID: traceID, CustomUI: cui,
		LogData: toDeliveryJobView(submitted),
	})
}

// HandleDeliveryStatus 返回 job 快照；前端断线重连后靠它继续显示。
func HandleDeliveryStatus(ws *websocket.Conn, msg models.InMessage, cui string) {
	jobID := strings.TrimSpace(msg.JobID)
	status := "error"
	view := deliveryJobView{}
	message := "作业不存在"
	if DeliveryRunnerInstance != nil {
		if job := DeliveryRunnerInstance.status(jobID); job != nil {
			status = "ok"
			message = ""
			view = toDeliveryJobView(job)
		}
	}
	models.SendMsg(ws, models.OutMessage{
		Type: "delivery_result", CaseID: msg.CaseID, LogAction: "status", Status: status,
		Message: message, TraceID: msg.TraceID, CustomUI: cui, LogData: view,
	})
}

// HandleDeliveryResume 在用户重连后唤醒 needs_reauth 的作业。
func HandleDeliveryResume(ws *websocket.Conn, msg models.InMessage, cui string) {
	jobID := strings.TrimSpace(msg.JobID)
	ok := DeliveryRunnerInstance != nil && DeliveryRunnerInstance.resume(jobID)
	status := "error"
	if ok {
		status = "ok"
	}
	evidence.Emit("INFO", "delivery.resume", "请求恢复交付作业", msg.TraceID, msg.CaseID, msg.NodeIP, cui, map[string]any{
		"job_id": jobID, "ok": ok,
	})
	models.SendMsg(ws, models.OutMessage{
		Type: "delivery_result", CaseID: msg.CaseID, LogAction: "resume", Status: status,
		Message: "已重新排队", TraceID: msg.TraceID, CustomUI: cui,
	})
}

// HandleDeliveryCancel 取消作业（用户显式取消）。
func HandleDeliveryCancel(ws *websocket.Conn, msg models.InMessage, cui string) {
	jobID := strings.TrimSpace(msg.JobID)
	ok := DeliveryRunnerInstance != nil && DeliveryRunnerInstance.cancel(jobID)
	evidence.Emit("WARN", "delivery.cancel", "取消交付作业", msg.TraceID, msg.CaseID, msg.NodeIP, cui, map[string]any{
		"job_id": jobID, "ok": ok,
	})
	status := "error"
	if ok {
		status = "ok"
	}
	models.SendMsg(ws, models.OutMessage{
		Type: "delivery_result", CaseID: msg.CaseID, LogAction: "cancel", Status: status,
		Message: "已取消", TraceID: msg.TraceID, CustomUI: cui,
	})
}

// deliveryProgressEvery 是进度回包的最小间隔（供前端轮询时判断是否值得刷新）。
const deliveryProgressEvery = 2 * time.Second
