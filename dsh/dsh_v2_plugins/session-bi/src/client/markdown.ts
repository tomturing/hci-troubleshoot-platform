// 轻量 Markdown 渲染：把文本解析为 React 节点，只支持排障报告里实际出现的语法子集。
// 不引入第三方依赖（插件无 markdown 库，且 DSH 客户端不能保证有 DOM），输出纯 React 元素。
import type { ReactNode } from 'react'
import { createElement as h, Fragment } from 'react'

export interface MarkdownColors {
  line: string
  ink: string
  muted: string
  blue: string
}

interface RenderContext {
  colors: MarkdownColors
  key: (prefix: string) => string
}

// 行内语法：加粗、行内代码、链接。用分段扫描而不是正则嵌套，避免 ** 与 ` 互相吞并。
function renderInline(text: string, ctx: RenderContext): ReactNode[] {
  const nodes: ReactNode[] = []
  let buffer = ''
  let seq = 0
  const flush = () => { if (buffer) { nodes.push(buffer); buffer = '' } }
  for (let i = 0; i < text.length;) {
    if (text.startsWith('**', i)) {
      const end = text.indexOf('**', i + 2)
      if (end > i + 2) {
        flush()
        nodes.push(h('strong', { key: ctx.key('b' + seq++) }, text.slice(i + 2, end)))
        i = end + 2
        continue
      }
    }
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1)
      if (end > i + 1) {
        flush()
        nodes.push(h('code', { key: ctx.key('c' + seq++), style: inlineCodeStyle(ctx.colors) }, text.slice(i + 1, end)))
        i = end + 1
        continue
      }
    }
    if (text[i] === '[') {
      const close = text.indexOf(']', i + 1)
      if (close > i + 1 && text[close + 1] === '(') {
        const end = text.indexOf(')', close + 2)
        if (end > close + 2) {
          flush()
          const label = text.slice(i + 1, close)
          const href = text.slice(close + 2, end)
          nodes.push(h('a', { key: ctx.key('a' + seq++), href, target: '_blank', rel: 'noopener noreferrer', style: { color: ctx.colors.blue } }, label))
          i = end + 1
          continue
        }
      }
    }
    buffer += text[i]
    i += 1
  }
  flush()
  return nodes
}

function inlineCodeStyle(colors: MarkdownColors) {
  return { background: '#f2f5f9', border: `1px solid ${colors.line}`, borderRadius: 4, padding: '1px 5px', fontSize: 12, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }
}

interface TableRow { cells: string[] }

function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map(cell => cell.trim())
}

function isTableSeparator(line: string): boolean {
  const cells = splitRow(line)
  return cells.length > 0 && cells.every(cell => /^:?-{2,}:?$/.test(cell))
}

// 把 Markdown 文本渲染为 React 节点。支持的语法：# 标题、**加粗**、`行内代码`、```代码块```、
// - / 1. 列表、> 引用、| 表格 |、普通段落、空行分段。
export function renderMarkdown(source: string | undefined, rawColors: Record<string, string> | MarkdownColors): ReactNode {
  const colors: MarkdownColors = {
    line: rawColors.line ?? '#e7ebf2',
    ink: rawColors.ink ?? '#172033',
    muted: rawColors.muted ?? '#738096',
    blue: rawColors.blue ?? '#3767e8',
  }
  const lines = (source ?? '').split('\n')
  const result: ReactNode[] = []
  let seq = 0
  const ctx: RenderContext = { colors, key: prefix => `md-${prefix}-${seq++}` }
  let i = 0
  while (i < lines.length) {
    const line = lines[i]!
    if (!line.trim()) { i += 1; continue }

    // 围栏代码块
    if (line.trim().startsWith('```')) {
      const code: string[] = []
      i += 1
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) { code.push(lines[i]!); i += 1 }
      if (i < lines.length) i += 1
      result.push(h('pre', {
        key: ctx.key('pre'),
        style: { background: '#0f1729', color: '#e6edf7', borderRadius: 8, padding: '11px 13px', overflowX: 'auto', fontSize: 11.5, lineHeight: 1.6, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', margin: '8px 0' },
      }, code.join('\n')))
      continue
    }

    // 标题
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const level = Math.min(heading[1]!.length, 4)
      result.push(h(`h${level}`, {
        key: ctx.key('h'),
        style: { fontSize: level <= 2 ? 16 : 14, lineHeight: 1.4, margin: '13px 0 7px', paddingBottom: level <= 2 ? 5 : 0, borderBottom: level <= 2 ? `1px solid ${colors.line}` : undefined, fontWeight: 750 },
      }, renderInline(heading[2]!, ctx)))
      i += 1
      continue
    }

    // 表格：表头行 + 分隔行
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]!)) {
      const header: TableRow = { cells: splitRow(line) }
      i += 2
      const rows: TableRow[] = []
      while (i < lines.length && lines[i]!.includes('|') && lines[i]!.trim()) {
        rows.push({ cells: splitRow(lines[i]!) })
        i += 1
      }
      result.push(h('table', { key: ctx.key('table'), style: { borderCollapse: 'collapse', margin: '10px 0', fontSize: 12, width: '100%' } },
        h('thead', null, h('tr', null, header.cells.map((cell, ci) => h('th', { key: ci, style: { border: `1px solid ${colors.line}`, padding: '6px 9px', textAlign: 'left', background: '#f5f7fb' } }, renderInline(cell, ctx))))),
        h('tbody', null, rows.map((row, ri) => h('tr', { key: ri }, row.cells.map((cell, ci) => h('td', { key: ci, style: { border: `1px solid ${colors.line}`, padding: '6px 9px', verticalAlign: 'top' } }, renderInline(cell, ctx)))))),
      ))
      continue
    }

    // 引用
    if (line.startsWith('> ')) {
      const quote: string[] = []
      while (i < lines.length && lines[i]!.startsWith('> ')) { quote.push(lines[i]!.slice(2)); i += 1 }
      result.push(h('blockquote', { key: ctx.key('quote'), style: { margin: '8px 0', padding: '6px 12px', borderLeft: `3px solid ${colors.blue}`, background: '#f5f8ff', color: '#40506b' } }, renderInline(quote.join(' '), ctx)))
      continue
    }

    // 列表：连续的同类型行
    const bullet = /^\s*[-*]\s+(.*)$/
    const ordered = /^\s*\d+[.)]\s+(.*)$/
    const bulletMatch = bullet.exec(line)
    const orderedMatch = ordered.exec(line)
    if (bulletMatch || orderedMatch) {
      const isOrdered = Boolean(orderedMatch)
      const pattern = isOrdered ? ordered : bullet
      const items: ReactNode[] = []
      while (i < lines.length) {
        const match = pattern.exec(lines[i]!)
        if (!match) break
        items.push(h('li', { key: ctx.key('li'), style: { margin: '4px 0' } }, renderInline(match[1]!, ctx)))
        i += 1
      }
      result.push(h(isOrdered ? 'ol' : 'ul', { key: ctx.key('list'), style: { margin: '8px 0', paddingLeft: 22 } }, items))
      continue
    }

    // 普通段落：连续非空、非特殊开头的行合并为一段
    const paragraph: string[] = [line]
    i += 1
    while (i < lines.length && lines[i]!.trim() && !isBlockStart(lines[i]!)) { paragraph.push(lines[i]!); i += 1 }
    result.push(h('p', { key: ctx.key('p'), style: { margin: '8px 0', lineHeight: 1.7 } }, renderInline(paragraph.join(' '), ctx)))
  }
  return h(Fragment, null, result)
}

function isBlockStart(line: string): boolean {
  return line.trim().startsWith('```') || /^#{1,6}\s/.test(line) || /^\s*[-*]\s/.test(line)
    || /^\s*\d+[.)]\s/.test(line) || line.startsWith('> ') || (line.includes('|') && iLikeTable(line))
}

function iLikeTable(line: string): boolean {
  return splitRow(line).length >= 2
}
