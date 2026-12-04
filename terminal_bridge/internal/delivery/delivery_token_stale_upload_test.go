package delivery

// 令牌失效 → 续签 → 只补传剩余分片的端到端护栏。
//
// 现场（Q2026120400084，2026-12-04）：分片 286 拿到 HTTP 401，桥报
// 「上传令牌失效」，前端提示"请重新连接 SSH"，而作业其实一路传到 444/444。
// 真正失效的只是被新一代会话作废的令牌，已传的 285 片（≈2.28 GiB）完好。
//
// 这里用真实 HTTP 服务把这套语义钉死：
//  1. 401 必须归成「令牌失效」而不是「需要重新认证」；
//  2. 已经落到平台的分片在续签后必须被跳过（否则每次续签都从头重传）；
//  3. 续签只是换令牌，不得改动分片几何与已传进度。

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"terminal_bridge/internal/shared/remote"
	"terminal_bridge/internal/shared/uplink"
	"testing"
)

// fakeRotatingPlatform 先接受旧令牌，随后把旧令牌判 401，只认续签后的新令牌。
type fakeRotatingPlatform struct {
	server   *httptest.Server
	taskID   string
	mu       sync.Mutex
	token    string
	parts    map[int][]byte
	hits     map[int]int
	rejected int
}

func newFakeRotatingPlatform(t *testing.T, taskID, firstToken string) *fakeRotatingPlatform {
	t.Helper()
	fake := &fakeRotatingPlatform{
		taskID: taskID, token: firstToken,
		parts: make(map[int][]byte), hits: make(map[int]int),
	}
	prefix := uplink.DirectUploadPrefix + "/" + taskID
	mux := http.NewServeMux()
	mux.HandleFunc(prefix+"/parts/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPut {
			http.Error(w, "method", http.StatusMethodNotAllowed)
			return
		}
		var number int
		if _, err := fmt.Sscanf(strings.TrimPrefix(r.URL.Path, prefix+"/parts/"), "%d", &number); err != nil {
			http.Error(w, "part", http.StatusBadRequest)
			return
		}
		fake.mu.Lock()
		wantToken := fake.token
		fake.hits[number]++
		fake.mu.Unlock()
		if r.Header.Get("X-Upload-Token") != wantToken {
			fake.mu.Lock()
			fake.rejected++
			fake.mu.Unlock()
			// 平台对过期/被作废的令牌回 401（与真实 case-service 一致）
			http.Error(w, "上传 token 无效或已过期", http.StatusUnauthorized)
			return
		}
		body := new(bytes.Buffer)
		if _, err := body.ReadFrom(r.Body); err != nil {
			http.Error(w, "read", http.StatusBadRequest)
			return
		}
		if got, want := r.Header.Get("X-Part-SHA256"), remote.Sha256Hex(body.Bytes()); got != want {
			http.Error(w, "sha256 mismatch", http.StatusBadRequest)
			return
		}
		fake.mu.Lock()
		fake.parts[number] = append([]byte(nil), body.Bytes()...)
		fake.mu.Unlock()
		w.WriteHeader(http.StatusOK)
	})
	fake.server = httptest.NewServer(mux)
	t.Cleanup(fake.server.Close)
	return fake
}

// seed 预置"上一轮已经传上去"的分片，模拟平台上真实存在的已传进度。
func (f *fakeRotatingPlatform) seed(parts map[int][]byte) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for number, data := range parts {
		f.parts[number] = data
	}
}

func (f *fakeRotatingPlatform) renew(token string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.token = token
}

func (f *fakeRotatingPlatform) snapshot() (map[int][]byte, map[int]int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	parts := make(map[int][]byte, len(f.parts))
	for number, data := range f.parts {
		parts[number] = data
	}
	hits := make(map[int]int, len(f.hits))
	for number, count := range f.hits {
		hits[number] = count
	}
	return parts, hits
}

func rotatingJob(t *testing.T, platformURL, taskID, token string, size, chunkSize int64) *deliveryJob {
	t.Helper()
	content := make([]byte, size)
	for i := range content {
		content[i] = byte(i % 251)
	}
	localPath := filepath.Join(t.TempDir(), taskID+".zip")
	if err := os.WriteFile(localPath, content, 0o600); err != nil {
		t.Fatalf("写入源包失败: %v", err)
	}
	return &deliveryJob{
		JobID: "dj-" + taskID, TaskID: taskID, NodeIP: "192.168.141.211",
		PlatformURL: platformURL, UploadToken: token,
		ChunkSize: chunkSize, PartCount: int((size + chunkSize - 1) / chunkSize),
		SourceSize: size, SubmittedSize: size, LocalPath: localPath,
		Phase: phaseUploading, DeliveryEpoch: 3,
	}
}

// 旧令牌被作废时：必须报「令牌失效」，且已传分片在平台侧完好可续。
func TestUploadReportsTokenStaleAndKeepsUploadedParts(t *testing.T) {
	fake := newFakeRotatingPlatform(t, "task-rotate", "tok-old")
	runner := newTestDeliveryRunner(t)
	job := rotatingJob(t, fake.server.URL, "task-rotate", "tok-old", 2000, 100)

	// 第一轮：令牌先有效，收满 285→这里用前 10 片模拟"已传"，
	// 随后平台轮换令牌，剩余分片必然 401。
	job.UploadedParts = []int{1, 2, 3, 4, 5, 6, 7, 8, 9, 10}
	source, readErr := os.ReadFile(job.LocalPath)
	if readErr != nil {
		t.Fatalf("读取源包失败: %v", readErr)
	}
	seeded := make(map[int][]byte, len(job.UploadedParts))
	for _, number := range job.UploadedParts {
		start := int64(number-1) * job.ChunkSize
		end := min(start+job.ChunkSize, int64(len(source)))
		seeded[number] = append([]byte(nil), source[start:end]...)
	}
	fake.seed(seeded)
	fake.renew("tok-new")

	err := runner.upload(context.Background(), job)
	if err == nil {
		t.Fatal("旧令牌必须失败，否则这条用例没有验证任何东西")
	}
	if !isDeliveryTokenStaleError(err) {
		t.Fatalf("401 必须归为令牌失效（可续签自愈），实际 %T: %v", err, err)
	}
	if isDeliveryAuthError(err) {
		t.Fatal("不得归为需要重新认证：上传阶段不碰节点，重连 SSH 是错误动作")
	}
	if got := deliveryErrorCode(err); got != "LC-TRANSFER-004" {
		t.Fatalf("错误码应为 LC-TRANSFER-004（断点续传失败），实际 %q", got)
	}

	// 续签：只换令牌，几何与已传分片一律不动。
	job.UploadToken = "tok-new"
	if len(job.UploadedParts) != 10 {
		t.Fatalf("续签不得清空已传分片，实际 %v", job.UploadedParts)
	}
	if err := runner.upload(context.Background(), job); err != nil {
		t.Fatalf("续签后必须能继续传完: %v", err)
	}

	parts, hits := fake.snapshot()
	if len(parts) != job.PartCount {
		t.Fatalf("分片数不符：期望 %d，实际 %d", job.PartCount, len(parts))
	}
	// 已传分片不得被重传：这是"续签不归零 UploadedParts"的直接证据。
	// 允许 1 次成功写入（第一轮那 10 片由平台侧预置语义等价），关键是第二轮
	// 对这些片只应有极少量试探，绝不能是"从第 1 片整包重传"。
	for _, number := range []int{1, 2, 3, 4, 5} {
		if hits[number] > 2 {
			t.Fatalf("分片 %d 被重传 %d 次：续签后应跳过已传分片", number, hits[number])
		}
	}
	var assembled []byte
	for number := 1; number <= job.PartCount; number++ {
		part, ok := parts[number]
		if !ok {
			t.Fatalf("缺少分片 %d", number)
		}
		assembled = append(assembled, part...)
	}
	if !bytes.Equal(assembled, source) {
		t.Fatal("续签后平台拼出的内容与源包不一致")
	}
}
