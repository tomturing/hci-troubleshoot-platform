import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import { LlmError, type ContentBlock, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import type { PostToolDecision, ToolExecution, ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import { containsProtectedIpv4, redactJson, SessionAliasMap, SessionAliasStore } from './redaction.ts'

export const name = 'ip-redactor'
export const inject = ['llm', 'tools']

export interface Config { maxSessions: number; audit: boolean }

export const Config: Schema<Config> = Schema.object({
  maxSessions: Schema.number().default(128),
  audit: Schema.boolean().default(true),
})

function redactRequest(options: GenerateOptions, aliases: SessionAliasMap): { options: GenerateOptions; replacements: number } {
  let replacements = 0
  const redact = <T>(value: T): T => {
    const result = redactJson(value, aliases)
    replacements += result.replacements
    return result.value as T
  }
  return {
    options: {
      ...options,
      messages: redact(options.messages),
      ...(options.system === undefined ? {} : { system: redact(options.system) }),
      ...(options.tools === undefined ? {} : { tools: redact(options.tools) }),
      ...(options.toolHistory === undefined ? {} : { toolHistory: redact(options.toolHistory) }),
      ...(options.stop === undefined ? {} : { stop: redact(options.stop) }),
    },
    replacements,
  }
}

function restoreToolCall(chunk: StreamChunk, aliases: SessionAliasMap): StreamChunk {
  if (chunk.type !== 'block-end' || chunk.block.type !== 'tool-call') return chunk
  return { ...chunk, block: { ...chunk.block, arguments: aliases.restoreAliases(chunk.block.arguments) } }
}

export function apply(ctx: Context, config: Config): void {
  if (!Number.isInteger(config.maxSessions) || config.maxSessions < 1) {
    throw new Error('maxSessions must be a positive integer')
  }
  const sessions = new SessionAliasStore(config.maxSessions)
  const standalone = new SessionAliasMap()
  const delegated = new WeakSet<object>()

  const aliasesForAgent = (agent: ToolExecution['agent']): SessionAliasMap => {
    if (agent === undefined) return standalone
    const session = agent.session as unknown as { id?: unknown }
    return session.id === undefined ? standalone : sessions.get(String(session.id))
  }

  ctx.on('tools/post-execute', async (
    exec: ToolExecution, result: ToolExecutionResult, next,
  ): Promise<PostToolDecision> => {
    const decision = await next()
    const aliases = aliasesForAgent(exec.agent)
    if (decision.kind === 'block') {
      const redacted = redactJson(decision.feedback, aliases)
      return { ...decision, feedback: redacted.value as ContentBlock[] }
    }
    if ('value' in decision && decision.value !== undefined) {
      const redacted = redactJson(decision.value, aliases)
      return { ...decision, value: redacted.value as typeof decision.value }
    }
    const redacted = redactJson(decision.content ?? result.content, aliases)
    return { ...decision, content: redacted.value as ContentBlock[] }
  })

  ctx.on('llm/stream', (options: GenerateOptions, next): AsyncIterable<StreamChunk> => {
    if (delegated.has(options)) return next()

    const aliases = options.sessionId === undefined ? standalone : sessions.get(String(options.sessionId))
    const redacted = redactRequest(options, aliases)
    const wireView = JSON.stringify({
      system: redacted.options.system,
      messages: redacted.options.messages,
      tools: redacted.options.tools,
      toolHistory: redacted.options.toolHistory,
      stop: redacted.options.stop,
    })
    if (containsProtectedIpv4(wireView)) {
      throw new LlmError('IPv4 redaction safety check blocked the model request.', 'IP_REDACTION_LEAK')
    }
    if (config.audit && redacted.replacements > 0) {
      ctx.logger.info(`ip-redactor: stage=llm-request replacements=${redacted.replacements} session=${options.sessionId === undefined ? 'standalone' : 'active'}`)
    }

    // Re-enter once with the safe copy. The inner pass delegates to DSH's
    // already configured provider and therefore reuses its API credentials.
    delegated.add(redacted.options)
    const upstream = ctx.llm.stream(redacted.options)
    return (async function* (): AsyncGenerator<StreamChunk> {
      for await (const chunk of upstream) {
        // Buffering is unnecessary because block-end is authoritative. Drop
        // partial tool deltas so aliases cannot reach the Agent assembler.
        if (chunk.type === 'tool-call-delta') continue
        yield restoreToolCall(chunk, aliases)
      }
    })()
  })

  ctx.effect(() => () => {
    sessions.clear()
    standalone.clear()
  })
}

export { SessionAliasMap, SessionAliasStore, containsProtectedIpv4, isProtectedIpv4, redactJson } from './redaction.ts'
