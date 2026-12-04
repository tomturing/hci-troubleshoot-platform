package delivery

// 上传令牌续签的护栏。
//
// 现场回归（Q2026120400084，2026-12-04）：02:54 分片 286 收到 HTTP 401，
// 桥把它判成「需要重新认证」，前端提示"请重新连接 SSH"，而作业其实一路
// 传到了 444/444。真正发生的事是：服务端每次 /deliver 都推进一次代际
// （fencing token），把正在上传的那个作业的令牌当场作废，于是同一动作
// 重复三次、白传 285 片 ≈ 2.28 GiB。
//
// 这里锁三条约定：
//  1. 续签（同代际、只换令牌串）必须沿用作业与已传分片，不得顶替；
//  2. 新一代会话（代际不同）必须顶替——两代字节绝不能混进同一个成品；
//  3. 同一作业不得被两条 goroutine 同时推进（enqueue 不去重）。

import (
	"testing"
)

func tokenRenewalJob(epoch int, token string) *deliveryJob {
	return &deliveryJob{
		JobID: "dj-task-tok", TaskID: "task-tok", Phase: phaseUploading,
		UploadToken: token, SubmittedSize: 882701883, PartCount: 106,
		ChunkSize: 8 << 20, Direct: true, DeliveryEpoch: epoch,
		UploadedParts: []int{1, 2, 3, 285, 286},
	}
}

// 同代际续签：令牌变了、几何没变 → 必须接管令牌并保留已传分片。
func TestSubmitAdoptsRenewedTokenForSameEpoch(t *testing.T) {
	r := newTestDeliveryRunner(t)
	existing := tokenRenewalJob(7, "tok-old")
	r.jobs[existing.JobID] = existing

	renewed := tokenRenewalJob(7, "tok-new")
	got := r.submit(renewed)

	if got != existing {
		t.Fatal("同代际续签必须沿用同一作业，否则 UploadedParts 归零、从第 1 片重传")
	}
	if existing.UploadToken != "tok-new" {
		t.Fatalf("必须把新令牌接到作业上，实际 %q", existing.UploadToken)
	}
	if len(existing.UploadedParts) != 5 {
		t.Fatalf("已传分片必须全部保留，实际 %v", existing.UploadedParts)
	}
	if existing.Superseded {
		t.Fatal("续签不是顶替：作业仍持有该任务的执行位")
	}
	if existing.Phase != phaseUploading {
		t.Fatalf("续签不推进阶段，实际 %s", existing.Phase)
	}
}

// 新一代会话：代际递增 → 必须顶替。即使大小/片数完全一致，
// 字节也可能已经不同（同名包被重新采集）。
func TestSubmitSupersedesNewEpochEvenWithSameGeometry(t *testing.T) {
	r := newTestDeliveryRunner(t)
	existing := tokenRenewalJob(7, "tok-old")
	r.jobs[existing.JobID] = existing

	fresh := tokenRenewalJob(8, "tok-new")
	got := r.submit(fresh)

	if got != fresh {
		t.Fatal("新一代会话必须替换旧作业：旧分片属于上一代字节")
	}
	if !existing.Superseded {
		t.Fatal("旧作业必须被标记顶替，否则退避重排会让它复活并写回平台")
	}
	if existing.Phase != phaseFailed {
		t.Fatalf("被顶替作业必须落终态，实际 %s", existing.Phase)
	}
}

// 老前端不上报代际（都是 0）时退化为按几何判定：此时几何一致就是续签。
// 服务端在几何与指纹一致时本来也不会推进代际，这个降级是正确的。
func TestSameDeliveryEpochFallsBackToGeometry(t *testing.T) {
	a := tokenRenewalJob(0, "tok-a")
	b := tokenRenewalJob(0, "tok-b")
	if !sameDeliveryEpoch(a, b) {
		t.Fatal("双方都不上报代际时必须退化为几何判定，否则老前端每次重提都会顶替自己")
	}
	c := tokenRenewalJob(0, "tok-b")
	c.SubmittedSize = 900000000
	if sameDeliveryEpoch(a, c) {
		t.Fatal("几何不同就不是同一个会话")
	}
}

// 单边缺失代际时也必须按几何判定：不能凭一方有值就断言"是新一代"。
func TestSameDeliveryEpochHandlesOneSideMissing(t *testing.T) {
	a := tokenRenewalJob(0, "tok-a")
	b := tokenRenewalJob(9, "tok-b")
	if !sameDeliveryEpoch(a, b) {
		t.Fatal("单边缺失代际时应退化为几何判定，否则升级瞬间会把在传作业顶替")
	}
}

// 续签唤醒：作业停在 retrying 时必须被重新入队，否则用户点了重试看不到进展。
func TestSubmitRenewalRequeuesRetryingJob(t *testing.T) {
	r := newTestDeliveryRunner(t)
	r.queue = make(chan *deliveryJob, 4)
	existing := tokenRenewalJob(7, "tok-old")
	existing.Phase = phaseRetrying
	existing.TokenStale = true
	existing.LastError = "上传令牌失效（HTTP 401）"
	r.jobs[existing.JobID] = existing

	r.submit(tokenRenewalJob(7, "tok-new"))

	if existing.TokenStale {
		t.Fatal("续签后必须清掉令牌失效标记，否则前端仍会看到 token_stale")
	}
	if existing.LastError != "" {
		t.Fatalf("续签后必须清掉上一轮错误文案，实际 %q", existing.LastError)
	}
	select {
	case got := <-r.queue:
		if got != existing {
			t.Fatal("队列里应是同一个作业")
		}
	default:
		t.Fatal("retrying 作业续签后必须重新入队，否则用户点了重试也不会动")
	}
}

// 同一作业已有 goroutine 在跑时，第二次入队必须被拒绝。
//
// enqueue 不去重，而唤醒入口有三个（退避重排、续签重提、用户点继续）。
// 两条 goroutine 同时推进同一 job 会让 Phase/LastError 互相覆盖、
// UploadedParts 被两边各自累加，最终状态取决于调度顺序，不可复现。
func TestRunJobSkipsDuplicateExecution(t *testing.T) {
	r := newTestDeliveryRunner(t)
	job := tokenRenewalJob(7, "tok")
	job.NodeIP = "192.168.141.211"
	r.jobs[job.JobID] = job
	// 模拟"已有一条 goroutine 在推进该作业"：cancels 里有它的取消函数。
	r.cancels[job.JobID] = func() {}

	before := job.Phase
	r.runJob(job)

	if job.Phase != before {
		t.Fatalf("重复执行必须直接退出，不得改阶段（实际 %s → %s）", before, job.Phase)
	}
}

// 被顶替的作业不得再推进任何阶段（runJob 的第一道闸）。
func TestSupersededJobHaltsBeforeRegister(t *testing.T) {
	r := newTestDeliveryRunner(t)
	job := tokenRenewalJob(7, "tok")
	job.Superseded = true
	r.jobs[job.JobID] = job

	registered := false
	job.Phase = phaseUploading
	r.runJob(job)

	if _, busy := r.cancels[job.JobID]; busy {
		registered = true
	}
	if registered {
		t.Fatal("被顶替的作业不得注册执行权")
	}
	if job.Phase != phaseUploading {
		t.Fatalf("阶段不得被推进，实际 %s", job.Phase)
	}
}

// 续签后主动取消入队的那个 goroutine 不应影响正在跑的作业。
func TestDuplicateExecutionDoesNotCancelLiveJob(t *testing.T) {
	r := newTestDeliveryRunner(t)
	job := tokenRenewalJob(7, "tok")
	r.jobs[job.JobID] = job
	running := false
	r.cancels[job.JobID] = func() { running = true }

	r.runJob(job)

	if running {
		t.Fatal("重复入队只能撤销自己那次执行，不能取消正在跑的实例")
	}
}

// 进程恢复出的 pulling 作业可能既不在退避队列里，也没有执行中的 goroutine。
// 续签只认 retrying 会让它永久静默；只要非终态且没有执行者，就必须重新入队。
func TestSubmitRenewalRequeuesIdlePullingJob(t *testing.T) {
	r := newTestDeliveryRunner(t)
	r.queue = make(chan *deliveryJob, 4)
	existing := tokenRenewalJob(7, "tok-old")
	existing.Phase = phasePulling
	r.jobs[existing.JobID] = existing

	r.submit(tokenRenewalJob(7, "tok-new"))

	select {
	case got := <-r.queue:
		if got != existing {
			t.Fatal("队列里应是同一个作业，不能新建一份丢掉已传进度")
		}
	default:
		t.Fatal("空闲的 pulling 作业续签后必须重新入队")
	}
}

// 反过来：已有 goroutine 在推进时，续签绝不能为"唤醒"再入队一次。
func TestSubmitRenewalDoesNotRequeueRunningPullingJob(t *testing.T) {
	r := newTestDeliveryRunner(t)
	r.queue = make(chan *deliveryJob, 4)
	existing := tokenRenewalJob(7, "tok-old")
	existing.Phase = phasePulling
	r.jobs[existing.JobID] = existing
	r.cancels[existing.JobID] = func() {}

	r.submit(tokenRenewalJob(7, "tok-new"))

	select {
	case got := <-r.queue:
		t.Fatalf("已有执行中实例时不得重复入队，实际入队 %v", got)
	default:
	}
}
