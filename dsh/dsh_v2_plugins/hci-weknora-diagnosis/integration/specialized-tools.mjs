import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { isIP } from 'node:net'
import { resolveSourceFile } from './evidence-tools.mjs'

const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024
const MAX_STREAMING_LOG_BYTES = 8 * 1024 * 1024 * 1024
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024
const MAX_PACKET_LINES = 40
const MAX_ANALYSIS_FACTS = 420
const MAX_ANALYSIS_FACT_CHARS = 1600
const DEFAULT_WINDOWS_TOOLS_ROOT = '/opt/dsh-offline-tools/windows-log-tools'
const DEFAULT_WINDOWS_TOOLS_PYTHON = '/opt/windows-log-venv/bin/python'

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

function optionalAnalysisText(args, name, maxChars = 200) {
  if (args[name] === undefined) return undefined
  if (typeof args[name] !== 'string' || args[name].length > maxChars) {
    throw new Error(`${name} must be a string of at most ${maxChars} characters`)
  }
  return args[name]
}

function optionalAnalysisInteger(args, name, low, high) {
  if (args[name] === undefined) return undefined
  const value = args[name]
  if (!Number.isInteger(value) || value < low || value > high) {
    throw new Error(`${name} must be an integer between ${low} and ${high}`)
  }
  return value
}

function optionalAnalysisIntegerArray(args, name, low, high, maxItems) {
  if (args[name] === undefined) return undefined
  const values = args[name]
  if (!Array.isArray(values) || values.length > maxItems
    || values.some(value => !Number.isInteger(value) || value < low || value > high)) {
    throw new Error(`${name} must be an array of at most ${maxItems} integers between ${low} and ${high}`)
  }
  return values
}

function optionalAnalysisTimestamp(args, name) {
  const value = optionalAnalysisText(args, name, 80)
  if (value === undefined) return undefined
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/u.test(value) || Number.isNaN(Date.parse(value))) {
    throw new Error(`${name} must be an ISO-8601 timestamp`)
  }
  return value
}

function optionalAnalysisTimeOfDay(args, name) {
  const value = optionalAnalysisText(args, name, 40)
  if (value === undefined) return undefined
  const match = /^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?$/u.exec(value.trim())
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59 || Number(match[3]) > 59) {
    throw new Error(`${name} must be a time of day in HH:MM:SS[.fffffff] format`)
  }
  return value
}

function windowsAnalysisOptions(kind, args, deadlineSeconds) {
  const options = { deadline_s: deadlineSeconds }
  const assign = (name, value) => { if (value !== undefined) options[name] = value }
  if (kind === 'evtx') {
    assign('start_time', optionalAnalysisTimestamp(args, 'start_time'))
    assign('end_time', optionalAnalysisTimestamp(args, 'end_time'))
    assign('event_ids', optionalAnalysisIntegerArray(args, 'event_ids', 0, 65535, 50))
    assign('levels', optionalAnalysisIntegerArray(args, 'levels', 0, 5, 6))
    assign('provider', optionalAnalysisText(args, 'provider'))
    assign('channel', optionalAnalysisText(args, 'channel'))
    assign('keyword', optionalAnalysisText(args, 'keyword'))
    assign('max_events', optionalAnalysisInteger(args, 'max_events', 1, 200))
  } else if (kind === 'etl') {
    assign('start_time', optionalAnalysisTimestamp(args, 'start_time'))
    assign('end_time', optionalAnalysisTimestamp(args, 'end_time'))
    assign('max_chunks', optionalAnalysisInteger(args, 'max_chunks', 1, 200000))
  } else if (kind === 'procmon') {
    assign('process', optionalAnalysisText(args, 'process'))
    assign('pid', optionalAnalysisInteger(args, 'pid', 0, 2147483647))
    assign('operation', optionalAnalysisText(args, 'operation', 120))
    assign('result', optionalAnalysisText(args, 'result', 120))
    if (args.failed_only !== undefined) {
      if (typeof args.failed_only !== 'boolean') throw new Error('failed_only must be a boolean')
      options.failed_only = args.failed_only
    }
    assign('keyword', optionalAnalysisText(args, 'keyword'))
    assign('time_start', optionalAnalysisTimeOfDay(args, 'time_start'))
    assign('time_end', optionalAnalysisTimeOfDay(args, 'time_end'))
    assign('max_events', optionalAnalysisInteger(args, 'max_events', 1, 300))
    assign('max_scan_events', optionalAnalysisInteger(args, 'max_scan_events', 1, 5000000))
  } else {
    throw new Error(`Unsupported Windows analysis kind: ${kind}`)
  }
  return options
}

async function windowsLogAnalyze(kind, roots, args = {}, config = {}, specification) {
  const file = await source(roots, args.path, specification.extensions, specification.maxBytes ?? MAX_STREAMING_LOG_BYTES)
  const before = file.info
  const fingerprint = await digestFile(file.target)
  const temporary = await mkdtemp(join(tmpdir(), `dsh-${kind}-`))
  const configuredTimeout = Number(config.windowsToolsTimeoutMs)
  const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout >= 1000
    ? Math.min(configuredTimeout, 150000) : specification.timeoutMs
  const deadlineSeconds = Math.max(1, Math.min(140, Math.floor((timeoutMs - 1000) / 1000)))
  const options = windowsAnalysisOptions(kind, args, deadlineSeconds)
  const modulePaths = [config.windowsToolsRoot ?? DEFAULT_WINDOWS_TOOLS_ROOT,
    ...(Array.isArray(config.windowsToolsExtraPaths) ? config.windowsToolsExtraPaths : [])]
  try {
    const reportPath = join(temporary, 'report.json')
    const result = await fixedCommand(
      config.windowsToolsPythonPath ?? DEFAULT_WINDOWS_TOOLS_PYTHON,
      ['-m', 'windows_log_tools', kind, '--input', file.target, '--output', reportPath, '--options', JSON.stringify(options)],
      timeoutMs,
      modulePaths.join(delimiter),
    )
    const after = await stat(file.target)
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) throw new Error('Source changed during analysis')
    if (result.timedOut) {
      return {
        path: file.path, source_sha256: fingerprint, status: 'timeout',
        limitations: [`Windows log analyzer exceeded ${timeoutMs} ms`], exit_code: result.code,
      }
    }
    let report
    try { report = JSON.parse(await readFile(reportPath, 'utf8')) } catch { /* 解析器未写出有效报告时按失败返回。 */ }
    if (!report || typeof report !== 'object' || Array.isArray(report)) {
      const detail = (result.stderr || '').trim().slice(-800)
      return {
        path: file.path, source_sha256: fingerprint, status: 'parser_failed',
        limitations: [`Windows log analyzer returned no JSON report${detail ? `: ${detail}` : ''}`], exit_code: result.code,
      }
    }
    const rawFacts = Array.isArray(report.facts) ? report.facts : []
    const facts = rawFacts
      .filter(value => typeof value === 'string' && value.trim())
      .map(value => value.slice(0, MAX_ANALYSIS_FACT_CHARS))
      .slice(0, MAX_ANALYSIS_FACTS)
    const citable = ['complete', 'partial'].includes(report.status) && facts.length > 0
    const limitations = Array.isArray(report.limitations) ? [...report.limitations].map(String) : []
    if (result.code !== 0 && !['parser_failed', 'unavailable'].includes(report.status)) {
      limitations.push(`Windows log analyzer exited with code ${result.code}`)
    }
    const { facts: _facts, ...data } = report
    return {
      ...data,
      ...(citable ? evidence(roots, file, fingerprint, kind, facts)
        : { path: file.path, source_sha256: fingerprint }),
      limitations: limitations.slice(0, 30),
      exit_code: result.code,
    }
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return {
        path: file.path, source_sha256: fingerprint, status: 'unavailable',
        limitations: [`Windows log analyzer executable is unavailable: ${String(error.message)}`],
      }
    }
    throw error
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

async function source(roots, path, extensions, maxBytes = MAX_FILE_BYTES) {
  const file = await resolveSourceFile(roots, path)
  if (!extensions.some(extension => file.path.toLowerCase().endsWith(extension))) throw new Error('Unsupported source extension')
  if (file.info.size > maxBytes) throw new Error('Source exceeds analysis budget')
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

export async function evtxAnalyze(roots, args = {}, config = {}) {
  return windowsLogAnalyze('evtx', roots, args, config, {
    extensions: ['.evtx'], timeoutMs: 45000, maxBytes: 4 * 1024 * 1024 * 1024,
  })
}

export async function etlAnalyze(roots, args = {}, config = {}) {
  return windowsLogAnalyze('etl', roots, args, config, {
    extensions: ['.etl'], timeoutMs: 90000, maxBytes: MAX_STREAMING_LOG_BYTES,
  })
}

export async function procmonAnalyze(roots, args = {}, config = {}) {
  return windowsLogAnalyze('procmon', roots, args, config, {
    extensions: ['.xml'], timeoutMs: 90000, maxBytes: MAX_STREAMING_LOG_BYTES,
  })
}
