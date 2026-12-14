import assert from 'node:assert/strict'
import test from 'node:test'
import { chmod, copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { dumpAnalyze, packetAnalyze, vdiCheck } from '../integration/specialized-tools.mjs'
import { bundleMap, collectorManifest, describePath } from '../integration/bundle-map.mjs'

const offlineRoot = resolve(import.meta.dirname, '../../../offline-tools')
const localToolsAvailable = existsSync(resolve(offlineRoot, 'windump-linux/windump'))

test('combined bundle paths identify guest and host capture sources', () => {
  const guest = describePath('vdi/虚拟机OS日志/windows_123_10.0.0.3-user-pc/System.evtx')
  assert.equal(guest.vmid, '123')
  assert.equal(guest.ip, '10.0.0.3')
  const vlink = describePath('hci/sp_10.0.3.4/net-packet-123-eth2_20261210-20261211.pcap')
  const physical = describePath('hci/sp_10.0.3.4/net-packet-eth2_20261210-20261211.pcap')
  assert.equal(vlink.component, 'vm_vlink_capture')
  assert.equal(vlink.vmid, '123')
  assert.equal(physical.component, 'host_interface_capture')
  assert.equal(physical.iface, 'eth2')
  const extracted = describePath('sp_10.0.3.4/sf/log/12/kernel.log')
  assert.equal(extracted.component, 'host')
  assert.equal(extracted.layout, 'ticket_sync')
  assert.equal(describePath('log_list.json').component, 'collection_metadata')
  assert.equal(describePath('cfgmaster_ini').product, 'hci')
})

test('combined bundle map reports empty files across pages', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'dsh-combined-bundle-'))
  try {
    for (const path of ['sp_1/a.log', 'log_list.json', 'hci/sp_1/b.log', 'vdi/VDC日志/vdc_1/c.log']) {
      const target = resolve(root, path)
      await mkdir(resolve(target, '..'), { recursive: true })
      await writeFile(target, '')
    }
    const roots = { root: await realpath(root) }
    const first = await bundleMap(roots, { limit: 2 })
    const second = await bundleMap(roots, { limit: 2, offset: first.next_offset })
    assert.equal(first.files.length + second.files.length, 4)
    assert.ok([...first.files, ...second.files].every(file => file.content_status === 'empty'))
    assert.ok([...first.files, ...second.files].some(file => file.layout === 'ticket_sync'))
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('collector manifest summarizes mixed metadata and per-node action coverage', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'dsh-collector-manifest-'))
  try {
    await writeFile(resolve(root, 'log_list.json'), JSON.stringify({
      total_time: 7,
      '10.0.0.1': {
        copy: {
          '/sf/log/12': { exists: 1, count: 3 },
          '/sf/data/local/private/pcap': { exists: 0, count: 0 },
        },
        command: { one: { code: 0 } },
        script: { two: { code: 2 } },
      },
    }))
    const result = await collectorManifest({ root: await realpath(root) })
    assert.equal(result.node_count, 1)
    assert.equal(result.nodes[0].copy_present, 1)
    assert.equal(result.nodes[0].copy_missing, 1)
    assert.equal(result.nodes[0].script_failures, 1)
    assert.equal(result.citation_id, undefined)
    await mkdir(resolve(root, 'hci', '.collection-batches', '1000000000-100'), { recursive: true })
    await writeFile(resolve(root, 'hci', '.collection-batches', '1000000000-100', 'log_list.json'), JSON.stringify({
      '10.0.0.2': { copy: {}, command: {}, script: {} },
    }))
    const historical = await collectorManifest({ root: await realpath(root) }, {
      path: 'hci/.collection-batches/1000000000-100/log_list.json',
    })
    assert.equal(historical.node_count, 1)
    await assert.rejects(collectorManifest({ root }, { path: '../log_list.json' }), /collection manifest/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('packet evidence stays bound to a readable source and a bounded frame', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'dsh-packet-tool-'))
  try {
    await writeFile(resolve(root, 'capture.pcap'), Buffer.from('d4c3b2a1', 'hex'))
    const reader = resolve(root, 'reader.sh')
    const counter = resolve(root, 'counter.sh')
    await writeFile(reader, '#!/bin/sh\nprintf "7\\t1712345678.000\\t74\\t10.0.0.1\\t10.0.0.2\\t\\t\\t1234\\t443\\t\\t\\t0x0018\\t\\t\\t\\tTCP\\n"\n')
    await writeFile(counter, '#!/bin/sh\nprintf "capture.pcap\\t1\\n"\n')
    await chmod(reader, 0o755)
    await chmod(counter, 0o755)
    const roots = { root: await realpath(root) }
    const options = { tsharkPath: reader, capinfosPath: counter }
    const first = await packetAnalyze(roots, { path: 'capture.pcap', ip: '10.0.0.1' }, options)
    const repeated = await packetAnalyze(roots, { path: 'capture.pcap', ip: '10.0.0.1' }, options)
    assert.equal(first.status, 'complete')
    assert.equal(first.citation_id, repeated.citation_id)
    assert.match(first.lines[0].text, /frame=7.*src=10\.0\.0\.1:1234/)
    await assert.rejects(packetAnalyze(roots, { path: '../capture.pcap' }, options), /relative path/)
    await assert.rejects(packetAnalyze(roots, { path: 'capture.pcap', ip: 'not-an-ip' }, options), /IP address/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('bundled dump parser returns a stable header citation with source coverage', { skip: !localToolsAvailable }, async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'dsh-dump-tool-'))
  try {
    await copyFile(resolve(import.meta.dirname, 'fixtures/user-minidump.dmp'), resolve(root, 'user.dmp'))
    const roots = { root: await realpath(root) }
    const config = { pythonPath: 'python3', windumpRoot: resolve(offlineRoot, 'windump-linux') }
    const first = await dumpAnalyze(roots, { path: 'user.dmp', header_only: true }, config)
    const repeated = await dumpAnalyze(roots, { path: 'user.dmp', header_only: true }, config)
    assert.equal(first.status, 'metadata_only')
    assert.equal(first.citation_id, repeated.citation_id)
    assert.ok(first.lines.some(line => line.text.includes('user-minidump')))
    await copyFile(resolve(root, 'user.dmp'), resolve(root, 'user.hdmp'))
    const alternate = await dumpAnalyze(roots, { path: 'user.hdmp', header_only: true }, config)
    assert.equal(alternate.status, 'metadata_only')
    await assert.rejects(dumpAnalyze(roots, { path: 'missing.dmp' }, config))
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('VDI skill check returns navigational candidates without an E citation', { skip: !localToolsAvailable }, async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'dsh-vdi-skill-'))
  try {
    await writeFile(resolve(root, 'vdc.log'), '2026-10-24 10:00:00 vdc auth_server: 认证服务器未启用，skip authentication\n')
    const result = await vdiCheck({ root: await realpath(root) }, {
      path: 'vdc.log', skill: 'vdc-addomain-analyzer', terminal: 'vdc',
    }, { pythonPath: 'python3', vdiRoot: resolve(offlineRoot, 'vdi') })
    assert.equal(result.status, 'candidate_only')
    assert.equal(result.results[0].cause_id, '01')
    assert.equal(result.citation_id, undefined)
  } finally { await rm(root, { recursive: true, force: true }) }
})
