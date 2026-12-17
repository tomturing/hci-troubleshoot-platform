package app

import (
	"encoding/json"
	"fmt"
	"golang.org/x/net/websocket"
	"io"
	"log"
	"net/http"
	"strings"
	"sync/atomic"
	"terminal_bridge/internal/shared/metrics"
	"terminal_bridge/internal/shared/obslog"
	bruntime "terminal_bridge/internal/shared/runtime"
)

// wsMaxPayloadBytes 是单条 WebSocket 帧上限。
//
// 双架构 8MiB 二进制脚本经 base64 与 JSON 包装后约 21.4MiB，x/net 默认
// 32MiB 在叠加场景清单/证据字段或第二份脚本时会触发 ErrFrameTooLarge 并断连；
// 提到 64MiB 给单脚本与多脚本组合留余量。
const wsMaxPayloadBytes = 64 << 20

func (b *Bridge) corsWebSocketHandler(config runtimeConfig) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		// 第一层：Host 必须是本机回环（桌面）或非空同源 Host（集群），否则 DNS rebinding
		// 可以把任意域名指向 127.0.0.1，让浏览器的同源策略替攻击者背书。
		if !config.HostAllowed(r.Host) {
			obslog.Emit("WARNING", "websocket.host_rejected", "拒绝非授权 Host 的 WebSocket 请求", "", "", "", CustomUIHost(origin), map[string]any{
				"origin": origin,
				"host":   r.Host,
				"mode":   config.Mode,
			})
			http.Error(w, "host not allowed", http.StatusForbidden)
			return
		}
		// 第二层：显式 Origin 白名单；回显值必须来自白名单规范化结果，
		// 不能把请求里的任意字符串或 "*" 原样写回响应。
		responseOrigin, allowed := config.AllowedOrigin(origin, r.Host)
		if !allowed {
			obslog.Emit("WARNING", "websocket.origin_rejected", "拒绝非授权 Origin 的 WebSocket 请求", "", "", "", CustomUIHost(origin), map[string]any{
				"origin": origin,
				"host":   r.Host,
				"mode":   config.Mode,
			})
			http.Error(w, "origin not allowed", http.StatusForbidden)
			return
		}
		// 第三层：配对令牌。桌面每次启动生成随机值；集群仅在显式配置时要求，
		// 避免给既有同源管理台增加无谓的部署开关。
		pairingVerified := false
		if config.PairingToken != "" {
			candidate := r.URL.Query().Get("token")
			if candidate == "" {
				candidate = r.Header.Get("X-HCI-Bridge-Token")
			}
			pairingVerified = config.PairingTokenValid(candidate)
			if !pairingVerified {
				obslog.Emit("WARNING", "websocket.pairing_rejected", "拒绝配对令牌缺失或错误的 WebSocket 请求", "", "", "", CustomUIHost(responseOrigin), map[string]any{
					"host": r.Host, "mode": config.Mode, "source": config.PairingTokenSource,
				})
				http.Error(w, "pairing token required", http.StatusForbidden)
				return
			}
		}
		w.Header().Set("Access-Control-Allow-Origin", responseOrigin)
		w.Header().Set("Access-Control-Allow-Private-Network", "true")
		w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-HCI-Bridge-Token")
		if r.Method == "OPTIONS" {
			log.Printf("[Bridge] CORS 预检请求: origin=%s path=%s", responseOrigin, r.URL.Path)
			w.WriteHeader(http.StatusOK)
			return
		}
		log.Printf("[Bridge] WebSocket 请求: origin=%s method=%s", responseOrigin, r.Method)
		wsServer := websocket.Server{
			Handshake: func(cfg *websocket.Config, req *http.Request) error {
				// 与 websocket.Handler 默认行为保持一致：解析并拒绝空 Origin。
				// Origin/Host/配对令牌的准入校验已在上方三层完成。
				var err error
				cfg.Origin, err = websocket.Origin(cfg, req)
				if err == nil && cfg.Origin == nil {
					return fmt.Errorf("null origin")
				}
				return err
			},
			Handler: websocket.Handler(func(ws *websocket.Conn) {
				ws.MaxPayloadBytes = wsMaxPayloadBytes
				atomic.AddInt64(&activeWebSockets, 1)
				defer atomic.AddInt64(&activeWebSockets, -1)
				WSHandlerFunc(b, ws, responseOrigin, WSAuthInfo{
					PairingVerified:     pairingVerified,
					SensitiveRestricted: config.Mode == bruntime.DesktopMode,
				})
			}),
		}
		wsServer.ServeHTTP(w, r)
	})
}

// CustomUIHost 从完整 Origin 中提取可识别的标识（去 scheme），用于日志标签与回采关联。
func CustomUIHost(origin string) string {
	if origin == "" || origin == "*" {
		return "unknown"
	}
	o := origin
	if i := strings.Index(o, "://"); i >= 0 {
		o = o[i+3:]
	}
	return o
}

// P2-8: Prometheus 指标（简化实现 - 无外部依赖）
var (
	activeWebSockets int64
)

func prometheusLabelValue(value string) string {
	value = strings.ReplaceAll(value, `\`, `\\`)
	value = strings.ReplaceAll(value, `"`, `\"`)
	return strings.ReplaceAll(value, "\n", `\n`)
}

func getPrometheusMetrics(bridge *Bridge, config runtimeConfig) string {
	bridgeState := bridge.status()
	logState := obslog.DefaultHub.Status()
	return fmt.Sprintf(`# HELP bridge_logs_collected_total Total logs collected
# TYPE bridge_logs_collected_total counter
bridge_logs_collected_total %d

# HELP bridge_logs_collect_errors_total Total log collection errors
# TYPE bridge_logs_collect_errors_total counter
bridge_logs_collect_errors_total %d

# HELP bridge_logs_replayed_total Total logs replayed on resume/restart
# TYPE bridge_logs_replayed_total counter
bridge_logs_replayed_total %d

# HELP bridge_logs_dropped_total Total logs dropped by ring buffer or pending queue
# TYPE bridge_logs_dropped_total counter
bridge_logs_dropped_total %d

# HELP bridge_exec_commands_total Total commands executed
# TYPE bridge_exec_commands_total counter
bridge_exec_commands_total %d

# HELP bridge_exec_command_errors_total Total command execution errors
# TYPE bridge_exec_command_errors_total counter
bridge_exec_command_errors_total %d

# HELP bridge_ssh_connections_total Total SSH connections
# TYPE bridge_ssh_connections_total counter
bridge_ssh_connections_total %d

# HELP bridge_ssh_connection_errors_total Total SSH connection errors
# TYPE bridge_ssh_connection_errors_total counter
bridge_ssh_connection_errors_total %d

# HELP bridge_ssh_resize_total Total SSH PTY window resize requests
# TYPE bridge_ssh_resize_total counter
bridge_ssh_resize_total %d

# HELP bridge_ssh_resize_errors_total Total SSH PTY window resize errors
# TYPE bridge_ssh_resize_errors_total counter
bridge_ssh_resize_errors_total %d

# HELP bridge_vm_console_ops_total Total VM console fixed operations executed
# TYPE bridge_vm_console_ops_total counter
bridge_vm_console_ops_total %d

# HELP bridge_vm_console_op_errors_total Total VM console fixed operation errors
# TYPE bridge_vm_console_op_errors_total counter
bridge_vm_console_op_errors_total %d

# HELP bridge_sftp_downloads_total Total remote file downloads started via SFTP panel
# TYPE bridge_sftp_downloads_total counter
bridge_sftp_downloads_total %d

# HELP bridge_sftp_download_errors_total Total remote file downloads that ended in error
# TYPE bridge_sftp_download_errors_total counter
bridge_sftp_download_errors_total %d

# HELP bridge_process_up Whether the terminal_bridge process is serving requests
# TYPE bridge_process_up gauge
bridge_process_up 1

# HELP bridge_build_info Build and runtime information for terminal_bridge
# TYPE bridge_build_info gauge
bridge_build_info{version="%s",commit="%s",mode="%s"} 1

# HELP bridge_websocket_connections_active Current browser WebSocket connections
# TYPE bridge_websocket_connections_active gauge
bridge_websocket_connections_active %d

# HELP bridge_ssh_sessions_active Current active SSH Sessions
# TYPE bridge_ssh_sessions_active gauge
bridge_ssh_sessions_active %d

# HELP bridge_log_subscribers_active Current log collection subscribers
# TYPE bridge_log_subscribers_active gauge
bridge_log_subscribers_active %d

# HELP bridge_log_buffer_entries Current entries in the in-memory log replay buffer
# TYPE bridge_log_buffer_entries gauge
bridge_log_buffer_entries %d

# HELP bridge_log_pending_entries Current log entries waiting for collection
# TYPE bridge_log_pending_entries gauge
bridge_log_pending_entries %d

# HELP bridge_log_file_bytes Current persisted bridge log file size in bytes
# TYPE bridge_log_file_bytes gauge
bridge_log_file_bytes %d
`,
		atomic.LoadUint64(&metrics.PromMetrics.LogsCollectedTotal),
		atomic.LoadUint64(&metrics.PromMetrics.LogsCollectErrors),
		atomic.LoadUint64(&metrics.PromMetrics.LogsReplayedTotal),
		atomic.LoadUint64(&metrics.PromMetrics.LogsDroppedTotal),
		atomic.LoadUint64(&metrics.PromMetrics.ExecCommandsTotal),
		atomic.LoadUint64(&metrics.PromMetrics.ExecCommandErrors),
		atomic.LoadUint64(&metrics.PromMetrics.SshConnectionsTotal),
		atomic.LoadUint64(&metrics.PromMetrics.SshConnectionErrors),
		atomic.LoadUint64(&metrics.PromMetrics.SshResizeTotal),
		atomic.LoadUint64(&metrics.PromMetrics.SshResizeErrors),
		atomic.LoadUint64(&metrics.PromMetrics.VmConsoleOpsTotal),
		atomic.LoadUint64(&metrics.PromMetrics.VmConsoleOpErrors),
		atomic.LoadUint64(&metrics.PromMetrics.SftpDownloadsTotal),
		atomic.LoadUint64(&metrics.PromMetrics.SftpDownloadErrors),
		prometheusLabelValue(GetVersion()),
		prometheusLabelValue(CommitIDFunc()),
		prometheusLabelValue(config.Mode),
		atomic.LoadInt64(&activeWebSockets),
		bridgeState.ActiveSessions,
		logState.Subscribers,
		logState.BufferedLogs,
		logState.PendingLogs,
		logState.LogFileBytes,
	)
}

type serviceStatus struct {
	Status        string              `json:"status"`
	Service       string              `json:"service"`
	Version       string              `json:"version"`
	Commit        string              `json:"commit"`
	BuildTime     string              `json:"build_time"`
	Mode          string              `json:"mode"`
	ListenAddress string              `json:"listen_address"`
	WebSockets    int64               `json:"websocket_connections"`
	Bridge        bridgeStatus        `json:"bridge"`
	Logs          obslog.LogHubStatus `json:"logs"`
	// obslog.LogUpload 暴露日志直传状态：现场第一句话往往是"到底有没有直传"，
	// 没有这个字段就只能靠猜（浏览器关掉后是否还有日志进来）。
	LogUpload map[string]any `json:"log_upload"`
	// PairingToken 只在桌面模式的 /status 返回：页面据此建立本机 WS，
	// health/metrics 永远不携带它，避免令牌被探测脚本批量捞走。
	PairingToken string `json:"pairing_token,omitempty"`
}

func buildServiceStatus(bridge *Bridge, config runtimeConfig) serviceStatus {
	pairingToken := ""
	if config.Mode == bruntime.DesktopMode {
		pairingToken = config.PairingToken
	}
	return serviceStatus{
		Status:        "ok",
		Service:       "terminal_bridge",
		Version:       GetVersion(),
		Commit:        CommitIDFunc(),
		BuildTime:     BuildTimeFunc(),
		Mode:          config.Mode,
		ListenAddress: config.Address(),
		WebSockets:    atomic.LoadInt64(&activeWebSockets),
		Bridge:        bridge.status(),
		Logs:          obslog.DefaultHub.Status(),
		LogUpload:     obslog.LogUploadStats(),
		PairingToken:  pairingToken,
	}
}

func writeJSON(w http.ResponseWriter, statusCode int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(statusCode)
	if err := json.NewEncoder(w).Encode(payload); err != nil {
		atomic.AddUint64(&metrics.PromMetrics.LogsCollectErrors, 1)
	}
}

func NewHTTPHandler(bridge *Bridge, config runtimeConfig) http.Handler {
	mux := http.NewServeMux()
	liveHandler := func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}
	readyHandler := func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ready"})
	}
	statusHandler := func(w http.ResponseWriter, r *http.Request) {
		// /status 是桌面配对令牌的唯一出口：必须限制 Host，并且只把 CORS
		// 回给白名单 Origin；否则任意页面都能读走令牌，握手鉴权将形同虚设。
		if !config.HostAllowed(r.Host) {
			http.Error(w, "host not allowed", http.StatusForbidden)
			return
		}
		if responseOrigin, ok := config.AllowedOrigin(r.Header.Get("Origin"), r.Host); ok {
			w.Header().Set("Access-Control-Allow-Origin", responseOrigin)
		}
		writeJSON(w, http.StatusOK, buildServiceStatus(bridge, config))
	}
	metricsHandler := func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
		_, _ = io.WriteString(w, getPrometheusMetrics(bridge, config))
	}

	// Service 内部路径与 Ingress 保留前缀后的外部路径同时可用。
	for _, path := range []string{"/health/live", "/terminal-bridge/health/live"} {
		mux.HandleFunc(path, liveHandler)
	}
	for _, path := range []string{"/health/ready", "/terminal-bridge/health/ready"} {
		mux.HandleFunc(path, readyHandler)
	}
	for _, path := range []string{"/status", "/terminal-bridge/status"} {
		mux.HandleFunc(path, statusHandler)
	}
	for _, path := range []string{"/metrics", "/terminal-bridge/metrics"} {
		mux.HandleFunc(path, metricsHandler)
	}
	mux.Handle("/", bridge.corsWebSocketHandler(config))
	return mux
}

// buildDate 取版本时间的日期部分（YYYY-MM-DD）；长度不足时原样返回。
