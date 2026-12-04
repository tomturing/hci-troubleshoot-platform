package sshx

// classify.go —— SSH 失败分类与文本截断工具（自 exec.go 随域迁入）。

import "strings"

func summarizeSSHDetail(output string) string {
	cleaned := strings.ReplaceAll(output, "\r", "")
	cleaned = strings.TrimSpace(cleaned)
	if cleaned == "" {
		return ""
	}
	lines := strings.Split(cleaned, "\n")
	if len(lines) > 8 {
		lines = lines[len(lines)-8:]
	}
	compact := strings.TrimSpace(strings.Join(lines, "\n"))
	if len(compact) > 600 {
		compact = compact[len(compact)-600:]
	}
	return compact
}

// sshFailureSignal 是一条 SSH 失败判据。
//
// credential 标记"这条失败说明凭据被节点拒绝"：它决定自动重连还有没有意义——
// 被拒是确定结论（再等也不会好，必须请人重新连接），网络不可达只是"此刻连不上"。
// 两者混在一起会让弱网抖动被当成密码错误，或者反过来让真失效的密码无限重连。
type sshFailureSignal struct {
	patterns   []string
	message    string
	credential bool
}

var sshFailureSignals = []sshFailureSignal{
	{[]string{"could not resolve hostname", "name or service not known", "temporary failure in name resolution"}, "主机地址无法解析", false},
	{[]string{"no route to host", "network is unreachable"}, "无法到达目标主机", false},
	{[]string{"connection refused"}, "目标主机拒绝连接", false},
	{[]string{"connection timed out", "operation timed out", "i/o timeout"}, "连接远程主机超时", false},
	{[]string{"connection reset by peer"}, "连接被远端重置", false},
	{[]string{"kex_exchange_identification", "banner exchange"}, "SSH 握手失败", false},
	{[]string{"connection closed by remote host"}, "远端主机主动关闭了连接", false},
	{[]string{"host key verification failed"}, "主机指纹校验失败", true},
	{[]string{"permission denied (publickey)", "sign_and_send_pubkey", "load key", "invalid format", "error in libcrypto"}, "私钥认证失败", true},
	{[]string{"enter passphrase for key", "bad passphrase", "incorrect passphrase"}, "当前不支持带口令的私钥或口令错误", true},
	{[]string{"no supported authentication methods available"}, "目标主机不接受当前认证方式", true},
	{[]string{"verification code", "one-time password", "keyboard-interactive", "mfa", "duo two-factor", "otp"}, "当前不支持多因素认证", true},
	{[]string{"account is locked", "account locked", "account is disabled", "user not allowed", "not allowed because"}, "账号不可用", true},
	{[]string{"password expired", "must change your password", "change of password required"}, "账号密码已过期，当前不支持改密流程", true},
	{[]string{"this account is currently not available"}, "登录成功但账号无可用 Shell", true},
	{[]string{"too many authentication failures"}, "认证失败次数过多", true},
	// Go 的 ssh 库在认证被拒时只给 "attempted methods [...]" 这一种线索，
	// 不会出现 OpenSSH 的 "Permission denied (publickey)"。它列出的方法就是
	// 用户该去核对的那一类凭据，所以按它细分——否则用户会被引导去改错东西。
	{[]string{"attempted methods [none publickey]"}, "私钥认证失败", true},
	{[]string{"attempted methods [none password]"}, "用户名或密码错误", true},
	// 混合方式（密码与私钥都试过）无法归到单一凭据，只保证不读成"网络抖动"。
	// 文案刻意中性：不指认具体是哪一半错了。
	{[]string{"unable to authenticate", "no supported methods remain"}, "SSH 认证被拒绝", true},
	{[]string{"permission denied", "authentication failed", "access denied"}, "用户名或密码错误", true},
	// "handshake failed" 放在最后：Go 的 ssh 库用它包装**所有**建连错误，
	// 包括认证被拒（"ssh: handshake failed: ssh: unable to authenticate ..."）。
	// 放在前面会让认证失败一律显示成"握手失败"，用户会去查网络和节点 sshd，
	// 而真正要做的是核对用户名/密码（2026-12-04 单测实测暴露）。
	{[]string{"handshake failed"}, "SSH 握手失败", false},
}

func classifySSHFailure(output string) (string, string, bool) {
	text := strings.ToLower(output)
	detail := summarizeSSHDetail(output)
	for _, failure := range sshFailureSignals {
		for _, pattern := range failure.patterns {
			if strings.Contains(text, pattern) {
				return failure.message, detail, true
			}
		}
	}
	return "", detail, false
}

// ClassifySSHFailureForTest 暴露 classifySSHFailure 给外部测试包，仅供单测断言文案。
// 生产路径请用 BuildSSHError：它已经把 detail 截断与兜底文案一并处理。
func ClassifySSHFailureForTest(output string) (string, string, bool) {
	return classifySSHFailure(output)
}

// IsCredentialRejected 报告 SSH 失败是否属于"凭据被节点拒绝"。
//
// 供自动重连判定：被拒说明已存的用户名/密码/私钥不再有效，再重连也只会得到
// 同一个结论，必须请人重新连接并输入新凭据。网络类失败则相反——等链路恢复即可。
// 未命中任何判据时返回 false：不认识的失败按"可能只是抖动"处理，
// 让它走退避重连，而不是替用户下一个"密码错了"的结论。
func IsCredentialRejected(err error) bool {
	if err == nil {
		return false
	}
	text := strings.ToLower(err.Error())
	for _, signal := range sshFailureSignals {
		if !signal.credential {
			continue
		}
		for _, pattern := range signal.patterns {
			if strings.Contains(text, pattern) {
				return true
			}
		}
	}
	return false
}

func TruncateString(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen] + "..."
}
