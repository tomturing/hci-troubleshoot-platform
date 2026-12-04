// 在堆尚有余量时留证；SIGKILL 无法捕获，诊断采集不能依赖内核 OOM 后执行。
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const v8 = require('node:v8')
const { Transform } = require('node:stream')
const { pipeline } = require('node:stream/promises')

const MiB = 1024 * 1024
const settings = () => ({
  directory: process.env.DSH_HEAP_SNAPSHOT_DIR || path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'heap-snapshots'),
  maxFiles: Math.min(10, Math.max(1, Math.trunc(Number(process.env.DSH_HEAP_SNAPSHOT_MAX_FILES) || 3))),
  maxBytes: 512 * MiB,
})
const log = (event, details = {}) => console.error(JSON.stringify({ event, ...details }))

function rotate(config) {
  fs.mkdirSync(config.directory, { recursive: true, mode: 0o700 })
  // 崩溃可能留下跨容器存活的锁和半成品，只清理超过采集窗口的本机制文件。
  const lock = path.join(config.directory, '.capture-lock')
  try { if (Date.now() - fs.statSync(lock).mtimeMs > 300000) fs.rmdirSync(lock) } catch { /* 锁不存在或仍在使用。 */ }
  for (const name of fs.readdirSync(config.directory).filter(name => /^Heap\.[\w.-]+\.heapsnapshot\.partial$/.test(name))) {
    const file = path.join(config.directory, name)
    if (Date.now() - fs.statSync(file).mtimeMs > 300000) fs.unlinkSync(file)
  }
  const files = fs.readdirSync(config.directory).filter(name => /^Heap\.[\w.-]+\.heapsnapshot$/.test(name))
    .map(name => ({ name, ...fs.statSync(path.join(config.directory, name)) })).sort((a, b) => b.mtimeMs - a.mtimeMs)
  let bytes = 0
  let count = 0
  for (const file of files) {
    if (count < config.maxFiles && bytes + file.size <= config.maxBytes) { bytes += file.size; count += 1 }
    else fs.unlinkSync(path.join(config.directory, file.name))
  }
  return { bytes, count }
}

function memoryBudget(heapUsed) {
  for (const [limitPath, currentPath] of [
    ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory.current'],
    ['/sys/fs/cgroup/memory/memory.limit_in_bytes', '/sys/fs/cgroup/memory/memory.usage_in_bytes'],
  ]) {
    try {
      const limit = Number(fs.readFileSync(limitPath, 'utf8'))
      const current = Number(fs.readFileSync(currentPath, 'utf8'))
      if (Number.isFinite(limit) && Number.isFinite(current)) return limit - current >= heapUsed * 2 + 128 * MiB
    } catch { /* 继续尝试另一种 cgroup 布局。 */ }
  }
  if (process.platform === 'linux') return false
  return os.freemem() >= heapUsed * 2 + 256 * MiB
}

function startDiagnostics(config = settings(), options = {}) {
  const heapStats = options.heapStats || (() => ({ ...v8.getHeapStatistics(), used_heap_size: process.memoryUsage().heapUsed }))
  const admitted = options.admitted || memoryBudget
  const snapshot = options.snapshot || (() => v8.getHeapSnapshot())
  let running = false
  let lastAttempt = -Infinity
  let stopped = false
  const capture = async reason => {
    if (running || stopped || Date.now() - lastAttempt < 300000) return false
    lastAttempt = Date.now()
    const heap = heapStats()
    let target
    let locked = false
    const lock = path.join(config.directory, '.capture-lock')
    try {
      rotate(config)
      const disk = fs.statfsSync(config.directory)
      if (!admitted(heap.used_heap_size) || Number(disk.bavail) * Number(disk.bsize) < config.maxBytes + 128 * MiB) {
        log('dsh_heap_snapshot_skipped', { reason, heap_used: heap.used_heap_size, cause: 'insufficient_headroom' })
        return false
      }
      fs.mkdirSync(lock)
      locked = true
      running = true
      target = path.join(config.directory, `Heap.${Date.now()}.${process.pid}.heapsnapshot`)
      let bytes = 0
      const budget = new Transform({ transform(chunk, _encoding, callback) {
        bytes += chunk.length
        callback(bytes > config.maxBytes ? new Error('Heap snapshot exceeds disk budget') : null, chunk)
      } })
      await pipeline(snapshot(), budget, fs.createWriteStream(target + '.partial', { flags: 'wx', mode: 0o600 }))
      fs.renameSync(target + '.partial', target)
      rotate(config)
      log('dsh_heap_snapshot_completed', { reason, path: target, bytes, heap_used: heap.used_heap_size })
      return true
    } catch (error) {
      log('dsh_heap_snapshot_failed', { reason, message: error.message })
      return false
    } finally {
      if (target) {
        try { fs.unlinkSync(target + '.partial') } catch { /* 只移除本次采集的半成品。 */ }
      }
      if (locked) { try { fs.rmdirSync(lock) } catch { /* 退出清理不影响业务。 */ } }
      running = false
    }
  }
  const tokenDirectory = process.env.TOKEN_DIR || '/run/dsh'
  const signalHandler = () => {
    void capture('termination').finally(() => {
      try { fs.writeFileSync(path.join(tokenDirectory, `heap-snapshot-done.${process.pid}`), 'done', { mode: 0o600 }) } catch { /* 入口仍有有界等待。 */ }
    })
  }
  process.on('SIGUSR2', signalHandler)
  if (!options.noReadyFile) {
    try { fs.writeFileSync(path.join(tokenDirectory, 'heap-snapshot-ready'), String(process.pid), { mode: 0o600 }) } catch { /* 无就绪文件时入口不会发送信号。 */ }
  }
  const timer = setInterval(() => {
    const heap = heapStats()
    log('dsh_memory_sample', { ...process.memoryUsage(), heap_limit: heap.heap_size_limit })
    if (heap.used_heap_size / heap.heap_size_limit >= 0.35) void capture('watermark')
  }, 30000)
  timer.unref()
  return { capture, stop() { stopped = true; clearInterval(timer); process.off('SIGUSR2', signalHandler) } }
}

module.exports = { settings, rotate, memoryBudget, startDiagnostics }
if (require.main === module) {
  // 启动前只做轮转，不安装主进程信号处理器。
  try { log('dsh_heap_snapshot_retention', rotate(settings())) } catch (error) { log('dsh_heap_snapshot_retention_failed', { message: error.message }) }
} else if (path.basename(process.argv[1] || '') === 'dsh') {
  startDiagnostics()
}
