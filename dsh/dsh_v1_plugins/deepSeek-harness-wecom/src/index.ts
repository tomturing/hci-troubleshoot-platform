/** WeCom AI Bot channel bundle for DeepSeek Harness. */

import type { Context } from '@deepseek-ai/cordis'
import { formatDiagnosticError, parseTemplateCardCallback, WeComHarnessBridge } from './bridge.js'
import { Config, type Config as WeComConfig } from './config.js'
import { installWebTaskRouting } from './web-task.js'
import { installOrdinaryPlanGuard } from './plan-guard.js'

export const name = 'deepseek-harness-wecom'
export const inject = [
  'agentDefaultModel',
  'agentPresets',
  'agents',
  'approval',
  'attachments',
  'commands',
  'credentials',
  'llm',
  'sessionPersistence',
  'systemPrompt',
  'tools',
  'userQuestions',
  'workspaceRegistry',
]
export { Config }
export type { WeComConfig as ConfigType }
export { formatDiagnosticError, parseTemplateCardCallback, WeComHarnessBridge }
export type { ParsedTemplateCardCallback } from './bridge.js'
export { buildApprovalCard, formatApprovalPrompt, parseApprovalCommand, WeComApprovalRegistry } from './approvals.js'
export type { ApprovalCommand, ResolvedApproval } from './approvals.js'
export { detectImageMediaType, inboundContent } from './inbound.js'
export {
  GroupTaskRoutingError,
  groupTaskMessagePrefix,
  groupTaskRequiredMessage,
  parseGroupTaskEnvelope,
  resolveGroupTaskDirectory,
  recoverGroupTaskDirectory,
  stripLeadingBotMention,
} from './group-task.js'
export type { GroupTaskBinding, GroupTaskParseResult, GroupTaskRequest } from './group-task.js'
export { inspectPersistedSession, readListedSessionHeader, readSessionEvents } from './session-events.js'
export type { CompatibleSessionInspection } from './session-events.js'
export {
  buildQuestionCard,
  formatQuestionPrompt,
  parseQuestionCommand,
  WeComQuestionRegistry,
} from './questions.js'
export type { QuestionCommand, QuestionCommandResult } from './questions.js'
export { chatTarget, SeenMessageIds, sessionIdFor, truncateUtf8 } from './util.js'

interface WeComBridgeLifecycle {
  start(): Promise<void>
  stop(): Promise<void>
}

/** Mount the WeCom connection in the background and tie teardown to the Cordis plugin lifecycle. */
export function mountBridge(ctx: Context, bridge: WeComBridgeLifecycle): void {
  const log = ctx.logger('deepseek-harness-wecom')
  ctx.effect(() => {
    const startup = Promise.resolve().then(() => bridge.start()).catch(async (error: unknown) => {
      await Promise.allSettled([bridge.stop()])
      log.warn('WeCom channel remains offline: %s. Harness startup is unaffected.', String(error))
    })
    return async () => {
      await startup
      await bridge.stop()
    }
  }, 'deepseek-harness-wecom.websocket')
}

/** Create and mount the WeCom connection without awaiting external authentication. */
export function apply(ctx: Context, config: WeComConfig): void {
  process.stderr.write('dsh: WeCom: plugin apply invoked\n')
  installOrdinaryPlanGuard(ctx)
  installWebTaskRouting(ctx, config.cwd)
  const bridge = new WeComHarnessBridge(ctx, config)
  mountBridge(ctx, bridge)
}

export default { name, inject, Config, apply }
