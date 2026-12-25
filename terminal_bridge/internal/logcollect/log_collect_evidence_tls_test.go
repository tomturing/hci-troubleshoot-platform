package logcollect

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"terminal_bridge/internal/shared/uplink"
	"testing"
	"time"
)

// 自签 HTTPS 数据面：严格校验必然失败，用于钉住「仅记录失败、拒绝降权」。
type fakeEvidencePlatform struct {
	server     *httptest.Server
	posts      atomic.Int64
	withTicket atomic.Int64
	without    atomic.Int64
}

func newFakeEvidencePlatform(t *testing.T) *fakeEvidencePlatform {
	t.Helper()
	fake := &fakeEvidencePlatform{}
	fake.server = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			return
		}
		fake.posts.Add(1)
		if r.Header.Get("X-Evidence-Ticket") == "ticket-001" {
			fake.withTicket.Add(1)
		} else {
			fake.without.Add(1)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	t.Cleanup(fake.server.Close)
	return fake
}

func evidenceConfigForTLS(url, taskID string) EvidenceConfig {
	return EvidenceConfig{
		TaskID: taskID, CaseID: "Q2026111300155", PlatformURL: url,
		Ticket: "ticket-001", TraceID: "trace-evidence-tls", NodeIP: "192.0.2.10",
	}
}

func TestEvidencePostAgainstSelfSignedPlatformRejectsAutoRelax(t *testing.T) {
	fake := newFakeEvidencePlatform(t)
	cfg := evidenceConfigForTLS(fake.server.URL, "task-evidence-tls-strict")

	// 前提校验：严格客户端确实被自签证书挡住
	strictReq, _ := http.NewRequest(http.MethodGet, fake.server.URL, nil)
	if _, err := uplink.HttpClientFor(false, 3*time.Second).Do(strictReq); err == nil || !uplink.IsUntrustedCertificateError(err) {
		t.Fatalf("测试前提不成立：自签服务端应触发证书不受信，实际 %v", err)
	}

	for i := 0; i < 2; i++ {
		_, err := cfg.PostEvidence(context.Background(), "/api/direct/log-collect/tasks/x/network-probe",
			map[string]any{"seq": i}, "")
		if err == nil || !uplink.IsUntrustedCertificateError(err) {
			t.Fatalf("第 %d 次必须报证书错误且拒绝自动放宽，实际 %v", i+1, err)
		}
		if evidenceTLSInsecure(cfg) {
			t.Fatal("证书失败不得记住放宽状态")
		}
	}
	if fake.posts.Load() != 0 {
		t.Fatalf("拒绝降权时不得有任何证据 POST 到达平台，实际 %d", fake.posts.Load())
	}
}

func TestEvidenceTLSExplicitAuthorizationStillWorks(t *testing.T) {
	// 显式授权位保留：现网正常证书下前端不会下发，不改变既有交互
	fake := newFakeEvidencePlatform(t)
	cfg := evidenceConfigForTLS(fake.server.URL, "task-evidence-tls-authorized")
	cfg.TLSInsecure = true
	if !evidenceTLSInsecure(cfg) {
		t.Fatal("显式授权必须生效")
	}

	for i := 0; i < 2; i++ {
		out, err := cfg.PostEvidence(context.Background(), "/api/direct/log-collect/tasks/x/metrics",
			map[string]any{"seq": i}, "")
		if err != nil || out["ok"] != true {
			t.Fatalf("显式授权后第 %d 次上报失败: out=%#v err=%v", i+1, out, err)
		}
	}
	if fake.posts.Load() != 2 || fake.withTicket.Load() != 2 || fake.without.Load() != 0 {
		t.Fatalf("显式授权不得放松鉴权：posts=%d ticket=%d without=%d",
			fake.posts.Load(), fake.withTicket.Load(), fake.without.Load())
	}
}

func TestEvidencePostDoesNotRelaxOnApplicationError(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "boom", http.StatusInternalServerError)
	}))
	t.Cleanup(server.Close)
	cfg := evidenceConfigForTLS(server.URL, "task-evidence-http-500")

	if _, err := cfg.PostEvidence(context.Background(), "/api/direct/log-collect/tasks/x/metrics",
		map[string]any{"seq": 1}, ""); err == nil {
		t.Fatal("HTTP 500 必须如实报错")
	}
	if evidenceTLSInsecure(cfg) {
		t.Fatal("应用错误不是证书问题，不得放宽证书校验")
	}
}
