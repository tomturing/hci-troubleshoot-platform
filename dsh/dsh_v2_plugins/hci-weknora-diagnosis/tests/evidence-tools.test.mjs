import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, mkdir, realpath, symlink, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { zstdCompressSync } from 'node:zlib'
import { spawn, spawnSync } from 'node:child_process'
import {
  archiveInventory, archiveRead, archiveSearch, definitions, inventory, read,
  resolveAssetRoots, resolveEvidenceRoots, resolveRuleRoots, search, sqliteQuery, sqliteSchema,
} from '../integration/evidence-tools.mjs'
import { REMOTE_PYTHON_SCRIPT, buildRemoteSshArgs, resetRemoteEvidenceStateForTest } from '../integration/remote-evidence.mjs'

function tar(entries) {
  const blocks = []
  for (const [name, text] of entries) {
    const body = Buffer.from(text)
    const header = Buffer.alloc(512)
    header.write(name, 0, 100, 'utf8')
    header.write('0000644\0', 100, 8, 'ascii')
    header.write('0000000\0', 108, 8, 'ascii')
    header.write('0000000\0', 116, 8, 'ascii')
    header.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii')
    header.write('00000000000\0', 136, 12, 'ascii')
    header.fill(0x20, 148, 156)
    header[156] = '0'.charCodeAt(0)
    header.write('ustar\0', 257, 6, 'ascii')
    const checksum = [...header].reduce((sum, value) => sum + value, 0)
    header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii')
    blocks.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512))
  }
  blocks.push(Buffer.alloc(1024))
  return Buffer.concat(blocks)
}

test('cached inventory refreshes explicitly and cursor order does not drop sibling paths', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-inventory-refresh-'))
  try {
    // 大小写、点号目录和同名前缀文件用于暴露 locale 排序与字符串游标的不一致。
    for (const path of ['a/z.log', 'B.log', 'a.log', '.hidden/z.log']) {
      await mkdir(resolve(root, path, '..'), { recursive: true })
      await writeFile(resolve(root, path), 'needle\n')
    }
    const roots = { root: await realpath(root) }
    const first = await inventory(roots)
    assert.deepEqual(first.files, ['.hidden/z.log', 'B.log', 'a.log', 'a/z.log'])
    const continuation = await search(roots, { query: 'needle', after_path: 'a.log' })
    assert.deepEqual(continuation.matches.map(item => item.path), ['a/z.log'])
    await writeFile(resolve(root, 'a/new.log'), 'needle\n')
    assert.equal((await inventory(roots)).files.includes('a/new.log'), false)
    const refreshed = await search(roots, { query: 'needle', refresh: true })
    assert.equal(refreshed.matches.some(item => item.path === 'a/new.log'), true)
    assert.equal((await inventory(roots)).files.includes('a/new.log'), true)
    await writeFile(resolve(root, 'a/next.log'), 'needle\n')
    await writeFile(resolve(root, '.sync-meta.json'), '{"revision":2}\n')
    assert.equal((await inventory(roots)).files.includes('a/next.log'), true)
    assert.equal(refreshed.coverage, 'complete')
    assert.equal(Number.isFinite(first.elapsed_ms), true)
    assert.equal(Number.isFinite(refreshed.elapsed_ms), true)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('VDI-only ticket sees a completed manual addition after cache expiry', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'vdi-inventory-expiry-'))
  const originalNow = Date.now
  let now = originalNow()
  Date.now = () => now
  try {
    await mkdir(resolve(root, 'vdi', 'VDC日志'), { recursive: true })
    await writeFile(resolve(root, 'vdi', 'VDC日志', 'first.log'), 'first\n')
    const roots = { root: await realpath(root) }
    assert.deepEqual((await inventory(roots)).files, ['vdi/VDC日志/first.log'])
    await writeFile(resolve(root, 'vdi', 'VDC日志', 'second.log'), 'second\n')
    await mkdir(resolve(root, 'vdi', '.batches', 'batch-1'), { recursive: true })
    await writeFile(resolve(root, 'vdi', '.batches', 'batch-1', 'first.log'), 'first\n')
    assert.deepEqual((await inventory(roots)).files, ['vdi/VDC日志/first.log'])
    now += 16_000
    assert.deepEqual((await inventory(roots)).files, ['vdi/VDC日志/first.log', 'vdi/VDC日志/second.log'])
  } finally {
    Date.now = originalNow
    await rm(root, { recursive: true, force: true })
  }
})

test('bound HCI reading renews one authenticated cleanup lease', async () => {
  const workspace = await mkdtemp(resolve(tmpdir(), 'hci-analysis-lease-'))
  const root = resolve(workspace, 'Q2026010100001')
  const previousUrl = process.env.DSH_TICKET_SYNC_LEASE_URL
  const previousToken = process.env.DSH_TICKET_SYNC_LEASE_TOKEN
  const previousFetch = globalThis.fetch
  const calls = []
  try {
    await mkdir(resolve(root, 'hci'), { recursive: true })
    process.env.DSH_TICKET_SYNC_LEASE_URL = 'http://ticket-sync:18080'
    process.env.DSH_TICKET_SYNC_LEASE_TOKEN = 'local-test-token'
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options })
      return { ok: true, status: 200 }
    }
    const agent = { id: 'session-one', session: { header: {} } }
    const config = { allowFallbackSupportRoot: true, fallbackSupportRoot: root }
    await resolveEvidenceRoots(agent, config)
    await resolveEvidenceRoots(agent, config)
    assert.equal(calls.length, 1)
    assert.match(calls[0].url, /\/materials\/Q2026010100001\/analysis-lease$/u)
    assert.equal(calls[0].options.headers['x-ticket-lease-token'], 'local-test-token')
  } finally {
    globalThis.fetch = previousFetch
    if (previousUrl === undefined) delete process.env.DSH_TICKET_SYNC_LEASE_URL
    else process.env.DSH_TICKET_SYNC_LEASE_URL = previousUrl
    if (previousToken === undefined) delete process.env.DSH_TICKET_SYNC_LEASE_TOKEN
    else process.env.DSH_TICKET_SYNC_LEASE_TOKEN = previousToken
    await rm(workspace, { recursive: true, force: true })
  }
})

test('directory pruning and same-file search continuation preserve every match', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-search-cursor-'))
  try {
    await mkdir(resolve(root, 'node-a'))
    await mkdir(resolve(root, 'node-b'))
    await writeFile(resolve(root, 'node-a/a.log'), 'needle 中文\nneedle two\nneedle three\n')
    await writeFile(resolve(root, 'node-b/a.log'), 'needle outside query scope\n')
    const roots = { root: await realpath(root) }
    const results = []
    let args = { directory: 'node-a', query: 'needle', limit: 1 }
    for (let page = 0; page < 4; page += 1) {
      const current = await search(roots, args)
      results.push(...current.matches)
      if (current.search_complete) break
      args = { ...args, after_path: current.next_after_path, after_byte: current.next_after_byte, after_line: current.next_after_line }
    }
    assert.deepEqual(results.map(item => [item.path, item.line]), [['node-a/a.log', 1], ['node-a/a.log', 2], ['node-a/a.log', 3]])
    assert.deepEqual((await inventory(roots, { directory: 'node-b' })).files, ['node-b/a.log'])
    await assert.rejects(inventory(roots, { directory: '../' }), /relative path/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('inventory traversal can resume past an entry limit without losing sibling subtrees', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-inventory-limit-'))
  try {
    for (const path of ['a.log', 'a/z.log', 'a/z/1.log', 'b.log', 'c/1.log', 'c/2.log', 'd.log']) {
      await mkdir(resolve(root, path, '..'), { recursive: true })
      await writeFile(resolve(root, path), 'needle\n')
    }
    const roots = { root: await realpath(root) }
    const files = []
    let after
    for (let page = 0; page < 10; page += 1) {
      const current = await inventory(roots, { entry_limit: 3, after_path: after })
      files.push(...current.files)
      if (current.inventory_complete) break
      assert.notEqual(current.next_after_path, after)
      after = current.next_after_path
    }
    assert.deepEqual(files, ['a.log', 'a/z.log', 'a/z/1.log', 'b.log', 'c/1.log', 'c/2.log', 'd.log'])
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('streaming search and read support a source beyond the former 64 MiB ceiling', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-large-source-'))
  try {
    // 1027 字节一行，保证 64 KiB 块边界会切进 UTF-8 字符。
    const text = '中'.repeat(342) + '\n'
    await writeFile(resolve(root, 'large.log'), text.repeat(65537) + 'node-a needle\n')
    const roots = { root: await realpath(root) }
    const firstLine = await read(roots, { path: 'large.log', start_line: 1, line_count: 1 })
    assert.equal(firstLine.lines[0].text, text.trimEnd())
    const first = await search(roots, { query: 'needle' })
    assert.equal(first.coverage, 'partial_byte_budget')
    const second = await search(roots, { query: 'needle', after_path: first.next_after_path, after_byte: first.next_after_byte, after_line: first.next_after_line })
    assert.equal(second.matches[0].line, 65538)
    assert.equal(second.search_complete, true)
    const excerpt = await read(roots, { path: 'large.log', start_line: 65538, line_count: 1 })
    assert.equal(excerpt.lines[0].text, 'node-a needle')
    assert.ok(excerpt.source_fingerprint)
    assert.equal(excerpt.source_sha256, undefined)
  } finally { await rm(root, { recursive: true, force: true }) }
})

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

test('fast inventory still rejects unauthorized symlinks and read rechecks targets', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-inventory-links-'))
  try {
    const support = resolve(root, 'support')
    const rules = resolve(root, 'rules')
    await mkdir(support)
    await mkdir(rules)
    await writeFile(resolve(rules, 'rule.txt'), 'approved rule\n')
    await writeFile(resolve(root, 'outside.txt'), 'outside\n')
    await symlink(resolve(rules, 'rule.txt'), resolve(support, 'allowed.txt'))
    await symlink(resolve(root, 'outside.txt'), resolve(support, 'denied.txt'))
    const roots = { root: await realpath(support), sourceRoot: await realpath(rules) }
    const listed = await inventory(roots)
    assert.deepEqual(listed.files, ['allowed.txt'])
    assert.equal(listed.skipped_count, 1)
    assert.equal((await read(roots, { path: 'allowed.txt' })).lines[0].text, 'approved rule')
    await assert.rejects(read(roots, { path: 'denied.txt' }), /outside/)
    await rm(resolve(support, 'allowed.txt'))
    await symlink(resolve(root, 'outside.txt'), resolve(support, 'allowed.txt'))
    await assert.rejects(read(roots, { path: 'allowed.txt' }), /outside/)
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

test('rule tools read only the materialized knowledge tree without producing E evidence', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-rules-'))
  try {
    const source = resolve(root, 'workspace/Q1')
    const materialized = resolve(root, 'analysis/Q1-v130')
    await mkdir(source, { recursive: true })
    await mkdir(resolve(materialized, 'knowledge/logs'), { recursive: true })
    await writeFile(resolve(materialized, 'knowledge/logs/IMPORT_RESTORE.md'), '# 导入还原\n只读方法\n')
    const agent = { id: 'web-session', session: { header: {} }, ctx: { get: name => name === 'sessionOps' ? {
      sessionTask: id => id === 'web-session' ? { directory: source, materializedPath: materialized } : undefined,
    } : undefined } }
    const roots = await resolveRuleRoots(agent)
    assert.equal(roots.root, await realpath(resolve(materialized, 'knowledge')))
    const registered = definitions().filter(item => item.name.includes('rule_'))
    const listed = await registered.find(item => item.name.endsWith('rule_inventory')).execute({ pattern: 'logs/*.md' }, { agent })
    assert.deepEqual(listed.files, ['logs/IMPORT_RESTORE.md'])
    const result = await registered.find(item => item.name.endsWith('rule_read')).execute({ path: 'logs/IMPORT_RESTORE.md' }, { agent })
    assert.equal(result.lines[0].text, '# 导入还原')
    assert.equal('citation_id' in result, false)
    // 会话提示词把文件标注为 knowledge/...，agent 常把该前缀带进入参；
    // 工具以 knowledge/ 为根，必须容忍重复的 knowledge/ 前缀而不是拼成 knowledge/knowledge/。
    const listedWithPrefix = await registered.find(item => item.name.endsWith('rule_inventory')).execute({ pattern: 'knowledge/logs/*.md' }, { agent })
    assert.deepEqual(listedWithPrefix.files, ['logs/IMPORT_RESTORE.md'])
    const resultWithPrefix = await registered.find(item => item.name.endsWith('rule_read')).execute({ path: 'knowledge/logs/IMPORT_RESTORE.md' }, { agent })
    assert.equal(resultWithPrefix.lines[0].text, '# 导入还原')
    assert.equal(resultWithPrefix.rule_path, 'logs/IMPORT_RESTORE.md')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('rule asset tools read only materialized assets without producing E evidence', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-assets-'))
  try {
    const source = resolve(root, 'workspace/Q1')
    const materialized = resolve(root, 'analysis/Q1-v133')
    await mkdir(source, { recursive: true })
    await mkdir(resolve(materialized, 'knowledge'), { recursive: true })
    await mkdir(resolve(materialized, 'assets'), { recursive: true })
    await writeFile(resolve(materialized, 'assets/diskchecker.py'), '#!/usr/bin/env python\nREPAIR_THRESHOLD = 200\n')
    await writeFile(resolve(materialized, 'assets/get_log_info.py'), '#!/usr/bin/env python\nLOG_ROOT = "/sf/log"\n')
    await writeFile(resolve(materialized, 'AGENTS.md'), '规则正文\n')
    await symlink(resolve(materialized, 'AGENTS.md'), resolve(materialized, 'assets/escaped.py'))
    const agent = { id: 'web-session', session: { header: {} }, ctx: { get: name => name === 'sessionOps' ? {
      sessionTask: id => id === 'web-session' ? { directory: source, materializedPath: materialized } : undefined,
    } : undefined } }
    const roots = await resolveAssetRoots(agent)
    assert.equal(roots.root, await realpath(resolve(materialized, 'assets')))
    const registered = definitions().filter(item => item.name.includes('rule_asset_'))
    const listed = await registered.find(item => item.name.endsWith('rule_asset_inventory')).execute({ pattern: 'assets/*.py' }, { agent })
    assert.deepEqual(listed.files, ['assets/diskchecker.py', 'assets/get_log_info.py'])
    const result = await registered.find(item => item.name.endsWith('rule_asset_read')).execute({ path: 'assets/diskchecker.py' }, { agent })
    assert.equal(result.lines[1].text, 'REPAIR_THRESHOLD = 200')
    assert.equal(result.asset_path, 'assets/diskchecker.py')
    assert.equal('citation_id' in result, false)
    await assert.rejects(
      registered.find(item => item.name.endsWith('rule_asset_read')).execute({ path: '../AGENTS.md' }, { agent }),
      /relative path/,
    )
    await assert.rejects(
      registered.find(item => item.name.endsWith('rule_asset_read')).execute({ path: 'escaped.py' }, { agent }),
      /outside/,
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('archive tools inventory, search, and read zstd members without extraction', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-archive-'))
  try {
    const source = resolve(root, 'Q1')
    await mkdir(source)
    const archive = zstdCompressSync(tar([
      ['20/sfvt_vmware-backup-real.log', 'first\nSSL: Unknown SSL Error\nThe server refused connection [14009]\n'],
      ['20/other.log', 'healthy\n'],
    ]))
    await writeFile(resolve(source, '20.tar.zst'), archive)
    const roots = { root: await realpath(source), sourceRoot: undefined }
    const listed = await archiveInventory(roots, { path: '20.tar.zst', member_pattern: '*vmware*' })
    assert.deepEqual(listed.members.map(item => item.path), ['20/sfvt_vmware-backup-real.log'])
    const found = await archiveSearch(roots, { path: '20.tar.zst', member_pattern: '*vmware*', queries: ['SSL:', '14009'], match_mode: 'any' })
    assert.equal(found.search_complete, true)
    assert.equal(found.matches.length, 2)
    const result = await archiveRead(roots, { path: '20.tar.zst', member: '20/sfvt_vmware-backup-real.log' })
    assert.match(result.citation_id, /^E:/)
    assert.equal(result.lines[1].text, 'SSL: Unknown SSL Error')
    assert.equal(result.path, '20.tar.zst!20/sfvt_vmware-backup-real.log')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('SQLite tools expose schema and bounded read-only query evidence', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-weknora-sqlite-'))
  try {
    const path = resolve(root, 'log_new.db')
    const db = new DatabaseSync(path)
    db.exec('CREATE TABLE log (id INTEGER PRIMARY KEY, description TEXT); INSERT INTO log VALUES (1, \'refused\'), (2, \'ok\')')
    db.close()
    const roots = { root: await realpath(root), sourceRoot: undefined }
    const schema = await sqliteSchema(roots, { path: 'log_new.db' })
    assert.equal(schema.objects[0].name, 'log')
    const result = await sqliteQuery(roots, { path: 'log_new.db', sql: 'SELECT id, description FROM log ORDER BY id', limit: 1 })
    assert.equal(result.rows[0].description, 'refused')
    assert.equal(result.truncated, true)
    assert.match(result.citation_id, /^E:/)
    await assert.rejects(sqliteQuery(roots, { path: 'log_new.db', sql: 'DELETE FROM log' }), /read-only/)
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

test('streamed long lines preserve column pages, cross-chunk queries and CRLF byte cursors', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-memory-lines-'))
  try {
    const text = 'x'.repeat(65534) + '中文needle' + 'y'.repeat(1024 * 1024) + '\r\nnext needle\r\n'
    await writeFile(resolve(root, 'long.log'), text)
    const roots = { root: await realpath(root) }
    const first = await search(roots, { query: '中文needle', limit: 1 })
    assert.equal(first.matches[0].line, 1)
    assert.equal(first.matches[0].text.length, 1200)
    const second = await search(roots, { query: 'needle', after_path: first.next_after_path, after_byte: first.next_after_byte, after_line: first.next_after_line })
    assert.equal(second.matches[0].line, 2)
    assert.equal(second.matches[0].text, 'next needle')
    const readBack = await read(roots, { path: 'long.log', start_line: 1, line_count: 1, column_start: 65534, max_chars: 8 })
    assert.equal(readBack.lines[0].text, '中文needle')
    assert.equal(readBack.total_lines, 2)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('column pagination does not replace a split UTF-16 surrogate pair', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-utf16-page-'))
  try {
    await writeFile(resolve(root, 'unicode.log'), '😀tail\n')
    const roots = { root: await realpath(root) }
    const first = await read(roots, { path: 'unicode.log', max_chars: 1 })
    const second = await read(roots, { path: 'unicode.log', column_start: 1, max_chars: 1 })
    assert.equal(first.lines[0].text + second.lines[0].text, '😀')
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('MY remote session resolves virtual mount root and executes inventory/search/read/archive/sqlite via remote python', async () => {
  const remoteRoot = await mkdtemp(resolve(tmpdir(), 'hci-my-remote-'))
  const szWorkspace = await mkdtemp(resolve(tmpdir(), 'hci-sz-ws-'))
  const prevEnv = {
    DSH_MY_REMOTE_ENABLED: process.env.DSH_MY_REMOTE_ENABLED,
    DSH_MY_MOUNT_ROOT: process.env.DSH_MY_MOUNT_ROOT,
    DSH_MY_REMOTE_TICKETS_ROOT: process.env.DSH_MY_REMOTE_TICKETS_ROOT,
  }
  const hasPython3 = spawnSync('python3', ['--version'], { stdio: 'ignore' }).status === 0
  const mockExecutor = (_roots, payload) => {
    if (payload.op === 'inventory') {
      return Promise.resolve({
        ok: true,
        data: {
          files: ['bundle.tar', 'events.db', 'sp_10.10.21.102/ha.log'],
          skipped: [],
          complete: true,
          entriesVisited: 4,
          nextInventoryPath: null,
          generation: 'mock-gen',
        },
      })
    }
    if (payload.op === 'search') {
      return Promise.resolve({
        ok: true,
        data: {
          queries: payload.queries,
          match_mode: payload.match_mode,
          pattern: payload.pattern,
          matches: [{ path: 'sp_10.10.21.102/ha.log', line: 1, text: '2026-12-13 17:25:01 ERROR ha_agent failed for nxvms-n1-a', matched_queries: payload.queries, excerpt_truncated: false, needs_read: true }],
          coverage: 'complete',
          search_complete: true,
          next_after_path: null,
          next_after_byte: 0,
          next_after_line: 0,
          directory: payload.directory,
          files_scanned: 1,
          candidate_files: 1,
          entries_visited: 4,
          bytes_scanned: 100,
          elapsed_ms: 1,
          skipped_count: 0,
          skipped: [],
          skipped_truncated: false,
        },
      })
    }
    if (payload.op === 'read') {
      return Promise.resolve({
        ok: true,
        data: {
          path: payload.path,
          source_sha256: 'a'.repeat(64),
          start_line: 1,
          end_line: 1,
          total_lines: 2,
          lines: [{ line: 1, text: '2026-12-13 17:25:01 ERROR ha_agent failed for nxvms-n1-a' }],
          file_mtime_ms: 1000,
          mtime_is_event_time: false,
          truncated: false,
          next_line: null,
        },
      })
    }
    if (payload.op === 'archive_inventory') {
      return Promise.resolve({ ok: true, data: { archive_path: payload.path, member_pattern: '*', members: [{ path: 'inner/test.log', size: 22 }], matched_count: 1, archive_complete: true, stop_reason: null, entries_visited: 1, bytes_streamed: 0, elapsed_ms: 1, next_offset: null } })
    }
    if (payload.op === 'archive_search') {
      return Promise.resolve({ ok: true, data: { archive_path: payload.path, queries: payload.queries, match_mode: 'any', member_pattern: '*', matches: [{ member_path: 'inner/test.log', line: 2, text: 'tar-needle', matched_queries: payload.queries, excerpt_truncated: false, needs_read: true }], coverage: 'complete', search_complete: true, entries_visited: 1, bytes_streamed: 0, elapsed_ms: 1 } })
    }
    if (payload.op === 'archive_read') {
      return Promise.resolve({ ok: true, data: { archive_path: payload.path, member_path: payload.member, path: `${payload.path}!${payload.member}`, identity: 'b'.repeat(64), start_line: 1, end_line: 2, total_lines: 2, lines: [{ line: 1, text: 'tar-line-1' }, { line: 2, text: 'tar-needle' }], archive_complete: true, stop_reason: null, elapsed_ms: 1, truncated: false, next_line: null } })
    }
    if (payload.op === 'sqlite_schema') {
      return Promise.resolve({ ok: true, data: { path: payload.path, objects: [{ name: 'events', type: 'table', sql: 'CREATE TABLE events...' }] } })
    }
    if (payload.op === 'sqlite_query') {
      return Promise.resolve({ ok: true, data: { path: payload.path, sql: payload.sql, params: [], rows: [{ id: 1, msg: 'ha-fail' }], lines: [{ line: 1, text: '{"id":1,"msg":"ha-fail"}' }], identity: 'c'.repeat(64), row_count: 1, truncated: false } })
    }
    return Promise.resolve({ ok: false, error: `unexpected op: ${payload.op}` })
  }
  const localPythonExecutor = (_roots, payload) => {
    if (!hasPython3) return mockExecutor(_roots, payload)
    return new Promise((resolvePromise, rejectPromise) => {
      const child = spawn('python3', ['-c', REMOTE_PYTHON_SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'] })
      const out = []
      const err = []
      child.stdout.on('data', c => out.push(c))
      child.stderr.on('data', c => err.push(c))
      child.on('error', rejectPromise)
      child.on('close', code => {
        if (code !== 0) return rejectPromise(new Error(Buffer.concat(err).toString('utf8')))
        resolvePromise(JSON.parse(Buffer.concat(out).toString('utf8')))
      })
      child.stdin.write(JSON.stringify(payload))
      child.stdin.end()
    })
  }

  try {
    await mkdir(resolve(remoteRoot, 'Q2026113000136/sp_10.10.21.102'), { recursive: true })
    await writeFile(resolve(remoteRoot, 'Q2026113000136/sp_10.10.21.102/ha.log'), '2026-12-13 17:25:01 ERROR ha_agent failed for nxvms-n1-a\n2026-12-13 17:25:02 INFO retry\n')
    await writeFile(resolve(remoteRoot, 'Q2026113000136/bundle.tar'), tar([['inner/test.log', 'tar-line-1\ntar-needle\n']]))
    const db = new DatabaseSync(resolve(remoteRoot, 'Q2026113000136/events.db'))
    db.exec("CREATE TABLE events (id INTEGER PRIMARY KEY, msg TEXT); INSERT INTO events (msg) VALUES ('ha-fail');")
    db.close()

    process.env.DSH_MY_REMOTE_ENABLED = 'true'
    process.env.DSH_MY_MOUNT_ROOT = '/home/dsh/remote-mounts/my/tickets'
    process.env.DSH_MY_REMOTE_TICKETS_ROOT = await realpath(remoteRoot)
    resetRemoteEvidenceStateForTest()

    const agent = {
      id: 'wecom-v2-group-test',
      session: {
        header: {
          cwd: '/home/dsh/remote-mounts/my/tickets/Q2026113000136',
          wecomTaskDirectory: 'Q2026113000136',
          wecomTaskRegion: 'my',
        },
      },
    }
    const roots = await resolveEvidenceRoots(agent, {
      workspaceRoot: szWorkspace,
      remoteExecutor: localPythonExecutor,
    })
    assert.equal(roots.isRemote, true)
    assert.equal(roots.root, '/home/dsh/remote-mounts/my/tickets/Q2026113000136')
    assert.equal(roots.remoteRoot, resolve(process.env.DSH_MY_REMOTE_TICKETS_ROOT, 'Q2026113000136'))

    const inv = await inventory(roots, {})
    assert.deepEqual(inv.files, ['bundle.tar', 'events.db', 'sp_10.10.21.102/ha.log'])

    const hit = await search(roots, { query: 'nxvms-n1-a' })
    assert.equal(hit.matches.length, 1)
    assert.equal(hit.matches[0].path, 'sp_10.10.21.102/ha.log')
    assert.equal(hit.matches[0].line, 1)

    const doc = await read(roots, { path: 'sp_10.10.21.102/ha.log', start_line: 1, line_count: 10 })
    assert.match(doc.citation_id, /^E:/)
    assert.equal(doc.lines[0].text, '2026-12-13 17:25:01 ERROR ha_agent failed for nxvms-n1-a')

    const archInv = await archiveInventory(roots, { path: 'bundle.tar' })
    assert.equal(archInv.members[0].path, 'inner/test.log')
    const archSearch = await archiveSearch(roots, { path: 'bundle.tar', query: 'tar-needle' })
    assert.equal(archSearch.matches[0].line, 2)
    const archRead = await archiveRead(roots, { path: 'bundle.tar', member: 'inner/test.log', start_line: 1, line_count: 5 })
    assert.match(archRead.citation_id, /^E:/)
    assert.equal(archRead.lines[1].text, 'tar-needle')

    const schema = await sqliteSchema(roots, { path: 'events.db' })
    assert.equal(schema.objects[0].name, 'events')
    const queryRes = await sqliteQuery(roots, { path: 'events.db', sql: 'SELECT id, msg FROM events' })
    assert.equal(queryRes.rows[0].msg, 'ha-fail')
    assert.match(queryRes.citation_id, /^E:/)

    // 深圳本地会话必须依然严格校验 workspaceRoot，不走远程分支
    const szAgent = { session: { header: { wecomTaskDirectory: 'missing-sz' } } }
    await assert.rejects(resolveEvidenceRoots(szAgent, { workspaceRoot: szWorkspace }), /does not exist/)
  } finally {
    resetRemoteEvidenceStateForTest()
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    await rm(remoteRoot, { recursive: true, force: true })
    await rm(szWorkspace, { recursive: true, force: true })
  }
})

test('MY remote SSH transport error opens 60s circuit breaker', async () => {
  const prevEnabled = process.env.DSH_MY_REMOTE_ENABLED
  process.env.DSH_MY_REMOTE_ENABLED = 'true'
  resetRemoteEvidenceStateForTest()
  let calls = 0
  try {
    const roots = await resolveEvidenceRoots({
      session: { header: { wecomTaskDirectory: 'Q2026113000136', wecomTaskRegion: 'my' } },
    }, {
      remoteExecutor: async () => {
        calls += 1
        throw new Error('Remote SSH exited with code 255: Connection refused')
      },
    })
    await assert.rejects(inventory(roots, {}), /Connection refused/)
    await assert.rejects(inventory(roots, {}), /circuit breaker open/)
    assert.equal(calls, 1)
  } finally {
    resetRemoteEvidenceStateForTest()
    if (prevEnabled === undefined) delete process.env.DSH_MY_REMOTE_ENABLED
    else process.env.DSH_MY_REMOTE_ENABLED = prevEnabled
  }
})

test('buildRemoteSshArgs encodes python script as single-line base64 safe for remote shell', () => {
  const args = buildRemoteSshArgs({ sshConfig: '/tmp/dsh-ssh/config', sshAlias: 'my-acli' })
  const remoteCmd = args.at(-1)
  assert.equal(remoteCmd.includes('\n'), false)
  assert.match(remoteCmd, /^python3 -c 'import base64;exec\(base64\.b64decode\("[A-Za-z0-9+/=]+"\)+\)'$/)
})
