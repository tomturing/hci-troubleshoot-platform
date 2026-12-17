import { zipSync } from 'fflate'
import { ISSUE_LABELS } from './labels.js'
import { accuracyText } from './operations.js'
import type { SessionOpsRecord } from './parser.js'

// 日志分析会话台账导出：不引入第三方 xlsx 依赖，用已有 fflate 直接拼装 OOXML 工作簿。
type CellValue = string | number | undefined

interface LedgerColumn {
  readonly header: string
  readonly width: number
  readonly value: (record: SessionOpsRecord) => CellValue
}

const STATUS_TEXT: Record<SessionOpsRecord['status'], string> = { active: '进行中', completed: '已完成', cancelled: '已取消', error: '异常' }
const REGISTRATION_TEXT: Record<SessionOpsRecord['registrationStatus'], string> = { pending: '待登记', registered: '已登记', invalid: '登记异常' }
const TICKET_STATUS_TEXT: Record<SessionOpsRecord['ticketStatus'], string> = {
  new: '新建', analyzing: '分析中', 'waiting-material': '等待材料', 'waiting-validation': '等待验证', resolved: '已解决', 'closed-unresolved': '未解决关闭',
}
const LABEL_NAMES = new Map(ISSUE_LABELS.map(label => [label.key, label.name]))

// 台账与 BI 面板同口径：时间统一按北京时间展示，避免容器时区（多为 UTC）导致导出时间偏移。
const BEIJING_TIME = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
})

const COLUMNS: readonly LedgerColumn[] = [
  { header: '工单ID', width: 20, value: record => ticketIdOf(record.directory) },
  { header: '会话ID', width: 40, value: record => record.sessionId },
  { header: '创建时间（北京时间）', width: 21, value: record => formatTime(record.createdAt) },
  { header: '最近活动（北京时间）', width: 21, value: record => formatTime(record.updatedAt) },
  { header: '责任人', width: 14, value: record => record.responsiblePerson },
  { header: '责任人小组', width: 14, value: record => record.repairGroupId ?? record.responsibleGroup },
  { header: '产品线', width: 18, value: record => record.productLine },
  { header: '问题状态', width: 16, value: record => record.problemStatus },
  { header: '处理时长区间', width: 18, value: record => record.handlingDurationRange },
  { header: '是否硬件协助', width: 16, value: record => record.hardwareAssistance },
  { header: '是否升级研发', width: 16, value: record => record.researchEscalation },
  { header: '是否返修', width: 12, value: record => record.repair },
  { header: '首轮企微发送人ID', width: 22, value: record => record.firstWecomSenderId },
  { header: '规则包', width: 24, value: record => record.rulePackage },
  { header: '会话状态', width: 12, value: record => STATUS_TEXT[record.status] },
  { header: '登记状态', width: 12, value: record => REGISTRATION_TEXT[record.registrationStatus] },
  { header: '工单状态', width: 12, value: record => TICKET_STATUS_TEXT[record.ticketStatus] },
  { header: '企微反馈', width: 18, value: record => feedbackText(record) },
  { header: '问题标签', width: 26, value: record => record.issueLabels.map(key => LABEL_NAMES.get(key) ?? key).join('、') },
  { header: '问题标签备注', width: 40, value: record => record.issueLabelNote },
  { header: '问题描述', width: 44, value: record => record.problemDescription },
  { header: 'KB案例ID', width: 18, value: record => record.kbCaseId },
  { header: 'KB案例关联原因', width: 40, value: record => record.kbCaseAssociationReason },
  { header: '首轮根因是否准确', width: 16, value: record => accuracyText(record.firstRootCauseAccurate) },
  { header: '根因判断准确原因', width: 40, value: record => record.rootCauseAccuracyReason },
  { header: '首轮解决方案是否准确', width: 18, value: record => accuracyText(record.firstSolutionAccurate) },
  { header: '解决方案判断准确原因', width: 40, value: record => record.solutionAccuracyReason },
  { header: '下一步动作', width: 24, value: record => record.nextAction },
  { header: '轮次', width: 8, value: record => record.turns },
  { header: '用户消息数', width: 11, value: record => record.userMessages },
  { header: '模型消息数', width: 11, value: record => record.assistantMessages },
  { header: '工具调用数', width: 11, value: record => record.toolCalls },
  { header: '工具错误数', width: 11, value: record => record.toolErrors },
  { header: '处理时长（分钟）', width: 16, value: record => record.totalDurationMs === undefined ? undefined : Math.round(record.totalDurationMs / 60000) },
  { header: '最近错误', width: 32, value: record => record.lastError },
]

/** 生成日志分析会话台账 xlsx；records 需已按当前筛选条件与排序取全量。 */
export function buildSessionLedgerXlsx(records: readonly SessionOpsRecord[], sheetName = '日志分析会话'): Uint8Array {
  const headerRow = `<row r="1">${COLUMNS.map((column, index) => cellXml(`${columnName(index)}1`, column.header, 1)).join('')}</row>`
  const bodyRows = records.map((record, index) => {
    const rowNumber = index + 2
    const cells = COLUMNS.map((column, columnIndex) => cellXml(`${columnName(columnIndex)}${rowNumber}`, column.value(record), 0)).join('')
    return `<row r="${rowNumber}">${cells}</row>`
  }).join('')
  const cols = COLUMNS.map((column, index) => `<col min="${index + 1}" max="${index + 1}" width="${column.width}" customWidth="1"/>`).join('')
  const sheet = xml(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + '<sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + '<sheetFormatPr defaultRowHeight="15"/>'
    + `<cols>${cols}</cols>`
    + `<sheetData>${headerRow}${bodyRows}</sheetData>`
    + '</worksheet>')
  const workbook = xml('<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + `<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`)
  const workbookRels = xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
    + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    + '</Relationships>')
  const rootRels = xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
    + '</Relationships>')
  const contentTypes = xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + '</Types>')
  const styles = xml('<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFEFF3FB"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="1"><border/></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs>'
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
    + '</styleSheet>')
  return zipSync({
    '[Content_Types].xml': encode(contentTypes),
    '_rels/.rels': encode(rootRels),
    'xl/workbook.xml': encode(workbook),
    'xl/_rels/workbook.xml.rels': encode(workbookRels),
    'xl/styles.xml': encode(styles),
    'xl/worksheets/sheet1.xml': encode(sheet),
  }, { level: 6 })
}

function cellXml(reference: string, value: CellValue, style: number): string {
  if (value === undefined || value === '') return ''
  if (typeof value === 'number') {
    return Number.isFinite(value) ? `<c r="${reference}" s="${style}"><v>${value}</v></c>` : ''
  }
  // Excel 单元格文本上限 32767 字符，超长文本截断，避免工作簿被判为损坏。
  return `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value.slice(0, 32_000))}</t></is></c>`
}

function columnName(index: number): string {
  let name = ''
  let value = index + 1
  while (value > 0) {
    const remainder = (value - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    value = Math.floor((value - 1) / 26)
  }
  return name
}

function xml(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`
}

function encode(value: string): Uint8Array {
  return new TextEncoder().encode(value)
}

/** 去掉 XML 1.0 不允许的控制字符，并转义五个保留字符。 */
function escapeXml(value: string): string {
  return value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function ticketIdOf(directory: string | undefined): string | undefined {
  if (directory === undefined) return undefined
  const index = Math.max(directory.lastIndexOf('/'), directory.lastIndexOf('\\'))
  return index >= 0 ? directory.slice(index + 1) : directory
}

function formatTime(value: number): string {
  return BEIJING_TIME.format(new Date(value))
}

function feedbackText(record: SessionOpsRecord): string {
  const feedbacks = record.feedbacks
  const accurate = feedbacks.filter(item => item.rating === 'accurate').length
  const inaccurate = feedbacks.filter(item => item.rating === 'inaccurate').length
  return feedbacks.length === 0 ? '未反馈' : `准确 ${accurate} / 不准确 ${inaccurate}`
}
