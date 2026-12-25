import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SessionHeader } from '@deepseek-ai/dsh-session'
import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildSessionLedgerXlsx } from '../src/export-xlsx.js'
import { createRecordsExportRoute } from '../src/index.js'
import { SessionOpsStore } from '../src/store.js'

function header(id: string): SessionHeader {
  return { id, createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'standard' } as unknown as SessionHeader
}

const unzipText = (archive: Uint8Array, name: string): string => new TextDecoder().decode(unzipSync(archive)[name])

describe('日志分析会话 Excel 导出', () => {
  it('导出当前筛选条件下的全部会话，超过单页条数也不截断', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-export-'))
    try {
      const store = new SessionOpsStore(join(root, 'records.json'), 1000)
      for (let index = 0; index < 12; index += 1) {
        await store.onCreated(`wecom-v2-group-session-${index}`, header(`wecom-v2-group-session-${index}`))
        await store.bindRegistration(`wecom-v2-group-session-${index}`, { directory: `/data/tickets/Q20261205000${index}`, problemDescription: `问题描述 ${index}` })
      }
      const route = createRecordsExportRoute(store)
      const response = await route.fetch(new Request('http://localhost/api/session-bi/records/export'))
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      expect(response.headers.get('content-disposition')).toContain('attachment; filename="session-bi-log-analysis-')
      const archive = new Uint8Array(await response.arrayBuffer())
      const sheet = unzipText(archive, 'xl/worksheets/sheet1.xml')
      expect(unzipText(archive, 'xl/workbook.xml')).toContain('name="日志分析会话"')
      expect(sheet).toContain('工单ID')
      // 12 条数据行 + 1 行表头
      expect(sheet.match(/<row r="/gu)).toHaveLength(13)
      expect(sheet).toContain('Q202612050000')
      expect(sheet).toContain('问题描述 11')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('按筛选参数限定导出范围，并且只导出日志分析会话', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-export-filter-'))
    try {
      const store = new SessionOpsStore(join(root, 'records.json'), 1000)
      await store.onCreated('wecom-v2-group-log-1', header('wecom-v2-group-log-1'))
      await store.bindRegistration('wecom-v2-group-log-1', { directory: 'Q2026120500001', problemDescription: '备份失败' })
      await store.onCreated('wecom-v2-group-log-2', header('wecom-v2-group-log-2'))
      await store.bindRegistration('wecom-v2-group-log-2', { directory: 'Q2026120500002', problemDescription: '迁移失败' })
      await store.recordRepairSession({ sessionId: 'wecom-repair-Q2026120500003', ticketId: 'Q2026120500003', groupId: 'wecom-group', message: '返修材料' })
      const route = createRecordsExportRoute(store)
      const sheet = unzipText(new Uint8Array(await (await route.fetch(new Request('http://localhost/api/session-bi/records/export?ticketId=Q2026120500001'))).arrayBuffer()), 'xl/worksheets/sheet1.xml')
      expect(sheet).toContain('wecom-v2-group-log-1')
      expect(sheet).not.toContain('wecom-v2-group-log-2')
      expect(sheet).not.toContain('wecom-repair-Q2026120500003')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('按 sessionType=repair 导出返修会话，并与日志分析会话隔离', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-export-repair-'))
    try {
      const store = new SessionOpsStore(join(root, 'records.json'), 1000)
      await store.onCreated('wecom-v2-group-log-1', header('wecom-v2-group-log-1'))
      await store.bindRegistration('wecom-v2-group-log-1', { directory: 'Q2026120500001', problemDescription: '备份失败' })
      await store.recordRepairSession({ sessionId: 'wecom-repair-Q2026120500003', ticketId: 'Q2026120500003', groupId: 'wecom-group', message: '返修材料' })
      const route = createRecordsExportRoute(store)
      const response = await route.fetch(new Request('http://localhost/api/session-bi/records/export?sessionType=repair'))
      expect(response.status).toBe(200)
      expect(response.headers.get('content-disposition')).toContain('attachment; filename="session-bi-repair-')
      expect(unzipText(new Uint8Array(await response.arrayBuffer()), 'xl/workbook.xml')).toContain('name="返修会话"')
      const sheet = unzipText(new Uint8Array(await (await route.fetch(new Request('http://localhost/api/session-bi/records/export?sessionType=repair'))).arrayBuffer()), 'xl/worksheets/sheet1.xml')
      expect(sheet).toContain('wecom-repair-Q2026120500003')
      expect(sheet).toContain('Q2026120500003')
      expect(sheet).not.toContain('wecom-v2-group-log-1')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('按规则包筛选导出，只保留命中该规则包的会话', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-export-rule-'))
    try {
      const store = new SessionOpsStore(join(root, 'records.json'), 1000)
      await store.onCreated('wecom-v2-group-rule-a', header('wecom-v2-group-rule-a'))
      await store.bindRegistration('wecom-v2-group-rule-a', { directory: 'Q2026120500001', problemDescription: '备份失败' })
      await store.bindRulePackage('wecom-v2-group-rule-a', 'hci-diagnosis@1.0.0')
      await store.onCreated('wecom-v2-group-rule-b', header('wecom-v2-group-rule-b'))
      await store.bindRegistration('wecom-v2-group-rule-b', { directory: 'Q2026120500002', problemDescription: '迁移失败' })
      await store.bindRulePackage('wecom-v2-group-rule-b', 'hci-diagnosis@2.0.0')
      const route = createRecordsExportRoute(store)
      const response = await route.fetch(new Request('http://localhost/api/session-bi/records/export?rulePackage=hci-diagnosis%401.0.0'))
      const sheet = unzipText(new Uint8Array(await response.arrayBuffer()), 'xl/worksheets/sheet1.xml')
      expect(sheet).toContain('wecom-v2-group-rule-a')
      expect(sheet).not.toContain('wecom-v2-group-rule-b')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('转义 XML 保留字符并写入数值列', () => {
    const archive = buildSessionLedgerXlsx([{
      sessionId: 'session-1', sessionType: 'log_analysis', createdAt: Date.UTC(2026, 11, 10, 1, 2, 3), updatedAt: Date.UTC(2026, 11, 10, 2, 3, 4),
      status: 'completed', registrationStatus: 'registered', ticketStatus: 'resolved', directory: '/data/tickets/Q2026121000001',
      problemDescription: '错误 <script> & "引号"', issueLabels: ['LOG_MISSING'], issueLabelNote: '日志时间范围未覆盖故障窗口', feedbacks: [], turns: 3, userMessages: 2, assistantMessages: 2,
      toolCalls: 5, toolErrors: 1, totalDurationMs: 600_000, labelSource: 'system',
    }])
    const sheet = unzipText(archive, 'xl/worksheets/sheet1.xml')
    expect(sheet).toContain('错误 &lt;script&gt; &amp; &quot;引号&quot;')
    expect(sheet).toContain('日志时间范围未覆盖故障窗口')
    expect(sheet).toContain('<v>3</v>')
    expect(sheet).toContain('2026-12-10 09:02:03')
    expect(sheet).toContain('<v>10</v>')
  })
})
