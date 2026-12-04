package delivery

// 交付失败分类与退避窗口的护栏。
//
// 现场回归（Q2026102701193，2026-10-27 18:29Z）：平台正在滚动更新，
// bridge 的 5 次 complete 全部撞在空窗内（18:29:20–18:29:46），而新 Pod
// 18:29:21 才创建、18:29:41 才启动完成 —— 5 次预算（累计约 31 秒）比空窗还短，
// 于是一次"平台发版"把用户的上传判成了终态失败。
//
// 这里锁两条约定：
//  1. "平台暂时不可用"必须与"请求本身不合法"分开，前者值得等；
//  2. 退避窗口必须长于一次滚动更新（分钟级），不能是几十秒。

import (
	"crypto/x509"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"
	"terminal_bridge/internal/shared/logcontract"
	"testing"
	"time"
)

func TestDeliveryBackoffCoversDeployWindow(t *testing.T) {
	// 2+4+8+16+32+60+60 = 182s，必须显著长于一次 K8s 滚动更新（30~90s）
	var total time.Duration
	for attempt := 1; attempt < maxDeliveryTransientAttempts; attempt++ {
		total += deliveryBackoff(attempt)
	}
	if total < 120*time.Second {
		t.Fatalf("暂时不可用场景的累计退避只有 %s，覆盖不了一次滚动更新空窗", total)
	}
	if got := deliveryBackoff(1); got != 2*time.Second {
		t.Fatalf("首次退避应为 2s，实际 %s", got)
	}
	if got := deliveryBackoff(99); got != 60*time.Second {
		t.Fatalf("退避上限应为 60s，实际 %s", got)
	}
	if deliveryBackoff(0) != deliveryBackoff(1) {
		t.Fatal("非法 attempt 应回落到首次退避，而不是负值或零")
	}
}

func TestPlatformStatusErrorClassification(t *testing.T) {
	cases := []struct {
		status    int
		transient bool
		auth      bool
	}{
		{http.StatusServiceUnavailable, true, false},
		{http.StatusBadGateway, true, false},
		{http.StatusGatewayTimeout, true, false},
		{http.StatusTooManyRequests, true, false},
		{http.StatusUnprocessableEntity, false, false},
		{http.StatusBadRequest, false, false},
	}

	for _, tc := range cases {
		err := platformStatusError("平台收尾失败", tc.status)
		if got := isDeliveryTransientError(err); got != tc.transient {
			t.Errorf("HTTP %d 的 transient 判定应为 %v，实际 %v（%v）", tc.status, tc.transient, got, err)
		}
		if got := isDeliveryAuthError(err); got != tc.auth {
			t.Errorf("HTTP %d 的 auth 判定应为 %v，实际 %v", tc.status, tc.auth, got)
		}
		// 文案必须保留原始语义，现场靠它定位
		if tc.status == http.StatusServiceUnavailable && err.Error() == "" {
			t.Error("错误文案不能为空")
		}
	}
}

func TestErrorClassificationSurvivesWrapping(t *testing.T) {
	// upload() 会用 %w 包装底层错误；类型断言在此失效，必须用 errors.As。
	authErr := fmt.Errorf("上传中断（已传 3/15 片）: %w", &deliveryAuthError{reason: "上传令牌失效（HTTP 401）"})
	if !isDeliveryAuthError(authErr) {
		t.Fatal("被包装的 auth 错误必须仍能识别，否则令牌失效会退化成盲重试")
	}

	transientErr := fmt.Errorf("上传中断（已传 3/15 片）: %w",
		&deliveryTransientError{reason: "平台收尾失败 HTTP 503（平台暂时不可用，将退避重试）"})
	if !isDeliveryTransientError(transientErr) {
		t.Fatal("被包装的 transient 错误必须仍能识别")
	}
	if isDeliveryAuthError(transientErr) {
		t.Fatal("transient 不应被误判成需要人工介入")
	}
}

// 分片 401/403 必须归成「令牌失效（可续签自愈）」，而不是「需要重新认证」。
//
// 现场回归（Q2026120400084，2026-12-04）：02:54 分片 286 拿到 401，桥把
// needs_reauth 置 true，前端提示"请重新连接 SSH"，而作业其实传到 444/444。
// 上传阶段全程只读本地副本、只访问平台 HTTP，根本不碰节点——把平台令牌问题
// 报成节点连接问题，用户照着重连还会触发新的 /deliver 推进代际，越修越坏。
func TestPartPutUnauthorizedIsTokenStaleNotReauth(t *testing.T) {
	for _, status := range []int{http.StatusUnauthorized, http.StatusForbidden} {
		err := fmt.Errorf("上传中断（已传 285/444 片）: %w", classifyPartPut(status, nil))
		if !isDeliveryTokenStaleError(err) {
			t.Fatalf("HTTP %d 必须归为令牌失效（可续签自愈），实际 %T", status, err)
		}
		if isDeliveryAuthError(err) {
			t.Fatalf("HTTP %d 不得归为需要人工重新认证：节点连接毫发无损", status)
		}
		// 必须有可统计的码，且必须指向上传会话而不是 SSH。
		if got := deliveryErrorCode(err); got != logcontract.ErrTransferResumeFailed {
			t.Fatalf("HTTP %d 的错误码应为 %s，实际 %q", status, logcontract.ErrTransferResumeFailed, got)
		}
	}
}

// 收尾（complete）的 401 仍必须是「需人工确认」：整包字节已在平台，
// 自动重传的代价远高于让人看一眼。
func TestCompleteUnauthorizedStaysAuthError(t *testing.T) {
	completeErr := fmt.Errorf("平台收尾失败: %w", &deliveryAuthError{reason: "上传令牌失效（HTTP 401）"})
	if !isDeliveryAuthError(completeErr) {
		t.Fatal("收尾阶段的 401 必须仍走 auth 语义")
	}
	if isDeliveryTokenStaleError(completeErr) {
		t.Fatal("收尾阶段不得被判成可自动续签：整包已在平台，重传代价极高")
	}
}

func TestTransportErrorClassification(t *testing.T) {
	// 自签证书：url.Error 同时实现 net.Error，若不先摘出证书错误，
	// x509 会被当成"可重试"，用户白等三分钟才看到同样的失败。
	certWrapped := &url.Error{
		Op:  "Post",
		URL: "https://acli.sangfor.com.cn/api/direct/log-collect-uploads/x/complete",
		Err: x509.UnknownAuthorityError{},
	}
	if isTransientTransportError(certWrapped) {
		t.Fatal("证书不受信不是暂时性故障，不应重试")
	}
	if isTransientTransportError(x509.UnknownAuthorityError{}) {
		t.Fatal("裸 x509 错误同样不应重试")
	}

	// 连接超时 / DNS 超时属于暂时性故障
	timeout := &net.DNSError{Err: "i/o timeout", Name: "acli.sangfor.com.cn", IsTimeout: true}
	if !isTransientTransportError(timeout) {
		t.Fatal("DNS 超时应判为暂时性故障")
	}
	if isTransientTransportError(errors.New("分片 3 大小异常")) {
		t.Fatal("业务性错误不应被当成网络暂时故障")
	}
}

// 现场回归（Q2026110900185，2026-11-09）：
// 客户机 DNS 解析不了 acli.sangfor.com.cn，桥侧把它归成「平台暂时不可用」，
// 8 次 × 最长 60s 退避让用户白等约 5 分钟，而真正要做的是改本机 hosts/代理。
func TestDNSNotFoundIsNotTransient(t *testing.T) {
	dnsErr := &url.Error{
		Op:  "Put",
		URL: "https://acli.sangfor.com.cn:4443/api/direct/log-collect-uploads/x/parts/1",
		Err: &net.DNSError{Err: "no such host", Name: "acli.sangfor.com.cn", IsNotFound: true},
	}
	if isTransientTransportError(dnsErr) {
		t.Fatal("域名不存在不是平台暂时不可用，不应走瞬时故障预算")
	}

	classified := wrapTransientTransport(dnsErr)
	if !isDeliveryDNSError(classified) {
		t.Fatalf("应归类为 deliveryDNSError，实际 %T", classified)
	}
	if isDeliveryTransientError(classified) {
		t.Fatal("DNS 分类不应同时是 transient：两种处置动作完全相反")
	}
	message := classified.Error()
	if !strings.Contains(message, "无法解析平台域名") || !strings.Contains(message, "hosts") {
		t.Fatalf("文案必须指出是本机解析问题并给出处置方向，实际 %q", message)
	}
}

// upload() 会把底层错误包成「上传中断（已传 N/M 片）: ...」，
// 分类必须穿透包装，否则会退化成盲重试。
func TestDNSNotFoundSurvivesWrapping(t *testing.T) {
	wrapped := fmt.Errorf("上传中断（已传 0/339 片）: %w",
		wrapTransientTransport(&net.DNSError{Err: "no such host", Name: "acli.sangfor.com.cn", IsNotFound: true}))
	if !isDeliveryDNSError(wrapped) {
		t.Fatal("被包装的 DNS 错误必须仍能识别")
	}
	if isDeliveryTransientError(wrapped) {
		t.Fatal("被包装后不得退回 transient")
	}
}

// DNS 超时仍属链路抖动：不能因为修 DNS 分类把「DNS 服务器一时不通」也判成配置错误。
func TestDNSTimeoutStaysTransient(t *testing.T) {
	timeout := &net.DNSError{Err: "i/o timeout", Name: "acli.sangfor.com.cn", IsTimeout: true}
	if isDNENotFound(timeout) {
		t.Fatal("IsTimeout 不是 IsNotFound")
	}
	if !isTransientTransportError(timeout) {
		t.Fatal("DNS 超时应保留瞬时故障语义")
	}
	if got := deliveryAttemptBudget(wrapTransientTransport(timeout)); got != maxDeliveryTransientAttempts {
		t.Fatalf("DNS 超时预算应为 %d，实际 %d", maxDeliveryTransientAttempts, got)
	}
}

func TestDeliveryAttemptBudgetByErrorKind(t *testing.T) {
	dns := wrapTransientTransport(&net.DNSError{Err: "no such host", Name: "acli.sangfor.com.cn", IsNotFound: true})
	cases := []struct {
		name string
		err  error
		want int
	}{
		{"DNS 域名不存在", dns, maxDeliveryDNSAttempts},
		{"平台 5xx", &deliveryTransientError{reason: "平台收尾失败 HTTP 503"}, maxDeliveryTransientAttempts},
		{"业务性失败", errors.New("分片 3 大小异常"), maxDeliveryAttempts},
	}
	for _, tc := range cases {
		if got := deliveryAttemptBudget(tc.err); got != tc.want {
			t.Fatalf("%s 预算应为 %d，实际 %d", tc.name, tc.want, got)
		}
	}
}
