import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isIP } from 'node:net'
import { resolveSourceFile } from './evidence-tools.mjs'

const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024
const MAX_PACKET_LINES = 40

async function digestFile(path) {
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(path)) digest.update(chunk)
  return digest.digest('hex')
}

async function fixedCommand(binary, argumentsList, timeoutMs, pythonPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, argumentsList, {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
      env: { PATH: process.env.PATH ?? '/usr/bin:/bin', PYTHONPATH: pythonPath ?? '/opt/dsh-offline-tools/windump-linux',
        PYTHONDONTWRITEBYTECODE: '1', HOME: '/tmp' },
    })
    const chunks = []
    let size = 0
    let stderr = ''
    let timedOut = false
    const terminate = () => {
      try { if (child.pid) process.kill(-child.pid, 'SIGKILL') }
      catch { child.kill('SIGKILL') }
    }
    const timer = setTimeout(() => { timedOut = true; terminate() }, timeoutMs)
    child.stdout.on('data', chunk => {
      size += chunk.length
      if (size > MAX_OUTPUT_BYTES) terminate()
      else chunks.push(chunk)
    })
    child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString('utf8')).slice(-4096) })
    child.on('error', error => { clearTimeout(timer); reject(error) })
    child.on('close', code => {
      clearTimeout(timer)
      resolve({ code, stdout: Buffer.concat(chunks).toString('utf8'), stderr, timedOut, truncated: size > MAX_OUTPUT_BYTES })
    })
  })
}

async function source(roots, path, extensions) {
  const file = await resolveSourceFile(roots, path)
  if (!extensions.some(extension => file.path.toLowerCase().endsWith(extension))) throw new Error('Unsupported source extension')
  if (file.info.size > MAX_FILE_BYTES) throw new Error('Source exceeds analysis budget')
  return file
}

function evidence(roots, file, fingerprint, kind, lines) {
  const scopeId = createHash('sha256').update(roots.root).digest('hex').slice(0, 20)
  const query = createHash('sha256').update(JSON.stringify(lines)).digest('hex').slice(0, 12)
  return {
    support_root: roots.root, path: file.path, source_sha256: fingerprint,
    citation_id: `E:${scopeId}:${fingerprint.slice(0, 16)}:${kind}:${query}`,
    lines: lines.map((text, index) => ({ line: index + 1, text })),
  }
}

export async function packetAnalyze(roots, args = {}, config = {}) {
  const file = await source(roots, args.path, ['.pcap', '.pcapng', '.cap'])
  const before = file.info
  const fingerprint = await digestFile(file.target)
  const filter = []
  if (args.ip) {
    const family = isIP(args.ip)
    if (!family) throw new Error('Invalid IP address')
    filter.push(`${family === 4 ? 'ip.addr' : 'ipv6.addr'} == ${args.ip}`)
  }
  if (args.port !== undefined) {
    const port = Number(args.port)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port')
    filter.push(`tcp.port == ${port} || udp.port == ${port}`)
  }
  const fields = ['frame.number', 'frame.time_epoch', 'frame.len', 'ip.src', 'ip.dst', 'ipv6.src', 'ipv6.dst',
    'tcp.srcport', 'tcp.dstport', 'udp.srcport', 'udp.dstport', 'tcp.stream', 'tcp.seq', 'tcp.ack',
    'tcp.flags', 'tcp.analysis.retransmission', 'tcp.analysis.duplicate_ack', 'icmp.type',
    'dns.id', '_ws.col.Protocol', 'arp.opcode', 'arp.src.proto_ipv4', 'arp.dst.proto_ipv4',
    'vlan.id', 'ip.ttl', 'ipv6.hlim', 'tcp.window_size_value', 'tcp.analysis.zero_window',
    'dns.flags.response', 'http.response.code', 'tls.handshake.type', 'udp.length']
  const packetLimit = Number(args.max_packets ?? 20000)
  if (!Number.isInteger(packetLimit) || packetLimit < 1 || packetLimit > 20000) throw new Error('Invalid packet limit')
  const command = ['-n', '-r', file.target, '-c', String(packetLimit), '-T', 'fields',
    '-E', 'separator=/t', '-E', 'occurrence=f', ...fields.flatMap(field => ['-e', field])]
  if (filter.length) command.push('-Y', filter.map(term => `(${term})`).join(' && '))
  const result = await fixedCommand(config.tsharkPath ?? 'tshark', command, 30000)
  let totalPackets = null
  try {
    const count = await fixedCommand(config.capinfosPath ?? 'capinfos',
      ['-T', '-c', '-r', file.target], 10000)
    if (count.code === 0) {
      const parsed = Number(count.stdout.trim().split('\t').at(-1))
      if (Number.isSafeInteger(parsed)) totalPackets = parsed
    }
  } catch { /* 包数不可得时保留部分覆盖。 */ }
  const after = await stat(file.target)
  if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) throw new Error('Source changed during analysis')
  const rows = result.stdout.trim() ? result.stdout.trimEnd().split('\n') : []
  const selected = rows.slice(0, MAX_PACKET_LINES).map(row => {
    const values = Object.fromEntries(fields.map((field, index) => [field, row.split('\t')[index] ?? '']))
    const sourceAddress = values['ip.src'] || values['ipv6.src']
    const targetAddress = values['ip.dst'] || values['ipv6.dst']
    const details = ['tcp.stream', 'tcp.seq', 'tcp.ack', 'tcp.flags', 'tcp.analysis.retransmission',
      'tcp.analysis.duplicate_ack', 'tcp.window_size_value', 'tcp.analysis.zero_window',
      'icmp.type', 'arp.opcode', 'arp.src.proto_ipv4', 'arp.dst.proto_ipv4', 'vlan.id',
      'ip.ttl', 'ipv6.hlim', 'dns.id', 'dns.flags.response', 'http.response.code',
      'tls.handshake.type', 'udp.length']
      .filter(field => values[field] !== '').map(field => `${field}=${values[field]}`).join(' ')
    return `frame=${values['frame.number']} time=${values['frame.time_epoch']} src=${sourceAddress}:${values['tcp.srcport'] || values['udp.srcport']} dst=${targetAddress}:${values['tcp.dstport'] || values['udp.dstport']} len=${values['frame.len']} protocol=${values['_ws.col.Protocol']} ${details}`.trim()
  })
  const status = result.timedOut ? 'timeout' : result.code !== 0 ? 'parser_failed'
    : result.truncated || totalPackets === null || totalPackets > packetLimit ? 'partial' : 'complete'
  return {
    ...(selected.length && !['parser_failed', 'timeout'].includes(status)
      ? evidence(roots, file, fingerprint, 'packet', selected) : { path: file.path, source_sha256: fingerprint }),
    status, packets_in_file: totalPackets, packets_returned: rows.length, packets_shown: selected.length,
    filter: filter.join(' && '), packet_limit: packetLimit,
    limitations: status === 'complete' ? [] : [result.stderr || 'Packet scan did not cover the complete file'],
  }
}

export async function dumpAnalyze(roots, args = {}, config = {}) {
  const file = await source(roots, args.path, ['.dmp', '.mdmp', '.hdmp'])
  const before = file.info
  const fingerprint = await digestFile(file.target)
  const temporary = await mkdtemp(join(tmpdir(), 'dsh-windump-'))
  try {
    const report = join(temporary, 'result.json')
    const binary = config.pythonPath ?? '/opt/windump-venv/bin/python'
    const inspection = await fixedCommand(binary, ['-m', 'windump', 'inspect', file.target], 10000, config.windumpRoot)
    if (inspection.code !== 0 || inspection.timedOut) throw new Error('Dump inspection failed: ' + inspection.stderr)
    const kind = JSON.parse(inspection.stdout)
    const engine = kind.format === 'minidump' && kind.os?.platform === 2 ? 'minidump-stackwalk'
      : kind.format === 'elf-memory' ? 'vol-elf'
        : kind.architecture === 'amd64' && kind.dump_type === 2 ? 'summary'
          : kind.dump_type === 1 || kind.dump_type === 5 ? 'vol' : undefined
    const mode = args.header_only === true || !engine ? ['--header-only'] : ['--engine', engine]
    const result = await fixedCommand(binary, ['-m', 'windump', 'analyze', file.target,
      '--resources', temporary, '--report-dir', temporary, '--network-mode', 'offline',
      '--timeout', '120', ...mode, '-o', report], 150000, config.windumpRoot)
    const after = await stat(file.target)
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) throw new Error('Source changed during analysis')
    const data = JSON.parse(await readFile(report, 'utf8'))
    const facts = [
      `status=${data.status} architecture=${data.architecture} dump_kind=${data.dump_kind}`,
      `bugcheck=${JSON.stringify(data.bugcheck ?? null)} exception=${JSON.stringify(data.exception ?? null)}`,
      ...((data.threads ?? []).slice(0, 10).map(thread => `thread=${JSON.stringify(thread).slice(0, 600)}`)),
      ...((data.stack_trace ?? []).slice(0, 20).map(frame => `stack_frame=${JSON.stringify(frame).slice(0, 600)}`)),
      ...((data.modules ?? []).slice(0, 10).map(module => `module=${JSON.stringify(module).slice(0, 600)}`)),
      ...((data.processes ?? []).slice(0, 10).map(process => `process=${JSON.stringify(process).slice(0, 300)}`)),
      ...((data.analysis_limitations ?? []).slice(0, 10).map(limit => `limitation=${limit}`)),
    ]
    return {
      ...(data.status === 'error' ? { path: file.path, source_sha256: fingerprint }
        : evidence(roots, file, fingerprint, 'dump', facts)),
      status: result.timedOut ? 'timeout' : data.status,
      engine_statuses: (data.engines ?? []).map(engine => ({ engine: engine.engine, status: engine.status })),
      missing_resources: (data.missing_resources ?? []).slice(0, 20),
      limitations: data.analysis_limitations ?? [], exit_code: result.code,
    }
  } finally { await rm(temporary, { recursive: true, force: true }) }
}

const VDI_SKILLS = new Set([
  'vdc-addomain-analyzer', 'vdc-admin-analyzer', 'vdc-authproxy-analyzer',
  'vdc-cluster-analyzer', 'vdi-pc-analyzer', 'vdi-vdesk-diskmap-analyzer',
  'vdi-win-boot-repair',
])

export async function vdiCheck(roots, args = {}, config = {}) {
  if (!VDI_SKILLS.has(args.skill)) throw new Error('Unsupported VDI skill')
  if (typeof args.terminal !== 'string' || args.terminal.length > 64) throw new Error('Invalid terminal type')
  const file = await resolveSourceFile(roots, args.path)
  if (file.info.size > 16 * 1024 * 1024) throw new Error('Narrow the VDI log before candidate checking')
  const root = config.vdiRoot ?? '/opt/dsh-offline-tools/vdi'
  const python = config.pythonPath ?? '/opt/windump-venv/bin/python'
  const result = await fixedCommand(python, [join(root, 'check_candidate.py'), '--skill', args.skill,
    '--source', file.target, '--terminal', args.terminal], 20000)
  if (result.code !== 0 || result.timedOut) throw new Error('VDI candidate check failed: ' + result.stderr)
  const after = await stat(file.target)
  if (after.size !== file.info.size || after.mtimeMs !== file.info.mtimeMs) throw new Error('Source changed during check')
  return { path: file.path, ...JSON.parse(result.stdout), interpretation: 'Candidate navigation only. Read the original source before citing.' }
}
