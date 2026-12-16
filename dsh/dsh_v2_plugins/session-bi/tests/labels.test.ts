import { describe, expect, it } from 'vitest'
import { ISSUE_LABELS, validIssueLabels } from '../src/labels.js'

describe('会话运营问题标签', () => {
  it('包含分析不彻底选项并可被保存边界接受', () => {
    expect(ISSUE_LABELS).toContainEqual(expect.objectContaining({ key: 'ANALYSIS_INCOMPLETE', name: '分析不彻底' }))
    expect(validIssueLabels(['ANALYSIS_INCOMPLETE', 'ANALYSIS_INCOMPLETE', 'UNKNOWN'])).toEqual(['ANALYSIS_INCOMPLETE'])
  })
})
