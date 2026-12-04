package sshx_test

import (
	"errors"
	"fmt"
	"terminal_bridge/internal/sshx"
	"testing"
)

// TestIsCredentialRejected 锁定"凭据被拒"与"此刻连不上"的分界。
//
// 这条分界决定自动重连还值不值得做：被拒是确定结论（再等也一样的
// permission denied），必须请人重新输入凭据；网络类失败只要等链路恢复。
// 判反的代价不对称——把网络抖动判成"密码错"会让用户改一份本来正确的密码，
// 把密码失效率判成"等一等"会让作业白等四十多分钟后再报同一件事。
func TestIsCredentialRejected(t *testing.T) {
	credentialCases := []string{
		"ssh: handshake failed: ssh: unable to authenticate, attempted methods [none password], no supported methods remain",
		"ssh: no supported authentication methods available",
		"Permission denied (publickey).",
		"sign_and_send_pubkey: signing failed: invalid format",
		"Too many authentication failures",
		"Account is locked.",
		"Host key verification failed.",
	}
	for _, text := range credentialCases {
		if !sshx.IsCredentialRejected(errors.New(text)) {
			t.Fatalf("%q 必须判为凭据被拒", text)
		}
	}

	networkCases := []string{
		"dial tcp 10.9.30.4:22: i/o timeout",
		"dial tcp 10.9.30.4:22: connect: connection refused",
		"ssh: handshake failed: read tcp: connection reset by peer",
		"dial tcp: lookup node-1 on 8.8.8.8:53: no such host",
		// MAC 错误是链路层损坏（弱网典型形态），与凭据无关，必须继续重连。
		// 这是 Q2026120101993 现场打断 11.4 GB 拉取的那个错误。
		"ssh: MAC failure",
		"ssh: disconnect, reason 2: ssh: wait: remote command exited without exit status or exit signal",
	}
	for _, text := range networkCases {
		if sshx.IsCredentialRejected(errors.New(text)) {
			t.Fatalf("%q 属链路/网络失败，不得判成凭据被拒", text)
		}
	}

	if sshx.IsCredentialRejected(nil) {
		t.Fatal("nil 不应判为凭据被拒")
	}

	// 包装必须穿透：装配层的重连错误是 "自动重连节点启动失败: %w"。
	wrapped := fmt.Errorf("自动重连节点启动失败: %w", errors.New("ssh: unable to authenticate"))
	if !sshx.IsCredentialRejected(wrapped) {
		t.Fatal("被 %w 包装后仍必须识别出凭据被拒，否则会退化成无限重连")
	}
}

// TestClassifySSHFailureMessages 守护用户可见文案不被新判据带偏。
//
// 私钥失败必须先于通用认证失败命中：Go 的 ssh 库会把两者都写成
// "unable to authenticate, attempted methods [none publickey]"，
// 顺序错了会把"私钥不被接受"显示成"用户名或密码错误"，用户会去改密码。
func TestClassifySSHFailureMessages(t *testing.T) {
	cases := []struct {
		text string
		want string
	}{
		{
			"ssh: handshake failed: ssh: unable to authenticate, attempted methods [none publickey], no supported methods remain",
			"私钥认证失败",
		},
		{
			"ssh: handshake failed: ssh: unable to authenticate, attempted methods [none password], no supported methods remain",
			"用户名或密码错误",
		},
		{"dial tcp 10.9.30.4:22: i/o timeout", "连接远程主机超时"},
		{"ssh: MAC failure", ""},
	}
	for _, tc := range cases {
		got, _, matched := sshx.ClassifySSHFailureForTest(tc.text)
		if tc.want == "" {
			if matched {
				t.Fatalf("%q 不应命中任何功能级判据，实际 %q", tc.text, got)
			}
			continue
		}
		if got != tc.want {
			t.Fatalf("%q 的文案应为 %q，实际 %q", tc.text, tc.want, got)
		}
	}
}
