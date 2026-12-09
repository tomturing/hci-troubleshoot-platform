package terminal

import (
	"fmt"
	"log"
	"net"
	"strings"
	"sync/atomic"
	"time"

	"terminal_bridge/internal/shared/metrics"
	"terminal_bridge/internal/shared/models"
	"terminal_bridge/internal/shared/obslog"
	"terminal_bridge/internal/shared/telemetry"
	"terminal_bridge/internal/sshx"
	"terminal_bridge/internal/sshx/session"
	"terminal_bridge/internal/wsctx"
)

// SessionDeps 是会话族 handler 需要的外部能力。
//
// 为什么用函数而不是让终端域 import 采集域：SPC 还原意图是采集域的语义，
// 终端域只表达「会话已建立，请补做还原」这一意图。反过来 import 会立刻产生
// 域间依赖边，撞 import 门禁禁令 5（基线已清空）。nil 表示不接（测试或未启用）。
type SessionDeps struct {
	RecoverSpcRestore      func(hub *session.Hub, s *sshx.SSHSession, traceID, caseID, nodeIP, customUI string)
	RecoverRuntimeWatchers func(hub *session.Hub, s *sshx.SSHSession, traceID, caseID, nodeIP, customUI string)
}

// SessionRoutes 返回会话族路由：连接建立、键盘输入、命令注入、重连续传、
// 心跳、断开与会话列表。装配层只注入 SessionDeps 并汇总登记（A5）。
func SessionRoutes(deps SessionDeps) []wsctx.Route {
	return []wsctx.Route{
		{Type: "ssh_connect", Handler: func(ctx *wsctx.Context, msg models.InMessage) { handleConnect(ctx, msg, deps) }},
		{Type: "ssh_input", Handler: handleInput},
		{Type: "ssh_resize", Handler: handleResize},
		{Type: "ssh_inject_command", Handler: handleInjectCommand},
		{Type: "resume", Handler: handleResume},
		{Type: "pong", Handler: handlePong},
		{Type: "ssh_disconnect", Handler: handleDisconnect},
		{Type: "list_sessions", Handler: handleListSessions},
	}
}

// validateConnectTarget 在桌面直连下把 bridge 当内网跳板的目标收敛到"非本机、非链路本地"。
// SRC-2026-6673 的 PoC 用 127.0.0.1:2222 证明可借工程师办公机探内网；集群桥由网关
// 同源与 RBAC 约束，不在这里重复限制，避免打断受管 Service 的运维连接。
func validateConnectTarget(restricted bool, host string, port int) error {
	host = strings.TrimSpace(host)
	if host == "" {
		return fmt.Errorf("缺少连接目标")
	}
	if port < 1 || port > 65535 {
		return fmt.Errorf("端口 %d 非法", port)
	}
	if strings.ContainsAny(host, " \t\r\n\x00;&|`$(){}[]<>\"'\\") {
		return fmt.Errorf("目标地址含非法字符")
	}
	if !restricted {
		return nil
	}
	lower := strings.ToLower(host)
	if lower == "localhost" || strings.HasSuffix(lower, ".localhost") {
		return fmt.Errorf("禁止连接本机回环目标")
	}
	ip := net.ParseIP(host)
	if ip == nil {
		return nil
	}
	if ip.IsUnspecified() || ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() {
		return fmt.Errorf("禁止连接回环、链路本地或未指定地址")
	}
	return nil
}

// validateInjectedCommand 只让桌面直连注入平台生成的 acli 命令；任意 shell 命令
// 必须在平台页面走 SSH 终端人工输入，桥不替网页执行第二条命令链。
func validateInjectedCommand(restricted bool, command string) error {
	if strings.TrimSpace(command) == "" {
		return fmt.Errorf("命令为空")
	}
	if len(command) > 16*1024 {
		return fmt.Errorf("命令过长")
	}
	if strings.ContainsAny(command, "\r\n\x00") {
		return fmt.Errorf("命令含控制字符")
	}
	if restricted && !strings.HasPrefix(strings.TrimSpace(command), "acli ") {
		return fmt.Errorf("桌面直连仅允许注入 acli 命令，其它命令请在 SSH 终端手工输入")
	}
	return nil
}

// restrictedSessionAllowed 把桌面直连的会话操作收敛到“本连接绑定工单 + 本连接拥有的会话”。
// 只按 case_id/node_ip 查全局 Hub 会让拿到配对令牌的消息猜中键后打到别人的终端；
// 集群桥仍由网关同源与 RBAC 约束，不在这里重复限制。
func restrictedSessionAllowed(ctx *wsctx.Context, msg models.InMessage, key string, sess *sshx.SSHSession) bool {
	if !ctx.SensitiveRestricted {
		return true
	}
	bound := ctx.Sub.BoundCase()
	if bound == "" || key == "" || sess == nil {
		return false
	}
	if msg.CaseID != "" && msg.CaseID != bound {
		return false
	}
	if key != bound && !strings.HasPrefix(key, bound+"@") {
		return false
	}
	owned := ctx.Owned.Snapshot()[key]
	return owned == sess && ctx.Hub.Get(key) == sess
}

// rejectRestrictedSession 记录并回执被拒绝的会话操作，避免桌面直连的越权输入静默丢失。
func rejectRestrictedSession(ctx *wsctx.Context, msg models.InMessage, inputType string) {
	obslog.Emit("WARN", "ssh_input.scope_rejected", "拒绝桌面直连的跨连接会话输入", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
		"input_type": inputType, "bound_case": ctx.Sub.BoundCase(), "conn_id": ctx.ConnID,
	})
	models.SendMsg(ctx.WS, models.OutMessage{
		Type: "ssh_input_rejected", CaseID: msg.CaseID, Message: "会话不属于当前连接，输入未送达远端",
	})
}

// handleConnect 建立一条到节点的 SSH 会话，并把连接级状态（活跃键、认证快照、
// 工单归属）一并挂到这条 WebSocket 上。
func handleConnect(ctx *wsctx.Context, msg models.InMessage, deps SessionDeps) {
	if err := validateConnectTarget(ctx.SensitiveRestricted, msg.Host, msg.Port); err != nil {
		atomic.AddUint64(&metrics.PromMetrics.SshConnectionErrors, 1)
		obslog.Emit("WARN", "ssh_connect.target_rejected", "SSH 目标未通过安全校验", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
			"host": msg.Host, "port": msg.Port, "error": err.Error(), "conn_id": ctx.ConnID,
		})
		models.SendMsg(ctx.WS, models.OutMessage{
			Type: "ssh_error", CaseID: msg.CaseID, Message: "SSH 目标未通过安全校验", Detail: err.Error(),
		})
		return
	}
	connectCtx, connectSpan := telemetry.StartClient(
		obslog.ContextFromMessage(msg), "terminal_bridge.ssh.connect",
		telemetry.String("case.id", msg.CaseID), telemetry.String("server.Address", msg.Host),
	)
	_ = connectCtx
	key := session.SessionKey(msg.CaseID, msg.NodeIP)
	// 同键覆盖必须走统一销毁入口：否则「旧会话被新连接顶掉」这件事
	// 在日志里完全不可见（只剩两条同键 ssh.connected，无法判断谁活了多久）。
	if old := ctx.Hub.Get(key); old != nil {
		// 长任务进行中禁止腰斩：用户看到"终端断开"就会去重连，而重连必然走到这里。
		// 无条件 destroySession 会把正在进行的 12.8 GiB 拉取直接打断到 needs_reauth，
		// 因此改为只摘表、保留连接，由长任务结束时的自愈逻辑关闭。
		ctx.Life.DestroyOrDetachSession(key, sshx.SessionReasonReconnect, ctx.ConnID)
		ctx.Owned.Remove(key)
	}
	// 如果没指定 nodeIP，也清理默认会话
	if msg.NodeIP == "" {
		defaultKey := session.SessionKey(msg.CaseID, "")
		if old := ctx.Hub.Get(defaultKey); old != nil {
			ctx.Life.DestroyOrDetachSession(defaultKey, sshx.SessionReasonReconnect, ctx.ConnID)
			ctx.Owned.Remove(defaultKey)
		}
	}

	sess, err := sshx.NewSSHSession(msg)
	if err != nil {
		connectSpan.RecordError(err)
		connectSpan.SetStatus(telemetry.StatusError, "ssh_connect_failed")
		connectSpan.End()
		atomic.AddUint64(&metrics.PromMetrics.SshConnectionErrors, 1)
		message, detail := sshx.BuildSSHError(err)
		models.SendMsg(ctx.WS, models.OutMessage{Type: "ssh_error", CaseID: msg.CaseID, Message: message, Detail: detail})
		return
	}
	stdout, err := sess.Start()
	if err != nil {
		connectSpan.RecordError(err)
		connectSpan.SetStatus(telemetry.StatusError, "ssh_start_failed")
		connectSpan.End()
		atomic.AddUint64(&metrics.PromMetrics.SshConnectionErrors, 1)
		sess.Close()
		message, detail := sshx.BuildSSHError(err)
		models.SendMsg(ctx.WS, models.OutMessage{Type: "ssh_error", CaseID: msg.CaseID, Message: message, Detail: detail})
		return
	}
	ctx.Hub.Set(key, sess)
	connectSpan.End()
	atomic.AddUint64(&metrics.PromMetrics.SshConnectionsTotal, 1)
	ctx.Owned.Set(key, sess)
	// 启动应用层保活：终端空闲、日志采集长跑期间都要能尽早发现半开连接。
	sess.StartKeepAlive(sshx.SshKeepAliveInterval())
	// 本连接的键盘输入默认落到刚建立的这个会话（键含 @nodeIP）
	ctx.ActiveKey = key
	// 保存认证信息，供后续自动连接其他节点使用
	ctx.Hub.SetLastAuth(msg.CaseID, msg)
	// 归属工单并回放近期日志（异常重传）
	ctx.Sub.BindCase(msg.CaseID)
	models.SendMsg(ctx.WS, models.OutMessage{Type: "ssh_connected", CaseID: msg.CaseID, CustomUI: ctx.CUI})
	// 会话建立事件与会话销毁事件成对出现：只有销毁没有建立时，
	// 无法区分「会话从没建过」和「建了又被清掉」——这两种处置完全不同。
	session.LogCreated(sess, key, ctx.ConnID, ctx.Role, "ssh_connect")
	obslog.Emit("INFO", "ssh.connected", "SSH 认证成功", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
		"user": msg.Username, "host": msg.Host, "port": msg.Port, "key": key,
		"conn_id": ctx.ConnID, "ctx.Role": ctx.Role,
	})
	// 抗崩溃（收口设计 §3.2）：bridge 重启后 spc 终态还原的 watcher 没了，
	// 凭持久意图账本把原件放回去。放进协程：集合性还原可能几十秒，
	// 不能阻塞连接回包；无意图时几乎零开销。
	if deps.RecoverSpcRestore != nil {
		go deps.RecoverSpcRestore(ctx.Hub, sess, msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI)
	}
	// bridge 重启后自动恢复同节点/同工单的后台运行态观测协程，避免用户关闭页面后 S4 进度断更。
	if deps.RecoverRuntimeWatchers != nil {
		go deps.RecoverRuntimeWatchers(ctx.Hub, sess, msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI)
	}

	caseID := msg.CaseID
	On_output_start(sess, ctx.WS, stdout, caseID, func(reason string) {
		if reason == sshx.SessionReasonRemoteEOF {
			ctx.Life.DestroySession(key, sshx.SessionReasonRemoteEOF, "")
			ctx.Owned.Remove(key)
			return
		}
		ctx.Hub.Remove(key)
		ctx.Owned.Remove(key)
	})
}

func handleInput(ctx *wsctx.Context, msg models.InMessage) {
	s, key := ctx.Hub.ResolveInput(msg, ctx.ActiveKey, ctx.Owned)
	if s == nil {
		// 以前这里查不到会话就静默返回，表现为"字打进去了、什么都不到、日志也干净"。
		// 现在必须留痕：先入库，再（节流）提示前端，避免再次无声无息。
		if ctx.LastInputRejectAt.IsZero() || time.Since(ctx.LastInputRejectAt) >= wsctx.InputRejectNoticeInterval {
			ctx.LastInputRejectAt = time.Now()
			obslog.Emit("ERROR", "ssh_input.session_missing", "SSH 会话不存在，键盘输入已丢弃", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
				"input_type": "ssh_input", "active_key": ctx.ActiveKey,
				"exact_key": session.SessionKey(msg.CaseID, msg.NodeIP), "data_len": len(msg.Data),
			})
			models.SendMsg(ctx.WS, models.OutMessage{
				Type:    "ssh_input_rejected",
				CaseID:  msg.CaseID,
				Message: "SSH 会话不存在，输入未送达远端（请重新连接终端）",
			})
		}
		return
	}
	if !restrictedSessionAllowed(ctx, msg, key, s) {
		rejectRestrictedSession(ctx, msg, "ssh_input")
		return
	}
	if key != session.SessionKey(msg.CaseID, "") && key != session.SessionKey(msg.CaseID, msg.NodeIP) {
		log.Printf("[Bridge] ssh_input 兜底命中会话: case=%s key=%s active=%s", msg.CaseID, key, ctx.ActiveKey)
	}
	// 键盘输入本身就是最强的使用证据：用户刚敲过键，shell 被 TMOUT 踢掉时
	// 必须重建而不是判"已断开"，否则"敲完命令去查资料"必然换来一次重连。
	s.MarkBusy()
	s.Send(msg.Data)
}

// handleResize 将前端 xterm 窗口尺寸同步给远端交互式 PTY（SIGWINCH）。
// 仅更新活动交互 shell 的 PTY 尺寸，不影响 Agent 隔离 exec 通道；旧版 bridge 会静默忽略此消息。
func handleResize(ctx *wsctx.Context, msg models.InMessage) {
	_, span := telemetry.Start(
		obslog.ContextFromMessage(msg), "terminal_bridge.ssh.resize",
		telemetry.String("case.id", msg.CaseID),
		telemetry.Int("pty.cols", msg.Cols),
		telemetry.Int("pty.rows", msg.Rows),
	)
	defer span.End()

	if err := sshx.ValidatePtySize(msg.Cols, msg.Rows); err != nil {
		atomic.AddUint64(&metrics.PromMetrics.SshResizeErrors, 1)
		span.RecordError(err)
		span.SetStatus(telemetry.StatusError, "invalid_pty_size")
		obslog.Emit("WARN", "ssh_resize.rejected", "终端窗口尺寸非法，已忽略", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
			"cols": msg.Cols, "rows": msg.Rows, "error": err.Error(),
		})
		return
	}

	s, key := ctx.Hub.ResolveInput(msg, ctx.ActiveKey, ctx.Owned)
	if s == nil {
		atomic.AddUint64(&metrics.PromMetrics.SshResizeErrors, 1)
		span.SetStatus(telemetry.StatusError, "session_missing")
		obslog.Emit("WARN", "ssh_resize.session_missing", "SSH 会话不存在，忽略窗口尺寸同步", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
			"cols": msg.Cols, "rows": msg.Rows, "active_key": ctx.ActiveKey,
		})
		return
	}
	if !restrictedSessionAllowed(ctx, msg, key, s) {
		rejectRestrictedSession(ctx, msg, "ssh_resize")
		return
	}

	atomic.AddUint64(&metrics.PromMetrics.SshResizeTotal, 1)
	if err := s.Resize(msg.Cols, msg.Rows); err != nil {
		atomic.AddUint64(&metrics.PromMetrics.SshResizeErrors, 1)
		span.RecordError(err)
		span.SetStatus(telemetry.StatusError, "window_change_failed")
		obslog.Emit("WARN", "ssh_resize.failed", "远端 PTY 窗口尺寸同步失败", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
			"key": key, "cols": msg.Cols, "rows": msg.Rows, "error": err.Error(),
		})
		return
	}

	obslog.Emit("DEBUG", "ssh_resize.ok", "已同步远端 PTY 窗口尺寸", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
		"key": key, "cols": msg.Cols, "rows": msg.Rows,
	})
}

func handleInjectCommand(ctx *wsctx.Context, msg models.InMessage) {
	if err := validateInjectedCommand(ctx.SensitiveRestricted, msg.Command); err != nil {
		obslog.Emit("WARN", "ssh_inject_command.rejected", "SSH 命令注入被拒绝", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
			"error": err.Error(), "command_len": len(msg.Command), "conn_id": ctx.ConnID,
		})
		models.SendMsg(ctx.WS, models.OutMessage{
			Type: "ssh_input_rejected", CaseID: msg.CaseID, Message: "命令未送达远端：" + err.Error(),
		})
		return
	}
	s, key := ctx.Hub.ResolveInput(msg, ctx.ActiveKey, ctx.Owned)
	if s == nil {
		if ctx.LastInputRejectAt.IsZero() || time.Since(ctx.LastInputRejectAt) >= wsctx.InputRejectNoticeInterval {
			ctx.LastInputRejectAt = time.Now()
			obslog.Emit("ERROR", "ssh_input.session_missing", "SSH 会话不存在，命令注入已丢弃", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
				"input_type": "ssh_inject_command", "active_key": ctx.ActiveKey,
				"exact_key": session.SessionKey(msg.CaseID, msg.NodeIP),
			})
			models.SendMsg(ctx.WS, models.OutMessage{
				Type:    "ssh_input_rejected",
				CaseID:  msg.CaseID,
				Message: "SSH 会话不存在，命令未送达远端（请重新连接终端）",
			})
		}
		return
	}
	if !restrictedSessionAllowed(ctx, msg, key, s) {
		rejectRestrictedSession(ctx, msg, "ssh_inject_command")
		return
	}
	if key != session.SessionKey(msg.CaseID, "") && key != session.SessionKey(msg.CaseID, msg.NodeIP) {
		log.Printf("[Bridge] ssh_inject_command 兜底命中会话: case=%s key=%s active=%s", msg.CaseID, key, ctx.ActiveKey)
	}
	s.InjectCommand(msg.Command)
}

func handleResume(ctx *wsctx.Context, msg models.InMessage) {
	// SRC-2026-6673：resume 会绑定日志回放归属；不能让同一条连接随意换工单，
	// 否则攻击者可借别人已登录的连接读取另一工单的历史证据。
	if bound := ctx.Sub.BoundCase(); bound != "" && msg.CaseID != "" && bound != msg.CaseID {
		obslog.Emit("WARN", "resume.case_mismatch", "拒绝跨工单 resume", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{
			"bound_case": bound, "conn_id": ctx.ConnID,
		})
		return
	}
	// P0-2: 浏览器重连时触发历史日志回放
	if msg.CaseID != "" {
		ctx.Sub.BindCase(msg.CaseID)
		models.SendMsg(ctx.WS, models.OutMessage{Type: "resumed", CaseID: msg.CaseID, TraceID: msg.TraceID, CustomUI: ctx.CUI})
		log.Printf("[Bridge] 收到 resume 信号: case=%s 触发日志回放", msg.CaseID)
	}
}

func handlePong(ctx *wsctx.Context, msg models.InMessage) {
	// WebSocket 保活心跳响应：客户端回复 pong，连接保持活跃
	// 不需要特殊处理，只需确保消息被识别即可
}

func handleDisconnect(ctx *wsctx.Context, msg models.InMessage) {
	// 关闭当前 WebSocket 所拥有的该工单全部会话，防止自动节点会话泄漏。
	for key, owned := range ctx.Owned.DrainCase(msg.CaseID) {
		if current := ctx.Hub.Get(key); current == owned {
			// 显式断开与"页面被关掉"在日志里必须区分：前者是用户意图，
			// 后者是事故；两者都走同一入口，靠 reason 区分。
			ctx.Life.DestroySession(key, sshx.SessionReasonClientDisconnect, ctx.ConnID)
		}
	}
	models.SendMsg(ctx.WS, models.OutMessage{Type: "ssh_disconnected", CaseID: msg.CaseID})
}

func handleListSessions(ctx *wsctx.Context, msg models.InMessage) {
	// 管理端枚举「custom-ui + bridge 已登录」的环境；只回会话摘要，不回凭据。
	obslog.Emit("INFO", "session.list", "管理端查询已登录 SSH 会话", msg.TraceID, msg.CaseID, msg.NodeIP, ctx.CUI, map[string]any{})
	models.SendMsg(ctx.WS, models.OutMessage{
		Type: "list_sessions_result", CaseID: msg.CaseID,
		Sessions: ctx.Hub.List(), TraceID: msg.TraceID, CustomUI: ctx.CUI,
	})
}
