package logcollect

import (
	"encoding/base64"
	"strings"
	"testing"

	"terminal_bridge/internal/shared/logcontract"
	"terminal_bridge/internal/shared/models"
	"terminal_bridge/internal/shared/remote"
)

// 混部集群的核心要求：同一个 code 的两份二进制，各自到对的架构上。
func TestPickScriptVariantByNodeArch(t *testing.T) {
	variants := []scriptVariant{
		{Arch: scriptArchX86, Content: []byte("x86-binary"), Binary: true},
		{Arch: scriptArchARM, Content: []byte("arm-binary"), Binary: true},
	}
	for _, node := range []string{scriptArchX86, scriptArchARM} {
		got, err := pickScriptVariant(variants, node)
		if err != nil {
			t.Fatalf("节点 %s 应能选到变体，实际报错：%v", node, err)
		}
		if got.Arch != node {
			t.Fatalf("节点 %s 选到了 %s 的变体", node, got.Arch)
		}
	}
}

// 缺该架构时必须报错，绝不能退回另一份：错架构的 ELF 在节点上只会 exec format error。
func TestPickScriptVariantRefusesArchFallback(t *testing.T) {
	variants := []scriptVariant{{Arch: scriptArchX86, Content: []byte("x86"), Binary: true}}
	got, err := pickScriptVariant(variants, scriptArchARM)
	if err == nil {
		t.Fatalf("只有 x86_64 变体时不应给 aarch64 节点选中任何一份，实际选中 %s", got.Arch)
	}
	if !strings.Contains(err.Error(), scriptArchARM) {
		t.Fatalf("错误信息要指明缺哪个架构，实际：%v", err)
	}
}

// any 变体是架构无关的文本脚本（现状绝大多数），必须继续可用。
func TestPickScriptVariantFallsBackToAny(t *testing.T) {
	variants := []scriptVariant{{Arch: scriptArchAny, Content: []byte("echo hi")}}
	got, err := pickScriptVariant(variants, scriptArchARM)
	if err != nil {
		t.Fatalf("any 变体应可用，实际报错：%v", err)
	}
	if got.Arch != scriptArchAny {
		t.Fatalf("应选中 any 变体，实际 %s", got.Arch)
	}
}

// 精确匹配优先于 any：同名脚本同时有通用版和架构专版时，专版才是本意。
func TestPickScriptVariantPrefersExactMatchOverAny(t *testing.T) {
	variants := []scriptVariant{
		{Arch: scriptArchAny, Content: []byte("generic")},
		{Arch: scriptArchARM, Content: []byte("arm")},
	}
	got, err := pickScriptVariant(variants, scriptArchARM)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got.Arch != scriptArchARM {
		t.Fatalf("有精确变体时应选 aarch64，实际 %s", got.Arch)
	}
}

// 架构探测的输出解析：只认带前缀的行，值是 uname 原文。
func TestScriptResolveArchParsesProbeOutput(t *testing.T) {
	cases := map[string]string{
		"SCRIPT_ARCH=x86_64\n":            scriptArchX86,
		"banner\nSCRIPT_ARCH=aarch64\r\n": scriptArchARM,
		"SCRIPT_ARCH=arm64\n":             scriptArchARM,
		"SCRIPT_ARCH= x86_64 \n":          scriptArchX86,
		"noise\n":                         "",
		"SCRIPT_ARCH=\n":                  "",
	}
	for output, want := range cases {
		arch, ok := scriptResolveArch(output)
		if want == "" {
			if ok {
				t.Fatalf("输出 %q 不应解析出架构，实际 %q", output, arch)
			}
			continue
		}
		if !ok || arch != want {
			t.Fatalf("输出 %q 应解析为 %q，实际 %q ok=%v", output, want, arch, ok)
		}
	}
}

func TestScriptResolveArchRejectsUnknownArch(t *testing.T) {
	arch, ok := scriptResolveArch("SCRIPT_ARCH=mips64\n")
	if ok {
		t.Fatalf("mips64 必须判为不支持，实际 %q", arch)
	}
	if raw := scriptArchRawValue("SCRIPT_ARCH=mips64\n"); raw != "mips64" {
		t.Fatalf("拒绝文案要能回显原值，实际 %q", raw)
	}
}

// 二进制走 base64 解码，且必须自带摘要；摘要不符要拒绝（载荷经前端透传，不可信）。
func TestParseScriptFilesAcceptsBinaryVariants(t *testing.T) {
	payload := []byte{0x7f, 'E', 'L', 'F', 0x00, 0x01, 0xff}
	msg := models.InMessage{ScriptFiles: []models.ScriptFile{{
		Code: "vs_script/collector",
		Variants: []models.ScriptFileVariant{
			{Arch: scriptArchX86, ContentB64: base64.StdEncoding.EncodeToString(payload),
				SHA256: remote.Sha256Hex(payload), Binary: true},
			{Arch: scriptArchARM, Content: "#!/bin/sh\necho arm\n", SHA256: remote.Sha256Hex([]byte("#!/bin/sh\necho arm\n"))},
		},
	}}}
	files, rejection := parseScriptFiles(msg)
	if rejection != nil {
		t.Fatalf("不应拒绝：%s", rejection.Message)
	}
	if len(files) != 1 || len(files[0].Variants) != 2 {
		t.Fatalf("应变体化解析出 2 个变体，实际 %d", len(files[0].Variants))
	}
	x86, err := pickScriptVariant(files[0].Variants, scriptArchX86)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !x86.Binary || string(x86.Content) != string(payload) {
		t.Fatalf("二进制变体解码后内容不一致：binary=%v len=%d", x86.Binary, len(x86.Content))
	}
}

func TestParseScriptFilesRejectsDigestMismatch(t *testing.T) {
	msg := models.InMessage{ScriptFiles: []models.ScriptFile{{
		Code: "x.bin",
		Variants: []models.ScriptFileVariant{{
			Arch: scriptArchX86, ContentB64: base64.StdEncoding.EncodeToString([]byte{0x7f, 'E', 'L', 'F'}),
			SHA256: "deadbeef", Binary: true,
		}},
	}}}
	_, rejection := parseScriptFiles(msg)
	if rejection == nil || rejection.ErrType != "script_digest_mismatch" {
		t.Fatalf("摘要不符必须拒绝，实际 %+v", rejection)
	}
}

// 二进制写入规格必须同时带 SHA256 与 MD5：远端缺 sha256sum 时会降级到 md5sum，
// 期望 MD5 为空会把"节点缺工具"误判成"内容被改坏"。
func TestScriptBinaryWriteSpecCarriesBothDigests(t *testing.T) {
	data := []byte{0x7f, 'E', 'L', 'F', 0x02}
	spec := scriptBinaryWriteSpec("/sf/script/x", "/sf/script/x.tmp", data)
	if spec.SHA256 != remote.Sha256Hex(data) {
		t.Fatalf("SHA256 不符：%s", spec.SHA256)
	}
	if spec.MD5 == "" {
		t.Fatal("MD5 不能为空：远端无 sha256sum 时会拿空基线比对，必然误判 digest_mismatch")
	}
	if spec.Size != int64(len(data)) || spec.Mode != "0755" {
		t.Fatalf("规格不符：size=%d mode=%s", spec.Size, spec.Mode)
	}
	if !strings.Contains(remote.BuildWriteCommand(spec), "cat > ") {
		t.Fatal("二进制必须走 cat > tmp 的 stdin 通道，不能走 printf argv 通道")
	}
}

// 单变体载荷（旧平台/纯文本）必须继续可用，不能因为引入了 variants 就拒收。
func TestParseScriptFilesKeepsLegacySingleVariant(t *testing.T) {
	content := "#!/bin/sh\necho legacy\n"
	msg := models.InMessage{ScriptFiles: []models.ScriptFile{{
		Code: "legacy.sh", Content: content, SHA256: remote.Sha256Hex([]byte(content)),
	}}}
	files, rejection := parseScriptFiles(msg)
	if rejection != nil {
		t.Fatalf("旧单变体载荷不应被拒：%s", rejection.Message)
	}
	if len(files) != 1 || len(files[0].Variants) != 1 {
		t.Fatalf("应归一成 1 个变体，实际 %d", len(files[0].Variants))
	}
	if files[0].Variants[0].Arch != scriptArchAny {
		t.Fatalf("未声明架构的单变体应归一成 any，实际 %s", files[0].Variants[0].Arch)
	}
	if scriptNeedsArchProbe(files) {
		t.Fatal("纯 any 单变体不应触发架构探测（否则每个任务都多一条命令）")
	}
}

// 预检：写任何文件之前就要发现「某台节点没有对应变体」。
func TestValidateScriptVariantsDetectsMissingArchBeforeWrite(t *testing.T) {
	files := []scriptFile{{
		Code:     "collector",
		Variants: []scriptVariant{{Arch: scriptArchX86, Content: []byte("x86"), Binary: true}},
	}}
	nodeArchs := map[string]string{"10.0.0.1": scriptArchX86, "10.0.0.2": scriptArchARM}
	rejection := validateScriptVariants(files, []string{"10.0.0.1", "10.0.0.2"}, nodeArchs)
	if rejection == nil || rejection.ErrType != "script_arch_missing" {
		t.Fatalf("应识别出 10.0.0.2 缺 aarch64 变体，实际 %+v", rejection)
	}
	if !strings.Contains(rejection.Message, "10.0.0.2") {
		t.Fatalf("拒绝文案要点名具体节点，实际：%s", rejection.Message)
	}
	if code := logcontract.ValidationErrorCode(rejection.ErrType); code != logcontract.ErrScriptArchMissing {
		t.Fatalf("应映射到 LC-SCRIPT-006，实际 %s", code)
	}
}

// 还原证据必须能回答「这台节点当时收到哪个架构的变体」：
// 还原只按路径操作，架构信息只能靠任务状态带过去，混部集群事后无从分辨。
func TestScriptArchMapCarriesWrittenVariant(t *testing.T) {
	hosts := []spcHostState{
		{
			IP: "10.0.0.1",
			Slots: []spcHostSlotState{
				{Slot: "collector", Arch: scriptArchX86, Written: true},
				{Slot: "helper.sh", Arch: scriptArchAny, Written: true},
				{Slot: "failed.bin", Arch: scriptArchARM, Written: false},
			},
		},
		// 单槽位通道：架构在主机级字段上。
		{IP: "10.0.0.2", Path: scriptDeployDir + "/collector", Arch: scriptArchARM, Written: true},
	}
	archs := scriptArchMap(hosts)
	if got := archs["10.0.0.1"]["collector"]; got != scriptArchX86 {
		t.Fatalf("多槽位架构未记录：%q", got)
	}
	if _, ok := archs["10.0.0.1"]["failed.bin"]; ok {
		t.Fatal("未写入的槽位不应出现在还原证据里")
	}
	if got := archs["10.0.0.2"]["collector"]; got != scriptArchARM {
		t.Fatalf("单槽位架构应从主机级字段回填，实际 %q", got)
	}
}

// 8MiB 边界：文本与二进制同口径，精确边界通过、+1 拒绝。
func TestValidateScriptContentAndBinaryBoundary8MiB(t *testing.T) {
	if logCollectScriptMaxBytes != 8<<20 {
		t.Fatalf("脚本上限应为 8MiB，实际 %d", logCollectScriptMaxBytes)
	}
	text := "x" + strings.Repeat("a", logCollectScriptMaxBytes-1)
	if err := validateScriptContent(text); err != nil {
		t.Fatalf("恰好 8MiB 文本应通过：%v", err)
	}
	if err := validateScriptContent(text + "a"); err == nil {
		t.Fatal("8MiB+1 文本必须拒绝")
	}
	binary := append([]byte{0x7f, 'E', 'L', 'F'}, make([]byte, logCollectScriptMaxBytes-4)...)
	if err := validateScriptBinary(binary); err != nil {
		t.Fatalf("恰好 8MiB 二进制应通过：%v", err)
	}
	if err := validateScriptBinary(append(binary, 0)); err == nil {
		t.Fatal("8MiB+1 二进制必须拒绝")
	}
}

// 8MiB 文本脚本走 stdin 单命令，而不是拆成数百条 argv 分块命令。
func TestScriptWriteUsesStdinSingleCommandForLargeText(t *testing.T) {
	content := "#!/bin/sh\n" + strings.Repeat("echo a\n", 1<<20)
	if len(content) < 6<<20 {
		t.Fatalf("测试样本应大于 6MiB，实际 %d", len(content))
	}
	command := buildScriptBinaryWriteCommand("/sf/script/x.sh", "/sf/script/x.sh.tmp", []byte(content))
	if !strings.Contains(command, "cat > ") {
		t.Fatal("文本脚本必须走 cat > tmp 的 stdin 通道")
	}
	if strings.Contains(command, "printf '%s' ") {
		t.Fatal("文本脚本不得再走 argv printf 分块")
	}
}
