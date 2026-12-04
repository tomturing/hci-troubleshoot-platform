package sshx_test

import (
	"errors"
	"fmt"
	"terminal_bridge/internal/sshx"
	"testing"
)

// TestIsCredentialRejected 锁定"凭据被拒"与"此刻连不上"的分界。
//
// 判反的代价不对称：把弱网抖动判成密码错误会让用户改一份本来正确的密码，
// 把真失效的凭据判成网络抖动会让作业白等若干轮后再报同一件事。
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
			t.Fatalf("%q 必须判为凭据不可用", text)
		}
	}

	networkCases := []string{
		"dial tcp 10.9.30.4:22: i/o timeout",
		"dial tcp 10.9.30.4:22: connect: connection refused",
		"ssh: handshake failed: read tcp: connection reset by peer",
		"dial tcp: lookup node-1 on 8.8.8.8:53: no such host",
		// MAC 失败是链路层损坏，不是密码问题；它必须继续走自动重连。
		"ssh: MAC failure",
	}
	for _, text := range networkCases {
		if sshx.IsCredentialRejected(errors.New(text)) {
			t.Fatalf("%q 属链路/网络失败，不得判成凭据不可用", text)
		}
	}

	if sshx.IsCredentialRejected(nil) {
		t.Fatal("nil 不应判为凭据不可用")
	}

	wrapped := fmt.Errorf("自动重连节点启动失败: %w", errors.New("ssh: unable to authenticate"))
	if !sshx.IsCredentialRejected(wrapped) {
		t.Fatal("被包装后的认证失败仍必须识别，否则会退化成无意义重连")
	}
}
