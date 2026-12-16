package remote

import "strings"

// NormalizeTargetArch 把 `uname -m` 的输出收敛成目标架构。
//
// supported=false 表示暂不支持：调用方必须 fail-closed 直接拒绝，
// 不能"猜一个架构"——装错架构的二进制在节点上会以 exec format error 失败，
// 而那个错误码与"文件损坏"难以区分，会把排障引到错误方向。
//
// 同时接受 x86_64/amd64 与 aarch64/arm64 四种写法：不同发行版与容器里
// uname 会给出不同拼写，漏掉任一种都会把"能用的机器"判成暂不支持。
//
// 为什么放在 shared/remote 而不是 acli：这是纯字符串判定，acli 选包与收集脚本
// 架构变体选择都用它。两处口径一旦分叉，就会出现"下载了正确的包、脚本却写成
// 别的架构"这种只在混部集群上偶发的故障；放 shared 让两边共用同一实现，
// 也避免 logcollect 直接依赖 acli（跨域依赖禁令）。
func NormalizeTargetArch(unameOut string) (arch string, supported bool) {
	a := strings.ToLower(strings.TrimSpace(unameOut))
	switch {
	case strings.Contains(a, "aarch64"), strings.Contains(a, "arm64"):
		return "aarch64", true
	case strings.Contains(a, "x86_64"), strings.Contains(a, "amd64"):
		return "x86_64", true
	}
	return a, false
}
