package uplink

// 平台证书信任判定与 HTTP 客户端构造（交付通道与桥日志直传通道共用）。
//
// 第一性原理：TLS 证书校验是客户端对抗中间人的唯一边界；在现网证书全部为
// 正常受信证书的前提下，"校验失败就自动跳过校验"会把任意证书错误变成一次
// 静默降权，凭空引入中间人风险（证书过期、换域名、缺中间 CA 同样会触发）。
//
// 因此 2026-12-24 收口为「仅记录失败、拒绝降权」：
//   - IsUntrustedCertificateError 保留，用于识别证书类失败、写 WARN 留痕，
//     以及把 x509 从"可重试的网络抖动"中摘出去；
//   - HttpClientFor(insecure=true) 仅服务于显式授权位（用户确认的 tls_insecure），
//     绝不由任何通道在握手失败后自动置位或自动重试；
//   - 鉴权边界不放松：令牌始终绑定 task_id / 工单。

import (
	"crypto/tls"
	"crypto/x509"
	"errors"
	"net/http"
	"time"
)

// IsUntrustedCertificateError 判断是否为"证书不受信"类失败。
//
// 必须能穿透 url.Error 包装：Go 的 http.Client 返回的握手错误是
// `*url.Error`，直接比对类型会发现不了里面的 x509 原因。
func IsUntrustedCertificateError(err error) bool {
	if err == nil {
		return false
	}
	var certErr *tls.CertificateVerificationError
	if errors.As(err, &certErr) {
		return true
	}
	var authorityErr x509.UnknownAuthorityError
	if errors.As(err, &authorityErr) {
		return true
	}
	var hostnameErr x509.HostnameError
	if errors.As(err, &hostnameErr) {
		return true
	}
	return false
}

// HttpClientFor 构造 HTTP 客户端；insecure 为真时跳过服务端证书校验。
//
// 刻意做成"按调用点决定"而不是全局开关：放宽的范围必须与授权范围等长，
// 否则一次放宽会永久污染整个进程。
func HttpClientFor(insecure bool, timeout time.Duration) *http.Client {
	client := &http.Client{Timeout: timeout}
	if !insecure {
		return client
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.TLSClientConfig = &tls.Config{
		// #nosec G402 -- 客户内网自签平台，放宽范围限定在单次调用/单个 endpoint
		InsecureSkipVerify: true,
	}
	client.Transport = transport
	return client
}
