package sshx

// classify.go —— SSH 失败分类与文本截断工具（自 exec.go 随域迁入）。

import "strings"

// sshCredentialRejectionPatterns 是"已保存的 SSH 凭据不可能再成功"的可观测文本判据。
//
// 只用于自动重连的分流：命中即请人重新输入凭据，未命中（网络超时、reset、MAC 错误）
// 一律按"此刻连不上"退避重试。x/crypto/ssh 会把认证失败包装成
// "ssh: handshake failed: ssh: unable to authenticate ..."，所以通用认证判据必须
// 排在泛化的 handshake 文案之前单独识别。
var sshCredentialRejectionPatterns = []string{
	"unable to authenticate",
	"no supported methods remain",
	"no supported authentication methods available",
	"attempted methods [",
	"permission denied",
	"authentication failed",
	"access denied",
	"sign_and_send_pubkey",
	"load key",
	"invalid format",
	"error in libcrypto",
	"bad passphrase",
	"incorrect passphrase",
	"enter passphrase for key",
	"keyboard-interactive",
	"verification code",
	"one-time password",
	"duo two-factor",
	"mfa",
	"otp",
	"account is locked",
	"account locked",
	"account is disabled",
	"user not allowed",
	"password expired",
	"must change your password",
	"change of password required",
	"too many authentication failures",
	"host key verification failed",
}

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

func classifySSHFailure(output string) (string, string, bool) {
	text := strings.ToLower(output)
	detail := summarizeSSHDetail(output)
	failures := []struct {
		patterns []string
		message  string
	}{
		{[]string{"could not resolve hostname", "name or service not known", "temporary failure in name resolution"}, "主机地址无法解析"},
		{[]string{"no route to host", "network is unreachable"}, "无法到达目标主机"},
		{[]string{"connection refused"}, "目标主机拒绝连接"},
		{[]string{"connection timed out", "operation timed out"}, "连接远程主机超时"},
		{[]string{"connection reset by peer"}, "连接被远端重置"},
		{[]string{"kex_exchange_identification", "banner exchange", "handshake failed"}, "SSH 握手失败"},
		{[]string{"connection closed by remote host"}, "远端主机主动关闭了连接"},
		{[]string{"host key verification failed"}, "主机指纹校验失败"},
		{[]string{"permission denied (publickey)", "sign_and_send_pubkey", "load key", "invalid format", "error in libcrypto"}, "私钥认证失败"},
		{[]string{"enter passphrase for key", "bad passphrase", "incorrect passphrase"}, "当前不支持带口令的私钥或口令错误"},
		{[]string{"no supported authentication methods available"}, "目标主机不接受当前认证方式"},
		{[]string{"verification code", "one-time password", "keyboard-interactive", "mfa", "duo two-factor", "otp"}, "当前不支持多因素认证"},
		{[]string{"account is locked", "account locked", "account is disabled", "user not allowed", "not allowed because"}, "账号不可用"},
		{[]string{"password expired", "must change your password", "change of password required"}, "账号密码已过期，当前不支持改密流程"},
		{[]string{"this account is currently not available"}, "登录成功但账号无可用 Shell"},
		{[]string{"too many authentication failures"}, "认证失败次数过多"},
		{[]string{"permission denied", "authentication failed", "access denied"}, "用户名或密码错误"},
	}

	for _, failure := range failures {
		for _, pattern := range failure.patterns {
			if strings.Contains(text, pattern) {
				return failure.message, detail, true
			}
		}
	}
	return "", detail, false
}

// IsCredentialRejected 判断 SSH 建连失败是否说明已保存的凭据被节点拒绝。
//
// 交付域据此区分两种处置方向相反的失败：凭据被拒是确定结论，必须请人重新输入；
// 网络不可达、超时、MAC 错误只是"此刻连不上"，值得保留进度并退避重连。
// 未命中任何判据时返回 false：宁可多等一轮，也不替用户断言"密码错了"。
func IsCredentialRejected(err error) bool {
	if err == nil {
		return false
	}
	text := strings.ToLower(err.Error())
	for _, pattern := range sshCredentialRejectionPatterns {
		if strings.Contains(text, pattern) {
			return true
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
