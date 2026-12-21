package logcollect

import (
	"context"
	"encoding/json"
	"golang.org/x/crypto/ssh"
	"os"
	"path/filepath"
	"strings"
	"terminal_bridge/internal/shared/models"
	"terminal_bridge/internal/shared/remote"
	"terminal_bridge/internal/sshx"
	"terminal_bridge/internal/sshx/session"
	"testing"
	"time"
)

// TestBuildLogCollectCreateCommand 覆盖参数白名单与命令转义。
// 插件不防注入，bridge 是最后一道防线：任何非法输入都必须被拒绝，绝不能进入命令行。
func TestBuildLogCollectCreateCommand(t *testing.T) {
	base := models.InMessage{
		TicketNo: "Q20261022001",
		Modules:  []string{"network"},
		DateFrom: "2026-10-21",
		DateTo:   "2026-10-22",
		IPs:      "192.0.2.10,192.0.2.11",
	}

	t.Run("最小合法参数", func(t *testing.T) {
		command, errType, errMsg := buildLogCollectCreateCommand(base)
		if errType != "" {
			t.Fatalf("不应拒绝：%s %s", errType, errMsg)
		}
		for _, fragment := range []string{
			"log_collect create",
			"-s 'Q20261022001'",
			"-m 'network'",
			"-d '2026-10-21,2026-10-22'",
			"-i '192.0.2.10,192.0.2.11'",
		} {
			if !strings.Contains(command, fragment) {
				t.Fatalf("命令缺少片段 %q，实际：%s", fragment, command)
			}
		}
	})

	t.Run("默认专项 other 且去重", func(t *testing.T) {
		req := base
		req.Modules = []string{"other", "other", "core"}
		command, errType, _ := buildLogCollectCreateCommand(req)
		if errType != "" {
			t.Fatalf("不应拒绝：%s", errType)
		}
		if !strings.Contains(command, "-m 'other,core'") {
			t.Fatalf("专项应去重且保持顺序，实际：%s", command)
		}
	})

	t.Run("额外路径与上传地址", func(t *testing.T) {
		req := base
		req.ExtraPaths = []string{"/sf/data/local/a", "/tmp/b.txt"}
		req.RemoteURL = "http://acli.sangfor.com.cn:5888/"
		command, errType, _ := buildLogCollectCreateCommand(req)
		if errType != "" {
			t.Fatalf("不应拒绝：%s", errType)
		}
		if !strings.Contains(command, "-p '/sf/data/local/a,/tmp/b.txt'") {
			t.Fatalf("额外路径拼装错误：%s", command)
		}
		if !strings.Contains(command, "-u 'http://acli.sangfor.com.cn:5888/'") {
			t.Fatalf("上传地址拼装错误：%s", command)
		}
	})

	rejectCases := []struct {
		name    string
		mutate  func(*models.InMessage)
		errType string
	}{
		{"工单号含分号", func(r *models.InMessage) { r.TicketNo = "Q1;rm -rf /" }, "invalid_ticket"},
		{"工单号含空格", func(r *models.InMessage) { r.TicketNo = "Q1 2" }, "invalid_ticket"},
		{"工单号超长", func(r *models.InMessage) { r.TicketNo = strings.Repeat("A", 33) }, "invalid_ticket"},
		{"未知专项", func(r *models.InMessage) { r.Modules = []string{"rootkit"} }, "invalid_module"},
		{"日期格式错误", func(r *models.InMessage) { r.DateFrom = "2026/10/21" }, "invalid_date"},
		{"日期倒置", func(r *models.InMessage) { r.DateFrom = "2026-10-23" }, "invalid_date"},
		{"超过 30 天", func(r *models.InMessage) { r.DateFrom = "2026-08-01" }, "invalid_date"},
		{"非法 IP", func(r *models.InMessage) { r.IPs = "1.2.3.999" }, "invalid_ips"},
		{"注入型 IP", func(r *models.InMessage) { r.IPs = "1.1.1.1;id" }, "invalid_ips"},
		{"相对路径", func(r *models.InMessage) { r.ExtraPaths = []string{"sf/data"} }, "invalid_path"},
		{"路径注入", func(r *models.InMessage) { r.ExtraPaths = []string{"/sf/x;id"} }, "invalid_path"},
		{"路径穿越", func(r *models.InMessage) { r.ExtraPaths = []string{"/sf/../etc/shadow"} }, "invalid_path"},
		{"非 http 上传地址", func(r *models.InMessage) { r.RemoteURL = "ftp://a/b" }, "invalid_remote_url"},
		{"上传地址含空格", func(r *models.InMessage) { r.RemoteURL = "http://a b" }, "invalid_remote_url"},
	}

	for _, tc := range rejectCases {
		t.Run(tc.name, func(t *testing.T) {
			req := base
			tc.mutate(&req)
			if _, errType, _ := buildLogCollectCreateCommand(req); errType != tc.errType {
				t.Fatalf("期望拒绝类型 %s，实际 %s", tc.errType, errType)
			}
		})
	}
}

// TestLogCollectAcliInvokeUsesResolvedPath 是 2026-10-27 现场缺陷的回归护栏。
//
// 现场：面板探测显示 /sf/bin/acli 与版本（带 PATH 前缀，绿），一按采集却报
// `bash: acli: command not found`——因为 create/progress/cancel 当时是裸 `acli ...`，
// 非交互 SSH 会话的 PATH 不含 /sf/bin|/sf/sbin。
// 契约：所有 acli 动作都必须「PATH 前缀 + 绝对路径优先解析 + "$__acli" 执行」，
// 解析失败统一 127 退出，让调用方按"工具缺失"而非"插件业务失败"处理。
func TestLogCollectAcliInvokeUsesResolvedPath(t *testing.T) {
	cases := []struct{ name, args string }{
		{"create", "log_collect create -s 'Q1'"},
		{"progress", "log_collect progress"},
		{"cancel", "log_collect cancel"},
		{"help", "log_collect create --help"},
		{"node_list", "--formatter json platform node list"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := logCollectAcliInvoke(tc.args)
			for _, fragment := range []string{
				`export PATH="$PATH:/sf/bin:/sf/sbin`,
				`for p in /sf/bin/acli /sf/sbin/acli`,
				`[ -x "$p" ]`,
				`command -v acli`,
				`exit 127`,
				`"$__acli" ` + tc.args,
			} {
				if !strings.Contains(got, fragment) {
					t.Fatalf("命令缺少片段 %q：%s", fragment, got)
				}
			}
			// 防退化：解析之后不得再出现裸 acli 执行（否则又会退回 PATH 依赖）。
			if strings.Contains(got, `; acli `) {
				t.Fatalf("命令仍含裸 acli 执行：%s", got)
			}
		})
	}
}

// TestLogCollectCreateCommandRequiresInvoke 锁定"create 参数串不含 acli 本体"的契约：
// 一旦有人把 acli 塞回参数串，执行侧就会变成 `"$__acli" acli ...`（双份），
// 单元测试必须比现场更早发现。
func TestLogCollectCreateCommandRequiresInvoke(t *testing.T) {
	command, errType, _ := buildLogCollectCreateCommand(models.InMessage{
		TicketNo: "Q20261022001",
		Modules:  []string{"other"},
		DateFrom: "2026-10-21",
		DateTo:   "2026-10-22",
		IPs:      "all",
	})
	if errType != "" {
		t.Fatalf("不应拒绝：%s", errType)
	}
	if strings.HasPrefix(command, "acli ") || strings.Contains(command, " acli ") {
		t.Fatalf("create 参数串不应包含 acli 本体：%s", command)
	}
	if !strings.Contains(logCollectAcliInvoke(command), `"$__acli" log_collect create`) {
		t.Fatalf("invoke 后未使用解析结果执行：%s", logCollectAcliInvoke(command))
	}
}

func TestShellQuote(t *testing.T) {
	if got := remote.ShellQuote("plain"); got != "'plain'" {
		t.Fatalf("普通值转义错误：%s", got)
	}
	if got := remote.ShellQuote("a'b"); got != `'a'\''b'` {
		t.Fatalf("单引号转义错误：%s", got)
	}
}

// TestParseLogCollectProgress 用实机输出样本锁定解析契约。
func TestParseLogCollectProgress(t *testing.T) {
	t.Run("无任务", func(t *testing.T) {
		raw := "状态：收集任务不存在！\n压缩包路径（完成日志下载后请手动删除压缩包）：\n总进度：\n"
		got := ParseLogCollectProgress(raw)
		if !got.ParseOK {
			t.Fatal("应解析成功")
		}
		if got.Status != "收集任务不存在！" {
			t.Fatalf("状态解析错误：%q", got.Status)
		}
		if got.Percent != 0 || got.Done != 0 || got.Total != 0 {
			t.Fatalf("无任务时进度应为零：%+v", got)
		}
	})

	t.Run("进行中并带上传状态", func(t *testing.T) {
		raw := strings.Join([]string{
			"状态：收集任务进行中！",
			"压缩包路径（完成日志下载后请手动删除压缩包）：/sf/data/local/acli/tmp/data/log_collect/Q20261022001.zip",
			"总进度：63% - 2/3（已收集完成/收集总数）",
			"总耗时：00:12:31",
			"192.0.2.11  收集完成  100%",
			"172.28.25.3  收集中  45%",
			"172.28.25.4  收集失败  -",
			"日志收集结果发送状态：",
			"  发送地址：http://acli.sangfor.com.cn:5888/",
			"  状态：发送中",
		}, "\n")

		got := ParseLogCollectProgress(raw)
		if got.Status != "收集任务进行中！" {
			t.Fatalf("任务状态错误：%q", got.Status)
		}
		if got.Percent != 63 || got.Done != 2 || got.Total != 3 {
			t.Fatalf("总进度解析错误：%+v", got)
		}
		if got.ArchivePath != "/sf/data/local/acli/tmp/data/log_collect/Q20261022001.zip" {
			t.Fatalf("压缩包路径错误：%q", got.ArchivePath)
		}
		if got.TotalTime != "00:12:31" {
			t.Fatalf("总耗时错误：%q", got.TotalTime)
		}
		if len(got.Hosts) != 3 {
			t.Fatalf("主机明细数量错误：%d", len(got.Hosts))
		}
		if got.Hosts[0].IP != "192.0.2.11" || got.Hosts[0].Status != "收集完成" || got.Hosts[0].Percent != "100%" {
			t.Fatalf("主机明细解析错误：%+v", got.Hosts[0])
		}
		if got.UploadURL != "http://acli.sangfor.com.cn:5888/" || got.UploadState != "发送中" {
			t.Fatalf("上传状态错误：url=%q state=%q", got.UploadURL, got.UploadState)
		}
	})

	t.Run("文案变更时降级为原文不透传错误", func(t *testing.T) {
		raw := "version 2 output without known labels"
		got := ParseLogCollectProgress(raw)
		if got.ParseOK {
			t.Fatal("未知文案不应判定解析成功")
		}
		if got.Raw != raw {
			t.Fatal("必须保留原文供前端展示")
		}
	})

	t.Run("空输出", func(t *testing.T) {
		if got := ParseLogCollectProgress(""); got.ParseOK {
			t.Fatal("空输出不应判定解析成功")
		}
	})
}

// TestManualLogCollectProbe 是现场集成验证入口（默认 skip，CI 不执行）。
//
//	HCI_TEST_ADDR=192.0.2.10:22 HCI_TEST_USER=root HCI_TEST_KEY=~/.ssh/id_ed25519 \
//	  go test -run TestManualLogCollectProbe -v ./...
//
// 验证内容：PTY 下 acli 插件可执行、版本/架构探测可用、progress 文本可被结构化解析。
func TestManualLogCollectProbe(t *testing.T) {
	addr := strings.TrimSpace(os.Getenv("HCI_TEST_ADDR"))
	if addr == "" {
		t.Skip("未设置 HCI_TEST_ADDR，跳过现场集成验证")
	}
	user := strings.TrimSpace(os.Getenv("HCI_TEST_USER"))
	if user == "" {
		user = "root"
	}
	keyPath := strings.TrimSpace(os.Getenv("HCI_TEST_KEY"))
	if keyPath == "" {
		keyPath = filepath.Join(os.Getenv("HOME"), ".ssh", "id_ed25519")
	}
	key, err := os.ReadFile(keyPath)
	if err != nil {
		t.Fatalf("读取私钥失败：%v", err)
	}
	signer, err := ssh.ParsePrivateKey(key)
	if err != nil {
		t.Fatalf("解析私钥失败：%v", err)
	}
	client, err := ssh.Dial("tcp", addr, &ssh.ClientConfig{
		User:            user,
		Auth:            []ssh.AuthMethod{ssh.PublicKeys(signer)},
		HostKeyCallback: ssh.InsecureIgnoreHostKey(), // 仅本地手工验证使用
		Timeout:         10 * time.Second,
	})
	if err != nil {
		t.Fatalf("连接失败：%v", err)
	}
	defer client.Close()

	session := &sshx.SSHSession{Client: client}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	probe := probeLogCollectEnv(session, ctx, logCollectDefaultLogServer)
	t.Logf("probe: %+v", probe)
	if probe.Architecture == "" {
		t.Fatal("架构探测为空")
	}
	if !probe.AcliInstalled {
		t.Fatal("未探测到 acli 安装")
	}

	output, exitCode, err := session.RunCommandPty(ctx, "acli log_collect progress", 30*time.Second)
	if err != nil {
		t.Fatalf("progress 执行失败：%v", err)
	}
	progress := ParseLogCollectProgress(output)
	t.Logf("progress: exit=%d parse_ok=%v status=%q", exitCode, progress.ParseOK, progress.Status)
	if !progress.ParseOK {
		t.Fatalf("progress 解析失败，原始输出：%s", output)
	}
}

// 回归：内网 HCI 连不上日志服务器是常态，但「一次没通」不能直接当「这里不通」——
// 这条结论在下游会把 P1 置灰，误判的代价是用户白绕一跳中转（或白等一次失败的直传）。
func TestConfirmLogServerReachabilityRetriesUntilResponse(t *testing.T) {
	var slept []time.Duration
	samples := []logServerProbeSample{
		{TransportFailed: true, Detail: "000 5.001368"},
		{HTTPCode: 200, LatencyMS: 320},
	}
	index := 0
	settled, note := confirmLogServerReachability(
		func() logServerProbeSample {
			sample := samples[index]
			index++
			return sample
		},
		[]time.Duration{time.Second, 2 * time.Second},
		func(delay time.Duration) bool { slept = append(slept, delay); return true },
	)

	if settled.HTTPCode != 200 || settled.LatencyMS != 320 {
		t.Fatalf("应以收到响应的那次为准：%+v", settled)
	}
	if index != 2 {
		t.Fatalf("应在第 2 次成功后立即停止，实际取样 %d 次", index)
	}
	if len(slept) != 1 || slept[0] != time.Second {
		t.Fatalf("两次尝试之间应等待一次 1s，实际 %v", slept)
	}
	// 抖过一枪必须留痕：否则与「确实不通」在探测历史里长得一模一样
	if !strings.Contains(note, "第 2 次收到响应") || !strings.Contains(note, "000 5.001368") {
		t.Fatalf("恢复场景的说明不正确：%q", note)
	}
}

func TestConfirmLogServerReachabilityGivesUpAfterMaxAttempts(t *testing.T) {
	calls := 0
	settled, note := confirmLogServerReachability(
		func() logServerProbeSample {
			calls++
			return logServerProbeSample{TransportFailed: true, Detail: " 000 5.001368 "}
		},
		// 故意给多于上限的间隔：次数必须由上限封顶，而不是由调用方传几个就用几个
		[]time.Duration{time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
		func(time.Duration) bool { return true },
	)

	if calls != logServerProbeMaxAttempts {
		t.Fatalf("应重试到上限 %d 次，实际 %d 次", logServerProbeMaxAttempts, calls)
	}
	if settled.HTTPCode != 0 || !settled.TransportFailed {
		t.Fatalf("全部失败时 HTTPCode 应为 0：%+v", settled)
	}
	if !strings.Contains(note, "连续 3 次") || !strings.Contains(note, "000 5.001368") {
		t.Fatalf("连续失败的说明不正确：%q", note)
	}
}

// 收到 HTTP 应答（含 5xx）说明网络通、是服务端在表态，重试只会拖长面板。
func TestConfirmLogServerReachabilityKeepsServerAnswerWithoutRetry(t *testing.T) {
	calls := 0
	settled, note := confirmLogServerReachability(
		func() logServerProbeSample { calls++; return logServerProbeSample{HTTPCode: 502, LatencyMS: 90} },
		[]time.Duration{time.Second},
		func(time.Duration) bool { t.Fatal("有应答时不应等待重试"); return false },
	)

	if calls != 1 || settled.HTTPCode != 502 {
		t.Fatalf("有应答应立即收尾：calls=%d sample=%+v", calls, settled)
	}
	if note != "" {
		t.Fatalf("有应答不应写 note：%q", note)
	}
}

// ctx 结束（面板关闭 / 动作超时）后不再空等：直接按已有观测收尾。
func TestConfirmLogServerReachabilityStopsWhenSleepAborts(t *testing.T) {
	calls := 0
	_, note := confirmLogServerReachability(
		func() logServerProbeSample {
			calls++
			return logServerProbeSample{TransportFailed: true, Detail: "timeout"}
		},
		[]time.Duration{time.Second, 2 * time.Second},
		func(time.Duration) bool { return false },
	)

	if calls != 1 {
		t.Fatalf("放弃重试后不得再取样，实际 %d 次", calls)
	}
	if !strings.Contains(note, "连续 1 次") {
		t.Fatalf("应按已发生的观测数写说明：%q", note)
	}
}

func TestInMessageLogCollectFields(t *testing.T) {
	payload := `{"type":"log_collect","log_action":"create","ticket_no":"Q20261022001","modules":["network","core"],"date_from":"2026-10-21","date_to":"2026-10-22","ips":"all","extra_paths":["/sf/x"],"remote_url":"http://acli.sangfor.com.cn:5888/"}`
	var msg models.InMessage
	if err := json.Unmarshal([]byte(payload), &msg); err != nil {
		t.Fatalf("反序列化失败：%v", err)
	}
	if msg.LogAction != "create" || msg.TicketNo != "Q20261022001" || len(msg.Modules) != 2 || msg.IPs != "all" {
		t.Fatalf("字段解析错误：%+v", msg)
	}
	if msg.RemoteURL != "http://acli.sangfor.com.cn:5888/" {
		t.Fatalf("上传地址解析错误：%q", msg.RemoteURL)
	}
}

// TestParseLogCollectModuleCatalog 用实机 help 原文验证场景目录解析。
// 对抗性审查要点：枚举值按两列排版（一行两个），且尾部带 "--help 未定义参数" 的报错行。
func TestParseLogCollectModuleCatalog(t *testing.T) {
	help := `用法: acli log_collect create [命令参数]

描述:
create                                创建日志收集任务

命令参数:
-s|--save-filename=STRING             必要参数，收集文件命名（无需文件后缀），使用icare单号，示例：Q2025052718316
-m|--modules=STRING                   日志收集专项，使用英文逗号拼接指定的专项，示例：-m vm_suspend,network
可供选择的专项，不设置则默认other，枚举值：
vm_suspend（虚拟机挂起专项）              vm_start（虚拟机开机失败专项）
host_offline（主机离线专项）              network（网络专项）
storage（虚拟存储专项）                    slowdisk（卡慢盘专项，单天收集时间约4min）
performance（性能专项）                    core（core文件专项）
system（中台专项）                          asyscol（外置存储专项）
other（默认收集专项，不收集上述n个场景日志）
-d|--date-range=STRING                指定日期范围（使用英文逗号拼接起始日期，结束日期）

说明:
-s 为必要参数，后续Icare单号

示例1: 收集网络专项
acli log_collect create -s Q2025052777777 -m network -i 1.1.1.1 -d 2025-06-25,2025-06-28
错误: 未定义参数: --help
`
	options := parseLogCollectModuleCatalog(help)
	if len(options) != 11 {
		t.Fatalf("应解析出 11 个场景，实际 %d 个：%+v", len(options), options)
	}
	wantOrder := []string{"vm_suspend", "vm_start", "host_offline", "network", "storage", "slowdisk", "performance", "core", "system", "asyscol", "other"}
	for i, want := range wantOrder {
		if options[i].Value != want {
			t.Fatalf("第 %d 项应为 %s，实际 %s", i, want, options[i].Value)
		}
		if options[i].Label == "" {
			t.Fatalf("场景 %s 缺少中文标签", want)
		}
	}
	// 新契约：label 一律取自平台内置短名，不再透出 help 说明文字（"约4min"、""不收集上述n个场景"）。
	if options[5].Label != "卡慢盘专项" {
		t.Fatalf("slowdisk 标签应为内置短名，实际 %q", options[5].Label)
	}
	if options[7].Value != "core" || options[7].Label != "core 文件专项" {
		t.Fatalf("core 必须保留且用内置短名，实际 %+v", options[7])
	}
	// 不得再出现 help 说明文字（实机 help 给 slowdisk 追加了"单天收集时间约4min"这类参数释义）。
	for _, opt := range options {
		if strings.Contains(opt.Label, "约") {
			t.Fatalf("场景标签不得包含 help 说明文字：%q", opt.Label)
		}
	}
}

// TestParseLogCollectModuleCatalogFallback 覆盖 help 改版/无枚举时的降级信号。
func TestParseLogCollectModuleCatalogFallback(t *testing.T) {
	cases := []string{"", "命令不存在", "用法: acli log_collect create\n  -m|--modules=STRING 日志专项\n"}
	for _, raw := range cases {
		if got := parseLogCollectModuleCatalog(raw); len(got) != 0 {
			t.Fatalf("无枚举段落时应返回空（触发内置回退），实际：%+v", got)
		}
	}
	if got := builtinLogCollectModules(); len(got) != 11 {
		t.Fatalf("内置目录应覆盖全部 11 个场景，实际 %d 个", len(got))
	}
}

// TestParseLogCollectNodeList 用实机 JSON 原文验证节点清单解析。
func TestParseLogCollectNodeList(t *testing.T) {
	raw := `Sanfor:/aSV/host-80615f1e94e4(HOST-OS) /sf # 
{
  "data": [
    {
      "alert": "0",
      "controller": 1,
      "id": "host-80615f1e883a",
      "ip": "172.28.25.4",
      "master": 0,
      "name": "SVR_aCloud_682",
      "status": 1
    },
    {
      "alert": "0",
      "controller": 1,
      "id": "host-80615f1e94a6",
      "ip": "172.28.25.3",
      "master": 0,
      "name": "SVR_aCloud_681",
      "status": 1
    },
    {
      "alert": "0",
      "controller": 1,
      "id": "host-80615f1e94e4",
      "ip": "192.0.2.11",
      "master": 1,
      "name": "SVR_aCloud_680",
      "status": 1
    }
  ]
}`
	hosts := parseLogCollectNodeList(raw)
	if len(hosts) != 3 {
		t.Fatalf("应解析出 3 个节点，实际 %d 个：%+v", len(hosts), hosts)
	}
	if hosts[0].IP != "172.28.25.4" || hosts[0].Name != "SVR_aCloud_682" || hosts[0].Master {
		t.Fatalf("首个节点解析错误：%+v", hosts[0])
	}
	if !hosts[2].Master || hosts[2].IP != "192.0.2.11" {
		t.Fatalf("master 标记解析错误：%+v", hosts[2])
	}
}

// TestParseLogCollectNodeListDegrade 覆盖脏输出与非法 IP：只降级，不 panic、不污染清单。
func TestParseLogCollectNodeListDegrade(t *testing.T) {
	if got := parseLogCollectNodeList("error: command not found"); len(got) != 0 {
		t.Fatalf("非 JSON 应返回空，实际：%+v", got)
	}
	raw := `{"data":[{"ip":"172.28.25.9","name":"a"},{"ip":"172.28.25.9","name":"dup"},{"ip":"not-an-ip","name":"bad"}]}`
	hosts := parseLogCollectNodeList(raw)
	if len(hosts) != 1 || hosts[0].IP != "172.28.25.9" {
		t.Fatalf("应去重并过滤非法 IP，实际：%+v", hosts)
	}
}

// TestParseLogCollectNodeListWithLogNoise 覆盖 acli 在节点 JSON 之前打运行日志的现场。
//
// 2026-10-28 实测：`acli --formatter json platform node list` 先输出一行
// {"@timestamp":...,"level":"error","content":"...open /sys/fs/cgroup/cpu/cpuset.cpus..."}，
// 再输出清单。旧实现取"首个 { 到末个 }"，把日志行与清单拼在一起，Unmarshal 必失败，
// 于是 hosts_count 恒为 0——即使清单本身完好。
func TestParseLogCollectNodeListWithLogNoise(t *testing.T) {
	raw := "2026/10/28 11:11:51 {\"@timestamp\":\"2026-10-28T11:11:51.214+08\",\"level\":\"error\",\"content\":\"[0] internal/cpu_linux.go:29 open /sys/fs/cgroup/cpu/cpuset.cpus: no such file or directory\"}\n" +
		`{"data":[{"ip":"192.168.255.51","name":"node1","master":1},{"ip":"192.168.255.52","name":"node2","master":0}]}` +
		"\nSangfor:node1# "
	hosts := parseLogCollectNodeList(raw)
	if len(hosts) != 2 {
		t.Fatalf("日志噪声下的清单一应解析出 2 个节点，实际 %d 个：%+v", len(hosts), hosts)
	}
	if hosts[0].IP != "192.168.255.51" || !hosts[0].Master || hosts[1].IP != "192.168.255.52" {
		t.Fatalf("节点字段解析错误：%+v", hosts)
	}
}

// TestParseLogCollectNodeListKeepsFirstValidObject 覆盖"多个 JSON 值并列"：
// 第一个花括号是无关 JSON 时，必须继续找下一个，而不是直接放弃。
func TestParseLogCollectNodeListKeepsFirstValidObject(t *testing.T) {
	raw := `{"msg":"init"}` + "\n" + `{"data":[{"ip":"10.0.0.1","name":"a"}]}`
	hosts := parseLogCollectNodeList(raw)
	if len(hosts) != 1 || hosts[0].IP != "10.0.0.1" {
		t.Fatalf("应跳过无关 JSON 取到清单，实际：%+v", hosts)
	}
}

// TestSessionByNodeIP 覆盖"会话键含工单号、采集按节点复用"的回退规则。
// 现场问题：用户在 SSH 终端或旧工单下登录过（键为 terminal-only@IP / 旧工单@IP），
// 换到新工单采集时精确键失配，直接报 session_missing（LC-ENV-006）；
// 而界面此时显示"已连接"，自相矛盾。
func TestSessionByNodeIP(t *testing.T) {
	target := &sshx.SSHSession{}
	prefixTrap := &sshx.SSHSession{}
	other := &sshx.SSHSession{}
	bridge := session.NewHub()
	bridge.Set("terminal-only@192.0.2.10", target)
	bridge.Set("Q2026101401684@192.0.2.101", prefixTrap) // 前缀相同的另一台主机，不得被误命中
	bridge.Set("Q2026101401684@192.0.2.110", other)

	got, key := bridge.SessionByNodeIP("192.0.2.10")
	if got != target {
		t.Fatalf("应按节点 IP 复用会话，实际 got=%v key=%s", got, key)
	}
	if key != "terminal-only@192.0.2.10" {
		t.Fatalf("应返回命中的原始键，实际：%s", key)
	}

	if got, _ := bridge.SessionByNodeIP("192.0.2.101"); got != prefixTrap {
		t.Fatal("前缀相同的主机必须精确匹配")
	}
	if got, _ := bridge.SessionByNodeIP("172.28.25.99"); got != nil {
		t.Fatal("不存在的节点必须返回 nil，由调用方报 session_missing")
	}
	if got, _ := bridge.SessionByNodeIP("  "); got != nil {
		t.Fatal("空节点不得命中任何会话")
	}
}

// 回归：cancel 曾经漏传 node_ip，精确键与 node_ip 两级回退全部失效，直接 session_missing，
// 结果是平台显示已取消、节点上采集任务仍在跑，后续 create 被插件互斥拒绝。
// 本工单只有一条 SSH 会话时，必须能兜底命中。
// 回归：RunCommandPty 把 ssh.ExitError 归一化成 exitCode 后返回 nil，
// 只用 errString(err) 时 create 失败原因的 error 字段恒为空（2026-10-27 实测 19/19）。
func TestLogCollectFailureLine(t *testing.T) {
	cases := []struct {
		name   string
		output string
		want   string
	}{
		{
			name:   "ANSI 颜色码与 FATA 包装行",
			output: "\u001b[31m错误：未知的命令或者命名空间(log_collect create)\u001b[0m\nFATA[0000] execing command in container: command terminated with exit code 1\n",
			want:   "错误：未知的命令或者命名空间(log_collect create)",
		},
		{
			name:   "失败行优先于普通首行",
			output: "Downloading plugin...\n磁盘空间检查失败：可用 1.42GB 小于 6GB\n",
			want:   "磁盘空间检查失败：可用 1.42GB 小于 6GB",
		},
		{
			name:   "无关键词时回退首个非空行",
			output: "\n\n日志收集任务下发成功！\n",
			want:   "日志收集任务下发成功！",
		},
		{
			name:   "空输出",
			output: "",
			want:   "",
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := logCollectFailureLine(c.output); got != c.want {
				t.Fatalf("期望 %q，实际 %q", c.want, got)
			}
		})
	}
}

// 回归：acli 失败输出带颜色码（`\x1b[31mFATA\x1b[0m...`），
// 不清洗会污染状态行匹配，也会把乱码直接展示到面板。
func TestStripAnsi(t *testing.T) {
	raw := "\u001b[31mFATA\u001b[0m[0000] execing command in container: command terminated with exit code 1"
	cleaned := stripAnsi(raw)
	if strings.Contains(cleaned, "\u001b") {
		t.Fatalf("转义序列未清除：%q", cleaned)
	}
	if !strings.HasPrefix(cleaned, "FATA[0000]") {
		t.Fatalf("清洗后内容异常：%q", cleaned)
	}

	// 带颜色的状态行清洗后必须仍能被归一化识别
	status := stripAnsi("状态：\u001b[31m收集任务异常结束！\u001b[0m")
	got := classifyLogCollectNodeState(logCollectProgress{Status: strings.TrimPrefix(status, "状态：")})
	if got != logCollectNodeAbnormal {
		t.Fatalf("带 ANSI 的状态行应识别为 abnormal，实际 %s", got)
	}
}

func TestClassifyLogCollectNodeState(t *testing.T) {
	cases := []struct {
		name     string
		progress logCollectProgress
		want     string
	}{
		{"进行中", logCollectProgress{Status: "收集任务进行中！"}, logCollectNodeRunning},
		{"已完成", logCollectProgress{Status: "收集任务已完成！", ArchivePath: "/x.zip"}, logCollectNodeCompleted},
		// 回归：异常结束既不含"完成"也不含"失败"，早期前端因此空转到 1 小时超时
		{"异常结束", logCollectProgress{Status: "收集任务异常结束！"}, logCollectNodeAbnormal},
		{"收集失败", logCollectProgress{Status: "收集失败"}, logCollectNodeAbnormal},
		{"无任务", logCollectProgress{Status: "收集任务不存在！"}, logCollectNodeNone},
		// 英文输出（2026-11-06 Q2026110486009，节点 10.12.10.11）：
		// 同一 acli 版本在不同机器上语言不同，归一化不能只认中文。
		{"英文进行中", logCollectProgress{Status: "Collect task is in progress!"}, logCollectNodeRunning},
		{"英文已完成", logCollectProgress{Status: "Collect task has been completed!"}, logCollectNodeCompleted},
		{"英文上传失败", logCollectProgress{Status: "Sending failed"}, logCollectNodeAbnormal},
		{"英文无任务", logCollectProgress{Status: "Collect task does not exist!"}, logCollectNodeNone},
		{"状态行缺失但仍在跑", logCollectProgress{Hosts: []logCollectHost{{IP: "10.0.0.1", Status: "收集中"}}}, logCollectNodeRunning},
		// 识别不了就不动平台状态，绝不按猜测去 cancel 节点任务
		{"完全无法识别", logCollectProgress{}, logCollectNodeUnknown},
	}
	for _, tc := range cases {
		if got := classifyLogCollectNodeState(tc.progress); got != tc.want {
			t.Fatalf("%s: got %s want %s", tc.name, got, tc.want)
		}
	}
}

func TestResolveLogCollectSessionFallsBackToOnlySession(t *testing.T) {
	single := &sshx.SSHSession{Address: "192.168.33.89:22"}
	bridge := session.NewHubWithSessions(map[string]*sshx.SSHSession{"Q2026102601505@192.168.33.89": single})

	got, key, match := bridge.ResolveForNode(models.InMessage{CaseID: "Q2026102601505", LogAction: "cancel"})
	if got != single || key != "Q2026102601505@192.168.33.89" || match != "only_session_for_case" {
		t.Fatalf("唯一会话应被兜底命中，实际 got=%v key=%s match=%s", got, key, match)
	}

	// 多节点时不猜：猜错会取消另一台机器上的采集任务
	multi := session.NewHubWithSessions(map[string]*sshx.SSHSession{
		"Q1@10.0.0.1": {Address: "10.0.0.1:22"},
		"Q1@10.0.0.2": {Address: "10.0.0.2:22"},
	})
	if got, _, _ := multi.ResolveForNode(models.InMessage{CaseID: "Q1", LogAction: "cancel"}); got != nil {
		t.Fatal("多节点且无 node_ip 时不得兜底，必须返回 nil 由调用方报 session_missing")
	}

	// 带了 node_ip 就走精确键，命中原因要能被日志区分
	if got, key, match := multi.ResolveForNode(models.InMessage{CaseID: "Q1", NodeIP: "10.0.0.2"}); got == nil || key != "Q1@10.0.0.2" || match != "exact" {
		t.Fatalf("精确键应优先命中，实际 key=%s match=%s", key, match)
	}

	// 同节点其他工单的会话：按节点复用，不应落到 only_session_for_case
	reuse := session.NewHubWithSessions(map[string]*sshx.SSHSession{
		"Q1@10.0.0.1":            {Address: "10.0.0.1:22"},
		"terminal-only@10.9.9.9": {Address: "10.9.9.9:22"},
	})
	got2, key2, match2 := reuse.ResolveForNode(models.InMessage{CaseID: "Q2", NodeIP: "10.9.9.9"})
	if got2 == nil || key2 != "terminal-only@10.9.9.9" || match2 != "node_ip_suffix" {
		t.Fatalf("应按节点复用其他工单会话，实际 key=%s match=%s", key2, match2)
	}
}

// TestSessionByAddressHost 覆盖"会话键里不含 IP"的存量场景。
// ssh_connect 历史上不带 node_ip，键只剩 caseID；此时日志收集按 caseID@nodeIP
// 查不到，必须能回退到"会话实际连的主机地址"。
func TestSessionByAddressHost(t *testing.T) {
	legacy := &sshx.SSHSession{Address: "192.0.2.10:22"}
	otherPort := &sshx.SSHSession{Address: "192.0.2.12:2222"}
	bridge := session.NewHub()
	// 键故意不带 @IP，复现现场：终端连好了，但键只有 caseID
	bridge.Set("terminal-only", legacy)
	bridge.Set("Q2026101401684@192.0.2.12", otherPort)

	got, key := bridge.SessionByAddressHost("192.0.2.10")
	if got != legacy || key != "terminal-only" {
		t.Fatalf("应按会话地址命中存量会话，实际 got=%v key=%s", got, key)
	}
	if got, _ := bridge.SessionByAddressHost(" 192.0.2.12 "); got != otherPort {
		t.Fatal("地址匹配应忽略首尾空格与端口差异")
	}
	if got, _ := bridge.SessionByAddressHost("172.28.25.99"); got != nil {
		t.Fatal("未连接过的主机必须返回 nil")
	}
	// 无 address 的空会话不得被误命中
	bridge.Set("broken", &sshx.SSHSession{})
	if got, _ := bridge.SessionByAddressHost(""); got != nil {
		t.Fatal("空节点不得命中")
	}
}

// TestFallbackLogCollectArchivePath 覆盖压缩包路径推导。
//
// 现场（Q2026101401683）：插件在「进行中/上传中」阶段不打印压缩包路径，
// 直到 100% 完成才给出，而那时 P1 已上传成功、插件已自删包，stat 必然失败。
// 因此路径必须能按 {case_id}.zip 推导出来，否则 archive_size 永远是「未记录」。
func TestFallbackLogCollectArchivePath(t *testing.T) {
	const prefix = "/sf/data/local/acli/tmp/data/log_collect/"

	if got := fallbackLogCollectArchivePath(" Q2026101401683 "); got != prefix+"Q2026101401683.zip" {
		t.Fatalf("应裁剪首尾空格并拼出约定路径，实际 %q", got)
	}
	if got := fallbackLogCollectArchivePath(""); got != "" {
		t.Fatalf("空 caseID 不得推导路径，实际 %q", got)
	}
	if got := fallbackLogCollectArchivePath("   "); got != "" {
		t.Fatalf("纯空格 caseID 不得推导路径，实际 %q", got)
	}

	// caseID 会拼进 shell 命令，任何能逃出归档目录的字符都必须被白名单挡掉
	for _, bad := range []string{
		"Q2026;rm -rf /",
		"Q2026$(id)",
		"../../etc/passwd",
		"Q2026 1001",
		"Q2026`id`",
		"Q2026|cat",
	} {
		if got := fallbackLogCollectArchivePath(bad); got != "" {
			t.Fatalf("非法 caseID %q 不得推导路径，实际 %q", bad, got)
		}
	}

	// 推导出来的路径必须能过 NormalizeArchivePath（后续 stat 会再校验一次）
	path := fallbackLogCollectArchivePath("Q2026101401683")
	if _, err := NormalizeArchivePath(path); err != nil {
		t.Fatalf("推导路径应能被 normalizeArchivePath 接受：%v", err)
	}
}

// archive_exists 的三种取值必须能区分开：
//   - true  ：stat 证实包还在（补交付在物理上成立）
//   - false ：stat 明确说不在（P1 发送成功后插件自删）
//   - 缺省   ：没探测 / 旧前端 → 前端必须当作"未确认"，不得据此给出补交付入口
//
// 用指针而不是 bool 正是为了这个区分：bool 的零值 false 会和"明确不存在"混为一谈，
// 而这两种情况的处置完全不同（前者提示重新采集，后者提示未确认）。
func TestLogCollectProgressArchiveExistsJSON(t *testing.T) {
	yes, no := true, false
	cases := []struct {
		name string
		in   *bool
		want string
	}{
		{"存在", &yes, `"archive_exists":true`},
		{"明确不存在", &no, `"archive_exists":false`},
	}
	for _, c := range cases {
		b, err := json.Marshal(logCollectProgress{ArchivePath: "/sf/x.zip", ArchiveExists: c.in})
		if err != nil {
			t.Fatalf("%s: 序列化失败: %v", c.name, err)
		}
		if !strings.Contains(string(b), c.want) {
			t.Fatalf("%s: 期望包含 %s，实际 %s", c.name, c.want, b)
		}
	}

	b, err := json.Marshal(logCollectProgress{ArchivePath: "/sf/x.zip"})
	if err != nil {
		t.Fatalf("未探测: 序列化失败: %v", err)
	}
	if strings.Contains(string(b), "archive_exists") {
		t.Fatalf("未探测时不得输出 archive_exists（前端会把 false 误读为已删除）: %s", b)
	}
}

// TestBuildLogCollectCreateCommandP1Ticket 覆盖 P1 票据注入。
//
// 锁三件事：票据只以 -L 形式出现（不能是全局 -H）、没有上传地址时拒绝、
// 脱敏后的命令里不能留票据原文。
func TestBuildLogCollectCreateCommandP1Ticket(t *testing.T) {
	const ticket = "p1.v1.eyJ2IjoxLCJjaWQiOiJRMjAyNjExMDMwMDI3OCJ9.0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

	base := models.InMessage{
		TicketNo:     "Q2026110300278",
		Modules:      []string{"system"},
		DateFrom:     "2026-11-02",
		DateTo:       "2026-11-03",
		IPs:          "all",
		RemoteURL:    "http://acli.sangfor.com.cn:5888/",
		UploadTicket: ticket,
	}

	t.Run("带票据时注入 URL 特定请求头", func(t *testing.T) {
		command, errType, errMsg := buildLogCollectCreateCommand(base)
		if errType != "" {
			t.Fatalf("不应拒绝：%s %s", errType, errMsg)
		}
		// 现场实测 -L 未被 acli 带到上传请求上，改用全局 -H 做隔离验证。
		want := "-H 'Authorization: Bearer " + ticket + "'"
		if !strings.Contains(command, want) {
			t.Fatalf("命令缺少 %q，实际：%s", want, command)
		}
		if strings.Contains(command, " -L ") {
			t.Fatalf("不应再使用 -L：%s", command)
		}
	})

	t.Run("无票据时不得出现 -L", func(t *testing.T) {
		req := base
		req.UploadTicket = ""
		command, errType, _ := buildLogCollectCreateCommand(req)
		if errType != "" {
			t.Fatalf("不应拒绝：%s", errType)
		}
		if strings.Contains(command, " -H ") {
			t.Fatalf("无票据时不应注入请求头：%s", command)
		}
	})

	t.Run("票据字符集非法被拒", func(t *testing.T) {
		req := base
		req.UploadTicket = "p1.v1.bad;rm -rf /"
		_, errType, _ := buildLogCollectCreateCommand(req)
		if errType != "invalid_upload_ticket" {
			t.Fatalf("应拒绝注入型票据，实际 errType=%s", errType)
		}
	})

	t.Run("只有票据没有上传地址被拒", func(t *testing.T) {
		req := base
		req.RemoteURL = ""
		_, errType, _ := buildLogCollectCreateCommand(req)
		if errType != "invalid_upload_ticket" {
			t.Fatalf("票据必须与上传地址同时出现，实际 errType=%s", errType)
		}
	})

	t.Run("脱敏后不留票据原文", func(t *testing.T) {
		command, _, _ := buildLogCollectCreateCommand(base)
		redacted := redactUploadTicket(command, ticket)
		if strings.Contains(redacted, ticket) {
			t.Fatalf("脱敏失败，仍含票据：%s", redacted)
		}
		if !strings.Contains(redacted, "[REDACTED]") {
			t.Fatalf("应标记被脱敏的位置：%s", redacted)
		}
	})
}

// TestParseLogCollectProgressUploadError 覆盖上传失败的定因线索。
//
// 现场 Q2026110300278 的 upload_state 只有"失败"，平台与桥侧都无法区分
// 401 / 超时 / 网络；这两个字段就是为了让下一次不必再去 5888 翻日志。
func TestParseLogCollectProgressUploadError(t *testing.T) {
	raw := strings.Join([]string{
		"收集任务已完成！",
		"发送地址：http://acli.sangfor.com.cn:5888",
		"状态：失败",
		"错误：401 Unauthorized",
	}, "\n")

	progress := ParseLogCollectProgress(raw)
	if progress.UploadState != "失败" {
		t.Fatalf("上传状态解析错误：%q", progress.UploadState)
	}
	if !strings.Contains(progress.UploadError, "401") {
		t.Fatalf("应抓取首个失败原因行，实际：%q", progress.UploadError)
	}
	if progress.UploadRawTail == "" {
		t.Fatal("出现上传状态时必须保留原文尾部")
	}

	// 没有上传块时不得把采集阶段的"失败"误当成上传原因。
	collectOnly := ParseLogCollectProgress("状态：收集失败")
	if collectOnly.UploadError != "" {
		t.Fatalf("采集阶段的失败不应写入 upload_error：%q", collectOnly.UploadError)
	}
}

// 英文输出样本逐字取自 2026-11-06 Q2026110486009 的现场终端（节点 10.12.10.11）。
//
// 为什么必须钉住这一份：同一 acli 1.0.0（build 2026-05-20）在另一台机器上输出中文且
// 解析正常，在这台机器上输出英文，旧实现只比对中文前缀，parse_ok=false，
// 平台读不到"已完成/上传失败"，任务卡在 collecting、不降级 P2，10.03 GiB 包留在节点。
func TestParseLogCollectProgressEnglish(t *testing.T) {
	raw := strings.Join([]string{
		"Status: Collect task is in progress!",
		"Path to the compressed file (Please manually delete the compressed file after downloading the log): /sf/data/local/acli/tmp/data/log_collect/Q2026110486009.zip",
		"Overall progress: 60% - 3/5(Collected/Total collected)",
		"Total time: 00:11:13.9",
		"10.12.10.22  Collection successful   100%",
		"10.12.10.23  Collection in progress  45%",
		"10.12.10.24  Collection failed       -",
		"Log collection result sending status:",
		"Send address: http://acli.sangfor.com.cn:5888",
		"Status: Failed",
	}, "\n")

	got := ParseLogCollectProgress(raw)
	if !got.ParseOK {
		t.Fatal("英文输出应解析成功")
	}
	if got.Status != "Collect task is in progress!" {
		t.Fatalf("任务状态解析错误：%q", got.Status)
	}
	if got.Percent != 60 || got.Done != 3 || got.Total != 5 {
		t.Fatalf("总进度解析错误：%+v", got)
	}
	if got.ArchivePath != "/sf/data/local/acli/tmp/data/log_collect/Q2026110486009.zip" {
		t.Fatalf("压缩包路径解析错误：%q", got.ArchivePath)
	}
	if got.TotalTime != "00:11:13.9" {
		t.Fatalf("总耗时解析错误：%q", got.TotalTime)
	}
	// 地址值里自带端口冒号，取最后一个冒号会把地址切成 "5888"。
	if got.UploadURL != "http://acli.sangfor.com.cn:5888" {
		t.Fatalf("上传地址解析错误：%q", got.UploadURL)
	}
	if got.UploadState != "Failed" {
		t.Fatalf("上传状态解析错误：%q", got.UploadState)
	}
	if len(got.Hosts) != 3 {
		t.Fatalf("节点明细数量错误：%d", len(got.Hosts))
	}
	if got.Hosts[0].Status != "Collection successful" || got.Hosts[0].Percent != "100%" {
		t.Fatalf("节点明细解析错误：%+v", got.Hosts[0])
	}
	if got.Hosts[2].Percent != "-" {
		t.Fatalf("失败节点的百分比应保留占位横线：%+v", got.Hosts[2])
	}
	if node := classifyLogCollectNodeState(got); node != logCollectNodeRunning {
		t.Fatalf("节点态归一化错误：%s", node)
	}
}

// 现场收尾那一段：采集已完成、包已生成、上传失败。
// 这正是必须让平台看懂的组合——否则既不降级 P2，也没有补交付入口。
func TestParseLogCollectProgressEnglishCompleted(t *testing.T) {
	raw := strings.Join([]string{
		"Status: Collect task has been completed!",
		"Path to the compressed file (Please manually delete the compressed file after downloading the log): /sf/data/local/acli/tmp/data/log_collect/Q2026110486009.zip",
		"Overall progress: 100% - 5/5(Collected/Total collected)",
		"Total time: 00:11:13.9",
		"10.12.10.21  Collection successful   100%",
		"10.12.10.22  Collection successful   100%",
		"10.12.10.23  Collection successful   100%",
		"10.12.10.24  Collection successful   100%",
		"10.12.10.25  Collection successful   100%",
		"Log collection result sending status:",
		"Send address: http://acli.sangfor.com.cn:5888",
		"Status: Failed",
	}, "\n")

	got := ParseLogCollectProgress(raw)
	if !got.ParseOK {
		t.Fatal("英文输出应解析成功")
	}
	if got.Percent != 100 || got.Done != 5 || got.Total != 5 {
		t.Fatalf("总进度解析错误：%+v", got)
	}
	if len(got.Hosts) != 5 {
		t.Fatalf("节点明细数量错误：%d", len(got.Hosts))
	}
	if node := classifyLogCollectNodeState(got); node != logCollectNodeCompleted {
		t.Fatalf("节点态应为 completed，实际：%s", node)
	}
	if got.UploadState != "Failed" {
		t.Fatalf("上传失败必须被识别，否则平台不会降级 P2：%q", got.UploadState)
	}
	if got.UploadRawTail == "" {
		t.Fatal("出现上传状态时必须保留原文尾部")
	}
}

// 英文 help 没有「枚举值」标题时走全量扫描兜底，且必须只认白名单枚举。
func TestParseLogCollectModuleCatalogEnglishFallback(t *testing.T) {
	raw := strings.Join([]string{
		"Usage:",
		"  acli log_collect create [flags]",
		"",
		"  host_offline (Host offline)",
		"  vm_start (VM start)",
		"  system (System)",
		"  note about file (Please see the manual)",
	}, "\n")

	modules := parseLogCollectModuleCatalog(raw)
	if len(modules) == 0 {
		t.Fatal("英文 help 应能解析出场景目录")
	}

	// 只有正文括号、没有任何白名单枚举时，必须回退内置目录而不是谎称来自集群。
	if got := parseLogCollectModuleCatalog("note about file (Please see the manual)"); got != nil {
		t.Fatalf("没有白名单枚举时不应返回目录：%+v", got)
	}
}

// TestParseLogCollectHelpModules 真实枚举统计只报 help 列出的专项，不补白名单全集：
// 目录与真实枚举之差就是前端版本警示的依据（Q2026111700614：1.0.0 无 core）。
func TestParseLogCollectHelpModules(t *testing.T) {
	enumLines := []string{
		"vm_suspend（虚拟机挂起专项）              vm_start（虚拟机开机失败专项）",
		"host_offline（主机离线专项）              network（网络专项）",
		"storage（虚拟存储专项）                    slowdisk（卡慢盘专项）",
		"performance（性能专项）                    core（core文件专项）",
		"system（中台专项）                          asyscol（外置存储专项）",
		"other（默认收集专项）",
	}
	helpWithCore := "枚举值：\n" + strings.Join(enumLines, "\n") + "\n说明:\n-s 为必要参数\n"

	t.Run("全量 help 返回全部白名单专项且按目录顺序", func(t *testing.T) {
		got := parseLogCollectHelpModules(helpWithCore)
		want := []string{"vm_suspend", "vm_start", "host_offline", "network", "storage", "slowdisk", "performance", "core", "system", "asyscol", "other"}
		if !sameStrings(got, want) {
			t.Fatalf("真实枚举 = %v，期望 %v", got, want)
		}
	})

	t.Run("1.0.0 式 help 无 core：目录仍补全但真实枚举不含 core", func(t *testing.T) {
		withoutCore := strings.ReplaceAll(helpWithCore, "core（core文件专项）", "")
		got := parseLogCollectHelpModules(withoutCore)
		for _, value := range got {
			if value == "core" {
				t.Fatalf("help 未列出 core 时真实枚举不得含 core：%v", got)
			}
		}
		if len(got) != 10 {
			t.Fatalf("应返回其余 10 个专项：%v", got)
		}
		// 展示目录不受影响：core 仍在可选全集里（警示但保留可选）。
		if catalog := parseLogCollectModuleCatalog(withoutCore); len(catalog) != 11 {
			t.Fatalf("展示目录应仍补全 11 项：%d", len(catalog))
		}
	})

	t.Run("空文本与非白名单括号返回空", func(t *testing.T) {
		for _, raw := range []string{"", "  ", "note about file (Please see the manual)"} {
			if got := parseLogCollectHelpModules(raw); len(got) != 0 {
				t.Fatalf("%q 不应产出真实枚举：%v", raw, got)
			}
		}
	})

	t.Run("重复命中去重", func(t *testing.T) {
		got := parseLogCollectHelpModules("枚举值：\nnetwork（网络专项）\nnetwork（网络专项）\n说明:\n")
		if len(got) != 1 || got[0] != "network" {
			t.Fatalf("重复枚举必须去重：%v", got)
		}
	})

	t.Run("25 节点英文 help 长标签不漏匹配 slowdisk/other", func(t *testing.T) {
		// 实机 25 节点英文 help：全角括号，other 说明 72 字符。
		// 旧 40 字符上限会漏掉 slowdisk/other，前端误标「节点可能不支持」。
		english := `enumerate:
   vm_suspend（VM Suspend Issue）             vm_start（VM Start Failure Issue）
   host_offline（Host Offline Issue）         network（Network Issue）
   storage（Virtual Storage Issue）           slowdisk（Slow Disk Issue, approx. 4min collection time per day）
   performance（Performance Issue）           system（Platform Issue）
   core（Core Issue）                         asyscol（External Storage Issue）
   other（Default Collection Issue, does not collect logs for the above n scenarios）
Note:
-s is required parameter
`
		want := []string{"vm_suspend", "vm_start", "host_offline", "network", "storage", "slowdisk", "performance", "core", "system", "asyscol", "other"}
		if got := parseLogCollectHelpModules(english); !sameStrings(got, want) {
			t.Fatalf("英文长标签 help 真实枚举 = %v，期望 %v", got, want)
		}
		if catalog := parseLogCollectModuleCatalog(english); len(catalog) != 11 {
			t.Fatalf("展示目录应仍补全 11 项：%d", len(catalog))
		}
	})
}

func TestLogCollectHelpEnumBlockEnglishEnumerate(t *testing.T) {
	raw := strings.Join([]string{
		"Usage:",
		"Description:",
		"  create                              Create log collection task",
		"                                     Available modules, default is other, enumerate:",
		"                                        vm_suspend（VM Suspend Issue）           system（Platform Issue）",
		"  -d|--date-range=STRING             Specify date range",
		"Note:",
		"-s is required parameter",
	}, "\n")
	block, scoped := logCollectHelpEnumBlock(raw)
	if !scoped {
		t.Fatal("英文 enumerate: 标题应被识别为枚举区")
	}
	if !strings.Contains(block, "vm_suspend（VM Suspend Issue）") {
		t.Fatalf("枚举区应包含真实枚举行：%q", block)
	}
	if strings.Contains(block, "-s is required") {
		t.Fatalf("枚举区不应越过 Note: 收尾：%q", block)
	}
}

// ── create 接单确认 ─────────────────────────────────────────────────────────
// 现场 Q2026110901673：create exit_code=0，但 progress 一直回「收集任务不存在！」。
// 这组用例锁定三条边界：只认 running、不认残留 completed、查询失败不误判失败。
func TestConfirmLogCollectCreate(t *testing.T) {
	const (
		noneReport      = "状态：收集任务不存在！\n总进度：0% - 0/0"
		runningReport   = "状态：收集任务进行中！\n总进度：10% - 1/3"
		completedReport = "状态：收集任务已完成！\n总进度：100% - 3/3"
		abnormalReport  = "状态：收集任务异常结束！"
	)
	fast := time.Millisecond

	cases := []struct {
		name   string
		rounds []string
		want   string
	}{
		{"三次都无任务判未接单", []string{noneReport, noneReport, noneReport}, logCollectAckNotEstablished},
		{"第三轮才接单判已接单", []string{noneReport, noneReport, runningReport}, logCollectAckConfirmed},
		{"残留完成报告不认且不下失败结论", []string{completedReport, completedReport, completedReport}, logCollectAckUnknown},
		{"节点明确异常判未接单", []string{abnormalReport}, logCollectAckNotEstablished},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			idx := 0
			got := confirmLogCollectCreate(context.Background(), fast, func(context.Context) (string, int, error) {
				if idx >= len(tc.rounds) {
					return tc.rounds[len(tc.rounds)-1], 0, nil
				}
				out := tc.rounds[idx]
				idx++
				return out, 0, nil
			})
			if got.State != tc.want {
				t.Fatalf("结论 = %s，期望 %s；节点态序列 %v", got.State, tc.want, got.States)
			}
		})
	}

	t.Run("查询失败保持未知不误杀", func(t *testing.T) {
		got := confirmLogCollectCreate(context.Background(), fast, func(context.Context) (string, int, error) {
			return "", -1, context.DeadlineExceeded
		})
		if got.State != logCollectAckUnknown {
			t.Fatalf("查询失败应为 unknown，实际 %s", got.State)
		}
	})

	t.Run("上下文取消立即退出", func(t *testing.T) {
		ctx, cancel := context.WithCancel(context.Background())
		cancel()
		calls := 0
		got := confirmLogCollectCreate(ctx, fast, func(context.Context) (string, int, error) {
			calls++
			return noneReport, 0, nil
		})
		if got.State != logCollectAckUnknown || calls != 0 {
			t.Fatalf("取消后应不查询且结论 unknown，实际 state=%s calls=%d", got.State, calls)
		}
	})
}

// fakeRestoreProgressRunner 记录恢复轮询实际走的通道与参数。
type fakeRestoreProgressRunner struct {
	calls   int
	command string
	timeout time.Duration
	output  string
	exit    int
	err     error
}

func (f *fakeRestoreProgressRunner) RunCommandPty(_ context.Context, command string, timeout time.Duration) (string, int, error) {
	f.calls++
	f.command = command
	f.timeout = timeout
	return f.output, f.exit, f.err
}

// TestPollLogCollectProgressForRestoreUsesPty 钉死终态恢复轮询必须走 PTY。
//
// 回归：acli 插件命令要求 stdin 为 tty，非 PTY 会恒定 exit 1，导致脚本/场景恢复
// 协程误判「进度连续不可用」而放弃还原（Q2026110302166）。
func TestPollLogCollectProgressForRestoreUsesPty(t *testing.T) {
	runner := &fakeRestoreProgressRunner{output: "状态：收集任务已完成！"}
	output, exitCode, err := pollLogCollectProgressForRestore(runner)
	if err != nil || exitCode != 0 || runner.calls != 1 {
		t.Fatalf("轮询失败：err=%v exit=%d calls=%d", err, exitCode, runner.calls)
	}
	if output == "" || !strings.Contains(runner.command, "log_collect progress") {
		t.Fatalf("命令构造异常：command=%q output=%q", runner.command, output)
	}
	if runner.timeout != logCollectProgressTimeout {
		t.Fatalf("超时预算 = %v，期望 %v", runner.timeout, logCollectProgressTimeout)
	}

	if _, code, err := pollLogCollectProgressForRestore(nil); err != sshx.ErrNoSession || code != -1 {
		t.Fatalf("空会话应返回 ErrNoSession，实际 err=%v code=%d", err, code)
	}
}

// 回归：HCI 版本必须来自节点上的版本文件，与 acli 是否安装无关。
// Q2026121100128 首轮探测 acli_installed=false，平台详情只剩架构；
// 版本一旦挂到 acli 分支内，就会在最需要解释"为什么采不到"的时候缺失。
func TestParseHciVersionOutput(t *testing.T) {
	cases := []struct {
		name   string
		output string
		want   string
	}{
		{"现行 /sf/version 保留补丁后缀", "6.11.1_R1\n", "6.11.1_R1"},
		{"CRLF 与行首空白", " 6.10.0_R2\r\n", "6.10.0_R2"},
		{"version.cfg 剥掉键名", "ProductVersion=6.0.0\nVERSION=6000\n", "6.0.0"},
		{"旧版 VERSION 键", "VERSION=5.5.0\n", "5.5.0"},
		{"无版本文件时为空", "", ""},
		{"不把 acli 版本当 HCI 版本", "Welcome to HCI\n1.0.1\n", ""},
		{"保留 version 但丢掉构建时间", "6.11.1_R1 (build 2026-05-20)\n", "6.11.1_R1"},
	}
	for _, tc := range cases {
		if got := parseHciVersionOutput(tc.output); got != tc.want {
			t.Fatalf("%s: got %q want %q", tc.name, got, tc.want)
		}
	}
}
