/**
 * 同步失败文案的拼装规则。
 *
 * 生产现象（2026-12-01，Q2026113000061）：界面显示
 * 「压缩包已损坏（采集端可能生成了空包）：压缩包已损坏（已停止自动重试，可手动重试）」
 * ——固定文案给结论、服务端 message 也以同一句结论开头，拼接后同一件事说了两遍。
 * 这里锁住三件事：重复结论只出现一次、服务端的依据不能被吞、非重复场景维持原样。
 */

import { describe, expect, it } from 'vitest'
import { errorText } from '@/api/ticketSync'

describe('errorText', () => {
  it('服务端 message 重复结论时不把结论说两遍', () => {
    expect(errorText('archive-corrupt', '压缩包已损坏（已停止自动重试，可手动重试）')).toBe(
      '压缩包已损坏（采集端可能生成了空包）：已停止自动重试，可手动重试',
    )
  })

  it('服务端 message 只剩同一句结论时直接用固定文案', () => {
    expect(errorText('archive-corrupt', '压缩包已损坏')).toBe(
      '压缩包已损坏（采集端可能生成了空包）',
    )
  })

  it('服务端补充不带括号时原样接在结论后面', () => {
    expect(errorText('archive-corrupt', '压缩包已损坏 已停止自动重试')).toBe(
      '压缩包已损坏（采集端可能生成了空包）：已停止自动重试',
    )
  })

  it('服务端 message 是独立依据时保持"结论：依据"的拼接', () => {
    expect(errorText('quota-exceeded', '解压后文件数 107185 超过上限 50000')).toBe(
      '超出服务解压上限：解压后文件数 107185 超过上限 50000',
    )
    expect(errorText('too-large', '归档 999 字节超过单工单上限 100')).toBe(
      '工单包过大，超过单工单上限：归档 999 字节超过单工单上限 100',
    )
  })

  it('没有服务端 message 时只用固定文案', () => {
    expect(errorText('archive-corrupt')).toBe('压缩包已损坏（采集端可能生成了空包）')
    expect(errorText('archive-corrupt', null)).toBe('压缩包已损坏（采集端可能生成了空包）')
  })

  it('未知错误码回退到服务端 message，再退到兜底文案', () => {
    expect(errorText('new-code', '服务端说明')).toBe('服务端说明')
    expect(errorText(null, '')).toBe('同步失败，请稍后重试')
  })
})
