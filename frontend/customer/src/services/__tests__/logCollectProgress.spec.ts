import { describe, expect, it } from 'vitest'
import {
  COLLECT_BAND_END,
  DELIVERY_BAND_END,
  clampPercent,
  computeOverallPercent,
  describeDirectUpload,
  formatByteCount,
  isDirectDeliveryForDisplay,
} from '../logCollectProgress'

/**
 * 回归背景（2026-10-30 现场 Q2026102901049）：
 * 进度条显示 100%，同一屏的状态文案是「正在从 HCI 拉取：0 字节」。
 * 根因是节点 percent 在采集结束时就到 100，旧实现用 Math.max 把它带进了整段交付。
 */
describe('computeOverallPercent 分段映射', () => {
  it('采集到 100 只代表整体走到采集段终点，不是任务完成', () => {
    expect(computeOverallPercent({ stage: 'collecting', nodePercent: 100 })).toBe(COLLECT_BAND_END)
  })

  it('刚开始拉取（0 字节）必须落在交付段起点，不能是 100', () => {
    expect(
      computeOverallPercent({ stage: 'pulling', nodePercent: 100, deliveryPercent: 0 }),
    ).toBe(COLLECT_BAND_END)
  })

  it('拉取结束（作业进度 50）落在交付段中点', () => {
    expect(
      computeOverallPercent({ stage: 'pulling', nodePercent: 100, deliveryPercent: 50 }),
    ).toBe(75)
  })

  it('分片上传结束（作业进度 100）到交付段终点，仍不是 100', () => {
    expect(
      computeOverallPercent({ stage: 'uploading', nodePercent: 100, deliveryPercent: 100 }),
    ).toBe(DELIVERY_BAND_END)
  })

  it('归档阶段停在交付段终点，由完成事件给 100', () => {
    expect(computeOverallPercent({ stage: 'relaying', nodePercent: 100 })).toBe(DELIVERY_BAND_END)
    expect(computeOverallPercent({ stage: 'done', nodePercent: 100 })).toBe(100)
  })

  it('全链路单调不倒退：采集 → 拉取 → 上传 → 归档 → 完成', () => {
    const samples = [
      computeOverallPercent({ stage: 'collecting', nodePercent: 40 }),
      computeOverallPercent({ stage: 'collecting', nodePercent: 100 }),
      computeOverallPercent({ stage: 'pulling', nodePercent: 100, deliveryPercent: 25 }),
      computeOverallPercent({ stage: 'uploading', nodePercent: 100, deliveryPercent: 80 }),
      computeOverallPercent({ stage: 'relaying', nodePercent: 100 }),
      computeOverallPercent({ stage: 'done', nodePercent: 100 }),
    ]
    for (let i = 1; i < samples.length; i += 1) {
      expect(samples[i]).toBeGreaterThanOrEqual(samples[i - 1])
    }
  })

  it('P1 直传原样使用节点百分比（节点数字本来就是采集 + 打包 + 发送）', () => {
    expect(
      computeOverallPercent({ stage: 'uploading', nodePercent: 85, deliveryPercent: 0, direct: true }),
    ).toBe(85)
    expect(computeOverallPercent({ stage: 'collecting', nodePercent: 100, direct: true })).toBe(100)
  })

  it('pulling 一定是平台中转，即使 direct 仍为真（P1 降级 P2 后 remote_url 未清）', () => {
    expect(
      computeOverallPercent({ stage: 'pulling', nodePercent: 100, deliveryPercent: 0, direct: true }),
    ).toBe(COLLECT_BAND_END)
  })

  it('缺省 / 越界 / 非数字一律夹到 0-100', () => {
    expect(computeOverallPercent({ stage: 'pulling', deliveryPercent: -20 })).toBe(COLLECT_BAND_END)
    expect(computeOverallPercent({ stage: 'pulling', deliveryPercent: 500 })).toBe(DELIVERY_BAND_END)
    expect(computeOverallPercent({ stage: 'collecting', nodePercent: Number.NaN })).toBe(0)
    expect(computeOverallPercent({ stage: 'collecting' })).toBe(0)
    expect(clampPercent('42')).toBe(42)
    expect(clampPercent(undefined)).toBe(0)
  })
})

/**
 * 回归背景（2026-11-24 Q2026091700436 / Q2026112400468）：
 * 9.84 GiB 与 9.86 GiB 的 P1 直传包，节点侧 5888 分片核实已传 66%，
 * 面板却恒显「发送中（85%）」——85% 是 acli 在采集+打包结束时的封顶值，
 * 上传阶段根本不涨。用户据此判定"卡死"，走向重新采集。
 */
describe('describeDirectUpload 直传上传文案', () => {
  it('绝不把节点封顶百分比伪装成上传进度', () => {
    const text = describeDirectUpload({ upload_state: '发送中', archive_size: 10563438951 })
    expect(text).not.toContain('85%')
    expect(text).not.toContain('%')
  })

  it('只报节点自报阶段 + 可核对的包大小', () => {
    const text = describeDirectUpload({ upload_state: '发送中', archive_size: 10563438951 })
    expect(text).toBe('正在发送到日志服务器：发送中，包 9.8 GB')
  })

  it('节点没报阶段时用中性词，不凭空补百分比', () => {
    expect(describeDirectUpload({})).toBe('正在发送到日志服务器：发送中')
    expect(describeDirectUpload(null)).toBe('正在发送到日志服务器：发送中')
  })

  it('包大小未知时不显示「0 字节」这类假事实', () => {
    expect(describeDirectUpload({ upload_state: 'Sending', archive_size: 0 })).toBe(
      '正在发送到日志服务器：Sending',
    )
  })
})

describe('formatByteCount 进度文案口径', () => {
  it('小于 1 KB 保留字节原值，不四舍五入成 0 KB', () => {
    expect(formatByteCount(0)).toBe('0 字节')
    expect(formatByteCount(900)).toBe('900 字节')
  })

  it('按量级选单位，避免「1129000 字节」这种无信息量的原文', () => {
    expect(formatByteCount(2048)).toBe('2.0 KB')
    expect(formatByteCount(3 * 1024 * 1024)).toBe('3.0 MB')
    expect(formatByteCount(2.5 * 1024 * 1024 * 1024)).toBe('2.5 GB')
    expect(formatByteCount(150 * 1024 * 1024 * 1024)).toBe('150 GB')
    expect(formatByteCount(undefined)).toBe('0 字节')
  })
})

/**
 * Q2026121800393：P1 失败自动降级 P2 后 upload_mode 已改写为 bridge_relay，
 * 但 remote_url 仍在。单看 remote_url 会把 P2 任务误判成直传，进度条按 P2
 * 分段（75%）、文案却走 P1「正在发送到日志服务器：失败」，同屏自相矛盾。
 * 进度与文案必须共用同一判据：平台拿到分片即 P2 铁证。
 */
describe('isDirectDeliveryForDisplay 交付路径判据', () => {
  it('纯 P1 直传（无平台分片）判为直传', () => {
    expect(isDirectDeliveryForDisplay('acli_direct', true, 0)).toBe(true)
  })

  it('残留 remote_url 但已有平台分片时判为 P2，不再误报 P1 失败', () => {
    expect(isDirectDeliveryForDisplay('bridge_relay', true, 9)).toBe(false)
  })

  it('upload_mode 已改写为 P2 且无分片时也判为 P2', () => {
    expect(isDirectDeliveryForDisplay('bridge_relay', false, 0)).toBe(false)
  })

  it('老记录缺 upload_mode、仅靠 remote_url 兜底时仍判直传', () => {
    expect(isDirectDeliveryForDisplay(undefined, true, 0)).toBe(true)
  })

  it('partCount 为 null/undefined 时按无分片处理，不误伤直传', () => {
    expect(isDirectDeliveryForDisplay('acli_direct', false, null)).toBe(true)
    expect(isDirectDeliveryForDisplay('acli_direct', false, undefined)).toBe(true)
  })
})
