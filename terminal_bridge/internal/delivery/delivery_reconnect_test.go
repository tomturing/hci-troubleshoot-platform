package delivery

import (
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
	got, err := r.sessionFor(job)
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
	b := session.NewHub()
	// 只有 .38 的会话，作业要的是 .35。
	sess := &sshx.SSHSession{CaseID: "case-x", CreatedAt: time.Now()}
	b.Set(session.SessionKey("case-x", "10.0.0.38"), sess)
	wrapped := liveNodeSession{}
	r := &deliveryRunner{hub: b, reconnect: staticReconnector{wrap: wrapped}}
	job := &deliveryJob{CaseID: "case-x", NodeIP: "10.0.0.35", Phase: phaseWaitingCollect}
	if got, _ := r.sessionFor(job); got != nil {
		t.Fatalf("不得跨节点兜底返回会话，得到 %v", got)
	}
}

// liveNodeSession 只实现 Alive：这些用例只验证会话解析与替换，不真正执行命令。
type liveNodeSession struct{ NodeSession }

func (liveNodeSession) Alive() bool { return true }

// TestDeliverySessionForNoAuthReturnsNil 守护：没有 lastAuth、也没有会话时，
// 不尝试连接、不 panic，返回 nil（由调用方据凭据判定转成 needs_reauth，走人工重连）。
// 这是「裸」交付的正确退路——不能因为没有节点就假装能自动恢复。
func TestDeliverySessionForNoAuthReturnsNil(t *testing.T) {
	r := &deliveryRunner{hub: session.NewHub(), reconnect: noopReconnector{}}
	job := &deliveryJob{CaseID: "case-x", NodeIP: "10.0.0.1", Phase: phasePulling}
	got, err := r.sessionFor(job)
	if err != nil {
		t.Fatalf("无凭据且连不上不应报错，交给凭据判定分流：%v", err)
	}
	if got != nil {
		t.Fatalf("期望无会话返回 nil，得到 %v", got)
	}
	// nil 只是"本轮没有会话"；要请人还是该等，由凭据这个独立事实决定。
	if r.hasNodeCredential(job) {
		t.Fatal("没有 lastAuth 时必须判定为无凭据")
	}
}

// TestDeliveryNodeUnreachableKeepsRetrying 是 Q2026120101993 的端到端分类护栏：
// 桥有凭据、但这一轮没连上节点时，错误必须落"节点暂时不可达"而不是"需重新认证"，
// 且预算必须远大于平台发版窗口（链路重建是分钟级，不是几十秒）。
func TestDeliveryNodeUnreachableKeepsRetrying(t *testing.T) {
	r := &deliveryRunner{hub: session.NewHub(), reconnect: staticReconnector{credential: true}}
	job := &deliveryJob{CaseID: "Q2026120101993", NodeIP: "10.9.30.4", Phase: phasePulling, PulledBytes: 11455774720}
	sess, err := r.sessionFor(job)
	if err != nil {
		t.Fatalf("网络类重连失败不应在此处定性：%v", err)
	}
	if sess != nil {
		t.Fatalf("本轮无会话应返回 nil，得到 %v", sess)
	}
	err = requireSessionForPhase(job.Phase, sess, r.hasNodeCredential(job))
	if !isDeliveryNodeUnreachableError(err) {
		t.Fatalf("有凭据但连不上，应归为节点暂时不可达，实际 %T（%v）", err, err)
	}
	if isDeliveryAuthError(err) {
		t.Fatal("有凭据时不得要求人工重新认证：用户照做也救不回这条作业")
	}
	if got := deliveryAttemptBudget(err); got != maxDeliveryNodeReconnectAttempts {
		t.Fatalf("节点重连预算应为 %d，实际 %d", maxDeliveryNodeReconnectAttempts, got)
	}
	// 累计退避必须覆盖一次链路重建（分钟级），否则预算等于没有。
	var total time.Duration
	for attempt := 1; attempt < maxDeliveryNodeReconnectAttempts; attempt++ {
		total += deliveryBackoff(attempt)
	}
	if total < 20*time.Minute {
		t.Fatalf("节点重连的累计退避只有 %s，盖不住一次弱网链路恢复", total)
	}
}

// TestDeliveryCredentialRejectedSurfacesFromSessionFor 守护另一半：节点明确拒绝
// 已存凭据时，sessionFor 必须立刻把 needs_reauth 语义交给上层，而不是压成 nil。
//
// 第一性原理：凭据被拒是**确定结论**（再重连一万次也得到同一句 permission denied），
// 与"此刻连不上"的处置相反。两类混成一个 nil，要么让真失效密码无限重连白等，
// 要么让一次网络抖动要求用户重连——2026-12-04 现场是后者。
func TestDeliveryCredentialRejectedSurfacesFromSessionFor(t *testing.T) {
	r := &deliveryRunner{hub: session.NewHub(), reconnect: rejectingReconnector{}}
	job := &deliveryJob{CaseID: "Q2026120101993", NodeIP: "10.9.30.4", Phase: phasePulling}
	sess, err := r.sessionFor(job)
	if sess != nil {
		t.Fatalf("凭据被拒时不应返回会话，得到 %v", sess)
	}
	if !isDeliveryAuthError(err) {
		t.Fatalf("凭据被拒必须上交 needs_reauth 语义，实际 %T（%v）", err, err)
	}
	if isDeliveryNodeUnreachableError(err) {
		t.Fatal("凭据被拒不得退化成可重试：白等 41 分钟再报同一件事")
	}
}

// noopReconnector 是 Reconnector 的空实现：这些用例只验证"不触发重连"的路径。
type noopReconnector struct{}

func (noopReconnector) Wrap(key string) NodeSession { return nil }

func (noopReconnector) ReconnectDeliveryNode(caseID, nodeIP, connID string) (NodeSession, error) {
	return nil, errNoAuthForTest
}

// HasNodeCredential 返回 false：模拟"桥从未存过该工单凭据"，这是真 needs_reauth。
func (noopReconnector) HasNodeCredential(caseID string) bool { return false }

// errNoAuthForTest 模拟网络类重连失败（不可达/超时），刻意不是凭据错误。
var errNoAuthForTest = errors.New("dial tcp 10.0.0.1:22: i/o timeout")

// staticReconnector 固定返回一个已适配的节点端口，用于验证"复用已有会话"的路径。
type staticReconnector struct {
	wrap NodeSession
	// credential 是"桥是否持有凭据"的硬事实：nil 会话时唯一的分流判据。
	credential bool
}

func (s staticReconnector) Wrap(key string) NodeSession { return s.wrap }

func (s staticReconnector) ReconnectDeliveryNode(caseID, nodeIP, connID string) (NodeSession, error) {
	return nil, errNoAuthForTest
}

func (s staticReconnector) HasNodeCredential(caseID string) bool { return s.credential }

// rejectingReconnector 模拟"节点拒绝已存凭据"：装配层会把它翻成 needs_reauth 错误。
type rejectingReconnector struct{}

func (rejectingReconnector) Wrap(key string) NodeSession { return nil }

func (rejectingReconnector) ReconnectDeliveryNode(caseID, nodeIP, connID string) (NodeSession, error) {
	return nil, NewNodeCredentialRejected(errors.New("ssh: unable to authenticate, attempted methods [none password]"))
}

// 凭据被拒是确定结论：桥里存着该工单凭据，但它已被节点判为无效。
func (rejectingReconnector) HasNodeCredential(caseID string) bool { return true }
