package logcollect

// 前置兜底：内置插件落盘校验 + 失败现场快照。
//
// 第一性原理：日志收集能不能跑起来，只取决于两件事——插件文件在不在、
// 采集结果能不能回来。前者过去靠事后探测（WARN）和现场 ls 发现，后者靠
// progress 猜。这两件事都发生在客户侧，平台若不在失败时主动取证，
// 就只能让客户登录设备敲命令（Q2026112300134 的真实代价）。
//
//   - 插件校验放在 create 之前：缺插件时采集必然失败，继续下发只会把
//     「安装不完整」包装成 LC-SPC-003 之类的下游错误，把排查引向权限/磁盘。
//   - 失败快照放在失败之后：任务状态已经写了失败，但「失败时节点长什么样」
//     只有节点知道；把文件存在性、大小、磁盘余量一次性带回来，
//     下次不需要再问现场要 ls/df。

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"terminal_bridge/internal/shared/cluster"
	"terminal_bridge/internal/shared/evidence"
	"terminal_bridge/internal/shared/logcontract"
	"terminal_bridge/internal/shared/reconcile"
	"terminal_bridge/internal/shared/remote"
	"terminal_bridge/internal/sshx"
	"time"
)

const (
	// 安装期事实：plugin 是入口；manifest.json 决定能否加载容器
	//（缺了就是 running without container）。两者随 acli 安装包落盘，
	// 因此 create 之前不存在即代表安装/集群分发不完整，必须阻断。
	logCollectPluginBinary   = "/sf/data/local/acli/plugins/log_collect/plugin"
	logCollectPluginManifest = "/sf/data/local/acli/plugins/log_collect/manifest.json"
	// spc 目录是本次所选场景的清单原件。它同样是安装包产物，不是运行时生成：
	// 插件解压不完整（典型是目录空间不足）时 plugin/manifest 可能在、spc 却是空目录，
	// 于是 create 能过、写入阶段才报 cp cannot stat（Q2026120200926）。
	logCollectPluginSpcDir = "/sf/data/local/acli/plugins/log_collect/tools/lmt_collect_info/support_bundle_cluster/spc"
	// 插件安装与前几次采集共用这个分区；df 必须按它取，不能按 /（可能是另一块盘）。
	logCollectPluginDiskProbe = "/sf/data/local"
	// 单插件约 100MB（acli.log: 至少需要 102.71 MB），7 个内置插件合计约 700MB。
	// 200MB 是「必然装不上」的下限：低于它连一个插件都解不开，继续采集只会重复失败。
	// 高于它但仍不足 700MB 的情况交给 acli 自己拒绝，避免平台误拦正常采集。
	logCollectPluginMinFreeMB int64 = 200

	// 采集期空间保守估算：不再只依赖 acli 的固定 6GB 阈值。
	//
	// 第一性原理：采集要落盘的体积由「目标节点数 × 天数 × 专项数」决定，
	// 固定阈值既拦不住 26 节点 × 2 天 × 2 专项把 21GB 写满（Q2026121600183），
	// 也会在单节点任务上误报。这里按 staging 历史产物体量分位做保守估算：
	// 每节点/专项/天 p50≈97MB、p90≈297MB，取 320MB 覆盖 p90；另加 1GB 固定余量，
	// 且不低于 acli 自身要求的 6GB（避免比上游更宽松导致下发后必败）。
	logCollectMinFreeMB                int64 = 6144
	logCollectEstimateBaseMB           int64 = 1024
	logCollectEstimatePerHostModuleDay int64 = 320
	logCollectEstimateMaxDays                = 30

	// 运行时产物：progress.json 不是安装包自带的静态文件，而是节点
	// sfd_main.py 在采集任务启动（create 之后）用 echo 覆盖写入的进度文件，
	// 采集结束时再更新。create 之前不存在是正常状态，绝不能当安装缺陷。
	// 2026-11-24 事故：#1617 把它列入前置阻断，导致全新安装后 3 个现场
	// 4 单全部被 LC-INSTALL-010 误拦（Q2026112300987 等）。该文件只用于
	// 失败现场快照取证，不参与任何阻断判定。
	logCollectRuntimeProgress = "/sf/data/local/acli/plugins/log_collect/tools/lmt_collect_info/progress.json"
)

// logCollectHostFinding 是一台节点的安装完整性结论。
//
// 第一性原理：采集失败只取决于「这台机器上，本次要用的文件在不在」。
// 过去只查 plugin/manifest，等于只验证了「插件壳在」，没验证「本次场景的原件在」，
// 于是把安装缺陷推迟到写入阶段，还包装成「专项名不一致」。
type logCollectHostFinding struct {
	IP string `json:"ip"`
	// Missing 是 plugin/manifest 缺失的绝对路径。
	Missing []string `json:"missing,omitempty"`
	// MissingSlots 是本次所选场景里缺原件的槽位（spc/<slot>.json 不存在或为空）。
	MissingSlots []string `json:"missing_slots,omitempty"`
	// AvailableSlots 是节点 spc 目录里现有原件的槽位名（不带 .json）。
	//
	// 为什么 probe 阶段要带它：create 前才知道本次勾了什么，但"这个节点到底
	// 能写哪些场景"在选场景时就必须可见，否则用户会勾一个注定失败的项，
	// 直到点开始收集才被拒（Q2026120200926：192.168.20.3 的 spc 是空目录，
	// 平台仍按发起节点的清单展示了全部场景）。
	AvailableSlots []string `json:"available_slots,omitempty"`
	// AvailableMB 是 /sf/data/local 的可用空间；-1 表示探测失败（不参与判定）。
	AvailableMB int64 `json:"available_mb"`
	DiskProbed  bool  `json:"disk_probed"`
	// DiskLow 是安装期下限（<200MB，插件可能解不开）；CollectionDiskLow 是
	// 本次采集范围的保守估算不足（>=200MB 但低于按节点/天数/专项估算的所需空间）。
	DiskLow           bool  `json:"disk_low"`
	CollectionDiskLow bool  `json:"collection_disk_low,omitempty"`
	RequiredMB        int64 `json:"required_mb,omitempty"`
	EstimateHosts     int   `json:"estimate_hosts,omitempty"`
	EstimateDays      int   `json:"estimate_days,omitempty"`
	EstimateModules   int   `json:"estimate_modules,omitempty"`
	// SSHError 是预检阶段就建立了不了可用 SSH 连接的确定性原因（当前只有 host_auth_failed）。
	//
	// 为什么它必须和「插件不完整」分开成两个字段：后者修法是重装插件，前者修法是补免密。
	// 而且重装插件本身也要走同一条 root SSH——认证不通时让用户去「重新安装」，
	// 只会把同一个失败再演一遍（Q2026121500811：连点 4 次才发现 27.60 免密不通）。
	SSHError string `json:"ssh_error,omitempty"`
	// SSHErrorDetail 是 SSH 原始 stderr 尾部，随 finding 一起回到任务详情，便于取证。
	SSHErrorDetail string `json:"ssh_error_detail,omitempty"`
}

// broken 表示插件文件层面不完整。
func (f logCollectHostFinding) broken() bool {
	return len(f.Missing) > 0 || len(f.MissingSlots) > 0
}

// sshBlocked 表示这台节点连 root SSH 都不通，后续任何文件判定都不成立。
func (f logCollectHostFinding) sshBlocked() bool {
	return f.SSHError != ""
}

// code 给出这台节点应上报的错误码：SSH 认证失败优先，其次空间不足，最后缺文件。
//
// 为什么认证最优先：另外两条都要求「能连上这台机器」才成立。认证不通时，
// 报「缺 plugin/manifest」或「空间不足」都是猜测——预检根本没读到文件系统。
// 而且处置动作完全不同：认证要补免密/换发起节点，重装插件与清空间都无效。
//
// 为什么空间次优先于文件缺失：文件缺失是结果，空间不足是原因。同时报两个码时，
// 用户按「缺文件」去重装，重装仍会因为空间不足失败；先说空间，才是一次说清。
func (f logCollectHostFinding) code() string {
	if f.sshBlocked() {
		return logcontract.ErrSpcSSHAuthFailed
	}
	if f.DiskLow {
		return logcontract.ErrInstallPluginDiskLow
	}
	if f.CollectionDiskLow {
		return logcontract.ErrEnvDiskLow
	}
	if f.broken() {
		return logcontract.ErrInstallPluginIncomplete
	}
	return ""
}

// logCollectSpcFile 返回某个槽位对应的原件路径。slot 必须先过白名单。
func logCollectSpcFile(slot string) string {
	return logCollectPluginSpcDir + "/" + slot + ".json"
}

// logCollectInstallArtifacts 是 create 前唯一允许阻断的安装期清单。
// 新增路径前必须先回答：它是否由 acli 安装器落盘？运行时生成的一律不许进。
func logCollectInstallArtifacts() []string {
	return []string{logCollectPluginBinary, logCollectPluginManifest}
}

// buildHostHealthCommand 返回一条只读探测命令：安装期文件、本次所选场景原件、分区余量。
//
// 用 [ -s ] 而不是 [ -f ]：空文件同样无法被 cp，必须判缺失。
// slot 只接受白名单值，命令里不会出现调用方可控的任意字符串。
func buildHostHealthCommand(slots []string) string {
	var builder strings.Builder
	for _, path := range logCollectInstallArtifacts() {
		quoted := remote.ShellQuote(path)
		builder.WriteString("if [ -s " + quoted + " ]; then :; else printf 'MISSING %s\\n' " + quoted + "; fi; ")
	}
	for _, slot := range normalizePluginProbeSlots(slots) {
		quoted := remote.ShellQuote(logCollectSpcFile(slot))
		builder.WriteString("if [ -s " + quoted + " ]; then :; else printf 'SLOT_MISSING " + slot + "\\n'; fi; ")
	}
	// df -Pk 输出 POSIX 单行格式：第 4 列是可用 KB。取不到就留空，不做猜测。
	builder.WriteString("free_kb=$(df -Pk " + remote.ShellQuote(logCollectPluginDiskProbe) +
		" 2>/dev/null | awk 'NR==2{print $4}'); printf 'DISK %s\\n' \"$free_kb\"; ")
	// 现有原件清单：probe 阶段还不知道用户勾什么，把"这台能写哪些槽位"先带回去。
	builder.WriteString("slots=$(ls -1 " + remote.ShellQuote(logCollectPluginSpcDir) +
		"/*.json 2>/dev/null | sed 's/.*\\///; s/\\.json$//' | tr '\\n' ' '); printf 'SPC_SLOTS %s\\n' \"$slots\"; true")
	return builder.String()
}

// normalizePluginProbeSlots 过滤非白名单槽位并按固定顺序去重。
// 顺序固定是为了让同一批节点的输出可逐字比对（排障时要能看出"哪台少了哪个"）。
func normalizePluginProbeSlots(slots []string) []string {
	seen := make(map[string]bool, len(slots))
	out := make([]string, 0, len(slots))
	for _, slot := range slots {
		slot = strings.TrimSpace(slot)
		if slot == "" || seen[slot] || !logCollectModules[slot] {
			continue
		}
		seen[slot] = true
		out = append(out, slot)
	}
	sort.Strings(out)
	return out
}

// parseHostHealthOutput 把探测命令输出解析成结构化结论。
func parseHostHealthOutput(ip, output string) logCollectHostFinding {
	finding := logCollectHostFinding{IP: ip, AvailableMB: -1}
	for _, line := range strings.Split(strings.ReplaceAll(output, "\r\n", "\n"), "\n") {
		line = strings.TrimSpace(line)
		switch {
		case strings.HasPrefix(line, "MISSING "):
			finding.Missing = append(finding.Missing, strings.TrimSpace(strings.TrimPrefix(line, "MISSING ")))
		case strings.HasPrefix(line, "SLOT_MISSING "):
			finding.MissingSlots = append(finding.MissingSlots, strings.TrimSpace(strings.TrimPrefix(line, "SLOT_MISSING ")))
		case strings.HasPrefix(line, "DISK "):
			text := strings.TrimSpace(strings.TrimPrefix(line, "DISK "))
			kb := int64(-1)
			if _, err := fmt.Sscan(text, &kb); err == nil && kb >= 0 {
				finding.DiskProbed = true
				finding.AvailableMB = kb / 1024
			}
		case strings.HasPrefix(line, "SPC_SLOTS "):
			for _, slot := range strings.Fields(strings.TrimPrefix(line, "SPC_SLOTS ")) {
				if logCollectModules[slot] {
					finding.AvailableSlots = append(finding.AvailableSlots, slot)
				}
			}
			sort.Strings(finding.AvailableSlots)
		}
	}
	if finding.DiskProbed {
		finding.DiskLow = finding.AvailableMB < logCollectPluginMinFreeMB
	}
	return finding
}

// logCollectEstimateDays 计算采集天数（含首尾），非法/倒置回退 1 天，上限 30 天。
func logCollectEstimateDays(dateFrom, dateTo string) int {
	from, fromErr := time.Parse("2006-01-02", strings.TrimSpace(dateFrom))
	to, toErr := time.Parse("2006-01-02", strings.TrimSpace(dateTo))
	if fromErr != nil || toErr != nil {
		return 1
	}
	days := int(to.Sub(from).Hours()/24) + 1
	if days < 1 {
		return 1
	}
	if days > logCollectEstimateMaxDays {
		return logCollectEstimateMaxDays
	}
	return days
}

// estimateLogCollectRequiredMB 按目标规模给出保守所需空间（MB）。
//
// 参数先归一化：hosts/modules 至少 1、days 1..30，避免调用方传空导致估算为 0
// 而放行；结果不低于 acli 自身要求的 6GB 下限。
func estimateLogCollectRequiredMB(hosts, days, modules int) int64 {
	if hosts < 1 {
		hosts = 1
	}
	if days < 1 {
		days = 1
	}
	if days > logCollectEstimateMaxDays {
		days = logCollectEstimateMaxDays
	}
	if modules < 1 {
		modules = 1
	}
	need := logCollectEstimateBaseMB +
		int64(hosts)*int64(days)*int64(modules)*logCollectEstimatePerHostModuleDay
	if need < logCollectMinFreeMB {
		need = logCollectMinFreeMB
	}
	return need
}

// applyLogCollectDiskEstimate 把估算结论写入单台 finding。
// 探测失败/无 df 结果时不做猜测（保持原语义：不阻断）。
func applyLogCollectDiskEstimate(finding *logCollectHostFinding, requiredMB int64, hosts, days, modules int) {
	if finding == nil || !finding.DiskProbed || finding.SSHError != "" || requiredMB <= 0 {
		return
	}
	finding.RequiredMB = requiredMB
	finding.EstimateHosts = hosts
	finding.EstimateDays = days
	finding.EstimateModules = modules
	if finding.AvailableMB < requiredMB {
		finding.CollectionDiskLow = true
	}
}

// preflightTargetHosts 确定本次 create 前置插件校验的目标节点集合。
//
// 第一性原理：用户明确点名采集特定节点（如 10.124.1.20,10.124.1.22）时，
// 集群里其它未参采节点是否缺插件与本次采集成功与否毫无物理因果。
// 旧实现忽略 requestedIPs 强查全集群，导致 Q2026112600533（14 节点集群仅选 2 台）
// 被无关节点缺失拦截。仅在 all/空 时检查全集群；点名模式只查目标节点（发起节点另行必查）。
func preflightTargetHosts(requestedIPs string, clusterHosts []string) ([]string, string) {
	if selected := expectedHostsFromIPs(requestedIPs); len(selected) > 0 {
		out := append([]string(nil), selected...)
		sort.Strings(out)
		return out, "selected"
	}
	out := append([]string(nil), clusterHosts...)
	sort.Strings(out)
	return out, "all"
}

// preflightLogCollectPlugin 逐台检查插件壳 + 本次所选场景原件 + 分区余量。
//
// slots 为本次勾选的专项：没有原件就写不进平台清单，必须在 create 前拦下。
// 返回 (有问题的节点结论, 是否真的枚举到了目标节点)。
func preflightLogCollectPlugin(ctx context.Context, s *sshx.SSHSession, cfg EvidenceConfig, requestedIPs string, slots []string, dateFrom, dateTo string) ([]logCollectHostFinding, bool) {
	command := buildHostHealthCommand(slots)
	// 发起节点必查（只查插件壳 + 分区余量）：acli 命令本身在这里执行，
	// 采集临时目录/产物默认也落在 /sf/data/local，不能像旧实现那样忽略它的磁盘。
	// 它不一定是采集目标，所以不拿本次场景原件去要求它。
	localCommand := buildHostHealthCommand(nil)
	findings := make([]logCollectHostFinding, 0, 4)
	localFinding := logCollectHostFinding{IP: cfg.NodeIP, AvailableMB: -1}
	hasLocal := false
	if output, _, _, err := cluster.RunOnHostStreams(s, ctx, "", true, localCommand); err == nil {
		localFinding = parseHostHealthOutput(cfg.NodeIP, output)
		hasLocal = true
	}
	selected := expectedHostsFromIPs(requestedIPs)
	var clusterIPs []string
	if len(selected) == 0 {
		hosts := cluster.NodeList(s, ctx)
		if len(hosts) == 0 {
			// 枚举不到目标：保留发起节点的文件缺失结论，不编造规模估算。
			if hasLocal && localFinding.broken() {
				findings = append(findings, localFinding)
			}
			return findings, false
		}
		clusterIPs = make([]string, 0, len(hosts))
		for _, host := range hosts {
			clusterIPs = append(clusterIPs, host.IP)
		}
	}
	targets, scope := preflightTargetHosts(requestedIPs, clusterIPs)
	days := logCollectEstimateDays(dateFrom, dateTo)
	modules := len(normalizePluginProbeSlots(slots))
	if modules == 0 {
		modules = 1
	}
	requiredMB := estimateLogCollectRequiredMB(len(targets), days, modules)
	if hasLocal {
		applyLogCollectDiskEstimate(&localFinding, requiredMB, len(targets), days, modules)
		if localFinding.broken() || localFinding.DiskLow || localFinding.CollectionDiskLow {
			findings = append(findings, localFinding)
		}
	}
	upsertFinding := func(finding logCollectHostFinding) {
		for index := range findings {
			if findings[index].IP == finding.IP {
				// 目标探测含所选槽位，信息更完整，覆盖同 IP 的本地简版 finding。
				findings[index] = finding
				return
			}
		}
		findings = append(findings, finding)
	}
	// 预检只是 create 的前置一步：create 的总预算是 180s，这里最多占 60s。
	// 节点大面积 SSH 不通时回传已探到的结论，剩下的交给 spc 写入阶段各自的码。
	preflightCtx, cancelPreflight := context.WithTimeout(ctx, 60*time.Second)
	defer cancelPreflight()
	localIPs := cluster.LocalAddresses(s, ctx)
	type probeResult struct {
		finding logCollectHostFinding
		err     error
		errType string
		detail  string
	}
	fanout := reconcile.Fanout{Concurrency: cluster.FanoutConcurrency, HostTimeout: -1, BatchMode: true}
	results := fanout.Each(preflightCtx, targets, func(ctx context.Context, ip string) reconcile.HostResult {
		output, stderr, _, err := cluster.RunOnHostStreams(s, ctx, ip, localIPs[ip], command)
		if err != nil {
			// SSH 失败分成两类，处置完全不同：
			//   1. 认证失败是确定性失败（免密没配/密钥变了/账号不一致），重试一万次也不会变，
			//      必须在写清单之前就阻断，否则用户要连点几次才看到根因。
			//   2. 不可达/超时可能是瞬态的（节点刚重启、网络抖动），保持既有语义：
			//      只记录，由 spc 写入阶段各自给码（all 模式下视为本轮不参与）。
			errType, detail := ClassifySpcCommandError(err, stderr, SpcStepDir)
			return reconcile.HostResult{Host: ip, Value: probeResult{
				err:     err,
				errType: errType,
				detail:  detail,
			}}
		}
		finding := parseHostHealthOutput(ip, output)
		applyLogCollectDiskEstimate(&finding, requiredMB, len(targets), days, modules)
		return reconcile.HostResult{Host: ip, Value: probeResult{finding: finding}}
	})
	unreachable := 0
	authFailed := make([]string, 0, 2)
	for _, result := range results {
		value, ok := result.Value.(probeResult)
		if !ok {
			unreachable++
			continue
		}
		if value.err != nil {
			if value.errType != spcErrAuthFailed {
				unreachable++
				continue
			}
			// 认证失败：把「连不上」变成一个明确的阻断项，而不是一个计数器。
			authFailed = append(authFailed, result.Host)
			findings = append(findings, logCollectHostFinding{
				IP:             result.Host,
				AvailableMB:    -1,
				SSHError:       value.errType,
				SSHErrorDetail: value.detail,
			})
			continue
		}
		if value.finding.broken() || value.finding.DiskLow || value.finding.CollectionDiskLow {
			upsertFinding(value.finding)
		}
	}
	sort.Slice(findings, func(i, j int) bool { return findings[i].IP < findings[j].IP })
	sort.Strings(authFailed)
	// 事件里显式区分「阻断判据」与「仅观测项」以及预检范围：事后可直接核对
	// 为什么只检选定节点或全集群、以及每台的可用空间与本次估算依据。
	evidence.Emit("INFO", "log_collect.plugin_preflight", "发起采集前校验内置插件与场景原件", cfg.TraceID, cfg.CaseID, cfg.NodeIP, cfg.CustomUI, map[string]any{
		"hosts":                 len(targets),
		"scope":                 scope,
		"slots":                 normalizePluginProbeSlots(slots),
		"findings":              findings,
		"unreachable":           unreachable,
		"ssh_auth_failed":       authFailed,
		"estimated_required_mb": requiredMB,
		"estimate_basis": map[string]any{
			"hosts":                  len(targets),
			"days":                   days,
			"modules":                modules,
			"base_mb":                logCollectEstimateBaseMB,
			"per_host_module_day_mb": logCollectEstimatePerHostModuleDay,
			"min_free_mb":            logCollectMinFreeMB,
		},
		"local_available_mb":        localFinding.AvailableMB,
		"local_disk_probed":         localFinding.DiskProbed,
		"local_disk_low":            localFinding.DiskLow,
		"local_collection_disk_low": localFinding.CollectionDiskLow,
		"task_id":                   cfg.TaskID,
		"blocking_paths":            append(logCollectInstallArtifacts(), logCollectPluginSpcDir+"/<slot>.json"),
		"observation_only_paths":    []string{logCollectRuntimeProgress},
	})
	return findings, true
}

// classifyPluginFindings 把逐台结论压成「一个码 + 一句可执行文案」。
//
// 码有三种：SSH 认证失败（LC-SPC-007）、空间不足（LC-INSTALL-011）、
// 安装不完整（LC-INSTALL-010）。优先级按「先决条件」排：
//   - 认证失败最先：连不上的机器上，缺文件/空间不足都无从谈起，而且处置动作
//     （补免密/换发起节点）与重装插件互斥；先报插件问题会把用户引去做无效的重装。
//   - 空间不足排在文件缺失之前：文件缺失是结果，空间不足是原因。同一批里两种都有时
//     按空间不足上报，让用户先修因（清空间），再靠重装自动补齐结果（缺文件）。
func classifyPluginFindings(findings []logCollectHostFinding) (code, errType, message string) {
	authFailed := make([]logCollectHostFinding, 0, len(findings))
	diskLow := make([]logCollectHostFinding, 0, len(findings))
	collectLow := make([]logCollectHostFinding, 0, len(findings))
	broken := make([]logCollectHostFinding, 0, len(findings))
	for _, finding := range findings {
		if finding.sshBlocked() {
			authFailed = append(authFailed, finding)
			continue
		}
		if finding.DiskLow {
			diskLow = append(diskLow, finding)
		}
		if finding.CollectionDiskLow {
			collectLow = append(collectLow, finding)
		}
		if finding.broken() {
			broken = append(broken, finding)
		}
	}
	if len(authFailed) > 0 {
		hosts := make([]string, 0, len(authFailed))
		for _, finding := range authFailed {
			hosts = append(hosts, finding.IP)
		}
		message = fmt.Sprintf("发起节点到目标节点的 SSH 认证失败（%d 台）：%s。"+
			"请先在发起节点确认 root 免密可用（ssh -o BatchMode=yes root@<IP> true）后重新下发；"+
			"这与采集参数、专项选择无关，重复点击不会恢复，换一台免密可用的管理节点发起也可绕过。",
			len(authFailed), joinLimited(hosts, 3))
		return logcontract.ErrSpcSSHAuthFailed, spcErrAuthFailed, message
	}
	describeDisk := func(list []logCollectHostFinding) string {
		parts := make([]string, 0, len(list))
		for _, finding := range list {
			extra := ""
			if finding.RequiredMB > 0 {
				extra = fmt.Sprintf("，本次采集保守估算需 %dMB", finding.RequiredMB)
			}
			parts = append(parts, fmt.Sprintf("%s 剩余 %dMB（低于 %dMB%s）", finding.IP, finding.AvailableMB, logCollectPluginMinFreeMB, extra))
		}
		return joinLimited(parts, 3)
	}
	describeCollectLow := func(list []logCollectHostFinding) string {
		parts := make([]string, 0, len(list))
		for _, finding := range list {
			parts = append(parts, fmt.Sprintf("%s 剩余 %dMB，估算需 %dMB", finding.IP, finding.AvailableMB, finding.RequiredMB))
		}
		return joinLimited(parts, 3)
	}
	describeBroken := func(list []logCollectHostFinding) string {
		parts := make([]string, 0, len(list))
		for _, finding := range list {
			issues := make([]string, 0, 2)
			if len(finding.Missing) > 0 {
				issues = append(issues, "缺 plugin/manifest")
			}
			if len(finding.MissingSlots) > 0 {
				issues = append(issues, "缺场景原件 "+strings.Join(finding.MissingSlots, "、"))
			}
			parts = append(parts, finding.IP+" "+strings.Join(issues, "，"))
		}
		return joinLimited(parts, 3)
	}
	if len(diskLow) > 0 {
		message = fmt.Sprintf("节点插件目录空间不足（%d 台异常）：%s。请先清理该分区，再点「重新安装」用平台版本覆盖安装。",
			len(diskLow), describeDisk(diskLow))
		if len(broken) > 0 {
			message += "同时这些节点插件文件不完整：" + describeBroken(broken)
		}
		return logcontract.ErrInstallPluginDiskLow, "plugin_disk_low", message
	}
	if len(collectLow) > 0 {
		first := collectLow[0]
		message = fmt.Sprintf("节点分区可用空间不足以完成本次日志收集（%d 台）：%s。"+
			"本次按 %d 台目标 × %d 天 × %d 个专项保守估算至少需要 %dMB（每节点/专项/天 %dMB，且不低于 acli 下限 %dMB）；"+
			"请清理 /sf/data/local 或减少采集节点/天数/专项后重试，平台不提供删除命令。",
			len(collectLow), describeCollectLow(collectLow),
			first.EstimateHosts, first.EstimateDays, first.EstimateModules, first.RequiredMB,
			logCollectEstimatePerHostModuleDay, logCollectMinFreeMB)
		if len(broken) > 0 {
			message += "同时这些节点插件文件不完整：" + describeBroken(broken)
		}
		return logcontract.ErrEnvDiskLow, "collect_disk_low", message
	}
	message = fmt.Sprintf("节点日志收集插件不完整（%d 台异常）：%s。请点「重新安装」用平台版本覆盖安装后再采集。",
		len(broken), describeBroken(broken))
	return logcontract.ErrInstallPluginIncomplete, "plugin_incomplete", message
}

// joinLimited 截断逐台明细：超过 limit 条时只保留前 limit 条并注明总数。
func joinLimited(parts []string, limit int) string {
	if len(parts) <= limit {
		return strings.Join(parts, "；")
	}
	return strings.Join(parts[:limit], "；") + fmt.Sprintf(" 等 %d 台", len(parts))
}

// pluginFailureDetail 把缺失项压成一句可读文案（最多 6 条，其余折叠）。
func pluginFailureDetail(missing []string) string {
	const limit = 6
	shown := missing
	if len(shown) > limit {
		shown = shown[:limit]
	}
	detail := strings.Join(shown, ", ")
	if len(missing) > limit {
		detail += fmt.Sprintf(" 等 %d 项", len(missing))
	}
	return detail
}

// buildFailureSnapshotCommand 一次性带回关键路径事实与磁盘余量。
// 全部是只读命令，且带上 2>/dev/null：快照本身绝不能再制造第二类失败。
func buildFailureSnapshotCommand() string {
	// 快照是「失败时节点长什么样」的取证，不是判定：运行时进度文件保留在这里，
	// 便于区分「采集从未启动」与「采集启动后进度没落盘」，但绝不参与阻断。
	paths := append(logCollectInstallArtifacts(), logCollectRuntimeProgress)
	var builder strings.Builder
	for _, path := range paths {
		quoted := remote.ShellQuote(path)
		builder.WriteString("if [ -s " + quoted + " ]; then printf 'FILE %s %s\\n' " + quoted +
			" \"$(wc -c < " + quoted + " 2>/dev/null | tr -d ' ')\"; " +
			"elif [ -e " + quoted + " ]; then printf 'EMPTY %s\\n' " + quoted + "; " +
			"else printf 'MISSING %s\\n' " + quoted + "; fi; ")
	}
	// 第一性原理：acli 的 zip 退出码 14(ZE_WRITE)/15(ZE_CREAT) 只可能是四类硬原因——
	// 块空间耗尽、inode 耗尽、只读挂载、配额限制。采集前的 available_mb 是数分钟前的旧值，
	// 压缩时刻的真实状态必须到失败现场取。三项缺一，就只能把死因停在"写失败"而无法收敛。
	// 路径统一用 logCollectPluginDiskProbe（/sf/data/local）：产物实际写在这里，绝不能用
	// /sf（可能是另一块盘，preflight 曾因此踩坑，见本文件顶部注释）。
	// 全部 2>/dev/null + 末尾 true：任一项取不到就留空，快照绝不制造第二类失败。
	probe := remote.ShellQuote(logCollectPluginDiskProbe)
	builder.WriteString("d=$(df -P " + probe + " 2>/dev/null | tail -n 1); ")
	builder.WriteString("i=$(df -i -P " + probe + " 2>/dev/null | tail -n 1); ")
	builder.WriteString("mnt=$(printf '%s' \"$d\" | awk '{print $6}' 2>/dev/null); ")
	builder.WriteString("opts=$(awk -v m=\"$mnt\" 'm != \"\" && $2 == m {print $4; exit}' /proc/mounts 2>/dev/null); ")
	builder.WriteString("printf 'DISK %s\\n' \"$d\"; ")
	builder.WriteString("printf 'INODE %s\\n' \"$i\"; ")
	builder.WriteString("printf 'MOUNT %s %s\\n' \"$mnt\" \"$opts\"; true")
	return builder.String()
}

// parseFailureSnapshot 把脚本输出解析成 files/disk 两个结构化字段。
func parseFailureSnapshot(output string) ([]map[string]any, map[string]any) {
	files := make([]map[string]any, 0, 3)
	disk := map[string]any{}
	for _, line := range strings.Split(strings.ReplaceAll(output, "\r\n", "\n"), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		switch {
		case strings.HasPrefix(line, "FILE "):
			rest := strings.TrimPrefix(line, "FILE ")
			path, sizeText, _ := strings.Cut(rest, " ")
			size := 0
			_, _ = fmt.Sscan(sizeText, &size)
			files = append(files, map[string]any{"path": path, "exists": true, "empty": false, "size": size})
		case strings.HasPrefix(line, "EMPTY "):
			files = append(files, map[string]any{"path": strings.TrimPrefix(line, "EMPTY "), "exists": true, "empty": true, "size": 0})
		case strings.HasPrefix(line, "MISSING "):
			files = append(files, map[string]any{"path": strings.TrimPrefix(line, "MISSING "), "exists": false, "empty": false, "size": 0})
		case strings.HasPrefix(line, "DISK "):
			disk["raw"] = strings.TrimSpace(strings.TrimPrefix(line, "DISK "))
		case strings.HasPrefix(line, "INODE "):
			// df -i -P 的数据行：Filesystem/Inodes/IUsed/IFree/IUse%/Mounted on。
			// 原样保留，平台据此区分 inode 耗尽（IFree=0）与块空间耗尽（DISK 的 Avail=0）。
			disk["inode"] = strings.TrimSpace(strings.TrimPrefix(line, "INODE "))
		case strings.HasPrefix(line, "MOUNT "):
			// "MOUNT <挂载点> <options>"，两项都可能为空（取不到时留空，不猜测）。
			// options 含 ro 即只读挂载——这是 ZE_WRITE 的另一类死因，必须与空间耗尽分开。
			rest := strings.TrimSpace(strings.TrimPrefix(line, "MOUNT "))
			mountPoint, options, _ := strings.Cut(rest, " ")
			disk["mount_point"] = mountPoint
			if options != "" {
				disk["mount_options"] = options
				for _, option := range strings.Split(options, ",") {
					if option == "ro" {
						disk["read_only"] = true
						break
					}
				}
			}
		}
	}
	return files, disk
}

// reportFailureSnapshot 在任务失败终态上报节点现场。
// 所有失败只留事件，绝不影响主流程；没有证据票据时退化为事件里的原文。
func reportFailureSnapshot(ctx context.Context, s *sshx.SSHSession, cfg EvidenceConfig, reason string) {
	if s == nil {
		return
	}
	output, stderr, _, err := cluster.RunOnHostStreams(s, ctx, "", true, buildFailureSnapshotCommand())
	if err != nil {
		evidence.Emit("WARN", "log_collect.failure_snapshot_failed", "失败现场快照采集失败", cfg.TraceID, cfg.CaseID, cfg.NodeIP, cfg.CustomUI, map[string]any{
			"task_id": cfg.TaskID, "reason": reason, "error": errString(err), "stderr": sshx.TruncateString(stderr, 200),
		})
		return
	}
	files, disk := parseFailureSnapshot(output)
	payload := map[string]any{
		"reason": reason, "host": cfg.NodeIP, "files": files, "disk": disk,
		"collected_at": time.Now().UTC().Format(time.RFC3339),
	}
	if cfg.TaskID == "" || cfg.Ticket == "" || cfg.PlatformURL == "" {
		evidence.Emit("INFO", "log_collect.failure_snapshot_local", "失败现场快照（未配置证据通道，仅落桥日志）", cfg.TraceID, cfg.CaseID, cfg.NodeIP, cfg.CustomUI, map[string]any{
			"task_id": cfg.TaskID, "reason": reason, "files": files, "disk": disk,
		})
		return
	}
	postCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if _, postErr := cfg.PostEvidence(postCtx, cfg.TaskPath("failure-snapshot"), payload, ""); postErr != nil {
		evidence.Emit("WARN", "log_collect.failure_snapshot_post_failed", "失败现场快照上报失败", cfg.TraceID, cfg.CaseID, cfg.NodeIP, cfg.CustomUI, map[string]any{
			"task_id": cfg.TaskID, "reason": reason, "error": postErr.Error(), "files": files, "disk": disk,
		})
	}
}

// reportZipFailureSnapshot 在「插件报告采集完成、但节点上确认没有压缩包」时补采一次现场。
//
// 第一性原理：acli 把"各节点采集完成"直接写进 progress.json 的 completed/100%，
// 但 zip 写盘失败（code 14/15）时根本没有产物——「完成信号」与「产物已生成」是两件事。
// 唯一能定死死因的窗口就是"completed 且确认无包"这一刻：节点目录随时可能被清理，
// 压缩时刻的磁盘/inode/只读挂载状态一旦错过就永久丢失（Q2026122101095 当天两次
// 重采都只留下"包不存在"，死因始终停在 ZE_WRITE 而无法收敛）。
// 本函数只采证据、不做判定（判定由平台侧 LC-COLLECT-003 负责），所以对 P1 上传
// 成功后插件自删包的正常场景同样安全；evidenceOnce 保证每任务只采一次。
func reportZipFailureSnapshot(ctx context.Context, s *sshx.SSHSession, cfg EvidenceConfig, reason string) {
	key := "zip-failure-snapshot:" + cfg.TaskID
	if _, loaded := evidenceOnce.LoadOrStore(key, struct{}{}); loaded {
		return
	}
	reportFailureSnapshot(ctx, s, cfg, reason)
}

// shouldReportZipFailureSnapshot 判断是否需要补采打包失败现场。
//
// 三个输入状态必须严格区分，否则会把正常任务误当失败取证：
//   - nodeState 不是 completed/abnormal：采集还在进行或状态未知，stat 失败是常态，绝不触发；
//   - archiveExists == nil：探测本身失败（命令不可用/通道异常），是"未知"不是"无包"，不触发；
//   - archiveExists == &true：包在盘上（P1 上传前/正常产物），不触发；
//   - nodeState == completed 且 archiveExists == &false：旧插件误报完成但确认无包；
//   - nodeState == abnormal 且 archiveExists == &false：新插件（P0-2）正确写 failed 并报
//     任务失败但确认无包。两态都是 zip 写盘失败形态，都必须补采磁盘/inode/只读挂载现场，
//     否则插件修正误报后反而丢失了 failure_snapshot 与 stderr 互证的唯一窗口
//     （Q2026122101095）。去重在 reportZipFailureSnapshot 里按任务保证只采一次。
func shouldReportZipFailureSnapshot(nodeState string, archiveExists *bool) bool {
	if nodeState != logCollectNodeCompleted && nodeState != logCollectNodeAbnormal {
		return false
	}
	return archiveExists != nil && !*archiveExists
}

// detectLogCollectCreateOutputError 识别 acli create 输出中的确定性业务拒绝行。
//
// 为什么在 exitCode==0 与 exitCode!=0 两侧都要调它：
//   - acli 在部分前置检查失败时（例如 2026-11-25 Q2026112500790：某节点 /sf/data/local
//     可用空间 5.72GB 小于 6GB）会打印明确拒绝提示但以 exit 0 退出；
//   - 在日期越界（Q2026112500714）或离线 IP（Q2026112301741）时以 exit 1 退出，
//     若不解析就会落成泛化 LC-EXEC-003，掩盖具体处置动作。
//
// 严格忽略 acli 自身打印的结构化 JSON 运行日志行（如 cpuset.cpus / vtp-rpc-ssl.pem），
// 防止正常任务被噪音误杀。
func detectLogCollectCreateOutputError(output string) (string, string, bool) {
	cleaned := stripAnsi(output)
	for _, raw := range strings.Split(strings.ReplaceAll(cleaned, "\r\n", "\n"), "\n") {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		// acli 的结构化错误日志形如 `2026/11/25 ... {"@timestamp":...}`，不属于业务拒绝结论。
		if strings.HasPrefix(line, "{") || strings.Contains(line, `"@timestamp"`) {
			continue
		}
		lower := strings.ToLower(line)
		switch {
		case (strings.Contains(line, "可用空间") && (strings.Contains(line, "小于") || strings.Contains(line, "不足"))) ||
			strings.Contains(lower, "no space left on device") ||
			strings.Contains(lower, "insufficient disk space"):
			return logcontract.ErrEnvDiskLow, line, true
		case strings.Contains(line, "不在集群在线") || strings.Contains(lower, "not in online"):
			return logcontract.ErrEnvNodeOffline, line, true
		case strings.Contains(line, "指定日期必须在限制的范围"):
			return logcontract.ErrPlugInvalidDate, line, true
		case logCollectModuleMissing(line):
			return logcontract.ErrPlugModuleMissing, line, true
		}
	}
	return "", "", false
}

const (
	// 逐台健康探测的整体预算：probe 的主超时是 90s，日志服务器 curl 还要占 8~15s。
	// 给安装检查 20s 上限，节点多到探不完时只回传已完成的结论，绝不把整个探测拖超时。
	logCollectHostHealthBudget = 20 * time.Second
	// 单次 probe 最多探 64 台：超过这个规模的集群，逐台明细已无法在面板上读，
	// 前 64 台足以让用户看到"有节点坏"，其余交给 create 前预检逐台阻断。
	logCollectHostHealthLimit = 64
)

// probeLogCollectHostHealth 逐台采集安装完整性，随 probe 回包给前端。
//
// 这是「安装过程中就暴露问题」的入口：不依赖用户先点开始收集。
// 节点清单为空时不做猜测——手填集群里无法枚举目标，等 create 前再逐台校验。
func probeLogCollectHostHealth(s *sshx.SSHSession, ctx context.Context, result *logCollectProbeResult) {
	if s == nil || len(result.Hosts) == 0 {
		return
	}
	targets := make([]string, 0, len(result.Hosts))
	for _, host := range result.Hosts {
		if ip := strings.TrimSpace(host.IP); ip != "" {
			targets = append(targets, ip)
		}
	}
	if len(targets) == 0 {
		return
	}
	if len(targets) > logCollectHostHealthLimit {
		targets = targets[:logCollectHostHealthLimit]
	}
	healthCtx, cancelHealth := context.WithTimeout(ctx, logCollectHostHealthBudget)
	defer cancelHealth()
	command := buildHostHealthCommand(nil)
	localIPs := cluster.LocalAddresses(s, ctx)
	type probeFailure struct{ err error }
	fanout := reconcile.Fanout{Concurrency: cluster.FanoutConcurrency, HostTimeout: -1, BatchMode: true}
	results := fanout.Each(healthCtx, targets, func(ctx context.Context, ip string) reconcile.HostResult {
		output, _, _, err := cluster.RunOnHostStreams(s, ctx, ip, localIPs[ip], command)
		if err != nil {
			return reconcile.HostResult{Host: ip, Value: probeFailure{err: err}}
		}
		return reconcile.HostResult{Host: ip, Value: parseHostHealthOutput(ip, output)}
	})
	health := make([]logCollectHostFinding, 0, len(results))
	for _, item := range results {
		if finding, ok := item.Value.(logCollectHostFinding); ok {
			health = append(health, finding)
		}
	}
	sort.Slice(health, func(i, j int) bool { return health[i].IP < health[j].IP })
	result.HostHealth = health
}
