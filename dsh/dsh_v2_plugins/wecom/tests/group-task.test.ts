import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, onTestFinished } from 'vitest'
import {
  GroupTaskRoutingError,
  groupTaskMessagePrefix,
  groupTaskRequiredMessage,
  parseGroupTaskEnvelope,
  recoverGroupTaskDirectory,
  resolveGroupTaskDirectory,
} from '../src/group-task.js'

async function temporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'wecom-group-task-'))
  onTestFinished(() => rm(path, { recursive: true, force: true }))
  return path
}

describe('group task routing', () => {
  it('parses the Chinese task envelope and leaves follow-ups untouched', () => {
    expect(parseGroupTaskEnvelope('目录：Q2026010100001；问题：帮我分析 test 虚拟机卡慢的原因')).toEqual({
      kind: 'task',
      task: {
        directory: 'Q2026010100001',
        question: '帮我分析 test 虚拟机卡慢的原因',
      },
    })
    expect(parseGroupTaskEnvelope('@云服务虾兵蟹将 目录：Q2026010100001；问题：检查日志')).toEqual({
      kind: 'task',
      task: { directory: 'Q2026010100001', question: '检查日志' },
    })
    expect(parseGroupTaskEnvelope('继续检查 CPU 调度延迟')).toEqual({ kind: 'none' })
    expect(parseGroupTaskEnvelope('目录：Q1')).toEqual(expect.objectContaining({ kind: 'invalid' }))
  })

  it('parses an optional exact rule package while keeping the question body intact', () => {
    expect(parseGroupTaskEnvelope('目录：Q2026010100001；规则包：hci-diagnosis@1.7.0-rc.1；问题：检查迁移失败')).toEqual({
      kind: 'task',
      task: {
        directory: 'Q2026010100001',
        rulePackage: 'hci-diagnosis@1.7.0-rc.1',
        question: '检查迁移失败',
      },
    })
  })

  it('parses owner and owner group fields for the operations record', () => {
    expect(parseGroupTaskEnvelope('责任人：张三；责任人小组：HCI 二组；目录：Q2026010100001；规则包：hci-diagnosis@1.7.0-rc.1；问题：迁移失败')).toEqual({
      kind: 'task',
      task: {
        responsiblePerson: '张三',
        responsibleGroup: 'HCI 二组',
        directory: 'Q2026010100001',
        rulePackage: 'hci-diagnosis@1.7.0-rc.1',
        question: '迁移失败',
      },
    })
    expect(parseGroupTaskEnvelope('责任人：张三；责任小组：HCI 二组；目录：Q2026010100001；规则包：hci-diagnosis@1.7.0-rc.1；weknora排查思路是否检索：否；问题：迁移失败')).toEqual({
      kind: 'task',
      task: {
        responsiblePerson: '张三',
        responsibleGroup: 'HCI 二组',
        directory: 'Q2026010100001',
        rulePackage: 'hci-diagnosis@1.7.0-rc.1',
        weknoraInvestigationKbSearch: false,
        question: '迁移失败',
      },
    })
    expect(parseGroupTaskEnvelope('责任小组：HCI 二组；目录：Q2026010100001；weknora排查思路是否检索：是；问题：迁移失败')).toEqual({
      kind: 'task',
      task: {
        responsibleGroup: 'HCI 二组',
        directory: 'Q2026010100001',
        weknoraInvestigationKbSearch: true,
        question: '迁移失败',
      },
    })
    expect(parseGroupTaskEnvelope('weknora排查思路是否检索：否；规则包：hci-diagnosis@1.2.0；目录：Q2026010100001；责任人：张三；问题：迁移失败')).toEqual({
      kind: 'task',
      task: {
        responsiblePerson: '张三', directory: 'Q2026010100001', rulePackage: 'hci-diagnosis@1.2.0',
        weknoraInvestigationKbSearch: false, question: '迁移失败',
      },
    })
  })

  it('shows the minimal first-task template', () => {
    const message = groupTaskRequiredMessage()
    expect(message).toContain('目录：{工单号}；问题：{需要分析的问题}')
    expect(message).toContain('目录是日志目录下已有 HCI 或 VDI 资料的工单目录名')
  })

  it('accepts only real directories contained by the shared workspace', async () => {
    const parent = await temporaryDirectory()
    const workspace = join(parent, 'workspace')
    const task = join(workspace, 'Q2026010100001')
    const outside = join(parent, 'outside')
    await mkdir(task, { recursive: true })
    await mkdir(outside)
    await writeFile(join(workspace, 'not-a-directory'), 'x')
    await symlink(outside, join(workspace, 'escape'))

    await expect(resolveGroupTaskDirectory(workspace, 'Q2026010100001')).resolves.toEqual({
      relativeDirectory: 'Q2026010100001',
      absoluteDirectory: await realpath(task),
    })
    await expect(resolveGroupTaskDirectory(workspace, '../outside')).rejects.toBeInstanceOf(GroupTaskRoutingError)
    await expect(resolveGroupTaskDirectory(workspace, 'escape')).rejects.toBeInstanceOf(GroupTaskRoutingError)
    await expect(resolveGroupTaskDirectory(workspace, 'not-a-directory')).rejects.toBeInstanceOf(GroupTaskRoutingError)
  })

  it('binds a VDI-only ticket without an HCI sync artifact', async () => {
    const workspace = await temporaryDirectory()
    const ticket = join(workspace, 'Q2026010100002')
    await mkdir(join(ticket, 'vdi', 'VDC日志'), { recursive: true })
    await writeFile(join(ticket, 'vdi', 'VDC日志', 'vdc.log'), 'authentication failed')

    await expect(resolveGroupTaskDirectory(workspace, 'Q2026010100002')).resolves.toMatchObject({
      relativeDirectory: 'Q2026010100002',
      absoluteDirectory: await realpath(ticket),
    })
  })

  it('lists synced ticket directories when the requested directory is missing', async () => {
    const parent = await temporaryDirectory()
    const workspace = join(parent, 'workspace')
    await mkdir(join(workspace, 'Q2026112300730'), { recursive: true })
    await mkdir(join(workspace, 'Q2026112200123'), { recursive: true })
    await mkdir(join(workspace, 'knowledge'), { recursive: true })

    const error = await resolveGroupTaskDirectory(workspace, 'Q2026010100001').catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(GroupTaskRoutingError)
    const message = (error as Error).message
    expect(message).toContain('找不到 "Q2026010100001"')
    expect(message).toContain('Q2026112300730、Q2026112200123')
    expect(message).not.toContain('knowledge')
    expect(message).toContain('{工单号}')
  })

  it('asks the operator to sync logs when the workspace has no ticket directory', async () => {
    const parent = await temporaryDirectory()
    const workspace = join(parent, 'workspace')
    await mkdir(workspace, { recursive: true })

    const error = await resolveGroupTaskDirectory(workspace, 'Q2026112300730').catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(GroupTaskRoutingError)
    expect((error as Error).message).toContain('请先完成 HCI 同步或 VDI 上传')
    expect((error as Error).message).toContain('{工单号}')
  })

  it('writes and recovers a durable model-visible directory marker', () => {
    const task = {
      relativeDirectory: 'Q2026010100003',
      absoluteDirectory: '/workspace/Q2026010100003',
    }
    const text = `${groupTaskMessagePrefix(task)}\nAnalyze the VM`
    expect(text).toContain('Q2026010100003')
    expect(recoverGroupTaskDirectory([{
      type: 'user/message',
      data: { content: [{ type: 'text', text }] },
    } as never])).toBe('Q2026010100003')
  })

  it('recovers bindings from the older channel system prompt', () => {
    expect(recoverGroupTaskDirectory([{
      type: 'system/message',
      data: { message: { content: [{
        type: 'text',
        text: 'This WeCom group is permanently bound to log directory "Q2026010100003" at "/workspace/Q2026010100003".',
      }] } },
    } as never])).toBe('Q2026010100003')
  })

  it('uses placeholders instead of a copyable sample ticket id in the usage hint', () => {
    const message = groupTaskRequiredMessage()
    expect(message).toContain('{工单号}')
    expect(message).toContain('{需要分析的问题}')
    expect(message).not.toContain('Q2026010100001')
  })
})
