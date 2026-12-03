/**
 * 「DSH小服」页面契约测试。
 *
 * 守住三件事：
 * 1. 会话入口只来自 /dsh-offline/launch，不硬编码地址；
 * 2. 标题栏是单行结构（一个 .dsh-info-text 承载全部文案），不再拆成标题 + 副标题；
 * 3. 标题栏结构与文案形态与「DSH小智」页一致，两页切换时高度与观感不跳。
 */

import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import DshDiagnosisView from '../DshDiagnosisView.vue'
import DshOfflineDiagnosisView from '../DshOfflineDiagnosisView.vue'

const shared = vi.hoisted(() => ({ launch: vi.fn() }))
vi.mock('@hci/shared', () => ({ createApiClient: () => ({ get: shared.launch }) }))

async function mountView() {
  const wrapper = mount(DshOfflineDiagnosisView, { global: { plugins: [ElementPlus] } })
  await flushPromises()
  return wrapper
}

describe('DshOfflineDiagnosisView', () => {
  beforeEach(() => {
    shared.launch.mockReset()
    shared.launch.mockResolvedValue({ data: { url: 'http://dsh-v2.local/session' } })
  })

  it('用 /dsh-offline/launch 返回的地址渲染 iframe', async () => {
    const wrapper = await mountView()

    expect(shared.launch).toHaveBeenCalledWith('/dsh-offline/launch')
    expect(wrapper.find('iframe').attributes('src')).toBe('http://dsh-v2.local/session')
    expect(wrapper.text()).not.toContain('工单日志同步')

    wrapper.unmount()
  })

  it('标题栏是单行结构：名称与技术栈标识在同一段文字里', async () => {
    const wrapper = await mountView()

    const infoTexts = wrapper.findAll('.dsh-info-text')
    expect(infoTexts).toHaveLength(1)
    expect(infoTexts[0].text()).toBe('DSH小服（deepseek-harness-wecom + session-bi + DSH-V2）')
    // 旧的副标题节点不得回归，否则标题栏会重新变成两行
    expect(wrapper.find('.dsh-title').exists()).toBe(false)
    expect(wrapper.find('.dsh-subtitle').exists()).toBe(false)

    wrapper.unmount()
  })

  it('标题栏结构与「DSH小智」页一致', async () => {
    const offline = await mountView()
    const diagnosis = mount(DshDiagnosisView, { global: { plugins: [ElementPlus] } })
    await flushPromises()

    for (const wrapper of [offline, diagnosis]) {
      expect(wrapper.find('.dsh-actions-bar').exists()).toBe(true)
      expect(wrapper.findAll('.dsh-info-text')).toHaveLength(1)
    }
    // 两页都按「名称（标识）」的单行写法展示，不能一边是长句、一边是短名
    expect(diagnosis.find('.dsh-info-text').text()).toBe('DSH小智（DeepSeek Harness）')

    offline.unmount()
    diagnosis.unmount()
  })

  it('503 时提示实例正在启动，而不是空白页', async () => {
    shared.launch.mockRejectedValueOnce({ response: { status: 503 } })

    const wrapper = await mountView()

    expect(wrapper.text()).toContain('DSH小服（DSH-V2）正在启动')
    expect(wrapper.find('iframe').exists()).toBe(false)

    wrapper.unmount()
  })
})
