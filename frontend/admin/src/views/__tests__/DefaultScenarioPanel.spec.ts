/**
 * 默认场景清单面板契约测试（模拟管理员人工操作）。
 *
 * 守住四件事：
 * 1. 模块由父页面的二级页签指定，本组件不再提供模块下拉；
 * 2. 未改过的模块明确标注「平台默认快照」；
 * 3. 编辑路径后上报 dirty，保存必须先把条目交给服务端试算，再提交服务端保存；
 * 4. 切换模块后回到服务端权威清单，不残留上一个场景的草稿；
 * 5. 422 校验失败时弹框必须显示服务端可读原因，绝不能是空内容或一个原始数组。
 */
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage } from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listDefaultManifests: vi.fn(),
  validateDefaultManifest: vi.fn(),
  saveDefaultManifest: vi.fn(),
  resetDefaultManifest: vi.fn(),
}))

vi.mock('@/api/logCollectDefaultScenario', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/logCollectDefaultScenario')>()
  return { ...actual, ...api }
})

const DefaultScenarioPanel = (await import('../components/DefaultScenarioPanel.vue')).default

const vmStart = {
  module: 'vm_start',
  label: '虚拟机开机失败',
  customized: false,
  revision: 0,
  item_count: 1,
  sha256: 'a'.repeat(64),
  items: [{ action: 'copy', path: '/var/log/vm.log', category: 'log', note: null }],
}

const network = {
  ...vmStart,
  module: 'network',
  label: '网络异常',
  items: [{ action: 'copy', path: '/var/log/network.log', category: 'log', note: null }],
}

beforeEach(() => {
  vi.clearAllMocks()
  api.listDefaultManifests.mockResolvedValue({
    manifests: [vmStart, network],
    sources: [],
    total_items: 2,
  })
  api.validateDefaultManifest.mockResolvedValue({
    ok: true,
    item_count: 1,
    sha256: 'b'.repeat(64),
    bytes: 120,
    preview_text: '[{"action":"copy","path":"/var/log/vm-start.log"}]',
    issues: [],
  })
  api.saveDefaultManifest.mockResolvedValue({
    module: 'vm_start', revision: 1, item_count: 1, sha256: 'b'.repeat(64), bytes: 120,
  })
  api.resetDefaultManifest.mockResolvedValue(undefined)
})

function mountPanel(module = 'vm_start') {
  return mount(DefaultScenarioPanel, {
    props: { module },
    global: { plugins: [ElementPlus] },
  })
}

describe('默认场景清单面板', () => {
  it('按指定模块加载，标注未自定义，且没有模块下拉与说明文案', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    expect(api.listDefaultManifests).toHaveBeenCalled()
    expect(wrapper.text()).toContain('平台默认快照')
    expect(wrapper.text()).not.toContain('默认场景：')
    expect(wrapper.text()).not.toContain('只保存被改过的模块')
    // input 的 value 不是文本节点，必须从 DOM 元素取值。
    expect(
      wrapper
        .findAll('input')
        .some((item) => (item.element as HTMLInputElement).value === '/var/log/vm.log'),
    ).toBe(true)
    wrapper.unmount()
  })

  it('修改路径后上报 dirty，保存时先试算再提交', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    const pathInput = wrapper
      .findAll('input')
      .find((item) => (item.element as HTMLInputElement).value === '/var/log/vm.log')
    expect(pathInput).toBeTruthy()
    await pathInput!.setValue('/var/log/vm-start.log')
    await flushPromises()

    expect(wrapper.emitted('update:dirty')?.flat()).toContain(true)

    const saveButton = wrapper.findAll('button').find((item) => item.text() === '保存清单')
    expect(saveButton).toBeTruthy()
    await saveButton!.trigger('click')
    await flushPromises()

    expect(api.validateDefaultManifest).toHaveBeenCalledWith([
      expect.objectContaining({ path: '/var/log/vm-start.log' }),
    ])
    expect(api.saveDefaultManifest).toHaveBeenCalledWith('vm_start', [
      expect.objectContaining({ path: '/var/log/vm-start.log' }),
    ])
    // 保存成功后重新拉取列表：界面必须回到服务端权威版本，而不是继续显示本地草稿。
    expect(api.listDefaultManifests).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('切换模块后加载新场景清单，不残留上一场景的草稿', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    await wrapper.setProps({ module: 'network' })
    await flushPromises()

    const values = wrapper
      .findAll('input')
      .map((item) => (item.element as HTMLInputElement).value)
    expect(values).toContain('/var/log/network.log')
    expect(values).not.toContain('/var/log/vm.log')
    expect(wrapper.emitted('update:dirty')?.flat()).toContain(false)
    wrapper.unmount()
  })

  it('422 校验失败时弹框显示服务端可读原因而非空内容', async () => {
    // 复刻现场：后端 CustomScenarioItem 校验把 `cat /proc/cmdline` 判为非绝对路径，
    // FastAPI 422 的 detail 是数组；共享拦截器已把 error.message 压成可读文案。
    const readable = 'copy 条目必须是绝对路径（以 / 开头）'
    const axiosError = {
      message: readable,
      response: {
        status: 422,
        data: {
          detail: [
            {
              type: 'value_error',
              loc: ['body', 'items', 1],
              msg: `Value error, ${readable}`,
              ctx: { error: readable },
              input: { action: 'copy', path: 'cat /proc/cmdline', category: 'log' },
            },
          ],
        },
      },
    }
    api.validateDefaultManifest.mockRejectedValueOnce(axiosError)
    const errorSpy = vi.spyOn(ElMessage, 'error').mockImplementation(() => ({} as any))

    const wrapper = mountPanel()
    await flushPromises()

    const validateButton = wrapper.findAll('button').find((item) => item.text() === '校验并预览')
    expect(validateButton).toBeTruthy()
    await validateButton!.trigger('click')
    await flushPromises()

    // 关键回归：传给 ElMessage.error 的必须是非空字符串，绝不能是原始 detail 数组
    expect(errorSpy).toHaveBeenCalledTimes(1)
    const shown = errorSpy.mock.calls[0][0]
    expect(typeof shown).toBe('string')
    expect(shown).toBe('copy 条目必须是绝对路径（以 / 开头）')
    expect(shown).not.toBe(axiosError.response.data.detail)
    expect(api.saveDefaultManifest).not.toHaveBeenCalled()

    errorSpy.mockRestore()
    wrapper.unmount()
  })
})
