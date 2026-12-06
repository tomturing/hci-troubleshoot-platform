export const name = 'hci-windows-readonly-policy'
export const inject = ['tools', 'systemPrompt']

// 仅允许本地已安装的 HCI 知识库读取工具，远端请求无法改变此列表。
const allowed = ['hci_kb_list_knowledge_bases', 'hci_kb_search', 'hci_kb_read_document', 'hci_kb_find_document']

export function apply(ctx) {
  ctx.tools.presentAs('native')
  ctx.tools.restrict({ allow: allowed.filter(name => ctx.tools.schemas().some(tool => tool.name === name)) })
  ctx.tools.guard(exec => allowed.includes(exec.name) ? undefined : 'Windows 复核会话仅允许只读知识查询')
  ctx.systemPrompt.section({
    name: 'hci-windows:consultation', order: 190,
    text: '你的任务是回答一条独立 HCI 知识问题。返回候选解释、可区分的验证点和实际取得的引用。只有实际回读的知识才可列为出处。没有可用知识库时说明结果来自通用知识。不得声称已查看现场日志、执行命令或完成最终诊断。',
  })
}
