import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import {
  GroupTaskRoutingError, groupTaskMessagePrefix, parseGroupTaskEnvelope,
  recoverGroupTaskDirectory, resolveGroupTaskDirectory,
} from './group-task.js'
import { prepareSessionWorkspace } from './session-workspace.js'

/** Bind a Web first task to the same validated workspace directory as a WeCom group task. */
export function installWebTaskRouting(ctx: Context, workspaceRoot: string): void {
  const bound = new WeakSet<object>()
  ctx.on('agent/pre-step', async ({ agent, messages, step }, next) => {
    if (step !== 1 || String(agent.id).startsWith('wecom-') || bound.has(agent)) return next()
    const text = messages.filter(message => message.source.kind === 'user')
      .flatMap(message => message.content)
      .filter(part => part.type === 'text').map(part => part.text).join('\n')
    const parsed = parseGroupTaskEnvelope(text)
    if (parsed.kind === 'invalid') throw new GroupTaskRoutingError(parsed.message)
    const snapshot = agent.session as unknown as { snapshotEvents?: () => readonly SessionEvent[] }
    const previous = parsed.kind === 'none' ? recoverGroupTaskDirectory(snapshot.snapshotEvents?.() ?? []) : undefined
    if (parsed.kind === 'none' && previous === undefined) return next()
    const task = await resolveGroupTaskDirectory(workspaceRoot, parsed.kind === 'task' ? parsed.task.directory : previous as string)
    const sessionRoot = process.env.DSH_SESSION_WORKSPACE_ROOT?.trim()
    const sessionWorkspace = sessionRoot === undefined || sessionRoot === ''
      ? undefined
      : await prepareSessionWorkspace({
          root: sessionRoot,
          sessionId: String(agent.id),
          ticketDirectory: task.absoluteDirectory,
          ...(process.env.DSH_DEFAULT_RULE_ROOT?.trim()
            ? { ruleRoot: process.env.DSH_DEFAULT_RULE_ROOT }
            : {}),
        })
    bound.add(agent)
    const decision = await next()
    if (decision.kind !== 'enter') return decision
    const index = decision.messages.findIndex(message => message.source.kind === 'user')
    if (index < 0) return decision
    const question = parsed.kind === 'task' ? parsed.task.question : text
    return { ...decision, messages: decision.messages.map((message, position) => position === index
      ? { ...message, content: [{ type: 'text' as const, text: `${groupTaskMessagePrefix(task)}\n${sessionWorkspace === undefined ? '' : `本会话可写工作区：${sessionWorkspace}。报告、临时文件和发送文件必须写入该目录；原始日志通过其 logs 软链接只读访问。\n`}${question}` }] }
      : message) }
  }, { global: true })
}
