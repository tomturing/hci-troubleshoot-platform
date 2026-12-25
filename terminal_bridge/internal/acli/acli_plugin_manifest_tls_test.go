package acli

// 阶段二 manifest 通道的证书策略单测（2026-12-24 收口为「仅记录失败、拒绝降权」）。
//
// 要证明的三件事：
//  1. 自签/不受信证书下绝不自动放宽、绝不重试，由调用方记录 tls_rejected；
//  2. 401/5xx 不得触发第二次请求；
//  3. 显式授权位仍按既有契约生效，正常证书路径零变化。

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

// tlsTestCaseID 与 manifestJSON 里固化的 case_id 保持一致，否则会先撞
// manifest_case_mismatch，测不到证书路径。
const tlsTestCaseID = "Q2026111800001"

// newAcliPluginTestTLSServer 造一个**自签证书**的平台端（httptest 的证书链
// 不在客户机信任库里，正好等价于现场自签平台）。
func newAcliPluginTestTLSServer(t *testing.T, status int, hits *int32) *httptest.Server {
	t.Helper()
	body := manifestJSON(t, newTestPluginDesired())
	return httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(hits, 1)
		if r.Header.Get("X-Plugin-Ticket") != "ticket-1" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if status != http.StatusOK {
			w.WriteHeader(status)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(body)
	}))
}

func TestFetchAcliPluginManifestRejectsAutoRelaxOnSelfSigned(t *testing.T) {
	var hits int32
	server := newAcliPluginTestTLSServer(t, http.StatusOK, &hits)
	defer server.Close()

	manifest, relaxed, err := fetchAcliPluginManifest(nil, context.Background(), server.URL, "ticket-1", tlsTestCaseID, false)
	if err == nil {
		t.Fatal("证书不受信时必须直接失败，不得自动放宽")
	}
	if relaxed || manifest != nil {
		t.Fatalf("拒绝降权时不得回报 relaxed=true 或返回清单: relaxed=%v manifest=%+v", relaxed, manifest)
	}
	if got := atomic.LoadInt32(&hits); got != 0 {
		t.Fatalf("证书握手失败不得自动重试，实际落到平台 %d 次", got)
	}
}

func TestFetchAcliPluginManifestStrictPathNeedsNoRelax(t *testing.T) {
	// 回环 http 被 validatePluginPlatformURL 明确放行（无公网中间人风险），
	// 用它证明"信任链成立时不触发放宽"。
	var hits int32
	body := manifestJSON(t, newTestPluginDesired())
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
		_, _ = w.Write(body)
	}))
	defer server.Close()

	manifest, relaxed, err := fetchAcliPluginManifest(nil, context.Background(), server.URL, "ticket-1", tlsTestCaseID, false)
	if err != nil {
		t.Fatalf("信任链成立时不应失败: %v", err)
	}
	if relaxed {
		t.Fatalf("未发生证书失败时不得标记 relaxed")
	}
	if manifest == nil || len(manifest.Plugins) != 1 {
		t.Fatalf("清单内容不符: %+v", manifest)
	}
	if got := atomic.LoadInt32(&hits); got != 1 {
		t.Fatalf("不应有重试，实际请求 %d 次", got)
	}
}

func TestFetchAcliPluginManifestDoesNotRelaxOnServerError(t *testing.T) {
	// 5xx 与证书无关：放宽校验也解决不了，重试只会把失败延迟一个 RTT。
	// 这里直接走已授权放宽的路径，确保请求能真正到达 HTTP 层（否则测的是握手）。
	var hits int32
	server := newAcliPluginTestTLSServer(t, http.StatusInternalServerError, &hits)
	defer server.Close()

	_, relaxed, err := fetchAcliPluginManifest(nil, context.Background(), server.URL, "ticket-1", tlsTestCaseID, true)
	if err == nil {
		t.Fatalf("5xx 必须报错")
	}
	if relaxed {
		t.Fatalf("5xx 不得标记 relaxed")
	}
	if code := acliPluginErrorCode(err); code != "manifest_http_error" {
		t.Fatalf("原因码应为 manifest_http_error，实际 %s", code)
	}
	if got := atomic.LoadInt32(&hits); got != 1 {
		t.Fatalf("5xx 不得重试，实际请求 %d 次", got)
	}
}

func TestFetchAcliPluginManifestDoesNotRelaxOnUnauthorized(t *testing.T) {
	// 票据问题更不能用放宽校验掩盖：那会把鉴权失败伪装成网络问题。
	var hits int32
	server := newAcliPluginTestTLSServer(t, http.StatusOK, &hits)
	defer server.Close()

	_, relaxed, err := fetchAcliPluginManifest(nil, context.Background(), server.URL, "wrong-ticket", tlsTestCaseID, true)
	if err == nil {
		t.Fatalf("401 必须报错")
	}
	if relaxed {
		t.Fatalf("401 不得标记 relaxed")
	}
	if code := acliPluginErrorCode(err); code != "plugin_ticket_rejected" {
		t.Fatalf("原因码应为 plugin_ticket_rejected，实际 %s", code)
	}
	// 第一次请求就已经是 401（http 状态，不是 TLS 握手失败），不得再发第二次。
	if got := atomic.LoadInt32(&hits); got != 1 {
		t.Fatalf("401 不得重试，实际请求 %d 次", got)
	}
}

func TestFetchAcliPluginManifestDoesNotMaskCertificateFailureWithServerError(t *testing.T) {
	// 拒绝自动降权后，自签 + 502 只会看到首次证书失败，绝不重试出第二次请求。
	var hits int32
	server := newAcliPluginTestTLSServer(t, http.StatusBadGateway, &hits)
	defer server.Close()

	_, relaxed, err := fetchAcliPluginManifest(nil, context.Background(), server.URL, "ticket-1", tlsTestCaseID, false)
	if err == nil {
		t.Fatal("证书不受信时必须报错")
	}
	if relaxed {
		t.Fatal("不得标记 relaxed")
	}
	if got := atomic.LoadInt32(&hits); got != 0 {
		t.Fatalf("证书握手失败不得自动重试，实际请求 %d 次", got)
	}
}

func TestFetchAcliPluginManifestInsecureAuthorizedSkipsStrictAttempt(t *testing.T) {
	// 前端已显式授权放宽时，第一次就用放宽 client：不应再走一遍注定失败的严格请求。
	var hits int32
	server := newAcliPluginTestTLSServer(t, http.StatusOK, &hits)
	defer server.Close()

	manifest, relaxed, err := fetchAcliPluginManifest(nil, context.Background(), server.URL, "ticket-1", tlsTestCaseID, true)
	if err != nil {
		t.Fatalf("已授权放宽时应直接成功: %v", err)
	}
	if relaxed {
		t.Fatalf("已授权放宽不属于本次自动放宽，relaxed 应为 false")
	}
	if manifest == nil || len(manifest.Plugins) != 1 {
		t.Fatalf("清单内容不符: %+v", manifest)
	}
	if got := atomic.LoadInt32(&hits); got != 1 {
		t.Fatalf("已授权放宽时只应请求 1 次，实际 %d", got)
	}
}

func TestFetchAcliPluginManifestRejectsInsecurePlatformURL(t *testing.T) {
	// 放宽证书不等于放开协议：公网明文仍必须被拒，否则票据在链路上裸奔。
	_, _, err := fetchAcliPluginManifest(nil, context.Background(), "http://hci.example.com", "ticket-1", tlsTestCaseID, false)
	if err == nil {
		t.Fatalf("公网 http 平台地址必须拒绝")
	}
	if code := acliPluginErrorCode(err); code != "platform_url_insecure" {
		t.Fatalf("原因码应为 platform_url_insecure，实际 %s", code)
	}
	// 错误详情里必须出现被拒的地址，便于现场核对。
	if !strings.Contains(err.Error(), "hci.example.com") {
		t.Fatalf("错误信息应带上被拒地址: %v", err)
	}
}
