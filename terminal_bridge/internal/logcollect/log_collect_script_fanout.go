package logcollect

// 收集脚本扇出与终态恢复（单片原语见 log_collect_script.go，本文件只做编排）。
//
// 与 spc 扇出同构，复用 reconcile.Fanout / spcTaskState / 逐台证据结构：
// 写文件、按主机串行、终态还原这三件事的语义完全一致，另起一套只会让两边的
// 失败码与还原时机各自演化。
//
// 差异只有三处，均已在本文件显式处理：
//  1. 目标目录是 script/（spc 是 spc/）；
//  2. 文件名是带扩展名的 code（spc 是 <slot>.json）；
//  3. 节点上可能原本没有这个文件（平台新增脚本），因此备份之外还有 created 标记。

import (
	"bytes"
	"context"
	"fmt"
	"path"
	"strings"
	"terminal_bridge/internal/shared/cluster"
	"terminal_bridge/internal/shared/evidence"
	"terminal_bridge/internal/shared/logcontract"
	"terminal_bridge/internal/shared/models"
	"terminal_bridge/internal/shared/reconcile"
	"terminal_bridge/internal/shared/remote"
	"terminal_bridge/internal/sshx"
	"terminal_bridge/internal/sshx/session"
	"time"
)

// logCollectScriptArchProbeTimeout 是单台架构探测的预算。
// 与 spc 的目录探测同量级：一条 uname 而已，探不动就是节点不通，不能拖住整单。
const logCollectScriptArchProbeTimeout = 20 * time.Second

// logCollectScriptBinaryTimeout 是单份二进制走 stdin 的上传预算。
//
// 与文本分块写入（每条命令 30s）分开给预算：二进制是一次性流式传输，
// 4MB 在慢链路上可能要几分钟，套 30s 会把"传得慢"误判成"写坏了"。
const logCollectScriptBinaryTimeout = 300 * time.Second

// scriptApplySpec 是写入所需的全部输入。
type scriptApplySpec struct {
	TaskID string
	Files  []scriptFile
	// NodeArchs 是逐台探测到的架构（ip -> x86_64/aarch64）。
	//
	// 为什么是逐台而不是全局一个：混部集群里同一批目标可能同时有 x86 与 arm 节点，
	// 用发起节点的架构去代表全部节点，会把错架构的二进制写到部分节点上。
	NodeArchs map[string]string
}

// probeScriptArchs 逐台探测目标节点架构。
//
// 只在"存在架构专属变体"时才调用：纯文本单变体脚本保持零额外往返。
// 任一台探测失败或架构不支持都返回 rejection——**不猜架构**是这条链路的硬约束，
// 装错架构的二进制在节点上只会得到 exec format error，与"文件损坏"无法区分。
func probeScriptArchs(ctx context.Context, s *sshx.SSHSession, targets []string, localIPs map[string]bool,
) (map[string]string, *spcRejection) {
	archs := make(map[string]string, len(targets))
	failed := make([]string, 0)
	unsupported := make([]string, 0)
	command := buildScriptArchProbe()
	for _, ip := range targets {
		local := localIPs[ip]
		hostCtx, cancel := context.WithTimeout(ctx, logCollectScriptArchProbeTimeout)
		output, errOut, _, err := RunSpcOnHostStreams(s, hostCtx, ip, local, command)
		cancel()
		if err != nil {
			failed = append(failed, fmt.Sprintf("%s（%s）", ip, sshx.TruncateString(SpcJoinDiag(output, errOut), 120)))
			continue
		}
		arch, ok := scriptResolveArch(output)
		if !ok {
			// 回显原文比归一化后的值有用：mips/riscv 这类值原样给出去，
			// 用户才能确认到底是"架构不支持"还是"uname 返回了空"。
			raw := firstNonEmpty(strings.TrimSpace(scriptArchRawValue(output)), "空")
			unsupported = append(unsupported, fmt.Sprintf("%s（uname -m=%s）", ip, raw))
			continue
		}
		archs[ip] = arch
	}
	if len(unsupported) > 0 {
		return nil, &spcRejection{
			ErrType: "script_arch_unsupported",
			Message: fmt.Sprintf("以下节点架构不在支持范围（仅 x86_64 / aarch64），无法选择脚本变体：%s",
				strings.Join(unsupported, "、")),
		}
	}
	if len(failed) > 0 {
		return nil, &spcRejection{
			ErrType: "script_arch_probe_failed",
			Message: fmt.Sprintf("未能确认以下节点的架构（不猜架构，直接拒绝下发）：%s", strings.Join(failed, "、")),
		}
	}
	return archs, nil
}

// validateScriptVariants 在写任何文件之前，先证明「每个目标节点都能选出一份变体」。
//
// 为什么要在写之前整体预检：写一台再发现另一台缺变体，就要回滚已经写好的节点，
// 而回滚本身是新的风险动作。缺变体是纯静态事实（脚本库 × 节点架构），
// 完全可以零成本先算清楚。
func validateScriptVariants(files []scriptFile, targets []string, nodeArchs map[string]string) *spcRejection {
	missing := make([]string, 0)
	for _, file := range files {
		for _, ip := range targets {
			if _, err := pickScriptVariant(file.Variants, nodeArchs[ip]); err != nil {
				missing = append(missing, fmt.Sprintf("%s@%s（%v）", file.Code, ip, err))
			}
		}
	}
	if len(missing) == 0 {
		return nil
	}
	return &spcRejection{
		ErrType: "script_arch_missing",
		Message: sshx.TruncateString(fmt.Sprintf(
			"以下脚本缺少目标节点架构的变体，已停止下发（不会退回其它架构）：%s", strings.Join(missing, "、")), 560),
	}
}

// prepareScriptScenario 完成「解析目标主机 + 逐台写入 + 全量校验」，成功才返回现场。
// 任何一台写不进去都回滚并拒绝：节点之间跑不同版本的脚本，产物无法解释。
func prepareScriptScenario(b *session.Hub,
	ctx context.Context, s *sshx.SSHSession, msg models.InMessage, traceID, customUI string,
) (*spcTaskState, *spcRejection) {
	files, rejection := parseScriptFiles(msg)
	if rejection != nil {
		return nil, rejection
	}
	if len(files) == 0 {
		return nil, nil
	}
	taskID := strings.TrimSpace(msg.ExecID)
	if !spcTaskIDRe.MatchString(taskID) {
		return nil, &spcRejection{ErrType: "invalid_task_id", Message: "缺少合法的任务 ID，无法确定脚本备份归属"}
	}

	var hosts []logCollectHostOption
	if value := strings.TrimSpace(msg.IPs); value == "" || strings.EqualFold(value, "all") {
		hosts = SpcNodeList(s, ctx)
	}
	targets, all, err := spcTargetSet(msg.IPs, hosts)
	if err != nil {
		// 与 spc 扇出共用同一个目标解析：清单为空要给「手填 IP」的精确码，
		// 不能因为走的是脚本链路就一律说成「目标主机非法」。
		return nil, &spcRejection{ErrType: spcTargetErrType(err, "script_hosts_unknown"), Message: err.Error()}
	}

	localIPs := SpcLocalAddresses(s, ctx)
	// 架构探测必须在写任何文件之前完成：探测失败要"什么都没写"地拒绝，
	// 而不是写了一半再回滚（回滚本身也是有风险的操作）。
	nodeArchs := map[string]string{}
	if scriptNeedsArchProbe(files) {
		probed, probeRejection := probeScriptArchs(ctx, s, targets, localIPs)
		if probeRejection != nil {
			evidence.Emit("ERROR", "log_collect.script_arch_unresolved", "节点架构未能确认，拒绝下发脚本", traceID, msg.CaseID, msg.NodeIP, customUI, map[string]any{
				"task_id": taskID, "error_type": probeRejection.ErrType, "reason": probeRejection.Message,
			})
			return nil, probeRejection
		}
		nodeArchs = probed
		if rejection := validateScriptVariants(files, targets, nodeArchs); rejection != nil {
			evidence.Emit("ERROR", "log_collect.script_arch_missing", "目标节点存在无变体的架构，拒绝下发脚本", traceID, msg.CaseID, msg.NodeIP, customUI, map[string]any{
				"task_id": taskID, "error_type": rejection.ErrType, "reason": rejection.Message,
				"node_archs": nodeArchs,
			})
			return nil, rejection
		}
	}

	codes := make([]string, 0, len(files))
	digests := make([]string, 0, len(files))
	totalBytes := 0
	for _, file := range files {
		codes = append(codes, file.Code)
		digests = append(digests, file.Code+":"+file.SHA256)
		totalBytes += len(file.Content)
	}
	// Slot/Slots 复用 spcTaskState 的槽位字段承载脚本文件名：
	// 还原时按同一字段逐份重放，不必为脚本再定义一套状态机。
	state := &spcTaskState{
		TaskID:       taskID,
		Slot:         codes[0],
		Slots:        codes,
		Targets:      targets,
		LocalIPs:     localIPs,
		CreatedAt:    time.Now(),
		restoreState: "pending",
		activator:    reconcile.NewActivator(),
	}
	evidence.Emit("INFO", "log_collect.script_fanout_start", "开始把收集脚本写入目标节点", traceID, msg.CaseID, msg.NodeIP, customUI, map[string]any{
		"task_id": taskID, "codes": codes, "digests": digests,
		"hosts_count": len(targets), "ips_all": all, "script_bytes": totalBytes,
		"node_archs": nodeArchs,
	})

	results, writtenSet := applyScriptAll(b, ctx, s, state, scriptApplySpec{
		TaskID: taskID, Files: files, NodeArchs: nodeArchs,
	})
	state.setHosts(results)
	state.written = writtenSet
	state.archs = scriptArchMap(results)

	written, failed := spcClassifyHosts(results)
	// all 模式下不可达视为本轮不参与（与 spc 一致）；点名模式下任何一台失败都拒绝。
	blocking := failed
	if all {
		blocking = make([]spcHostState, 0, len(failed))
		for _, host := range failed {
			if host.ErrorCode != spcErrUnreachable {
				blocking = append(blocking, host)
			}
		}
	}
	if len(blocking) > 0 || written == 0 {
		report := blocking
		if len(report) == 0 {
			report = failed
		}
		errType, code := scriptRejectionCode(report)
		rejection := &spcRejection{
			ErrType: errType,
			Code:    code,
			Message: scriptRejectionMessage(written, len(state.Targets), report),
		}
		restored, restoreFailed := rollbackScriptAll(b, s, state, spcWrittenTargets(results))
		if restoreFailed > 0 {
			rejection.Message = sshx.TruncateString(rejection.Message+
				logcontract.ContractFormat("script_restore_risk", map[string]string{"count": fmt.Sprint(restoreFailed)}), 560)
		}
		evidence.Emit("ERROR", "log_collect.script_fanout_failed", "脚本写入未通过，已回滚并拒绝下发", traceID, msg.CaseID, msg.NodeIP, customUI, map[string]any{
			"task_id": taskID, "codes": codes, "written": written,
			"error_code": code, "error_type": errType,
			"failed_hosts":   spcHostAuditTrail(blocking),
			"restored_hosts": restored,
			"restore_failed": restoreFailed,
			"reason":         rejection.Message,
		})
		return nil, rejection
	}

	spcTaskStore.put(state)
	evidence.Emit("INFO", "log_collect.script_fanout", "收集脚本已写入全部目标节点", traceID, msg.CaseID, msg.NodeIP, customUI, map[string]any{
		"task_id": taskID, "codes": codes, "written": written,
		"failed_hosts": spcHostAuditTrail(failed), "hosts": spcHostAuditTrail(results),
		"node_archs": nodeArchs,
	})
	return state, nil
}

// scriptRejectionCode 把逐台根因收敛成一个主码：码决定用户下一步查什么。
func scriptRejectionCode(failed []spcHostState) (string, string) {
	seen := map[string]bool{}
	for _, host := range failed {
		seen[host.ErrorCode] = true
	}
	if len(seen) == 1 {
		for code := range seen {
			switch code {
			case spcErrUnreachable:
				return code, logcontract.ErrSpcSSHUnreachable
			case "script_dir_missing":
				return code, logcontract.ErrScriptDirMissing
			case "script_backup_failed":
				return code, logcontract.ErrScriptBackupFailed
			case "script_write_failed":
				return code, logcontract.ErrScriptWriteFailed
			case spcErrBusy:
				return code, logcontract.ErrSpcHostBusy
			}
		}
	}
	return "script_aggregate", logcontract.ErrScriptAggregate
}

func scriptRejectionMessage(written, total int, failed []spcHostState) string {
	var builder strings.Builder
	fmt.Fprintf(&builder, "收集脚本写入未通过：目标 %d 台，成功 %d 台", total, written)
	for _, host := range failed {
		fmt.Fprintf(&builder, "；%s %s", host.IP, firstNonEmpty(host.ErrorDetail, host.ErrorCode))
	}
	return sshx.TruncateString(builder.String(), 560)
}

// applyScriptAll 并发把脚本写到全部目标节点（并发上限与主机锁沿用 spcWriteFanout，
// 保证同一台主机上「场景写入」与「脚本写入」不会交错）。
func applyScriptAll(b *session.Hub,
	ctx context.Context, s *sshx.SSHSession, state *spcTaskState, spec scriptApplySpec,
) ([]spcHostState, reconcile.WrittenSet) {
	results, written := spcWriteFanout().WriteAll(ctx, state.Targets, func(ctx context.Context, ip string) reconcile.HostResult {
		host := applyScriptToHost(b, ctx, s, spec, ip, state.LocalIPs[ip], state.activator)
		return reconcile.HostResult{
			Host: host.IP, Written: host.Written,
			ErrorCode: host.ErrorCode, ErrorDetail: host.ErrorDetail, Value: host,
		}
	})
	hosts := make([]spcHostState, 0, len(results))
	for _, result := range results {
		hosts = append(hosts, spcHostFromResult(result))
	}
	return hosts, written
}

// applyScriptToHost 在单台主机上完成目录探测 → 逐脚本备份 → 写入 → 落盘校验。
func applyScriptToHost(b *session.Hub,
	ctx context.Context, s *sshx.SSHSession, spec scriptApplySpec, ip string, local bool, activator *reconcile.Activator,
) spcHostState {
	state := spcHostState{IP: ip, RestoreState: "pending"}

	output, errOut, _, err := RunSpcOnHostStreams(s, ctx, ip, local, buildScriptDirProbe())
	if err != nil {
		state.ErrorCode, state.ErrorDetail = ClassifySpcCommandError(err, SpcJoinDiag(output, errOut), SpcStepDir)
		return state
	}
	dir, dirCode := scriptResolveDir(output)
	if dirCode != "" {
		state.ErrorCode = dirCode
		state.ErrorDetail = "固定脚本目录不存在且无法创建（acli 日志收集插件可能未安装）"
		return state
	}
	state.Dir = dir

	for _, file := range spec.Files {
		fileState := applyScriptFileToHost(b, ctx, s, ip, local, dir, spec.TaskID, spec.NodeArchs[ip], file, activator)
		if len(spec.Files) > 1 {
			state.Slots = append(state.Slots, fileState)
		}
		if len(state.Slots) <= 1 {
			state.Path, state.Backup, state.OriginalSHA = fileState.Path, fileState.Backup, fileState.OriginalSHA
			// 单槽位通道不写 Slots，架构必须上提到主机级，否则还原证据会丢架构。
			state.Arch, state.Binary = fileState.Arch, fileState.Binary
		}
		if fileState.OriginalSHA != "" {
			state.Prepared = true
		}
		if fileState.ErrorCode != "" {
			state.ErrorCode = fileState.ErrorCode
			state.ErrorDetail = fmt.Sprintf("脚本 %s：%s", file.Code, firstNonEmpty(fileState.ErrorDetail, fileState.ErrorCode))
			return state
		}
	}
	state.Written = true
	return state
}

// applyScriptFileToHost 在已探测到的目录里完成一份脚本的完整写入闭环。
//
// nodeArch 是该节点自己的 uname 结果（可能为空：纯 any 变体不需要探测）。
// 选变体在这里而不是更早：只有到这里，"这份脚本要写到哪台节点"才是确定的。
func applyScriptFileToHost(b *session.Hub,
	ctx context.Context, s *sshx.SSHSession, ip string, local bool, dir, taskID, nodeArch string,
	file scriptFile, activator *reconcile.Activator,
) spcHostSlotState {
	state := spcHostSlotState{Slot: file.Code}
	target, pathErr := scriptFilePath(dir, file.Code)
	if pathErr != nil {
		state.ErrorCode = spcErrFileMissing
		state.ErrorDetail = pathErr.Error()
		return state
	}
	backup, backupErr := scriptBackupPath(target, taskID)
	if backupErr != nil {
		state.ErrorCode = "script_backup_failed"
		state.ErrorDetail = backupErr.Error()
		return state
	}
	// 选变体必须早于任何落盘动作：选不出来就这台机器一个字节都不写。
	variant, pickErr := pickScriptVariant(file.Variants, nodeArch)
	if pickErr != nil {
		state.ErrorCode = "script_arch_missing"
		state.ErrorDetail = pickErr.Error()
		return state
	}
	state.Arch = variant.Arch
	marker := target + ".platform." + taskID + ".created"
	state.Path, state.Backup = target, backup

	prepareOut, prepareErrOut, _, prepareErr := RunSpcOnHostStreams(s, ctx, ip, local, buildScriptPrepareCommand(target, backup, marker))
	if prepareErr != nil {
		state.ErrorCode, state.ErrorDetail = ClassifySpcCommandError(prepareErr, SpcJoinDiag(prepareOut, prepareErrOut), SpcStepBackup)
		state.ErrorCode = "script_backup_failed"
		return state
	}
	if !spcMarkerHas(prepareOut, "SCRIPT_PREPARE_OK") {
		state.ErrorCode = "script_backup_failed"
		state.ErrorDetail = SpcOutputTail(SpcJoinDiag(prepareOut, prepareErrOut), 2, 200)
		return state
	}
	state.OriginalSHA = scriptMarkerField(prepareOut, "orig")

	// 二进制与文本是两条物理通道：文本走 argv 分块（内容可读、可 diff），
	// 二进制只能走 stdin（argv 通道按 UTF-8 字符切分，会破坏 ELF 字节序列）。
	if variant.Binary {
		state.Binary = true
		if code, detail := writeScriptBinaryToHost(b, ctx, s, ip, local, target, backup, marker, variant); code != "" {
			state.ErrorCode, state.ErrorDetail = code, detail
			return state
		}
	} else {
		commands := buildScriptWriteCommands(target, backup, marker, string(variant.Content))
		for index, command := range commands {
			writeOut, writeErrOut, _, writeErr := RunSpcOnHostStreams(s, ctx, ip, local, command)
			if writeErr != nil {
				state.ErrorCode, state.ErrorDetail = ClassifySpcCommandError(writeErr, SpcJoinDiag(writeOut, writeErrOut), SpcStepWrite)
				state.ErrorCode = "script_write_failed"
				return state
			}
			if reason := scriptFailureReason(writeOut); reason != "" {
				state.ErrorCode = "script_write_failed"
				state.ErrorDetail = fmt.Sprintf("第 %d/%d 块 %s；%s", index+1, len(commands), reason,
					SpcOutputTail(SpcJoinDiag(writeOut, writeErrOut), 2, 200))
				return state
			}
			if index == len(commands)-1 && !spcMarkerHas(writeOut, "__ACLI_WRITE_OK") {
				state.ErrorCode = "script_write_failed"
				state.ErrorDetail = "落盘校验未通过（未拿到写入成功标记）"
				return state
			}
		}
	}
	state.Written = true
	// 只有真正写成功才进入可回滚集合：备份名按任务隔离。
	activator.Register(reconcile.WriteEntry{Path: target, BackupPath: backup})
	return state
}

// writeScriptBinaryToHost 用 stdin 通道把二进制落到节点，失败返回 (根因码, 明细)。
//
// 为什么必须包 cluster.BuildSSHCommand：stdin 通道属于**当前会话**，远端节点要靠
// 跳板侧那条 ssh 把 stdin 原样转发给远端 cat。不包 ssh 就只写到发起节点自己身上，
// 其余节点会静默保留旧脚本（这是本功能最初要消灭的"看起来成功了"）。
//
// 校验协议与安装包/插件脚本同源（填充 → 摘要/体积校验 → 原子 mv → 0755），
// 因此结论仍是可机器判定的 WriteResult，而不是靠人看文案猜成没成。
func writeScriptBinaryToHost(b *session.Hub, ctx context.Context, s *sshx.SSHSession,
	ip string, local bool, target, backup, marker string, variant scriptVariant,
) (string, string) {
	tmpPath := target + ".tmp"
	spec := scriptBinaryWriteSpec(target, tmpPath, variant.Content)
	command := remote.BuildWriteCommand(spec)
	if !local {
		command = cluster.BuildSSHCommand(ip, command)
	}
	writeCtx, cancel := context.WithTimeout(ctx, logCollectScriptBinaryTimeout)
	defer cancel()
	stdout, exitCode, err := sshx.NewSSHRunner(s).WriteStdin(writeCtx, command, bytes.NewReader(variant.Content))
	result := remote.ParseWriteOutput(stdout)
	result.ExitCode = exitCode
	if writeCtx.Err() != nil {
		// 超时：远端 cat 可能已写出半份 tmp，甚至已被 mv 到正式路径。
		// tmp 由下一次写前自愈清掉，但正式路径必须立刻还原，
		// 否则任务被拒绝后节点还在跑一份平台不承认的脚本。
		_, detail := restoreScriptAfterWriteFailure(b, s, ip, local, target, backup, marker)
		return "script_write_failed", sshx.TruncateString(fmt.Sprintf("二进制传输超时（%s，%d 字节）%s",
			logCollectScriptBinaryTimeout, len(variant.Content), detail), 560)
	}
	// exitCode<0 表示通道异常（会话断了/没拿到退出码）：此时 stdout 里的结论不可信，
	// 不能因为"没看到失败标记"就当成功。
	if exitCode < 0 {
		_, detail := restoreScriptAfterWriteFailure(b, s, ip, local, target, backup, marker)
		return "script_write_failed", sshx.TruncateString(fmt.Sprintf("二进制写入通道异常：%v%s", err, detail), 560)
	}
	if _, verifyErr := remote.VerifyWrite(spec, result); verifyErr != nil {
		// 校验失败：把可能的正式文件换回原件，别留残片给 acli 执行。
		if code, detail := restoreScriptAfterWriteFailure(b, s, ip, local, target, backup, marker); code != "" {
			return "script_write_failed", fmt.Sprintf("%s；%s", verifyErr.Error(), detail)
		}
		return "script_write_failed", verifyErr.Error()
	}
	return "", ""
}

// restoreScriptAfterWriteFailure 在一次写入失败后立刻把该文件换回原件。
//
// 与任务终态还原复用同一条命令：写入失败的机器必须"看起来没写过"，
// 否则任务被拒绝后节点上还留着平台内容，下次任务的备份会把平台内容当原件存下来。
//
// 同时清掉 `target.tmp`：二进制是流式写的，超时/断链会留下最多 4MB 的残片。
// 只靠"下一次写前自愈"清理是不够的——如果这个脚本之后不再下发，残片会永久占盘，
// 而插件目录所在分区正是历史上被写满过的那个分区。
func restoreScriptAfterWriteFailure(b *session.Hub, s *sshx.SSHSession,
	ip string, local bool, target, backup, marker string,
) (string, string) {
	ctx, cancel := context.WithTimeout(context.Background(), spcRestoreActionBudget)
	defer cancel()
	command := fmt.Sprintf("%s; rm -f %s", buildScriptRestoreCommand(target, backup, marker),
		remote.ShellQuote(target+".tmp"))
	output, errOut, _, err := RunSpcOnHostStreams(s, ctx, ip, local, command)
	if err != nil {
		return "script_restore_failed", SpcOutputTail(SpcJoinDiag(output, errOut), 2, 200)
	}
	if !spcMarkerHas(output, "SCRIPT_RESTORE_OK") && !spcMarkerHas(output, "SCRIPT_RESTORE_SKIP") {
		return "script_restore_failed", SpcOutputTail(SpcJoinDiag(output, errOut), 2, 200)
	}
	return "", ""
}

// scriptMarkerField 从 SCRIPT_ 开头的回显行里取 key=value。
func scriptMarkerField(output, key string) string {
	for _, line := range strings.Split(strings.ReplaceAll(output, "\r", ""), "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "SCRIPT_") {
			continue
		}
		for _, field := range strings.Fields(line) {
			if parts := strings.SplitN(field, "=", 2); len(parts) == 2 && parts[0] == key {
				return parts[1]
			}
		}
	}
	return ""
}

// scriptFailureReason 汇总写入失败原因：既认本层 SCRIPT_WRITE_FAIL，也认 remote 写入协议的标记。
func scriptFailureReason(output string) string {
	for _, line := range strings.Split(strings.ReplaceAll(output, "\r", ""), "\n") {
		line = strings.TrimSpace(line)
		if strings.Contains(line, "SCRIPT_WRITE_FAIL") {
			for _, field := range strings.Fields(line) {
				if strings.HasPrefix(field, "reason=") {
					return strings.TrimPrefix(field, "reason=")
				}
			}
			return "write_failed"
		}
		if strings.Contains(line, "__ACLI_WRITE_FAIL") {
			reason := strings.TrimSpace(line[strings.Index(line, "__ACLI_WRITE_FAIL")+len("__ACLI_WRITE_FAIL"):])
			if reason == "" {
				reason = "write_failed"
			}
			return reason
		}
	}
	return ""
}

// rollbackScriptAll 回滚本次已写入的节点（拒绝路径专用，幂等）。
func rollbackScriptAll(b *session.Hub, s *sshx.SSHSession, st *spcTaskState, targets []string) (int, int) {
	if st == nil || len(targets) == 0 {
		return 0, 0
	}
	ctx, cancel := context.WithTimeout(context.Background(), spcRestoreActionBudget)
	defer cancel()
	results := restoreScriptHosts(b, ctx, s, spcRestorePlan{
		Slot: st.Slot, Slots: st.Slots, TaskID: st.TaskID, Targets: targets,
		LocalIPs: st.LocalIPs, Dirs: st.dirs(), Archs: st.archs,
	})
	return spcCountRestore(results)
}

// restoreScriptHosts 并发恢复全部目标节点（不占主机锁：还原是幂等 cp/rm）。
func restoreScriptHosts(b *session.Hub, ctx context.Context, s *sshx.SSHSession, plan spcRestorePlan) []spcHostState {
	results := spcRestoreFanout().Each(ctx, plan.Targets, func(ctx context.Context, ip string) reconcile.HostResult {
		return spcRestoreResult(restoreScriptOnHost(b, ctx, s, plan, ip))
	})
	hosts := make([]spcHostState, 0, len(results))
	for _, result := range results {
		hosts = append(hosts, spcRestoreHostFromResult(result))
	}
	return hosts
}

func restoreScriptOnHost(b *session.Hub, ctx context.Context, s *sshx.SSHSession, plan spcRestorePlan, ip string) spcHostState {
	state := spcHostState{IP: ip}
	local := plan.LocalIPs[ip]
	dir := plan.Dirs[ip]
	if dir == "" {
		dir = scriptDeployDir
	}
	state.Dir = dir

	codes := plan.Slots
	if len(codes) == 0 && plan.Slot != "" {
		codes = []string{plan.Slot}
	}
	restored, skipped, failed := 0, 0, 0
	firstErr := ""
	for _, code := range codes {
		fileState := restoreScriptFileOnHost(b, ctx, s, ip, local, dir, plan.TaskID, code)
		if arch := plan.Archs[ip][code]; arch != "" {
			fileState.Arch = arch
		}
		if len(codes) > 1 {
			state.Slots = append(state.Slots, fileState)
		}
		if len(state.Slots) <= 1 {
			state.Path, state.Backup = fileState.Path, fileState.Backup
		}
		switch fileState.RestoreState {
		case "restored":
			restored++
		case "skipped":
			skipped++
		default:
			failed++
			if firstErr == "" {
				firstErr = firstNonEmpty(fileState.RestoreError, logcontract.ErrScriptRestoreFailed)
				state.ErrorDetail = fileState.ErrorDetail
			}
		}
	}
	switch {
	case failed > 0:
		state.RestoreState = "failed"
		state.RestoreError = firstErr
	case restored > 0:
		state.RestoreState = "restored"
	default:
		state.RestoreState = "skipped"
	}
	return state
}

// restoreScriptFileOnHost 恢复一份脚本：备份不存在返回 skipped，幂等重放不误报。
func restoreScriptFileOnHost(b *session.Hub,
	ctx context.Context, s *sshx.SSHSession, ip string, local bool, dir, taskID, code string,
) spcHostSlotState {
	state := spcHostSlotState{Slot: code}
	target, pathErr := scriptFilePath(dir, code)
	if pathErr != nil {
		state.RestoreState = "failed"
		state.RestoreError = spcErrFileMissing
		state.ErrorDetail = pathErr.Error()
		return state
	}
	backup, backupErr := scriptBackupPath(target, taskID)
	if backupErr != nil {
		state.RestoreState = "failed"
		state.RestoreError = "script_backup_failed"
		state.ErrorDetail = backupErr.Error()
		return state
	}
	marker := target + ".platform." + taskID + ".created"
	state.Path, state.Backup = target, backup

	output, errOut, _, err := RunSpcOnHostStreams(s, ctx, ip, local, buildScriptRestoreCommand(target, backup, marker))
	if err != nil {
		state.RestoreState = "failed"
		state.RestoreError = "script_restore_failed"
		state.ErrorDetail = SpcOutputTail(SpcJoinDiag(output, errOut), 2, 200)
		return state
	}
	switch {
	case spcMarkerHas(output, "SCRIPT_RESTORE_OK"):
		state.RestoreState = "restored"
	case spcMarkerHas(output, "SCRIPT_RESTORE_SKIP"):
		state.RestoreState = "skipped"
	default:
		state.RestoreState = "failed"
		state.RestoreError = "script_restore_failed"
		state.ErrorDetail = SpcOutputTail(SpcJoinDiag(output, errOut), 2, 200)
	}
	return state
}

// watchScriptRestore 在任务终态把脚本换回原件。
//
// 与 spc 一样不把恢复完全交给平台：平台轮询只在页面打开时发生，
// bridge 是常驻进程，才是节点文件状态的最终责任方。
func watchScriptRestore(b *session.Hub, s *sshx.SSHSession, st *spcTaskState, traceID, caseID, nodeIP, customUI string) {
	go func() {
		defer func() {
			if recovered := recover(); recovered != nil {
				evidence.Emit("ERROR", "log_collect.script_restore_panic", "脚本恢复协程异常退出", traceID, caseID, nodeIP, customUI, map[string]any{
					"task_id": st.TaskID, "panic": fmt.Sprint(recovered),
				})
			}
		}()
		deadline := time.Now().Add(spcRestoreMaxWait)
		idlePolls, failPolls := 0, 0
		for {
			time.Sleep(spcRestorePollInterval)
			if s == nil || s.IsClosed() {
				restoreScriptTask(b, s, st, "session_closed", traceID, caseID, nodeIP, customUI)
				return
			}
			s.MarkBusy()
			pollCtx, cancel := context.WithTimeout(context.Background(), logCollectProgressTimeout)
			output, exitCode, err := s.RunQuickCommand(pollCtx, logCollectAcliInvoke("log_collect progress"))
			cancel()
			if err != nil || exitCode != 0 {
				failPolls++
				if failPolls >= spcRestoreFailPolls {
					evidence.Emit("WARN", "log_collect.script_restore_abandon", "进度连续不可用，脚本恢复交给平台兜底", traceID, caseID, nodeIP, customUI, map[string]any{
						"task_id": st.TaskID, "error": errString(err), "exit_code": exitCode,
					})
					return
				}
				continue
			}
			failPolls = 0
			progress := ParseLogCollectProgress(output)
			nodeState := classifyLogCollectNodeState(progress)
			st.noteState(nodeState)
			if nodeState == logCollectNodeNone {
				idlePolls++
			} else {
				idlePolls = 0
			}
			if due, reason := spcRestoreDue(nodeState, st.hasRun(), idlePolls); due {
				restoreScriptTask(b, s, st, reason, traceID, caseID, nodeIP, customUI)
				return
			}
			if time.Now().After(deadline) {
				restoreScriptTask(b, s, st, "timeout", traceID, caseID, nodeIP, customUI)
				return
			}
		}
	}()
}

// restoreScriptTask 执行一次脚本还原并落日志；beginRestore 保证同任务只跑一次。
func restoreScriptTask(b *session.Hub, s *sshx.SSHSession, st *spcTaskState, reason, traceID, caseID, nodeIP, customUI string) {
	if st == nil || !st.beginRestore() {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), spcRestoreActionBudget)
	defer cancel()
	// 只还原真正写入过的节点：没写过的节点若「无备份但目标存在」，
	// 按 created 语义会被当成平台新建文件删掉，那是误删用户文件。
	results := restoreScriptHosts(b, ctx, s, spcRestorePlan{
		Slots: st.Slots, TaskID: st.TaskID, Targets: st.writtenTargets(),
		LocalIPs: st.LocalIPs, Dirs: st.dirs(), Archs: st.archs,
	})
	restored, failed := spcCountRestore(results)
	status := "success"
	level := "INFO"
	if failed > 0 {
		status = "failed"
		level = "WARN"
	}
	st.finishRestore(status, reason, results)
	evidence.Emit(level, "log_collect.script_restore", "收集脚本恢复结果", traceID, caseID, nodeIP, customUI, map[string]any{
		"task_id": st.TaskID, "codes": st.Slots, "trigger": reason,
		"restored": restored, "failed": failed, "hosts_count": len(results),
		"hosts": spcHostAuditTrail(results),
	})
}

// handleScriptRestore 处理平台显式发起的 restore_script（bridge 重启后的兜底）。
// 内存态可能已经没了：仍按「固定目录 + 拼备份名」恢复；备份/标记都不存在时返回 skipped。
func handleScriptRestore(b *session.Hub, ctx context.Context, s *sshx.SSHSession, msg models.InMessage) (map[string]any, string, string) {
	taskID := strings.TrimSpace(msg.ExecID)
	if !spcTaskIDRe.MatchString(taskID) {
		return nil, "invalid_task_id", "缺少合法的任务 ID，无法定位脚本备份"
	}
	state := spcTaskStore.get(taskID)

	codes := append([]string(nil), msg.ScriptCodes...)
	if len(codes) == 0 && state != nil {
		codes = append(codes, state.Slots...)
	}
	for _, code := range codes {
		if !scriptCodeRe.MatchString(code) {
			return nil, "invalid_script", fmt.Sprintf("非法的脚本相对路径：%s", code)
		}
	}

	plan := spcRestorePlan{TaskID: taskID, Slots: codes}
	if state != nil {
		plan.Targets = state.writtenTargets()
		plan.LocalIPs = state.LocalIPs
		plan.Dirs = state.dirs()
		plan.Archs = state.archs
	}
	if len(plan.Targets) == 0 {
		var hosts []logCollectHostOption
		if value := strings.TrimSpace(msg.IPs); value == "" || strings.EqualFold(value, "all") {
			hosts = SpcNodeList(s, ctx)
		}
		targets, _, err := spcTargetSet(msg.IPs, hosts)
		if err != nil {
			return nil, spcTargetErrType(err, "script_hosts_unknown"), err.Error()
		}
		plan.Targets = targets
		plan.LocalIPs = SpcLocalAddresses(s, ctx)
	}

	results := restoreScriptHosts(b, ctx, s, plan)
	restored, failed := spcCountRestore(results)
	status := "success"
	if failed > 0 {
		status = "failed"
	}
	if state != nil {
		state.finishRestore(status, "", results)
	}
	logData := map[string]any{
		"task_id":               taskID,
		"script_codes":          codes,
		"script_restore_status": status,
		"script_hosts":          spcPersistHosts(results),
		"restored_count":        restored,
		"failed_count":          failed,
	}
	if failed > 0 {
		return logData, "script_restore_failed", fmt.Sprintf("%d 台节点未能恢复原脚本，需人工核对节点上的备份文件", failed)
	}
	return logData, "", ""
}

// scriptArchMap 从逐台写入结果里提取「ip → (code → arch)」，供还原阶段回填证据。
//
// 只记写入成功的槽位：没用到的架构不该出现在还原证据里，否则"这台收的是哪份"
// 会被未写入的候选架构污染。
func scriptArchMap(hosts []spcHostState) map[string]map[string]string {
	out := make(map[string]map[string]string, len(hosts))
	for _, host := range hosts {
		byCode := map[string]string{}
		for _, slot := range host.Slots {
			if slot.Written && slot.Arch != "" {
				byCode[slot.Slot] = slot.Arch
			}
		}
		// 单槽位通道的架构写在主机级字段上（Slots 为空）。
		if len(byCode) == 0 && host.Written && host.Arch != "" {
			byCode[scriptCodeOfPath(host.Path)] = host.Arch
		}
		if len(byCode) > 0 {
			out[host.IP] = byCode
		}
	}
	return out
}

// scriptCodeOfPath 从目标路径反取 code（还原证据只需要一个可读标识）。
func scriptCodeOfPath(target string) string {
	const prefix = "/script/"
	if index := strings.Index(target, prefix); index >= 0 {
		return target[index+len(prefix):]
	}
	return path.Base(target)
}

// scriptUsedCodes 是日志字段助手：nil 状态返回 nil，避免日志里出现 null 与 [] 两种空值。
func scriptUsedCodes(st *spcTaskState) []string {
	if st == nil {
		return nil
	}
	return st.Slots
}
