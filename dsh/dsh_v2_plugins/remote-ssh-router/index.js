import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { createRequire } from 'node:module'
import z from '@deepseek-ai/schemastery'
import { ExecutionRouter, isUnder, normalizePath } from './lib/execution-router.js'

const DEFAULT_RUNTIME_DIR = '/usr/local/lib/node_modules/@deepseek-ai/dsh'
const DEFAULT_SSH_PROFILE_DIR = '/opt/dsh-ssh-runtime'
const DEFAULT_DATA_DIR = '/tmp/dsh-remote-router'
const DEFAULT_MOUNT_ROOT = '/home/dsh/remote-mounts/my/tickets'
const DEFAULT_REMOTE_TICKETS_ROOT = '/sf/tickets'
const DEFAULT_SSH_ALIAS = 'my-acli'
const DEFAULT_HELPER_ENTRY = '/opt/dsh-ssh-helper/0.2.1-rc.3/node_modules/@deepseek-ai/dsh-ssh/lib/helper.js'
const DEFAULT_HELPER_HASH = 'd20e6ba7e62210129e08b9c6f3dab343452dafe54c9a3413e33c937820aadb04'
const DEFAULT_REMOTE_NODE = '/usr/local/bin/node'
const DEFAULT_BACKOFF_MS = 60_000

/** 路由器插件标识。 */
export const name = 'remote-ssh-router'

/** 插件配置 Schema（全部支持通过环境变量覆盖）。 */
export const Config = z.object({
  runtimeDir: z.string().default(process.env.DSH_RUNTIME_DIR || DEFAULT_RUNTIME_DIR),
  sshProfileDir: z.string().default(process.env.DSH_SSH_RUNTIME_DIR || DEFAULT_SSH_PROFILE_DIR),
  dataDir: z.string().default(process.env.DSH_REMOTE_ROUTER_DATA_DIR || DEFAULT_DATA_DIR),
  mountRoot: z.string().default(process.env.DSH_MY_MOUNT_ROOT || DEFAULT_MOUNT_ROOT),
  remoteTicketsRoot: z.string().default(process.env.DSH_MY_REMOTE_TICKETS_ROOT || DEFAULT_REMOTE_TICKETS_ROOT),
  sshAlias: z.string().default(process.env.DSH_MY_SSH_ALIAS || DEFAULT_SSH_ALIAS),
  helperEntry: z.string().default(process.env.DSH_MY_SSH_HELPER || DEFAULT_HELPER_ENTRY),
  helperHash: z.string().default(process.env.DSH_MY_SSH_HELPER_HASH || DEFAULT_HELPER_HASH),
  remoteNode: z.string().default(process.env.DSH_MY_REMOTE_NODE || DEFAULT_REMOTE_NODE),
  permissionMode: z.union(['workspace-write', 'read-only', 'danger-full-access']).default('read-only'),
  failureBackoffMs: z.number().default(Number.parseInt(process.env.DSH_MY_FAILURE_BACKOFF_MS || '', 10) || DEFAULT_BACKOFF_MS),
})

/** 解析当前 DSH 主包版本号（用于 mixed runtime 树版本标识）。 */
function resolveDshVersion(runtimeDir) {
  try {
    const req = createRequire(join(runtimeDir, 'package.json'))
    const pkg = req('./package.json')
    return typeof pkg?.version === 'string' ? pkg.version : '0.2.1-rc.3'
  } catch {
    return '0.2.1-rc.3'
  }
}

/** 结构化日志输出（用于生产排查与调用链追踪）。 */
function logEvent(event, fields = {}) {
  console.info(JSON.stringify({
    component: 'dsh-remote-ssh-router',
    event,
    ts: new Date().toISOString(),
    ...fields,
  }))
}

/** 挂载混合执行路由器并按需维护马来远端世界长连接。 */
export async function apply(ctx, rawConfig) {
  const cfg = Config(rawConfig ?? {})
  const enabled = (process.env.DSH_MY_REMOTE_ENABLED ?? 'false').trim().toLowerCase() === 'true'
  const runtimeDir = existsSync(cfg.runtimeDir)
    ? cfg.runtimeDir
    : dirname(dirname(process.execPath))

  await mkdir(cfg.dataDir, { recursive: true })
  await mkdir(cfg.mountRoot, { recursive: true })

  const router = new ExecutionRouter(ctx, {
    runtimeDir,
    profileDir: cfg.sshProfileDir,
    dataDir: cfg.dataDir,
    version: resolveDshVersion(runtimeDir),
    localCwd: process.cwd(),
    logger: ctx.logger,
  })
  await router.start()

  if (enabled) {
    const normalizedMountRoot = normalizePath(cfg.mountRoot)
    const normalizedRemoteRoot = normalizePath(cfg.remoteTicketsRoot)
    let connectInFlight
    let backoffUntil = 0

    const ensureRemoteMount = async () => {
      const state = await router.worldState('my-acli')
      if (state.connected && router.mounts.some(m => m.id === 'my-tickets')) return
      if (Date.now() < backoffUntil) {
        const remainSec = Math.ceil((backoffUntil - Date.now()) / 1000)
        throw new Error(`马来远端执行通道处于退避保护期（剩余 ${remainSec}s）`)
      }
      if (connectInFlight !== undefined) return connectInFlight
      connectInFlight = (async () => {
        try {
          logEvent('connect_start', { hostAlias: cfg.sshAlias, mountRoot: normalizedMountRoot, remoteRoot: normalizedRemoteRoot })
          await router.addRemoteWorkspace({
            id: 'my-tickets',
            hostId: 'my-acli',
            hostAlias: cfg.sshAlias,
            mountPath: normalizedMountRoot,
            remotePath: normalizedRemoteRoot,
            connection: {
              host: cfg.sshAlias,
              helper: cfg.helperEntry,
              helperHash: cfg.helperHash,
              launch: { kind: 'node-script', node: cfg.remoteNode },
              workspace: normalizedRemoteRoot,
              requestTimeoutMs: 30_000,
              leaseMs: 60_000,
            },
          })
          logEvent('connect_ready', { hostAlias: cfg.sshAlias })
        } catch (error) {
          backoffUntil = Date.now() + cfg.failureBackoffMs
          logEvent('connect_failed', {
            hostAlias: cfg.sshAlias,
            backoffMs: cfg.failureBackoffMs,
            error: error instanceof Error ? error.message : String(error),
          })
          throw error
        } finally {
          connectInFlight = undefined
        }
      })()
      return connectInFlight
    }

    // 拦截落在马来挂载根下的工具调用，按需建立/恢复远端世界，避免阻塞 DSH 冷启动
    const preGuard = ctx.on('tools/execute', async (exec, next) => {
      const cwd = exec?.agent?.session?.header?.cwd
      if (typeof cwd === 'string' && isUnder(normalizedMountRoot, normalizePath(cwd))) {
        await ensureRemoteMount()
      }
      return next()
    }, { prepend: true })

    // 后台异步预热连接（失败只记录日志并进入退避，不影响深圳本地工单与服务启动）
    void ensureRemoteMount().catch(() => {})

    ctx.effect(() => () => {
      preGuard()
    }, 'remote-ssh-router: unregister pre-guard')
  }

  ctx.effect(() => () => router.dispose(), 'remote-ssh-router: dispose execution router')
}
