/**
 * 收集脚本面板契约测试（模拟管理员人工操作）。
 *
 * 守住两件事：
 * 1. 版本历史同时展示 MD5 与 SHA256 摘要（含缩略提示与完整值 tooltip 内容）；
 * 2. 二进制版本点「查看」不报错，明确提示不可在线查看原文。
 */
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listScripts: vi.fn(),
  listScriptRevisions: vi.fn(),
  getScriptRevision: vi.fn(),
  createScript: vi.fn(),
  deleteScript: vi.fn(),
  getScript: vi.fn(),
  importScript: vi.fn(),
  resetScript: vi.fn(),
  saveScript: vi.fn(),
  setScriptEnabled: vi.fn(),
  uploadScriptBinary: vi.fn(),
  validateScript: vi.fn(),
}))

vi.mock('@/api/logCollectScript', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/logCollectScript')>()
  return { ...actual, ...api }
})

const ScriptManagePanel = (await import('../components/ScriptManagePanel.vue')).default

const MD5 = '8741edcee2a5354adefa78f10fa30cc0'
const SHA = 'a0b0ed5d9dd3aa14d12c5cf0b238e430fd7f2b5f1d66720fb9aae5c51ad1dff0'
const scriptRow = {
  code: 'asyscol',
  name: 'asyscol-2.6.8-1217-linux-amd64',
  interpreter: 'binary',
  content_bytes: 6439096,
  content_sha256: SHA,
  revision: 1,
  customized: true,
  source: 'import',
  enabled: true,
  binary: true,
  ref_usable: false,
  in_baseline: false,
  arch: 'x86_64',
  variants: [
    {
      arch: 'x86_64',
      revision: 1,
      name: 'asyscol-2.6.8-1217-linux-amd64',
      interpreter: 'binary',
      content_bytes: 6439096,
      content_sha256: SHA,
      binary: true,
      enabled: true,
      customized: true,
      source: 'import',
    },
  ],
}
const revisionRow = {
  code: 'asyscol',
  revision: 1,
  arch: 'x86_64',
  name: 'asyscol-2.6.8-1217-linux-amd64',
  interpreter: 'binary',
  content_sha256: SHA,
  content_md5: MD5,
  content_bytes: 6439096,
  binary: true,
  change_note: '初始版本',
  source: 'import',
  enabled: true,
  created_by: 'admin',
  created_at: '2026-12-17T06:20:10+00:00',
}

beforeEach(() => {
  vi.clearAllMocks()
  api.listScripts.mockResolvedValue({
    scripts: [scriptRow],
    total: 1,
    baseline_total: 3,
    baseline_source: 'demo',
  })
  api.listScriptRevisions.mockResolvedValue([revisionRow])
  api.getScriptRevision.mockResolvedValue({
    ...revisionRow,
    content: null,
  })
})

afterEach(() => {
  document.body.innerHTML = ''
})

function mountPanel() {
  return mount(ScriptManagePanel, {
    attachTo: document.body,
    global: { plugins: [ElementPlus] },
  })
}

function findButton(wrapper: ReturnType<typeof mountPanel>, text: string) {
  return wrapper.findAll('button').find((item) => item.text() === text)
}

describe('收集脚本面板', () => {
  it('版本历史展示 MD5 与 SHA256 摘要', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    await findButton(wrapper, '版本历史')!.trigger('click')
    await flushPromises()

    expect(api.listScriptRevisions).toHaveBeenCalledWith('asyscol', 'x86_64')
    const text = document.body.textContent ?? ''
    expect(text).toContain('MD5 / SHA256')
    expect(text).toContain(`${MD5.slice(0, 16)}…`)
    expect(text).toContain(`${SHA.slice(0, 16)}…`)
    wrapper.unmount()
  })

  it('二进制版本点「查看」不报错并提示不可在线查看原文', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    await findButton(wrapper, '版本历史')!.trigger('click')
    await flushPromises()
    await findButton(wrapper, '查看')!.trigger('click')
    await flushPromises()

    expect(api.getScriptRevision).toHaveBeenCalledWith('asyscol', 1, 'x86_64')
    expect(document.body.textContent ?? '').toContain('该版本为二进制脚本，不支持在线查看原文')
    wrapper.unmount()
  })

  it('编辑态选择新二进制文件只更新展示名，不覆盖文件名并按原 code 保存新版本', async () => {
    api.uploadScriptBinary.mockResolvedValue({ code: 'asyscol', arch: 'x86_64', revision: 2 })
    const wrapper = mountPanel()
    await flushPromises()

    await findButton(wrapper, '编辑')!.trigger('click')
    await flushPromises()

    const newFile = new File(
      [new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00])],
      'asyscol-2.6.9-1224-linux-amd64',
      { type: 'application/octet-stream' },
    )
    const fileInput = document.body.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(fileInput, 'files', { value: [newFile], configurable: true })
    fileInput.dispatchEvent(new Event('change'))
    await flushPromises()

    // 文件名保持 asyscol，展示名更新为上传文件名
    const inputs = Array.from(document.body.querySelectorAll('.el-drawer input.el-input__inner')) as HTMLInputElement[]
    const values = inputs.map((el) => el.value)
    expect(values).toContain('asyscol')
    expect(values).toContain('asyscol-2.6.9-1224-linux-amd64')
    // 变更说明输入框（placeholder 包含「必填」）
    const noteInput = inputs.find((el) => el.placeholder.includes('必填'))!
    noteInput.value = '升级到 2.6.9-1224'
    noteInput.dispatchEvent(new Event('input'))
    await flushPromises()

    const saveBtn = Array.from(document.body.querySelectorAll('.el-drawer button')).find(
      (btn) => btn.textContent?.trim() === '保存新版本',
    ) as HTMLButtonElement
    saveBtn.click()
    await flushPromises()

    expect(api.uploadScriptBinary).toHaveBeenCalledTimes(1)
    expect(api.uploadScriptBinary).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'asyscol',
        arch: 'x86_64',
        mode: 'save',
        name: 'asyscol-2.6.9-1224-linux-amd64',
        change_note: '升级到 2.6.9-1224',
        data: newFile,
      }),
    )
    wrapper.unmount()
  })
})
