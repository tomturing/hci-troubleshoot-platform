import { describe, expect, it } from 'vitest'
import { accuracyText, parseSessionReview, type SessionReview } from '../src/operations.js'

describe('运营复盘输入边界', () => {
  it('区分未提供、清空和否定评价，保留原因中的换行', () => {
    expect(parseSessionReview({})).toEqual({})
    expect(parseSessionReview({ kbCaseId: '  KB123  ', kbCaseAssociationReason: ' 相同错误\n相同版本 ', issueLabelNote: '  证据链未覆盖完整  ', firstRootCauseAccurate: false, firstSolutionAccurate: null })).toEqual({
      kbCaseId: 'KB123', kbCaseAssociationReason: '相同错误\n相同版本', issueLabelNote: '证据链未覆盖完整', firstRootCauseAccurate: false, firstSolutionAccurate: null,
    })
    expect(parseSessionReview({ kbCaseId: '  ' })).toEqual({ kbCaseId: '' })
    expect([true, false, null, undefined].map(accuracyText)).toEqual(['准确', '不准确', '未评价', '未评价'])
  })

  it.each([
    { kbCaseId: 123 }, { kbCaseAssociationReason: null }, { rootCauseAccuracyReason: [] },
    { solutionAccuracyReason: {} }, { issueLabelNote: [] }, { firstRootCauseAccurate: 'false' }, { firstSolutionAccurate: 0 },
    { kbCaseId: 'a'.repeat(201) }, { kbCaseAssociationReason: 'a'.repeat(4001) },
    { rootCauseAccuracyReason: 'a'.repeat(4001) }, { solutionAccuracyReason: 'a'.repeat(4001) }, { issueLabelNote: 'a'.repeat(4001) },
  ])('拒绝非法字段且包含字段说明：%j', value => {
    expect(() => parseSessionReview(value as SessionReview)).toThrow(/KB案例|准确|问题标签/)
  })
})
