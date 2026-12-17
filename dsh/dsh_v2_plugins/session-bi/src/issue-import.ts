import { strFromU8, unzipSync } from 'fflate'

export interface IssueImportRow {
  readonly issueNumber: string
  readonly productLine: string
  readonly problemStatus: string
  readonly responsiblePerson: string
  readonly responsibleGroup: string
  readonly handlingDurationRange: string
  readonly hardwareAssistance: string
  readonly researchEscalation: string
  readonly repair: string
}

export interface IssueImportWorkbook {
  readonly rows: readonly IssueImportRow[]
  readonly sourceSheet: string
}

const REQUIRED_COLUMNS = [
  ['问题编号', 'issueNumber'],
  ['产品线', 'productLine'],
  ['问题状态', 'problemStatus'],
  ['责任人', 'responsiblePerson'],
  ['责任人小组', 'responsibleGroup'],
  ['处理时长区间', 'handlingDurationRange'],
  ['是否硬件协助', 'hardwareAssistance'],
  ['是否升级研发', 'researchEscalation'],
  ['是否返修', 'repair'],
] as const

type FieldName = typeof REQUIRED_COLUMNS[number][1]

/** 解析首个工作表中的指定列；其它列不会进入返回值。 */
export function parseIssueImportWorkbook(bytes: Uint8Array): IssueImportWorkbook {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes)
  } catch {
    throw new Error('无法读取 Excel 文件，请上传标准 .xlsx 文件')
  }
  const sheetName = Object.keys(files)
    .filter(name => /^xl\/worksheets\/sheet\d+\.xml$/u.test(name))
    .sort()[0]
  if (sheetName === undefined) throw new Error('Excel 中没有找到工作表')
  const sharedStrings = parseSharedStrings(files['xl/sharedStrings.xml'])
  const rows = parseSheet(strFromU8(files[sheetName]!), sharedStrings)
  if (rows.length === 0) throw new Error('Excel 工作表为空')

  const headers = rows[0]!.map(normalizeHeader)
  const indexByField = new Map<FieldName, number>()
  for (const [label, field] of REQUIRED_COLUMNS) {
    const index = headers.indexOf(label)
    if (index < 0) throw new Error(`Excel 缺少必需列：${label}`)
    indexByField.set(field, index)
  }

  const importedRows: IssueImportRow[] = []
  for (const row of rows.slice(1)) {
    const issueNumber = cellAt(row, indexByField.get('issueNumber')!)
    if (!issueNumber) continue
    importedRows.push({
      issueNumber,
      productLine: cellAt(row, indexByField.get('productLine')!),
      problemStatus: cellAt(row, indexByField.get('problemStatus')!),
      responsiblePerson: cellAt(row, indexByField.get('responsiblePerson')!),
      responsibleGroup: cellAt(row, indexByField.get('responsibleGroup')!),
      handlingDurationRange: cellAt(row, indexByField.get('handlingDurationRange')!),
      hardwareAssistance: cellAt(row, indexByField.get('hardwareAssistance')!),
      researchEscalation: cellAt(row, indexByField.get('researchEscalation')!),
      repair: cellAt(row, indexByField.get('repair')!),
    })
  }
  return { rows: importedRows, sourceSheet: sheetName }
}

function parseSharedStrings(bytes: Uint8Array | undefined): string[] {
  if (bytes === undefined) return []
  const xml = strFromU8(bytes)
  return [...xml.matchAll(/<si\b[\s\S]*?<\/si>/gu)].map(match =>
    [...match[0].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gu)]
      .map(item => decodeXml(item[1]!)).join(''),
  )
}

function parseSheet(xml: string, sharedStrings: readonly string[]): string[][] {
  const rows: string[][] = []
  for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gu)) {
    const cells: string[] = []
    let fallbackColumn = 0
    for (const cellMatch of rowMatch[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gu)) {
      const attributes = parseAttributes(cellMatch[1]!)
      const reference = attributes.r
      const column = reference === undefined ? fallbackColumn : columnIndex(reference)
      fallbackColumn = column + 1
      const value = cellValue(attributes.t, cellMatch[2] ?? '', sharedStrings)
      cells[column] = value
    }
    rows.push(cells.map(value => value ?? ''))
  }
  return rows
}

function cellValue(type: string | undefined, body: string, sharedStrings: readonly string[]): string {
  if (type === 'inlineStr') return [...body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gu)].map(match => decodeXml(match[1]!)).join('')
  const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/u.exec(body)?.[1]
  const value = raw === undefined ? '' : decodeXml(raw)
  if (type === 's') return sharedStrings[Number(value)] ?? ''
  return value
}

function parseAttributes(value: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const match of value.matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*["']([^"']*)["']/gu)) result[match[1]!] = decodeXml(match[2]!)
  return result
}

function columnIndex(reference: string): number {
  const letters = /^[A-Z]+/iu.exec(reference)?.[0].toUpperCase() ?? 'A'
  let value = 0
  for (const letter of letters) value = value * 26 + letter.charCodeAt(0) - 64
  return value - 1
}

function normalizeHeader(value: string): string {
  return value.replace(/[\u00a0\u3000]/gu, ' ').trim()
}

function cellAt(row: readonly string[], index: number): string {
  return (row[index] ?? '').replace(/[\u00a0\u3000]/gu, ' ').trim()
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/gu, '<').replace(/&gt;/gu, '>').replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'").replace(/&amp;/gu, '&')
    .replace(/&#x([0-9a-f]+);/giu, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/gu, (_, decimal: string) => String.fromCodePoint(Number(decimal)))
}
