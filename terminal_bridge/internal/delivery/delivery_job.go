package delivery

// 日志包交付作业（P2 中转）：可恢复、可续传、与浏览器解耦。
//
// 第一性原理
// ----------
// 一次交付只有三件事会变：**已拉多少字节**、**已传哪些分片**、**现在处于哪个阶段**。
// 只要这三件事能落盘并在重启后读回，交付就能从任意中断点继续；
// 至于"谁在驱动它"（浏览器/bridge），只是执行权问题，不该影响状态本身。
//
// 因此这里把状态从 goroutine 内存搬到磁盘，执行权交给单例 runner。
//
// 对抗性审查
// ----------
//  1. 平台任务状态与 job 文件不一致 → 恢复时先查平台任务，平台已 completed 则直接归档；
//  2. 本地临时包丢失 → 从 0 重拉，但已传分片仍按平台 uploaded_parts 跳过；
//  3. 分片令牌过期 → complete 前若 401，标记 needs_reauth 交前端续签，不静默重试；
//  4. 采集未完成就拉包 → 阶段机强制 waiting_collect，且只读 progress，绝不 cancel。

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"terminal_bridge/internal/shared/uplink"
)

// 交付模式。由平台/前端在 delivery_submit 中显式声明，bridge 不猜。
const (
	// deliveryModeCollect 默认：对应"采集刚发起，等它写完再搬"。
	deliveryModeCollect = "collect"
	// deliveryModeDirect 补交付：源包已由上一次采集产出，跳过 progress 直接搬。
	deliveryModeDirect = "direct"
)

// deliveryModeIsDirect 判定本次交付是否为"补交付"。
//
// 只认显式声明：空值/未知值一律按 collect 处理，因为 collect 会先读一遍 progress
// 再动手，是更保守的一侧。反过来"猜成 direct"会在采集尚未写完时把半截包搬走。
// 单独抽成函数是为了让这条约定能被单测锁住——它是"已采集完成可直接上传"的入口开关。
func deliveryModeIsDirect(mode string) bool {
	return strings.EqualFold(strings.TrimSpace(mode), deliveryModeDirect)
}

// deliveryPhase 是交付阶段。顺序即推进顺序，恢复时按它决定从哪继续。
type deliveryPhase string

const (
	phaseWaitingCollect deliveryPhase = "waiting_collect" // 等 acli 采完（只读 progress）
	phasePulling        deliveryPhase = "pulling"         // HCI → bridge 本地
	phaseUploading      deliveryPhase = "uploading"       // 本地 → 平台分片
	phaseCompleting     deliveryPhase = "completing"      // 合并 + 触发代传
	// phaseRetrying 是"失败但后台会自动重排"的中间态，**不是终态**。
	//
	// 为什么必须与 phaseFailed 分开：两者长期共用 failed，而前端拿到 status 后
	// 「见到 failed 即判死」并回写 delivery_status=failed；与此同时 bridge 正在
	// 退避重排、把包继续传上去。结果是同一时刻三份状态互相打脸：界面说失败、
	// 平台记 failed、字节其实已经落盘。中间态必须能被外部看见但不能被当成结论。
	phaseRetrying deliveryPhase = "retrying"
	phaseDone     deliveryPhase = "done"
	phaseFailed   deliveryPhase = "failed"
)

// terminalPhase 判断是否终态（终态不再自动重试）。
func (p deliveryPhase) terminal() bool {
	return p == phaseDone || p == phaseFailed
}

// normalizeDeliveryPhase 把中间态归一化成"可以继续执行"的阶段，并拒绝推进终态。
//
// 抽成纯函数是为了能被单测锁住：它是"作业会不会被误标成功"的唯一闸门。
// 历史缺陷：phase 为 failed 时 switch 没有任何 case 命中，控制流直接掉到
// `job.Phase = phaseDone`，于是"还没拉到第一个字节就失败"的作业会被标记成
// 交付成功——比失败更危险，因为不会再有任何重试。
func normalizeDeliveryPhase(job *deliveryJob) (deliveryPhase, error) {
	switch job.Phase {
	case phaseWaitingCollect, "":
		return phaseWaitingCollect, nil
	case phasePulling, phaseUploading, phaseCompleting:
		return job.Phase, nil
	case phaseRetrying:
		// 重排入口不带"上次卡在哪"，按已产生的进度反推：有分片说明已进入上传，
		// 包已拉满说明不该再碰节点，有部分字节才是没拉完，否则从头再来。
		// 四个分支都可重入。
		switch {
		case len(job.UploadedParts) > 0:
			return phaseUploading, nil
		case job.SourceSize > 0 && job.PulledBytes >= job.SourceSize:
			// "有字节"不等于"没拉完"。把已拉满的作业归成 pulling，会让一次纯上传
			// 失败的重试去要求 SSH 会话；会话一旦被空闲租约回收就变成 needs_reauth
			// 终态（2026-10-28 现场：2,122,094,416 字节已拉满、0 片上传成功，
			// 只因平台 502 重试就被判 pulling → 会话不存在 → failed，而本地副本完好）。
			return phaseUploading, nil
		case job.PulledBytes > 0:
			return phasePulling, nil
		default:
			return phaseWaitingCollect, nil
		}
	case phaseDone, phaseFailed:
		return job.Phase, fmt.Errorf("作业已处于终态 %s，拒绝推进", job.Phase)
	default:
		return job.Phase, fmt.Errorf("未知交付阶段 %q，拒绝推进", job.Phase)
	}
}

// deliveryJob 是一次交付的完整事实。字段刻意扁平，便于人工 cat 文件排障。
type deliveryJob struct {
	JobID       string        `json:"job_id"`
	TaskID      string        `json:"task_id"`
	CaseID      string        `json:"case_id"`
	NodeIP      string        `json:"node_ip"`
	SourcePath  string        `json:"source_path"`
	LocalPath   string        `json:"local_path"`
	PlatformURL string        `json:"platform_url"`
	UploadToken string        `json:"upload_token"`
	Phase       deliveryPhase `json:"phase"`
	// SourceSize 为 0 表示尚未 stat 成功（恢复时重新量一次）。
	SourceSize int64 `json:"source_size"`
	// SubmittedSize 是「提交那一刻平台上传会话认定的包字节数」，只写一次、永不覆盖。
	//
	// 为什么要和 SourceSize 分开：SourceSize 会在拉取阶段被节点上的真实大小覆盖
	// （历史注释：\"用旧值会把末片长度算错\"），一旦覆盖就再也无法回答
	// \"平台会话跟本地这个文件还是不是同一个包\"。2026-10-30 Q2026103000994 正是
	// 这个盲区：提交时 69,010,358 字节（9 片），交付期间包被重新生成成
	// 172,261,027 字节，SourceSize 跟着变成新值，upload 按新大小切出 8 MiB 的末片，
	// 平台仍按 69 MB 的会话只允许 1,901,494 字节 → 每片 500，重试 8 轮必然失败，
	// 而界面只显示\"平台返回 HTTP 500（平台暂时不可用）\"。
	// 0 表示老前端未上报，此时不做比对（保持向后兼容）。
	SubmittedSize int64  `json:"submitted_size"`
	PulledBytes   int64  `json:"pulled_bytes"`
	ChunkSize     int64  `json:"chunk_size"`
	PartCount     int    `json:"part_count"`
	UploadedParts []int  `json:"uploaded_parts"`
	Attempt       int    `json:"attempt"`
	LastError     string `json:"last_error"`
	// LastErrorCode 是失败的结构化归因（如 LC-TRANSFER-008 客户机磁盘满）。
	//
	// 为什么不能只靠 LastError 文本：前端要按码决定展示哪条可操作指引，
	// 而"拉取中断（已拉 N 字节）"这类文本既不稳定也无法分支（2026-11-03 现场）。
	LastErrorCode string `json:"last_error_code,omitempty"`
	// LocalDeletedAt 记录本地中转副本被清理的时间（RFC3339）。
	// 空值表示副本仍在盘上；排障时需要区分"交付成功且已清理"与"从没写下来"。
	LocalDeletedAt string `json:"local_deleted_at,omitempty"`
	// NeedsReauth 表示 SSH 凭据或上传令牌已失效，需要前端重新下发后才能继续。
	// 这是明确承认的边界：凭据不能明文落盘，进程重启后必然要重新认证。
	NeedsReauth bool `json:"needs_reauth"`
	// TokenStale 表示**只有平台上传令牌**失效（分片/收尾拿到 401/403），节点连接完好。
	//
	// 为什么必须与 NeedsReauth 分开：两者的处置方向相反。
	// NeedsReauth 要人重新连接 SSH；TokenStale 只需前端向平台续签一次令牌再重提作业，
	// 已传分片全部保留（服务端复用同代际会话）。混在一起时，一次平台侧的令牌失效
	// 会被渲染成"节点连接坏了"，用户重连又触发新的 /deliver 推进代际，越修越坏
	// （2026-12-04 Q2026120400084：02:54 分片 286 401，作业其实传到 444/444）。
	TokenStale bool `json:"token_stale,omitempty"`
	// DeliveryEpoch 是本作业所属的平台会话代际（fencing token 的可读副本）。
	//
	// 它回答的是「这份字节序列属于哪一代会话」：同代续签时不变，平台重建会话时递增。
	// 0 表示平台未上报（老前端），此时不得用它做判据，否则会把续签误判成新会话。
	DeliveryEpoch int `json:"delivery_epoch,omitempty"`
	// Direct 表示"补交付已有包"：源包已由上一次采集产出，不必也不该再等 progress。
	// 交付的充分必要条件只有两条——节点上存在完整包、平台有上传会话；
	// 采集是否仍在跑与"能不能传这个包"没有因果关系。
	Direct bool `json:"direct,omitempty"`
	// Superseded 表示本作业已被同一任务的新上传会话顶替（fencing）。
	//
	// 为什么不能只靠 cancel：2026-11-06 Q2026110601054 中旧作业 15:51:11 已收到
	// "context canceled"，但 runJob 把这个错误当成普通可恢复失败写成 retrying，
	// 退避重排后 15:55:10 又 collect_finished → 拉包 → 落 fatal 并写回平台。
	// 取消只是"通知"，不是"资格"；被顶替的作业必须永久失去重排与写回资格。
	Superseded bool `json:"superseded,omitempty"`
	// TLSInsecure 表示本次交付允许跳过平台证书校验。
	// 平台在客户内网普遍是自签证书，客户机系统根证书库不可能预置它，
	// 不放宽就必然 x509 失败。这里不做全局开关：授权随 job 落盘，
	// 只影响本任务的请求，用户撤销后新 job 自然恢复校验。
	TLSInsecure bool `json:"tls_insecure,omitempty"`
	// Pace 是本作业上一轮收敛出的上传节奏（并发 × 单片预算）。
	//
	// 为什么必须落盘：节奏的收敛依据是"上一轮实测速率"，而重试是跨协程、跨进程
	// （客户机重启后从 store 恢复）发生的。不落盘的话每一轮都从 300 s/并发 2 重新
	// 开始学，弱网下永远学不会——2026-11-06 Q2026110600112 每轮 15 分钟空转、
	// 19/233 片十小时不动，正是"学费每次重交"的结果。
	Pace uplink.Pace `json:"pace,omitempty"`

	// ── 端到端完整性（2026-10-28）────────────────────────────────────────────
	//
	// 第一性原理：能证明"三处是同一份字节"的锚点只能在源端产生。分片哈希只证明
	// 单跳不损坏，证明不了上游是谁；平台自算的 object_sha256 也只能自证。
	// 因此作业必须持有节点侧摘要，并让每一跳向它收敛。
	//
	// SourceSHA256 / SourceMD5 / DigestSource 描述节点侧基线（可能为空 = 节点没有
	// 可用摘要命令，此时整条链只能做传输层校验，状态记 unverified）。
	SourceSHA256 string `json:"source_sha256,omitempty"`
	SourceMD5    string `json:"source_md5,omitempty"`
	DigestSource string `json:"digest_source,omitempty"`
	// LocalSHA256 是本地副本的 SHA-256：complete 时声明给平台做整包比对。
	LocalSHA256 string `json:"local_sha256,omitempty"`
	// Integrity 是本次交付的完整性结论：verified / unverified。
	Integrity     string `json:"integrity,omitempty"`
	IntegrityNote string `json:"integrity_note,omitempty"`

	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

// 完整性结论枚举。刻意只有两个成功态：
//   - verified：节点基线摘要与平台合并结果一致（端到端成立）；
//   - unverified：没拿到基线，只做了传输层校验，不得对外宣称"完整性已校验"。
//
// 校验失败不是一种"状态"，而是错误：作业会停在失败阶段并带上期望/实际值，
// 所以不需要第三个终态值。
const (
	integrityVerified   = "verified"
	integrityUnverified = "unverified"
)

// progress 返回 0-100 的整体进度：拉取占前 50%，上传占后 50%。
func (j *deliveryJob) progress() int {
	switch j.Phase {
	case phaseDone:
		return 100
	case phaseUploading, phaseCompleting:
		if j.PartCount <= 0 {
			return 50
		}
		return 50 + len(j.UploadedParts)*50/j.PartCount
	case phasePulling:
		if j.SourceSize <= 0 {
			return 0
		}
		return int(j.PulledBytes * 50 / j.SourceSize)
	case phaseRetrying:
		// 重试中保留已有进度：把界面打回 0% 会让用户以为"全丢了"，
		// 而实际上已传分片在平台侧、已拉字节在本地，都能续。
		if j.PartCount > 0 && len(j.UploadedParts) > 0 {
			return 50 + len(j.UploadedParts)*50/j.PartCount
		}
		if j.SourceSize > 0 && j.PulledBytes > 0 {
			return int(j.PulledBytes * 50 / j.SourceSize)
		}
		return 0
	default:
		return 0
	}
}

// addUploadedPart 幂等登记已传分片（并发窗口完成顺序不确定，必须去重）。
func (j *deliveryJob) addUploadedPart(part int) {
	for _, existing := range j.UploadedParts {
		if existing == part {
			return
		}
	}
	j.UploadedParts = append(j.UploadedParts, part)
	sort.Ints(j.UploadedParts)
}

// uploadedSet 把切片转成查表结构，避免每片 O(n) 扫描。
func (j *deliveryJob) uploadedSet() map[int]bool {
	set := make(map[int]bool, len(j.UploadedParts))
	for _, part := range j.UploadedParts {
		set[part] = true
	}
	return set
}

// deliveryStore 负责 job 的落盘与恢复。
//
// 写盘用 tmp+rename：客户机随时可能断电/被杀，半截 JSON 会让整个 job 不可读，
// 而"读不出来的 job"等于把数据永久卡死。
type deliveryStore struct {
	mu  sync.Mutex
	dir string
}

func newDeliveryStore(logDir string) *deliveryStore {
	if strings.TrimSpace(logDir) == "" {
		return &deliveryStore{}
	}
	return &deliveryStore{dir: filepath.Join(logDir, "delivery-jobs")}
}

// enabled 表示落盘目录可用；不可用时 job 只能跑在内存里（重启即丢，但功能不退化）。
func (s *deliveryStore) enabled() bool { return s != nil && s.dir != "" }

func (s *deliveryStore) path(jobID string) string {
	return filepath.Join(s.dir, jobID+".json")
}

// save 原子写入：先写 .tmp 再 rename，避免半截文件。
func (s *deliveryStore) save(job *deliveryJob) error {
	if !s.enabled() {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := os.MkdirAll(s.dir, 0o700); err != nil {
		return err
	}
	job.UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
	payload, err := json.MarshalIndent(job, "", "  ")
	if err != nil {
		return err
	}
	path := s.path(job.JobID)
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, payload, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// load 读取单个 job；文件损坏时返回 nil（调用方据此跳过，不阻塞其它 job）。
func (s *deliveryStore) load(jobID string) *deliveryJob {
	if !s.enabled() {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	raw, err := os.ReadFile(s.path(jobID))
	if err != nil {
		return nil
	}
	var job deliveryJob
	if err := json.Unmarshal(raw, &job); err != nil {
		return nil
	}
	return &job
}

// list 扫描目录内所有可恢复的 job（非终态）。
func (s *deliveryStore) list() []*deliveryJob {
	if !s.enabled() {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return nil
	}
	jobs := make([]*deliveryJob, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		raw, readErr := os.ReadFile(filepath.Join(s.dir, entry.Name()))
		if readErr != nil {
			continue
		}
		var job deliveryJob
		if jsonErr := json.Unmarshal(raw, &job); jsonErr != nil {
			continue
		}
		if job.Phase.terminal() {
			continue
		}
		jobs = append(jobs, &job)
	}
	return jobs
}

// listAll 扫描目录内所有 job（含终态）。
//
// 与 list 的差别：本地副本清理器需要知道"这个 zip 属于哪个已交付/已失败的作业"，
// 只读非终态会把已完成的引用当成孤儿——虽然清理结果相同，
// 但 delivered/ttl 的统计会失真，排障时无法解释"这个 GB 级包为什么被删"。
func (s *deliveryStore) listAll() []*deliveryJob {
	if !s.enabled() {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return nil
	}
	jobs := make([]*deliveryJob, 0, len(entries))
	for _, entry := range entries {
		// .json.tmp 不会被误读：原子写的中间文件不以 .json 结尾。
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		raw, readErr := os.ReadFile(filepath.Join(s.dir, entry.Name()))
		if readErr != nil {
			continue
		}
		var job deliveryJob
		if jsonErr := json.Unmarshal(raw, &job); jsonErr != nil {
			continue
		}
		jobs = append(jobs, &job)
	}
	return jobs
}

// purgeOlderThan 清理终态且超期的 job 文件，避免客户机磁盘被历史记录堆满。
func (s *deliveryStore) purgeOlderThan(maxAge time.Duration) int {
	if !s.enabled() {
		return 0
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return 0
	}
	removed := 0
	deadline := time.Now().Add(-maxAge)
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		info, infoErr := entry.Info()
		if infoErr != nil || info.ModTime().After(deadline) {
			continue
		}
		if removeErr := os.Remove(filepath.Join(s.dir, entry.Name())); removeErr == nil {
			removed++
		}
	}
	return removed
}
