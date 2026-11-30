package logcollect

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestRuntimeWatcherStoreSaveLoadDeleteAndTTL(t *testing.T) {
	tmpDir := t.TempDir()
	prev := runtimeWatcherStoreDirOverride
	runtimeWatcherStoreDirOverride = tmpDir
	t.Cleanup(func() {
		runtimeWatcherStoreDirOverride = prev
	})

	cfg := EvidenceConfig{
		TaskID:       "task-persist-001",
		CaseID:       "Q2026113000010",
		PlatformURL:  "https://htp.example.local",
		Ticket:       "v2.9999999999.Y2xpZW50.1.sig",
		TraceID:      "trace-persist-001",
		UploadMode:   "acli_direct",
		NodeIP:       "192.168.0.180",
		CustomUI:     "https://htp.example.local",
		TLSInsecure:  true,
		LogServerURL: "https://log.example.local",
	}

	saveRuntimeWatcherRecord(cfg)
	path := runtimeWatcherRecordPath(cfg.TaskID)
	if _, err := os.Stat(path); err != nil {
		t.Fatalf("期望持久化文件存在，实际错误: %v", err)
	}

	loaded := loadPersistedRuntimeWatchers(time.Now().UTC())
	if len(loaded) != 1 {
		t.Fatalf("期望加载 1 条持久化记录，实际 %d", len(loaded))
	}
	if loaded[0].TaskID != cfg.TaskID || loaded[0].CaseID != cfg.CaseID || loaded[0].NodeIP != cfg.NodeIP {
		t.Fatalf("加载记录字段不匹配: %+v", loaded[0])
	}

	// 超过 24h TTL 的记录应自动清理，避免僵尸协程复活
	expired := loadPersistedRuntimeWatchers(time.Now().UTC().Add(runtimeWatcherPersistTTL + time.Minute))
	if len(expired) != 0 {
		t.Fatalf("过期记录应被忽略并清理，实际返回 %d", len(expired))
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("过期记录文件应已被删除，实际 stat err=%v", err)
	}

	// 重新写入后验证显式删除
	saveRuntimeWatcherRecord(cfg)
	deleteRuntimeWatcherRecord(cfg.TaskID)
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("删除后文件不应存在，实际 stat err=%v", err)
	}

	// 损坏 JSON 文件应被安全清除而不 panic
	badPath := filepath.Join(tmpDir, runtimeWatcherFilePrefix+"corrupt"+runtimeWatcherFileSuffix)
	if err := os.WriteFile(badPath, []byte("{bad-json"), 0o600); err != nil {
		t.Fatalf("写入测试损坏文件失败: %v", err)
	}
	if got := loadPersistedRuntimeWatchers(time.Now().UTC()); len(got) != 0 {
		t.Fatalf("损坏记录不应被加载，实际 %d", len(got))
	}
}
