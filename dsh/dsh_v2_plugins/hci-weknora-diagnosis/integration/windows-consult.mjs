import { maxQuestionLength, providerName } from './windows-provider.mjs'

export const name = 'hci-windows-consult'
export const inject = ['tools', 'workflowEngine']
export const toolName = 'hci_windows_consult'

export function apply(ctx) {
  ctx.tools.register({
    name: toolName,
    description: '用户明确要求 Windows DSH 复核时，交给远端 Agent 一条通用 HCI 知识问题。只填写已脱敏的现象与待区分的机制，不得包含日志原文、工单号、客户标识、真实 IP、路径或凭据。结果仅供选择待核查假设。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['question'],
      properties: { question: { type: 'string', minLength: 1, maxLength: maxQuestionLength } },
    },
    output: {
      schema: { type: 'object' },
      render: (_args, result) => [{ type: 'text', text: JSON.stringify(result) }],
    },
    async execute(args, exec) {
      if (!exec.agent) throw new Error('Windows 复核需要由诊断根 Agent 发起')
      const question = typeof args.question === 'string' ? args.question.trim() : ''
      if (!question || question.length > maxQuestionLength) throw new Error('Windows 复核问题需为 1–1000 字符')
      const run = ctx.workflowEngine.start({
        meta: { name: 'windows-consult', description: 'Windows DSH 只读知识复核' },
        script: 'return await agent(args.question)',
        args: { question }, parent: exec.agent, signal: exec.signal,
        subagentProvider: providerName, maxTotalAgents: 1,
      })
      try {
        const result = await run.result
        if (result.stopReason !== 'completed' || typeof result.value !== 'string' || !result.value.trim()) {
          throw new Error('Windows DSH 复核未完成')
        }
        return { advice: result.value }
      } finally {
        await run.dispose()
      }
    },
  })
}
