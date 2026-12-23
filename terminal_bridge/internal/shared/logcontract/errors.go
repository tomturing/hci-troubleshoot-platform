// Package logcontract 是日志收集错误码的**跨域契约**：常量、元数据与失败文案。
//
// 为什么独立成包：这些码不是 logcollect 的私有实现，而是 acli（安装类）、delivery
// （传输类）、cmd（上报字段）与平台 side（JSON 目录、前端文案）共同承认的契约。
// 改造前 acli 要 import logcollect 才能拿到 LC-INSTALL-*，交付域要 import logcollect
// 才能拿到 LC-TRANSFER-*——包依赖方向由此与"谁产生这个码"无关，只与"谁先实现"有关。
//
// 单一真源仍是 backend/shared/resolution/catalogs/log_collect_error_catalog.json；
// 本包常量与 display_generated.go 都必须与契约 JSON 完全一致，由 errors_test.go 强校验。
//
// 定界原则：
//  1. 谁失败谁出码，禁止跨层改写；
//  2. 一次失败只有一个主码，其余进 causes；
//  3. 不得静默降级（PTY/解析失败必须出码）。
package logcontract

import (
	"context"
	"errors"
)

const (
	ErrEnvArchUnsupported = "LC-ENV-001"
	ErrEnvArchProbeFailed = "LC-ENV-002"
	ErrEnvAcliMissing     = "LC-ENV-003"
	ErrEnvDiskLow         = "LC-ENV-004"
	ErrEnvLogServerDown   = "LC-ENV-005"
	ErrEnvSessionMissing  = "LC-ENV-006"
	ErrEnvSSHAuthFailed   = "LC-ENV-007"
	ErrEnvNodeOffline     = "LC-ENV-008"
	// 节点 shell 缺少 stat/ls：探测结论必须是「无法确认」，且与通道异常分开归因，
	// 否则现场会把它当成「包被删了」或「网络断了」，两条路都指向错误的处理动作。
	ErrEnvProbeCommandMissing = "LC-ENV-009"

	ErrInstallReqFailed = "LC-INSTALL-001"
	ErrInstallDownload  = "LC-INSTALL-002"
	ErrInstallBadStatus = "LC-INSTALL-003"
	ErrInstallUpload    = "LC-INSTALL-004"
	ErrInstallExec      = "LC-INSTALL-005"
	ErrInstallVerify    = "LC-INSTALL-006"
	// 落盘校验不符：节点上的字节数与本地事实不一致（半包、被同名覆盖、中转污染）。
	// 必须与 004 区分：004 是"没传完"，007 是"传完了但不是同一个东西"。
	ErrInstallChecksum = "LC-INSTALL-007"
	// 下载不完整：实际收到的字节数与 Content-Length 不一致。
	ErrInstallTruncated = "LC-INSTALL-008"
	// 同一会话的安装包传输正在进行中：并发重试会各自写同一目标路径，
	// 历史现场因此出现过"包不对"。此码显式拒绝，而不是让它们互相覆盖。
	ErrInstallBusy = "LC-INSTALL-009"
	// 安装器 exit 0 但内置插件未落盘：集群分发可能静默留下空目录，
	// 带着它采集必然失败（Q2026112300134）。
	//
	// 2026-12-02 起也覆盖「插件目录半残」：plugin/manifest 在、但本次所选场景的
	// spc/<slot>.json 不存在（Q2026120200926 的 192.168.20.3）。这类缺失同属安装
	// 不完整，处置动作是重装，不是换专项——必须与 LC-PLUGIN-016 分开。
	ErrInstallPluginIncomplete = "LC-INSTALL-010"
	// 插件目录所在分区空间不足：acli 解压内置插件失败，插件目录停在半残状态。
	// 与 LC-ENV-004 的区别：004 是采集期 acli 拒绝（需要至少 6GB 打包空间），
	// 本码是安装期空间不足（单插件约 100MB、合计约 700MB）。两者处置不同：
	// 004 清空间即可重采，本码必须清理后重装，否则残缺目录不会自愈。
	ErrInstallPluginDiskLow = "LC-INSTALL-011"
	// 本机代理/出口网关在请求到达下载源之前返回异常状态码：源站应用日志里
	// 没有这条请求，责任在客户机网络配置。必须与 003（下载源自身异常）分开，
	// 否则「本机 Clash 返回 502」会被记成 platform 侧故障，处置动作也全错。
	ErrInstallProxyBadStatus = "LC-INSTALL-012"
	// 集群 HCI 版本低于 acli 支持下限（6.3.0）：安装器 exit 0 也可能无法分发插件，
	// 必须在安装前拦截；与安装后校验失败（010）分开，避免误导用户反复重装。
	ErrInstallHciUnsupported = "LC-INSTALL-013"

	// ── ARTIFACT：产物内容体检（按 zip 中央目录事实，不是传输失败）──────────
	// 与 TRANSFER 区分：TRANSFER-001 是「包不存在」，ARTIFACT 是「包在但内容不可用」。
	// 这三个码由平台按 derive_manifest_quality 推导后落 detail.artifact_code，
	// bridge 也用同一份契约常量，避免两侧对「空包/偏小/不可读」各有一套阈值口径。
	ErrArtifactEmpty      = "LC-TRANSFER-012"
	ErrArtifactTooSmall   = "LC-TRANSFER-013"
	ErrArtifactUnreadable = "LC-TRANSFER-014"

	// 采集期告警：交付成功也可能存在，与 delivery_status 正交。
	// 001 是 EIO 写坏 tar 流（包可能不完整），002 是失效链接（个别文件未纳入），
	// 003 是打包阶段写盘失败（包根本没生成，必须重采）。
	ErrCollectIO            = "LC-COLLECT-001"
	ErrCollectPartial       = "LC-COLLECT-002"
	ErrCollectPackageFailed = "LC-COLLECT-003"

	ErrExecPtyRequest = "LC-EXEC-001"
	ErrExecTimeout    = "LC-EXEC-002"
	ErrExecNonZero    = "LC-EXEC-003"
	ErrExecStart      = "LC-EXEC-004"
	ErrExecWait       = "LC-EXEC-005"

	// ── SPC：场景清单分发（create 之前的逐台写入）──────────────────────────
	// 为什么单独成层：失败发生在 bridge 自己的 SSH 写入闭环里，既不是 acli
	// 插件语义（PLUGIN），也不是平台服务（PLATFORM）。混进 EXEC-003 会让
	// 「节点 SSH 不通报错」与「acli 参数写错」共用一个码，用户无法判断该查网络
	// 还是查专项配置（2026-11-12 Q2026110302155 现场）。
	ErrSpcDirMissing     = "LC-SPC-001"
	ErrSpcDirAmbiguous   = "LC-SPC-002"
	ErrSpcBackupFailed   = "LC-SPC-003"
	ErrSpcWriteFailed    = "LC-SPC-004"
	ErrSpcRestoreFailed  = "LC-SPC-005"
	ErrSpcSSHUnreachable = "LC-SPC-006"
	ErrSpcSSHAuthFailed  = "LC-SPC-007"
	ErrSpcSSHTimeout     = "LC-SPC-008"
	ErrSpcFileMissing    = "LC-SPC-009"
	// 多台失败且原因不同时只能给聚合码；逐台原因在 Message 与 detail.spc_hosts 里。
	ErrSpcAggregate = "LC-SPC-010"
	// 主机键互斥（B3）：另一条链路正在同一台上写场景。不是环境故障，
	// 等它完成重试即可，因此 retryable=true，责任在桥侧串行化而非客户。
	ErrSpcHostBusy = "LC-SPC-011"
	// ips=all 时节点枚举返回空：不知道要写哪些节点，就只能停在 create 之前。
	// 此前该分支没有规范码，平台按文案推导又匹配不到规则，最终落到「失败原因未
	// 归因」（LC-PLATFORM-011），客户看到的是平台故障而不是自己该手动填 IP。
	ErrSpcHostsUnknown = "LC-SPC-012"

	// ── SCRIPT：收集脚本覆写（create 之前的逐台写入）──────────────────────────
	// 与 SPC 分开成层：失败点是 script/ 目录与脚本内容，不是场景清单；
	// 混用 LC-SPC-* 会把「清单写坏了」和「脚本写坏了」压成同一个处置动作。
	ErrScriptDirMissing    = "LC-SCRIPT-001"
	ErrScriptBackupFailed  = "LC-SCRIPT-002"
	ErrScriptWriteFailed   = "LC-SCRIPT-003"
	ErrScriptRestoreFailed = "LC-SCRIPT-004"
	ErrScriptAggregate     = "LC-SCRIPT-005"
	// 同名脚本在平台上只上传了部分架构的变体，而本次目标节点里存在没有对应变体的
	// 架构。绝不能退回别的架构：错架构的二进制在节点上只会得到 exec format error，
	// 与"文件损坏"无法区分，处置动作也完全不同（补传变体 vs 查磁盘/查权限）。
	ErrScriptArchMissing = "LC-SCRIPT-006"

	ErrPlugInvalidTicket = "LC-PLUGIN-001"
	ErrPlugInvalidModule = "LC-PLUGIN-002"
	ErrPlugInvalidDate   = "LC-PLUGIN-003"
	ErrPlugInvalidIPs    = "LC-PLUGIN-004"
	ErrPlugInvalidPath   = "LC-PLUGIN-005"
	ErrPlugInvalidURL    = "LC-PLUGIN-006"
	ErrPlugTaskConflict  = "LC-PLUGIN-007"
	ErrPlugTaskNotFound  = "LC-PLUGIN-008"
	ErrPlugProgressDegr  = "LC-PLUGIN-009"
	ErrPlugCollectFailed = "LC-PLUGIN-010"
	ErrPlugCancelFailed  = "LC-PLUGIN-011"
	ErrPlugPartialHosts  = "LC-PLUGIN-012"
	ErrPlugInvalidAction = "LC-PLUGIN-013"
	// spc 清单备份按任务隔离，create 缺合法 exec_id 时桥会拒绝下发；
	// 此前该分支没有规范码，失败记录只剩文案，事后无法自动归因。
	ErrPlugInvalidTaskID = "LC-PLUGIN-014"
	// create 命令退出码为 0，但节点上始终没有任务。与 008（任务不存在/进度查不到）
	// 严格区分：008 是「查询到了一个不存在的任务」，本码是「下发之后根本没建立」，
	// 处置动作完全不同（前者核对任务 ID，后者核对 acli 版本与专项）。
	ErrPlugCreateNotEstablished = "LC-PLUGIN-015"
	// acli 明确回了「收集专项 X 不存在」：平台下发的专项名与节点 acli 内置清单不匹配。
	// 此前落 LC-EXEC-003（泛化非零退出），用户只看到「日志收集失败」，必须单独成码。
	ErrPlugModuleMissing = "LC-PLUGIN-016"

	ErrTransferArchiveMissing = "LC-TRANSFER-001"
	ErrTransferChecksum       = "LC-TRANSFER-002"
	ErrTransferChunkFailed    = "LC-TRANSFER-003"
	ErrTransferResumeFailed   = "LC-TRANSFER-004"
	ErrTransferTooLarge       = "LC-TRANSFER-005"
	// 探测命令本身跑不了（命令不存在/通道异常）：不能说包没了，只能说无法确认。
	// 与 001（包确定不存在）严格区分：混用会让平台对着盘上的包报“已被删除”。
	ErrTransferArchiveProbe = "LC-TRANSFER-006"
	// 客户机本地盘写满：P2 中转必须先整包落地再分片上传，盘满时一个字节都传不出去。
	// 必须与 003（分片上传失败）区分：003 重试可能成功，008 重试只会再写满一次；
	// 也要与 ENV-004（节点侧 /sf/data/local 不足）区分：那是 HCI 节点，这是客户机。
	// 码号避让：LC-TRANSFER-007 已被 main 的 ErrTransferArchiveUnverified 占用。
	ErrTransferLocalDiskFull = "LC-TRANSFER-008"
	// 并发准入：同盘还有其它交付作业未落地，叠加后本地空间不够本次交付。
	// 与 008 的区别：008 是"这台机器本身就没空间了"，清盘即可；
	// 009 是"空间被别的交付作业占着"，等它完成即可，清盘往往无济于事——
	// 混用会把用户引向错误的处置动作（2026-11-03 并发叠加场景）。
	ErrTransferAdmissionExceeded = "LC-TRANSFER-009"
	// 源包仍在写入：acli 进度到 100% 但 zip 未收尾，或提交后包被重新生成。
	// 与 003（分片上传失败）的区别：003 重试有机会成功，010 重试只会追一个
	// 移动的目标；处置动作是"等包大小稳定后重开一次上传会话"。
	ErrTransferSourceStillWriting = "LC-TRANSFER-010"
	// 节点包超出交付时效：按节点本地时间算年龄，通常是上一轮旧产物，
	// 不能当成本轮结果上传。与 008/ENV-004（磁盘空间不足）严格区分：
	// 清盘解决不了旧包，必须校准时间/重新采集或走补交付；因此 retryable=manual。
	ErrTransferSourceStale = "LC-TRANSFER-011"
	// P1 直传后按产物名回查 5888 归档未通过（不存在/大小不一致/时间窗外）。
	// 与 001/006 的区别：001 是包没生成，006 是探测不了，本码是包生成了、
	// 也（据 acli 说）传完了，但落盘侧没有一致的归档件。
	ErrTransferArchiveUnverified = "LC-TRANSFER-007"
	// 交付会话失效：bridge 拿到的 SSH 会话已关闭（僵尸会话），或连续命令 no-session。
	// 区别于 LC-ENV-006（会话"不存在"，需先 ssh_connect）：本码是"会话解析到了但不可用，
	// 甚至落到了另一台节点"。处置同样是重连，但已采集的包与已传分片都保留，
	// 不需要重新采集（2026-11-25 Q2026112500592）。
	ErrDeliverySessionLost = "LC-TRANSFER-015"

	ErrPlatUnauthorized = "LC-PLATFORM-001"
	ErrPlatForbidden    = "LC-PLATFORM-002"
	ErrPlatTransition   = "LC-PLATFORM-003"
	ErrPlatRegression   = "LC-PLATFORM-004"
	ErrPlatDuplicate    = "LC-PLATFORM-005"
	ErrPlatDBDown       = "LC-PLATFORM-006"
	// 日志包上传的平台侧存储故障：目录不可写 / 空间不足。
	// 由 case-service 产生（不是桥侧），但同属 log_collect 错误码体系，
	// 前端按同一个 problem 结构展示，避免出现裸 500。
	ErrPlatStorageUnwritable = "LC-PLATFORM-007"
	ErrPlatStorageLow        = "LC-PLATFORM-008"
	// 交付并发闸门：同一任务已有交付作业在跑时拒绝重复签发。
	// 由 case-service 的 POST /tasks/{id}/deliver 产生。
	ErrPlatDeliveryInFlight = "LC-PLATFORM-009"
	// 与 bridge 的通道断开、节点操作未送达。区别于 EXEC-005（命令已下发但没取回结果）：
	// 本码意味着节点侧没有留下任何任务，重连后重试是安全的。
	ErrPlatChannelLost = "LC-PLATFORM-010"
	// 失败已确认但 error_message 匹配不到任何已知模式（平台保存边界的兜底码）。
	// 它不是"未知错误"的同义词：留空会让失败无法聚合统计，兜底码本身是可观测信号。
	ErrPlatUnattributed = "LC-PLATFORM-011"
	// 平台内部 5xx（非存储、非数据库专项）。区分于 011：原因已知（是我们自己 500），
	// 只是没有更细的分层码，因此可自动重试。
	ErrPlatInternal = "LC-PLATFORM-012"
	// 采集已终态、交付会话却从未被执行（僵尸会话）。区别于 011：这是确定的
	// 交付缺失事实，处置动作明确（补交付），不需要人工归因。
	ErrPlatDeliveryAbandoned = "LC-PLATFORM-013"

	// 旧版 bridge 的判定逻辑误判导致采集失败，由 case-service 在保存边界改判产生。
	// 只用于「版本确旧 + 错误码确属已修复集合」，客户唯一的处置动作是升级 exe。
	ErrBridgeVersionOutdated = "LC-BRIDGE-007"
)

// errorMeta 与 JSON 目录字段一一对应（retryable 统一为字符串：true/false/manual）。
type errorMeta struct {
	Layer     string
	Owner     string
	Retryable string
	Stage     string
}

var logCollectErrorMeta = map[string]errorMeta{
	ErrBridgeVersionOutdated: {"BRIDGE", "customer", "manual", "create"},

	ErrPlatDeliveryInFlight: {"PLATFORM", "customer", "true", "api"},

	ErrEnvArchUnsupported: {"ENV", "customer", "false", "probe"},
	ErrEnvArchProbeFailed: {"ENV", "customer", "true", "probe"},
	ErrEnvAcliMissing:     {"ENV", "customer", "true", "probe"},
	ErrEnvDiskLow:         {"ENV", "customer", "manual", "probe"},
	ErrEnvLogServerDown:   {"ENV", "customer", "manual", "probe"},
	ErrEnvSessionMissing:  {"ENV", "platform", "true", "exec"},
	ErrEnvSSHAuthFailed:   {"ENV", "customer", "manual", "exec"},
	ErrEnvNodeOffline:     {"ENV", "customer", "manual", "collect"},
	// 恢复依赖节点侧放开命令白名单，同会话重试不会自己变好，只能人工处理后重发。
	ErrEnvProbeCommandMissing: {"ENV", "customer", "manual", "package"},

	ErrInstallReqFailed:        {"INSTALL", "platform", "true", "install"},
	ErrInstallDownload:         {"INSTALL", "customer", "true", "install"},
	ErrInstallBadStatus:        {"INSTALL", "platform", "true", "install"},
	ErrInstallUpload:           {"INSTALL", "customer", "true", "install"},
	ErrInstallExec:             {"INSTALL", "customer", "manual", "install"},
	ErrInstallVerify:           {"INSTALL", "product", "manual", "install"},
	ErrInstallChecksum:         {"INSTALL", "customer", "true", "verify"},
	ErrInstallTruncated:        {"INSTALL", "customer", "true", "install"},
	ErrInstallBusy:             {"INSTALL", "platform", "true", "install"},
	ErrInstallPluginIncomplete: {"INSTALL", "customer", "manual", "verify"},
	ErrInstallPluginDiskLow:    {"INSTALL", "customer", "manual", "install"},
	ErrInstallProxyBadStatus:   {"INSTALL", "customer", "true", "install"},
	ErrInstallHciUnsupported:   {"INSTALL", "customer", "manual", "verify"},

	// 产物体检结论属于客户可处理项（放宽范围/换场景重采），不可自动重试：
	// 同样的输入再跑一次只会得到同样的空包。
	ErrArtifactEmpty:      {"TRANSFER", "customer", "manual", "package"},
	ErrArtifactTooSmall:   {"TRANSFER", "customer", "manual", "package"},
	ErrArtifactUnreadable: {"TRANSFER", "customer", "manual", "package"},

	// 采集告警：与交付结论正交，客户需重新收集或反馈支持，不做自动重试。
	ErrCollectIO:            {"COLLECT", "customer", "manual", "package"},
	ErrCollectPartial:       {"COLLECT", "customer", "manual", "package"},
	ErrCollectPackageFailed: {"COLLECT", "customer", "manual", "package"},

	ErrExecPtyRequest: {"EXEC", "customer", "false", "exec"},
	ErrExecTimeout:    {"EXEC", "customer", "true", "exec"},
	ErrExecNonZero:    {"EXEC", "product", "false", "exec"},
	ErrExecStart:      {"EXEC", "customer", "true", "exec"},
	ErrExecWait:       {"EXEC", "customer", "true", "exec"},

	ErrScriptDirMissing:    {"SCRIPT", "customer", "manual", "create"},
	ErrScriptBackupFailed:  {"SCRIPT", "customer", "manual", "create"},
	ErrScriptWriteFailed:   {"SCRIPT", "customer", "manual", "create"},
	ErrScriptRestoreFailed: {"SCRIPT", "customer", "manual", "create"},
	ErrScriptAggregate:     {"SCRIPT", "customer", "manual", "create"},
	ErrScriptArchMissing:   {"SCRIPT", "customer", "manual", "create"},

	ErrSpcDirMissing:     {"SPC", "customer", "manual", "create"},
	ErrSpcDirAmbiguous:   {"SPC", "customer", "manual", "create"},
	ErrSpcBackupFailed:   {"SPC", "customer", "manual", "create"},
	ErrSpcWriteFailed:    {"SPC", "customer", "manual", "create"},
	ErrSpcRestoreFailed:  {"SPC", "customer", "manual", "create"},
	ErrSpcSSHUnreachable: {"SPC", "customer", "manual", "create"},
	ErrSpcSSHAuthFailed:  {"SPC", "customer", "manual", "create"},
	ErrSpcSSHTimeout:     {"SPC", "customer", "true", "create"},
	ErrSpcFileMissing:    {"SPC", "customer", "manual", "create"},
	ErrSpcAggregate:      {"SPC", "customer", "manual", "create"},
	ErrSpcHostBusy:       {"SPC", "platform", "true", "create"},
	// 清单拿不到通常不是客户能自证的配置问题：acli 会把字段类型不一致的
	// 整批节点判废（Q2026113001344 的 alert=integer），手填 IP 是绕行而非修复，
	// 因此归 platform/manual，处置动作由平台与 acli 侧承担。
	ErrSpcHostsUnknown: {"SPC", "platform", "manual", "create"},

	ErrPlugInvalidTicket: {"PLUGIN", "platform", "false", "create"},
	ErrPlugInvalidModule: {"PLUGIN", "platform", "false", "create"},
	ErrPlugInvalidDate:   {"PLUGIN", "platform", "false", "create"},
	ErrPlugInvalidIPs:    {"PLUGIN", "platform", "false", "create"},
	ErrPlugInvalidPath:   {"PLUGIN", "platform", "false", "create"},
	ErrPlugInvalidURL:    {"PLUGIN", "platform", "false", "create"},
	ErrPlugTaskConflict:  {"PLUGIN", "platform", "manual", "create"},
	ErrPlugTaskNotFound:  {"PLUGIN", "platform", "false", "progress"},
	ErrPlugProgressDegr:  {"PLUGIN", "product", "false", "progress"},
	ErrPlugCollectFailed: {"PLUGIN", "customer", "manual", "collect"},
	ErrPlugCancelFailed:  {"PLUGIN", "customer", "true", "cancel"},
	ErrPlugPartialHosts:  {"PLUGIN", "customer", "manual", "collect"},
	ErrPlugInvalidAction: {"PLUGIN", "platform", "false", "create"},
	ErrPlugInvalidTaskID: {"PLUGIN", "platform", "false", "create"},
	// 未建立任务的归 customers：节点 acli 版本/专项是客户侧可核对的。
	ErrPlugCreateNotEstablished: {"PLUGIN", "customer", "manual", "progress"},
	ErrPlugModuleMissing:        {"PLUGIN", "customer", "manual", "create"},

	ErrTransferArchiveMissing: {"TRANSFER", "customer", "manual", "package"},
	ErrTransferChecksum:       {"TRANSFER", "platform", "true", "upload"},
	ErrTransferChunkFailed:    {"TRANSFER", "customer", "true", "upload"},
	ErrTransferResumeFailed:   {"TRANSFER", "platform", "manual", "upload"},
	ErrTransferTooLarge:       {"TRANSFER", "platform", "false", "upload"},
	ErrTransferArchiveProbe:   {"TRANSFER", "customer", "true", "package"},
	// 磁盘满不可自动重试：清盘是人做的事，重试只会在同一位置再失败一次。
	ErrTransferLocalDiskFull: {"TRANSFER", "customer", "manual", "package"},
	// 等其它作业完成即可，不是人手工清盘能解决的；重试同样不会自己变好。
	ErrTransferAdmissionExceeded: {"TRANSFER", "customer", "manual", "package"},
	// 等包写完即可恢复；这不是网络抖动，在同一个会话上重试不会变好。
	ErrTransferSourceStillWriting: {"TRANSFER", "customer", "manual", "package"},
	// 旧包需要人工等本轮采集写完再上传，自动重试只会反复撞旧产物。
	ErrTransferSourceStale: {"TRANSFER", "customer", "manual", "package"},
	// 不可自动重试：P1 成功后插件已删源包，重试没有输入。
	ErrTransferArchiveUnverified: {"TRANSFER", "customer", "false", "upload"},
	// 会话失效可自动重试：bridge 会退避后重建会话；包与已传分片都保留。
	ErrDeliverySessionLost: {"TRANSFER", "customer", "true", "upload"},

	ErrPlatUnauthorized: {"PLATFORM", "platform", "true", "api"},
	ErrPlatForbidden:    {"PLATFORM", "platform", "false", "api"},
	ErrPlatTransition:   {"PLATFORM", "platform", "false", "api"},
	ErrPlatRegression:   {"PLATFORM", "platform", "false", "api"},
	ErrPlatDuplicate:    {"PLATFORM", "platform", "manual", "api"},
	ErrPlatDBDown:       {"PLATFORM", "platform", "true", "api"},

	ErrPlatStorageUnwritable: {"PLATFORM", "platform", "manual", "upload"},
	ErrPlatStorageLow:        {"PLATFORM", "platform", "true", "upload"},
	// 通道断开可重试：节点侧没有留下任务，重连后重发不会产生重复副作用。
	ErrPlatChannelLost: {"PLATFORM", "platform", "true", "api"},
	// 未归因属于平台责任：需要平台侧按 trace_id 回溯补码，不能指望用户重试解决。
	ErrPlatUnattributed: {"PLATFORM", "platform", "manual", "api"},
	// 平台 5xx 多为瞬时：退避重试即可，用户侧无需额外操作。
	ErrPlatInternal: {"PLATFORM", "platform", "true", "api"},
	// 交付缺失但产物通常仍在：补交付可重试，不需要重新采集。
	ErrPlatDeliveryAbandoned: {"PLATFORM", "platform", "true", "api"},
}

// ValidationErrorCode 把参数校验短名映射为规范错误码（短名仍保留在 error_type 中）。
func ValidationErrorCode(errType string) string {
	switch errType {
	case "invalid_ticket":
		return ErrPlugInvalidTicket
	case "invalid_module":
		return ErrPlugInvalidModule
	case "invalid_date":
		return ErrPlugInvalidDate
	case "invalid_ips":
		return ErrPlugInvalidIPs
	case "invalid_path":
		return ErrPlugInvalidPath
	case "invalid_remote_url":
		return ErrPlugInvalidURL
	case "invalid_action":
		return ErrPlugInvalidAction
	case "invalid_task_id":
		return ErrPlugInvalidTaskID
	// SPC 扇出的内部短名 → 规范码。短名仍写进 error_type，便于按「哪一步失败」聚合。
	case "script_dir_missing":
		return ErrScriptDirMissing
	case "script_backup_failed":
		return ErrScriptBackupFailed
	case "script_write_failed":
		return ErrScriptWriteFailed
	case "script_restore_failed":
		return ErrScriptRestoreFailed
	// 缺架构变体不是写盘问题：节点与目录都正常，是平台脚本库没有这份架构的版本。
	// 归到 003 会把用户引向"清磁盘/查权限"，而正确动作是补传变体。
	case "script_arch_missing":
		return ErrScriptArchMissing
	case "script_arch_unsupported":
		return ErrEnvArchUnsupported
	case "script_arch_probe_failed":
		return ErrEnvArchProbeFailed
	case "script_hosts_unknown":
		return ErrPlugInvalidIPs
	case "spc_dir_missing":
		return ErrSpcDirMissing
	case "spc_dir_ambiguous":
		return ErrSpcDirAmbiguous
	// 节点枚举为空与「IP 写错」是两种完全不同的原因：前者要手填 IP 或修节点 acli，
	// 后者是输入非法。spcTargetSet 已用 spcTargetError 分别给出 invalid_ips 与
	// spc_hosts_unknown，这里按短名各自落到精确码，避免把输入错误说成平台故障。
	case "spc_hosts_unknown":
		return ErrSpcHostsUnknown
	case "backup_failed", "backup_mismatch":
		return ErrSpcBackupFailed
	case "write_failed", "write_rejected", "verify_mismatch":
		return ErrSpcWriteFailed
	case "spc_file_missing":
		return ErrSpcFileMissing
	case "host_unreachable":
		return ErrSpcSSHUnreachable
	case "host_auth_failed":
		return ErrSpcSSHAuthFailed
	case "host_timeout":
		return ErrSpcSSHTimeout
	case "host_busy":
		return ErrSpcHostBusy
	case "spc_restore_failed":
		return ErrSpcRestoreFailed
	case "spc_write_failed":
		return ErrSpcAggregate
	case "spc_module_missing":
		// 写入阶段 cp 不到原件，事实是插件文件不完整（安装没落全），
		// 不是 acli 清单里没有该专项。处置是重装，因此归安装不完整；
		// 归 016 会把用户引向"换专项/升级 acli"，重装入口也不会出现。
		return ErrInstallPluginIncomplete
	case "create_not_established":
		return ErrPlugCreateNotEstablished
	default:
		return ""
	}
}

// ExecErrorCode 根据执行错误归类：超时与 PTY 失败必须区分，前者可重试、后者不可。
func ExecErrorCode(err error, exitCode int) string {
	if err != nil && errors.Is(err, context.DeadlineExceeded) {
		return ErrExecTimeout
	}
	if exitCode > 0 {
		return ErrExecNonZero
	}
	if err != nil {
		return ErrExecWait
	}
	return ""
}

// LogCollectErrorFields 返回可直接写入 models.OutMessage 的四个诊断字段。
// 未知码返回空值，调用方仍会保留 error_type 与 message，不阻断主流程。
func LogCollectErrorFields(code string) (layer, owner, retryable string) {
	meta, ok := logCollectErrorMeta[code]
	if !ok {
		return "", "", ""
	}
	return meta.Layer, meta.Owner, meta.Retryable
}
