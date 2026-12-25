package obslog

// 桥日志直传证书策略护栏（2026-12-24 收口为「仅记录失败、拒绝降权」）。
//
// 现网证书均为正常受信证书：证书不受信必须如实报错并写 log_upload.tls_rejected，
// 绝不自动放宽或记住放宽状态；非证书类失败维持原有处理语义。

import (
	"io"
	stdlog "log"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"terminal_bridge/internal/shared/uplink"
)

func TestLogUploadRejectsTLSRelaxForSelfSignedPlatform(t *testing.T) {
	var hits int32
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
		w.WriteHeader(http.StatusNoContent)
	})

	server := httptest.NewUnstartedServer(handler)
	server.Config.ErrorLog = stdlog.New(io.Discard, "", 0)
	server.StartTLS()
	defer server.Close()

	endpoint := server.URL + "/api/bridge-logs/direct"
	uploader := newLogUploader()

	for i := 0; i < 2; i++ {
		_, err := uploader.sendBatch([]byte("payload"), endpoint, "token-123456")
		if err == nil || !uplink.IsUntrustedCertificateError(err) {
			t.Fatalf("第 %d 批必须报证书不受信并拒绝自动放宽，实际: %v", i+1, err)
		}
	}
	if got := atomic.LoadInt32(&hits); got != 0 {
		t.Fatalf("拒绝降权时不得有任何批次到达平台，实际 %d", got)
	}
}

func TestLogUploadKeepsStrictTLSForUnknownFailures(t *testing.T) {
	// 非证书类失败不能被误判成证书问题：HTTP 500 仍正常返回响应供后续重试。
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer server.Close()

	uploader := newLogUploader()
	response, err := uploader.sendBatch([]byte("payload"), server.URL+"/api/bridge-logs/direct", "token-123456")
	if err != nil {
		t.Fatalf("HTTP 500 属于可重试失败，应返回响应而不是连接错误: %v", err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusInternalServerError {
		t.Fatalf("应如实返回 HTTP 500，实际 %d", response.StatusCode)
	}
}
