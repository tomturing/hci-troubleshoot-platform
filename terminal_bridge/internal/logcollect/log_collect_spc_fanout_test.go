package logcollect

// spc 扇出编排层单测：单片原语见 log_collect_spc_test.go，这里只覆盖"决定写谁、
// 写完怎么证明、什么时候还原、还原状态怎么表达"这些会导致静默错采的判定。

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"terminal_bridge/internal/shared/logcontract"
	"testing"
)

func TestSpcTargetSet(t *testing.T) {
	hosts := []logCollectHostOption{{IP: "10.0.0.3"}, {IP: "10.0.0.2"}, {IP: " 10.0.0.2 "}, {IP: ""}}

	t.Run("all 无节点清单必须拒绝", func(t *testing.T) {
		// 拿不到清单时若退化成"只写发起节点"，其余节点会静默按原清单收集，
		// 正是本功能要消灭的失败模式，所以这里必须是错误而不是空集合。
		for _, value := range []string{"", "all", " ALL "} {
			got, all, err := spcTargetSet(value, nil)
			if err == nil {
				t.Fatalf("%q 缺少节点清单却未报错：%v", value, got)
			}
			if !all {
				t.Fatalf("%q 应被识别为 all 语义", value)
			}
		}
	})

	t.Run("all 解析清单并去重排序", func(t *testing.T) {
		got, all, err := spcTargetSet("all", hosts)
		if err != nil || !all {
			t.Fatalf("意外失败：%v all=%v", err, all)
		}
		want := []string{"10.0.0.2", "10.0.0.3"}
		if !sameStrings(got, want) {
			t.Fatalf("目标集合 = %v，期望 %v", got, want)
		}
	})

	t.Run("显式 IP 排序去重且非 all", func(t *testing.T) {
		got, all, err := spcTargetSet("10.0.0.9, 10.0.0.1,10.0.0.9", nil)
		if err != nil || all {
			t.Fatalf("意外失败：%v all=%v", err, all)
		}
		if want := []string{"10.0.0.1", "10.0.0.9"}; !sameStrings(got, want) {
			t.Fatalf("目标集合 = %v，期望 %v", got, want)
		}
	})

	t.Run("非法 IP 一律拒绝", func(t *testing.T) {
		for _, value := range []string{"1.2.3.999", "1.2.3", "10.0.0.1;rm -rf /", "  "} {
			if _, _, err := spcTargetSet(value, nil); err == nil {
				t.Fatalf("%q 应被拒绝", value)
			}
		}
	})
}

// 两类失败必须给出不同短名：清单为空要引导手填 IP，IP 非法要指出输入错误。
// 共用短名会让平台只能按文案兜底，正是 Q2026113000107 显示「失败原因未归因」的根因。
func TestSpcTargetErrorClassification(t *testing.T) {
	cases := []struct {
		name  string
		ips   string
		hosts []logCollectHostOption
		want  string
	}{
		{name: "all 无清单", ips: "all", want: "spc_hosts_unknown"},
		{name: "空值按 all 处理", ips: "", want: "spc_hosts_unknown"},
		{name: "非法 IP", ips: "1.2.3.999", want: "invalid_ips"},
		{name: "只有分隔符", ips: ",,", want: "invalid_ips"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, _, err := spcTargetSet(tc.ips, tc.hosts)
			if err == nil {
				t.Fatalf("%q 应失败", tc.ips)
			}
			if got := spcTargetErrType(err, "fallback"); got != tc.want {
				t.Fatalf("%q 短名 = %s，期望 %s", tc.ips, got, tc.want)
			}
		})
	}

	// 非本函数产生的错误必须沿用调用点原有短名，避免把未知失败改判成空清单。
	if got := spcTargetErrType(fmt.Errorf("其它故障"), "script_hosts_unknown"); got != "script_hosts_unknown" {
		t.Fatalf("未知错误短名 = %s，期望沿用 fallback", got)
	}
}

func TestSpcValidIPv4(t *testing.T) {
	cases := map[string]bool{
		"10.0.0.1":      true,
		"255.255.255.0": true,
		"0.0.0.0":       true,
		"256.1.1.1":     false,
		"1.2.3":         false,
		"01.2.3.4":      false, // 前导零会让 ssh 目标产生歧义
		"1.2.3.4 ":      false,
		"1.2.3.4\n":     false,
		"a.b.c.d":       false,
		"":              false,
	}
	for value, want := range cases {
		if got := spcValidIPv4(value); got != want {
			t.Fatalf("spcValidIPv4(%q) = %v，期望 %v", value, got, want)
		}
	}
}

// TestBuildSpcSSHCommandSecurity 守住两条硬约束：没有免密就立刻失败，
// 不可达节点必须 5s 内失败——否则一条命令就能吃掉整个 180s 动作预算。
func TestBuildSpcSSHCommandSecurity(t *testing.T) {
	command := BuildSpcSSHCommand("10.0.0.1", "true")
	for _, must := range []string{"BatchMode=yes", "ConnectTimeout=5", "root@10.0.0.1"} {
		if !strings.Contains(command, must) {
			t.Fatalf("ssh 命令缺少 %q：%s", must, command)
		}
	}
}

// TestBuildSpcPrepareCommandOrder 自愈必须发生在备份之前，且备份保真校验
// 只能出现在"本次刚创建备份"的分支里（否则同一任务重试会被误判为环境异常）。
func TestBuildSpcPrepareCommandOrder(t *testing.T) {
	command := buildSpcPrepareCommand("/sf/x/spc/core.json", "/sf/x/spc/core.json.platform.task1.bak")

	if !strings.Contains(command, "SPC_PREPARE_OK") {
		t.Fatalf("缺少成功标记：%s", command)
	}
	// acli 重装会清掉 spc 目录：目录重建必须最先做，且指向 target 的父目录，
	// 否则被清的目录会让后续备份/写入全部失败（Q2026111700614）。
	ensureDir := strings.Index(command, "mkdir -p '/sf/x/spc'")
	if ensureDir < 0 {
		t.Fatalf("缺少目录重建：%s", command)
	}
	selfHeal := strings.Index(command, "__prev")
	if selfHeal < 0 {
		t.Fatalf("缺少历史备份自愈：%s", command)
	}
	backupGate := strings.Index(command, "if [ ! -f ")
	if backupGate < 0 {
		t.Fatalf("缺少备份存在性判断：%s", command)
	}
	if ensureDir > backupGate {
		t.Fatalf("目录重建必须早于备份：%s", command)
	}
	if selfHeal > backupGate {
		t.Fatalf("自愈必须早于备份，否则本次备份会存下上一轮的平台清单：%s", command)
	}
	verify := strings.Index(command, "cmp -s")
	if verify < backupGate {
		t.Fatalf("备份保真校验必须落在创建备份的分支内：%s", command)
	}
	// 校验的右操作数必须是备份本身，写反会变成"用平台内容证明平台内容"。
	if !strings.Contains(command, "cmp -s '/sf/x/spc/core.json' '/sf/x/spc/core.json.platform.task1.bak'") {
		t.Fatalf("备份保真校验方向不对：%s", command)
	}
}

// TestBuildSpcWriteVerifyCommand 写入必须可证明：printf 重传 + cmp 逐字节比对，失败就用备份回滚。
func TestBuildSpcWriteVerifyCommand(t *testing.T) {
	content := `[{"action":"copy","path":"/var/log/messages"}]`
	command := buildSpcWriteVerifyCommand("/sf/x/spc/core.json", "/sf/x/spc/core.json.platform.task1.bak", content)

	if strings.Contains(command, "base64") {
		t.Fatalf("HCI 宿主机没有 base64，校验不能依赖它：%s", command)
	}
	if !strings.Contains(command, "cmp -s - ") {
		t.Fatalf("缺少 cmp 逐字节回读校验：%s", command)
	}
	// $(cat) 命令替换会剥掉末尾换行：原文以换行结尾时写对了也会误判 verify_mismatch。
	if strings.Contains(command, "$(cat") {
		t.Fatalf("不能用命令替换回读（剥尾换行）：%s", command)
	}
	// 收口到 argv 写入协议后，sha256sum 只允许出现在 command -v 守卫下
	// （裁剪系统自动降级 md5/size_only）；cmp 回读校验仍是权威手段。
	if !strings.Contains(command, "command -v sha256sum") {
		t.Fatalf("sha256sum 必须在 command -v 守卫下：%s", command)
	}
	stripped := strings.ReplaceAll(command, "command -v sha256sum", "")
	stripped = strings.ReplaceAll(stripped, "$(sha256sum ", "")
	if strings.Contains(stripped, "sha256sum") {
		t.Fatalf("sha256sum 不能作为无守卫的校验手段：%s", command)
	}
	// 写入段必须包子 shell：协议以 umask 077 开头，本机直连时不包住
	// 会把交互会话的 umask 永久改成 077。
	if !strings.HasPrefix(command, "( umask 077; ") {
		t.Fatalf("写入段必须包在子 shell 里隔离 umask：%s", command)
	}
	if !strings.Contains(command, "chmod 0644 ") {
		t.Fatalf("场景清单必须显式 0644（协议默认 0755 不适用）：%s", command)
	}
	for _, marker := range []string{"SPC_WRITE_OK", "reason=verify_mismatch", "reason=write_rejected"} {
		if !strings.Contains(command, marker) {
			t.Fatalf("缺少 %q：%s", marker, command)
		}
	}
	rollback := buildSpcRestoreCommand("/sf/x/spc/core.json.platform.task1.bak", "/sf/x/spc/core.json")
	if count := strings.Count(command, rollback); count != 2 {
		t.Fatalf("失败路径应各回滚一次，实际 %d 次：%s", count, command)
	}
}

// TestSpcWriteVerifyScriptByteExact 在本地 shell 真跑写入+校验脚本：
// 原文以换行结尾也必须原样落盘并逐字节校验通过（$(cat) 回读会剥尾换行造成误报）。
// 环境缺 cmp 时跳过；CI（ubuntu）与 HCI 宿主机（prepare 已依赖 cmp）均具备。
func TestSpcWriteVerifyScriptByteExact(t *testing.T) {
	if _, err := exec.LookPath("cmp"); err != nil {
		t.Skip("环境缺 cmp，跳过真 shell 回归")
	}
	dir := t.TempDir()
	target := filepath.Join(dir, "core.json")
	backup := target + ".platform.task1.bak"
	if err := os.WriteFile(backup, []byte("[]"), 0o644); err != nil {
		t.Fatal(err)
	}
	content := "[{\"action\":\"copy\",\"path\":\"/var/log/a\"}]\n"
	command := buildSpcWriteVerifyCommand(target, backup, content)
	out, err := exec.Command("sh", "-c", command).CombinedOutput()
	if err != nil || !spcMarkerHas(string(out), "SPC_WRITE_OK") {
		t.Fatalf("尾换行原文的写入+校验应通过：err=%v out=%s", err, out)
	}
	onDisk, err := os.ReadFile(target)
	if err != nil || string(onDisk) != content {
		t.Fatalf("盘上字节与原文不一致：%q err=%v", onDisk, err)
	}
}

// TestSpcOutputTailKeepsStderrInMarkerBranches marker 失败分支的诊断文本必须合并 stderr：
// 标记行本身没有诊断价值，留下的必须是真实原因（缺命令/只读等），否则现场无法自证。
func TestSpcOutputTailKeepsStderrInMarkerBranches(t *testing.T) {
	diag := SpcJoinDiag("SPC_WRITE_FAIL reason=write_rejected", "-bash: base64: command not found")
	got := SpcOutputTail(diag, 2, 200)
	if !strings.Contains(got, "base64: command not found") {
		t.Fatalf("stderr 必须进入 error_detail：%q", got)
	}
	if strings.Contains(got, "SPC_") {
		t.Fatalf("标记行应被 SpcOutputTail 跳过：%q", got)
	}
}

// TestBuildSpcRestoreScriptIdempotent 备份不存在必须报 skip 而不是假装恢复成功。
func TestBuildSpcRestoreScriptIdempotent(t *testing.T) {
	command := buildSpcRestoreScript("/sf/x/spc/core.json", "/sf/x/spc/core.json.platform.task1.bak")
	for _, marker := range []string{"SPC_RESTORE_SKIP", "SPC_RESTORE_OK", "SPC_RESTORE_FAIL"} {
		if !strings.Contains(command, marker) {
			t.Fatalf("缺少 %q：%s", marker, command)
		}
	}
}

func TestSpcMarkerHelpers(t *testing.T) {
	output := "warning: something\r\nSPC_PREPARE_OK orig=abc123\r\nSPC_WRITE_FAIL reason=verify_mismatch\n"
	if !spcMarkerHas(output, "SPC_PREPARE_OK") {
		t.Fatal("应识别出成功标记")
	}
	if spcMarkerHas(output, "SPC_RESTORE_OK") {
		t.Fatal("不应识别出未出现的标记")
	}
	if got := spcMarkerField(output, "orig"); got != "abc123" {
		t.Fatalf("orig = %q", got)
	}
	if got := spcMarkerField(output, "reason"); got != "verify_mismatch" {
		t.Fatalf("reason = %q", got)
	}
	if got := spcMarkerField("no markers here", "orig"); got != "" {
		t.Fatalf("无标记时应返回空，得到 %q", got)
	}
}

// TestSpcRestoreDue 恢复时机是"会不会错采"的核心判定：
// 早一步会用原清单采，晚一步会让平台清单长期占着槽位。
func TestSpcRestoreDue(t *testing.T) {
	cases := []struct {
		name        string
		nodeState   string
		everRunning bool
		idlePolls   int
		wantDue     bool
		wantReason  string
	}{
		{"完成即恢复", logCollectNodeCompleted, true, 0, true, "task_completed"},
		{"异常结束也恢复", logCollectNodeAbnormal, true, 0, true, "task_abnormal"},
		{"跑过之后消失", logCollectNodeNone, true, 0, true, "task_gone"},
		{"从没跑过且未满窗口", logCollectNodeNone, false, spcRestoreIdlePolls - 1, false, ""},
		{"从没跑过且已满窗口", logCollectNodeNone, false, spcRestoreIdlePolls, true, "never_started"},
		{"运行中不恢复", logCollectNodeRunning, true, 0, false, ""},
		{"未知态不恢复", logCollectNodeUnknown, false, spcRestoreIdlePolls, false, ""},
	}
	for _, tc := range cases {
		due, reason := spcRestoreDue(tc.nodeState, tc.everRunning, tc.idlePolls)
		if due != tc.wantDue || reason != tc.wantReason {
			t.Fatalf("%s：得到 (%v,%q)，期望 (%v,%q)", tc.name, due, reason, tc.wantDue, tc.wantReason)
		}
	}
}

// TestSpcClassifyHosts 失败明细必须保留每台自己的原因码，不能再压成字符串。
func TestSpcClassifyHosts(t *testing.T) {
	results := []spcHostState{
		{IP: "10.0.0.1", Written: true},
		{IP: "10.0.0.2", Written: true},
		{IP: "10.0.0.3", ErrorCode: spcErrUnreachable},
		{IP: "10.0.0.4", ErrorCode: spcErrDirMissing},
		{IP: "10.0.0.5"},
	}
	written, failed := spcClassifyHosts(results)
	if written != 2 {
		t.Fatalf("written = %d", written)
	}
	if len(failed) != 3 {
		t.Fatalf("failed = %+v", failed)
	}
	// 按 IP 排序，且没有错误码的失败项保留空码（由 spcRejectionCode 兜底 write_failed）。
	for index, want := range []string{"10.0.0.3:host_unreachable", "10.0.0.4:spc_dir_missing", "10.0.0.5:"} {
		got := failed[index].IP + ":" + failed[index].ErrorCode
		if got != want {
			t.Fatalf("failed[%d] = %q，期望 %q", index, got, want)
		}
	}
}

// TestSpcRejectionCode 单一原因给精确码，多原因必须给聚合码。
// 用某一台的码代表全部，会让用户按错误的码排查。
func TestSpcRejectionCode(t *testing.T) {
	single := []spcHostState{{IP: "10.0.0.1", ErrorCode: "host_auth_failed"}, {IP: "10.0.0.2", ErrorCode: "host_auth_failed"}}
	errType, code := spcRejectionCode(single)
	if errType != "host_auth_failed" || code != logcontract.ErrSpcSSHAuthFailed {
		t.Fatalf("单一原因得到 %s/%s", errType, code)
	}

	mixed := []spcHostState{{IP: "10.0.0.1", ErrorCode: "host_auth_failed"}, {IP: "10.0.0.2", ErrorCode: "spc_dir_missing"}}
	errType, code = spcRejectionCode(mixed)
	if errType != "spc_write_failed" || code != logcontract.ErrSpcAggregate {
		t.Fatalf("混合原因应给聚合码，得到 %s/%s", errType, code)
	}
}

// TestSpcRejectionMessage 文案必须逐台给出「IP — 具体原因」，禁止再出现"节点不可达"这种泛化描述。
func TestSpcRejectionMessage(t *testing.T) {
	got := spcRejectionMessage(1, []spcHostState{
		{IP: "172.28.24.2", ErrorCode: "host_auth_failed"},
		{IP: "172.28.24.3", ErrorCode: "spc_dir_missing"},
	})
	// 1 台成功 + 2 台失败 = 目标 3 台；口径必须写成「目标 N 台，成功 M 台」，
	// 不能再写成「可用节点为 0」这种与集群可用节点数混淆的说法。
	// 逐台标题来自契约生成码表，测试不再手写中文；只校验「IP — 标题」结构仍然存在。
	for _, must := range []string{
		"目标 3 台", "成功 1 台",
		"172.28.24.2 — " + logcontract.Title(logcontract.ErrSpcSSHAuthFailed),
		"172.28.24.3 — " + logcontract.Title(logcontract.ErrSpcDirMissing),
	} {
		if !strings.Contains(got, must) {
			t.Fatalf("文案缺少 %q：%s", must, got)
		}
	}
	if strings.Contains(got, "节点不可达") {
		t.Fatalf("不应再出现泛化文案：%s", got)
	}
}

// TestClassifySpcCommandError 认证/超时/拒绝/文件缺失/读写失败必须分成不同的码。
//
// 重点防守：只读文件系统、权限不足这类「这一步没成功」的错误，绝不能
// 被归成「节点不可达」——那会把用户引去查网络，而真正要改的是文件系统与权限。
func TestClassifySpcCommandError(t *testing.T) {
	cases := []struct {
		name string
		err  error
		diag string
		step string
		want string
	}{
		{"认证失败", nil, "root@172.28.24.2: Permission denied (publickey).", SpcStepDir, "host_auth_failed"},
		{"连接超时", nil, "ssh: connect to host 172.28.24.2 port 22: Connection timed out", SpcStepDir, "host_timeout"},
		{"连接被拒", nil, "ssh: connect to host 172.28.24.2 port 22: Connection refused", SpcStepDir, "host_unreachable"},
		{"文件缺失", nil, "cat: /sf/x/spc/core.json: No such file or directory", SpcStepWrite, "spc_file_missing"},
		{"只读文件系统", nil, "cp: cannot create regular file: Read-only file system", SpcStepWrite, "write_rejected"},
		{"空间不足", nil, "cp: error writing: No space left on device", SpcStepBackup, "backup_failed"},
		{"权限不足", nil, "cp: cannot stat '/sf/x/spc/core.json': Permission denied", SpcStepBackup, "backup_failed"},
		{"回滚失败", nil, "mv: cannot move: Operation not permitted", SpcStepRestore, "spc_restore_failed"},
		{"无特征错误按步骤归因", nil, "exit status 1", SpcStepWrite, "write_rejected"},
		{"ssh 客户端兜底", nil, "ssh: handshake failed: Connection closed by remote host", SpcStepDir, "host_unreachable"},
	}
	for _, tc := range cases {
		got, detail := ClassifySpcCommandError(tc.err, tc.diag, tc.step)
		if got != tc.want {
			t.Fatalf("%s：得到 %s，期望 %s", tc.name, got, tc.want)
		}
		if detail == "" {
			t.Fatalf("%s：detail 不能为空，否则现场无法核对", tc.name)
		}
	}
}

// TestSpcPrepareFailureReasonDistinguishesMissingModule 只把「原件 stat 不到」
// 归成 spc_module_missing；权限/磁盘/备份目录问题仍归 backup_failed。
// Q2026112600025：core.json 不存在被报成备份失败，界面让用户查磁盘与权限。
func TestSpcPrepareFailureReasonDistinguishesMissingModule(t *testing.T) {
	marker := "SPC_PREPARE_FAIL reason=backup_failed\n"
	cases := []struct {
		name string
		diag string
		want string
	}{
		{
			"原件不存在",
			"cp: cannot stat '/sf/x/spc/core.json': No such file or directory",
			spcErrModuleMissing,
		},
		{
			"备份目录不存在",
			"cp: cannot create regular file '/sf/x/spc/core.json.bak': No such file or directory",
			spcErrBackup,
		},
		{
			"权限不足",
			"cp: cannot stat '/sf/x/spc/core.json': Permission denied",
			spcErrBackup,
		},
		{
			"磁盘不足",
			"cp: error writing '/sf/x/spc/core.json.bak': No space left on device",
			spcErrBackup,
		},
	}
	for _, tc := range cases {
		if got := spcPrepareFailureReason(marker, tc.diag); got != tc.want {
			t.Fatalf("%s：得到 %s，期望 %s", tc.name, got, tc.want)
		}
	}
	// 已有更精确的标记（回读不一致）不得被 stderr 覆盖。
	if got := spcPrepareFailureReason("SPC_PREPARE_FAIL reason=backup_mismatch\n", "cp: cannot stat x: No such file or directory"); got != "backup_mismatch" {
		t.Fatalf("已有精确原因被覆盖：%s", got)
	}
}

// TestSpcJoinDiagKeepsStderr stderr 与 stdout 必须合并进诊断文本，
// 但目录解析只能用 stdout（"/bin/sh: ..." 会被误当成候选目录）。
func TestSpcJoinDiagKeepsStderr(t *testing.T) {
	if got := SpcJoinDiag("SPC_WRITE_FAIL", "/bin/sh: cp: Read-only file system"); !strings.Contains(got, "Read-only") {
		t.Fatalf("stderr 必须进入诊断文本：%q", got)
	}
	if got := SpcJoinDiag("", "only-stderr"); got != "only-stderr" {
		t.Fatalf("空 stdout 时应返回 stderr：%q", got)
	}
	if got := SpcJoinDiag("only-stdout", ""); got != "only-stdout" {
		t.Fatalf("空 stderr 时应返回 stdout：%q", got)
	}
}

// TestSpcWrittenTargets 下发范围必须等于写入集合，多一台就是混合采集。
func TestSpcWrittenTargets(t *testing.T) {
	st := &spcTaskState{TaskID: "task1", Slot: logCollectSpcSlot}
	st.setHosts([]spcHostState{
		{IP: "10.0.0.9", Written: true},
		{IP: "10.0.0.1", Written: true},
		{IP: "10.0.0.5", ErrorCode: spcErrUnreachable},
	})
	if want := []string{"10.0.0.1", "10.0.0.9"}; !sameStrings(st.writtenTargets(), want) {
		t.Fatalf("writtenTargets = %v", st.writtenTargets())
	}
}

// TestSpcPersistHosts 落库字段名必须与平台契约（ip/backup/error）一致。
func TestSpcPersistHosts(t *testing.T) {
	persisted := spcPersistHosts([]spcHostState{{
		IP: "10.0.0.1", Dir: "/sf/x/spc", Backup: "/sf/x/spc/core.json.platform.task1.bak",
		Written: true, OriginalSHA: "abc", RestoreState: "success",
		ErrorCode: spcErrUnreachable, RestoreError: "",
	}})
	if len(persisted) != 1 {
		t.Fatalf("元素数 = %d", len(persisted))
	}
	item := persisted[0]
	if _, ok := item["error"]; !ok {
		t.Fatalf("失败原因必须写成 error 键：%v", item)
	}
	if _, ok := item["error_code"]; ok {
		t.Fatalf("落库不该出现内部键 error_code：%v", item)
	}
	for _, key := range []string{"ip", "dir", "backup", "original_sha256", "restore_state"} {
		if _, ok := item[key]; !ok {
			t.Fatalf("缺少字段 %q：%v", key, item)
		}
	}
}

// TestSpcTaskStateRestoreOnce 双路径（后台协程 + 平台 restore_spc）必须幂等。
func TestSpcTaskStateRestoreOnce(t *testing.T) {
	st := &spcTaskState{TaskID: "task1", Slot: logCollectSpcSlot}
	if !st.beginRestore() {
		t.Fatal("首次应取得恢复权")
	}
	if st.beginRestore() {
		t.Fatal("第二次必须被拒，否则会重复覆盖节点文件")
	}
	st.finishRestore("success", "task_completed", nil)
	if got := st.snapshot().RestoreState; got != "success" {
		t.Fatalf("还原态 = %q", got)
	}
}

// TestSpcTaskStateEverRunning 一旦观察过 running 就不能撤回：
// 否则"跑过之后消失"会被误判成"从未开始"，恢复窗口被无谓拉长。
func TestSpcTaskStateEverRunning(t *testing.T) {
	st := &spcTaskState{TaskID: "task1", Slot: logCollectSpcSlot}
	if st.hasRun() {
		t.Fatal("初始不应是 running")
	}
	st.noteState(logCollectNodeRunning)
	st.noteState(logCollectNodeNone)
	if !st.hasRun() {
		t.Fatal("running 一旦出现必须被记住")
	}
}

func TestSpcSnapshotCapsFailures(t *testing.T) {
	// progress 回包每 5s 落库一次，失败清单必须有上限，否则写放大。
	results := make([]spcHostState, 0, 12)
	for index := 0; index < 12; index++ {
		results = append(results, spcHostState{IP: "10.0.1." + string(rune('0'+index)), ErrorCode: spcErrWrite})
	}
	st := &spcTaskState{TaskID: "task1", Slot: logCollectSpcSlot}
	st.setHosts(results)
	snapshot := st.snapshot()
	if snapshot.HostCount != 12 || snapshot.Failed != 12 || snapshot.Written != 0 {
		t.Fatalf("计数不对：%+v", snapshot)
	}
	if len(snapshot.Failures) != 8 {
		t.Fatalf("失败明细应截断到 8 条，实际 %d", len(snapshot.Failures))
	}
}

// 回滚只能针对已写入主机：未写入节点不参与，否则会误报"可能残留平台清单"。
func TestSpcWrittenTargetsFiltersUnwritten(t *testing.T) {
	results := []spcHostState{
		{IP: "172.28.24.2", Written: true},
		{IP: "172.28.25.2", Written: false},
		{IP: "172.28.24.3", Written: true},
	}
	got := spcWrittenTargets(results)
	if len(got) != 2 || got[0] != "172.28.24.2" || got[1] != "172.28.24.3" {
		t.Fatalf("只应返回已写入主机：%v", got)
	}
	if targets := spcWrittenTargets(nil); len(targets) != 0 {
		t.Fatalf("空输入不应产生目标：%v", targets)
	}
	// 全部未写入时返回空：调用方据此完全跳过回滚，不产生 restore_failed。
	if targets := spcWrittenTargets([]spcHostState{{IP: "172.28.25.2"}}); len(targets) != 0 {
		t.Fatalf("全部未写入时必须为空：%v", targets)
	}
}

func sameStrings(got, want []string) bool {
	if len(got) != len(want) {
		return false
	}
	for index := range got {
		if got[index] != want[index] {
			return false
		}
	}
	return true
}
