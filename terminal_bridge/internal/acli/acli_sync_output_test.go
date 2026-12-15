package acli

import (
	"strings"
	"terminal_bridge/internal/shared/remote"
	"testing"
	"unicode/utf8"

	"golang.org/x/text/encoding/simplifiedchinese"
	"golang.org/x/text/transform"
)

// 版本判定只比日期：编译时间与打包时间不同源，同日必须视为同一版本，
// 否则每次登录都会重装（实测相差 1h45m，恒定判定落后）。
func TestSameBuildDate(t *testing.T) {
	cases := []struct {
		name, current, remote string
		want                  bool
	}{
		{"同一天不同时刻", "2026-05-20 16:01:31", "2026-05-20 17:46:20", true},
		{"跨天", "2026-05-19 23:59:59", "2026-05-20 00:00:01", false},
		{"本端为空", "", "2026-05-20 17:46:20", false},
		{"远端为空", "2026-05-20 16:01:31", "", false},
		{"非标准格式按原值比较", "abc", "abc", true},
	}
	for _, c := range cases {
		if got := sameBuildDate(c.current, c.remote); got != c.want {
			t.Fatalf("%s: sameBuildDate(%q,%q)=%v want %v", c.name, c.current, c.remote, got, c.want)
		}
	}
}

// 升级判定必须有序：只有远端日期严格更新才安装，同日或本地更新一律跳过，
// 禁止降级（Q2026111700614：预装 1.0.3 被旧官方包 1.0.0 误判落后并降级）。
func TestRemoteBuildNewer(t *testing.T) {
	cases := []struct {
		name, current, remote string
		want                  bool
	}{
		{"远端跨天更新", "2026-05-20 16:01:31", "2026-05-21 00:00:01", true},
		{"同日不同时刻不升级", "2026-05-20 16:01:31", "2026-05-20 17:46:20", false},
		{"远端更旧禁止降级", "2026-11-09 15:21:16", "2026-05-20 17:33:24", false},
		{"本端为空", "", "2026-05-20 17:46:20", false},
		{"远端为空", "2026-05-20 16:01:31", "", false},
		{"非标准格式无法判序", "abc", "def", false},
		{"非标准格式相同也不升级", "abc", "abc", false},
	}
	for _, c := range cases {
		if got := remoteBuildNewer(c.current, c.remote); got != c.want {
			t.Fatalf("%s: remoteBuildNewer(%q,%q)=%v want %v", c.name, c.current, c.remote, got, c.want)
		}
	}
}

func TestBuildDate(t *testing.T) {
	if got := buildDate("2026-05-20 16:01:31"); got != "2026-05-20" {
		t.Fatalf("buildDate=%q", got)
	}
	if got := buildDate(""); got != "" {
		t.Fatalf("buildDate(empty)=%q", got)
	}
}

// 安装器输出可能是 GBK：不修编码会在 JSON 里变成一串 U+FFFD，排障信息全丢。
func TestNormalizeOutputTextDecodesGBK(t *testing.T) {
	const text = "节点 172.28.24.132 安装成功"
	gbk, _, err := transform.String(simplifiedchinese.GB18030.NewEncoder(), text)
	if err != nil {
		t.Fatalf("构造 GBK 样本失败: %v", err)
	}
	if utf8.ValidString(gbk) {
		t.Skip("样本恰好是合法 UTF-8，跳过编码断言")
	}
	if got := remote.NormalizeOutputText(gbk); got != text {
		t.Fatalf("GBK 解码结果不符: %q", got)
	}
	// 合法 UTF-8 必须原样返回，避免二次转码
	if got := remote.NormalizeOutputText(text); got != text {
		t.Fatalf("合法 UTF-8 被改写: %q", got)
	}
}

// 只截头部会丢掉安装结论（成功/失败、节点数都在尾部）。
func TestFormatOutputPreviewKeepsTail(t *testing.T) {
	body := strings.Repeat("A", 2000) + "节点 172.28.24.132 安装成功"
	got := remote.FormatOutputPreview(body, 128, 128)
	if !utf8.ValidString(got) {
		t.Fatalf("预览不是合法 UTF-8")
	}
	if !strings.HasPrefix(got, "AAAA") {
		t.Fatalf("头部丢失: %q", got[:20])
	}
	if !strings.HasSuffix(got, "安装成功") {
		t.Fatalf("尾部结论丢失: %q", got[len(got)-40:])
	}
	if !strings.Contains(got, "省略") {
		t.Fatalf("缺少截断标记")
	}
	// 短输出不应被改动
	if short := remote.FormatOutputPreview("ok", 128, 128); short != "ok" {
		t.Fatalf("短输出被改写: %q", short)
	}
}

// 包名解析：新命名 acli_<版本>_<架构>_<YYYYMMDDHHMMSS>.acli 是正式约定；
// 定制命名 custom-acli_<架构>_<版本>_<YYYYMMDDHHMMSS>.acli 字段顺序不同（架构在前），
// 必须整串识别——只靠官方日期正则会让版本落空、判序退化成纯日期（降级风险）。
// 旧命名 acli-installer_[<版本>_]<架构>_YYYY-MM-DD_HH-MM-SS.acli 是 2026-11-24
// 起的**临时兼容**（1.0.3 安装环节有问题，发布侧临时回退旧稳定包），只取尾部
// 打包时间与可选版本段。三者都不允许"猜"：缺时间戳一律返回空串，交调用方
// 留痕+保守跳过（Q2026101401677：旧正则对新包名落空 → 静默"已是最新"）。
// 回滚时把三条旧命名用例改回「落空」。
func TestParseAcliRemoteName(t *testing.T) {
	cases := []struct {
		name, filename, wantVersion, wantBuild string
	}{
		{"现行 x86/c86 合包名", "acli_1.0.3_x86-c86_64_20261029170012.acli", "1.0.3", "2026-10-29 17:00:12"},
		{"现行 aarch64 包名", "acli_1.0.3_aarch64_20261029165837.acli", "1.0.3", "2026-10-29 16:58:37"},
		{"定制命名 x86_64", "custom-acli_x86_64_1.0.4_20261214213919.acli", "1.0.4", "2026-12-14 21:39:19"},
		{"定制命名 aarch64", "custom-acli_aarch64_1.0.4_20261214213900.acli", "1.0.4", "2026-12-14 21:39:00"},
		{"定制命名合包架构", "custom-acli_x86-c86_64_1.0.4_20261214213919.acli", "1.0.4", "2026-12-14 21:39:19"},
		{"定制命名缺版本段不猜", "custom-acli_x86_64_20261214213919.acli", "", ""},
		{"定制命名缺时间戳不猜", "custom-acli_x86_64_1.0.4.acli", "", ""},
		{"定制命名含路径穿越不认", "custom-acli_../../etc/passwd_1.0.4_20261214213919.acli", "", ""},
		{"临时兼容旧命名（无版本段）", "acli-installer_x86_64_2026-05-20_17-33-24.acli", "", "2026-05-20 17:33:24"},
		{"临时兼容旧命名（带版本段）", "acli-installer_1.0.1_x86-c86_64_2026-09-15_21-06-12.acli", "1.0.1", "2026-09-15 21:06:12"},
		{"临时兼容旧命名缺时间戳不猜", "acli-installer_x86_64.acli", "", ""},
		{"旧命名含路径片段不认", "acli-installer_../../etc/passwd_2026-05-20_17-33-24.acli", "", ""},
		{"无时间戳不猜", "acli_1.0.3_x86_64.acli", "1.0.3", ""},
		{"乱码名全落空", "evil../../passwd.acli", "", ""},
		{"空名", "", "", ""},
	}
	for _, c := range cases {
		version, build := parseAcliRemoteName(c.filename)
		if version != c.wantVersion || build != c.wantBuild {
			t.Fatalf("%s: parseAcliRemoteName(%q)=(%q,%q) want (%q,%q)",
				c.name, c.filename, version, build, c.wantVersion, c.wantBuild)
		}
	}
}

// 版本判序必须逐段数值比较：字符串序会把 1.0.10 判得比 1.0.9 旧。
func TestCompareAcliVersions(t *testing.T) {
	cases := []struct {
		name, a, b string
		want       int
	}{
		{"升级", "1.0.0", "1.0.3", -1},
		{"降级", "1.0.3", "1.0.0", 1},
		{"双位段数值序", "1.0.9", "1.0.10", -1},
		{"相等", "1.0.3", "1.0.3", 0},
		{"段数不齐补零", "1.0", "1.0.0", 0},
		{"非数字不做部分比较", "1.x.0", "1.0.3", 0},
	}
	for _, c := range cases {
		if got := compareAcliVersions(c.a, c.b); got != c.want {
			t.Fatalf("%s: compareAcliVersions(%q,%q)=%d want %d", c.name, c.a, c.b, got, c.want)
		}
	}
}

// 临时兼容的判定终点（回滚时与解析用例一起删）：
// 旧命名包只有打包日期可用时，日期严格更新才装、同日不装、本地更新禁降级。
// 依据：2026-11-24 latest 端点返回 acli-installer_x86_64_2026-05-20_17-33-24.acli，
// 现场节点停在 1.0.12-preview（2026-01-28）因 probe_failed 永不升级。
func TestAcliLegacyPackageCompatibility(t *testing.T) {
	const (
		legacyFilename = "acli-installer_x86_64_2026-05-20_17-33-24.acli"
		wantBuild      = "2026-05-20 17:33:24"
	)
	if !isLegacyAcliPackageName(legacyFilename) {
		t.Fatalf("旧命名未被识别: %q", legacyFilename)
	}
	if isLegacyAcliPackageName("acli_1.0.3_x86-c86_64_20261029170012.acli") {
		t.Fatal("新命名不得被误判为旧命名")
	}
	ver, build := parseAcliRemoteName(legacyFilename)
	if ver != "" || build != wantBuild {
		t.Fatalf("旧命名解析=(%q,%q) want (\"\",%q)", ver, build, wantBuild)
	}

	cases := []struct {
		name                     string
		currentVer, currentBuild string
		wantInstall              bool
		wantEvent                string
	}{
		{"preview 构建落后按日期升级", "1.0.12-preview", "2026-01-28 20:17:50", true, "version_outdated"},
		{"同日打包不重复安装", "1.0.0", "2026-05-20 17:22:16", false, ""},
		{"本地更新禁止降级", "1.0.3", "2026-10-29 17:00:12", false, "downgrade_blocked"},
		{"未安装照常安装", "", "", true, "not_installed"},
	}
	for _, c := range cases {
		install, event := acliInstallDecision(c.currentVer, c.currentBuild, ver, build, false, "all")
		if install != c.wantInstall || event != c.wantEvent {
			t.Fatalf("%s: acliInstallDecision(%q,%q,%q,%q)=(%v,%q) want (%v,%q)",
				c.name, c.currentVer, c.currentBuild, ver, build, install, event, c.wantInstall, c.wantEvent)
		}
	}
}

// 安装判定：版本优先、日期兜底、强制信号先行、降级永不自动发生。
// 关键回归：旧版本用新日期重打包上架（1.0.0 + 今天日期 vs 本地 1.0.3）——
// 纯日期判据会判"远端更新"再次降级（Q2026111700614 同形），版本优先必须拦住。
func TestAcliInstallDecision(t *testing.T) {
	cases := []struct {
		name                                             string
		currentVer, currentBuild, remoteVer, remoteBuild string
		force                                            bool
		retryStage                                       string
		wantInstall                                      bool
		wantEvent                                        string
	}{
		{"未安装强制装", "", "", "1.0.3", "2026-10-29 17:00:12", false, "all", true, "not_installed"},
		{"force 先行", "1.0.3", "2026-10-29 17:00:12", "1.0.0", "2026-05-20 17:33:24", true, "all", true, "force_install"},
		{"显式重试先行", "1.0.3", "2026-10-29 17:00:12", "1.0.3", "2026-10-29 17:00:12", false, "upload", true, "retry_requested"},
		{"版本升级", "1.0.0", "2026-05-20 17:22:16", "1.0.3", "2026-10-29 17:00:12", false, "all", true, "version_outdated"},
		{"旧版本新日期重打包不降级", "1.0.3", "2026-10-29 17:00:12", "1.0.0", "2026-11-17 12:00:00", false, "all", false, "downgrade_blocked"},
		{"同版本跨天重打包升级", "1.0.3", "2026-10-29 17:00:12", "1.0.3", "2026-10-30 09:00:00", false, "all", true, "version_outdated"},
		{"同版本同日不升级", "1.0.3", "2026-10-29 17:00:12", "1.0.3", "2026-10-29 19:00:00", false, "all", false, ""},
		{"同版本旧日期不降级", "1.0.3", "2026-10-29 17:00:12", "1.0.3", "2026-10-28 09:00:00", false, "all", false, "downgrade_blocked"},
		{"期望证据缺失降级跳过(B6)", "1.0.0", "2026-05-20 17:22:16", "", "", false, "all", false, "probe_failed"},
		{"版本落空日期兜底升级", "1.0.0", "2026-05-20 17:22:16", "", "2026-10-29 17:00:12", false, "all", true, "version_outdated"},
	}
	for _, c := range cases {
		install, event := acliInstallDecision(c.currentVer, c.currentBuild, c.remoteVer, c.remoteBuild, c.force, c.retryStage)
		if install != c.wantInstall || event != c.wantEvent {
			t.Fatalf("%s: acliInstallDecision(...)=(%v,%q) want (%v,%q)",
				c.name, install, event, c.wantInstall, c.wantEvent)
		}
	}
}

// 定制包 custom-acli_<架构>_<版本>_<时间戳>.acli 的端到端判定回归。
//
// 核心断言不是「能解析出版本」，而是「解析结果不能让判序退化成纯日期」：
// 若只靠官方 `_(\d{14})\.acli$` 命中，版本段会落空，于是「旧版本 + 新日期」
// 会被判成远端更新并触发 --install --force 降级重装（Q2026111700614 同形）。
func TestAcliCustomPackageName(t *testing.T) {
	const customFilename = "custom-acli_x86_64_1.0.4_20261214213919.acli"

	if !isCustomAcliPackageName(customFilename) {
		t.Fatalf("定制命名未被识别: %q", customFilename)
	}
	if isCustomAcliPackageName("acli_1.0.3_x86-c86_64_20261029170012.acli") {
		t.Fatal("官方命名不得被误判为定制命名")
	}
	if isCustomAcliPackageName("acli-installer_x86_64_2026-05-20_17-33-24.acli") {
		t.Fatal("旧命名不得被误判为定制命名")
	}

	ver, build := parseAcliRemoteName(customFilename)
	if ver != "1.0.4" || build != "2026-12-14 21:39:19" {
		t.Fatalf("定制命名解析=(%q,%q) want (\"1.0.4\",\"2026-12-14 21:39:19\")", ver, build)
	}

	cases := []struct {
		name                     string
		currentVer, currentBuild string
		wantInstall              bool
		wantEvent                string
	}{
		{"未安装照常安装", "", "", true, "not_installed"},
		{"旧版本升级到定制包", "1.0.3", "2026-10-29 17:00:12", true, "version_outdated"},
		{"同版本本地同日不重复安装", "1.0.4", "2026-12-14 21:39:19", false, ""},
		// 关键回归：本地版本更高时，定制包日期再新也必须拦住降级。
		{"本地版本更高禁降级", "1.0.5", "2026-12-01 10:00:00", false, "downgrade_blocked"},
	}
	for _, c := range cases {
		install, event := acliInstallDecision(c.currentVer, c.currentBuild, ver, build, false, "all")
		if install != c.wantInstall || event != c.wantEvent {
			t.Fatalf("%s: acliInstallDecision(...)=(%v,%q) want (%v,%q)",
				c.name, install, event, c.wantInstall, c.wantEvent)
		}
	}
}
