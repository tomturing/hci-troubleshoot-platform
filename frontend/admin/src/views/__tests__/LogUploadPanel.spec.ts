/**
 * 「日志上传」管理页契约测试。
 *
 * 守住四条已确认的边界：
 * 1. 客户名与 client_id 同时展示；未关联客户时显示占位而不是编造名字；
 * 2. 30s 真实进度轮询只查「进行中」的行；首次加载对已交付/失败行一次性补查并缓存，
 *    既让终态归档结果可见，又不把 N 个终态任务塞进轮询；
 * 3. 「查不到 ≠ 失败」：no_record/unsupported 只陈述观测，不出现失败结论；
 * 4. 页面只对工单的**本地同步副本**开放删除/手动同步，并单独提供 VDI 压缩包上传；
 *    不出现重新核验/终止/导出入口，也不展示任何删除命令。定时器在卸载时必须清理。
 */

import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listAdminTasks: vi.fn(),
  getDestinationProgress: vi.fn(),
  getHostResults: vi.fn(),
  getAdminTask: vi.fn(),
  getTransferMetrics: vi.fn(),
  getNetworkProbe: vi.fn(),
  getArtifactManifest: vi.fn(),
  getProcessLogs: vi.fn(),
  getProcessLogContent: vi.fn(),
  getTaskEnvironmentHciVersion: vi.fn(),
}))

vi.mock('@/api/logCollectAdminTasks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/logCollectAdminTasks')>()
  return { ...actual, ...api }
})

// 同步解压列来自另一个服务：必须单独 mock，否则测试会打到真实 /ticket-sync/。
const syncApi = vi.hoisted(() => ({
  fetchSyncArtifacts: vi.fn(),
  deleteSyncArtifact: vi.fn(),
  createSyncJob: vi.fn(),
  cancelSyncJob: vi.fn(),
  uploadHciGuestArchive: vi.fn(),
  uploadVdiArchive: vi.fn(),
  previewVdiImport: vi.fn(),
  commitVdiImport: vi.fn(),
  fetchCleanupEvents: vi.fn(),
}))

vi.mock('@/api/ticketSync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/ticketSync')>()
  return { ...actual, ...syncApi }
})

const LogUploadPanel = (await import('../components/LogUploadPanel.vue')).default

const activeTask = {
  task_id: 'task-active',
  case_id: 'Q2026111000243',
  client_id: 'client-abc',
  customer_name: '示例客户',
  origin_node_ip: '172.28.25.1',
  upload_mode: 'acli_direct',
  status: 'uploading',
  progress: 80,
  archive_size: 885094930,
  delivery_status: 'uploading',
  relay_status: 'none',
  relay_upload_id: null,
  integrity_state: 'unverified',
  archive_check: null,
  error_code: null,
  error_message: null,
  trace_id: 'trace-1',
  created_at: '2026-11-10T02:46:37Z',
  finished_at: null,
  delivery_finished_at: null,
}

const doneTask = {
  ...activeTask,
  task_id: 'task-done',
  case_id: 'Q2026111000244',
  customer_name: null,
  client_id: 'client-xyz',
  status: 'completed',
  progress: 100,
  delivery_status: 'delivered',
  finished_at: '2026-11-10T11:02:02Z',
  delivery_finished_at: '2026-11-10T11:02:02Z',
}

const summary = {
  total: 2, transferring: 1, delivered: 1, unverified: 0, failed: 0,
  p1: { total: 2, transferring: 1, delivered: 1, unverified: 0, failed: 0 },
  p2: { total: 0, transferring: 0, delivered: 0, unverified: 0, failed: 0 },
}

beforeEach(() => {
  for (const mock of Object.values(api)) mock.mockReset()
  for (const mock of Object.values(syncApi)) mock.mockReset()
  syncApi.fetchSyncArtifacts.mockResolvedValue({ items: [], root: null })
  syncApi.deleteSyncArtifact.mockResolvedValue(undefined)
  syncApi.createSyncJob.mockResolvedValue(undefined)
  syncApi.cancelSyncJob.mockResolvedValue(undefined)
  syncApi.uploadHciGuestArchive.mockResolvedValue({ fileCount: 1, batchId: 'guest-1' })
  syncApi.uploadVdiArchive.mockResolvedValue({ fileCount: 1 })
  syncApi.commitVdiImport.mockResolvedValue({ fileCount: 2 })
  syncApi.fetchCleanupEvents.mockResolvedValue({ items: [], last24h: {}, thresholds: null })
  api.getAdminTask.mockResolvedValue({ ...doneTask, transfer: null, network: null })
  api.getHostResults.mockResolvedValue({ task_id: 'task-done', items: [], reported_at: null, source: 'bridge_execution_logs' })
  api.getTransferMetrics.mockResolvedValue({ task_id: 'task-done', items: [], latest: null })
  api.getNetworkProbe.mockResolvedValue({ task_id: 'task-done', network: null })
  api.getArtifactManifest.mockResolvedValue({ task_id: 'task-done', items: [] })
  api.getProcessLogs.mockResolvedValue({ task_id: 'task-done', items: [] })
  api.getProcessLogContent.mockResolvedValue({ content: '', truncated: false })
  api.getTaskEnvironmentHciVersion.mockResolvedValue(null)
  api.listAdminTasks.mockResolvedValue({
    items: [activeTask, doneTask], total: 2, page: 1, page_size: 20, summary,
  })
  api.getDestinationProgress.mockResolvedValue({
    task_id: 'task-active',
    path: 'P1',
    state: 'done',
    progress: 100,
    uploaded_size: 885094930,
    file_size: 885094930,
    received_chunks: 85,
    chunk_total: 85,
    target_path: '/sf/log/Q2026111000243/Q2026111000243.zip',
    sha256: 'c'.repeat(64),
    finished_at: '2026-11-10T11:02:02Z',
    checked_at: '2026-11-10T11:02:03Z',
    reason: null,
  })
})

async function mountPanel() {
  const wrapper = mount(LogUploadPanel, { global: { plugins: [ElementPlus] } })
  await flushPromises()
  await flushPromises()
  return wrapper
}

describe('LogUploadPanel', () => {
  it('展示汇总条、客户名与 client_id，未关联客户显示占位', async () => {
    const wrapper = await mountPanel()
    const text = wrapper.text()
    expect(text).toContain('示例客户')
    expect(text).toContain('client-abc')
    expect(text).toContain('未关联客户')
    expect(text).toContain('P1 直传 / P2 中转')
    wrapper.unmount()
  })

  it('首次加载对已交付行补查一次，30s 轮询仍只查在途行', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      const wrapper = await mountPanel()
      expect(api.getDestinationProgress).toHaveBeenCalledTimes(2)
      expect(api.getDestinationProgress).toHaveBeenCalledWith('task-active')
      expect(api.getDestinationProgress).toHaveBeenCalledWith('task-done')
      expect(wrapper.text()).toContain('日志服务器已收妥（服务端 sha256: cccccccccccc…）')
      expect(wrapper.text()).not.toContain('与源包一致')

      api.getDestinationProgress.mockClear()
      vi.advanceTimersByTime(30_000)
      await flushPromises()
      expect(api.getDestinationProgress).toHaveBeenCalledTimes(1)
      expect(api.getDestinationProgress).toHaveBeenCalledWith('task-active')
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('采集已终态但交付仍 queued 的僵尸不再当作在途，也不进轮询', async () => {
    // 2026-11-12 口径修复：旧 isActive 用 OR，采集已 failed + delivery=queued 会被
    // 当成「传输中」每 30s 去打 5888；那是个永远不会推进的会话，纯噪音。
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      const zombie = {
        ...activeTask,
        task_id: 'task-zombie',
        case_id: 'Q2026111000245',
        status: 'failed',
        progress: 0,
        delivery_status: 'queued',
        error_code: 'LC-PLATFORM-013',
        error_message: '采集已终态（failed），交付会话仍排队中，判定为僵尸会话已清理（061）',
      }
      api.listAdminTasks.mockResolvedValue({
        items: [zombie], total: 1, page: 1, page_size: 20, summary,
      })
      const wrapper = await mountPanel()
      // 首次加载也不查：它既不是已交付（无需补查归档结果），也不是在途。
      expect(api.getDestinationProgress).not.toHaveBeenCalled()

      vi.advanceTimersByTime(30_000)
      await flushPromises()
      expect(api.getDestinationProgress).not.toHaveBeenCalled()
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('失败行首次加载核对归档事实，并与最近一次失败并列展示', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      const failed = {
        ...activeTask,
        task_id: 'task-failed',
        case_id: 'Q2026111900236',
        status: 'failed',
        progress: 0,
        delivery_status: 'queued',
        error_code: 'LC-ENV-004',
        display: { conclusion: 'failed', conclusion_label: '失败', conclusion_tone: 'error', conditions: [], phase_label: '已结束' },
      }
      api.listAdminTasks.mockResolvedValue({
        items: [failed], total: 1, page: 1, page_size: 20, summary,
      })
      const wrapper = await mountPanel()
      expect(api.getDestinationProgress).toHaveBeenCalledTimes(1)
      expect(api.getDestinationProgress).toHaveBeenCalledWith('task-failed')
      expect(wrapper.text()).toContain('本工单已有归档')
      expect(wrapper.text()).not.toContain('与源包一致')

      api.getDestinationProgress.mockClear()
      vi.advanceTimersByTime(30_000)
      await flushPromises()
      expect(api.getDestinationProgress).not.toHaveBeenCalled()
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('采集仍在上传但交付已收妥的任务也不再计入在途', async () => {
    // 交付 delivered 意味着平台已收妥（sha256 校验过）；节点侧 status 只是没来得及
    // 更新到 completed。把它算作「传输中」会让面板数字永远偏高。
    const deliveredButUploading = {
      ...activeTask,
      task_id: 'task-settled',
      status: 'uploading',
      delivery_status: 'delivered',
    }
    api.listAdminTasks.mockResolvedValue({
      items: [deliveredButUploading], total: 1, page: 1, page_size: 20, summary,
    })
    const wrapper = await mountPanel()
    api.getDestinationProgress.mockClear()
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      vi.advanceTimersByTime(30_000)
      await flushPromises()
      expect(api.getDestinationProgress).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
    wrapper.unmount()
  })

  it('终态行没有观测记录时留白，不显示永远等不到结果的「查询中…」', async () => {
    api.listAdminTasks.mockResolvedValue({
      items: [doneTask], total: 1, page: 1, page_size: 20, summary,
    })
    api.getDestinationProgress.mockRejectedValue(new Error('5888 暂时不可达'))
    const wrapper = await mountPanel()
    expect(wrapper.text()).not.toContain('查询中…')
    expect(wrapper.text()).not.toContain('上传失败')
    wrapper.unmount()
  })

  it('查不到只陈述观测结果，不写失败', async () => {
    api.getDestinationProgress.mockResolvedValue({
      task_id: 'task-active', path: 'P1', state: 'unsupported',
      progress: null, uploaded_size: null, file_size: null,
      received_chunks: null, chunk_total: null, target_path: null, sha256: null,
      finished_at: null, checked_at: '2026-11-10T11:02:03Z',
      reason: '该日志服务器不支持进度查询',
    })
    const wrapper = await mountPanel()
    expect(wrapper.text()).toContain('该日志服务器不支持进度查询')
    expect(wrapper.text()).not.toContain('上传失败')
    wrapper.unmount()
  })

  it('无归档时不出现删除/同步入口，也不出现任何删除命令', async () => {
    const wrapper = await mountPanel()
    const text = wrapper.text()
    for (const forbidden of ['重新核验', '终止', '重传', '导出 CSV', 'rm -', 'del ']) {
      expect(text).not.toContain(forbidden)
    }
    const buttons = wrapper.findAll('button').map((item) => item.text())
    expect(buttons).not.toContain('删除')
    expect(buttons).not.toContain('删除副本')
    expect(buttons).not.toContain('手动同步')
    wrapper.unmount()
  })

  it('工具栏次要操作以图标呈现，筛选栏保持单行不换行', async () => {
    const wrapper = await mountPanel()
    // 图标入口必须可定位、可读屏；文字只留在 tooltip 里，避免把筛选行挤到第二行。
    for (const label of ['清理记录', '批量删除副本', '刷新']) {
      expect(iconButton(wrapper, label).exists()).toBe(true)
    }
    const toolbarTexts = wrapper.findAll('.upload-toolbar button').map((item) => item.text().trim())
    expect(toolbarTexts).not.toContain('清理记录')
    expect(toolbarTexts).not.toContain('刷新')
    expect(toolbarTexts).not.toContain('批量删除副本')
    wrapper.unmount()
  })

  it('提供 VDI 压缩包上传入口并说明工单目录契约', async () => {
    const wrapper = await mountPanel()
    const button = wrapper.findAll('button').find((item) => item.text().includes('上传 VDI'))
    expect(button).toBeDefined()
    await button!.trigger('click')
    expect(wrapper.text()).toContain('上传 VDI 日志压缩包')
    expect(wrapper.text()).toContain('压缩包根目录必须为 vdi')
    expect(wrapper.text()).toContain('工单号/vdi/')
    wrapper.unmount()
  })

  it('VDI 上传失败时在弹窗内展示分类原因，不留下无信息的转圈', async () => {
    syncApi.uploadVdiArchive.mockImplementation(async (_ticketId, _file, onProgress) => {
      onProgress?.({ loaded: 50, total: 100, percent: 50 })
      throw {
        response: {
          status: 400,
          data: { error: 'vdi-upload-invalid', message: '压缩包根目录必须为 vdi' },
        },
      }
    })
    const wrapper = await mountPanel()
    const button = wrapper.findAll('button').find((item) => item.text().includes('上传 VDI'))
    await button!.trigger('click')
    await wrapper.find('input[placeholder="工单号，例如 Q2026010100001"]').setValue('Q2026121500765')

    const file = new File(['vdi'], 'Q2026121500765.zip', { type: 'application/zip' })
    const fileInput = wrapper.find('input.vdi-file-input')
    Object.defineProperty(fileInput.element, 'files', { value: [file], configurable: true })
    await fileInput.trigger('change')
    await wrapper.findAll('button').find((item) => item.text().includes('上传并解压'))!.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('上传失败，可修正后重试')
    expect(wrapper.text()).toContain('【规则或文件校验失败】压缩包根目录必须为 vdi')
    expect(wrapper.text()).toContain('已上传 50 B / 100 B')
    wrapper.unmount()
  })

  it('组件原包预览后逐实例补齐字段并提交暂存包', async () => {
    syncApi.previewVdiImport.mockResolvedValue({
      previewToken: 'a'.repeat(32),
      preview: {
        component: 'client', matched: ['vdi-Logs'], files: 2,
        groups: [
          { root: 'logs/a', matched: ['vdi-Logs'], files: 1 },
          { root: 'logs/b', matched: ['vdi-Logs'], files: 1 },
        ],
      },
    })
    const wrapper = await mountPanel()
    await wrapper.findAll('button').find((item) => item.text().includes('上传 VDI'))!.trigger('click')
    await wrapper.find('input[placeholder="工单号，例如 Q2026010100001"]').setValue('Q2026121500765')
    const fileInput = wrapper.find('input.vdi-file-input')
    Object.defineProperty(fileInput.element, 'files', {
      value: [new File(['zip'], 'clients.zip', { type: 'application/zip' })], configurable: true,
    })
    await fileInput.trigger('change')
    await wrapper.findAll('input[type="radio"]')[1].setValue()
    await flushPromises()
    expect(wrapper.text()).toContain('上传并预览')
    await wrapper.findAll('button').find((item) => item.text().includes('上传并预览'))!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('logs/a')
    expect(wrapper.text()).toContain('logs/b')
    const ips = wrapper.findAll('input[placeholder="实例 IP"]')
    await ips[0].setValue('192.0.2.1')
    await ips[1].setValue('192.0.2.2')
    await wrapper.findAll('button').find((item) => item.text().includes('确认并发布'))!.trigger('click')
    await flushPromises()
    expect(syncApi.commitVdiImport).toHaveBeenCalledWith(
      'Q2026121500765', 'a'.repeat(32), 'clients.zip',
      expect.objectContaining({ instances: expect.objectContaining({
        'logs/a': expect.objectContaining({ ip: '192.0.2.1' }),
        'logs/b': expect.objectContaining({ ip: '192.0.2.2' }),
      }) }),
    )
    wrapper.unmount()
  })

  it('一次选择多个同类和不同组件包，失败包单独重试', async () => {
    syncApi.previewVdiImport.mockImplementation(async (_ticketId, file) => ({
      previewToken: file.name === 'client-a.zip' ? 'a'.repeat(32) : file.name === 'client-b.zip' ? 'b'.repeat(32) : 'c'.repeat(32),
      preview: {
        component: file.name.startsWith('client') ? 'client' : 'vdc',
        matched: file.name.startsWith('client') ? ['vdi-Logs'] : ['sf/log'],
        files: 1,
        groups: [{ root: 'export', matched: ['sf/log'], files: 1 }],
      },
    }))
    syncApi.commitVdiImport.mockImplementationOnce(async () => ({ fileCount: 1 }))
      .mockResolvedValueOnce({ fileCount: 1 })
      .mockRejectedValueOnce({ response: { status: 507, data: { error: 'no-space', message: '磁盘空间不足' } } })
      .mockResolvedValueOnce({ fileCount: 1 })

    const wrapper = await mountPanel()
    await wrapper.findAll('button').find((item) => item.text().includes('上传 VDI'))!.trigger('click')
    await wrapper.find('input[placeholder="工单号，例如 Q2026010100001"]').setValue('Q2026121500765')
    await wrapper.findAll('input[type="radio"]')[1].setValue()
    const files = [new File(['a'], 'client-a.zip'), new File(['b'], 'client-b.zip'), new File(['c'], 'vdc.zip')]
    const fileInput = wrapper.find('input.vdi-file-input')
    expect(fileInput.attributes('multiple')).toBeDefined()
    Object.defineProperty(fileInput.element, 'files', { value: files, configurable: true })
    await fileInput.trigger('change')
    expect(wrapper.text()).toContain('已选 3 个包')
    const rows = wrapper.findAll('.vdi-import-row')
    expect(rows).toHaveLength(3)
    expect(rows[0].text()).toContain('client-a.zip')
    expect(rows[1].text()).toContain('client-b.zip')
    expect(rows[2].text()).toContain('vdc.zip')
    ;(wrapper.vm as any).vdiImportRows[2].spec.component = 'vdc'
    await wrapper.findAll('button').find((item) => item.text().includes('上传并预览'))!.trigger('click')
    await flushPromises()
    expect(syncApi.previewVdiImport).toHaveBeenCalledTimes(3)
    expect(syncApi.previewVdiImport.mock.calls[0][2].component).toBe('client')
    expect(syncApi.previewVdiImport.mock.calls[1][2].component).toBe('client')
    expect(syncApi.previewVdiImport.mock.calls[2][2].component).toBe('vdc')
    const ips = wrapper.findAll('input[placeholder="实例 IP"]')
    await ips[0].setValue('192.0.2.1')
    await ips[1].setValue('192.0.2.2')
    await ips[2].setValue('192.0.2.3')
    await wrapper.findAll('button').find((item) => item.text().includes('确认并发布'))!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.vdi-import-row')[0].text()).toContain('已发布')
    expect(wrapper.findAll('.vdi-import-row')[1].text()).toContain('已发布')
    expect(wrapper.findAll('.vdi-import-row')[2].text()).toContain('磁盘空间不足')
    expect(wrapper.find('input[placeholder="工单号，例如 Q2026010100001"]').attributes('disabled')).toBeDefined()
    await wrapper.findAll('button').find((item) => item.text().includes('确认并发布'))!.trigger('click')
    await flushPromises()
    expect(syncApi.commitVdiImport).toHaveBeenCalledTimes(4)
    expect(syncApi.commitVdiImport.mock.calls[3][2]).toBe('vdc.zip')
    expect(wrapper.findAll('.vdi-import-row')[2].text()).toContain('已发布')
    wrapper.unmount()
  })

  it('原包预览失败后只重试未预览的包', async () => {
    syncApi.previewVdiImport
      .mockRejectedValueOnce({ response: { status: 400, data: { error: 'vdi-upload-invalid', message: '包内路径不匹配' } } })
      .mockResolvedValueOnce({
        previewToken: 'a'.repeat(32),
        preview: { component: 'client', matched: ['vdi-Logs'], files: 1,
          groups: [{ root: 'export', matched: ['vdi-Logs'], files: 1 }] },
      })
    const wrapper = await mountPanel()
    await wrapper.findAll('button').find((item) => item.text().includes('上传 VDI'))!.trigger('click')
    await wrapper.find('input[placeholder="工单号，例如 Q2026010100001"]').setValue('Q2026121500765')
    await wrapper.findAll('input[type="radio"]')[1].setValue()
    const fileInput = wrapper.find('input.vdi-file-input')
    Object.defineProperty(fileInput.element, 'files', {
      value: [new File(['a'], 'client.zip')], configurable: true,
    })
    await fileInput.trigger('change')
    const previewButton = () => wrapper.findAll('button').find(item => item.text().includes('上传并预览'))!
    await previewButton().trigger('click')
    await flushPromises()
    expect(wrapper.find('.vdi-import-row').text()).toContain('包内路径不匹配')
    await previewButton().trigger('click')
    await flushPromises()
    expect(syncApi.previewVdiImport).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.vdi-import-row').text()).toContain('待发布')
    wrapper.unmount()
  })

  it('提供同一工单的多文件 HCI 虚机日志上传入口', async () => {
    const wrapper = await mountPanel()
    const button = wrapper.findAll('button').find((item) => item.text().includes('上传 HCI 虚机日志'))
    expect(button).toBeDefined()
    await button!.trigger('click')
    expect(wrapper.text()).toContain('选择多个压缩包')
    expect(wrapper.text()).toContain('一个包也可以放多台虚机')
    wrapper.unmount()
  })

  const readyArtifact = {
    ticketId: 'Q2026111000244',
    phase: 'ready',
    directoryReady: true,
    directoryUpdatedAt: '2026-11-10T11:05:00+08:00',
    extractedBytes: 2 * 1024 * 1024,
    completedAt: '2026-11-10T11:04:00+08:00',
    job: null,
  }
  const cleanedArtifact = {
    ...readyArtifact,
    phase: 'cleaned',
    directoryReady: false,
    extractedBytes: null,
    completedAt: null,
    syncedAt: '2026-11-10T11:04:00+08:00',
    cleanedAt: '2026-11-10T12:00:00+08:00',
    cleanupReason: 'manual',
  }

  it('包大小列展示同步解压状态、解压占用与同步完成时间', async () => {
    syncApi.fetchSyncArtifacts.mockResolvedValue({ items: [readyArtifact], root: '/sf/tickets' })
    const wrapper = await mountPanel()
    expect(wrapper.text()).toContain('同步：已同步解压')
    expect(wrapper.text()).toContain('解压占用 2.0 MiB')
    expect(wrapper.text()).toContain('同步完成')
    // 解压占用必须与压缩包大小同级：同属 .upload-size，不能被压进 11.5px 的 .upload-sub 次要样式，
    // 否则用户要凑近才能看清两个体积的数量级差异。
    const sizeLines = wrapper.findAll('.upload-size').map((item) => item.text())
    expect(sizeLines.some((text) => text.startsWith('压缩包 '))).toBe(true)
    expect(sizeLines).toContain('解压占用 2.0 MiB')
    const subLines = wrapper.findAll('.upload-sub').map((item) => item.text())
    expect(subLines.some((text) => text.includes('解压占用'))).toBe(false)
    const buttons = wrapper.findAll('button').map((item) => item.text())
    expect(buttons).toContain('删除副本')
    wrapper.unmount()
  })

  it('删除副本需二次确认，取消确认不调用接口', async () => {
    syncApi.fetchSyncArtifacts.mockResolvedValue({ items: [readyArtifact], root: '/sf/tickets' })
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue(new Error('取消'))
    const wrapper = await mountPanel()
    const button = wrapper.findAll('button').find((item) => item.text() === '删除副本')!
    expect(button.exists()).toBe(true)
    await button.trigger('click')
    await flushPromises()
    expect(confirm).toHaveBeenCalledOnce()
    expect(syncApi.deleteSyncArtifact).not.toHaveBeenCalled()
    // 确认框不得展示路径或命令：错误路径会直接引导用户删错数据。
    expect(String(confirm.mock.calls[0][0])).not.toContain('/sf/')
    expect(String(confirm.mock.calls[0][0])).not.toContain('rm ')
    confirm.mockRestore()
    wrapper.unmount()
  })

  it('确认删除后显示不再自动同步，并可手动同步恢复', async () => {
    syncApi.fetchSyncArtifacts
      .mockResolvedValueOnce({ items: [readyArtifact], root: '/sf/tickets' })
      .mockResolvedValue({ items: [cleanedArtifact], root: '/sf/tickets' })
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    const wrapper = await mountPanel()
    const button = wrapper.findAll('button').find((item) => item.text() === '删除副本')!
    await button.trigger('click')
    await flushPromises()
    expect(syncApi.deleteSyncArtifact).toHaveBeenCalledWith('Q2026111000244')
    expect(wrapper.text()).toContain('不再自动同步')

    const syncButton = wrapper.findAll('button').find((item) => item.text() === '手动同步')!
    expect(syncButton.exists()).toBe(true)
    await syncButton.trigger('click')
    await flushPromises()
    expect(syncApi.createSyncJob).toHaveBeenCalledWith('Q2026111000244')
    confirm.mockRestore()
    wrapper.unmount()
  })

  it('「同步」按钮在「重置」之后，且工单号仍只有一个输入框', async () => {
    const wrapper = await mountPanel()
    const labels = wrapper.findAll('button').map((item) => item.text())
    expect(labels.indexOf('同步')).toBeGreaterThan(labels.indexOf('重置'))
    // 需求明确复用筛选框：多一个输入框会出现"两处工单号各写一半"的歧义。
    const ticketInputs = wrapper.findAll('input').filter((item) => item.attributes('placeholder') === '工单号')
    expect(ticketInputs).toHaveLength(1)
    wrapper.unmount()
  })

  it('空工单号或格式错误时不发同步请求', async () => {
    const wrapper = await mountPanel()
    const syncButton = wrapper.findAll('button').find((item) => item.text() === '同步')!

    await syncButton.trigger('click')
    await flushPromises()
    expect(syncApi.createSyncJob).not.toHaveBeenCalled()

    const ticketInput = wrapper.find('input[placeholder="工单号"]')
    await ticketInput.setValue('Q2026')
    await syncButton.trigger('click')
    await flushPromises()
    expect(syncApi.createSyncJob).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('按工单号手动同步：无任务行的工单也能提交并显示最终结果', async () => {
    // 手工上传到日志服务器的包没有采集任务行，只能靠这条入口发起同步。
    const orphanTicket = 'Q2026111000999'
    syncApi.fetchSyncArtifacts.mockResolvedValue({
      items: [{ ...readyArtifact, ticketId: orphanTicket }],
      root: '/sf/tickets',
    })
    const wrapper = await mountPanel()
    const ticketInput = wrapper.find('input[placeholder="工单号"]')
    await ticketInput.setValue(orphanTicket)
    const syncButton = wrapper.findAll('button').find((item) => item.text() === '同步')!
    await syncButton.trigger('click')
    await flushPromises()

    expect(syncApi.createSyncJob).toHaveBeenCalledWith(orphanTicket)
    const line = wrapper.find('.upload-sync-line')
    expect(line.exists()).toBe(true)
    expect(line.text()).toContain(`同步 ${orphanTicket}`)
    expect(line.text()).toContain('已同步解压')
    expect(line.text()).toContain('解压占用 2.0 MiB')
    wrapper.unmount()
  })

  it('手动同步进行中展示拉取进度，409 视为正在同步而不是失败', async () => {
    const ticket = 'Q2026111000998'
    syncApi.fetchSyncArtifacts.mockResolvedValue({
      items: [{
        ticketId: ticket,
        phase: 'fetching',
        directoryReady: false,
        directoryUpdatedAt: null,
        extractedBytes: null,
        completedAt: null,
        job: {
          ticketId: ticket,
          phase: 'fetching',
          receivedBytes: 45 * 1024 * 1024,
          totalBytes: 100 * 1024 * 1024,
          extractedBytes: 0,
          fileCount: 0,
          currentArchive: null,
          errorCode: null,
          message: null,
          acceptedAt: '2026-12-03T07:00:00Z',
          startedAt: '2026-12-03T07:00:01Z',
          updatedAt: '2026-12-03T07:00:20Z',
        },
      }],
      root: '/sf/tickets',
    })
    const wrapper = await mountPanel()
    await wrapper.find('input[placeholder="工单号"]').setValue(ticket)
    const syncButton = wrapper.findAll('button').find((item) => item.text() === '同步')!
    await syncButton.trigger('click')
    await flushPromises()
    expect(wrapper.find('.upload-sync-line').text()).toContain('拉取中 45%')
    // 同步中必须有止损入口：这个按钮可能拉起几十 GB 的拉取。
    const cancelButton = wrapper.findAll('button').find((item) => item.text() === '取消同步')!
    expect(cancelButton.exists()).toBe(true)
    await cancelButton.trigger('click')
    await flushPromises()
    expect(syncApi.cancelSyncJob).toHaveBeenCalledWith(ticket)
    wrapper.unmount()

    // 409：该工单已有在跑的任务，直接跟踪进度，不报"提交失败"。
    syncApi.createSyncJob.mockRejectedValueOnce({ response: { status: 409 } })
    const second = await mountPanel()
    await second.find('input[placeholder="工单号"]').setValue(ticket)
    await second.findAll('button').find((item) => item.text() === '同步')!.trigger('click')
    await flushPromises()
    expect(second.find('.upload-sync-line').text()).toContain('拉取中 45%')
    expect(second.find('.upload-sync-line').text()).not.toContain('提交失败')
    second.unmount()
  })


  /** 两行都有可删副本；删除后按真实语义返回 cleaned + manual。 */
  function mockArtifactsWithDeletion() {
    const deleted = new Set<string>()
    const ticketIds = ['Q2026111000243', 'Q2026111000244']
    syncApi.fetchSyncArtifacts.mockImplementation(async () => ({
      items: ticketIds.map((ticketId) => (deleted.has(ticketId)
        ? {
            ...readyArtifact,
            ticketId,
            phase: 'cleaned',
            directoryReady: false,
            extractedBytes: null,
            completedAt: null,
            cleanupReason: 'manual',
          }
        : { ...readyArtifact, ticketId })),
      root: '/sf/tickets',
    }))
    syncApi.deleteSyncArtifact.mockImplementation(async (ticketId: string) => {
      deleted.add(ticketId)
    })
    return deleted
  }

  function bodyCheckboxes(wrapper: Awaited<ReturnType<typeof mountPanel>>) {
    return wrapper.findAll('.el-table__body-wrapper .el-checkbox')
  }

  /** 工具栏次要操作已收成图标，按 aria-label 定位；文案只在 tooltip 里。 */
  function iconButton(wrapper: Awaited<ReturnType<typeof mountPanel>>, label: string) {
    return wrapper.find(`button[aria-label="${label}"]`)
  }

  /** 批量删除的数量角标：icon 入口下数量仍必须可见。 */
  function batchBadge(wrapper: Awaited<ReturnType<typeof mountPanel>>) {
    return wrapper.find('.upload-batch-badge .el-badge__content')
  }

  /** 勾选必须走表格 API：直接点 label 在 happy-dom 里不会触发 selection-change。 */
  function selectRows(wrapper: Awaited<ReturnType<typeof mountPanel>>, rows: unknown[]) {
    const table = wrapper.findComponent({ name: 'ElTable' })
    for (const row of rows) {
      ;(table.vm as unknown as { toggleRowSelection: (row: unknown, selected: boolean) => void })
        .toggleRowSelection(row, true)
    }
  }

  it('没有本地副本的行不可勾选', async () => {
    const wrapper = await mountPanel()
    const boxes = bodyCheckboxes(wrapper)
    expect(boxes.length).toBeGreaterThan(0)
    expect(boxes.filter((item) => item.classes().includes('is-disabled'))).toHaveLength(boxes.length)
    wrapper.unmount()
  })

  it('勾选可删行后按钮显示数量，换查询条件即清空', async () => {
    mockArtifactsWithDeletion()
    const wrapper = await mountPanel()
    const boxes = bodyCheckboxes(wrapper)
    expect(boxes).toHaveLength(2)
    // 两行都 ready 且目录存在：都可勾选
    expect(boxes.filter((item) => item.classes().includes('is-disabled'))).toHaveLength(0)

    selectRows(wrapper, [activeTask])
    await flushPromises()
    expect(batchBadge(wrapper).text()).toBe('1')

    // 换查询条件后勾选必须清空：不能删掉当前看不见的工单
    await wrapper.findAll('button').find((item) => item.text() === '查询')!.trigger('click')
    await flushPromises()
    expect(batchBadge(wrapper).exists()).toBe(false)
    wrapper.unmount()
  })

  it('批量删除副本：二次确认、串行删除并标记为已删除', async () => {
    mockArtifactsWithDeletion()
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    const wrapper = await mountPanel()
    selectRows(wrapper, [activeTask, doneTask])
    await flushPromises()
    expect(batchBadge(wrapper).text()).toBe('2')

    await iconButton(wrapper, '批量删除副本').trigger('click')
    await flushPromises()
    await flushPromises()

    expect(syncApi.deleteSyncArtifact).toHaveBeenCalledTimes(2)
    expect(syncApi.deleteSyncArtifact.mock.calls.map((call) => call[0]).sort()).toEqual([
      'Q2026111000243',
      'Q2026111000244',
    ])
    // 确认框与单条删除同一约束：不得出现路径与删除命令
    const message = String(confirm.mock.calls[0][0])
    expect(message).toContain('2 个工单')
    expect(message).toContain('不再自动同步')
    expect(message).not.toContain('/sf/')
    expect(message).not.toContain('rm ')

    // 删除成功的行必须被标记，且只剩「手动同步」一条恢复路径
    expect(wrapper.text()).toContain('副本已删除')
    const labels = wrapper.findAll('button').map((item) => item.text())
    expect(labels).toContain('手动同步')
    expect(labels).not.toContain('删除副本')
    // 批量删除不是同步：不得偷偷触发手动同步
    expect(syncApi.createSyncJob).not.toHaveBeenCalled()
    confirm.mockRestore()
    wrapper.unmount()
  })

  it('批量删除部分失败：成功的照常标记，失败的保留再删入口', async () => {
    const deleted = mockArtifactsWithDeletion()
    syncApi.deleteSyncArtifact.mockImplementation(async (ticketId: string) => {
      if (ticketId === 'Q2026111000243') throw { response: { status: 500, data: { message: '磁盘忙' } } }
      deleted.add(ticketId)
    })
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    const wrapper = await mountPanel()
    selectRows(wrapper, [activeTask, doneTask])
    await flushPromises()
    await iconButton(wrapper, '批量删除副本').trigger('click')
    await flushPromises()
    await flushPromises()

    expect(syncApi.deleteSyncArtifact).toHaveBeenCalledTimes(2)
    const labels = wrapper.findAll('button').map((item) => item.text())
    expect(labels).toContain('删除副本')
    expect(wrapper.text()).toContain('副本已删除')
    confirm.mockRestore()
    wrapper.unmount()
  })

  it('批量删除取消确认后不调用接口', async () => {
    mockArtifactsWithDeletion()
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue(new Error('取消'))
    const wrapper = await mountPanel()
    selectRows(wrapper, [activeTask])
    await flushPromises()
    await iconButton(wrapper, '批量删除副本').trigger('click')
    await flushPromises()
    expect(syncApi.deleteSyncArtifact).not.toHaveBeenCalled()
    confirm.mockRestore()
    wrapper.unmount()
  })

  it('卸载时清理两个定时器，切走页签后不再轮询', async () => {
    const clearSpy = vi.spyOn(globalThis, 'clearInterval')
    const wrapper = await mountPanel()
    wrapper.unmount()
    expect(clearSpy).toHaveBeenCalledTimes(2)
    clearSpy.mockRestore()
  })

  const bucketSummary = {
    total: 2, transferring: 1, delivered: 1, unverified: 0, failed: 0,
    by_conclusion: { pending: 1, success: 0, partial: 1, failed: 0, cancelled: 0 },
    p1: { total: 1, transferring: 0, delivered: 1, unverified: 0, failed: 0 },
    p2: { total: 1, transferring: 1, delivered: 0, unverified: 0, failed: 0 },
  }

  it('统计条按结论五桶展示，并给出可对账数字', async () => {
    api.listAdminTasks.mockResolvedValue({
      items: [activeTask, doneTask], total: 2, page: 1, page_size: 20, summary: bucketSummary,
    })
    const wrapper = await mountPanel()
    const text = wrapper.text()
    expect(text).toContain('已交付 · 有疑点')
    expect(text).toContain('统计口径可对账')
    expect(text).toContain('= 2 = 总数 2')
    expect(text).not.toContain('统计恒等式异常')
    wrapper.unmount()
  })

  it('五桶与总数不一致时显式告警，不静默展示错误数字', async () => {
    api.listAdminTasks.mockResolvedValue({
      items: [activeTask], total: 3, page: 1, page_size: 20,
      summary: { ...bucketSummary, total: 3 },
    })
    const wrapper = await mountPanel()
    expect(wrapper.text()).toContain('统计恒等式异常')
    wrapper.unmount()
  })

  const failedDisplay = {
    phase: 'settled', phase_label: '已结束',
    conclusion: 'failed', conclusion_label: '失败', conclusion_tone: 'error',
    conditions: [
      { key: 'artifact_missing', label: '未取到有效日志' },
      { key: 'handoff_pending', label: '采集完成但未交付' },
    ],
    progress_percent: 100,
  }
  const partialDisplay = {
    ...failedDisplay,
    conclusion: 'partial', conclusion_label: '已交付 · 有疑点', conclusion_tone: 'warning',
    conditions: [{ key: 'artifact_missing', label: '未取到有效日志' }],
  }

  it('1130 零产物未交付：显示失败与未取到有效日志，不再出现已完成 100%', async () => {
    api.listAdminTasks.mockResolvedValue({
      items: [
        { ...doneTask, delivery_status: 'none', archive_size: null, display: failedDisplay },
      ], total: 1, page: 1, page_size: 20, summary: bucketSummary,
    })
    const wrapper = await mountPanel()
    const text = wrapper.text()
    expect(text).toContain('未取到有效日志')
    expect(text).toContain('采集完成但未交付')
    expect(text).not.toContain('已完成 100%')
    wrapper.unmount()
  })

  it('0624 空壳包已交付：显示有疑点且标注未取到有效日志，不是绿色成功', async () => {
    api.listAdminTasks.mockResolvedValue({
      items: [{ ...doneTask, archive_size: 608, display: partialDisplay }],
      total: 1, page: 1, page_size: 20, summary: bucketSummary,
    })
    const wrapper = await mountPanel()
    const text = wrapper.text()
    expect(text).toContain('已交付 · 有疑点')
    expect(text).toContain('未取到有效日志')
    wrapper.unmount()
  })

  it('无传输样本时如实说明没有数据，不拿 0/100 顶替，也不无判据归因桥版本', async () => {
    const wrapper = await mountPanel()
    const text = wrapper.text()
    // 只有后端明确给出 bridge_outdated 条件才允许说「版本较旧」；
    // 单纯没有样本只能说没有数据，否则 S1 就失败的任务也会被误判为桥没升级。
    expect(text).toContain('该环节尚无上报记录')
    expect(text).not.toContain('100%')
    expect(text).toContain('合成进度 —')
    wrapper.unmount()
  })

  it('打开详情按页签懒加载证据，固定设计说明不再占常驻页签', async () => {
    const wrapper = await mountPanel()
    const button = wrapper.findAll('button').find((item) => item.text() === '详情')
    expect(button).toBeDefined()
    await button!.trigger('click')
    await flushPromises()
    await flushPromises()
    const text = wrapper.text()
    expect(api.getAdminTask).toHaveBeenCalledWith('task-active')
    expect(api.getTransferMetrics).toHaveBeenCalledWith('task-active')
    expect(text).toContain('传输时间线')
    expect(text).toContain('产物证据')
    expect(text).toContain('网络探测')
    expect(text).toContain('进程日志')
    expect(text).toContain('S1-S8 阶段时间线')
    expect(text).not.toContain('链路定界')
    expect(wrapper.find('[data-testid="attribution-help"]').exists()).toBe(true)
    expect(text).not.toContain('rm -')
    wrapper.unmount()
  })

  it('详情抽屉启用左缘拖拽调宽手柄，不自建拖拽逻辑', async () => {
    const wrapper = await mountPanel()
    const button = wrapper.findAll('button').find((item) => item.text() === '详情')
    await button!.trigger('click')
    await flushPromises()
    await flushPromises()
    const drawer = wrapper.findComponent({ name: 'ElDrawer' })
    expect(drawer.props('resizable')).toBe(true)
    expect(drawer.find('.el-drawer__dragger').exists()).toBe(true)
    wrapper.unmount()
  })

  it('单任务详情的完整 detail 回写抽屉，逐台明细来自桥端上报而非无人写入的 detail 键', async () => {
    api.getAdminTask.mockResolvedValue({
      ...doneTask,
      detail: { probe: { hosts_count: 4 } },
      transfer: null,
      network: null,
    })
    api.getHostResults.mockResolvedValue({
      task_id: 'task-done',
      items: [{ ip: '10.0.0.9', status: '成功', percent: '100%', error: null }],
      reported_at: '2026-11-16T08:00:00Z',
      source: 'bridge_execution_logs',
    })
    const wrapper = await mountPanel()
    const buttons = wrapper.findAll('button').filter((item) => item.text() === '详情')
    await buttons[buttons.length - 1]!.trigger('click')
    await flushPromises()
    await flushPromises()

    const headers = wrapper.findAll('.el-collapse-item__header')
    for (const title of ['逐台明细', '结构化原文']) {
      const header = headers.find((item) => item.text().includes(title))
      await header!.trigger('click')
      await flushPromises()
    }
    const text = wrapper.text()
    expect(api.getHostResults).toHaveBeenCalledWith('task-done')
    expect(text).toContain('10.0.0.9')
    expect(text).toContain('100%')
    expect(text).toContain('hosts_count')
    expect(text).not.toContain('该任务未上报逐台明细')
    wrapper.unmount()
  })

  it('任务详情展示版本架构与 acli版本，口径与客户侧探测卡一致', async () => {
    api.getAdminTask.mockResolvedValue({
      ...doneTask,
      arch: 'x86_64',
      acli_version: '1.0.1',
      detail: { probe: { acli_build_time: '2026-09-20 17:22:30' } },
      transfer: null,
      network: null,
    })
    api.getTaskEnvironmentHciVersion.mockResolvedValue('6.10.0_R2')
    const wrapper = await mountPanel()
    const buttons = wrapper.findAll('button').filter((item) => item.text() === '详情')
    await buttons[buttons.length - 1]!.trigger('click')
    await flushPromises()
    await flushPromises()

    // 管理端 JWT 的 client_id 是管理员，必须显式带任务客户的 client_id 过 BOLA
    expect(api.getTaskEnvironmentHciVersion).toHaveBeenCalledWith('Q2026111000244', 'client-xyz')
    const text = wrapper.text()
    expect(text).toContain('版本架构')
    expect(text).toContain('HCI 6.10.0_R2 / x86_64')
    expect(text).toContain('acli版本')
    expect(text).toContain('1.0.1 (build 2026-09-20 17:22:30)')
    wrapper.unmount()
  })

  it('任务详情展示客户下发参数（故障场景、时间范围、目标主机、额外收集路径）', async () => {
    api.getAdminTask.mockResolvedValue({
      ...doneTask,
      modules: ['other', 'storage'],
      spc_slots: ['other'],
      script_codes: ['disk_check'],
      date_from: '2026-12-20',
      date_to: '2026-12-21',
      ips: ['all'],
      extra_paths: ['/var/log/custom.log'],
      task_source: 'platform',
      detail: {
        hci_version: '6.10.0_R2',
        probe: {
          hosts_count: 2,
          host_ips: ['192.168.0.202', '192.168.0.204'],
        },
      },
      arch: 'x86_64',
      transfer: null,
      network: null,
    })
    api.getTaskEnvironmentHciVersion.mockResolvedValue(null)
    const wrapper = await mountPanel()
    const buttons = wrapper.findAll('button').filter((item) => item.text() === '详情')
    await buttons[buttons.length - 1]!.trigger('click')
    await flushPromises()
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('客户下发参数')
    expect(text).toContain('故障场景')
    expect(text).toContain('默认场景')
    expect(text).toContain('默认收集专项 (other)')
    expect(text).toContain('虚拟存储异常 (storage)')
    expect(text).toContain('SPC: other')
    expect(text).toContain('脚本: disk_check')
    expect(text).toContain('时间范围')
    expect(text).toContain('2026-12-20 ~ 2026-12-21（共 2 天）')
    expect(text).toContain('目标主机')
    expect(text).toContain('全部在线节点（all，探测时共 2 台）')
    expect(text).toContain('192.168.0.202')
    expect(text).toContain('额外收集路径')
    expect(text).toContain('/var/log/custom.log')
    expect(text).toContain('平台下发')
    expect(text).toContain('HCI 6.10.0_R2 / x86_64')
    wrapper.unmount()
  })

  it('环境上下文不可用时版本架构只显示架构，不渲染 undefined', async () => {
    api.getAdminTask.mockResolvedValue({
      ...doneTask,
      arch: 'x86_64',
      acli_version: '1.0.1',
      transfer: null,
      network: null,
    })
    api.getTaskEnvironmentHciVersion.mockRejectedValue(new Error('403'))
    const wrapper = await mountPanel()
    const buttons = wrapper.findAll('button').filter((item) => item.text() === '详情')
    await buttons[buttons.length - 1]!.trigger('click')
    await flushPromises()
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('x86_64')
    expect(text).not.toContain('HCI undefined')
    expect(text).not.toContain('[object Object]')
    wrapper.unmount()
  })

  it('环境上下文不可用时回落到任务探测快照里的 HCI 版本', async () => {
    api.getAdminTask.mockResolvedValue({
      ...doneTask,
      arch: 'x86_64',
      acli_version: '1.0.1',
      detail: { probe: { hci_version: '6.11.1_R1', architecture: 'x86_64' } },
      transfer: null,
      network: null,
    })
    api.getTaskEnvironmentHciVersion.mockRejectedValue(new Error('503'))
    const wrapper = await mountPanel()
    const buttons = wrapper.findAll('button').filter((item) => item.text() === '详情')
    await buttons[buttons.length - 1]!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('HCI 6.11.1_R1 / x86_64')
    wrapper.unmount()
  })

  it('S7 证据上报失败时空态给出原因与调用链，不混同于未进入环节', async () => {
    api.listAdminTasks.mockResolvedValue({
      items: [{
        ...doneTask,
        display: {
          ...partialDisplay,
          trace_id: 'trace-s7-404',
          fault_attribution: { code: 'LC-BRIDGE-005' },
          stages: [{ key: 'S7', status: 'failed', status_label: '失败' }],
        },
      }],
      total: 1, page: 1, page_size: 20, summary,
    })
    const wrapper = await mountPanel()
    const button = wrapper.findAll('button').find((item) => item.text() === '详情')
    await button!.trigger('click')
    await flushPromises()
    await flushPromises()
    const text = wrapper.text()
    expect(text).toContain('证据上报失败，请按调用链查看上报错误')
    expect(text).toContain('trace-s7-404')
    expect(text).not.toContain('本次任务未进入该环节')
    wrapper.unmount()
  })

  it('周期下拉含「当天」与「全部」，切换后立即查询且无需点查询按钮', async () => {
    const wrapper = await mountPanel()
    // 默认就是「当天」：进入页面不应该先给一屏昨天的任务。
    expect(api.listAdminTasks.mock.calls[0][0]).toMatchObject({ days: 1, page: 1 })
    api.listAdminTasks.mockClear()
    const daysSelect = wrapper.findAllComponents({ name: 'ElSelect' })[0]
    expect(daysSelect).toBeTruthy()
    const labels = daysSelect.findAllComponents({ name: 'ElOption' }).map((item) => item.props('label'))
    expect(labels).toEqual(['当天', '近 7 天', '近 14 天', '近 30 天', '全部'])

    // 真实 Element Plus 顺序：先写回 v-model，再抛 change。
    await daysSelect.vm.$emit('update:modelValue', 1)
    await daysSelect.vm.$emit('change', 1)
    await flushPromises()
    expect(api.listAdminTasks).toHaveBeenCalledTimes(1)
    expect(api.listAdminTasks.mock.calls[0][0]).toMatchObject({ days: 1, page: 1 })

    api.listAdminTasks.mockClear()
    await daysSelect.vm.$emit('update:modelValue', 0)
    await daysSelect.vm.$emit('change', 0)
    await flushPromises()
    expect(api.listAdminTasks).toHaveBeenCalledTimes(1)
    expect(api.listAdminTasks.mock.calls[0][0]).toMatchObject({ days: 0, page: 1 })
    wrapper.unmount()
  })

  it('列顺序：创建 / 完成 / 活动与错误紧随工单号，客户 / client_id 与发起节点后置', async () => {
    const wrapper = await mountPanel()
    const headers = wrapper.findAll('.el-table__header th').map((item) => item.text().trim())
    const indexOf = (label: string) => headers.findIndex((item) => item === label)
    // 第 0 列是批量删除的勾选框，工单号从第 1 列开始。
    expect(indexOf('工单号')).toBe(1)
    expect(indexOf('创建 / 完成 / 活动')).toBe(2)
    expect(indexOf('错误')).toBe(3)
    expect(indexOf('客户 / client_id')).toBeGreaterThan(indexOf('最近核验'))
    expect(indexOf('发起节点')).toBeGreaterThan(indexOf('客户 / client_id'))
    wrapper.unmount()
  })

  it('列宽按「内容自然宽 + 18px 边框内边距」定死，不靠 min-width 拉伸留白', async () => {
    const wrapper = await mountPanel()
    // 表格宽度分配规则：min-width 列会按比例瓜分剩余空间，内容宽小于列宽时
    // 富余全部堆在右侧（这正是「左边贴边、右边一大片空白」的成因）。
    // 因此这些列必须是固定 width，且宽度能被「内容宽 + 18」解释。
    const cols = wrapper.findAll('.el-table__header colgroup col')
    const headers = wrapper.findAll('.el-table__header th').map((item) => item.text().trim())
    const indexOf = (label: string) => headers.findIndex((item) => item === label)
    const widthOf = (label: string) => Number(cols[indexOf(label)].attributes('width'))

    // 勾选框只需要容纳 14px 复选框：30 起左右各 8px 留白相等，比原来的 34 更紧。
    expect(Number(cols[0].attributes('width'))).toBe(30)
    // 正文「Q + 13 位」自然宽 97px，97 + 18 = 115，取 116。
    expect(widthOf('工单号')).toBe(116)
    // 表头「创建 / 完成 / 活动」92px 是该列下限，正文时间 90.3px 同宽。
    expect(widthOf('创建 / 完成 / 活动')).toBe(112)
    // 表头本身就是最长内容（108px）。
    expect(widthOf('日志服务器真实进度')).toBe(128)
    // 「预计完成 99 小时 59 分」116.3px 是这一列的最长行。
    expect(widthOf('速率 / ETA')).toBe(138)
    // 「99 小时 59 分」67.8px。
    expect(widthOf('耗时')).toBe(88)
    // 最近核验只有一行时间，实测 90.3px。
    expect(widthOf('最近核验')).toBe(108)
    // 包大小 / 产物反向加宽：同步失败原因单行需 319.4px，留余量给客户机字体。
    expect(widthOf('包大小 / 产物')).toBe(360)

    // 收窄不得以「表头折行」为代价：这几列表头必须能单行放下。
    for (const label of ['创建 / 完成 / 活动', '日志服务器真实进度', '速率 / ETA']) {
      expect(widthOf(label)).toBeGreaterThan(0)
    }
    wrapper.unmount()
  })

  it('最近会话活动直接落在创建 / 完成列：无会话显示「无会话」，不拿任务时间兜底', async () => {
    api.listAdminTasks.mockResolvedValue({
      items: [
        { ...doneTask, dsh_last_activity_at: '2026-12-03T02:16:14Z', dsh_session_count: 3 },
        // 没有归档会话的工单：活动列必须是「无会话」，不能退化成创建时间。
        { ...activeTask, task_id: 'task-nosession', case_id: 'Q2026111000246', dsh_last_activity_at: null, dsh_session_count: 0 },
      ],
      total: 2, page: 1, page_size: 20, summary,
    })
    const wrapper = await mountPanel()
    const rows = wrapper.findAll('.el-table__body tr')
    const activityCells = rows.map((row) => row.findAll('td')[2].text())
    // 第一行：创建 / 完成 / 活动 三行齐全，活动来自会话表（按浏览器本地时区渲染，
    // 故只断言日期段与「三行」结构，不断言具体小时以免绑定时区）。
    const firstLines = rows[0].findAll('td')[2].findAll('.upload-sub')
    expect(firstLines).toHaveLength(3)
    expect(activityCells[0]).toContain('2026-11-10')
    expect(activityCells[0]).toContain('2026-12-03')
    // 第二行：第三条明确写「无会话」，且不拿任务创建时间顶替活动。
    const secondLines = rows[1].findAll('td')[2].findAll('.upload-sub')
    expect(secondLines).toHaveLength(3)
    expect(secondLines[2].text()).toBe('无会话')
    expect(secondLines[2].text()).not.toBe(secondLines[0].text())
    wrapper.unmount()
  })

  it('同步失败在列表里展示具体原因与错误码，不再只有「可手动重试」', async () => {
    syncApi.fetchSyncArtifacts.mockResolvedValue({
      items: [{
        ticketId: doneTask.case_id,
        phase: 'failed',
        directoryReady: false,
        directoryUpdatedAt: null,
        extractedBytes: null,
        completedAt: null,
        syncedAt: null,
        job: {
          ticketId: doneTask.case_id,
          phase: 'failed',
          receivedBytes: 0,
          totalBytes: 0,
          extractedBytes: 0,
          fileCount: 0,
          currentArchive: null,
          errorCode: 'quota-exceeded',
          message: '解压后文件数 107185 超过上限 50000',
          acceptedAt: '2026-12-03T07:00:00Z',
          startedAt: '2026-12-03T07:00:01Z',
          updatedAt: '2026-12-03T07:00:20Z',
        },
      }],
      root: '/sf/tickets',
    })
    const wrapper = await mountPanel()
    const text = wrapper.text()
    expect(text).toContain('同步失败 · 可手动重试')
    // 具体依据与错误码都必须上屏：只留结论等于让管理员去翻服务日志。
    expect(text).toContain('解压后文件数 107185 超过上限 50000')
    expect(text).toContain('quota-exceeded')
    wrapper.unmount()
  })

  it('交付事实按交付状态着色，在途蓝、已交付绿，不被结论语气色覆盖', async () => {
    const wrapper = await mountPanel()
    const headers = wrapper.findAll('.el-table__header th').map((item) => item.text().trim())
    const factIndex = headers.indexOf('交付事实')
    const factTags = wrapper.findAll('.el-table__body tbody tr').map((row) => {
      const cell = row.findAll('td')[factIndex]
      return cell?.find('.el-tag')
    })
    expect(factTags[0]?.text().trim()).toBe('上传中')
    expect(factTags[0]?.classes()).toContain('el-tag--primary')
    expect(factTags[1]?.text().trim()).toBe('已交付')
    expect(factTags[1]?.classes()).toContain('el-tag--success')
    wrapper.unmount()
  })

  it('五个筛选项与压测开关全部进入请求，默认不含压测任务', async () => {
    const wrapper = await mountPanel()
    const firstCall = api.listAdminTasks.mock.calls[0][0]
    expect(firstCall.include_synthetic).toBeUndefined()
    // 发起节点 IP 筛选已移除：节点仍作为列展示，但不再作为查询条件
    expect(wrapper.findAll('input').some((item) => item.attributes('placeholder') === '发起节点 IP')).toBe(false)

    api.listAdminTasks.mockClear()
    const inputs = wrapper.findAll('input')
    const caseInput = inputs.find((item) => item.attributes('placeholder') === '工单号')
    await caseInput!.setValue('Q123')

    const selects = wrapper.findAllComponents({ name: 'ElSelect' })
    // 顺序：周期 / 交付路径 / 采集状态 / 交付结论
    await selects[1].vm.$emit('update:modelValue', 'bridge_relay')
    await selects[1].vm.$emit('change', 'bridge_relay')
    await selects[2].vm.$emit('update:modelValue', 'creating')
    await selects[2].vm.$emit('change', 'creating')
    await selects[3].vm.$emit('update:modelValue', 'queued')
    await selects[3].vm.$emit('change', 'queued')

    const checkbox = wrapper.findComponent({ name: 'ElCheckbox' })
    await checkbox.vm.$emit('update:modelValue', true)
    await checkbox.vm.$emit('change', true)
    await flushPromises()

    const lastCall = api.listAdminTasks.mock.calls.at(-1)?.[0]
    expect(lastCall).toMatchObject({
      case_id: 'Q123',
      upload_mode: 'bridge_relay',
      status: 'creating',
      delivery_status: 'queued',
      include_synthetic: true,
    })
    expect(lastCall).not.toHaveProperty('node_ip')
    wrapper.unmount()
  })

  it('查询失败时清空旧表格与统计，不让旧结果冒充筛选结果', async () => {
    const wrapper = await mountPanel()
    expect(wrapper.text()).toContain('Q2026111000243')

    api.listAdminTasks.mockRejectedValueOnce(new Error('非法交付结论：hacked'))
    const button = wrapper.findAll('button').find((item) => item.text() === '查询')
    await button!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('加载失败')
    expect(wrapper.text()).not.toContain('Q2026111000243')
    expect(wrapper.text()).not.toContain('= 2 = 总数 2')
    wrapper.unmount()
  })

  it('翻页按新页码取数，不会被查询逻辑打回第 1 页', async () => {
    // 回归：分页曾绑 @change="search"，而 search() 会把页码重置为 1，
    // 于是点「2」只会重复请求第 1 页，页签永远停在第 1 页。
    api.listAdminTasks.mockResolvedValue({
      items: Array.from({ length: 20 }, (_, index) => ({
        ...doneTask,
        task_id: `task-page-${index}`,
        case_id: `Q20261110003${String(index).padStart(2, '0')}`,
      })),
      total: 134, page: 1, page_size: 20, summary,
    })
    const wrapper = await mountPanel()
    api.listAdminTasks.mockClear()

    const page2 = wrapper.findAll('.el-pager li').find((item) => item.text() === '2')
    expect(page2).toBeTruthy()
    await page2!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(api.listAdminTasks).toHaveBeenCalledTimes(1)
    expect(api.listAdminTasks.mock.calls.at(-1)?.[0]).toMatchObject({ page: 2 })
    const active = wrapper.findAll('.el-pager li').find((item) => item.classes().includes('is-active'))
    expect(active?.text()).toBe('2')
    wrapper.unmount()
  })

  it('停在深页改每页条数：回到第 1 页且只请求一次', async () => {
    // 每页条数变化换了一整组行，停在旧页码毫无意义；也不能像以前那样借 search()
    // 顺带重置（会连发两次请求，且把用户的翻页意图一并抹掉）。
    api.listAdminTasks.mockResolvedValue({
      items: Array.from({ length: 20 }, (_, index) => ({
        ...doneTask,
        task_id: `task-size-${index}`,
        case_id: `Q20261110004${String(index).padStart(2, '0')}`,
      })),
      total: 134, page: 1, page_size: 20, summary,
    })
    const wrapper = await mountPanel()

    const page5 = wrapper.findAll('.el-pager li').find((item) => item.text() === '5')
    expect(page5).toBeTruthy()
    await page5!.trigger('click')
    await flushPromises()
    api.listAdminTasks.mockClear()

    const sizeSelect = wrapper
      .findAllComponents({ name: 'ElSelect' })
      .find((item) => item.element.closest('.upload-pagination') !== null)
    expect(sizeSelect).toBeTruthy()
    sizeSelect!.vm.$emit('change', 100)
    await flushPromises()
    await flushPromises()

    expect(api.listAdminTasks).toHaveBeenCalledTimes(1)
    expect(api.listAdminTasks.mock.calls.at(-1)?.[0]).toMatchObject({ page: 1, page_size: 100 })
    const active = wrapper.findAll('.el-pager li').find((item) => item.classes().includes('is-active'))
    expect(active?.text()).toBe('1')
    wrapper.unmount()
  })

  it('自动刷新只按当前页码重新取数，不把用户拉回第 1 页', async () => {
    // 现场反馈「页面自动刷新导致分页不能用」：刷新必须沿用当前页码，
    // 且刷新前后页码显示与请求页码保持一致。
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      api.listAdminTasks.mockResolvedValue({
        items: Array.from({ length: 20 }, (_, index) => ({
          ...doneTask,
          task_id: `task-refresh-${index}`,
          case_id: `Q20261110005${String(index).padStart(2, '0')}`,
        })),
        total: 134, page: 1, page_size: 20, summary,
      })
      const wrapper = await mountPanel()

      const page2 = wrapper.findAll('.el-pager li').find((item) => item.text() === '2')
      await page2!.trigger('click')
      await flushPromises()
      api.listAdminTasks.mockClear()

      vi.advanceTimersByTime(10_000)
      await flushPromises()

      expect(api.listAdminTasks).toHaveBeenCalledTimes(1)
      expect(api.listAdminTasks.mock.calls.at(-1)?.[0]).toMatchObject({ page: 2 })
      const active = wrapper.findAll('.el-pager li').find((item) => item.classes().includes('is-active'))
      expect(active?.text()).toBe('2')
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('自动刷新先发出的旧页结果后到，不得覆盖用户刚翻到的页', async () => {
    // 10s 列表刷新与翻页请求会并发：慢查询先发出、后返回时如果把 rows 写回去，
    // 页签在第 2 页而表格是第 1 页的数据——这正是「分页点了没用」的第二种表现。
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      const pageOneRows = [{ ...doneTask, task_id: 'task-p1', case_id: 'Q2026111000401' }]
      api.listAdminTasks.mockResolvedValue({
        items: pageOneRows, total: 134, page: 1, page_size: 20, summary,
      })
      const wrapper = await mountPanel()
      expect(wrapper.text()).toContain('Q2026111000401')

      let releaseStale: (value: unknown) => void = () => {}
      api.listAdminTasks.mockImplementationOnce(
        () => new Promise((resolve) => { releaseStale = resolve }),
      )
      vi.advanceTimersByTime(10_000)
      await flushPromises()

      api.listAdminTasks.mockResolvedValue({
        items: [{ ...doneTask, task_id: 'task-p2', case_id: 'Q2026111000402' }],
        total: 134, page: 2, page_size: 20, summary,
      })
      const page2 = wrapper.findAll('.el-pager li').find((item) => item.text() === '2')
      expect(page2).toBeTruthy()
      await page2!.trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('Q2026111000402')

      releaseStale({ items: pageOneRows, total: 134, page: 1, page_size: 20, summary })
      await flushPromises()

      expect(wrapper.text()).toContain('Q2026111000402')
      expect(wrapper.text()).not.toContain('Q2026111000401')
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })
})

it('进程日志页签显示采集轮次与真实来源主机，三轮证据不隐藏', async () => {
  api.getProcessLogs.mockResolvedValue({
    task_id: 'task-active',
    items: [
      {
        log_id: 'log-init', host: '10.0.0.1', path: '/sf/log/today/acli/acli.log',
        size_bytes: 100, size_text: '100 B', sha256: null, truncated: false,
        status: 'ok', error: null, collected_at: null, phase: 'init',
      },
      {
        log_id: 'log-term', host: '10.0.0.2', path: '/sf/log/today/acli/plugins/log_collect/log_collect.log',
        size_bytes: 200, size_text: '200 B', sha256: null, truncated: false,
        status: 'ok', error: null, collected_at: null, phase: 'terminal',
      },
      {
        log_id: 'log-fail', host: '10.0.0.3', path: '/sf/log/today/acli/',
        size_bytes: 0, size_text: '0 B', sha256: null, truncated: false,
        status: 'empty', error: null, collected_at: null, phase: 'terminal_failed',
      },
    ],
  })
  const wrapper = await mountPanel()
  const detail = wrapper.findAll('button').find((item) => item.text() === '详情')
  await detail!.trigger('click')
  await flushPromises()
  await flushPromises()
  const tabs = wrapper.findAll('.el-tabs__item')
  const processTab = tabs.find((item) => item.text() === '进程日志')
  expect(processTab).toBeDefined()
  await processTab!.trigger('click')
  await flushPromises()
  const text = wrapper.text()
  expect(text).toContain('初始化轮')
  expect(text).toContain('终态轮')
  expect(text).toContain('失败终态轮')
  expect(text).toContain('10.0.0.1')
  expect(text).toContain('10.0.0.2')
  expect(text).toContain('10.0.0.3')
  wrapper.unmount()
})

/**
 * 自动清理记录入口 2026-12-03 从 DSH 工单同步面板迁入本页：
 * 「本地副本去哪了」必须能在发起删除的同一页回答。
 */
describe('LogUploadPanel 自动清理记录', () => {
  const cleanupPayload = {
    items: [
      {
        id: 1,
        kind: 'retention',
        ticketId: 'Q2026110100001',
        bytes: 3 * 1024 ** 3,
        freeBytes: 900 * 1024 ** 3,
        detail: 'age_days=4.00 retention_days=3',
        occurredAt: '2026-11-12T00:06:48+08:00',
      },
    ],
    last24h: { retention: { count: 1, bytes: 3 * 1024 ** 3 } },
    thresholds: {
      evictFreeBytes: 400 * 1024 ** 3,
      minFreeBytes: 250 * 1024 ** 3,
      retentionDays: 3,
      minKeepDays: 1,
      maxTotalBytes: 1024 * 1024 ** 3,
    },
  }

  it('展示保留期与磁盘水位阈值，以及最近一次清理动作', async () => {
    syncApi.fetchCleanupEvents.mockResolvedValue(cleanupPayload)
    const wrapper = await mountPanel()

    await wrapper.find('button[aria-label="清理记录"]').trigger('click')
    await flushPromises()

    expect(syncApi.fetchCleanupEvents).toHaveBeenCalledWith(100)
    const text = wrapper.text()
    expect(text).toContain('自动清理记录')
    expect(text).toContain('保留期 3 天')
    expect(text).toContain('最短保留 1 天')
    expect(text).toContain('400.0 GiB')
    expect(text).toContain('250.0 GiB')
    expect(text).toContain('1024.0 GiB')
    expect(text).toContain('保留期到期')
    expect(text).toContain('Q2026110100001')
    expect(text).toContain('3.0 GiB')
    // 依据列是服务端审计原文，原样展示用于定责；界面不提供任何删除命令
    expect(text).toContain('age_days=4.00 retention_days=3')
    expect(text).not.toMatch(/\brm\b|\bdel\b|Remove-Item/)
    wrapper.unmount()
  })

  it('读取失败时说明读不到，不能用「暂无清理记录」冒充没有清理', async () => {
    syncApi.fetchCleanupEvents.mockRejectedValue(new Error('connect refused'))
    const wrapper = await mountPanel()

    await wrapper.find('button[aria-label="清理记录"]').trigger('click')
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('无法读取清理记录')
    expect(text).not.toContain('暂无清理记录')
    wrapper.unmount()
  })
})
