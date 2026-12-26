package acli

// acli 安装包完整性链路的纯函数单测。
//
// 覆盖原则（第一性原理）：只测「判定逻辑」本身——哪些输入必须被判失败，因为
// 这里出现假通过，就等于把坏包放上生产节点，后面所有重试都只是重放错误。
// 不接真实 SSH/外网 HTTP；本地 httptest 桩只用于验证「这一跳连到了谁」的判定。

import (
	"context"
	"errors"
	"go/ast"
	"go/parser"
	"go/token"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"terminal_bridge/internal/shared/logcontract"
	"terminal_bridge/internal/shared/reconcile"
	"testing"
	"time"
)

// testAcliPackage 构造一个签名完整的假包，摘要长度与真实值一致（64/32 hex）。
func testAcliPackage() *acliPackage {
	return &acliPackage{
		Data:        []byte("fake-acli-binary"),
		Size:        1234,
		SHA256:      strings.Repeat("a1", 32),
		MD5:         strings.Repeat("b2", 16),
		Filename:    "acli-installer_v1.0.1_2026-10-29_10-00-00.acli",
		DownloadURL: "http://example.invalid/latest",
		RemoteBuild: "2026-10-29 10:00:00",
		DeclaredLen: 1234,
		FetchedAt:   time.Now(),
	}
}

func TestSanitizeAcliFilename(t *testing.T) {
	cases := []struct {
		name     string
		input    string
		arch     string
		expected string
	}{
		{"正常包名", "acli-installer_v1_2026-10-29_10-00-00.acli", "x86_64", "acli-installer_v1_2026-10-29_10-00-00.acli"},
		{"带目录前缀", "/var/tmp/acli-installer_v1.acli", "x86_64", "acli-installer_v1.acli"},
		{"路径穿越", "../../etc/passwd", "x86_64", "acli-installer_x86_64.acli"},
		{"穿越但以 acli 结尾", "../../evil.acli", "x86_64", "evil.acli"},
		{"纯穿越片段回退", "../..", "aarch64", "acli-installer_aarch64.acli"},
		{"非 acli 后缀回退", "installer.sh", "x86_64", "acli-installer_x86_64.acli"},
		{"空值回退", "", "x86_64", "acli-installer_x86_64.acli"},
		{"含空格回退", "acli installer.acli", "aarch64", "acli-installer_aarch64.acli"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := sanitizeAcliFilename(tc.input, tc.arch)
			if got != tc.expected {
				t.Fatalf("sanitizeAcliFilename(%q) = %q, want %q", tc.input, got, tc.expected)
			}
			if strings.Contains(got, "..") || strings.Contains(got, "/") {
				t.Fatalf("收敛结果仍含危险片段: %q", got)
			}
		})
	}
}

// TestBuildAcliRemoteWriteCommandOrdering 是本次修复的核心断言：
// 校验必须嵌在 mv **之前**。顺序一旦反了，坏包就已经在线上了。
func TestBuildAcliRemoteWriteCommandOrdering(t *testing.T) {
	pkg := testAcliPackage()
	cmd := buildAcliRemoteWriteCommand("/sf/data/local/a.acli.tmp.1", "/sf/data/local/a.acli", pkg, "0755")

	sizeIdx := strings.Index(cmd, `"$SIZE" != "1234"`)
	shaIdx := strings.Index(cmd, pkg.SHA256)
	md5Idx := strings.Index(cmd, pkg.MD5)
	mvIdx := strings.Index(cmd, "mv -f")

	if sizeIdx < 0 || shaIdx < 0 || md5Idx < 0 || mvIdx < 0 {
		t.Fatalf("命令缺少必需片段: size=%d sha=%d md5=%d mv=%d\n%s", sizeIdx, shaIdx, md5Idx, mvIdx, cmd)
	}
	if !(sizeIdx < mvIdx) {
		t.Fatalf("size 校验必须早于 mv: size=%d mv=%d", sizeIdx, mvIdx)
	}
	if !(shaIdx < mvIdx) {
		t.Fatalf("sha256 校验必须早于 mv: sha=%d mv=%d", shaIdx, mvIdx)
	}
	if !(md5Idx < mvIdx) {
		t.Fatalf("md5 校验必须早于 mv: md5=%d mv=%d", md5Idx, mvIdx)
	}
	// 失败分支必须删残包：否则下一次重试可能把半包当成有效包继续。
	if !strings.Contains(cmd, "rm -f '/sf/data/local/a.acli.tmp.1'") {
		t.Fatalf("失败分支必须清理临时文件:\n%s", cmd)
	}
	if !strings.Contains(cmd, acliWriteOKMark) || !strings.Contains(cmd, acliWriteFailMark) {
		t.Fatalf("命令必须回显成功/失败标记:\n%s", cmd)
	}
	if !strings.Contains(cmd, "chmod 0755") {
		t.Fatalf("命令必须设置可执行权限:\n%s", cmd)
	}
}

// TestBuildAcliRemoteWriteCommandQuoting 远端路径可能含单引号，未转义就是命令注入。
func TestBuildAcliRemoteWriteCommandQuoting(t *testing.T) {
	pkg := testAcliPackage()
	cmd := buildAcliRemoteWriteCommand("/sf/data/local/it's.tmp", "/sf/data/local/it's.acli", pkg, "")
	if strings.Contains(cmd, "it's") {
		t.Fatalf("单引号未转义，存在命令注入风险:\n%s", cmd)
	}
	if !strings.Contains(cmd, `it'\''s`) {
		t.Fatalf("单引号转义形态不符合 shellQuote 契约:\n%s", cmd)
	}
	if !strings.Contains(cmd, "chmod 0755") {
		t.Fatalf("mode 缺省应为 0755:\n%s", cmd)
	}
}

func TestParseAcliWriteOutput(t *testing.T) {
	sha := strings.Repeat("c3", 32)
	cases := []struct {
		name       string
		output     string
		wantSize   int64
		wantAlgo   string
		wantDigest string
		wantMoved  bool
		wantFail   string
	}{
		{
			name:       "成功",
			output:     "__ACLI_WRITE size=1234 algo=sha256 digest=" + sha + "\n__ACLI_WRITE_OK\n",
			wantSize:   1234,
			wantAlgo:   "sha256",
			wantDigest: sha,
			wantMoved:  true,
		},
		{
			name:     "大小不符",
			output:   "__ACLI_WRITE size=12 algo=sha256 digest=" + sha + "\n__ACLI_WRITE_FAIL size_mismatch\n",
			wantSize: 12, wantAlgo: "sha256", wantDigest: sha, wantFail: "size_mismatch",
		},
		{
			name:       "带登录 banner 噪声",
			output:     "Welcome to HCI\nLast login: xxx\n__ACLI_WRITE size=99 algo=size_only digest= \n__ACLI_WRITE_OK\n$ ",
			wantSize:   99,
			wantAlgo:   "size_only",
			wantDigest: "",
			wantMoved:  true,
		},
		{
			name:     "cat 失败",
			output:   "__ACLI_WRITE_FAIL cat_failed\n",
			wantFail: "cat_failed",
		},
		{
			name:   "空输出",
			output: "",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := parseAcliWriteOutput(tc.output)
			if got.RemoteSize != tc.wantSize || got.Algo != tc.wantAlgo || got.Digest != tc.wantDigest {
				t.Fatalf("解析元数据错误: %+v (want size=%d algo=%s digest=%s)",
					got, tc.wantSize, tc.wantAlgo, tc.wantDigest)
			}
			if got.Moved != tc.wantMoved {
				t.Fatalf("Moved=%v, want %v", got.Moved, tc.wantMoved)
			}
			if got.FailReason != tc.wantFail {
				t.Fatalf("FailReason=%q, want %q", got.FailReason, tc.wantFail)
			}
		})
	}
}

func TestVerifyAcliRemoteWrite(t *testing.T) {
	pkg := testAcliPackage()
	cases := []struct {
		name          string
		result        acliWriteResult
		wantIntegrity string
		wantCode      string
		wantErr       bool
	}{
		{
			name:          "sha256 一致",
			result:        acliWriteResult{Moved: true, RemoteSize: pkg.Size, Algo: "sha256", Digest: pkg.SHA256},
			wantIntegrity: "sha256",
		},
		{
			name:          "sha256 大小写不敏感",
			result:        acliWriteResult{Moved: true, RemoteSize: pkg.Size, Algo: "sha256", Digest: strings.ToUpper(pkg.SHA256)},
			wantIntegrity: "sha256",
		},
		{
			name:          "md5 一致",
			result:        acliWriteResult{Moved: true, RemoteSize: pkg.Size, Algo: "md5", Digest: pkg.MD5},
			wantIntegrity: "md5",
		},
		{
			name:          "只有大小可对比时降级但不阻断",
			result:        acliWriteResult{Moved: true, RemoteSize: pkg.Size, Algo: "size_only"},
			wantIntegrity: "size_only",
		},
		{
			name:     "sha256 不符",
			result:   acliWriteResult{Moved: true, RemoteSize: pkg.Size, Algo: "sha256", Digest: strings.Repeat("ff", 32)},
			wantCode: logcontract.ErrInstallChecksum, wantErr: true,
		},
		{
			name:     "md5 不符",
			result:   acliWriteResult{Moved: true, RemoteSize: pkg.Size, Algo: "md5", Digest: strings.Repeat("ff", 16)},
			wantCode: logcontract.ErrInstallChecksum, wantErr: true,
		},
		{
			name:     "落盘大小不符",
			result:   acliWriteResult{Moved: true, RemoteSize: pkg.Size - 1, Algo: "sha256", Digest: pkg.SHA256},
			wantCode: logcontract.ErrInstallChecksum, wantErr: true,
		},
		{
			name:     "远端显式 size_mismatch",
			result:   acliWriteResult{FailReason: "size_mismatch"},
			wantCode: logcontract.ErrInstallChecksum, wantErr: true,
		},
		{
			name:     "远端显式 digest_mismatch",
			result:   acliWriteResult{FailReason: "digest_mismatch"},
			wantCode: logcontract.ErrInstallChecksum, wantErr: true,
		},
		{
			name:     "cat 失败归到上传阶段",
			result:   acliWriteResult{FailReason: "cat_failed"},
			wantCode: logcontract.ErrInstallUpload, wantErr: true,
		},
		{
			name:     "mv 失败归到上传阶段",
			result:   acliWriteResult{FailReason: "move_failed"},
			wantCode: logcontract.ErrInstallUpload, wantErr: true,
		},
		{
			name:     "没有任何结论也视为失败",
			result:   acliWriteResult{},
			wantCode: logcontract.ErrInstallUpload, wantErr: true,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			integrity, err := verifyAcliRemoteWrite(pkg, tc.result)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("期望失败但通过了，integrity=%s", integrity)
				}
				var syncErr *acliSyncError
				if !errors.As(err, &syncErr) {
					t.Fatalf("错误未携带结构化信息: %v", err)
				}
				if syncErr.Code != tc.wantCode {
					t.Fatalf("错误码=%s, want %s", syncErr.Code, tc.wantCode)
				}
				if integrity != "" {
					t.Fatalf("失败时不应给出 integrity: %s", integrity)
				}
				return
			}
			if err != nil {
				t.Fatalf("期望通过但失败: %v", err)
			}
			if integrity != tc.wantIntegrity {
				t.Fatalf("integrity=%s, want %s", integrity, tc.wantIntegrity)
			}
		})
	}
}

func TestParseAcliProbeOutput(t *testing.T) {
	sha := strings.Repeat("d4", 32)
	cases := []struct {
		name string
		out  string
		size int64
		algo string
		dig  string
		miss bool
	}{
		{"包不存在", "__ACLI_PROBE_MISSING\n", 0, "", "", true},
		{"sha256 可用", "\x1b[32msize=1234 algo=sha256 digest=" + sha + "\x1b[0m\n", 1234, "sha256", sha, false},
		{"降级 size_only", "size=1234 algo=size_only digest= \n", 1234, "size_only", "", false},
		{"无任何输出", "", 0, "", "", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			size, algo, dig, miss := parseAcliProbeOutput(tc.out)
			if miss != tc.miss || size != tc.size || algo != tc.algo || dig != tc.dig {
				t.Fatalf("解析=(%d,%s,%s,%v), want (%d,%s,%s,%v)",
					size, algo, dig, miss, tc.size, tc.algo, tc.dig, tc.miss)
			}
		})
	}
}

// TestVerifyReusedRemotePackage 覆盖「只重试安装」时的复用门禁。
// 核心断言：没有本地基线就必须拒绝复用——那正是历史故障的形态（装了盘上的旧包）。
func TestVerifyReusedRemotePackage(t *testing.T) {
	pkg := testAcliPackage()
	cases := []struct {
		name    string
		pkg     *acliPackage
		size    int64
		algo    string
		digest  string
		wantErr bool
	}{
		{"无基线拒绝复用", nil, pkg.Size, "sha256", pkg.SHA256, true},
		{"大小一致 + sha256 一致", pkg, pkg.Size, "sha256", pkg.SHA256, false},
		{"大小一致 + md5 一致", pkg, pkg.Size, "md5", pkg.MD5, false},
		{"大小一致 + 仅大小可用", pkg, pkg.Size, "size_only", "", false},
		{"大小不符", pkg, pkg.Size + 1, "sha256", pkg.SHA256, true},
		{"sha256 不符", pkg, pkg.Size, "sha256", strings.Repeat("ff", 32), true},
		{"md5 不符", pkg, pkg.Size, "md5", strings.Repeat("ff", 16), true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := verifyReusedRemotePackage(tc.pkg, tc.size, tc.algo, tc.digest)
			if tc.wantErr && err == nil {
				t.Fatal("期望拒绝复用但通过了")
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("期望允许复用但被拒: %v", err)
			}
		})
	}
}

// 逐字节冻结旧实现在现场产出的安装命令：声明化只允许换写法，不允许改命令。
// 任何一个字符变化（PATH 列表、引号、参数顺序）都会让现场行为与历史不一致。
func TestGoldenAcliInstallCommandByteIdentical(t *testing.T) {
	const dest = "/sf/data/local/acli-installer_v1.acli"
	const want = `export PATH="$PATH:/sf/bin:/sf/sbin:/usr/sbin:/usr/local/bin"; '/sf/data/local/acli-installer_v1.acli' --install --force`

	got, err := renderInstall(context.Background(), nil, reconcile.DesiredState{Install: acliInstallSpec(dest)})
	if err != nil {
		t.Fatalf("渲染安装动作失败: %v", err)
	}
	if got != want {
		t.Fatalf("安装命令字节漂移:\n got=%q\nwant=%q", got, want)
	}
}

// 未登记的动作必须报错：留一个 sh -c 兜底等于让声明层形同虚设。
func TestRenderInstallRejectsUnknownKind(t *testing.T) {
	_, err := renderInstall(context.Background(), nil, reconcile.DesiredState{
		Install: reconcile.InstallSpec{Kind: "sh_c", Args: []string{"rm -rf /"}},
	})
	if err == nil {
		t.Fatal("未登记的安装动作必须报错，禁止兜底拼命令")
	}
}

// 缺落点路径同样必须拒绝：否则会渲染出 `” --install --force` 这种能执行但必然失败的命令。
func TestRenderInstallRejectsMissingDest(t *testing.T) {
	for _, args := range [][]string{nil, {}, {"  "}} {
		if _, err := renderInstall(context.Background(), nil, reconcile.DesiredState{
			Install: reconcile.InstallSpec{Kind: reconcile.InstallAcli, Args: args},
		}); err == nil {
			t.Fatalf("args=%q 应被拒绝", args)
		}
	}
}

// 安装命令字面量在包内只能出现一次（渲染器里）。
//
// 这是"声明化"的反回退守卫：只要有人图省事再手拼一次，就等于绕过 InstallSpec，
// 而绕过不会报错、只会在下次改参数时漏改一处——这类漂移历史上已经发生过。
func TestInstallCommandLiteralOnlyInRenderer(t *testing.T) {
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatalf("枚举包内源文件失败: %v", err)
	}
	const literal = "--install --force"
	var hits []string
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		// 只统计字符串字面量：注释里解释命令是合法的，编译进二进制的才算实现。
		file, err := parser.ParseFile(token.NewFileSet(), f, nil, 0)
		if err != nil {
			t.Fatalf("解析 %s 失败: %v", f, err)
		}
		ast.Inspect(file, func(n ast.Node) bool {
			lit, ok := n.(*ast.BasicLit)
			if !ok || lit.Kind != token.STRING {
				return true
			}
			if strings.Contains(lit.Value, literal) {
				hits = append(hits, f)
			}
			return true
		})
	}
	if len(hits) != 1 || hits[0] != "acli_package.go" {
		t.Fatalf("安装命令字面量应只在 acli_package.go 的渲染器里出现一次，实际 %v", hits)
	}
}

func TestAcliSyncErrorCode(t *testing.T) {
	cause := errors.New("boom")
	wrapped := newAcliSyncError(logcontract.ErrInstallChecksum, "verify", false, "落盘校验不符", cause)

	code, detail, retryable := acliSyncErrorCode(wrapped, logcontract.ErrInstallUpload)
	if code != logcontract.ErrInstallChecksum {
		t.Fatalf("code=%s, want %s", code, logcontract.ErrInstallChecksum)
	}
	if !strings.Contains(detail, "落盘校验不符") || !strings.Contains(detail, "boom") {
		t.Fatalf("detail 必须同时包含说明与根因: %s", detail)
	}
	if retryable {
		t.Fatal("retryable 应取自结构化错误本身（false）")
	}

	// 裸错误走 fallback，且必须默认可重试——否则前端连兜底按钮都没有。
	code, detail, retryable = acliSyncErrorCode(cause, logcontract.ErrInstallUpload)
	if code != logcontract.ErrInstallUpload || !retryable || detail != "boom" {
		t.Fatalf("fallback 行为不符: code=%s retryable=%v detail=%s", code, retryable, detail)
	}
}

func TestAcliPackageCache(t *testing.T) {
	cache := newAcliPackageCache()
	pkg := testAcliPackage()

	if got := cache.get("missing"); got != nil {
		t.Fatal("未命中应返回 nil")
	}

	cache.put("case@node", pkg)
	if got := cache.get("case@node"); got != pkg {
		t.Fatal("命中后应返回同一对象")
	}

	// 过期必须失效：官方 latest 可能已换包，长期缓存会让重试装回旧版本。
	cache.items["case@node"] = acliPackageCacheEntry{pkg: pkg, cachedAt: time.Now().Add(-acliPackageCacheTTL - time.Minute)}
	if got := cache.get("case@node"); got != nil {
		t.Fatal("过期条目应被淘汰")
	}

	cache.put("case@node", pkg)
	cache.drop("case@node")
	if got := cache.get("case@node"); got != nil {
		t.Fatal("drop 后不应命中")
	}

	// 空键与空包不得污染缓存。
	cache.put("", pkg)
	cache.put("k", nil)
	if got := cache.get(""); got != nil {
		t.Fatal("空键不应存缓存")
	}
}

func TestAcquireAcliTransfer(t *testing.T) {
	release, ok := acquireAcliTransfer("case@1.1.1.1", "trace-first")
	if !ok {
		t.Fatal("首次抢占应成功")
	}

	// 同一会话重复抢占必须被拒：并发写同一 destPath 会互相覆盖。
	if _, second := acquireAcliTransfer("case@1.1.1.1", "trace-second"); second {
		t.Fatal("并发抢占应被拒绝")
	}

	// 不同会话互不影响。
	releaseOther, okOther := acquireAcliTransfer("case@2.2.2.2", "trace-other")
	if !okOther {
		t.Fatal("不同会话应可并行")
	}
	releaseOther()

	release()
	_, again := acquireAcliTransfer("case@1.1.1.1", "trace-again")
	if !again {
		t.Fatal("释放后应可再次抢占")
	}
}

func TestAcliTransferBusyFacts(t *testing.T) {
	key := "Q2026122500188@172.26.75.200"
	release, ok := acquireAcliTransfer(key, "trace-active")
	if !ok {
		t.Fatal("首次抢占应成功")
	}
	defer release()

	setAcliTransferStage(key, "trace-active", "uploading")
	setAcliTransferIntegrity(key, "trace-active", "sha256")
	active, found := snapshotAcliTransfer(key)
	if !found || active.stage != "uploading" || active.integrityState != "sha256" || active.traceID != "trace-active" {
		t.Fatalf("在途快照应如实反映阶段与校验强度: %+v", active)
	}
	if msg := acliBusyMessage(active); !strings.Contains(msg, "上传安装包") || !strings.Contains(msg, "trace-active") {
		t.Fatalf("拒绝文案应携带真实在途阶段与调用链: %s", msg)
	}

	// 阶段二收敛插件时同样持有单飞锁，文案必须说"收敛集群插件"而非"上传中"。
	setAcliTransferStage(key, "trace-active", "plugins")
	active, _ = snapshotAcliTransfer(key)
	if msg := acliBusyMessage(active); !strings.Contains(msg, "收敛集群插件") {
		t.Fatalf("阶段二拒绝文案应指向插件收敛: %s", msg)
	}

	// 对抗性审查：非占用者的迟到状态更新不得污染在途流程。
	setAcliTransferStage(key, "trace-stale", "uploading")
	setAcliTransferIntegrity(key, "trace-stale", "")
	active, _ = snapshotAcliTransfer(key)
	if active.stage != "plugins" || active.integrityState != "sha256" {
		t.Fatalf("非占用者不得改写单飞状态: %+v", active)
	}
}

func TestAcliOutputForLog(t *testing.T) {
	outcome := acliInstallOutcome{
		Command:  "acli --install --force",
		ExitCode: 2,
		Stdout:   strings.Repeat("progress\n", 100),
		Stderr:   "fatal: cannot distribute",
	}
	preview, stdoutBytes, stderrBytes := acliOutputForLog(outcome)
	if stdoutBytes != len(outcome.Stdout) || stderrBytes != len(outcome.Stderr) {
		t.Fatalf("字节数统计错误: %d/%d", stdoutBytes, stderrBytes)
	}
	if !strings.Contains(preview, "[stderr]") {
		t.Fatalf("预览必须显式标注 stderr 段落: %s", preview)
	}
	if !strings.Contains(preview, "fatal: cannot distribute") {
		t.Fatalf("预览必须保留 stderr 结论: %s", preview)
	}
}

func TestAcliProgressReader(t *testing.T) {
	data := make([]byte, acliUploadProgressStep*2+10)
	var fired []int64
	reader := newAcliProgressReader(data, acliUploadProgressStep, func(sent, total int64) {
		if total != int64(len(data)) {
			t.Fatalf("total=%d, want %d", total, len(data))
		}
		fired = append(fired, sent)
	})
	buf := make([]byte, 32*1024)
	total := 0
	for {
		n, err := reader.Read(buf)
		total += n
		if err != nil {
			break
		}
	}
	if total != len(data) {
		t.Fatalf("读取字节数=%d, want %d", total, len(data))
	}
	// 三步跨过两个上报点；末段不足一步不触发（由最终结果消息兜底）。
	if len(fired) != 2 {
		t.Fatalf("进度回调次数=%d, want 2 (%v)", len(fired), fired)
	}
	for i := 1; i < len(fired); i++ {
		if fired[i] <= fired[i-1] {
			t.Fatalf("进度必须单调递增: %v", fired)
		}
	}
}

func TestPkgFactsNilSafe(t *testing.T) {
	if pkgSize(nil) != 0 || pkgSHA(nil) != "" || pkgMD(nil) != "" {
		t.Fatal("nil 包必须返回零值，避免 install-only 复用路径 panic")
	}
	pkg := testAcliPackage()
	if pkgSize(pkg) != pkg.Size || pkgSHA(pkg) != pkg.SHA256 || pkgMD(pkg) != pkg.MD5 {
		t.Fatal("非 nil 包应返回真实事实")
	}
}

func TestInstallDegradedFlags(t *testing.T) {
	cases := []struct {
		name       string
		diskProbed bool
		missing    []string
		want       bool
	}{
		{"完全成功", true, nil, false},
		{"磁盘未验证", false, nil, true},
		{"插件未落盘", true, []string{"192.168.0.11"}, true},
		{"两者同时", false, []string{"192.168.0.11"}, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			// 降级不是失败：工具确实装上了，但节点事实不完整，
			// 回执必须显式标出来，前端才能把它和"成功"分开呈现。
			if got := installDegraded(tc.diskProbed, tc.missing); got != tc.want {
				t.Fatalf("installDegraded(%v, %v)=%v want %v", tc.diskProbed, tc.missing, got, tc.want)
			}
		})
	}
}

// TestInstallerReportedPluginFailure 钉住「安装器 exit 0 但插件其实没装好」的识别。
//
// 事实来源：Q2026120101311 现场 acli.log 同时出现
// `remove old plugin dir error: unlinkat ... directory not empty`
// 与 `failed to install log_collect: 安装插件脚本失败！`，而安装器退出码为 0。
// 只看退出码会把这次安装记成成功，随后的 create 才撞 LC-INSTALL-010。
func TestInstallerReportedPluginFailure(t *testing.T) {
	cases := []struct {
		name   string
		stdout string
		stderr string
		want   bool
	}{
		{
			name:   "现场事故输出",
			stdout: "开始安装...\n正在清理插件目录残留...\nfailed to install log_collect: 安装插件脚本失败！\n集群分发安装成功！",
			want:   true,
		},
		{
			name:   "unlinkat 清理失败",
			stdout: "remove old plugin dir error: unlinkat /sf/.../vs_script: directory not empty",
			want:   true,
		},
		{
			name:   "built_in_plugin 汇总失败",
			stdout: "some built-in plugin operations failed; skipping LastUpdate to allow retry on next invocation",
			want:   true,
		},
		{
			name:   "初始化失败",
			stderr: "Failed to initialization built-in plugins, error: some built-in plugin operations failed",
			want:   true,
		},
		{
			name:   "正常安装不得误判",
			stdout: "插件目录清理完成...\n复制文件成功...当前主机安装成功！\n集群分发安装成功！",
			want:   false,
		},
		{
			name:   "空输出不得误判",
			stdout: "",
			want:   false,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			outcome := acliInstallOutcome{Stdout: tc.stdout, Stderr: tc.stderr, ExitCode: 0}
			marker, got := installerReportedPluginFailure(outcome)
			if got != tc.want {
				t.Fatalf("installerReportedPluginFailure()=%v want %v (marker=%q)", got, tc.want, marker)
			}
			// 命中时必须给出命中的特征串，否则日志里只剩一个布尔值，
			// 事后仍要重新读完整输出才知道是哪一条。
			if got && strings.TrimSpace(marker) == "" {
				t.Fatal("命中失败特征时必须回传具体 marker")
			}
		})
	}
}

// TestPluginRepairDecision 钉住「是否自动重装一次」的判据。
//
// 第一性原理：只对「本次安装把插件打坏了」做自动修复。
// 装前就缺、探测不可用、已修复过一次，三种情况都不自动执行——
// 自动化一旦在这些条件下乱跑，就会在真实故障现场做无意义的集群级写操作。
func TestPluginRepairDecision(t *testing.T) {
	ok := []nodePluginState{{IP: "10.0.0.1", Present: true}}
	broken := []nodePluginState{{IP: "10.0.0.1", Present: false, Missing: []string{logCollectPluginBinary}}}
	otherBroken := []nodePluginState{{IP: "10.0.0.2", Present: false, Missing: []string{logCollectPluginBinary}}}

	cases := []struct {
		name          string
		attempted     bool
		before, after []nodePluginState
		want          bool
	}{
		{"装前正常装后缺失→自动重装", false, ok, broken, true},
		{"装前正常装后正常→不重装", false, ok, ok, false},
		{"装前就缺→不自动重装（归因不清）", false, broken, broken, false},
		{"装后出现新的缺失节点→自动重装", false, ok, otherBroken, true},
		{"已重装过一次→不再重装", true, ok, broken, false},
		{"探测不可用(装后为空)→不自动重装", false, ok, nil, false},
		{"探测不可用(装前为空)→不自动重装", false, nil, broken, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := pluginRepairDecision(tc.attempted, tc.before, tc.after); got != tc.want {
				t.Fatalf("pluginRepairDecision(%v, %+v, %+v)=%v want %v",
					tc.attempted, tc.before, tc.after, got, tc.want)
			}
		})
	}
}

// ── 官方源 HTTP 链路：默认直连与 502 定责 ───────────────────────────────────
//
// 现场 A/B 事实：默认 curl（继承 HTTP_PROXY）拿到 502、remote=127.0.0.1、
// 耗时 8.2s；--noproxy '*' 直连拿到 206、remote=14.17.59.69。
// 下面把这两条事实钉成不可 regress 的判定，避免再把客户机代理故障写成平台侧故障。

func TestAcliUseEnvProxy(t *testing.T) {
	cases := map[string]bool{
		"": false, "0": false, "false": false, "off": false, "  ": false,
		"1": true, "true": true, "TRUE": true, " yes ": true, "on": true, "On": true,
	}
	for value, want := range cases {
		t.Setenv(acliUseEnvProxyEnv, value)
		if got := acliUseEnvProxy(); got != want {
			t.Fatalf("%s=%q → %v，期望 %v", acliUseEnvProxyEnv, value, got, want)
		}
	}
}

func TestNewAcliHTTPClientProxyPolicy(t *testing.T) {
	// 环境里有代理变量时，默认仍必须完全不装 Proxy 函数；
	// 只看「有没有设置 NO_PROXY」是不够的，那是运行期猜测而非结构性保证。
	t.Setenv("HTTP_PROXY", "http://127.0.0.1:7890")
	t.Setenv("NO_PROXY", "")
	t.Setenv(acliUseEnvProxyEnv, "")
	client, direct := newAcliHTTPClient(time.Second)
	defer direct.CloseIdleConnections()
	if direct.Proxy != nil {
		t.Fatal("默认必须禁用环境代理，否则本机代理的 502 会被误记到下载源")
	}
	if client.Timeout != time.Second {
		t.Fatalf("下载预算被改动：%v", client.Timeout)
	}

	t.Setenv(acliUseEnvProxyEnv, "1")
	_, proxied := newAcliHTTPClient(time.Second)
	defer proxied.CloseIdleConnections()
	if proxied.Proxy == nil {
		t.Fatal("显式开启 HCI_BRIDGE_ACLI_USE_ENV_PROXY 后应恢复环境代理")
	}
}

func TestClassifyAcliBadStatus(t *testing.T) {
	cases := []struct {
		name  string
		facts acliHTTPFacts
		want  string
	}{
		{"确认到达源站", acliHTTPFacts{ProxyMode: "direct", StatusCode: 502, TargetHost: "acli.sangfor.com.cn", RemoteIP: "14.17.59.69", ResponseHeaders: map[string]string{"Server": "uvicorn"}}, logcontract.ErrInstallBadStatus},
		{"显式启用环境代理", acliHTTPFacts{ProxyMode: "env", StatusCode: 502, TargetHost: "acli.sangfor.com.cn", RemoteIP: "14.17.59.69", ResponseHeaders: map[string]string{}}, logcontract.ErrInstallProxyBadStatus},
		{"响应头暴露代理", acliHTTPFacts{ProxyMode: "direct", StatusCode: 502, TargetHost: "acli.sangfor.com.cn", RemoteIP: "14.17.59.69", ResponseHeaders: map[string]string{"Proxy-Connection": "keep-alive"}}, logcontract.ErrInstallProxyBadStatus},
		{"公网域名连到 IPv4 回环", acliHTTPFacts{ProxyMode: "direct", StatusCode: 502, TargetHost: "acli.sangfor.com.cn", RemoteIP: "127.0.0.1", ResponseHeaders: map[string]string{}}, logcontract.ErrInstallProxyBadStatus},
		{"公网域名连到 IPv6 回环", acliHTTPFacts{ProxyMode: "direct", StatusCode: 502, TargetHost: "acli.sangfor.com.cn", RemoteIP: "::1", ResponseHeaders: map[string]string{}}, logcontract.ErrInstallProxyBadStatus},
		{"remote_ip 缺失不误判", acliHTTPFacts{ProxyMode: "direct", StatusCode: 502, TargetHost: "acli.sangfor.com.cn", ResponseHeaders: map[string]string{}}, logcontract.ErrInstallBadStatus},
		{"显式配置 127.0.0.1 本地源不误判", acliHTTPFacts{ProxyMode: "direct", StatusCode: 502, TargetHost: "127.0.0.1", RemoteIP: "127.0.0.1", ResponseHeaders: map[string]string{}}, logcontract.ErrInstallBadStatus},
		{"显式配置 localhost 本地源不误判", acliHTTPFacts{ProxyMode: "direct", StatusCode: 502, TargetHost: "localhost", RemoteIP: "127.0.0.1", ResponseHeaders: map[string]string{}}, logcontract.ErrInstallBadStatus},
		{"显式配置 IPv6 本地源不误判", acliHTTPFacts{ProxyMode: "direct", StatusCode: 502, TargetHost: "::1", RemoteIP: "::1", ResponseHeaders: map[string]string{}}, logcontract.ErrInstallBadStatus},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := classifyAcliBadStatus(tc.facts); got != tc.want {
				t.Fatalf("classifyAcliBadStatus(%+v)=%s，期望 %s", tc.facts, got, tc.want)
			}
		})
	}
}

// newAcliBadStatusServer 复刻现场代理响应：502、Proxy-Connection、零长度 body。
func newAcliBadStatusServer(t *testing.T) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Server", "clash")
		w.Header().Set("Proxy-Connection", "keep-alive")
		w.Header().Set("Content-Length", "0")
		w.WriteHeader(http.StatusBadGateway)
	}))
}

func TestDoAcliHTTPFacts(t *testing.T) {
	server := newAcliBadStatusServer(t)
	defer server.Close()
	req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, server.URL, nil)
	if err != nil {
		t.Fatalf("构造请求失败: %v", err)
	}
	client, transport := newAcliHTTPClient(5 * time.Second)
	defer transport.CloseIdleConnections()
	resp, facts, err := doAcliHTTP(client, req, acliProxyMode())
	if err != nil {
		t.Fatalf("doAcliHTTP 失败: %v", err)
	}
	defer resp.Body.Close()
	if facts.StatusCode != http.StatusBadGateway || facts.ProxyMode != "direct" {
		t.Fatalf("状态与代理模式不符: %+v", facts)
	}
	if facts.RemoteIP != "127.0.0.1" {
		t.Fatalf("remote_ip 必须记录这一跳实际连到的地址，实际 %q", facts.RemoteIP)
	}
	if facts.TargetHost != "127.0.0.1" {
		t.Fatalf("target_host 必须记录请求目标，实际 %q", facts.TargetHost)
	}
	if facts.ResponseHeaders["Proxy-Connection"] != "keep-alive" || facts.ResponseHeaders["Server"] != "clash" {
		t.Fatalf("响应头白名单字段缺失: %+v", facts.ResponseHeaders)
	}
	if facts.DurationMS < 0 {
		t.Fatalf("duration_ms 不应为负: %d", facts.DurationMS)
	}
	// 本地桩的目标本来就是回环地址，此处命中 012 只能靠 Proxy-Connection，
	// 而不是「连到本机」——显式配置本地源时不应被误判成客户机代理故障。
	if got := classifyAcliBadStatus(facts); got != logcontract.ErrInstallProxyBadStatus {
		t.Fatalf("本机代理 502 应归 %s，实际 %s", logcontract.ErrInstallProxyBadStatus, got)
	}
}

func TestDownloadAcliPackageBadStatusFacts(t *testing.T) {
	server := newAcliBadStatusServer(t)
	defer server.Close()
	pkg, err := downloadAcliPackage(context.Background(), server.URL, "acli-installer_x86_64.acli", "")
	if pkg != nil || err == nil {
		t.Fatal("502 必须判失败且不产生安装包")
	}
	code, detail, retryable := acliSyncErrorCode(err, logcontract.ErrInstallDownload)
	if code != logcontract.ErrInstallProxyBadStatus {
		t.Fatalf("本机代理 502 应归 %s，实际 %s", logcontract.ErrInstallProxyBadStatus, code)
	}
	if strings.Contains(detail, "下载源返回") || !strings.Contains(detail, "本机代理") {
		t.Fatalf("文案仍把本机代理故障定责给下载源: %q", detail)
	}
	if !retryable {
		t.Fatal("配置修复后应允许重试")
	}
	extra := acliFactsExtra(err, map[string]any{"attempt": 1, "download_url": server.URL})
	if extra["attempt"] != 1 || extra["download_url"] != server.URL {
		t.Fatal("已有结构化字段不得被链路事实覆盖")
	}
	for _, key := range []string{"status_code", "proxy_mode", "target_host", "remote_ip", "response_headers", "duration_ms"} {
		if _, ok := extra[key]; !ok {
			t.Fatalf("download_failed.extra 缺少 %s：%v", key, extra)
		}
	}
	if extra["status_code"] != http.StatusBadGateway {
		t.Fatalf("status_code 不正确: %v", extra["status_code"])
	}
	if got := acliFactsExtra(errors.New("普通错误"), map[string]any{"attempt": 2}); len(got) != 1 {
		t.Fatalf("无链路事实的错误不得污染 extra: %v", got)
	}
}

func TestProbeAcliLatestBadStatusUsesSameAttribution(t *testing.T) {
	server := newAcliBadStatusServer(t)
	defer server.Close()
	_, _, _, downloadURL, err := probeAcliLatest(context.Background(), "x86_64", server.URL)
	if err == nil || downloadURL != server.URL {
		t.Fatalf("探测失败必须回传错误与实际 URL: err=%v url=%q", err, downloadURL)
	}
	var syncErr *acliSyncError
	if !errors.As(err, &syncErr) {
		t.Fatalf("探测错误必须保留链路事实: %v", err)
	}
	if syncErr.Code != logcontract.ErrInstallProxyBadStatus {
		t.Fatalf("探测与下载定责不一致: %s", syncErr.Code)
	}
	if strings.Contains(errString(err), "下载源返回") {
		t.Fatalf("探测文案仍误定责: %q", errString(err))
	}
	if acliSyncErrorFacts(err)["status_code"] != http.StatusBadGateway {
		t.Fatalf("探测事实未带 status_code: %v", acliSyncErrorFacts(err))
	}
}

func TestProbeAcliLatestSuccess(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Range") != "bytes=0-0" {
			t.Errorf("探测必须只读 1 字节，实际 Range=%q", r.Header.Get("Range"))
		}
		w.Header().Set("Content-Disposition", `attachment; filename="acli-installer_x86_64_2026-05-20_17-33-24.acli"`)
		w.WriteHeader(http.StatusPartialContent)
	}))
	defer server.Close()
	filename, _, _, url, err := probeAcliLatest(context.Background(), "x86_64", server.URL)
	if err != nil || filename == "" || url != server.URL {
		t.Fatalf("206 探测应返回包名且无错误: filename=%q url=%q err=%v", filename, url, err)
	}
}
