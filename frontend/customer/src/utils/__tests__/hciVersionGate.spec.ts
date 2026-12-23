import { describe, expect, it, vi } from 'vitest'

const { alertMock } = vi.hoisted(() => ({ alertMock: vi.fn() }))
vi.mock('element-plus', () => ({ ElMessageBox: { alert: alertMock } }))

import {
  assertHciVersionSupported,
  compareHciVersion,
  evaluateHciVersion,
  hciVersionUnsupportedMessage,
  parseHciVersionOutput,
} from '../hciVersionGate'

describe('hciVersionGate', () => {
  it('解析保留补丁后缀并过滤 acli 版本噪声', () => {
    expect(parseHciVersionOutput('5.8.5_R1_CSSP4.0.12\n')).toBe('5.8.5_R1_CSSP4.0.12')
    expect(parseHciVersionOutput('ProductVersion=6.2.0_R2\n')).toBe('6.2.0_R2')
    expect(parseHciVersionOutput('acli 1.0.4\n6.3.0_R1\n')).toBe('6.3.0_R1')
    expect(parseHciVersionOutput('')).toBe('')
  })

  it('按整数逐位比较，6.10.0 大于 6.3.0', () => {
    expect(compareHciVersion('6.10.0_R2', '6.3.0')).toBe(1)
    expect(compareHciVersion('6.3.0_R1', '6.3.0')).toBe(0)
    expect(compareHciVersion('5.8.5_R1_CSSP4.0.12', '6.3.0')).toBe(-1)
    expect(compareHciVersion('invalid', '6.3.0')).toBeNull()
  })

  it('三态判定：未知保守放行并留 WARN', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    alertMock.mockReset()
    const gate = await assertHciVersionSupported('', { caseId: 'Q1', action: 'install' })
    expect(gate.state).toBe('unknown')
    expect(alertMock).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith('[hci-version-gate] 未读到 HCI 版本，保守放行并同步留痕', expect.objectContaining({
      event: 'hci_version_gate',
      caseId: 'Q1',
      action: 'install',
    }))
    warn.mockRestore()
  })

  it('低版本弹出必须由用户确认才能关闭的错误框并抛 LC-INSTALL-013', async () => {
    alertMock.mockReset().mockResolvedValue(undefined)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(
      assertHciVersionSupported('5.8.5_R1_CSSP4.0.12', { caseId: 'Q2026122201451', action: 'reinstall' }),
    ).rejects.toMatchObject({ code: 'LC-INSTALL-013' })
    expect(alertMock).toHaveBeenCalledTimes(1)
    const [message, title, options] = alertMock.mock.calls[0]
    expect(title).toBe('HCI 版本不支持安装 acli')
    expect(message).toContain('5.8.5_R1_CSSP4.0.12')
    expect(message).toContain('请先将集群升级至 HCI 6.3.0 及以上版本，再回到本页面执行「重新安装 / 重新采集」或 上升「人工处理」。')
    expect(options).toMatchObject({
      confirmButtonText: '我知道了',
      showCancelButton: false,
      showClose: false,
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'error',
    })
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('6.3.0 及以上版本直接放行', async () => {
    alertMock.mockReset()
    expect((await assertHciVersionSupported('6.10.0_R2', { action: 'case_create' })).state).toBe('supported')
    expect((await assertHciVersionSupported('6.3.0_R1', { action: 'install' })).state).toBe('supported')
    expect(alertMock).not.toHaveBeenCalled()
  })

  it('文案包含实测版本、支持下限与人工处理路径', () => {
    const text = hciVersionUnsupportedMessage('5.8.5_R1_CSSP4.0.12')
    expect(text).toContain('当前 HCI 版本：5.8.5_R1_CSSP4.0.12')
    expect(text).toContain('acli 支持要求：HCI >= 6.3.0')
    expect(text).toContain('上升「人工处理」')
  })
})
