// Package hciversion 是 HCI 版本门禁的单一事实源：命令、解析与 6.3.0 下限。
//
// 第一性原理：版本是节点只读文件里的事实，与 acli 是否安装无关；
// acli 1.0.x 依赖 HCI >= 6.3.0 的插件分发能力，低版本即使安装器 exit 0
// 也会留下缺失 plugin/manifest 的半残安装（如 Q2026122201451 的 5.8.5_R1_CSSP4.0.12）。
// 对抗性审查：三段主次版本必须按整数比较（6.10.0 > 6.3.0，字符串字典序会翻车），
// 后缀 _R1/_CSSP4.0.12 只用于展示与排障，不参与门槛判定；读不到版本时保守放行并记 warn。
package hciversion

import (
	"regexp"
	"strconv"
	"strings"
)

// MinSupported 是 acli 安装支持的最低 HCI 版本。
const MinSupported = "6.3.0"

// Command 一次 SSH 往返读取版本文件，三条路径按新旧版本线兜底，全部只读。
const Command = `if [ -r /sf/version ]; then head -n 1 /sf/version; ` +
	`elif [ -r /etc/version ]; then head -n 1 /etc/version; ` +
	`elif [ -r /sf/version/bin/version.cfg ]; then grep -E '^(VERSION|ProductVersion)=' /sf/version/bin/version.cfg | head -n 2; fi`

const (
	// MaxLen 与 environment.hci_version 的存放入口对齐（32 字符）。
	MaxLen = 32
	// MinMajor 用来挡 PTY 噪声：登录横幅和 acli 1.0.x 都会出现 x.y.z，但不是 HCI 版本。
	MinMajor = 5
)

// State 是版本门禁三态：未知不算不支持，按保守放行 + warn 上报处理。
type State string

const (
	StateSupported   State = "supported"
	StateUnsupported State = "unsupported"
	StateUnknown     State = "unknown"
)

// Result 是一次门禁判定的完整事实，供日志与调用链留痕。
type Result struct {
	State    State  `json:"state"`
	Version  string `json:"version,omitempty"`
	Required string `json:"required_version"`
}

var versionPattern = regexp.MustCompile(`^\d+\.\d+\.\d+[A-Za-z0-9._-]*`)

// Parse 从版本文件原文里取首个合法 HCI 版本号，保留 _R1 等补丁后缀。
func Parse(output string) string {
	for _, raw := range strings.Split(strings.ReplaceAll(output, "\r", ""), "\n") {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		// 只剥等号左侧的键名，且键名不能是版本号本身。
		if idx := strings.Index(line, "="); idx > 0 {
			key := strings.TrimSpace(line[:idx])
			if !strings.ContainsAny(key, " .") {
				line = strings.TrimSpace(line[idx+1:])
			}
		}
		match := versionPattern.FindString(line)
		if match == "" {
			continue
		}
		major, err := strconv.Atoi(strings.SplitN(match, ".", 2)[0])
		if err != nil || major < MinMajor {
			continue
		}
		if len(match) > MaxLen {
			match = match[:MaxLen]
		}
		return match
	}
	return ""
}

// Compare 按 major.minor.patch 整数逐位比较，忽略补丁后缀；不可解析返回 ErrInvalidVersion。
func Compare(version, required string) (int, error) {
	a, err := parseTriple(version)
	if err != nil {
		return 0, err
	}
	b, err := parseTriple(required)
	if err != nil {
		return 0, err
	}
	for i := range 3 {
		if a[i] < b[i] {
			return -1, nil
		}
		if a[i] > b[i] {
			return 1, nil
		}
	}
	return 0, nil
}

// Evaluate 返回版本门禁三态。空版本/解析失败均归 unknown，由调用方保守放行并记 warn。
func Evaluate(version string) Result {
	version = strings.TrimSpace(version)
	if version == "" {
		return Result{State: StateUnknown, Required: MinSupported}
	}
	cmp, err := Compare(version, MinSupported)
	if err != nil {
		return Result{State: StateUnknown, Version: version, Required: MinSupported}
	}
	if cmp < 0 {
		return Result{State: StateUnsupported, Version: version, Required: MinSupported}
	}
	return Result{State: StateSupported, Version: version, Required: MinSupported}
}

func parseTriple(version string) ([3]int, error) {
	var out [3]int
	core := versionPattern.FindString(strings.TrimSpace(version))
	if core == "" {
		return out, strconv.ErrSyntax
	}
	parts := strings.Split(core, ".")
	if len(parts) < 3 {
		return out, strconv.ErrSyntax
	}
	for i := range 3 {
		seg := parts[i]
		if i == 2 {
			// 第三段可能带 _R1 / _CSSP4.0.12 后缀，只取前导数字。
			if idx := strings.IndexFunc(seg, func(r rune) bool { return r < '0' || r > '9' }); idx >= 0 {
				seg = seg[:idx]
			}
		}
		n, err := strconv.Atoi(seg)
		if err != nil || n < 0 {
			return out, strconv.ErrSyntax
		}
		out[i] = n
	}
	return out, nil
}
