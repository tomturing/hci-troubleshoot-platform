package delivery

import (
	"terminal_bridge/internal/shared/logcontract"
	"terminal_bridge/internal/sshx"
	"testing"
)

// 交付阶段与会话依赖的回归护栏。
//
// 现场 Q2026102800720（3.6 GiB，2026-10-28）：平台收尾连续 4 次 500 的几分钟里
// SSH 会话被回收，第 5 次重试在"上传/收尾"阶段被当成凭据失效直接判死。
// 但上传只用本地副本、收尾只访问平台 HTTP，这两个阶段根本不需要节点。
// 一刀切地要求会话，等于让"节点连接掉了"去否决一件根本不需要节点的事。

func TestDeliveryPhaseNeedsNode(t *testing.T) {
	cases := map[deliveryPhase]bool{
		phaseWaitingCollect: true,
		phasePulling:        true,
		phaseUploading:      false,
		phaseCompleting:     false,
	}
	for phase, want := range cases {
		if got := deliveryPhaseNeedsNode(phase); got != want {
			t.Fatalf("phase=%s 是否需要节点：期望 %v，实际 %v", phase, want, got)
		}
	}
}

func TestRequireSessionForPhase(t *testing.T) {
	// 不需要节点的阶段：会话缺失不能拦住本地/平台侧动作。
	for _, phase := range []deliveryPhase{phaseUploading, phaseCompleting} {
		if err := requireSessionForPhase(phase, nil); err != nil {
			t.Fatalf("phase=%s 不应因缺少节点会话报错，实际 %v", phase, err)
		}
	}

	// 需要节点的阶段：没有会话是可重试的会话丢失，不再是 needs_reauth 终态。
	for _, phase := range []deliveryPhase{phaseWaitingCollect, phasePulling} {
		err := requireSessionForPhase(phase, nil)
		if err == nil {
			t.Fatalf("phase=%s 缺少会话必须报错，交给退避重排", phase)
		}
		if isDeliveryAuthError(err) {
			t.Fatalf("phase=%s 不得把 nil 会话误判成凭据失效", phase)
		}
		if got := deliveryErrorCode(err); got != logcontract.ErrDeliverySessionLost {
			t.Fatalf("phase=%s 的错误码应为 %s，实际 %q", phase, logcontract.ErrDeliverySessionLost, got)
		}
	}

	// 有会话时任何阶段都不该被拦。
	for _, phase := range []deliveryPhase{phaseWaitingCollect, phasePulling, phaseUploading, phaseCompleting} {
		if err := requireSessionForPhase(phase, sshx.NewSSHRunner(&sshx.SSHSession{})); err != nil {
			t.Fatalf("phase=%s 有会话时不应报错：%v", phase, err)
		}
	}
}

// TestNewDeliveryAuthErrorIsAuthClassified 守护装配层到交付域的唯一语义入口。
func TestNewDeliveryAuthErrorIsAuthClassified(t *testing.T) {
	err := NewDeliveryAuthError("节点 SSH 凭据不可用，请在面板重新建立节点连接")
	if !isDeliveryAuthError(err) {
		t.Fatal("凭据不可用必须仍被 runJob 识别为 needs_reauth")
	}
	if deliveryErrorCode(err) == logcontract.ErrDeliverySessionLost {
		t.Fatal("凭据不可用不得混成可重试的会话丢失")
	}
}
