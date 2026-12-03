import { lstat, mkdtemp, readlink, rm, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { prepareSessionWorkspace } from '../src/session-workspace.js'

describe('session workspace', () => {
  it('creates persistent layout and links the complete default rule package and logs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-v1-workspace-'))
    const rules = join(root, 'rules')
    const logs = join(root, 'Q1')
    const workspaces = join(root, 'workspaces')
    await mkdir(rules)
    await mkdir(logs)
    await writeFile(join(rules, 'AGENTS.md'), 'rules')
    await writeFile(join(rules, 'check.py'), 'pass')
    const path = await prepareSessionWorkspace({ root: workspaces, sessionId: 'wecom/a', ticketDirectory: logs, ruleRoot: rules })
    expect(await readlink(join(path, 'AGENTS.md'))).toBe(join(rules, 'AGENTS.md'))
    expect(await readlink(join(path, 'check.py'))).toBe(join(rules, 'check.py'))
    expect(await readlink(join(path, 'logs'))).toBe(logs)
    expect((await lstat(join(path, 'reports'))).isDirectory()).toBe(true)
    await rm(root, { recursive: true, force: true })
  })
})
