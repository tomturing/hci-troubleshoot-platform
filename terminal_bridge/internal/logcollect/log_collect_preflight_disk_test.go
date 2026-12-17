package logcollect

import (
	"context"
	"strings"
	"testing"

	"terminal_bridge/internal/shared/logcontract"
)

func TestClassifyLogCollectCommandFailureKnownRoots(t *testing.T) {
	cases := []struct {
		name   string
		output string
		exit   int
		err    error
		want   string
	}{
		{
			name:   "ENOSPC 写入进度文件",
			output: "write /sf/data/local/acli/plugins/log_collect/tools/lmt_collect_info/progress.json.tmp: No space left on device",
			exit:   1,
			want:   logcontract.ErrEnvDiskLow,
		},
		{
			name:   "EPERM 写入进度文件",
			output: "write /sf/data/local/acli/plugins/log_collect/tools/lmt_collect_info/progress.json.tmp: Operation not permitted",
			exit:   1,
			want:   logcontract.ErrPlugCollectFailed,
		},
		{
			name:   "zip 退出码 15",
			output: "use zip compress dir: /sf/data/local/acli/tmp/data/log_collect/Q2026121600183, code: 15, error: Permission denied",
			exit:   1,
			want:   logcontract.ErrCollectPackageFailed,
		},
		{
			name:   "chmod 找不到压缩包",
			output: "chmod: cannot access '/sf/data/local/acli/tmp/data/log_collect/Q2026121600183.zip': No such file or directory",
			exit:   1,
			want:   logcontract.ErrCollectPackageFailed,
		},
		{
			name:   "zip 超时中断不等于包未生成",
			output: "use zip compress dir: /sf/data/local/acli/tmp/data/log_collect/Q1, code: 143, error: timeout",
			exit:   1,
			want:   logcontract.ErrPlugCollectFailed,
		},
		{
			name:   "未知非零仍是泛化执行失败",
			output: "some unexpected plugin failure",
			exit:   1,
			want:   logcontract.ErrExecNonZero,
		},
		{
			name:   "命令超时",
			output: "",
			exit:   0,
			err:    context.DeadlineExceeded,
			want:   logcontract.ErrExecTimeout,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			code, reason := classifyLogCollectCommandFailure(tc.output, tc.exit, tc.err)
			if code != tc.want {
				t.Fatalf("code = %q, want %q (reason=%q)", code, tc.want, reason)
			}
			if tc.want != logcontract.ErrExecTimeout && strings.TrimSpace(reason) == "" {
				t.Fatal("失败必须带回可读原因，不能只留空串")
			}
		})
	}
}

func TestClassifyLogCollectCommandFailureKeepsReason(t *testing.T) {
	code, reason := classifyLogCollectCommandFailure("some unexpected plugin failure", 1, nil)
	if code != logcontract.ErrExecNonZero {
		t.Fatalf("未知非零应回退 LC-EXEC-003，实际 %q", code)
	}
	if !strings.Contains(reason, "unexpected plugin failure") {
		t.Fatalf("原因应保留原始失败行，实际 %q", reason)
	}
	_, emptyReason := classifyLogCollectCommandFailure("", 7, nil)
	if !strings.Contains(emptyReason, "7") {
		t.Fatalf("无输出时原因应包含退出码，实际 %q", emptyReason)
	}
}

func TestLogCollectEstimateDays(t *testing.T) {
	cases := []struct {
		from, to string
		want     int
	}{
		{"2026-12-15", "2026-12-15", 1},
		{"2026-12-15", "2026-12-16", 2},
		{"2026-12-01", "2026-12-31", 31}, // 上限 30 天
		{"2026-12-16", "2026-12-15", 1},  // 倒置回退
		{"", "2026-12-16", 1},            // 缺值回退
		{"bad", "bad", 1},
	}
	for _, tc := range cases {
		want := tc.want
		if want > logCollectEstimateMaxDays {
			want = logCollectEstimateMaxDays
		}
		if got := logCollectEstimateDays(tc.from, tc.to); got != want {
			t.Fatalf("logCollectEstimateDays(%q,%q) = %d, want %d", tc.from, tc.to, got, want)
		}
	}
}

func TestEstimateLogCollectRequiredMB(t *testing.T) {
	if got := estimateLogCollectRequiredMB(1, 1, 1); got != logCollectMinFreeMB {
		t.Fatalf("小规模任务应保底 acli 下限 %dMB，实际 %d", logCollectMinFreeMB, got)
	}
	// Q2026121600183：26 台 × 2 天 × 2 专项，不能被固定 6GB 放过。
	want := logCollectEstimateBaseMB + 26*2*2*logCollectEstimatePerHostModuleDay
	if got := estimateLogCollectRequiredMB(26, 2, 2); got != want {
		t.Fatalf("26×2×2 估算 = %d, want %d", got, want)
	}
	if got := estimateLogCollectRequiredMB(0, 0, 0); got != logCollectMinFreeMB {
		t.Fatalf("非法规模必须归一化到 1 并保底，实际 %d", got)
	}
	clamped := logCollectEstimateBaseMB + 3*logCollectEstimateMaxDays*logCollectEstimatePerHostModuleDay
	if got := estimateLogCollectRequiredMB(3, 99, 1); got != clamped {
		t.Fatalf("超过 30 天应封顶，实际 %d want %d", got, clamped)
	}
}

func TestApplyLogCollectDiskEstimateAndClassify(t *testing.T) {
	finding := parseHostHealthOutput("10.44.216.210", "DISK 10240000\n") // 10000MB
	required := estimateLogCollectRequiredMB(26, 2, 2)
	applyLogCollectDiskEstimate(&finding, required, 26, 2, 2)
	if !finding.CollectionDiskLow || finding.DiskLow {
		t.Fatalf("10000MB < %dMB 应判采集空间不足且不误判安装下限：%+v", required, finding)
	}
	if finding.RequiredMB != required || finding.EstimateHosts != 26 || finding.EstimateDays != 2 || finding.EstimateModules != 2 {
		t.Fatalf("估算依据未落到 finding：%+v", finding)
	}
	if finding.code() != logcontract.ErrEnvDiskLow {
		t.Fatalf("采集空间不足应出 LC-ENV-004，实际 %q", finding.code())
	}
	code, errType, message := classifyPluginFindings([]logCollectHostFinding{finding})
	if code != logcontract.ErrEnvDiskLow || errType != "collect_disk_low" {
		t.Fatalf("classify = %q/%q, want LC-ENV-004/collect_disk_low", code, errType)
	}
	for _, want := range []string{"10.44.216.210", "10000MB", "34304MB", "保守估算", "26 台目标", "2 天", "2 个专项"} {
		if !strings.Contains(message, want) {
			t.Fatalf("文案缺少 %q：%s", want, message)
		}
	}

	enough := parseHostHealthOutput("10.44.216.210", "DISK 40960000\n") // 40000MB
	applyLogCollectDiskEstimate(&enough, required, 26, 2, 2)
	if enough.CollectionDiskLow || enough.code() != "" {
		t.Fatalf("空间足够时不得误拦：%+v", enough)
	}

	installLow := parseHostHealthOutput("10.44.216.210", "DISK 102400\n") // 100MB
	applyLogCollectDiskEstimate(&installLow, required, 26, 2, 2)
	if !installLow.DiskLow || !installLow.CollectionDiskLow {
		t.Fatalf("低于安装下限应同时命中两种判定：%+v", installLow)
	}
	if code, _, _ := classifyPluginFindings([]logCollectHostFinding{installLow}); code != logcontract.ErrInstallPluginDiskLow {
		t.Fatalf("安装下限优先于采集估算，实际 %q", code)
	}

	unprobed := logCollectHostFinding{IP: "10.44.216.210", AvailableMB: -1}
	applyLogCollectDiskEstimate(&unprobed, required, 26, 2, 2)
	if unprobed.CollectionDiskLow || unprobed.RequiredMB != 0 {
		t.Fatalf("探测失败不得猜空间不足：%+v", unprobed)
	}
}
