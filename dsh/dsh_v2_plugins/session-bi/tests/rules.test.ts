import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { RulePackageStore } from '../src/rules.js'
import { isRecoverableRulePreparationError } from '../src/index.js'
import { SessionOpsStore } from '../src/store.js'

describe('RulePackageStore', () => {
  it('does not swallow a missing Web task directory as a materialization fallback', () => {
    expect(isRecoverableRulePreparationError(Object.assign(new Error('missing'), { code: 'ENOENT' }))).toBe(false)
    expect(isRecoverableRulePreparationError(Object.assign(new Error('readonly'), { code: 'EROFS' }))).toBe(true)
  })
  it('prepares a Web task from the same envelope as WeCom and rejects escaped directories', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-web-'))
    try {
      const workspace = join(root, 'workspace')
      const task = join(workspace, 'Q2026112601073')
      await mkdir(task, { recursive: true })
      await writeFile(join(workspace, 'AGENTS.md'), '# Rules\n')
      await writeFile(join(task, 'collector.log'), 'evidence\n')
      const records = new SessionOpsStore(join(root, 'records.json'), 100)
      await records.initialize()
      const rules = new RulePackageStore(join(root, 'packages'), workspace, join(root, 'analysis'), records)
      await rules.initialize()
      const prepared = await rules.prepareWebSession('wecom-v2-group-web-session', '目录：Q2026112601073；问题：备份失败')
      expect(prepared?.materializationMode).toBe('linked')
      expect(rules.sessionTask('wecom-v2-group-web-session')).toMatchObject({ directory: await realpath(task), materializedPath: prepared?.materializedPath })
      // 提示词必须讲清 rule_inventory / rule_read 以 knowledge/ 为根，避免 agent 把
      // knowledge/ 再拼一遍，读出 knowledge/knowledge/logs/INDEX.md 这类不存在的路径。
      expect(prepared?.prompt).toContain('rule_inventory / rule_read 的路径已经以该 knowledge/ 目录为根')
      expect(prepared?.prompt).toContain('不要再写 knowledge/ 前缀')
      expect(await readFile(join(prepared!.materializedPath!, 'AGENTS.md'), 'utf8')).toContain('# Rules')
      await expect(rules.prepareWebSession('wecom-v2-group-outside', '目录：Q2026112601074；问题：备份失败')).rejects.toThrow()
      expect(records.get('wecom-v2-group-outside')).toBeUndefined()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  it('fills a missing responsible person from the ticket directory owner lookup', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-owner-'))
    try {
      const workspace = join(root, 'workspace')
      const task = join(workspace, 'Q2026091200031')
      await mkdir(task, { recursive: true })
      const records = new SessionOpsStore(join(root, 'records.json'), 100)
      await records.initialize()
      const rules = new RulePackageStore(
        join(root, 'packages'),
        workspace,
        join(root, 'analysis'),
        records,
        { lookup: async (ticketId) => ticketId === 'Q2026091200031' ? '陈怀86893' : undefined },
      )
      await rules.initialize()

      await rules.prepareWebSession('wecom-v2-group-owner-session', '目录：Q2026091200031；问题：scp 网口未连接')

      expect(records.get('wecom-v2-group-owner-session')).toMatchObject({
        directory: await realpath(task),
        problemDescription: 'scp 网口未连接',
        responsiblePerson: '陈怀86893',
        registrationStatus: 'registered',
      })
      await records.hydrate('wecom-v2-group-owner-session', { id: 'wecom-v2-group-owner-session', createdAt: 1 } as never, [])
      expect(records.get('wecom-v2-group-owner-session')).toMatchObject({
        responsiblePerson: '陈怀86893',
        registrationStatus: 'registered',
      })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('seeds the workspace, links the selected package directly, and binds the session', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-rules-'))
    try {
      const workspace = join(root, 'workspace')
      const packageRoot = join(root, 'packages')
      const analysisRoot = join(root, 'work-ticket-rules')
      const task = join(workspace, 'Q2026010100001')
      const dataFile = join(root, 'records.json')
      await mkdir(join(workspace, 'workflows'), { recursive: true })
      await mkdir(join(workspace, 'knowledge'), { recursive: true })
      await mkdir(task, { recursive: true })
      await writeFile(join(workspace, 'AGENTS.md'), '# Rules\n')
      await writeFile(join(workspace, 'workflows', '01-identify.md'), '# Identify\n')
      await writeFile(join(task, 'collector.log'), 'collector data\n')
      const records = new SessionOpsStore(dataFile, 100)
      await records.initialize()
      const rules = new RulePackageStore(packageRoot, workspace, analysisRoot, records)
      await rules.initialize()

      const prepared = await rules.prepareSession('wecom-v2-group-session-test', undefined, task)
      expect(prepared.key).toBe('workspace-default@1.0.0')
      expect(prepared.materializationMode).toBe('linked')
      expect(await readFile(join(packageRoot, 'workspace-default', '1.0.0', 'AGENTS.md'), 'utf8')).toContain('# Rules')
      expect(await readFile(join(packageRoot, 'workspace-default', '1.0.0', 'workflows', '01-identify.md'), 'utf8')).toContain('# Identify')
      expect(records.get('wecom-v2-group-session-test')?.rulePackage).toBe('workspace-default@1.0.0')
      await records.bindRegistration('wecom-v2-group-session-test', {
        responsiblePerson: '张三', responsibleGroup: 'HCI 二组', directory: task,
        problemDescription: 'Nacos 服务器迁移失败',
      })
      await records.onEvent('wecom-v2-group-session-test', {
        type: 'user/message', time: Date.now(),
        data: {
          content: [{ type: 'text', text: '[WeCom log task directory: "Q2026010100001"]\nNacos 服务器迁移失败' }],
          source: { kind: 'user', rpcId: 'wecom' },
        },
      } as never)
      expect(records.get('wecom-v2-group-session-test')?.registrationStatus).toBe('registered')
      await records.hydrate('wecom-v2-group-session-test', {
        id: 'wecom-v2-group-session-test', version: 4, createdAt: 1, isSeeded: false,
      } as never, [{
        type: 'user/message', time: 2,
        data: {
          content: [{ type: 'text', text: '[WeCom log task directory: "Q2026010100001"]\nNacos 服务器迁移失败' }],
          source: { kind: 'user', rpcId: 'wecom-replay' },
        },
      }] as never)
      expect(records.get('wecom-v2-group-session-test')).toMatchObject({
        registrationStatus: 'registered', responsiblePerson: '张三',
        responsibleGroup: 'HCI 二组', directory: task,
        rulePackage: 'workspace-default@1.0.0',
      })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('imports a ZIP rule package and makes it available for explicit session selection', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-zip-'))
    try {
      const workspace = join(root, 'workspace')
      await mkdir(workspace, { recursive: true })
      const records = new SessionOpsStore(join(root, 'records.json'), 100)
      await records.initialize()
      const rules = new RulePackageStore(join(root, 'packages'), workspace, join(root, 'work-ticket-rules'), records)
      await rules.initialize()
      const zip = zipSync({
        'bundle/AGENTS.md': strToU8('# Uploaded rules\n'),
        'bundle/workflows/01-identify.md': strToU8('# Identify\n'),
        'bundle/knowledge/logs/INDEX.md': strToU8('# Index\n'),
        'bundle/assets/fixed.py': strToU8('print("fixed")\n'),
        'bundle/diskchecker.py': strToU8('#!/usr/bin/env python\n'),
        'bundle/raidfw.json': strToU8('[{"型号":"SAS3008"}]\n'),
      })
      const summary = await rules.importZipRulePackage('hci-diagnosis', '2.0.0', zip, 'uploaded')
      expect(summary.source).toBe('zip-upload')
      const prepared = await rules.prepareSession('wecom-v2-group-session-zip', 'hci-diagnosis@2.0.0')
      expect(prepared.prompt).toContain('# Uploaded rules')
      expect(records.get('wecom-v2-group-session-zip')?.rulePackage).toBe('hci-diagnosis@2.0.0')
      expect((await rules.updateRulePackageDescription('hci-diagnosis@2.0.0', 'edited')).description).toBe('edited')
      const archive = await rules.exportRulePackage('hci-diagnosis@2.0.0')
      expect(Object.keys(unzipSync(archive))).toEqual(expect.arrayContaining(['AGENTS.md', 'workflows/01-identify.md', 'knowledge/logs/INDEX.md', 'assets/fixed.py', 'assets/diskchecker.py', 'assets/raidfw.json', 'manifest.json']))
      await expect(rules.deleteRulePackage('hci-diagnosis@2.0.0')).rejects.toThrow('已被 1 个会话引用')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('uses the current default for omitted versions and isolates two rule versions over one log source', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-isolated-'))
    try {
      const workspace = join(root, 'workspace')
      const task = join(workspace, 'Q2026010100001')
      const analysisRoot = join(root, 'work-ticket-rules')
      await mkdir(task, { recursive: true })
      await writeFile(join(task, 'collector.log'), 'shared collector data\n')
      const records = new SessionOpsStore(join(root, 'records.json'), 100)
      await records.initialize()
      const rules = new RulePackageStore(join(root, 'packages'), workspace, analysisRoot, records)
      await rules.initialize()
      for (const version of ['1.6.1-rc.1', '1.7.0-rc.1']) {
        await rules.importZipRulePackage('hci-diagnosis', version, zipSync({
          'bundle/AGENTS.md': strToU8(`# ${version}\n`),
          'bundle/workflows/01-identify.md': strToU8(`# ${version}\n`),
        }))
      }
      await rules.setDefaultRulePackage('hci-diagnosis@1.7.0-rc.1')
      const first = await rules.prepareSession('wecom-v2-group-session-v161', 'hci-diagnosis@1.6.1-rc.1', task)
      const second = await rules.prepareSession('wecom-v2-group-session-v170', undefined, task)
      expect(first.key).toBe('hci-diagnosis@1.6.1-rc.1')
      expect(second.key).toBe('hci-diagnosis@1.7.0-rc.1')
      expect(first.materializedPath).not.toBe(second.materializedPath)
      expect(first.prompt).toContain('# 1.6.1-rc.1')
      expect(second.prompt).toContain('# 1.7.0-rc.1')
      expect(await readFile(join(first.materializedPath as string, 'AGENTS.md'), 'utf8')).toContain('# 1.6.1-rc.1')
      expect(await readFile(join(second.materializedPath as string, 'AGENTS.md'), 'utf8')).toContain('# 1.7.0-rc.1')
      expect(await readFile(join(task, 'collector.log'), 'utf8')).toContain('shared collector data')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('rejects ZIP Slip entries that escape the rule package directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'session-bi-slip-'))
    try {
      const records = new SessionOpsStore(join(root, 'records.json'), 100)
      await records.initialize()
      const rules = new RulePackageStore(join(root, 'packages'), join(root, 'workspace'), join(root, 'analysis'), records)
      await rules.initialize()
      const target = join(root, 'packages', 'zip-slip', '1.0.0')
      const escaped = join(root, 'escaped-proof.txt')
      const escapePrefix = relative(target, root).split(sep).join('/')
      const zip = zipSync({
        'AGENTS.md': strToU8('# ok\n'),
        [`workflows/${escapePrefix}/escaped-proof.txt`]: strToU8('pwn'),
        [`assets/${escapePrefix}/escaped-proof.txt`]: strToU8('pwn'),
      })
      const summary = await rules.importZipRulePackage('zip-slip', '1.0.0', zip)
      expect(summary.source).toBe('zip-upload')
      await expect(stat(escaped)).rejects.toThrow()
      expect(await readFile(join(target, 'AGENTS.md'), 'utf8')).toContain('# ok')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
