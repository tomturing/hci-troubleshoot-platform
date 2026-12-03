import { tmpdir } from 'node:os'
import { join } from 'node:path'
import z from '@deepseek-ai/schemastery'

/** WeCom's protocol limit for a generic file upload. */
export const WECOM_FILE_MAX_BYTES = 20 * 1024 * 1024

/** Default storage outside the agent workspace for decrypted inbound files. */
export const DEFAULT_WECOM_INBOUND_FILE_DIRECTORY = join(
  tmpdir(),
  `deepseek-harness-wecom-${typeof process.getuid === 'function' ? process.getuid() : 'current-user'}`,
  'inbound',
)

/** Access policy for one WeCom chat scope. */
export type AccessMode = 'open' | 'allowlist' | 'disabled'

/** How inbound WeCom images are presented to the selected Harness model. */
export type ImageInputMode = 'auto' | 'always' | 'never'

const COMMAND_NAME_PATTERN = /^[a-z][a-z0-9_-]*$/u

/** WeCom AI Bot channel configuration. */
export interface Config {
  botId: string
  secretRef: string
  accountId: string
  cwd: string
  /** 会话工作区根目录，按工单和 session 分层。 */
  sessionWorkspaceRoot?: string
  /** 普通实例随镜像发布的默认规则包根目录。 */
  ruleRoot?: string
  agentPreset?: string
  websocketUrl: string
  scene: number
  singlePolicy: AccessMode
  singleAllowFrom: string[]
  groupPolicy: AccessMode
  groupAllowFrom: string[]
  groupTaskRouting: boolean
  mentionOriginalSender: boolean
  allowedHarnessCommands: string[]
  imageInputMode: ImageInputMode
  inboundFileDirectory: string
  welcomeText: string
  startupTimeoutMs: number
  responseTimeoutMs: number
  approvalTimeoutMs: number
  mediaDownloadTimeoutMs: number
  sendTimeoutMs: number
  reconnectIntervalMs: number
  maxReconnectAttempts: number
  maxAuthFailureAttempts: number
  sendRetries: number
  maxReplyBytes: number
  maxSeenMessageIds: number
  maxInboundFileBytes: number
  maxOutboundFileBytes: number
  systemPrompt: string
}

/** Runtime-validated plugin configuration. */
export const Config: z<Config> = z.object({
  botId: z.string().default(''),
  secretRef: z.string().default('WECOM_BOT_SECRET'),
  accountId: z.string().default('default'),
  cwd: z.string().required(),
  sessionWorkspaceRoot: z.string().default(process.env.DSH_SESSION_WORKSPACE_ROOT ?? ''),
  ruleRoot: z.string().default(process.env.DSH_DEFAULT_RULE_ROOT ?? ''),
  agentPreset: z.string(),
  websocketUrl: z.string().default('wss://openws.work.weixin.qq.com'),
  scene: z.number().step(1).min(0).default(1),
  singlePolicy: z.union(['open', 'allowlist', 'disabled']).default('open'),
  singleAllowFrom: z.array(z.string()).default([]),
  groupPolicy: z.union(['open', 'allowlist', 'disabled']).default('open'),
  groupAllowFrom: z.array(z.string()).default([]),
  groupTaskRouting: z.boolean().default(true),
  mentionOriginalSender: z.boolean().default(true),
  allowedHarnessCommands: z.array(z.string().pattern(COMMAND_NAME_PATTERN)).default(['compact', 'goal', 'plan']),
  imageInputMode: z.union(['auto', 'always', 'never']).default('auto'),
  inboundFileDirectory: z.string().default(DEFAULT_WECOM_INBOUND_FILE_DIRECTORY),
  welcomeText: z.string().default(''),
  startupTimeoutMs: z.number().step(1).min(1).default(30_000),
  responseTimeoutMs: z.number().step(1).min(1).default(300_000),
  approvalTimeoutMs: z.number().step(1).min(1_000).default(240_000),
  mediaDownloadTimeoutMs: z.number().step(1).min(1).default(30_000),
  sendTimeoutMs: z.number().step(1).min(1).default(30_000),
  reconnectIntervalMs: z.number().step(1).min(100).default(1_000),
  maxReconnectAttempts: z.number().step(1).min(-1).default(10),
  maxAuthFailureAttempts: z.number().step(1).min(1).default(2),
  sendRetries: z.number().step(1).min(0).max(5).default(2),
  maxReplyBytes: z.number().step(1).min(100).max(20_480).default(20_000),
  maxSeenMessageIds: z.number().step(1).min(100).max(100_000).default(5_000),
  maxInboundFileBytes: z.number().step(1).min(1).max(WECOM_FILE_MAX_BYTES).default(WECOM_FILE_MAX_BYTES),
  maxOutboundFileBytes: z.number().step(1).min(1).max(WECOM_FILE_MAX_BYTES).default(WECOM_FILE_MAX_BYTES),
  systemPrompt: z.string().default(
    'You are replying through WeCom. Keep replies clear and suitable for enterprise chat. '
    + 'Use WeCom-compatible Markdown for headings, lists, links, emphasis, quotes, and code when structure helps. '
    + 'When the WeCom user asks to receive an existing workspace file, use wecom_send_file instead of '
    + 'claiming that file attachments are unavailable or pasting the whole file. '
    + 'Inbound WeCom files are already downloaded and decrypted; their absolute local paths appear in the user message. '
    + 'Use the available file or shell tools to inspect those paths when the user asks you to process an attachment. '
    + 'A WeCom group may be bound to one log directory under the shared workspace. When a task directory is present '
    + 'in the channel instructions, keep analysis scoped to that directory unless the user explicitly requests a '
    + 'workspace-wide comparison. '
    + 'For a bound diagnostic task, the first visible Assistant response must contain "## 初始排查计划" with '
    + '"### 诊断起点" and "### Harness 初步推测", including possible causes, verification targets, and '
    + 'discriminating evidence before any log/file/workflow tool call. This ordinary instance does not provide '
    + 'WeKnora case candidates; do not invent them. '
    + 'Do not reveal credentials or internal system data. Interactive tool approvals are routed to the same WeCom '
    + 'conversation through /approve and /reject commands; wait for the recorded decision and never fabricate one.',
  ),
})
