/**
 * 同步失败文案的拼装规则。
 *
 * 生产现象（2026-12-01，Q2026113000061）：界面显示
 * 「压缩包已损坏（采集端可能生成了空包）：压缩包已损坏（已停止自动重试，可手动重试）」
 * ——固定文案给结论、服务端 message 也以同一句结论开头，拼接后同一件事说了两遍。
 * 这里锁住三件事：重复结论只出现一次、服务端的依据不能被吞、非重复场景维持原样。
 */

import { describe, expect, it } from 'vitest'
import { errorText, formatVdiUploadFailure } from '@/api/ticketSync'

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

  // 实测 low-disk（Q2026120301306，2026-12-03 19:32）：服务端 message 整段重述了
  // 固定文案的尾巴，直接拼接会把「已暂停写入（自动清理执行中，稍后重试）」说两遍，
  // 还把真正有用的磁盘余量挤到后面。数值必须留在结论后面。
  it('服务端 message 重述固定文案尾巴时去掉重复分句，保留磁盘数值', () => {
    expect(
      errorText('low-disk', '磁盘剩余 244.1 GiB，低于安全水位 250 GiB，已暂停写入（自动清理执行中，稍后重试）'),
    ).toBe('磁盘余量低于安全水位，已暂停写入（自动清理执行中，稍后重试）：磁盘剩余 244.1 GiB，低于安全水位 250 GiB')
  })

  it('服务端 message 与固定文案完全重合时只留固定文案', () => {
    expect(errorText('low-disk', '已暂停写入（自动清理执行中，稍后重试）')).toBe(
      '磁盘余量低于安全水位，已暂停写入（自动清理执行中，稍后重试）',
    )
  })

  it('未知错误码回退到服务端 message，再退到兜底文案', () => {
    expect(errorText('new-code', '服务端说明')).toBe('服务端说明')
    expect(errorText(null, '')).toBe('同步失败，请稍后重试')
  })

  it('VDI 内容无法唯一归类时提示补充实例信息', () => {
    expect(errorText('vdi-classification-required')).toBe(
      '归档内容无法自动归类，请确认 HCI/VDI 类型并补充组件、端类型或实例信息后重试',
    )
  })
})

describe('formatVdiUploadFailure', () => {
  it('保留规则校验失败的服务端具体原因', () => {
    expect(formatVdiUploadFailure({
      response: { status: 400, data: { error: 'vdi-upload-invalid', message: '压缩包根目录必须为 vdi' } },
    })).toBe('【规则或文件校验失败】压缩包根目录必须为 vdi')
  })

  it('区分网关、磁盘和网络失败', () => {
    expect(formatVdiUploadFailure({ response: { status: 413, data: {} } })).toContain('网关拒绝')
    expect(formatVdiUploadFailure({ response: { status: 507, data: { error: 'no-space', message: '磁盘不足' } } })).toBe(
      '【磁盘空间不足】磁盘不足',
    )
    expect(formatVdiUploadFailure({ message: 'Network Error' })).toBe('【网络或连接失败】Network Error')
  })
})
