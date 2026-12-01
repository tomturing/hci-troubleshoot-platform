import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, onTestFinished } from 'vitest'
import {
  GroupTaskRoutingError,
  groupTaskMessagePrefix,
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
})
