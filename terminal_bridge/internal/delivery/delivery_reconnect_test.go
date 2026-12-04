package delivery

import (
	"context"
	"errors"
	"terminal_bridge/internal/sshx"
	"terminal_bridge/internal/sshx/session"
	"testing"
	"time"
)

// TestDeliverySessionForLiveSession 守护：已有会话时直接复用，不触发自动重连。
func TestDeliverySessionForLiveSession(t *testing.T) {
	b := session.NewHub()
	sess := &sshx.SSHSession{CaseID: "case-x", CreatedAt: time.Now()}
	b.Set(session.SessionKey("case-x", "10.0.0.1"), sess)
	wrapped := liveNodeSession{}
	r := &deliveryRunner{hub: b, reconnect: staticReconnector{wrap: wrapped}}
	job := &deliveryJob{CaseID: "case-x", NodeIP: "10.0.0.1", Phase: phasePulling}
	got, err := r.sessionFor(context.Background(), job)
	if err != nil {
		t.Fatalf("复用已有会话不应报错：%v", err)
	}
	if got != NodeSession(wrapped) {
		t.Fatalf("期望复用已有会话，得到 %v", got)
	}
}

// TestDeliverySessionRejectsOnlySessionFallback 守护：本工单只剩"另一节点的唯一会话"时，
// 交付不得拿它执行命令（会把 acli 命令发到错误的机器），必须转按节点自动重连。
//
// 现场形态见 Q2026112500592：.35 被 remote_eof 销毁后，ResolveForNode 的
// only_session_for_case 兜底返回 .38 的会话，连续 5 轮 acli progress 全部 no-session。
func TestDeliverySessionRejectsOnlySessionFallback(t *testing.T) {
	oldWait, oldPoll := deliverySessionReadyWait, deliverySessionReadyPollInterval
	deliverySessionReadyWait, deliverySessionReadyPollInterval = 4*time.Millisecond, time.Millisecond
	t.Cleanup(func() { deliverySessionReadyWait, deliverySessionReadyPollInterval = oldWait, oldPoll })

	b := session.NewHub()
	// 只有 .38 的会话，作业要的是 .35。
	sess := &sshx.SSHSession{CaseID: "case-x", CreatedAt: time.Now()}
	b.Set(session.SessionKey("case-x", "10.0.0.38"), sess)
	wrapped := liveNodeSession{}
	r := &deliveryRunner{hub: b, reconnect: staticReconnector{wrap: wrapped}}
	job := &deliveryJob{CaseID: "case-x", NodeIP: "10.0.0.35", Phase: phaseWaitingCollect}
	if got, _ := r.sessionFor(context.Background(), job); got != nil {
		t.Fatalf("不得跨节点兜底返回会话，得到 %v", got)
	}
}

// liveNodeSession 只实现 Alive：这些用例只验证会话解析与替换，不真正执行命令。
type liveNodeSession struct{ NodeSession }

func (liveNodeSession) Alive() bool { return true }

// TestDeliverySessionForNoAuthReturnsNil 守护：没有可用会话时，等待窗口耗尽也只是
// "本轮没连上"；不能在这里直接给 needs_reauth 终态。
func TestDeliverySessionForNoAuthReturnsNil(t *testing.T) {
	oldWait, oldPoll := deliverySessionReadyWait, deliverySessionReadyPollInterval
	deliverySessionReadyWait, deliverySessionReadyPollInterval = 3*time.Millisecond, time.Millisecond
	t.Cleanup(func() { deliverySessionReadyWait, deliverySessionReadyPollInterval = oldWait, oldPoll })

	r := &deliveryRunner{hub: session.NewHub(), reconnect: noopReconnector{}}
	job := &deliveryJob{CaseID: "case-x", NodeIP: "10.0.0.1", Phase: phasePulling}
	got, err := r.sessionFor(context.Background(), job)
	if err != nil {
		t.Fatalf("网络类重连失败不应在此处定性：%v", err)
	}
	if got != nil {
		t.Fatalf("期望无会话返回 nil，得到 %v", got)
	}
	if authErr := requireSessionForPhase(job.Phase, got); authErr == nil || isDeliveryAuthError(authErr) {
		t.Fatalf("缺少会话必须是可重试的会话丢失，实际 %v", authErr)
	}
}

// TestSessionForWaitsForReconnectedSession 覆盖 Q2026120400033 的恢复竞态：
// 作业已入队，但 SSH 会话要晚几毫秒才建立。只查一次会立刻判死；有界轮询应等到会话。
func TestSessionForWaitsForReconnectedSession(t *testing.T) {
	oldWait, oldPoll := deliverySessionReadyWait, deliverySessionReadyPollInterval
	deliverySessionReadyWait, deliverySessionReadyPollInterval = 200*time.Millisecond, time.Millisecond
	t.Cleanup(func() { deliverySessionReadyWait, deliverySessionReadyPollInterval = oldWait, oldPoll })

	r := &deliveryRunner{hub: session.NewHub(), reconnect: &delayedReconnector{failures: 3}}
	job := &deliveryJob{CaseID: "Q2026120400033", NodeIP: "198.22.15.145", Phase: phasePulling}
	got, err := r.sessionFor(context.Background(), job)
	if err != nil {
		t.Fatalf("等待会话就绪不应报错：%v", err)
	}
	if got != NodeSession(liveNodeSession{}) {
		t.Fatalf("应在就绪窗口内拿到重建会话，得到 %v", got)
	}
	if r.reconnect.(*delayedReconnector).calls < 4 {
		t.Fatal("前几次重连失败必须继续尝试，而不是一次失败就判死")
	}
}

// TestSessionForReturnsCredentialUnavailableAsAuth 守护另一半：装配层明确返回的
// 凭据不可用必须保留 needs_reauth 语义，不能被"等待会话就绪"吞成无限重连。
func TestSessionForReturnsCredentialUnavailableAsAuth(t *testing.T) {
	r := &deliveryRunner{hub: session.NewHub(), reconnect: authRejectingReconnector{}}
	job := &deliveryJob{CaseID: "case-x", NodeIP: "10.0.0.1", Phase: phasePulling}
	got, err := r.sessionFor(context.Background(), job)
	if got != nil {
		t.Fatalf("凭据不可用时不应返回会话，得到 %v", got)
	}
	if !isDeliveryAuthError(err) {
		t.Fatalf("凭据不可用必须保留 needs_reauth 语义，实际 %T（%v）", err, err)
	}
}

// noopReconnector 是 Reconnector 的空实现：始终返回网络类失败，用于验证有界等待。
type noopReconnector struct{}

func (noopReconnector) Wrap(key string) NodeSession { return nil }

func (noopReconnector) ReconnectDeliveryNode(caseID, nodeIP, connID string) (NodeSession, error) {
	return nil, errNoAuthForTest
}

var errNoAuthForTest = errors.New("dial tcp 10.0.0.1:22: i/o timeout")

// staticReconnector 固定返回一个已适配的节点端口，用于验证"复用已有会话"的路径。
type staticReconnector struct {
	wrap NodeSession
}

func (s staticReconnector) Wrap(key string) NodeSession { return s.wrap }

func (s staticReconnector) ReconnectDeliveryNode(caseID, nodeIP, connID string) (NodeSession, error) {
	return nil, errNoAuthForTest
}

// delayedReconnector 前 failures 次模拟"会话还在重建"，之后返回可用会话。
type delayedReconnector struct {
	failures int
	calls    int
}

func (d *delayedReconnector) Wrap(key string) NodeSession { return nil }

func (d *delayedReconnector) ReconnectDeliveryNode(caseID, nodeIP, connID string) (NodeSession, error) {
	d.calls++
	if d.calls <= d.failures {
		return nil, errNoAuthForTest
	}
	return liveNodeSession{}, nil
}

// authRejectingReconnector 模拟装配层已把"凭据被拒"翻译成 needs_reauth。
type authRejectingReconnector struct{}

func (authRejectingReconnector) Wrap(key string) NodeSession { return nil }

func (authRejectingReconnector) ReconnectDeliveryNode(caseID, nodeIP, connID string) (NodeSession, error) {
	return nil, NewDeliveryAuthError("节点 SSH 凭据不可用，请在面板重新建立节点连接")
}
