package logcollect

// 后台运行态观测协程（runtimeWatcher）的本地持久化与重启恢复。
//
// 第一性原理：
//   - 客户机休眠、terminal_bridge 崩溃或升级重启时，纯内存 sync.Map 中的观测协程会丢失；
//   - 只要活跃任务的配置（含已签发证据票据与工单/节点元信息）以 0600 权限原子落盘，
//     bridge 重启并在该节点重新建立 SSH 会话后，即可无需用户重开日志收集面板自动续跑 S4/S5 上报；
//   - 任务进入终态（terminal_protected / failed / P1 S6 完成 / 手动取消）或超过 24 小时票据 TTL 时，
//     立即删除对应落盘文件，杜绝陈旧任务僵尸轮询。

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"terminal_bridge/internal/shared/evidence"
	"terminal_bridge/internal/sshx"
	"terminal_bridge/internal/sshx/session"
	"time"
)

const (
	runtimeWatcherFilePrefix = "runtime_watcher_"
	runtimeWatcherFileSuffix = ".json"
	runtimeWatcherPersistTTL = 24 * time.Hour
)

// runtimeWatcherStoreDirOverride 仅供单测注入临时目录；生产落盘在 %TEMP%/hci-log-collect/watchers。
var runtimeWatcherStoreDirOverride string

type persistedRuntimeWatcher struct {
	TaskID       string    `json:"task_id"`
	CaseID       string    `json:"case_id"`
	PlatformURL  string    `json:"platform_url"`
	Ticket       string    `json:"ticket"`
	TraceID      string    `json:"trace_id,omitempty"`
	TLSInsecure  bool      `json:"tls_insecure,omitempty"`
	LogServerURL string    `json:"log_server_url,omitempty"`
	UploadMode   string    `json:"upload_mode,omitempty"`
	NodeIP       string    `json:"node_ip,omitempty"`
	CustomUI     string    `json:"custom_ui,omitempty"`
	Host         string    `json:"host,omitempty"`
	SavedAt      time.Time `json:"saved_at"`
}

func (r persistedRuntimeWatcher) toEvidenceConfig() EvidenceConfig {
	return EvidenceConfig{
		TaskID:       r.TaskID,
		CaseID:       r.CaseID,
		PlatformURL:  r.PlatformURL,
		Ticket:       r.Ticket,
		TraceID:      r.TraceID,
		TLSInsecure:  r.TLSInsecure,
		LogServerURL: r.LogServerURL,
		UploadMode:   r.UploadMode,
		NodeIP:       r.NodeIP,
		CustomUI:     r.CustomUI,
		Host:         r.Host,
	}
}

func runtimeWatcherStoreDir() string {
	if strings.TrimSpace(runtimeWatcherStoreDirOverride) != "" {
		return runtimeWatcherStoreDirOverride
	}
	return filepath.Join(os.TempDir(), "hci-log-collect", "watchers")
}

func sanitizeWatcherTaskID(taskID string) string {
	trimmed := strings.TrimSpace(taskID)
	if trimmed == "" {
		return ""
	}
	var b strings.Builder
	for _, r := range trimmed {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func runtimeWatcherRecordPath(taskID string) string {
	safe := sanitizeWatcherTaskID(taskID)
	if safe == "" {
		return ""
	}
	return filepath.Join(runtimeWatcherStoreDir(), runtimeWatcherFilePrefix+safe+runtimeWatcherFileSuffix)
}

// saveRuntimeWatcherRecord 将活跃观测任务原子写入 0600 文件，供 bridge 重启后恢复。
func saveRuntimeWatcherRecord(cfg EvidenceConfig) {
	path := runtimeWatcherRecordPath(cfg.TaskID)
	if path == "" || strings.TrimSpace(cfg.Ticket) == "" || strings.TrimSpace(cfg.PlatformURL) == "" {
		return
	}
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return
	}
	rec := persistedRuntimeWatcher{
		TaskID:       strings.TrimSpace(cfg.TaskID),
		CaseID:       strings.TrimSpace(cfg.CaseID),
		PlatformURL:  strings.TrimSpace(cfg.PlatformURL),
		Ticket:       strings.TrimSpace(cfg.Ticket),
		TraceID:      strings.TrimSpace(cfg.TraceID),
		TLSInsecure:  cfg.TLSInsecure,
		LogServerURL: strings.TrimSpace(cfg.LogServerURL),
		UploadMode:   strings.TrimSpace(cfg.UploadMode),
		NodeIP:       strings.TrimSpace(cfg.NodeIP),
		CustomUI:     strings.TrimSpace(cfg.CustomUI),
		Host:         strings.TrimSpace(cfg.Host),
		SavedAt:      time.Now().UTC(),
	}
	data, err := json.Marshal(rec)
	if err != nil {
		return
	}
	tmpPath := path + ".tmp"
	if err := os.WriteFile(tmpPath, data, 0o600); err != nil {
		return
	}
	_ = os.Rename(tmpPath, path)
}

// deleteRuntimeWatcherRecord 删除已完成/已取消任务的观测持久化记录。
func deleteRuntimeWatcherRecord(taskID string) {
	path := runtimeWatcherRecordPath(taskID)
	if path == "" {
		return
	}
	_ = os.Remove(path)
}

// loadPersistedRuntimeWatchers 读取未过期的持久化观测记录，并顺手清理超期/损坏文件。
func loadPersistedRuntimeWatchers(now time.Time) []persistedRuntimeWatcher {
	dir := runtimeWatcherStoreDir()
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	var records []persistedRuntimeWatcher
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if !strings.HasPrefix(name, runtimeWatcherFilePrefix) || !strings.HasSuffix(name, runtimeWatcherFileSuffix) {
			continue
		}
		fullPath := filepath.Join(dir, name)
		raw, readErr := os.ReadFile(fullPath)
		if readErr != nil {
			continue
		}
		var rec persistedRuntimeWatcher
		if jsonErr := json.Unmarshal(raw, &rec); jsonErr != nil {
			_ = os.Remove(fullPath)
			continue
		}
		if strings.TrimSpace(rec.TaskID) == "" || strings.TrimSpace(rec.Ticket) == "" || strings.TrimSpace(rec.PlatformURL) == "" {
			_ = os.Remove(fullPath)
			continue
		}
		if rec.SavedAt.IsZero() || now.Sub(rec.SavedAt) > runtimeWatcherPersistTTL {
			_ = os.Remove(fullPath)
			continue
		}
		records = append(records, rec)
	}
	return records
}

// RecoverPersistedRuntimeWatchers 在 SSH 会话（重）建立后恢复同节点/同工单的持久化观测协程。
//
// 仅在内存尚未运行同 task_id 的 watcher 时启动，避免与正常前向流程重复创建协程。
func RecoverPersistedRuntimeWatchers(b *session.Hub, s *sshx.SSHSession, traceID, caseID, nodeIP, customUI string) {
	if s == nil {
		return
	}
	targetNode := strings.TrimSpace(nodeIP)
	targetCase := strings.TrimSpace(caseID)
	records := loadPersistedRuntimeWatchers(time.Now().UTC())
	for _, rec := range records {
		if targetNode != "" && rec.NodeIP != "" && rec.NodeIP != targetNode {
			continue
		}
		if targetCase != "" && rec.CaseID != "" && rec.CaseID != targetCase {
			continue
		}
		if _, running := runtimeWatchers.Load(rec.TaskID); running {
			continue
		}
		cfg := rec.toEvidenceConfig()
		if cfg.TraceID == "" {
			cfg.TraceID = traceID
		}
		if cfg.CustomUI == "" {
			cfg.CustomUI = customUI
		}
		evidence.Emit("INFO", "log_collect.runtime_watcher_recovered", "从本地持久化记录恢复后台运行态观测协程", cfg.TraceID, cfg.CaseID, cfg.NodeIP, cfg.CustomUI, map[string]any{
			"task_id": cfg.TaskID, "upload_mode": cfg.UploadMode,
		})
		StartRuntimeWatcher(b, s, nil, cfg)
	}
}
