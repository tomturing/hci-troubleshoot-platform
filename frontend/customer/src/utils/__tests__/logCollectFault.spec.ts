/**
 * 客户侧故障文案出口的权威码优先级。
 *
 * 回归事故（Q2026120301306）：平台自己生成的解释文案里写了「常见原因为节点打包时
 * 磁盘空间不足」，这句猜测经关键词归类被当成真实故障，页面顶部弹出磁盘空间不足的
 * 横幅（当时原文「HCI环境：HCI磁盘空间不足；请联系管理员确认/sf可用空间」）——而
 * 节点 df 可用 24G、
 * 平台探测器 available_mb=24588、采集日志全程无 ENOSPC。
 *
 * 第一性原理：文案是**给人看的解释**，码是**机器给的结论**。两者不能互为输入。
 */
import { describe, expect, it } from 'vitest'
import { customerFaultText, faultCodeOf, withFaultCode } from '../logCollectFault'

describe('withFaultCode / faultCodeOf', () => {
  it('把规范码挂到异常上，任何 catch 都能取回', () => {
    const err = withFaultCode(new Error('节点上未找到压缩包'), 'LC-TRANSFER-001')
    expect(err.message).toBe('节点上未找到压缩包')
    expect(err.errorCode).toBe('LC-TRANSFER-001')
    expect(faultCodeOf(err)).toBe('LC-TRANSFER-001')
  })

  it('非 Error 输入包成 Error，不丢原文', () => {
    const err = withFaultCode('纯字符串错误', 'LC-TRANSFER-014')
    expect(err).toBeInstanceOf(Error)
    expect(err.message).toBe('纯字符串错误')
    expect(faultCodeOf(err)).toBe('LC-TRANSFER-014')
  })

  it('码大小写与空白归一，未知码不挂载', () => {
    expect(faultCodeOf(withFaultCode(new Error('x'), ' lc-transfer-001 '))).toBe('LC-TRANSFER-001')
    expect(faultCodeOf(withFaultCode(new Error('x'), 'LC-NOT-EXIST'))).toBe('')
    expect(faultCodeOf(withFaultCode(new Error('x'), ''))).toBe('')
    expect(faultCodeOf(new Error('x'))).toBe('')
    expect(faultCodeOf(null)).toBe('')
  })
})

describe('customerFaultText 的码优先级', () => {
  it('异常携带的权威码优先于文本关键词：说明文案提到磁盘也不得判成磁盘故障', () => {
    // 旧文案原样重现：这句话本身含「磁盘空间不足」，纯靠关键词会归成 LC-HCI-002。
    const misleading = new Error(
      '节点上未找到压缩包（P2 中转不会因直传自删，常见原因为节点打包时磁盘空间不足或打包超时未生成产物）',
    )
    // 不带码时，文本里没有别的线索，只能按关键词猜（这就是事故路径，仅作对照）。
    expect(customerFaultText(misleading)).toContain('磁盘')

    // 带上桥给的权威码后，必须用码解释，不得再出现磁盘结论。
    const coded = withFaultCode(misleading, 'LC-TRANSFER-001')
    const text = customerFaultText(coded)
    expect(text).not.toContain('磁盘')
    expect(text).toBe(customerFaultText(misleading, 'LC-TRANSFER-001'))
  })

  it('调用点显式给的码优先级最高', () => {
    const coded = withFaultCode(new Error('任意文本'), 'LC-TRANSFER-001')
    expect(customerFaultText(coded, 'LC-TRANSFER-014')).toBe(
      customerFaultText('任意文本', 'LC-TRANSFER-014'),
    )
  })

  it('既无显式码也无自带码时，退回关键词归类而不是报错', () => {
    expect(customerFaultText(new Error('ssh: connect to host 10.0.0.1 port 22: Connection refused')))
      .toContain('SSH')
  })
})