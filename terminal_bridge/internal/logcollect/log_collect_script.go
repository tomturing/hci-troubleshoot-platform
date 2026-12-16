package logcollect

// 收集脚本覆写：把平台「收集脚本」库的最新版本写到每台目标节点的 script/ 目录，
// 任务终态再还原成插件原件。
//
// 第一性原理与 spc 完全相同：脚本由每台节点的 acli 插件在采集时现场读取
// （插件按工作目录下的脚本子目录拼路径），
// 只写发起节点会让其余节点继续跑旧脚本，而且不会有任何报错。
//
// 与 spc 的三处差异（这是独立文件而不是复用 slot 抽象的原因）：
//  1. 目录不同：script/ 与 spc/ 并列，绝不互相覆盖；
//  2. 文件名不同：spc 是 <slot>.json，脚本是平台给的带扩展名文件名（code）；
//  3. 体积不同：脚本最大 4MB，超过 argv 单参数 128KB 上限，必须分块追加写入。
//
// 双架构（2026-12 新增）：同一个 code 可能带 x86_64 与 aarch64 两份二进制。
// 节点上 `script/<code>` 只有一个路径，因此**每台节点只能收到一份**，
// 选哪份必须由该节点的 `uname -m` 决定——这是本次唯一可信的架构事实来源。

import (
	"crypto/md5"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"path"
	"regexp"
	"strings"
	"unicode/utf8"

	"terminal_bridge/internal/acli"
	"terminal_bridge/internal/shared/models"
	"terminal_bridge/internal/shared/remote"
)

const (
	// logCollectScriptMaxBytes 与服务端上限同口径。
	logCollectScriptMaxBytes = 4 << 20
	// logCollectScriptChunkBytes 是单次 argv 追加的**原文**字节上限。
	// MAX_ARG_STRLEN 是 128KB；单引号转义最坏膨胀 4 倍（' → '\''），
	// 16KB × 4 = 64KB，加上命令外壳仍安全。不要凭"一般脚本没有单引号"调大。
	logCollectScriptChunkBytes = 16 << 10

	// 架构常量必须与平台 `ARCH_*` 完全一致（x86_64 / aarch64 / any）。
	scriptArchAny   = "any"
	scriptArchX86   = "x86_64"
	scriptArchARM   = "aarch64"
	scriptArchLocal = ""
)

// scriptDeployDir 与 SpcDeployDir 位于同一插件目录树，由后者派生。
// 为什么不重复写字面量：路径只应在 spc 常量处出现一次，否则两处漂移会导致
// 「清单写进去了、脚本写到另一个目录」这种极难定位的故障。
var scriptDeployDir = path.Dir(SpcDeployDir) + "/script"

// scriptCodeRe 与服务端 CODE_RE 同源：相对 script/ 的路径，最多三层。
//
// 为什么允许子目录：插件自带脚本不全在顶层（内置采集脚本在 vs_script/ 等子目录），
// 只认单层文件名等于"这些脚本永远无法被平台覆写"。
// 每段必须以字母/数字开头，天然排除绝对路径、空段（a//b）与 ".."；
// 尾随斜杠与路径越界另由 scriptFilePath 的 path.Clean 比对兜住。
var scriptCodeRe = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.-]*(?:/[A-Za-z0-9][A-Za-z0-9_.-]*){0,2}$`)

// scriptArchUnsupportedRe 用于把 acli 的 parseTargetArch 结果转成"是否可下发"。
// 单独包一层是为了让"架构不支持"在错误码层面可区分——它既不是写盘失败，
// 也不是节点不可达，处置方式是"补对应架构的变体"。

// scriptVariant 是归一化后的一份架构变体（正文已解码为字节）。
type scriptVariant struct {
	Arch        string
	Content     []byte
	SHA256      string
	Interpreter string
	Revision    int
	Binary      bool
}

// scriptFile 是归一化后的一份待写脚本（含全部架构变体）。
//
// 为什么把变体放在同一项里：一台节点只能有一份 `script/<code>`，
// 选变体发生在**写入前**、按该节点架构决定；拆成多项会让"同名两个文件"在
// 还原时冲突（同一路径两份备份）。
type scriptFile struct {
	Code        string
	Variant     scriptVariant
	Content     string
	SHA256      string
	Interpreter string
	Revision    int

	// 全部候选变体（含已解码二进制）；1 个元素时等同于仅该变体。
	Variants []scriptVariant
	// Binary 为真表示本次选中的变体是二进制（写入必须走 stdin，不能 printf）。
	Binary bool
}

// scriptFilePath 拼出目标文件路径；目录与相对路径都必须先过白名单。
//
// path.Clean 比对是第二道闸：即使正则将来被放宽，a//b、a/./b、a/b/ 这类
// 规范化后会改变路径语义的写法也会在这里被拒，而不是靠调用方自觉。
func scriptFilePath(dir, code string) (string, error) {
	if !strings.HasPrefix(dir, "/") || strings.Contains(dir, "..") {
		return "", fmt.Errorf("脚本目录非法：%s", dir)
	}
	if !scriptCodeRe.MatchString(code) {
		return "", fmt.Errorf("脚本相对路径非法：%s", code)
	}
	joined := dir + "/" + code
	if path.Clean(joined) != joined || !strings.HasPrefix(joined, dir+"/") {
		return "", fmt.Errorf("脚本相对路径越界：%s", code)
	}
	return joined, nil
}

// scriptBackupPath 备份必须按任务隔离：固定文件名会让两次任务互相覆盖。
func scriptBackupPath(path, taskID string) (string, error) {
	if !spcTaskIDRe.MatchString(strings.TrimSpace(taskID)) {
		return "", fmt.Errorf("任务 ID 非法，无法确定备份路径")
	}
	return path + ".platform." + taskID + ".bak", nil
}

// buildScriptDirProbe 输出固定目录的存在性检查：缺失即创建。
// acli 插件重装会清空整个插件目录（含 script），写前必须能把它重建出来。
func buildScriptDirProbe() string {
	q := remote.ShellQuote(scriptDeployDir)
	return fmt.Sprintf("[ -d %s ] || mkdir -p %s; [ -d %s ] && printf '%%s\\n' %s", q, q, q, q)
}

// buildScriptArchProbe 逐台探测节点架构。
//
// 只认 `uname -m`：这是 acli 下载选包用的同一事实源（parseTargetArch），
// 两处口径必须一致，否则"下载对了包、脚本却发错架构"会成为新的偶发故障。
// 输出带固定前缀，避免与同会话其它命令的回显混淆。
func buildScriptArchProbe() string {
	return "printf 'SCRIPT_ARCH=%s\\n' \"$(uname -m 2>/dev/null)\""
}

// scriptResolveArch 从探测输出里取架构，并归一成 x86_64 / aarch64。
//
// supported=false 表示节点上报了不认识的架构（如 mips、riscv）：此时**必须拒绝**
// 而不是猜一个——装错架构的可执行文件在节点上只会得到 exec format error，
// 与"文件损坏"难以区分，会把排障引到错误方向。
func scriptResolveArch(output string) (arch string, supported bool) {
	raw := scriptArchRawValue(output)
	if raw == "" {
		return "", false
	}
	return acli.NormalizeTargetArch(raw)
}

// scriptArchRawValue 取出节点上报的裸 uname 值（不做归一化）。
// 单独拆出来是为了让拒绝文案能回显原值：只说"架构不支持"而不给 mips/空，
// 用户无法判断是硬件真不支持，还是命令没取到值。
func scriptArchRawValue(output string) string {
	for _, line := range strings.Split(strings.ReplaceAll(output, "\r", ""), "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "SCRIPT_ARCH=") {
			continue
		}
		return strings.TrimSpace(strings.TrimPrefix(line, "SCRIPT_ARCH="))
	}
	return ""
}

// scriptResolveDir 只认固定路径：命中即成功，否则一律视为插件目录缺失。
func scriptResolveDir(output string) (string, string) {
	for _, line := range strings.Split(output, "\n") {
		dir := strings.TrimSpace(strings.ReplaceAll(line, "\r", ""))
		if dir == scriptDeployDir {
			return dir, ""
		}
	}
	return "", "script_dir_missing"
}

// buildScriptPrepareCommand 完成「目录重建 + 写前自愈 + 备份 + 备份保真校验」。
//
// 与 spc 的 prepare 逐字同构，只有回显标记换成 SCRIPT_ 前缀：
//   - 先恢复历史备份（原件）再备份，否则本次备份存的是上一次的平台内容；
//   - 本次任务的备份已存在时不再覆盖，重复下发不会把原件换成平台内容；
//   - 备份后 cmp 校验，保证还原源就是写入前的原件。
//
// 脚本与 spc 的关键差异：节点上可能原本没有这个文件（平台新增脚本）。
// 此时不能备份，也不能在还原时"什么都不做"——必须凭 created 标记把新建文件删掉，
// 否则节点会长期残留平台脚本。标记内容是目标路径，写前自愈可据此清理上次残留。
func buildScriptPrepareCommand(target, backup, marker string) string {
	dir := target
	if index := strings.LastIndex(target, "/"); index > 0 {
		dir = target[:index]
	}
	ensureDir := fmt.Sprintf("mkdir -p %s", remote.ShellQuote(dir))
	cleanTmp := fmt.Sprintf("rm -f %s", remote.ShellQuote(target+".tmp"))
	glob := fmt.Sprintf("%s.platform.*.bak", remote.ShellQuote(target))
	prev := fmt.Sprintf("__prev=$(ls -1t %s 2>/dev/null | grep -v -F %s | head -n 1)", glob, remote.ShellQuote(backup))
	selfHeal := fmt.Sprintf("if [ -n \"$__prev\" ]; then cp -p \"$__prev\" %s 2>/dev/null; fi", remote.ShellQuote(target))
	// 上次任务新建但没还原的文件：标记里存着目标路径，凭它删除（不误删用户手工文件）。
	healCreated := fmt.Sprintf(
		"for __f in %s.platform.*.created; do [ -f \"$__f\" ] || continue; __p=$(cat \"$__f\" 2>/dev/null); [ -n \"$__p\" ] && rm -f \"$__p\"; rm -f \"$__f\"; done",
		remote.ShellQuote(target))
	backupCmd := fmt.Sprintf("if [ -f %s ]; then "+
		"if [ ! -f %s ]; then cp -p %s %s 2>/dev/null || { printf 'SCRIPT_PREPARE_FAIL reason=backup_failed\\n'; exit 0; }; "+
		"cmp -s %s %s || { printf 'SCRIPT_PREPARE_FAIL reason=backup_mismatch\\n'; exit 0; }; fi; "+
		"__orig=$(sha256sum %s 2>/dev/null | awk '{print $1}'); printf 'SCRIPT_PREPARE_OK orig=%%s\\n' \"$__orig\"; "+
		"else printf '%%s' %s > %s; printf 'SCRIPT_PREPARE_OK orig= created=1\\n'; fi",
		remote.ShellQuote(target), remote.ShellQuote(backup), remote.ShellQuote(target), remote.ShellQuote(backup),
		remote.ShellQuote(target), remote.ShellQuote(backup), remote.ShellQuote(backup), remote.ShellQuote(target), remote.ShellQuote(marker))
	return fmt.Sprintf("%s; %s; %s; %s; %s; %s", ensureDir, cleanTmp, prev, selfHeal, healCreated, backupCmd)
}

// buildScriptRestoreCommand 还原：有备份就放回去；没有备份但有 created 标记就删掉；
// 两者都没有说明本次没写过，返回 skipped（幂等重放不误报）。
func buildScriptRestoreCommand(target, backup, marker string) string {
	return fmt.Sprintf(
		"if [ -f %s ]; then %s && cmp -s %s %s && printf 'SCRIPT_RESTORE_OK\\n' || printf 'SCRIPT_RESTORE_FAIL reason=verify_mismatch\\n'; "+
			"elif [ -f %s ]; then rm -f %s %s && printf 'SCRIPT_RESTORE_OK reason=removed_created\\n'; "+
			"else printf 'SCRIPT_RESTORE_SKIP reason=no_backup\\n'; fi",
		remote.ShellQuote(backup), buildSpcRestoreCommand(backup, target), remote.ShellQuote(backup), remote.ShellQuote(target),
		remote.ShellQuote(marker), remote.ShellQuote(target), remote.ShellQuote(marker))
}

// buildScriptWriteCommands 生成文本写入命令序列（分块追加 + 校验 + 原子替换）。
//
// 每条命令都包在子 shell 里并带同一套回滚：任一块失败立刻用备份还原，
// 绝不让"写到一半的脚本"留在节点上（acli 会把它当正常脚本执行）。
func buildScriptWriteCommands(target, backup, marker, content string) []string {
	spec := remote.WriteSpec{
		Path:    target,
		TmpPath: target + ".tmp",
		Data:    []byte(content),
		Size:    int64(len(content)),
		SHA256:  spcSHA256(content),
		// 脚本必须可执行：spc 的 0644 是清单文件语义，不能照抄。
		Mode: "0755",
	}
	raw := remote.BuildChunkedArgvWriteCommands(spec, logCollectScriptChunkBytes)
	// 回滚走脚本自己的还原语义：节点原本没有该文件（created 场景）时，
	// 备份不存在，必须删掉可能已经 mv 出来的新文件，而不是"什么都不做"。
	rollback := fmt.Sprintf("%s 2>/dev/null", buildScriptRestoreCommand(target, backup, marker))
	commands := make([]string, 0, len(raw))
	for index, command := range raw {
		step := "write"
		if index == len(raw)-1 {
			step = "verify"
		}
		commands = append(commands, fmt.Sprintf(
			"( %s ) || { %s; printf 'SCRIPT_WRITE_FAIL reason=%s_failed\\n'; exit 0; }", command, rollback, step))
	}
	return commands
}

// scriptBinaryWriteSpec 构造二进制写入规格：`cat > tmp` 收 stdin。
//
// 为什么二进制绝不能走 printf 分块：BuildChunkedArgvWriteCommands 按 UTF-8
// **字符**边界切分，ELF 的字节序列不是合法 UTF-8，切分与 shell 引号转义都会
// 破坏内容；而且 HCI 宿主机是极简系统（无 base64/python3），也没有可用的
// argv 级转义路径。stdin 是唯一可靠通道，且已有成熟原语（remote.BuildWriteCommand）
// 与安装包/插件脚本共用同一套「填充 → 校验 → 原子 mv」协议。
//
// MD5 必须一起算：远端协议的 sha256sum 缺失时会降级到 md5sum，并把比较基线换成
// 期望 MD5。只填 SHA256 时基线是空串，任何非空摘要都判 digest_mismatch ——
// 也就是"节点缺 sha256sum"会表现成"文件内容被改坏"，把排障引向完全错误的方向。
func scriptBinaryWriteSpec(target, tmpPath string, data []byte) remote.WriteSpec {
	sum := md5.Sum(data)
	return remote.WriteSpec{
		Path:    target,
		TmpPath: tmpPath,
		Data:    data,
		Size:    int64(len(data)),
		SHA256:  remote.Sha256Hex(data),
		MD5:     hex.EncodeToString(sum[:]),
		Mode:    "0755",
	}
}

// buildScriptBinaryWriteCommand 生成二进制写入的单条远端命令。
func buildScriptBinaryWriteCommand(target, tmpPath string, data []byte) string {
	return remote.BuildWriteCommand(scriptBinaryWriteSpec(target, tmpPath, data))
}

// validateScriptContent 二级校验平台下发的文本脚本。
// 平台已校验过，但原文经前端透传（不可信链路），桥必须独立证明。
func validateScriptContent(content string) error {
	if strings.TrimSpace(content) == "" {
		return fmt.Errorf("脚本内容为空")
	}
	if len(content) > logCollectScriptMaxBytes {
		return fmt.Errorf("脚本过大：%d 字节（上限 %d）", len(content), logCollectScriptMaxBytes)
	}
	if !utf8.ValidString(content) {
		return fmt.Errorf("脚本不是合法的 UTF-8 文本")
	}
	if strings.ContainsRune(content, 0) {
		return fmt.Errorf("脚本包含空字符")
	}
	return nil
}

// validateScriptBinary 二级校验二进制变体：只验体积与摘要自洽。
//
// 为什么不做更多检查：二进制没有 shebang/编码可验，唯一能自证的是
// 「字节数 + sha256 与平台声明一致」。节点写完后还会再算一次摘要（写入协议），
// 那才是"落盘的就是传过来的"的最终证据。
func validateScriptBinary(data []byte) error {
	if len(data) == 0 {
		return fmt.Errorf("二进制内容为空")
	}
	if len(data) > logCollectScriptMaxBytes {
		return fmt.Errorf("脚本过大：%d 字节（上限 %d）", len(data), logCollectScriptMaxBytes)
	}
	return nil
}

// decodeScriptVariant 把一份平台载荷解码成字节。
//
// content_b64 优先于 content：平台对二进制只填前者，对文本只填后者；
// 两者同时存在时说明是异常载荷，取 base64（它是二进制唯一能表达的形态）。
func decodeScriptVariant(arch, content, contentB64, sha string, size, revision int, interpreter string, binary bool) (scriptVariant, error) {
	variant := scriptVariant{
		Arch:        normalizeScriptArch(arch),
		Interpreter: strings.TrimSpace(interpreter),
		Revision:    revision,
		Binary:      binary,
		SHA256:      strings.ToLower(strings.TrimSpace(sha)),
	}
	if strings.TrimSpace(contentB64) != "" {
		data, err := base64.StdEncoding.DecodeString(strings.TrimSpace(contentB64))
		if err != nil {
			return variant, fmt.Errorf("base64 解码失败：%w", err)
		}
		if err := validateScriptBinary(data); err != nil {
			return variant, err
		}
		variant.Content = data
		variant.Binary = true
		return variant, nil
	}
	if err := validateScriptContent(content); err != nil {
		return variant, err
	}
	variant.Content = []byte(content)
	return variant, nil
}

// normalizeScriptArch 归一架构写法，未知值原样返回（由选择阶段判定是否可用）。
func normalizeScriptArch(raw string) string {
	value := strings.ToLower(strings.TrimSpace(raw))
	if value == "" {
		return scriptArchAny
	}
	if arch, ok := acli.NormalizeTargetArch(value); ok {
		return arch
	}
	return value
}

// pickScriptVariant 按节点架构挑一份变体。
//
// 选择规则（顺序即优先级，任何一步都不猜）：
//  1. 有与节点架构精确匹配的变体 → 用它；
//  2. 没有匹配但有 `any`（架构无关文本）→ 用 any；
//  3. 有架构专属变体、却没有本节点架构的 → **报错**，绝不退回别的架构：
//     把 x86_64 二进制发给 aarch64 节点只会得到 exec format error，
//     比"明确说缺变体"难查得多；
//  4. 全都没有 → 报错。
func pickScriptVariant(variants []scriptVariant, nodeArch string) (scriptVariant, error) {
	archSpecific := make([]string, 0, len(variants))
	var anyVariant *scriptVariant
	for index := range variants {
		variant := variants[index]
		if variant.Arch == scriptArchAny {
			anyVariant = &variants[index]
			continue
		}
		archSpecific = append(archSpecific, variant.Arch)
		if nodeArch != "" && variant.Arch == nodeArch {
			return variant, nil
		}
	}
	if anyVariant != nil {
		return *anyVariant, nil
	}
	if len(archSpecific) > 0 {
		return scriptVariant{}, fmt.Errorf(
			"脚本缺少 %s 架构的变体（现有：%s），无法下发到该节点",
			firstNonEmpty(nodeArch, "未知"), strings.Join(archSpecific, "、"))
	}
	return scriptVariant{}, fmt.Errorf("脚本没有任何可用变体")
}

// parseScriptFiles 校验平台签发的脚本集合：文件名、大小、编码、摘要自洽。
// 任何一项不合规都拒绝下发，绝不带着半份脚本去改节点。
//
// 注意：这里**不选架构**——架构要到每台节点探测后才知道。此函数只负责
// 把载荷解析成"一个 code + 一组候选变体"，并保证每个变体自洽。
func parseScriptFiles(msg models.InMessage) ([]scriptFile, *spcRejection) {
	if len(msg.ScriptFiles) == 0 {
		return nil, nil
	}
	seen := map[string]bool{}
	files := make([]scriptFile, 0, len(msg.ScriptFiles))
	for _, raw := range msg.ScriptFiles {
		code := strings.TrimSpace(raw.Code)
		if !scriptCodeRe.MatchString(code) {
			return nil, &spcRejection{ErrType: "invalid_script", Message: fmt.Sprintf("非法的脚本相对路径：%s", code)}
		}
		if seen[code] {
			return nil, &spcRejection{ErrType: "invalid_script", Message: fmt.Sprintf("脚本重复：%s", code)}
		}
		seen[code] = true

		variants := make([]scriptVariant, 0, len(raw.Variants)+1)
		for _, item := range raw.Variants {
			variant, err := decodeScriptVariant(
				item.Arch, item.Content, item.ContentB64, item.SHA256, item.Bytes, item.Revision, item.Interpreter, item.Binary,
			)
			if err != nil {
				return nil, &spcRejection{ErrType: "invalid_script", Message: fmt.Sprintf("脚本 %s（%s）非法：%v", code, item.Arch, err)}
			}
			if declared := variant.SHA256; declared != "" {
				if actual := remote.Sha256Hex(variant.Content); declared != actual {
					return nil, &spcRejection{
						ErrType: "script_digest_mismatch",
						Message: fmt.Sprintf("脚本 %s（%s）的摘要与内容不一致（传输可能被截断或改写）", code, item.Arch),
					}
				}
			}
			variants = append(variants, variant)
		}

		// 兼容单变体载荷（旧平台 / 只有一份文本脚本）：外层字段即唯一变体。
		if len(variants) == 0 {
			variant, err := decodeScriptVariant(
				raw.Arch, raw.Content, raw.ContentB64, raw.SHA256, 0, raw.Revision, raw.Interpreter, raw.Binary,
			)
			if err != nil {
				return nil, &spcRejection{ErrType: "invalid_script", Message: fmt.Sprintf("脚本 %s 非法：%v", code, err)}
			}
			if declared := variant.SHA256; declared != "" {
				if actual := remote.Sha256Hex(variant.Content); declared != actual {
					return nil, &spcRejection{
						ErrType: "script_digest_mismatch",
						Message: fmt.Sprintf("脚本 %s 的摘要与内容不一致（传输可能被截断或改写）", code),
					}
				}
			}
			variants = append(variants, variant)
		}

		primary := variants[0]
		files = append(files, scriptFile{
			Code:        code,
			Variant:     primary,
			Content:     string(primary.Content),
			SHA256:      primary.SHA256,
			Interpreter: primary.Interpreter,
			Revision:    primary.Revision,
			Variants:    variants,
			Binary:      primary.Binary,
		})
	}
	return files, nil
}

// scriptNeedsArchProbe 判断是否需要逐台探测架构。
//
// 只有"同一 code 存在多个架构变体"时才需要探测：纯文本单变体脚本
// （现状的绝大多数）保持零额外往返，避免给每个任务都加一条命令。
func scriptNeedsArchProbe(files []scriptFile) bool {
	for _, file := range files {
		for _, variant := range file.Variants {
			if variant.Arch != scriptArchAny {
				return true
			}
		}
	}
	return false
}
