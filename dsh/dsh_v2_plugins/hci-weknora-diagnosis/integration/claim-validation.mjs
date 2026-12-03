// 这里只校验可确定的引用、对象与时间契约；因果语义仍需独立业务复核。
export const claimSchema = {
  type: 'array', maxItems: 40,
  items: {
    type: 'object', additionalProperties: false,
    properties: {
      statement: { type: 'string', minLength: 1 },
      subjects: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } },
      level: { type: 'string', enum: ['observation', 'failure_condition', 'mechanism'] },
      status: { type: 'string', enum: ['confirmed', 'supported', 'undetermined'] },
      time_basis: { type: 'string', enum: ['observation', 'detection', 'occurrence', 'unknown'] },
      evidence_ids: { type: 'array', items: { type: 'string' } },
      counter_evidence_ids: { type: 'array', items: { type: 'string' } },
      limitations: { type: 'array', items: { type: 'string' } },
    },
    required: ['statement', 'subjects', 'level', 'status', 'time_basis', 'evidence_ids', 'counter_evidence_ids', 'limitations'],
  },
}

export function validateClaims(claims, records, summary) {
  const errors = []
  for (const [index, claim] of claims.entries()) {
    const prefix = `判断 ${index + 1}`
    const evidence = (claim.evidence_ids ?? []).map(id => records.get(id))
    const counter = claim.counter_evidence_ids ?? []
    if (!claim.statement || !summary.includes(claim.statement)) errors.push(`${prefix} 必须在答复中逐字表达 statement`)
    if (!claim.subjects?.length) errors.push(`${prefix} 必须列出实际对象标识`)
    if ([...(claim.evidence_ids ?? []), ...counter].some(id => !records.has(id))) errors.push(`${prefix} 引用了当前问题未回读的证据`)
    if (claim.status !== 'undetermined' && !evidence.length) errors.push(`${prefix} 缺少支持证据`)
    const support = evidence.filter(Boolean).map(record => `${record.path}\n${record.lines.join('\n')}`).join('\n')
    if (claim.status === 'confirmed') {
      for (const subject of claim.subjects ?? []) {
        const escaped = subject.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
        const present = new RegExp(`(?<![\\p{L}\\p{N}_-])${escaped}(?![\\p{L}\\p{N}_-])`, 'u').test(support)
        if (!present) errors.push(`${prefix} 对象 ${subject} 未出现在支持证据中，不能扩大确认范围；请使用原文中的稳定主机/VM 标识`)
      }
      if (counter.length && !claim.limitations?.length) errors.push(`${prefix} 存在反证，必须说明限制或降级判断`)
      if (claim.time_basis === 'unknown') errors.push(`${prefix} 时间依据未知，不能标记 confirmed`)
    }
  }
  return errors
}
