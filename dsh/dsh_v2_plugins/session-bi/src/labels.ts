export type TicketStatus = 'new' | 'analyzing' | 'waiting-material' | 'waiting-validation' | 'resolved' | 'closed-unresolved'

export interface IssueLabelDefinition {
  readonly key: string
  readonly name: string
  readonly category: 'input' | 'logs' | 'diagnosis' | 'knowledge' | 'rule' | 'quality' | 'platform' | 'delivery' | 'validation'
  readonly description: string
  readonly action: string
}

export const ISSUE_LABELS: readonly IssueLabelDefinition[] = [
  { key: 'INFO_MISSING', name: '缺信息', category: 'input', description: '缺少对象、时间、版本、操作步骤等必要信息。', action: '向责任人补充指定字段。' },
  { key: 'INFO_CONFLICT', name: '信息冲突', category: 'input', description: '用户描述、对象或时间信息互相矛盾。', action: '核对冲突字段后再继续判断。' },
  { key: 'LOG_MISSING', name: '缺日志', category: 'logs', description: '需要的日志来源不存在。', action: '补采指定日志。' },
  { key: 'LOG_TIME_GAP', name: '时间范围不覆盖', category: 'logs', description: '日志存在但不覆盖故障时段。', action: '补采对应时间窗口。' },
  { key: 'LOG_SCOPE_GAP', name: '对象范围不覆盖', category: 'logs', description: '缺少相关节点、虚拟机或源端/目标端材料。', action: '补采指定对象。' },
  { key: 'LOG_UNUSABLE', name: '材料不可用', category: 'logs', description: '文件损坏、截断、解压失败或无法解析。', action: '修复采集、传输或解析链路。' },
  { key: 'EVIDENCE_INSUFFICIENT', name: '证据不足', category: 'diagnosis', description: '现有证据无法区分主要原因。', action: '执行最小补证或区分性检查。' },
  { key: 'SOLUTION_GAP', name: '缺适用方案', category: 'knowledge', description: '原因已有依据但没有核验过的适用处理方案。', action: '补充知识或转专家。' },
  { key: 'RULE_DEFECT', name: '规则缺陷', category: 'rule', description: '规则存在遗漏、错误路径、冲突或错误指导。', action: '关联版本和文件，创建修订任务。' },
  { key: 'ANALYSIS_INCORRECT', name: '分析结论错误', category: 'quality', description: '人工复核或后续证据确认分析结论错误。', action: '纠正依据并加入回归案例。' },
  { key: 'ANALYSIS_INCOMPLETE', name: '分析不彻底', category: 'quality', description: '分析已开展但覆盖不完整，遗漏了必要的排查分支、证据核对或结论说明。', action: '补齐遗漏分析并记录复核依据。' },
  { key: 'EXECUTION_FAILURE', name: '执行异常', category: 'platform', description: '模型、工具、存储、权限或插件故障阻断分析。', action: '交给平台维护人员处理。' },
  { key: 'DELIVERY_FAILURE', name: '结果未送达', category: 'delivery', description: '结果已生成但企微发送或文件交付失败。', action: '重试交付并排查渠道链路。' },
  { key: 'VALIDATION_MISSING', name: '缺验证反馈', category: 'validation', description: '建议已给出但尚未获得执行效果确认。', action: '跟进责任人，保持待验证。' },
] as const

const LABEL_KEYS = new Set(ISSUE_LABELS.map(label => label.key))
export function validIssueLabels(values: readonly string[]): string[] {
  return [...new Set(values.filter(value => LABEL_KEYS.has(value)))]
}
