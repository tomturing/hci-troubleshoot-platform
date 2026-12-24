package logcollect

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"terminal_bridge/internal/shared/logcontract"
)

// 目标节点快照只认点名模式：all/空 由节点侧决定集合，不能猜，否则会把
// 「本轮未参与的节点」误判成缺失。
func TestExpectedHostsFromIPs(t *testing.T) {
	cases := []struct {
		ips  string
		want []string
	}{
		{"", nil},
		{"all", nil},
		{" ALL ", nil},
		{"192.168.8.11,192.168.8.12", []string{"192.168.8.11", "192.168.8.12"}},
		{"192.168.8.11, 192.168.8.11 ,bad-ip", []string{"192.168.8.11"}},
	}
	for _, item := range cases {
		got := expectedHostsFromIPs(item.ips)
		if len(got) != len(item.want) {
			t.Fatalf("expectedHostsFromIPs(%q) = %v, want %v", item.ips, got, item.want)
		}
		for index := range item.want {
			if got[index] != item.want[index] {
				t.Fatalf("expectedHostsFromIPs(%q)[%d] = %q, want %q", item.ips, index, got[index], item.want[index])
			}
		}
	}
}

// 探测输出只认结构化行：shell 报错、正常输出都不能被当成缺失结论。
func TestParseHostHealthOutputOnlyAcceptsStructuredLines(t *testing.T) {
	output := strings.Join([]string{
		"MISSING " + logCollectPluginManifest,
		"SLOT_MISSING storage",
		"DISK 31744",
		"/bin/sh: line 1: warning",
		"",
	}, "\n")
	finding := parseHostHealthOutput("192.168.20.3", output)
	if len(finding.Missing) != 1 || finding.Missing[0] != logCollectPluginManifest {
		t.Fatalf("只应解析出 1 条 MISSING：%v", finding.Missing)
	}
	if len(finding.MissingSlots) != 1 || finding.MissingSlots[0] != "storage" {
		t.Fatalf("只应解析出 1 个缺失槽位：%v", finding.MissingSlots)
	}
	if !finding.DiskProbed || finding.AvailableMB != 31 || !finding.DiskLow {
		t.Fatalf("31MB 应判为磁盘不足：%+v", finding)
	}
	if !finding.broken() || finding.code() != logcontract.ErrInstallPluginDiskLow {
		t.Fatalf("空间不足必须优先归 LC-INSTALL-011：code=%q", finding.code())
	}
}

// 磁盘探测失败（df 无输出）不得当成「空间不足」：宁可放行让 acli 自己拒绝，
// 也不能在拿到确切事实前阻断客户采集。
func TestParseHostHealthWithoutDiskDoesNotBlock(t *testing.T) {
	finding := parseHostHealthOutput("192.168.20.9", "DISK \n")
	if finding.DiskProbed || finding.DiskLow {
		t.Fatalf("拿不到 df 输出时不得判空间不足：%+v", finding)
	}
	if finding.code() != "" {
		t.Fatalf("无异常时不应出码：%q", finding.code())
	}
}

// 探测必须覆盖本次所选场景的原件：Q2026120200926 的 plugin/manifest 都在，
// 只有 spc 目录是空的，旧探测因此放行，失败被推迟到写入阶段。
func TestHostHealthCommandChecksSelectedSlots(t *testing.T) {
	command := buildHostHealthCommand([]string{"storage", "network"})
	if !strings.Contains(command, "[ -s ") {
		t.Fatalf("探测必须要求文件非空：\n%s", command)
	}
	for _, slot := range []string{"storage", "network"} {
		if !strings.Contains(command, logCollectSpcFile(slot)) {
			t.Fatalf("探测命令缺少槽位 %s 的原件检查：\n%s", slot, command)
		}
	}
	if strings.Contains(command, "vm_suspend") {
		t.Fatalf("未勾选的槽位不得进入探测：\n%s", command)
	}
	if strings.Contains(command, logCollectRuntimeProgress) {
		t.Fatalf("运行时进度文件不得进入 create 前的阻断清单：\n%s", command)
	}
}

// 槽位来自前端，必须先过白名单：拼进 shell 的任何非白名单值都是注入面。
func TestNormalizePluginProbeSlotsRejectsUnknown(t *testing.T) {
	got := normalizePluginProbeSlots([]string{"storage", " storage ", "core.json; rm -rf /", "", "network"})
	want := "network,storage"
	if strings.Join(got, ",") != want {
		t.Fatalf("槽位归一化结果 = %v, want %s", got, want)
	}
}

// 全新安装现场：plugin/manifest 都在、没有勾选专项（默认收集），create 必须放行；
// 真缺 plugin 时仍必须拒绝，不能因为扩展判据而丢掉 P0 的防护。
func TestFreshInstallWithoutSlotsPasses(t *testing.T) {
	fresh := strings.Join([]string{
		"OK " + logCollectPluginBinary,
		"OK " + logCollectPluginManifest,
		"DISK 512000",
	}, "\n")
	if finding := parseHostHealthOutput("192.168.8.11", fresh); finding.broken() || finding.DiskLow {
		t.Fatalf("全新安装后 create 应放行，实际判异常：%+v", finding)
	}
	broken := strings.Join([]string{"MISSING " + logCollectPluginBinary, "DISK 512000"}, "\n")
	if finding := parseHostHealthOutput("192.168.8.11", broken); finding.code() != logcontract.ErrInstallPluginIncomplete {
		t.Fatalf("plugin 缺失仍必须拒绝：%+v", finding)
	}
}

// 判定层端到端仿真：真实 shell 执行生成的探测命令，把「命令 → 输出 → 决策」跑通。
// 只放 plugin/manifest、不建 spc 目录，模拟 Q2026120200926 的半残安装现场。
func TestHostHealthCommandEndToEndOnBrokenInstall(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("依赖 sh 的判定层仿真只在 POSIX 环境执行")
	}
	dir := t.TempDir()
	command := strings.ReplaceAll(buildHostHealthCommand([]string{"storage"}), logCollectPluginSpcDir, filepath.Join(dir, "spc"))
	command = strings.ReplaceAll(command, "/sf/data/local/acli/plugins/log_collect", dir)
	command = strings.ReplaceAll(command, logCollectPluginDiskProbe, dir)
	writeArtifact := func(name, content string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatalf("准备安装期文件失败：%v", err)
		}
	}
	writeArtifact("plugin", "binary")
	writeArtifact("manifest.json", "{}")
	run := func() logCollectHostFinding {
		out, err := exec.Command("sh", "-c", command).CombinedOutput()
		if err != nil {
			t.Fatalf("探测命令执行失败：%v\n%s", err, out)
		}
		return parseHostHealthOutput("192.168.20.3", string(out))
	}
	finding := run()
	if len(finding.Missing) != 0 {
		t.Fatalf("plugin/manifest 齐全时不应判缺失：%v", finding.Missing)
	}
	if len(finding.MissingSlots) != 1 || finding.MissingSlots[0] != "storage" {
		t.Fatalf("spc 为空时应判缺 storage 原件，实际：%v", finding.MissingSlots)
	}
	if finding.code() != logcontract.ErrInstallPluginIncomplete {
		t.Fatalf("半残安装应归 LC-INSTALL-010，实际：%q", finding.code())
	}
	if err := os.MkdirAll(filepath.Join(dir, "spc"), 0o755); err != nil {
		t.Fatalf("创建 spc 目录失败：%v", err)
	}
	writeArtifact("spc/storage.json", "{}")
	if finding := run(); finding.broken() {
		t.Fatalf("原件补齐后应放行，实际仍判异常：%+v", finding)
	}
}

// 同批里既有空间不足又有文件缺失：按空间不足出码（先修因），文案必须点名两者，
// 否则用户清完空间会以为已经修好。
func TestClassifyPluginFindingsPrefersDiskAndNamesBoth(t *testing.T) {
	code, errType, message := classifyPluginFindings([]logCollectHostFinding{
		{IP: "192.168.20.3", MissingSlots: []string{"storage"}, AvailableMB: 31, DiskProbed: true, DiskLow: true},
		{IP: "192.168.20.4", Missing: []string{logCollectPluginBinary}, AvailableMB: 8000, DiskProbed: true},
	})
	if code != logcontract.ErrInstallPluginDiskLow || errType != "plugin_disk_low" {
		t.Fatalf("空间不足必须优先出码，实际 code=%q type=%q", code, errType)
	}
	for _, want := range []string{"192.168.20.3", "31MB", "192.168.20.4", "缺 plugin/manifest"} {
		if !strings.Contains(message, want) {
			t.Fatalf("文案缺少 %q：%s", want, message)
		}
	}
	code, errType, message = classifyPluginFindings([]logCollectHostFinding{
		{IP: "192.168.20.3", MissingSlots: []string{"storage", "network"}, AvailableMB: 8000, DiskProbed: true},
	})
	if code != logcontract.ErrInstallPluginIncomplete || errType != "plugin_incomplete" {
		t.Fatalf("仅缺文件时应归 LC-INSTALL-010，实际 code=%q type=%q", code, errType)
	}
	if !strings.Contains(message, "缺场景原件 storage、network") {
		t.Fatalf("文案必须点名缺失槽位：%s", message)
	}
}

// 运行时进度文件仍保留在失败现场快照里，用于区分「采集没启动」与「进度没落盘」。
func TestFailureSnapshotKeepsRuntimeProgressEvidence(t *testing.T) {
	command := buildFailureSnapshotCommand()
	if !strings.Contains(command, logCollectRuntimeProgress) {
		t.Fatalf("失败快照应保留运行时进度文件作为观测证据：%s", command)
	}
}

// SSH 认证失败必须在写清单之前就出 LC-SPC-007，而不是被压成「插件不完整」。
//
// 现场 Q2026121500811：27.60 免密不可用，用户在 4 次下发里只看到
// 「场景清单写入未通过（目标 2 台，成功 1 台）」，每次都要等 SPC 写完再回滚，
// 且提示引导去查专项配置。认证是确定性失败，重试不会自愈，必须一次说清。
func TestClassifyPluginFindingsAuthFailedBeforePluginCodes(t *testing.T) {
	// 即使同一批里还有缺文件与空间不足，认证仍是第一位的：连不上时那两项都无从判定。
	code, errType, message := classifyPluginFindings([]logCollectHostFinding{
		{IP: "192.168.27.60", AvailableMB: -1, SSHError: spcErrAuthFailed,
			SSHErrorDetail: "root@192.168.27.60: Permission denied (publickey,password)."},
		{IP: "192.168.27.62", Missing: []string{logCollectPluginBinary}, AvailableMB: 8000, DiskProbed: true},
		{IP: "192.168.27.63", MissingSlots: []string{"slowdisk"}, AvailableMB: 31, DiskProbed: true, DiskLow: true},
	})
	if code != logcontract.ErrSpcSSHAuthFailed || errType != spcErrAuthFailed {
		t.Fatalf("认证失败必须优先出 LC-SPC-007，实际 code=%q type=%q", code, errType)
	}
	for _, want := range []string{"192.168.27.60", "免密", "重新下发"} {
		if !strings.Contains(message, want) {
			t.Fatalf("文案缺少 %q：%s", want, message)
		}
	}
	// 必须明确否掉「换个专项/改参数再试」，否则用户会继续重复下发。
	if !strings.Contains(message, "无关") {
		t.Fatalf("文案必须说明与采集参数无关：%s", message)
	}
}

// 认证失败的 finding 不能同时被当成「插件缺失」，否则修好免密后还会再被拦一次。
func TestHostFindingAuthErrorIsNotPluginBroken(t *testing.T) {
	finding := logCollectHostFinding{IP: "192.168.27.60", AvailableMB: -1, SSHError: spcErrAuthFailed}
	if !finding.sshBlocked() {
		t.Fatal("SSHError 非空应判为 SSH 阻断")
	}
	if finding.broken() {
		t.Fatal("SSH 认证失败不是插件文件缺失，broken 必须为 false")
	}
	if finding.code() != logcontract.ErrSpcSSHAuthFailed {
		t.Fatalf("应报 LC-SPC-007，实际 %q", finding.code())
	}
}

func TestParseFailureSnapshot(t *testing.T) {
	output := strings.Join([]string{
		"FILE /sf/data/local/acli/plugins/log_collect/log_collect.log 23308",
		"EMPTY /sf/data/local/acli/plugins/log_collect/plugin",
		"MISSING /sf/data/local/acli/plugins/log_collect/tools/lmt_collect_info/progress.json",
		"DISK /dev/sda1 100 100 0 100% /sf/data/local",
		"INODE /dev/sda1 100000 100000 0 100% /sf/data/local",
		"MOUNT /dev/sda1 rw,relatime",
	}, "\n")
	files, disk := parseFailureSnapshot(output)
	if len(files) != 3 {
		t.Fatalf("应解析 3 条文件事实：%v", files)
	}
	if files[0]["size"] != 23308 || files[1]["empty"] != true || files[2]["exists"] != false {
		t.Fatalf("文件事实解析不对：%v", files)
	}
	if disk["raw"] != "/dev/sda1 100 100 0 100% /sf/data/local" {
		t.Fatalf("磁盘事实解析不对：%v", disk)
	}
	if disk["inode"] != "/dev/sda1 100000 100000 0 100% /sf/data/local" {
		t.Fatalf("inode 事实必须保留原文（IFree=0 是死因）：%v", disk)
	}
	if disk["mount_point"] != "/dev/sda1" || disk["mount_options"] != "rw,relatime" {
		t.Fatalf("挂载事实解析不对：%v", disk)
	}
	if disk["read_only"] == true {
		t.Fatalf("rw 挂载不得判只读：%v", disk)
	}
}

// 只读挂载必须在快照里被识别：它是 ZE_WRITE 的一类独立死因，必须与空间耗尽分开。
func TestParseFailureSnapshotDetectsReadOnlyMount(t *testing.T) {
	_, disk := parseFailureSnapshot(strings.Join([]string{
		"DISK /dev/sda1 100 100 0 100% /sf/data/local",
		"INODE /dev/sda1 100000 50000 50000 50% /sf/data/local",
		"MOUNT /dev/sda1 ro,relatime",
	}, "\n"))
	if disk["read_only"] != true {
		t.Fatalf("options 含 ro 必须判只读挂载：%v", disk)
	}
	// inode 还有一半空闲、但块空间 0 且只读：三项事实必须同时保留，缺一就无法定因。
	if disk["inode"] == "" || disk["raw"] == "" {
		t.Fatalf("块空间与 inode 必须同时保留：%v", disk)
	}
}

// 失败快照命令必须同时取块空间、inode 与挂载标志，且路径锁定 /sf/data/local。
// Q2026122101095 现场只有采集前的 available_mb，压缩时刻的真实状态永久丢失，
// 这个测试防止以后有人把三项证据中的任何一项删掉。
func TestFailureSnapshotCommandCollectsDiskInodeAndMount(t *testing.T) {
	command := buildFailureSnapshotCommand()
	for _, want := range []string{"df -P ", "df -i -P ", "/proc/mounts", "printf 'INODE ", "printf 'MOUNT "} {
		if !strings.Contains(command, want) {
			t.Fatalf("失败快照命令缺少 %q：%s", want, command)
		}
	}
	// 路径必须是产物实际所在的分区，不能退回 /sf（可能是另一块盘）。
	if !strings.Contains(command, logCollectPluginDiskProbe) {
		t.Fatalf("失败快照必须用 %s：%s", logCollectPluginDiskProbe, command)
	}
	if !strings.Contains(command, "2>/dev/null") || !strings.HasSuffix(command, "true") {
		t.Fatalf("快照命令必须全部吞掉 stderr 且以 true 收尾，不能制造第二类失败：%s", command)
	}
}

// 补采触发条件必须把"未知"与"无包"分开：探测失败（nil）不是打包失败，
// 包在盘上（true）更不是。completed（旧插件误报）与 abnormal（P0-2 修复后
// 正确报失败）只要确认无包都要取证：否则插件不误报之后反而拿不到现场快照，
// failure_snapshot 与 stderr 互证链断裂（对抗性审查：误报会淹没真正死因）。
func TestShouldReportZipFailureSnapshot(t *testing.T) {
	yes, no := true, false
	cases := []struct {
		name       string
		nodeState  string
		exists     *bool
		wantReport bool
	}{
		{"采集中stat未就绪", "collecting", &no, false},
		{"completed但探测未知", "completed", nil, false},
		{"completed且包在盘上", "completed", &yes, false},
		{"completed且确认无包", "completed", &no, true},
		{"abnormal但探测未知", "abnormal", nil, false},
		{"abnormal且包在盘上", "abnormal", &yes, false},
		{"abnormal且确认无包", "abnormal", &no, true},
		{"未知态不触发", "unknown", &no, false},
	}
	for _, item := range cases {
		t.Run(item.name, func(t *testing.T) {
			if got := shouldReportZipFailureSnapshot(item.nodeState, item.exists); got != item.wantReport {
				t.Fatalf("shouldReportZipFailureSnapshot(%q, %v) = %v, want %v",
					item.nodeState, item.exists, got, item.wantReport)
			}
		})
	}
}

// 备份失败必须同时留下 reason 与 stderr：只留 reason 时，现场无法区分
// 「文件不存在」「权限不足」「磁盘满」（Q2026112300134）。
func TestSpcFailureDetailKeepsReasonAndStderr(t *testing.T) {
	detail := SpcFailureDetail(
		"SPC_PREPARE_FAIL reason=backup_failed\n",
		"SPC_PREPARE_FAIL reason=backup_failed\ncp: cannot stat '/x/vm_suspend.json': No such file or directory\n",
		"backup_failed",
	)
	if !strings.Contains(detail, "reason=backup_failed") {
		t.Fatalf("detail 必须保留 reason：%q", detail)
	}
	if !strings.Contains(detail, "No such file or directory") {
		t.Fatalf("detail 必须保留 stderr 真因：%q", detail)
	}
}

// prepare 命令不能把 cp 的 stderr 丢进 /dev/null：那是 ENOENT/EACCES 的唯一来源。
func TestBuildSpcPrepareCommandKeepsCpStderr(t *testing.T) {
	command := buildSpcPrepareCommand("/x/core.json", "/x/core.json.platform.task.bak")
	cut := strings.Index(command, "cmp -s")
	if cut < 0 {
		t.Fatalf("prepare 命令缺少保真校验：%s", command)
	}
	// 只看「本次备份」那一段：前面的自愈 cp 允许 2>/dev/null（失败不致命），
	// 备份 cp 不行——它失败就代表没有原件可回滚，必须留真因。
	start := strings.Index(command, "if [ ! -f ")
	if start < 0 || start > cut {
		t.Fatalf("prepare 命令缺少备份分支：%s", command)
	}
	backupSegment := command[start:cut]
	if !strings.Contains(backupSegment, "cp -p") {
		t.Fatalf("prepare 命令缺少备份动作：%s", backupSegment)
	}
	if strings.Contains(backupSegment, "2>/dev/null") {
		t.Fatalf("备份 cp 不能丢弃 stderr：%s", backupSegment)
	}
}

// 点名采集模式只预检本次目标节点，不能被集群里无关节点缺插件一刀切阻断（Q2026112600533）。
func TestPreflightTargetHostsRespectsSelectedIPs(t *testing.T) {
	clusterAll := []string{"10.124.1.10", "10.124.1.12", "10.124.1.20", "10.124.1.22"}

	selected, scope := preflightTargetHosts("10.124.1.22, 10.124.1.20", clusterAll)
	if scope != "selected" || len(selected) != 2 || selected[0] != "10.124.1.20" || selected[1] != "10.124.1.22" {
		t.Fatalf("点名模式应仅检目标节点，实际 scope=%q hosts=%v", scope, selected)
	}

	allTargets, allScope := preflightTargetHosts("all", clusterAll)
	if allScope != "all" || len(allTargets) != len(clusterAll) {
		t.Fatalf("all 模式应检查全集群，实际 scope=%q hosts=%v", allScope, allTargets)
	}
}

// create 返回 exit 0 但输出明确业务拒绝（如 5.72GB < 6GB，Q2026112500790）必须立即拦截并归因，
// 同时绝不能误杀正常任务里的 JSON 噪音行（cpuset.cpus / vtp-rpc-ssl.pem）。
func TestDetectLogCollectCreateOutputError(t *testing.T) {
	diskOut := "2026/11/25 13:34:12 {\"@timestamp\":\"2026-11-25T13:34:12+08\",\"level\":\"error\",\"content\":\"open /sys/fs/cgroup/cpu/cpuset.cpus: no such file\"}\n" +
		"IP：192.168.21.11 /sf/data/local 所在分区可用空间为 5.72GB 小于6GB，请清理后重试！\n"
	code, line, ok := detectLogCollectCreateOutputError(diskOut)
	if !ok || code != "LC-ENV-004" || !strings.Contains(line, "5.72GB") {
		t.Fatalf("磁盘不足应归因 LC-ENV-004，实际 ok=%v code=%q line=%q", ok, code, line)
	}

	offlineOut := "172.18.12.82,172.18.12.83 不在集群在线的ip列表中！\n"
	code, _, ok = detectLogCollectCreateOutputError(offlineOut)
	if !ok || code != "LC-ENV-008" {
		t.Fatalf("离线 IP 应归因 LC-ENV-008，实际 ok=%v code=%q", ok, code)
	}

	dateOut := "指定日期必须在限制的范围(2026-10-27 - 2026-11-25)\n"
	code, _, ok = detectLogCollectCreateOutputError(dateOut)
	if !ok || code != "LC-PLUGIN-003" {
		t.Fatalf("日期越界应归因 LC-PLUGIN-003，实际 ok=%v code=%q", ok, code)
	}

	normalOut := "2026/11/25 13:51:23 {\"@timestamp\":\"2026-11-25T13:51:23+08\",\"level\":\"error\",\"content\":\"open /sys/fs/cgroup/cpu/cpuset.cpus: no such file\"}\n日志收集任务下发成功！\n"
	if code, line, ok := detectLogCollectCreateOutputError(normalOut); ok {
		t.Fatalf("正常下发输出不得误判失败：code=%q line=%q", code, line)
	}
}
