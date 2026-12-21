package cluster

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
)

type stubPtyRunner struct {
	output   string
	exitCode int
	err      error
}

func (s stubPtyRunner) RunCommandPty(context.Context, string, time.Duration) (string, int, error) {
	return s.output, s.exitCode, s.err
}

func TestNodeListDetailed(t *testing.T) {
	cases := []struct {
		name       string
		runner     stubPtyRunner
		wantType   string
		wantSubstr string
		wantCount  int
	}{
		{
			name:      "正常返回节点列表",
			runner:    stubPtyRunner{output: `{"data":[{"ip":"10.0.0.1","name":"n1"},{"ip":"10.0.0.2","name":"n2"}]}`},
			wantType:  "",
			wantCount: 2,
		},
		{
			name:       "HTTP 408 请求超时",
			runner:     stubPtyRunner{output: "ERROR: The HTTP status code is 408, request timeout", exitCode: 1},
			wantType:   "spc_hosts_command_failed",
			wantSubstr: "HTTP 408",
		},
		{
			name:       "HTTP 400 读取配置失败",
			runner:     stubPtyRunner{output: `The HTTP status code is 400, {"message":"读取配置失败"}`, exitCode: 1},
			wantType:   "spc_hosts_command_failed",
			wantSubstr: "读取配置失败",
		},
		{
			name:       "执行超时",
			runner:     stubPtyRunner{err: context.DeadlineExceeded},
			wantType:   "spc_hosts_command_failed",
			wantSubstr: "执行超时",
		},
		{
			name:       "空清单",
			runner:     stubPtyRunner{output: `{"data":[]}`},
			wantType:   "spc_hosts_empty_output",
			wantSubstr: "空清单",
		},
		{
			name:       "非 JSON 异常输出",
			runner:     stubPtyRunner{output: "Invalid option: --formatter"},
			wantType:   "spc_hosts_invalid_output",
			wantSubstr: "解析为空",
		},
		{
			name:       "未知命令错误",
			runner:     stubPtyRunner{err: errors.New("boom"), output: "something failed", exitCode: 2},
			wantType:   "spc_hosts_command_failed",
			wantSubstr: "boom",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			nodes, errType, errDetail := NodeListDetailed(tc.runner, context.Background())
			if len(nodes) != tc.wantCount {
				t.Fatalf("节点数量 = %d，期望 %d", len(nodes), tc.wantCount)
			}
			if errType != tc.wantType {
				t.Fatalf("错误类型 = %q，期望 %q（detail=%q）", errType, tc.wantType, errDetail)
			}
			if tc.wantSubstr != "" && !strings.Contains(errDetail, tc.wantSubstr) {
				t.Fatalf("错误详情 %q 不包含 %q", errDetail, tc.wantSubstr)
			}
		})
	}
}
