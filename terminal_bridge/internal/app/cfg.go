package app

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	bruntime "terminal_bridge/internal/shared/runtime"
	"time"
)

const (
	DefaultWSPort        = 9999
	BackupWSPort         = 47324            // 主端口被陌生进程占用时的固定回退端口；与前端探测的已知端口一致
	WebsocketPingInteval = 30 * time.Second // WebSocket 心跳间隔：每 30 秒发送 ping，防止空闲超时断开
	// 输入被丢弃时的提示节流窗口已归 wsctx.InputRejectNoticeInterval：
	// 它约束的是连接级状态 ctx.LastInputRejectAt，由域 handler 直接使用。
)

const (
	// 桌面默认 Origin 必须是显式白名单：浏览器能从任意页面发起本机 WebSocket，
	// 因此不能用通配符把本机 SSH 能力开放给所有站点。
	defaultDesktopAllowedOriginsRaw = "https://acli.sangfor.com.cn:4443,https://acli.sangfor.com.cn:3443,http://hci.local,http://hci.local:4888,http://localhost:5173,http://127.0.0.1:5173,http://localhost:4888,http://127.0.0.1:4888"
	defaultClusterAllowedOriginsRaw = "same-origin"
)

// DefaultDesktopAllowedOrigins 暴露桌面默认白名单，供测试与文档核对；运行期以规范化结果为准。
var DefaultDesktopAllowedOrigins = strings.Split(defaultDesktopAllowedOriginsRaw, ",")

const portBindRetryAttempts = 3

type runtimeConfig struct {
	Mode               string
	ListenAddress      string
	Port               int
	AllowedOrigins     []string
	AllowedOriginsRaw  string
	AllowedHosts       []string
	PairingToken       string
	PairingTokenSource string
}

// BridgeSelfPort 记录启动时最终生效的监听端口，供对端不可达辅助探测回查 bridge 自身 /health/live（修复 E）。
var BridgeSelfPort int

func NormalizeRuntimeConfig(mode, listenAddress string, port int, allowedOrigins string) (runtimeConfig, error) {
	mode = strings.ToLower(strings.TrimSpace(mode))
	if mode == "" {
		mode = bruntime.DesktopMode
	}
	if mode != bruntime.DesktopMode && mode != bruntime.ClusterMode {
		return runtimeConfig{}, fmt.Errorf("不支持的运行模式 %q，仅支持 %s 或 %s", mode, bruntime.DesktopMode, bruntime.ClusterMode)
	}

	listenAddress = strings.TrimSpace(listenAddress)
	if listenAddress == "" {
		if mode == bruntime.ClusterMode {
			listenAddress = "0.0.0.0"
		} else {
			listenAddress = "127.0.0.1"
		}
	}
	if port < 1 || port > 65535 {
		return runtimeConfig{}, fmt.Errorf("监听端口必须在 1-65535 范围内，当前值为 %d", port)
	}

	allowedOrigins = strings.TrimSpace(allowedOrigins)
	if allowedOrigins == "" {
		if mode == bruntime.ClusterMode {
			allowedOrigins = defaultClusterAllowedOriginsRaw
		} else {
			allowedOrigins = defaultDesktopAllowedOriginsRaw
		}
	}
	origins, normalizedOriginsRaw, err := normalizeAllowedOriginList(allowedOrigins)
	if err != nil {
		return runtimeConfig{}, err
	}

	pairingToken := strings.TrimSpace(os.Getenv("HCI_BRIDGE_WS_TOKEN"))
	if strings.ContainsAny(pairingToken, "\r\n\x00") {
		return runtimeConfig{}, fmt.Errorf("HCI_BRIDGE_WS_TOKEN 含控制字符")
	}
	pairingTokenSource := "none"
	if pairingToken != "" {
		pairingTokenSource = "env"
	} else if mode == bruntime.DesktopMode {
		// 桌面桥没有服务端会话可绑定：启动时生成 256 位随机配对令牌，
		// 只经本机 /status（Host + Origin 双重校验）交给平台页面，
		// 任意外部网页既猜不到也读不到。集群模式沿用网关同源鉴权，不强加令牌。
		bytes := make([]byte, 32)
		if _, err := rand.Read(bytes); err != nil {
			return runtimeConfig{}, fmt.Errorf("生成桌面配对令牌失败: %w", err)
		}
		pairingToken = hex.EncodeToString(bytes)
		pairingTokenSource = "generated"
	}
	allowedHosts := []string(nil)
	if mode == bruntime.DesktopMode {
		allowedHosts = desktopAllowedHosts(port)
	}

	return runtimeConfig{
		Mode:               mode,
		ListenAddress:      listenAddress,
		Port:               port,
		AllowedOrigins:     origins,
		AllowedOriginsRaw:  normalizedOriginsRaw,
		AllowedHosts:       allowedHosts,
		PairingToken:       pairingToken,
		PairingTokenSource: pairingTokenSource,
	}, nil
}

func (c runtimeConfig) Address() string {
	return net.JoinHostPort(c.ListenAddress, strconv.Itoa(c.Port))
}

// normalizeAllowedOriginList 把配置解析为规范化 Origin 列表。
// 通配符与畸形 Origin 一律启动期失败，避免运行期出现宽松回显。
func normalizeAllowedOriginList(raw string) ([]string, string, error) {
	origins := make([]string, 0, 4)
	seen := make(map[string]struct{})
	for _, item := range strings.Split(raw, ",") {
		trimmed := strings.TrimSpace(item)
		if trimmed == "" {
			continue
		}
		normalized, err := validateAllowedOrigin(trimmed)
		if err != nil {
			return nil, "", err
		}
		if _, ok := seen[normalized]; ok {
			continue
		}
		seen[normalized] = struct{}{}
		origins = append(origins, normalized)
	}
	if len(origins) == 0 {
		return nil, "", fmt.Errorf("至少需要配置一个允许的 Origin")
	}
	return origins, strings.Join(origins, ","), nil
}

// validateAllowedOrigin 接受 same-origin 或完整的 http/https Origin，拒绝通配符和非 Origin 形式。
func validateAllowedOrigin(raw string) (string, error) {
	item := strings.TrimRight(strings.TrimSpace(raw), "/")
	if item == "*" {
		return "", fmt.Errorf("不允许配置通配符 Origin %q", item)
	}
	if strings.EqualFold(item, "same-origin") {
		return "same-origin", nil
	}
	parsed, err := url.Parse(item)
	if err != nil {
		return "", fmt.Errorf("Origin %q 格式非法: %w", item, err)
	}
	if parsed.User != nil || parsed.Opaque != "" || parsed.Path != "" || parsed.RawQuery != "" || parsed.ForceQuery || parsed.Fragment != "" || parsed.RawFragment != "" {
		return "", fmt.Errorf("Origin %q 不能包含路径、查询、片段或用户信息", item)
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return "", fmt.Errorf("Origin %q 仅支持 http/https", item)
	}
	host := strings.ToLower(strings.TrimSpace(parsed.Host))
	if host == "" || parsed.Hostname() == "" || strings.HasSuffix(host, ":") {
		return "", fmt.Errorf("Origin %q 缺少合法 Host", item)
	}
	if portText := parsed.Port(); portText != "" {
		port, err := strconv.Atoi(portText)
		if err != nil || port < 1 || port > 65535 {
			return "", fmt.Errorf("Origin %q 端口非法", item)
		}
	}
	return scheme + "://" + host, nil
}

// desktopAllowedHosts 构造本机 Host 白名单：仅允许 127.0.0.1/localhost 加当前端口或备用端口。
func desktopAllowedHosts(port int) []string {
	if port < 1 || port > 65535 {
		port = DefaultWSPort
	}
	ports := []int{port, BackupWSPort}
	hosts := []string{"127.0.0.1", "localhost"}
	allowed := make([]string, 0, 4)
	seen := make(map[string]struct{})
	for _, host := range hosts {
		for _, candidatePort := range ports {
			if candidatePort < 1 || candidatePort > 65535 {
				continue
			}
			value := net.JoinHostPort(host, strconv.Itoa(candidatePort))
			if _, ok := seen[value]; ok {
				continue
			}
			seen[value] = struct{}{}
			allowed = append(allowed, value)
		}
	}
	return allowed
}

// isAddressInUse 判断 bind 错误是否为"该地址当前不可绑定"，这是端口自愈
// （存活 Bridge 探测 → 备用端口回退 → fail-fast）的唯一入口判据。
//
// 判定顺序按可靠度排：先取 socket 层 errno，再退回错误文案匹配。
// 只按文案判定是有前车之鉴的：Windows 的 bind 文案由 FormatMessage 本地化，
// 中文系统上是"通常每个套接字地址(协议/网络地址/端口)只允许使用一次。"，
// 英文子串永远匹配不到——历史实现在中文客户机上等于自愈从未生效。
// 更关键的是 WSAEACCES(10013)："An attempt was made to access a socket in a way
// forbidden by its access permissions."，它同样表示"这个地址绑不上"，但文案里
// 没有 "address already in use"，旧逻辑会把它当成不可恢复错误直接 log.Fatalf
// （2026-11-19 客户机 127.0.0.1:9999 被 PID 占用即此形态，表现为双击闪退）。
func isAddressInUse(err error) bool {
	if err == nil {
		return false
	}
	if isPortBindUnavailableErrno(err) {
		return true
	}
	message := strings.ToLower(err.Error())
	return strings.Contains(message, "address already in use") ||
		strings.Contains(message, "only one usage of each socket address") ||
		strings.Contains(message, "forbidden by its access permissions")
}

// listenWithRetry 建立 TCP 监听，对可恢复的"端口占用"做有限次指数退避重试，
// 抹平崩溃重启后的 TIME_WAIT 短暂占用；非占用类错误立即返回不重试。
func listenWithRetry(network, address string, attempts int) (net.Listener, error) {
	var lastErr error
	delay := 200 * time.Millisecond
	for attempt := 0; attempt < attempts; attempt++ {
		listener, err := net.Listen(network, address)
		if err == nil {
			return listener, nil
		}
		lastErr = err
		if !isAddressInUse(err) {
			return nil, err
		}
		if attempt < attempts-1 {
			time.Sleep(delay)
			delay *= 2
		}
	}
	return nil, lastErr
}

// IsLiveBridge 探测给定地址上是否已有一个存活的 terminal_bridge。
// 通过 Bridge 自带的 /health/live 端点判定，用于把"重复启动/上一个没退净"
// 与"陌生进程占用端口"区分开。任何探测失败都安全地视为"非存活 Bridge"。
func IsLiveBridge(address string) bool {
	client := &http.Client{Timeout: 800 * time.Millisecond}
	resp, err := client.Get("http://" + address + "/health/live")
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if err != nil {
		return false
	}
	var payload map[string]any
	if err := json.Unmarshal(body, &payload); err != nil {
		return false
	}
	return fmt.Sprint(payload["status"]) == "ok"
}

// FindPortHolders 尽力探测占用某 TCP 端口的进程 PID，仅用于 fail-fast 诊断提示。
// 跨平台 best-effort：任何失败都返回空切片，绝不阻断启动主流程。
func FindPortHolders(port int) []string {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("netstat", "-ano", "-p", "tcp")
	default:
		cmd = exec.Command("sh", "-c", "lsof -nP -iTCP:"+strconv.Itoa(port)+" -sTCP:LISTEN")
	}
	output, err := cmd.Output()
	if err != nil {
		return nil
	}
	portSuffix := ":" + strconv.Itoa(port)
	seen := make(map[string]struct{})
	holders := make([]string, 0, 4)
	for _, line := range strings.Split(string(output), "\n") {
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		matched := strings.Contains(line, portSuffix)
		if !matched {
			continue
		}
		var pid string
		if runtime.GOOS == "windows" {
			// netstat: Proto Local Foreign State PID —— PID 取行末字段
			if !strings.Contains(strings.ToUpper(line), "LISTENING") {
				continue
			}
			pid = fields[len(fields)-1]
		} else {
			// lsof: COMMAND PID USER ... —— PID 取第二字段
			if len(fields) < 2 {
				continue
			}
			pid = fields[1]
		}
		if pid == "" || pid == "PID" {
			continue
		}
		if _, dup := seen[pid]; !dup {
			seen[pid] = struct{}{}
			holders = append(holders, pid)
		}
	}
	return holders
}

// AcquireListener 按"主端口 → 存活检测幂等 → 备用端口回退 → fail-fast"策略确定监听器。
// allowBackup 为真（默认端口的桌面模式）时，主端口被陌生进程占用则回退到 BackupWSPort；
// 否则或主备皆占时返回错误，由调用方输出诊断并退出。返回值 resolved 为最终生效配置（端口
// 可能已切到备用），alreadyRunning 表示同机已有存活 Bridge（应幂等退出而非报错）。
func AcquireListener(config runtimeConfig, allowBackup bool) (listener net.Listener, resolved runtimeConfig, alreadyRunning bool, err error) {
	resolved = config
	listener, err = listenWithRetry("tcp", config.Address(), portBindRetryAttempts)
	if err == nil {
		return listener, resolved, false, nil
	}
	if !isAddressInUse(err) {
		return nil, resolved, false, err
	}

	// 主端口不可绑定：先判断占用者是否为存活的 Bridge（重复启动场景）。
	if IsLiveBridge(config.Address()) {
		return nil, resolved, true, nil
	}

	if allowBackup && config.Port != BackupWSPort {
		backupConfig := config
		backupConfig.Port = BackupWSPort
		backupListener, backupErr := listenWithRetry("tcp", backupConfig.Address(), portBindRetryAttempts)
		if backupErr == nil {
			return backupListener, backupConfig, false, nil
		}
		if isAddressInUse(backupErr) {
			// 文案用"不可绑定"而非"被占用"：WSAEACCES(10013) 的成因可能是端口落在系统/WinNAT
			// 保留段，此时 netstat 里根本看不到占用者，写"被占用"会把现场引向错误方向。
			return nil, resolved, false, fmt.Errorf("主端口 %d 与备用端口 %d 均不可绑定（被占用或被系统保留）: %w", config.Port, BackupWSPort, backupErr)
		}
		return nil, resolved, false, backupErr
	}

	return nil, resolved, false, fmt.Errorf("端口 %d 不可绑定（被占用或被系统保留）: %w", config.Port, err)
}

// HostAllowed 执行 Host 白名单校验。桌面模式拒绝 DNS rebinding 域名；集群模式要求 Host 非空，
// 具体同源关系由 AllowedOrigin 的 same-origin 分支比较。
func (c runtimeConfig) HostAllowed(requestHost string) bool {
	requestHost = strings.TrimSpace(requestHost)
	if requestHost == "" {
		return false
	}
	if c.Mode != bruntime.DesktopMode {
		return true
	}
	host, portText, err := net.SplitHostPort(requestHost)
	if err != nil {
		return false
	}
	port, err := strconv.Atoi(portText)
	if err != nil || port < 1 || port > 65535 || portText != strconv.Itoa(port) {
		return false
	}
	normalized := net.JoinHostPort(strings.ToLower(strings.Trim(host, "[]")), strconv.Itoa(port))
	hosts := c.AllowedHosts
	if len(hosts) == 0 {
		hosts = desktopAllowedHosts(c.Port)
	}
	for _, allowed := range hosts {
		if strings.EqualFold(normalized, allowed) {
			return true
		}
	}
	return false
}

// AllowedOrigin 返回可精确回显的 Origin；空 Origin、异源、畸形 Origin 与空 Host 均不通过。
func (c runtimeConfig) AllowedOrigin(origin, requestHost string) (string, bool) {
	normalizedOrigin := strings.TrimRight(strings.TrimSpace(origin), "/")
	if normalizedOrigin == "" || requestHost == "" {
		return "", false
	}
	for _, allowed := range c.AllowedOrigins {
		if strings.EqualFold(allowed, "same-origin") {
			parsed, err := url.Parse(normalizedOrigin)
			if err != nil || parsed.User != nil || parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" {
				continue
			}
			scheme := strings.ToLower(parsed.Scheme)
			if (scheme != "http" && scheme != "https") || parsed.Host == "" || !strings.EqualFold(parsed.Host, requestHost) {
				continue
			}
			return normalizedOrigin, true
		}
		if strings.EqualFold(normalizedOrigin, allowed) {
			return allowed, true
		}
	}
	return "", false
}

// OriginAllowed 只判断 Origin 是否允许；空 Origin 不再沿用历史放行逻辑。
func (c runtimeConfig) OriginAllowed(origin, requestHost string) bool {
	_, ok := c.AllowedOrigin(origin, requestHost)
	return ok
}

// PairingTokenValid 用常量时间比较握手令牌，避免通过响应时延逐字节探测令牌。
func (c runtimeConfig) PairingTokenValid(candidate string) bool {
	expected := strings.TrimSpace(c.PairingToken)
	if expected == "" || candidate == "" {
		return false
	}
	if len(expected) != len(candidate) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(expected), []byte(candidate)) == 1
}

// ensureTraceID 保证每条新增拒绝日志都有唯一调用链字段。
func ensureTraceID(traceID string) string {
	traceID = strings.TrimSpace(traceID)
	if traceID != "" {
		return traceID
	}
	return NewConnID()
}
