package main

import (
	"terminal_bridge/internal/sshx"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"
)

// 健康链路上保活探测必须成功：服务端对未知全局请求回 REQUEST_FAILURE，
// 对客户端而言仍是「链路活着」的证据，不能误判为失效。
func TestKeepAliveProbeSucceedsOnHealthySession(t *testing.T) {
	host, port := startFakeSSHServer(t, func(string) (string, int) { return "", 0 })
	session := newFakeSSHSession(t, host, port)

	if err := session.ProbeKeepAlive(); err != nil {
		t.Fatalf("健康链路保活探测失败: %v", err)
	}

	session.StartKeepAlive(20 * time.Millisecond)
	time.Sleep(150 * time.Millisecond)
	if session.IsClosed() {
		t.Fatal("健康会话被保活误杀")
	}
}

// 链路断开后保活必须识别出来并关闭会话：
// 关闭会让 pty 读循环 EOF，从而走既有 onExit 清理链路（移除会话 + 通知前端）。
func TestKeepAliveClosesSessionOnBrokenLink(t *testing.T) {
	host, port := startFakeSSHServer(t, func(string) (string, int) { return "", 0 })
	session := newFakeSSHSession(t, host, port)

	session.Mu.Lock()
	client := session.Client
	session.Mu.Unlock()
	if client == nil {
		t.Fatal("会话未建立")
	}
	_ = client.Close()

	session.StartKeepAlive(20 * time.Millisecond)

	deadline := time.Now().Add(3 * time.Second)
	for !session.IsClosed() {
		if time.Now().After(deadline) {
			t.Fatal("断链后保活未关闭会话")
		}
		time.Sleep(20 * time.Millisecond)
	}
}

// 间隔 <=0 表示关闭应用层探测（仅保留 TCP keepalive），不能在关闭配置下空转。
func TestKeepAliveIntervalFromEnv(t *testing.T) {
	t.Setenv("HCI_BRIDGE_SSH_KEEPALIVE_SECONDS", "0")
	if got := sshx.SshKeepAliveInterval(); got != 0 {
		t.Fatalf("=0 应关闭应用层探测，实际 %v", got)
	}
	t.Setenv("HCI_BRIDGE_SSH_KEEPALIVE_SECONDS", "45")
	if got := sshx.SshKeepAliveInterval(); got != 45*time.Second {
		t.Fatalf("期望 45s，实际 %v", got)
	}
}

// silentGlobalRequests 故意不回包，复现节点在长任务期间对全局请求迟迟不应答。
func silentGlobalRequests(requests <-chan *ssh.Request) {
	for req := range requests {
		_ = req
	}
}

func unresponsiveKeepAliveSession(t *testing.T) *sshx.SSHSession {
	t.Helper()
	t.Setenv("HCI_BRIDGE_SSH_KEEPALIVE_PROBE_TIMEOUT_MS", "80")
	host, port := startFakeSSHServer(t, func(string) (string, int) { return "", 0 }, silentGlobalRequests)
	return newFakeSSHSession(t, host, port)
}

func waitSessionClosed(t *testing.T, session *sshx.SSHSession, timeout time.Duration) {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for !session.IsClosed() {
		if time.Now().After(deadline) {
			t.Fatal("会话未在预期时间内关闭")
		}
		time.Sleep(20 * time.Millisecond)
	}
}

// 探测在长任务开始前发出、在长任务开始后才超时：这一次"结果未知"不得杀掉会话。
// Q2026120400033 的 07:54:20 正是这个时序：全局请求 10s 无应答后 local_close，
// 恢复出来的 pulling 作业随即被判成 needs_reauth，8 GiB 包一个分片都没上传。
func TestKeepAliveDeferredTimeoutDoesNotKillLongTask(t *testing.T) {
	session := unresponsiveKeepAliveSession(t)
	probeErr := make(chan error, 1)
	go func() { probeErr <- session.ProbeKeepAlive() }()

	// 让探测先进入 SendRequest，再开始长任务，专门覆盖修复前的竞态窗口。
	time.Sleep(10 * time.Millisecond)
	session.BeginLongTask()
	session.StartKeepAlive(20 * time.Millisecond)

	select {
	case err := <-probeErr:
		if err == nil {
			t.Fatal("不应答的全局请求必须在预算内返回超时")
		}
	case <-time.After(time.Second):
		t.Fatal("保活探测未在测试预算内返回")
	}

	time.Sleep(250 * time.Millisecond)
	if session.IsClosed() {
		t.Fatal("长任务期间不得因纯超时关闭会话")
	}
	// 同一请求仍在途时，重复 tick 必须合并而不是再起一个不可取消的 goroutine。
	if err := session.ProbeKeepAlive(); err != nil {
		t.Fatalf("单飞探测合并失败: %v", err)
	}

	session.EndLongTask()
	// 长任务结束后仍无应答才收口；Close 也会解除那个被阻塞的 SendRequest goroutine。
	waitSessionClosed(t, session, time.Second)
}

// 空闲连接上的纯超时仍代表链路可疑：长任务豁免不能把真实断链检测整体关掉。
func TestKeepAliveClosesIdleSessionOnProbeTimeout(t *testing.T) {
	session := unresponsiveKeepAliveSession(t)
	session.StartKeepAlive(20 * time.Millisecond)
	waitSessionClosed(t, session, time.Second)
}
