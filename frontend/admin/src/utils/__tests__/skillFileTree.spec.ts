import { describe, expect, it } from 'vitest'

import {
  basename,
  buildSkillFileTree,
  fileKind,
  highlightLanguage,
  stripFrontmatter,
} from '../skillFileTree'

describe('技能文件树', () => {
  it('保留目录层级、去重并按目录优先排序', () => {
    const tree = buildSkillFileTree([
      { path: 'SKILL.md', size: 10 },
      { path: 'assets/data/b.md', size: 2 },
      { path: 'assets/data/a.md', size: 1 },
      { path: 'scripts/run.sh', size: 5 },
    ])
    expect(tree.map((n) => n.name)).toEqual(['assets', 'scripts', 'SKILL.md'])
    const assets = tree.find((n) => n.name === 'assets')!
    expect(assets.path).toBe('assets')
    expect(assets.children!.map((n) => n.name)).toEqual(['data'])
    expect(assets.children![0].children!.map((n) => n.path)).toEqual([
      'assets/data/a.md',
      'assets/data/b.md',
    ])
    expect(tree.find((n) => n.name === 'scripts')!.children![0].path).toBe('scripts/run.sh')
  })

  it('忽略空路径与异常斜杠，不创建幽灵目录', () => {
    expect(buildSkillFileTree([{ path: '' }, { path: './' }, { path: 'a//b.md' }])).toEqual([
      {
        path: 'a',
        name: 'a',
        type: 'dir',
        children: [{ path: 'a/b.md', name: 'b.md', type: 'file', size: undefined }],
      },
    ])
  })

  it('空清单返回空树', () => {
    expect(buildSkillFileTree([])).toEqual([])
  })
})

describe('文件类型判定', () => {
  it('Markdown 走预览，脚本走语法高亮，其它走纯文本', () => {
    expect(fileKind('SKILL.md')).toBe('markdown')
    expect(fileKind('references/A.MARKDOWN')).toBe('markdown')
    expect(fileKind('scripts/run.sh')).toBe('script')
    expect(fileKind('scripts/setup.py')).toBe('script')
    expect(fileKind('references/log.txt')).toBe('text')
    expect(highlightLanguage('scripts/run.sh')).toBe('bash')
    expect(highlightLanguage('config/a.yaml')).toBe('yaml')
    expect(highlightLanguage('references/log.txt')).toBe('')
    expect(basename('assets/data/a.md')).toBe('a.md')
  })
})


it('Markdown 预览隐藏 frontmatter 但保留正文', () => {
  const raw = '---\nname: ai-troubleshoot\nversion: 1.0.0\n---\n# 标题\n正文'
  expect(stripFrontmatter(raw)).toBe('# 标题\n正文')
  expect(stripFrontmatter('# 无 frontmatter')).toBe('# 无 frontmatter')
})
