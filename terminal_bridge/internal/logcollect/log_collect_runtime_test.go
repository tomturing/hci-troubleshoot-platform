package logcollect

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"terminal_bridge/internal/shared/acliout"
	"testing"
	"time"
)

func TestClassifyRuntimeFromProgressStages(t *testing.T) {
	t.Run("采集运行中归类为 S4 与可自愈", func(t *testing.T) {
		p := ClassifyRuntimeFromProgress(acliout.Progress{
			NodeState: acliout.NodeRunning,
			Percent:   42,
			Status:    "收集任务进行中！",
			Hosts:     []acliout.Host{{IP: "192.168.0.180", Status: "running", Percent: "42%"}},
		}, "acli_direct", false, "acli_progress")
		if p.Stage != "S4" || p.Status != "collecting" || !p.Recoverable {
			t.Fatalf("期望 S4/collecting/recoverable=true，实际 %+v", p)
		}
		if p.Progress == nil || *p.Progress != 42 {
			t.Fatalf("期望进度 42，实际 %+v", p.Progress)
		}
		if len(p.HostsDetail) != 1 {
			t.Fatalf("期望带 1 条节点明细，实际 %+v", p.HostsDetail)
		}
	})

	t.Run("运行中且正在直传归类为 S5 uploading", func(t *testing.T) {
		p := ClassifyRuntimeFromProgress(acliout.Progress{
			NodeState:   acliout.NodeRunning,
			Percent:     88,
			UploadState: "上传中",
		}, "acli_direct", false, "acli_progress")
		if p.Stage != "S5" || p.Status != "uploading" || !p.Recoverable {
			t.Fatalf("期望 S5/uploading/recoverable=true，实际 %+v", p)
		}
	})

	t.Run("P1 采集完成且直传成功归类为 S6 等待归档核验", func(t *testing.T) {
		p := ClassifyRuntimeFromProgress(acliout.Progress{
			NodeState:   acliout.NodeCompleted,
			Percent:     100,
			UploadState: "上传成功",
			ArchiveSize: 25 * 1024 * 1024,
		}, "acli_direct", false, "acli_progress")
		if p.Stage != "S6" || p.Status != "completed" || !p.Recoverable {
			t.Fatalf("期望 S6/completed/recoverable=true，实际 %+v", p)
		}
		if p.ArchiveSize == nil || *p.ArchiveSize != 25*1024*1024 {
			t.Fatalf("期望保留归档大小，实际 %+v", p.ArchiveSize)
		}
	})

	t.Run("P1 节点报错保持可自愈不直接判死", func(t *testing.T) {
		p := ClassifyRuntimeFromProgress(acliout.Progress{
			NodeState:   acliout.NodeCompleted,
			Percent:     100,
			UploadState: "上传失败",
			UploadError: "connection timeout",
		}, "acli_direct", false, "acli_progress")
		if p.Stage != "S5" || p.Status != "completed" || !p.Recoverable {
			t.Fatalf("P1 节点报错必须保留可自愈，不得误杀任务，实际 %+v", p)
		}
		if p.ErrorMessage != "connection timeout" {
			t.Fatalf("期望透传 UploadError，实际 %q", p.ErrorMessage)
		}
		if p.UploadState != "上传失败" || p.UploadError != "connection timeout" {
			t.Fatalf("期望携带节点上传自述原文供平台持久化失败证据，实际 %+v", p)
		}
	})

	t.Run("P2 节点打包完成归类为 S5 等待本地中转", func(t *testing.T) {
		p := ClassifyRuntimeFromProgress(acliout.Progress{
			NodeState:   acliout.NodeCompleted,
			Percent:     100,
			ArchivePath: "/sf/data/local/acli/tmp/data/log_collect/Q2026112900001.zip",
		}, "bridge_relay", false, "inspect_active")
		if p.Stage != "S5" || p.Status != "completed" || !p.Recoverable {
			t.Fatalf("P2 完成采集应归类 S5/completed，实际 %+v", p)
		}
	})

	t.Run("节点 abnormal 归类为不可自愈失败", func(t *testing.T) {
		p := ClassifyRuntimeFromProgress(acliout.Progress{
			NodeState: acliout.NodeAbnormal,
			Status:    "收集失败：磁盘空间不足",
		}, "acli_direct", false, "acli_progress")
		if p.Stage != "S4" || p.Status != "failed" || p.Recoverable {
			t.Fatalf("abnormal 必须落 failed 且 recoverable=false，实际 %+v", p)
		}
	})

	t.Run("本地正在传输时优先归类 S5", func(t *testing.T) {
		p := ClassifyRuntimeFromProgress(acliout.Progress{
			NodeState: acliout.NodeCompleted,
			Percent:   65,
		}, "bridge_relay", true, "bridge_relay")
		if p.Stage != "S5" || p.Status != "uploading" || !p.Recoverable {
			t.Fatalf("本地活跃传输应归类 S5/uploading，实际 %+v", p)
		}
	})

	t.Run("残留包体积不得上报给 HTP", func(t *testing.T) {
		p := ClassifyRuntimeFromProgress(acliout.Progress{
			NodeState:       acliout.NodeRunning,
			Percent:         20,
			ArchiveSize:     999999,
			ArchiveResidual: true,
		}, "bridge_relay", false, "acli_progress")
		if p.ArchiveSize != nil {
			t.Fatalf("残留包体积不得上报，实际 %+v", p.ArchiveSize)
		}
	})
}

func TestReportRuntimeStatePostsContractAndDetectsTerminalProtection(t *testing.T) {
	var seen sync.Map
	var hits atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := hits.Add(1)
		seen.Store("path", r.URL.Path)
		seen.Store("ticket", r.Header.Get("X-Evidence-Ticket"))
		seen.Store("trace", r.Header.Get("X-Trace-ID"))
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		seen.Store("body", body)
		w.Header().Set("Content-Type", "application/json")
		if n == 1 {
			_, _ = w.Write([]byte(`{"ok":true,"ignored":false}`))
			return
		}
		_, _ = w.Write([]byte(`{"ok":true,"ignored":true,"reason":"terminal_protected"}`))
	}))
	defer server.Close()

	cfg := EvidenceConfig{
		TaskID:      "task-rt-1",
		CaseID:      "Q2026112900001",
		PlatformURL: server.URL,
		Ticket:      "ev.ticket.1",
		TraceID:     "trace-rt-1",
		UploadMode:  "acli_direct",
	}

	pct := 55
	protected, err := ReportRuntimeState(context.Background(), cfg, RuntimeStatePayload{
		Stage:       "S4",
		Status:      "collecting",
		Progress:    &pct,
		Recoverable: true,
		Source:      "acli_progress",
	})
	if err != nil {
		t.Fatalf("首次运行态上报失败: %v", err)
	}
	if protected {
		t.Fatalf("首次上报不应触发终态保护")
	}
	if got, _ := seen.Load("path"); got != "/api/direct/log-collect/tasks/task-rt-1/runtime-state" {
		t.Fatalf("路径不匹配: %v", got)
	}
	if got, _ := seen.Load("ticket"); got != "ev.ticket.1" {
		t.Fatalf("票据头缺失: %v", got)
	}
	if got, _ := seen.Load("trace"); got != "trace-rt-1" {
		t.Fatalf("调用链头缺失: %v", got)
	}

	// 第二次模拟 HTP 已进入终态保护
	protected2, err := ReportRuntimeState(context.Background(), cfg, RuntimeStatePayload{
		Stage:       "S5",
		Status:      "uploading",
		Recoverable: true,
		Source:      "acli_progress",
	})
	if err != nil {
		t.Fatalf("第二次上报失败: %v", err)
	}
	if !protected2 {
		t.Fatalf("期望识别 terminal_protected=true 以便停止后台观测")
	}
}

func TestStopRuntimeWatcherIdempotent(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	runtimeWatchers.Store("task-stop-test", &runtimeWatcherEntry{cancel: cancel})
	StopRuntimeWatcher("task-stop-test")
	select {
	case <-ctx.Done():
	case <-time.After(100 * time.Millisecond):
		t.Fatalf("StopRuntimeWatcher 未取消既有协程上下文")
	}
	// 重复停止必须幂等不 panic
	StopRuntimeWatcher("task-stop-test")
	StopRuntimeWatcher("")
}
