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
// 一刀切地要求会话，等于让"节点连接掉了"去否决一件与节点无关的事。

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
	// 不需要节点的阶段：会话缺失只能算普通失败（可重试），不能标 needs_reauth。
	for _, phase := range []deliveryPhase{phaseUploading, phaseCompleting} {
		if err := requireSessionForPhase(phase, nil, false); err != nil {
			t.Fatalf("phase=%s 不应因缺少 SSH 会话判死，实际 %v", phase, err)
		}
	}

	// 需要节点的阶段 + 桥没有凭据：这才是必须请人介入的 needs_reauth。
	for _, phase := range []deliveryPhase{phaseWaitingCollect, phasePulling} {
		err := requireSessionForPhase(phase, nil, false)
		if err == nil {
			t.Fatalf("phase=%s 缺少会话且无凭据必须报错", phase)
		}
		if !isDeliveryAuthError(err) {
			t.Fatalf("phase=%s 的错误必须是 needs_reauth 语义，实际 %T", phase, err)
		}
	}

	// 有会话时任何阶段都不该被拦。
	for _, phase := range []deliveryPhase{phaseWaitingCollect, phasePulling, phaseUploading, phaseCompleting} {
		if err := requireSessionForPhase(phase, sshx.NewSSHRunner(&sshx.SSHSession{}), false); err != nil {
			t.Fatalf("phase=%s 有会话时不应报错：%v", phase, err)
		}
	}
}

// TestRequireSessionWithCredentialIsRetryable 是本轮修复的核心护栏。
//
// 现场（Q2026120101993，2026-12-04，WiFi）：拉取到 11 455 774 720 字节时会话被
// MAC 错误打断，紧接着的自动重连又失败，旧实现把这次"没连上"当成 needs_reauth
// 落成终态，界面让用户"重新连接 SSH"——而前端并不发送 delivery_resume，
// 用户只能重新提交一次交付。
//
// 正确的分流不是看"有没有会话"，而是看"桥还记不记得凭据"：
// 凭据在 → 等（退避重连）；凭据不在 → 请人（重新连接节点）。
func TestRequireSessionWithCredentialIsRetryable(t *testing.T) {
	for _, phase := range []deliveryPhase{phaseWaitingCollect, phasePulling} {
		err := requireSessionForPhase(phase, nil, true)
		if err == nil {
			t.Fatalf("phase=%s 缺少会话必须返回错误，交给退避重排", phase)
		}
		if isDeliveryAuthError(err) {
			t.Fatalf("phase=%s 凭据仍在时不得要求人工重新认证：那会把可自愈的抖动停成终态", phase)
		}
		if !isDeliveryNodeUnreachableError(err) {
			t.Fatalf("phase=%s 应归为节点暂时不可达，实际 %T", phase, err)
		}
		if got := deliveryErrorCode(err); got != logcontract.ErrDeliverySessionLost {
			t.Fatalf("phase=%s 的错误码应为 %s，实际 %q", phase, logcontract.ErrDeliverySessionLost, got)
		}
	}
}
