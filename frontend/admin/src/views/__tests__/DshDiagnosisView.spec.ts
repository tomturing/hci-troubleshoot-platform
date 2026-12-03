/**
 * 「DSH小智」页面契约测试。
 *
 * 2026-12-03 起工单日志同步面板已从本页下线（同步、删除副本与清理记录统一在
 * 「日志收集 > 任务进展」），本页只剩 DSH 工作台。测试守住两件事：
 * 1. 会话入口只来自 /dsh/launch，不硬编码地址；
 * 2. 页面不再渲染任何工单同步/本地目录入口，避免功能重复上线后回归。
 */

import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import DshDiagnosisView from '../DshDiagnosisView.vue'

const shared = vi.hoisted(() => ({ launch: vi.fn() }))
vi.mock('@hci/shared', () => ({ createApiClient: () => ({ get: shared.launch }) }))

async function mountView() {
  const wrapper = mount(DshDiagnosisView, { global: { plugins: [ElementPlus] } })
  await flushPromises()
  return wrapper
}

describe('DshDiagnosisView', () => {
  beforeEach(() => {
    shared.launch.mockReset()
    shared.launch.mockResolvedValue({ data: { url: 'http://dsh.local/session' } })
  })

  it('用 /dsh/launch 返回的地址渲染 iframe，且不再残留工单同步面板', async () => {
    const wrapper = await mountView()

    expect(shared.launch).toHaveBeenCalledWith('/dsh/launch')
    expect(wrapper.find('iframe').attributes('src')).toBe('http://dsh.local/session')
    expect(wrapper.text()).not.toContain('工单日志同步')
    expect(wrapper.text()).not.toContain('本地工单目录')

    wrapper.unmount()
  })

  it('503 时提示服务正在启动，而不是空白页', async () => {
    shared.launch.mockRejectedValueOnce({ response: { status: 503 } })

    const wrapper = await mountView()

    expect(wrapper.text()).toContain('DSH 服务正在启动')
    expect(wrapper.find('iframe').exists()).toBe(false)

    wrapper.unmount()
  })
})
