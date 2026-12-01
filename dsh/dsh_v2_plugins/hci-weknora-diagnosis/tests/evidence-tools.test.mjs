import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, mkdir, realpath, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { inventory, read, resolveEvidenceRoots, search } from '../integration/evidence-tools.mjs'

test('evidence tools bind one session and allow only approved source symlinks', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-evidence-'))
  try {
    const workspace = resolve(root, 'workspace')
    const source = resolve(workspace, 'Q1')
    await mkdir(resolve(source, 'metadata'), { recursive: true })
    await writeFile(resolve(source, 'metadata/summary.txt'), 'status=synthetic\nnode=hci-1\n')
    const roots = await resolveEvidenceRoots({ session: { header: {
      wecomTaskDirectory: 'Q1',
      wecomTaskAbsoluteDirectory: source,
    } } }, { workspaceRoot: workspace })
    const listed = await inventory(roots, { pattern: '*' })
    assert.deepEqual(listed.files, ['metadata/summary.txt'])
    const result = await read(roots, { path: 'metadata/summary.txt' })
    assert.match(result.citation_id, /^E:/)
    assert.equal(result.lines[0].text, 'status=synthetic')
    const found = await search(roots, { query: 'synthetic' })
    assert.equal(found.matches.length, 1)
    await assert.rejects(read(roots, { path: '../outside' }), /relative path/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('evidence tools recover a WeCom task binding from the durable user marker', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-marker-'))
  try {
    const source = resolve(root, 'Q2099112000001')
    await mkdir(source)
    await writeFile(resolve(source, 'summary.txt'), 'bound=true\n')
    const agent = { session: {
      header: {},
      snapshotEvents: () => [{
        type: 'user/message',
        data: { message: { content: [{ type: 'text', text: '[WeCom log task directory: "Q2099112000001"; absolute path: "/ignored"]\n问题' }] } },
      }],
    } }
    const roots = await resolveEvidenceRoots(agent, { workspaceRoot: root })
    assert.equal(roots.root, await realpath(source))
    assert.equal((await read(roots, { path: 'summary.txt' })).lines[0].text, 'bound=true')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('Web tasks use the validated Session BI directory binding', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-web-'))
  try {
    const source = resolve(root, 'Q2026112601073')
    await mkdir(source)
    const agent = {
      id: 'web-session', session: { header: {} },
      ctx: { get: name => name === 'sessionOps' ? { sessionTask: () => ({ directory: source }) } : undefined },
    }
    assert.equal((await resolveEvidenceRoots(agent, { workspaceRoot: root })).root, await realpath(source))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('different WeCom tasks resolve to different roots', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-scope-'))
  try {
    await mkdir(resolve(root, 'Q1'))
    await mkdir(resolve(root, 'Q2'))
    const first = await resolveEvidenceRoots({ session: { header: { wecomTaskDirectory: 'Q1' } } }, { workspaceRoot: root })
    const second = await resolveEvidenceRoots({ session: { header: { wecomTaskDirectory: 'Q2' } } }, { workspaceRoot: root })
    assert.notEqual(first.root, second.root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('workflow child uses the live parent task binding', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-child-'))
  try {
    await mkdir(resolve(root, 'Q1'))
    const parent = { session: { header: { wecomTaskDirectory: 'Q1' } } }
    const child = { session: { header: { origin: 'subagent', delegationDepth: 1, parentSession: 'parent' } },
      ctx: { get: name => name === 'agents' ? { get: id => id === 'parent' ? parent : undefined } : undefined } }
    assert.equal((await resolveEvidenceRoots(child, { workspaceRoot: root })).root, await realpath(resolve(root, 'Q1')))
    child.ctx.get = () => ({ get: () => undefined })
    await assert.rejects(resolveEvidenceRoots(child, { workspaceRoot: root }), /no longer active/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('fallback support root is opt-in', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-fallback-'))
  try {
    await assert.rejects(resolveEvidenceRoots({ session: { header: {} } }, { fallbackSupportRoot: root }), /no bound support package/)
    assert.equal((await resolveEvidenceRoots({ session: { header: {} } }, {
      fallbackSupportRoot: root, allowFallbackSupportRoot: true,
    })).root, await realpath(root))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('targeted search handles files larger than the former 16 MiB limit and multiple literals', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-large-search-'))
  try {
    const path = resolve(root, 'sfvt_vtpperlproxy.log')
    const body = `${'ordinary line\n'.repeat(1_300_000)}qemu-img Image is corrupt\n`
    await writeFile(path, body)
    const found = await search({ root: await realpath(root), sourceRoot: undefined }, {
      pattern: '*sfvt_vtpperlproxy.log', queries: ['qemu-img', 'Image is corrupt'], match_mode: 'all', limit: 5,
    })
    assert.equal(found.matches.length, 1)
    assert.equal(found.coverage, 'complete')
    assert.deepEqual(found.matches[0].matched_queries, ['qemu-img', 'Image is corrupt'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('long source lines are returned in resumable character slices', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-long-line-'))
  try {
    await writeFile(resolve(root, 'long.log'), `${'x'.repeat(70000)}\n`)
    const roots = { root: await realpath(root), sourceRoot: undefined }
    const first = await read(roots, { path: 'long.log', line_count: 1, max_chars: 32000 })
    assert.equal(first.lines[0].text.length, 32000)
    assert.equal(first.lines[0].next_column, 32000)
    const second = await read(roots, { path: 'long.log', line_count: 1, column_start: 32000, max_chars: 32000 })
    assert.equal(second.lines[0].text.length, 32000)
    assert.equal(second.lines[0].next_column, 64000)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
