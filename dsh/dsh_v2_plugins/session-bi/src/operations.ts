export interface SessionReview {
  readonly kbCaseId?: string
  readonly kbCaseAssociationReason?: string
  readonly issueLabelNote?: string
  readonly firstRootCauseAccurate?: boolean | null
  readonly rootCauseAccuracyReason?: string
  readonly firstSolutionAccurate?: boolean | null
  readonly solutionAccuracyReason?: string
}

export const REVIEW_TEXT_FIELDS = [
  ['kbCaseId', 'KB案例ID', 200],
  ['kbCaseAssociationReason', 'KB案例关联原因', 4000],
  ['rootCauseAccuracyReason', '根因判断准确原因', 4000],
  ['solutionAccuracyReason', '解决方案判断准确原因', 4000],
  ['issueLabelNote', '问题标签备注（记录选择原因）', 4000],
] as const

export const REVIEW_ACCURACY_FIELDS = [
  ['firstRootCauseAccurate', '云小服首轮根因是否准确'],
  ['firstSolutionAccurate', '云小服首轮解决方案是否准确'],
] as const

/** 保存边界统一校验：省略保留原值，空文本或 null 评价明确清空。 */
export function parseSessionReview(value: SessionReview): SessionReview {
  const result: { -readonly [K in keyof SessionReview]: SessionReview[K] } = {}
  for (const [key, label, maxLength] of REVIEW_TEXT_FIELDS) {
    const text = value[key]
    if (text === undefined) continue
    if (typeof text !== 'string' || text.length > maxLength) throw new Error(`${label}必须是最多 ${maxLength} 字的文本`)
    result[key] = text.trim()
  }
  for (const [key, label] of REVIEW_ACCURACY_FIELDS) {
    const accuracy = value[key]
    if (accuracy === undefined) continue
    if (accuracy !== null && typeof accuracy !== 'boolean') throw new Error(`${label}必须是 true、false 或 null`)
    result[key] = accuracy
  }
  return result
}

export function accuracyText(value: boolean | null | undefined): string {
  return value === true ? '准确' : value === false ? '不准确' : '未评价'
}
