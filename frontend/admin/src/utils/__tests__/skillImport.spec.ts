import { describe, expect, it } from 'vitest'

import {
  SKILL_PACKAGE_LIMITS,
  looksBinary,
  parseSkillMarkdown,
  parseSkillPackage,
  repairZipFileName,
  type PackageEntry,
} from '../skillImport'

const FULL_SKILL_MD = `---
name: hci-disk-vendor-lifetime
description: 识别磁盘厂商并判断寿命是否达到返修阈值。当用户报告磁盘 IO 异常、存储池降级时触发。
display_name: 硬盘厂商识别与寿命判定
compatibility: 适用于 HCI v2.x 环境，需要能执行 smartctl 命令
license: Proprietary
allowed-tools: Bash(ssh:*) ReadFile
metadata:
  author: hci-team
  category: storage
  tags: [disk, smart, lifetime]
---

## 技能描述

识别磁盘厂商并判定寿命。

### Step 1：采集 SMART 数据

执行 smartctl 采集。
`

describe('parseSkillMarkdown', () => {
  it('完整 SKILL.md：标准字段与 metadata 全部映射', () => {
    const parsed = parseSkillMarkdown(FULL_SKILL_MD)
    expect(parsed.skill_name).toBe('hci-disk-vendor-lifetime')
    expect(parsed.display_name).toBe('硬盘厂商识别与寿命判定')
    expect(parsed.description).toContain('存储池降级')
    expect(parsed.compatibility).toBe('适用于 HCI v2.x 环境，需要能执行 smartctl 命令')
    expect(parsed.license).toBe('Proprietary')
    expect(parsed.allowed_tools).toBe('Bash(ssh:*) ReadFile')
    expect(parsed.meta_author).toBe('hci-team')
    expect(parsed.meta_category).toBe('storage')
    expect(parsed.meta_tags).toBe('disk, smart, lifetime')
    expect(parsed.instructions_md).toContain('### Step 1：采集 SMART 数据')
    expect(parsed.instructions_md).not.toContain('---')
  })

  it('仅必填字段：可选项回退为空串，正文保留', () => {
    const parsed = parseSkillMarkdown('---\nname: demo-skill\ndescription: 演示技能\n---\n正文内容\n')
    expect(parsed.skill_name).toBe('demo-skill')
    expect(parsed.description).toBe('演示技能')
    expect(parsed.instructions_md).toBe('正文内容\n')
    expect(parsed.compatibility).toBe('')
    expect(parsed.license).toBe('')
    expect(parsed.allowed_tools).toBe('')
    expect(parsed.meta_author).toBe('')
    expect(parsed.meta_tags).toBe('')
  })

  it('引号标量、行尾注释与 CRLF/BOM 归一化', () => {
    const text = '\uFEFF---\r\nname: "quoted-skill" # 注释\r\ndescription: \'含 # 号的描述\'\r\n---\r\n\r\n正文\r\n'
    const parsed = parseSkillMarkdown(text)
    expect(parsed.skill_name).toBe('quoted-skill')
    expect(parsed.description).toBe('含 # 号的描述')
    expect(parsed.instructions_md).toBe('正文\n')
  })

  it('description 块标量（> 折叠 / | 保留换行）', () => {
    const folded = parseSkillMarkdown('---\nname: a-skill\ndescription: >\n  第一行\n  第二行\n---\n正文\n')
    expect(folded.description).toBe('第一行 第二行')
    const literal = parseSkillMarkdown('---\nname: a-skill\ndescription: |\n  第一行\n  第二行\n---\n正文\n')
    expect(literal.description).toBe('第一行\n第二行')
  })

  it('allowed-tools 内联列表归一为空格分隔字符串', () => {
    const parsed = parseSkillMarkdown('---\nname: a-skill\ndescription: 描述\nallowed-tools: [Bash, ReadFile]\n---\n')
    expect(parsed.allowed_tools).toBe('Bash ReadFile')
  })

  it('metadata.tags 逗号字符串原样保留', () => {
    const parsed = parseSkillMarkdown('---\nname: a-skill\ndescription: 描述\nmetadata:\n  tags: disk, smart\n---\n')
    expect(parsed.meta_tags).toBe('disk, smart')
  })

  it('缺少 frontmatter 时抛出可读错误', () => {
    expect(() => parseSkillMarkdown('# 只有正文\n没有元数据')).toThrowError(/frontmatter/)
  })

  it('缺少 name / description 必填字段时分别报错', () => {
    expect(() => parseSkillMarkdown('---\ndescription: 描述\n---\n')).toThrowError(/name/)
    expect(() => parseSkillMarkdown('---\nname: a-skill\n---\n')).toThrowError(/description/)
  })

  it('空输入报错而非静默返回', () => {
    expect(() => parseSkillMarkdown('')).toThrowError()
  })
})

const PACKAGE_SKILL_MD = `---
name: ai-troubleshoot
description: HCI 业务服务故障自动排障系统。当用户提到排障、分析日志时触发。
version: 1.0.0
---

# HCI 业务服务故障自动排障系统

详见 references/pipeline.md。
`

/** 贴近真实技能包的条目集合（含 zip 目录条目、产物目录与二进制） */
function realLikePackage(extra: PackageEntry[] = []): PackageEntry[] {
  return [
    { path: 'ai-troubleshoot/', text: null },
    { path: 'ai-troubleshoot/SKILL.md', text: PACKAGE_SKILL_MD },
    { path: 'ai-troubleshoot/references/', text: null },
    { path: 'ai-troubleshoot/references/pipeline.md', text: '# 流水线总览\n\n阶段 1 ...\n' },
    { path: 'ai-troubleshoot/references/stages/', text: null },
    { path: 'ai-troubleshoot/references/stages/vm-start.md', text: '## 启动阶段\n内容\n' },
    { path: 'ai-troubleshoot/assets/', text: null },
    { path: 'ai-troubleshoot/assets/data/cases/KB-001-磁盘镜像不可访问.md', text: '# KB-001\n案例内容\n' },
    { path: 'ai-troubleshoot/assets/data/root_cause_store.jsonl', text: '{"a":1}\n' },
    { path: 'ai-troubleshoot/templates/report.md', text: '# 报告模板\n' },
    { path: 'ai-troubleshoot/scripts/', text: null },
    { path: 'ai-troubleshoot/scripts/bin/env_collector.sh', text: '#!/bin/bash\necho hi\n' },
    { path: 'ai-troubleshoot/scripts/config.ini.example', text: '[main]\n' },
    { path: 'ai-troubleshoot/reports/Q2026022400291/README.md', text: '历史报告\n' },
    { path: 'ai-troubleshoot/docs/architecture.png', text: null },
    { path: 'ai-troubleshoot/README.md', text: '# 说明\n' },
    { path: 'ai-troubleshoot/.version', text: 'ai-troubleshoot:1.0.0:zh-CN\n' },
    ...extra,
  ]
}

describe('parseSkillPackage', () => {
  it('标准包：SKILL.md + references/assets/templates/scripts 全量映射，产物与二进制跳过', () => {
    const parsed = parseSkillPackage(realLikePackage())

    expect(parsed.skill.skill_name).toBe('ai-troubleshoot')
    expect(parsed.skill.meta_version).toBe('1.0.0')
    expect(parsed.skill.instructions_md).toContain('references/pipeline.md')

    // references 保留相对技能根目录的完整路径，与正文引用一致
    expect(parsed.references.map(r => r.filename)).toEqual([
      'references/pipeline.md',
      'references/stages/vm-start.md',
    ])
    expect(parsed.references[0].title).toBe('流水线总览')
    expect(parsed.references[1].title).toBe('vm-start.md')

    const assetTypes = Object.fromEntries(parsed.assets.map(a => [a.filename, a.type]))
    expect(assetTypes).toEqual({
      'assets/data/cases/KB-001-磁盘镜像不可访问.md': 'data',
      'assets/data/root_cause_store.jsonl': 'data',
      'scripts/bin/env_collector.sh': 'script',
      'scripts/config.ini.example': 'script',
      'templates/report.md': 'template',
    })

    // 7 个内容文件：2 个 references + 5 个 assets
    expect(parsed.importedFiles).toBe(7)
    expect(parsed.totalBytes).toBeGreaterThan(0)

    const skipped = Object.fromEntries(parsed.skipped.map(s => [s.path, s.reason]))
    expect(skipped['reports/Q2026022400291/README.md']).toContain('历史运行产物')
    expect(skipped['docs/architecture.png']).toContain('说明文档目录')
    expect(skipped['README.md']).toContain('根目录下的散落文件')
    expect(skipped['.version']).toContain('隐藏文件')
  })

  it('SKILL.md 位于包根目录时同样可解析', () => {
    const parsed = parseSkillPackage([
      { path: './SKILL.md', text: PACKAGE_SKILL_MD },
      { path: './references/a.md', text: '# A\n' },
    ])
    expect(parsed.skill.skill_name).toBe('ai-troubleshoot')
    expect(parsed.references[0].filename).toBe('references/a.md')
  })

  it('缺少 SKILL.md 时报可读错误', () => {
    expect(() => parseSkillPackage([{ path: 'pkg/references/a.md', text: '# A\n' }]))
      .toThrowError(/未找到 SKILL\.md/)
  })

  it('存在多个同级 SKILL.md 时拒绝导入', () => {
    expect(() => parseSkillPackage([
      { path: 'a/SKILL.md', text: PACKAGE_SKILL_MD },
      { path: 'b/SKILL.md', text: PACKAGE_SKILL_MD },
    ])).toThrowError(/多个同级 SKILL\.md/)
  })

  it('嵌套的子 SKILL.md 不干扰入口定位', () => {
    const parsed = parseSkillPackage([
      { path: 'pkg/SKILL.md', text: PACKAGE_SKILL_MD },
      { path: 'pkg/references/example/SKILL.md', text: '# 示例\n' },
    ])
    // 子 SKILL.md 落在 references 下，按普通参考文档导入
    expect(parsed.references.map(r => r.filename)).toContain('references/example/SKILL.md')
  })

  it('单文件超过上限时跳过并说明原因', () => {
    const big = 'x'.repeat(SKILL_PACKAGE_LIMITS.singleFileBytes + 1)
    const parsed = parseSkillPackage(realLikePackage([
      { path: 'ai-troubleshoot/assets/data/huge.json', text: big },
    ]))
    expect(parsed.importedFiles).toBe(7)
    expect(parsed.skipped.some(s => s.path.endsWith('huge.json') && s.reason.includes('单文件超过上限')))
      .toBe(true)
  })

  it('总量超限时截断并给出汇总提示', () => {
    const chunk = 'y'.repeat(500 * 1024)
    const many = Array.from({ length: 9 }, (_, i) => ({
      path: `ai-troubleshoot/assets/data/part-${i}.md`,
      text: chunk,
    }))
    const parsed = parseSkillPackage(realLikePackage(many))
    expect(parsed.truncated).toBe(true)
    expect(parsed.importedFiles).toBeGreaterThan(0)
    expect(parsed.totalBytes).toBeLessThanOrEqual(SKILL_PACKAGE_LIMITS.totalBytes)
    expect(parsed.skipped.at(-1)?.reason).toContain('超出导入上限')
  })

  it('二进制扩展名即使能读成文本也按二进制跳过', () => {
    const parsed = parseSkillPackage(realLikePackage([
      { path: 'ai-troubleshoot/assets/fake.png', text: 'not-really-an-image' },
    ]))
    expect(parsed.skipped.some(s => s.path === 'assets/fake.png' && s.reason === '二进制文件')).toBe(true)
  })
})

describe('looksBinary', () => {
  it('文本判定为非二进制', () => {
    expect(looksBinary(new TextEncoder().encode('中文 markdown 内容\n## 标题'))).toBe(false)
  })

  it('含 NUL 字节判定为二进制', () => {
    expect(looksBinary(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x0d]))).toBe(true)
  })
})

describe('repairZipFileName', () => {
  /** 模拟解压库对未设 UTF-8 标志位的中文文件名按 Latin-1 逐字节输出的结果 */
  function toMojibake(text: string): string {
    let result = ''
    for (const byte of new TextEncoder().encode(text)) result += String.fromCharCode(byte)
    return result
  }

  it('还原未设 UTF-8 标志位的中文文件名（Windows 打包常见）', () => {
    expect(repairZipFileName(toMojibake('assets/data/cases/KB-029-启动参数异常.md')))
      .toBe('assets/data/cases/KB-029-启动参数异常.md')
  })

  it('已正确解码的文件名与纯 ASCII 路径保持原样', () => {
    expect(repairZipFileName('references/启动.md')).toBe('references/启动.md')
    expect(repairZipFileName('references/pipeline.md')).toBe('references/pipeline.md')
  })
})