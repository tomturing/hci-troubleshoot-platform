import { lstat, mkdir, readdir, readlink, symlink } from 'node:fs/promises'
import { basename, join } from 'node:path'

export async function prepareSessionWorkspace(options: {
  readonly root: string
  readonly sessionId: string
  readonly ticketDirectory?: string
  readonly ruleDirectory?: string
}): Promise<string> {
  const ticket = safePart(options.ticketDirectory === undefined ? 'unbound' : basename(options.ticketDirectory))
  const directory = join(options.root, ticket, safePart(options.sessionId))
  await mkdir(directory, { recursive: true })
  await mkdir(join(directory, 'reports'), { recursive: true })
  await mkdir(join(directory, 'scratch'), { recursive: true })
  await mkdir(join(directory, 'output'), { recursive: true })
  if (options.ruleDirectory !== undefined && options.ruleDirectory.trim()) {
    await ensureLink(join(directory, 'rules'), options.ruleDirectory)
    await ensureLink(join(directory, 'AGENTS.md'), join(options.ruleDirectory, 'AGENTS.md'))
  }
  if (options.ticketDirectory !== undefined) await ensureLink(join(directory, 'logs'), options.ticketDirectory)
  return directory
}

async function ensureLink(path: string, target: string): Promise<void> {
  try {
    const info = await lstat(path)
    if (!info.isSymbolicLink() || await readlink(path) !== target) throw new Error(`会话工作区已有非预期路径：${path}`)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    await symlink(target, path)
  }
}

function safePart(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/gu, '-').replace(/^-+|-+$/gu, '') || 'item'
}
