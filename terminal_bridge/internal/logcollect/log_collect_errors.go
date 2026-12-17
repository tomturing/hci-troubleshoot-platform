package logcollect

// SPC 场景清单下发的失败归因（唯一职责：把一次远端失败归到可处置的步骤）。
//
// 迁移说明（阶段 2 A3）：LC-SPC-* / LC-SCRIPT-* 等错误码常量与元数据已迁到
// shared/logcontract —— 它们是跨域契约，不是 logcollect 的私有实现。
// 本文件只保留依赖远端输出语义的判定逻辑（含 sshx 依赖），因此留在业务域。

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"terminal_bridge/internal/shared/logcontract"
	"terminal_bridge/internal/sshx"
)

// logCollectZipFailLineRe 匹配插件打包失败行（sfd_main.py 的固定文案）。
// 只用于失败归因，不参与正常进度解析。
var logCollectZipFailLineRe = regexp.MustCompile(`(?i)use zip compress dir:\s*\S+,\s*code:\s*(-?\d+)`)

// classifyLogCollectFailureText 从命令输出中识别已知的采集/磁盘/打包根因。
//
// 为什么需要它：旧实现把 acli 的非零退出统一落成 LC-EXEC-003（「命令返回非零 /
// 本次下发被节点拒绝」），但进度查询失败的真实原因可能是节点磁盘写满
// （ENOSPC/EPERM）或插件打包写盘失败（zip 15 / LC-COLLECT-003）。把根因说成
// 「命令被拒绝」会把用户引向改参数/换专项，而真正要处理的是磁盘与产物。
//
// 返回空码表示输出里没有可识别的专门语义，由调用方回退到通用执行错误码。
func classifyLogCollectFailureText(output string) (code, reason string) {
	cleaned := stripAnsi(output)
	lines := strings.Split(strings.ReplaceAll(cleaned, "\r\n", "\n"), "\n")
	// 打包失败优先：zip 非零退出与随后的 chmod cannot access 是「包没生成」的直接证据，
	// 即使同屏还有磁盘不足，也应归到产物失败而不是泛化的命令退出。
	for _, raw := range lines {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		lower := strings.ToLower(line)
		if strings.Contains(lower, "lc-collect-003") {
			return logcontract.ErrCollectPackageFailed, sshx.TruncateString(line, 300)
		}
		if strings.Contains(line, "use zip compress dir") {
			// 信号类退出（130/137/143）只是命令被中断，不能断言包未生成；
			// 但输出里既然出现打包失败行，也不再是泛化的「命令被拒绝」。
			if match := logCollectZipFailLineRe.FindStringSubmatch(line); match != nil {
				var exitCode int
				if _, scanErr := fmt.Sscan(match[1], &exitCode); scanErr == nil &&
					(exitCode == 130 || exitCode == 137 || exitCode == 143) {
					return logcontract.ErrPlugCollectFailed, sshx.TruncateString(line, 300)
				}
			}
			return logcontract.ErrCollectPackageFailed, sshx.TruncateString(line, 300)
		}
		if strings.Contains(lower, "chmod") && strings.Contains(lower, "cannot access") &&
			strings.Contains(lower, ".zip") {
			return logcontract.ErrCollectPackageFailed, sshx.TruncateString(line, 300)
		}
	}
	// 磁盘写满：ENOSPC / No space left on device / 中文可用空间不足。
	for _, raw := range lines {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		lower := strings.ToLower(line)
		if strings.Contains(lower, "no space left on device") ||
			strings.Contains(lower, "enospc") ||
			strings.Contains(lower, "disk full") ||
			strings.Contains(line, "磁盘空间不足") ||
			(strings.Contains(line, "可用空间") && (strings.Contains(line, "不足") || strings.Contains(line, "小于"))) {
			return logcontract.ErrEnvDiskLow, sshx.TruncateString(line, 300)
		}
	}
	// 写文件被拒（EPERM / permission denied）：不是命令参数被拒，而是插件执行/落盘失败。
	// 与 LC-ENV-004 区分：没有 ENOSPC 证据时不能断言磁盘空间不足；与 LC-EXEC-003
	// 区分：处置方向是检查节点权限/文件系统，不是改采集配置。
	for _, raw := range lines {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		lower := strings.ToLower(line)
		if strings.Contains(lower, "operation not permitted") ||
			strings.Contains(lower, "eperm") ||
			(strings.Contains(lower, "permission denied") &&
				(strings.Contains(lower, "progress.json") ||
					strings.Contains(lower, "result") ||
					strings.Contains(lower, "collect") ||
					strings.Contains(lower, ".tar") ||
					strings.Contains(lower, ".zip"))) {
			return logcontract.ErrPlugCollectFailed, sshx.TruncateString(line, 300)
		}
	}
	return "", ""
}

// classifyLogCollectCommandFailure 归类一次 acli 命令失败：已知根因优先，未知回退执行错误码。
func classifyLogCollectCommandFailure(output string, exitCode int, err error) (code, reason string) {
	code = logcontract.ExecErrorCode(err, exitCode)
	if code == "" {
		return "", ""
	}
	if err != nil && errors.Is(err, context.DeadlineExceeded) {
		return code, "命令执行超时"
	}
	if detected, detail := classifyLogCollectFailureText(output); detected != "" {
		return detected, detail
	}
	reason = firstNonEmpty(logCollectFailureLine(output), errString(err))
	if reason == "" && exitCode != 0 {
		reason = fmt.Sprintf("命令返回非零退出码（%d）", exitCode)
	}
	return code, reason
}

// SpcErrorTitle 给出可直接展示的中文短语。
//
// 标题一律取自契约生成码表（唯一出处）：短名 → 规范码由 ValidationErrorCode 负责，
// 未知短名回退到聚合码。原先这里手写 13 条中文，与平台诊断卡、管理端归因各写一份，
// 是「同码不同说法」的根源；删掉后桥侧不再维护任何展示文案。
func SpcErrorTitle(errType string) string {
	if title := logcontract.Title(logcontract.ValidationErrorCode(errType)); title != "" {
		return title
	}
	return logcontract.Title(logcontract.ErrSpcAggregate)
}

// SPC 执行步骤：决定「没有传输层特征」的失败该归到哪一步。
// 远端命令非零退出（cp 失败、只读文件系统、权限不足）不是连接问题，
// 一律说成「节点不可达」会把用户引去查网络，而真正要修的是文件系统与权限。
const (
	SpcStepDir     = "dir"
	SpcStepBackup  = "backup"
	SpcStepWrite   = "write"
	SpcStepRestore = "restore"
)

// spcStepErrorType 返回某一步骤自身的失败短名（transport 类错误不会走到这里）。
func spcStepErrorType(step string) string {
	switch step {
	case SpcStepBackup:
		return "backup_failed"
	case SpcStepWrite:
		return "write_rejected"
	case SpcStepRestore:
		return "spc_restore_failed"
	default:
		return "spc_dir_missing"
	}
}

// SpcJoinDiag 把 stdout 与 stderr 合成诊断文本（仅用于归因，不用于解析）。
func SpcJoinDiag(stdout, stderr string) string {
	switch {
	case stderr == "":
		return stdout
	case stdout == "":
		return stderr
	default:
		return stdout + "\n" + stderr
	}
}

// ClassifySpcCommandError 把 SSH/远程命令错误细分到可处置的粒度。
//
// 三类判据，顺序不可颠倒：
//  1. 传输层（SSH 本身失败）：认证 / 超时 / 不可达；
//  2. 文件系统与权限（远端命令失败）：只读、空间不足、权限不足 → 归到「这一步」；
//  3. 都不像：只有明确是 ssh 客户端输出才算连接失败，其余按步骤归因。
//
// 第 3 条是本次修复的重点：旧实现 default 直接给「节点不可达」，
// 于是「只读文件系统写不进去」也会提示用户去查网络（2026-11-12 现场）。
func ClassifySpcCommandError(err error, diag, step string) (errType, detail string) {
	detail = spcErrorDetail(diag, err)
	text := strings.ToLower(errString(err) + "\n" + diag)
	switch {
	case err != nil && errors.Is(err, context.DeadlineExceeded):
		return "host_timeout", detail
	case strings.Contains(text, "unable to authenticate"),
		strings.Contains(text, "no supported methods"),
		strings.Contains(text, "permission denied (publickey"):
		return "host_auth_failed", detail
	case strings.Contains(text, "i/o timeout"),
		strings.Contains(text, "connection timed out"),
		strings.Contains(text, "deadline exceeded"):
		return "host_timeout", detail
	case strings.Contains(text, "connection refused"),
		strings.Contains(text, "no route to host"),
		strings.Contains(text, "network is unreachable"),
		strings.Contains(text, "connection reset"),
		strings.Contains(text, "host key verification failed"),
		strings.Contains(text, "kex_exchange_identification"),
		strings.Contains(text, "connection closed by remote host"):
		return "host_unreachable", detail
	case strings.Contains(text, "no space left on device"),
		strings.Contains(text, "read-only file system"),
		strings.Contains(text, "disk quota exceeded"),
		strings.Contains(text, "operation not permitted"),
		strings.Contains(text, "permission denied"),
		strings.Contains(text, "input/output error"):
		return spcStepErrorType(step), detail
	case strings.Contains(text, "no such file or directory"):
		return "spc_file_missing", detail
	}
	if strings.Contains(text, "ssh:") || strings.Contains(text, "dial tcp") || strings.Contains(text, "handshake failed") {
		return "host_unreachable", detail
	}
	return spcStepErrorType(step), detail
}

// spcErrorDetail 组合「错误原文 + 输出尾部」，最多 400 字。
// 之前只把 error_code 写进 detail.spc_hosts，stderr 在内存里丢失，
// 现场只能看到"节点不可达"，无法判断是免密、路径还是权限。
func spcErrorDetail(output string, err error) string {
	parts := make([]string, 0, 2)
	if s := strings.TrimSpace(errString(err)); s != "" {
		parts = append(parts, s)
	}
	if s := SpcOutputTail(output, 3, 200); s != "" {
		parts = append(parts, s)
	}
	return sshx.TruncateString(strings.Join(parts, " | "), 400)
}

// SpcFailureDetail 组合「标记行 reason + stderr 尾部」，保证 detail 永不只剩一个码。
// reason 是 shell 标记行里的值（如 backup_failed），stderr 才是真因
// （cp: cannot stat ... / permission denied / no space left）。
func SpcFailureDetail(markerOut, diag, reason string) string {
	parts := make([]string, 0, 2)
	if value := strings.TrimSpace(reason); value != "" {
		parts = append(parts, "reason="+value)
	}
	if tail := SpcOutputTail(diag, 3, 200); tail != "" {
		parts = append(parts, tail)
	}
	return sshx.TruncateString(strings.Join(parts, " | "), 400)
}

// SpcOutputTail 取输出末尾若干行，跳过空行与标记行。
// 标记行（SPC_WRITE_FAIL reason=...）本身没有诊断价值，留下只会挤掉 stderr。
func SpcOutputTail(output string, maxLines, maxLen int) string {
	lines := strings.Split(strings.ReplaceAll(output, "\r\n", "\n"), "\n")
	picked := make([]string, 0, maxLines)
	for i := len(lines) - 1; i >= 0 && len(picked) < maxLines; i-- {
		line := strings.TrimSpace(lines[i])
		if line == "" || strings.HasPrefix(line, "SPC_") {
			continue
		}
		picked = append([]string{sshx.TruncateString(line, maxLen)}, picked...)
	}
	return strings.Join(picked, " / ")
}
