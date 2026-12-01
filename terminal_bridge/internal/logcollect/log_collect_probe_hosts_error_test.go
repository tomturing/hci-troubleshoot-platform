package logcollect

import (
	"context"
	"strings"
	"testing"
)

// TestClassifyNodeListFailure 锁定「节点清单为空」的三种真实原因。
//
// 背景 Q2026113001344：acli 因 alert 字段 integer 与 schema 的 [string,null]
// 不符，把整批 13 台节点判废；平台只看到 hosts_count=0，把工具缺陷说成
// 「集群没有节点」。分类一旦退化成单一文案，这个区分就永久丢失。
func TestClassifyNodeListFailure(t *testing.T) {
	cases := []struct {
		name     string
		output   string
		exitCode int
		err      error
		wantType string
		wantPart []string
	}{
		{
			name:     "schema 校验失败归 invalid_output",
			output:   "ERROR: 2026/11/30 16:15:26 utils.go:361: [SF_DCODE 0x3E] Invalid option: 12.alert: Invalid type. Expected: [string,null], given: integer.\nERROR: validator.go:78: The output result does not meet the expected format.",
			wantType: nodeListInvalidOutput,
			wantPart: []string{"12.alert", "校验拒绝"},
		},
		{
			name:     "命令成功但无输出归 empty_output",
			exitCode: 0,
			wantType: nodeListEmptyOutput,
			wantPart: []string{"未返回任何节点"},
		},
		{
			name:     "非零退出且无输出归 command_failed",
			exitCode: 127,
			wantType: nodeListCommandFailed,
			wantPart: []string{"exit=127"},
		},
		{
			name:     "超时无输出归 command_failed 且带底层原因",
			err:      context.DeadlineExceeded,
			wantType: nodeListCommandFailed,
			wantPart: []string{"deadline"},
		},
		{
			name:     "有 JSON 但解析不出节点数组仍归 invalid_output",
			output:   `{"@timestamp":"2026-11-30","level":"error","msg":"open /sys/fs/cgroup failed"}`,
			wantType: nodeListInvalidOutput,
			wantPart: []string{"无法解析为节点数组"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := classifyNodeListFailure(tc.output, tc.exitCode, tc.err)
			if got.errType != tc.wantType {
				t.Fatalf("errType = %q，期望 %q", got.errType, tc.wantType)
			}
			for _, part := range tc.wantPart {
				if !strings.Contains(got.detail, part) {
					t.Fatalf("detail 缺少 %q：%s", part, got.detail)
				}
			}
			if strings.Contains(got.detail, "SF_DCODE") {
				t.Fatalf("detail 不应泄露内部 dcode：%s", got.detail)
			}
			if len(got.detail) > 220 {
				t.Fatalf("detail 未截断，长度 %d", len(got.detail))
			}
		})
	}
}

// TestPickNodeListFailurePrefersInvalidOutput 防止备选命令（多数构建里并不存在）
// 产生的 command_failed 覆盖掉主命令「数据存在但被校验判废」这一关键结论。
func TestPickNodeListFailurePrefersInvalidOutput(t *testing.T) {
	invalid := nodeListFailure{errType: nodeListInvalidOutput, detail: "校验拒绝"}
	failed := nodeListFailure{errType: nodeListCommandFailed, detail: "命令不存在"}

	if got := pickNodeListFailure(failed, invalid); got.errType != nodeListInvalidOutput {
		t.Fatalf("备选校验失败应胜出，实际 %q", got.errType)
	}
	if got := pickNodeListFailure(invalid, failed); got.errType != nodeListInvalidOutput {
		t.Fatalf("主命令校验失败不应被覆盖，实际 %q", got.errType)
	}
}

// TestNodeListFailureCatalogNoteAlwaysPointsToManualIP 三类文案都必须给可执行动作：
// 「全部节点」在清单拿不到时必然失败，提示不能只说「获取失败」。
func TestNodeListFailureCatalogNoteAlwaysPointsToManualIP(t *testing.T) {
	for _, errType := range []string{nodeListInvalidOutput, nodeListEmptyOutput, nodeListCommandFailed} {
		note := nodeListFailure{errType: errType}.catalogNote()
		if !strings.Contains(note, "手动填写") {
			t.Fatalf("%s 的文案缺少手填指引：%s", errType, note)
		}
	}
}
