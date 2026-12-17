import { strToU8, zipSync } from 'fflate'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseIssueImportWorkbook } from '../src/issue-import.js'
import { SessionOpsStore } from '../src/store.js'

function workbook(rows: string[][]): Uint8Array {
  const cells = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => {
    const reference = `${String.fromCharCode(65 + columnIndex)}${rowIndex + 1}`
    return `<c r="${reference}" t="inlineStr"><is><t>${value}</t></is></c>`
  }).join('')}</row>`).join('')
  return zipSync({ 'xl/worksheets/sheet1.xml': strToU8(`<worksheet><sheetData>${cells}</sheetData></worksheet>`) })
}

describe('问题 Excel 导入', () => {
  it('按表头定位指定列，忽略其它列', () => {
    const parsed = parseIssueImportWorkbook(workbook([
      ['其它列', '责任人小组', '问题编号', '产品线', '是否返修', '问题状态', '责任人', '处理时长区间', '是否升级研发', '是否硬件协助', '备注'],
      ['忽略', 'HCI 二组', 'Q2026121700001', '计算', '是', '处理中', '张三', '1-2小时', '否', '是', '不应写入'],
    ]))
    expect(parsed.rows).toEqual([{
      issueNumber: 'Q2026121700001', productLine: '计算', problemStatus: '处理中', responsiblePerson: '张三', responsibleGroup: 'HCI 二组',
      handlingDurationRange: '1-2小时', hardwareAssistance: '是', researchEscalation: '否', repair: '是',
    }])
  })

  it('按工单 ID 覆盖指定字段，空单元格清空旧值', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-issue-import-'))
    try {
      const store = new SessionOpsStore(join(root, 'records.json'), 100)
      await store.onCreated('wecom-v2-group-import-test', { id: 'wecom-v2-group-import-test', createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'standard' } as never)
      await store.bindRegistration('wecom-v2-group-import-test', { directory: '/data/tickets/Q2026121700001', problemDescription: '故障' })
      await store.updateTicket('wecom-v2-group-import-test', { nextAction: '保留的其它运营字段' })
      const result = await store.importIssueRows([{
        issueNumber: 'Q2026121700001', productLine: '存储', problemStatus: '已解决', responsiblePerson: '李四', responsibleGroup: '存储组',
        handlingDurationRange: '2-4小时', hardwareAssistance: '', researchEscalation: '是', repair: '否',
      }])
      expect(result).toMatchObject({ sourceRows: 1, matchedRows: 1, updatedRecords: 1 })
      expect(store.get('wecom-v2-group-import-test')).toMatchObject({
        productLine: '存储', problemStatus: '已解决', responsiblePerson: '李四', responsibleGroup: '存储组', handlingDurationRange: '2-4小时',
        researchEscalation: '是', repair: '否', nextAction: '保留的其它运营字段',
      })
      expect(store.get('wecom-v2-group-import-test')?.hardwareAssistance).toBeUndefined()
      await store.close()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
