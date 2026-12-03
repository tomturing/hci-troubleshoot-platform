import { lstat, mkdtemp, readlink, rm, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { prepareSessionWorkspace } from '../src/session-workspace.js'

describe('session workspace', () => {
  it('links the materialized rules and read-only ticket directory into an isolated session', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-v2-workspace-'))
    const rules = join(root, 'rules')
    const logs = join(root, 'Q1')
    await mkdir(join(rules, 'knowledge'), { recursive: true })
    await mkdir(logs)
    await writeFile(join(rules, 'AGENTS.md'), 'rules')
    const path = await prepareSessionWorkspace({ root: join(root, 'workspaces'), sessionId: 'wecom/a', ticketDirectory: logs, ruleDirectory: rules })
    expect(await readlink(join(path, 'AGENTS.md'))).toBe(join(rules, 'AGENTS.md'))
    expect(await readlink(join(path, 'knowledge'))).toBe(join(rules, 'knowledge'))
    expect(await readlink(join(path, 'logs'))).toBe(logs)
    expect((await lstat(join(path, 'output'))).isDirectory()).toBe(true)
    await rm(root, { recursive: true, force: true })
  })
})
