import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { chmod, copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { dumpAnalyze, etlAnalyze, evtxAnalyze, packetAnalyze, procmonAnalyze } from '../integration/specialized-tools.mjs'
import { bundleMap, collectorManifest, describePath } from '../integration/bundle-map.mjs'

const offlineRoot = resolve(import.meta.dirname, '../../../offline-tools')
const localToolsAvailable = existsSync(resolve(offlineRoot, 'windump-linux/windump'))
const windowsToolsRoot = resolve(offlineRoot, 'windows-log-tools')
const windowsToolsExtraPaths = [
  'python_evtx-0.8.0-py3-none-any.whl',
  'hexdump-3.3-py3-none-any.whl',
  'etl_parser-1.0.1-py3-none-any.whl',
  'construct-2.10.70-py3-none-any.whl',
].map(name => resolve(windowsToolsRoot, 'vendor', name))
const python3Available = spawnSync('python3', ['--version'], { stdio: 'ignore' }).status === 0
const windowsConfig = {
  windowsToolsRoot,
  windowsToolsPythonPath: 'python3',
  windowsToolsExtraPaths,
}

const PROCMON_XML = String.raw`<?xml version="1.0" encoding="utf-8"?>
<procmon>
  <processlist>
    <process><ProcessIndex>0</ProcessIndex><ProcessId>100</ProcessId><ParentProcessId>1</ParentProcessId>
      <ProcessName>vdiagent.exe</ProcessName><ImagePath>C:\Program Files\Sangfor\vdiagent.exe</ImagePath>
      <CompanyName>Sangfor</CompanyName><Version>1.2.3</Version><StartTime>133000000000000000</StartTime>
    </process>
  </processlist>
  <eventlist>
    <event><Time_of_Day>下午 10:30:45.1234567</Time_of_Day><ProcessIndex>0</ProcessIndex><PID>100</PID>
      <Process_Name>vdiagent.exe</Process_Name><Operation>CreateFile</Operation>
      <Path>C:\Windows\System32\missing.dll</Path><Result>NAME NOT FOUND</Result>
      <Detail>Desired Access: Read</Detail><Stack><frame>ntdll.dll!LdrLoadDll</frame></Stack></event>
    <event><Time_of_Day>下午 10:30:46.0000000</Time_of_Day><ProcessIndex>0</ProcessIndex><PID>100</PID>
      <Process_Name>vdiagent.exe</Process_Name><Operation>RegOpenKey</Operation>
      <Path>HKLM\SOFTWARE\Sangfor</Path><Result>SUCCESS</Result></event>
  </eventlist>
</procmon>`

test('combined bundle paths identify guest and host capture sources', () => {
  const guest = describePath('vdi/虚拟机OS日志/windows_123_10.0.0.3-user-pc/Windows-Logs/System.evtx')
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

test('VDI endpoint mapping preserves the documented component and instance paths', () => {
  const paths = [
    ['客户端日志/debian-client_10.0.0.2-user-pc_7AVDEMO/var/log/messages', 'debian_client', '10.0.0.2'],
    ['客户端日志/windows_10.0.0.3-user-with-hyphen_8PCDEMO/clientbefore556/ecagentlog/ecagent.log', 'windows_client', '10.0.0.3'],
    ['客户端日志/linux_10.0.0.3-user-pc_9LXDEMO/client_log/connect.log', 'linux_client', '10.0.0.3'],
    ['客户端日志/android-client_10.0.0.3-user-pc_7AVDEMO/logcat-TCAgent.txt', 'android_thin_client', '10.0.0.3'],
    ['客户端日志/aphone_10.0.0.3-user-pc_PHDEMO/sdcard/sangfor/client.log', 'android_phone_client', '10.0.0.3'],
    ['客户端日志/mac_10.0.0.3-user-pc_9MCDEMO/RVLSession_101/connect.log', 'mac_client', '10.0.0.3'],
    ['客户端日志/iphone_10.0.0.3-user-pc_IOSDEMO/group.adesk/Documents/client.log', 'iphone_client', '10.0.0.3'],
    ['客户端日志/tci-client_10.0.0.3-user-pc_7TCIDEMO/2026-03-22_20.05.56/log/tci.log', 'tci_client', '10.0.0.3'],
    ['虚拟机OS日志/windows_10.0.0.3-user-pc/Windows-Logs/System.evtx', 'windows_guest', '10.0.0.3'],
    ['PC纳管服务器日志/pc_10.0.0.4-user-pc/rcserver.log', 'managed_pc', '10.0.0.4'],
    ['SBC服务器日志/sbc_10.0.0.5-user-pc/app.log', 'sbc', '10.0.0.5'],
    ['VDC日志/vdc_10.0.0.6/sf/log/vmmgrd/vmmgrd.log', 'vdc', '10.0.0.6'],
    ['IOM日志/iom_10.0.0.7/periodic/iom/iom_web_info.log', 'iom', '10.0.0.7'],
    ['aspace日志/aspace_10.0.0.8/sf/log/syslog.txt', 'aspace', '10.0.0.8'],
  ]
  for (const [path, endpoint, ip] of paths) {
    const descriptor = describePath(`vdi/${path}`)
    assert.equal(descriptor.endpoint, endpoint, path)
    assert.equal(descriptor.ip, ip)
    assert.equal(descriptor.vmid, undefined)
    assert.equal(descriptor.path, `vdi/${path}`)
    assert.equal(descriptor.instance_directory, path.split('/')[1])
  }
  assert.equal(describePath('vdi/Other日志/AD/server.log').component, 'Other日志')
  const historicalPc = 'vdi/PC纳管服务器/pc_10.0.0.4-user-pc/rcserver.log'
  assert.equal(describePath(historicalPc).component, 'PC纳管服务器日志')
  assert.equal(describePath(historicalPc).path, historicalPc)
  assert.equal(describePath('vdi/Other/AD/server.log').component, 'Other日志')
  const guest = describePath('vdi/虚拟机OS日志/linux_123_10.0.0.9-user-pc/agent_log/agent.log')
  assert.equal(guest.vmid, '123')
  assert.equal(guest.os, 'linux')
  assert.equal(describePath('vdi/虚拟机OS日志/linux_<VMID>_10.0.0.9-user-pc/agent_log/agent.log').vmid, undefined)
  assert.equal(describePath('vdi/客户端日志/windows_export.log').endpoint, undefined)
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

test('bundle map distinguishes EVTX, ETL and ProcMon XML material hints', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'dsh-windows-formats-'))
  try {
    for (const [path, content] of [
      ['vdi/虚拟机OS日志/windows_1_10.0.0.1-pc/Windows-Logs/System.evtx', 'ElfFile'],
      ['vdi/客户端日志/windows_10.0.0.2-pc/vdi-Logs/trace.etl', 'not-loaded-by-format-hint'],
      ['vdi/Other日志/procmon.xml', '<?xml version="1.0"?><procmon><processlist></processlist><eventlist></eventlist></procmon>'],
    ]) {
      const target = resolve(root, path)
      await mkdir(resolve(target, '..'), { recursive: true })
      await writeFile(target, content)
    }
    const result = await bundleMap({ root: await realpath(root) }, { limit: 10 })
    const byName = Object.fromEntries(result.files.map(item => [item.path.split('/').at(-1), item]))
    assert.equal(byName['System.evtx'].material_format, 'windows_trace')
    assert.equal(byName['System.evtx'].trace_format, 'evtx')
    assert.equal(byName['trace.etl'].material_format, 'windows_trace')
    assert.equal(byName['trace.etl'].trace_format, 'etl')
    assert.equal(byName['procmon.xml'].material_format, 'procmon_xml')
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

test('bundled EVTX parser returns stable filtered evidence without raw XML', { skip: !python3Available }, async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'dsh-evtx-tool-'))
  try {
    await copyFile(resolve(windowsToolsRoot, 'tests/fixtures/issue_38.evtx'), resolve(root, 'System.evtx'))
    const roots = { root: await realpath(root) }
    const args = { path: 'System.evtx', event_ids: [4672], provider: 'security-auditing', max_events: 5 }
    const first = await evtxAnalyze(roots, args, windowsConfig)
    const repeated = await evtxAnalyze(roots, args, windowsConfig)
    assert.equal(first.status, 'complete')
    assert.equal(first.citation_id, repeated.citation_id)
    assert.equal(first.summary.matching_events, 1)
    assert.ok(first.lines.some(line => line.text.includes('top_event_id event_id=4672')))
    assert.ok(first.lines.some(line => line.text.includes('Microsoft-Windows-Security-Auditing')))
    assert.ok(first.lines.every(line => !line.text.includes('<Event')))

    const empty = resolve(root, 'empty.evtx')
    await writeFile(empty, '')
    const emptyResult = await evtxAnalyze(roots, { path: 'empty.evtx' }, windowsConfig)
    assert.equal(emptyResult.status, 'empty')
    assert.equal(emptyResult.citation_id, undefined)
    await assert.rejects(evtxAnalyze(roots, { path: '../System.evtx' }, windowsConfig), /relative path/)
    await assert.rejects(evtxAnalyze(roots, { path: 'System.evtx', event_ids: [70000] }, windowsConfig), /event_ids/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('bundled ETL parser returns stable trace evidence and partial coverage', { skip: !python3Available }, async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'dsh-etl-tool-'))
  try {
    await copyFile(resolve(windowsToolsRoot, 'tests/fixtures/lxcore_kernel.etl'), resolve(root, 'trace.etl'))
    const roots = { root: await realpath(root) }
    const first = await etlAnalyze(roots, { path: 'trace.etl' }, windowsConfig)
    const repeated = await etlAnalyze(roots, { path: 'trace.etl' }, windowsConfig)
    assert.equal(first.status, 'complete')
    assert.equal(first.citation_id, repeated.citation_id)
    assert.equal(first.summary.trace.session_name, 'lxcore_kernel')
    assert.equal(first.summary.etw.events, 2)
    assert.ok(first.lines.some(line => line.text.includes('timestamp_basis=boot_qpc')))
    const partial = await etlAnalyze(roots, { path: 'trace.etl', max_chunks: 1 }, windowsConfig)
    assert.equal(partial.status, 'partial')
    assert.ok(partial.citation_id)
    assert.equal(partial.coverage.stop_reason, 'max_chunks')
    await assert.rejects(etlAnalyze(roots, { path: 'trace.etl', max_chunks: 0 }, windowsConfig), /max_chunks/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('bundled ProcMon parser streams filtered events with stable evidence', { skip: !python3Available }, async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'dsh-procmon-tool-'))
  try {
    await writeFile(resolve(root, 'procmon.xml'), PROCMON_XML)
    const roots = { root: await realpath(root) }
    const args = { path: 'procmon.xml', process: 'vdiagent', failed_only: true, max_events: 5 }
    const first = await procmonAnalyze(roots, args, windowsConfig)
    const repeated = await procmonAnalyze(roots, args, windowsConfig)
    assert.equal(first.status, 'complete')
    assert.equal(first.citation_id, repeated.citation_id)
    assert.equal(first.summary.matching_events, 1)
    assert.equal(first.events[0].result, 'NAME NOT FOUND')
    assert.equal(first.summary.top_processes[0].company, 'Sangfor')
    const partial = await procmonAnalyze(roots, { path: 'procmon.xml', max_scan_events: 1 }, windowsConfig)
    assert.equal(partial.status, 'partial')
    assert.ok(partial.citation_id)
    assert.equal(partial.coverage.events_scanned, 1)
    await assert.rejects(procmonAnalyze(roots, { path: 'procmon.xml', time_start: 'not-a-time' }, windowsConfig), /time_start/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('Windows analyzers report unavailable and timeout without fabricating citations', { skip: !python3Available }, async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'dsh-windows-limits-'))
  try {
    await copyFile(resolve(windowsToolsRoot, 'tests/fixtures/issue_38.evtx'), resolve(root, 'System.evtx'))
    const roots = { root: await realpath(root) }
    const unavailable = await evtxAnalyze(roots, { path: 'System.evtx' }, {
      windowsToolsRoot, windowsToolsExtraPaths, windowsToolsPythonPath: resolve(root, 'missing-python'),
    })
    assert.equal(unavailable.status, 'unavailable')
    assert.equal(unavailable.citation_id, undefined)

    const slowPython = resolve(root, 'slow-python.sh')
    await writeFile(slowPython, '#!/bin/sh\nsleep 4\n')
    await chmod(slowPython, 0o755)
    const timedOut = await evtxAnalyze(roots, { path: 'System.evtx' }, {
      ...windowsConfig, windowsToolsPythonPath: slowPython, windowsToolsTimeoutMs: 1000,
    })
    assert.equal(timedOut.status, 'timeout')
    assert.equal(timedOut.citation_id, undefined)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('evidence definitions expose all three Windows format tools', () => {
  // 延迟加载，避免本文件仅测 packet/dump 时引入额外初始化。
  return import('../integration/evidence-tools.mjs').then(({ definitions }) => {
    const names = definitions(windowsConfig).map(item => item.name)
    for (const name of ['mcp__hci_weknora__support_evtx_analyze', 'mcp__hci_weknora__support_etl_analyze', 'mcp__hci_weknora__support_procmon_analyze']) {
      assert.ok(names.includes(name), name)
    }
  })
})
