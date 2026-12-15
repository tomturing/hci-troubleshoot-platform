import { createHash } from 'node:crypto'
import { open, readFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { inventory, resolveSourceFile } from './evidence-tools.mjs'

const VDI_ENDPOINTS = {
  'VDC日志': { vdc: 'vdc' },
  '客户端日志': {
    windows: 'windows_client', linux: 'linux_client', mac: 'mac_client',
    'debian-client': 'debian_client',
    'android-client': 'android_thin_client', 'tci-client': 'tci_client',
    iphone: 'iphone_client', aphone: 'android_phone_client',
  },
  '虚拟机OS日志': { windows: 'windows_guest', linux: 'linux_guest' },
  'SBC服务器日志': { sbc: 'sbc' },
  'PC纳管服务器日志': { pc: 'managed_pc' },
  'aspace日志': { aspace: 'aspace' },
  'IOM日志': { iom: 'iom' },
}

// 技术架构 §15.1 定义发布目录；历史别名仅用于读取时归类。
const VDI_COMPONENT_ALIASES = new Map([
  ['PC纳管服务器', 'PC纳管服务器日志'],
  ['Other', 'Other日志'],
])

function describeVdi(parts) {
  const component = VDI_COMPONENT_ALIASES.get(parts[1]) ?? parts[1] ?? 'unknown'
  // 第三个字段只有作为目录时才是实例，兼容旧的组件目录下直接放文件。
  const directory = parts.length > 3 ? parts[2] : ''
  const match = /^(?<prefix>[a-z-]+)_(?<identity>.+)$/iu.exec(directory)
  const endpoint = VDI_ENDPOINTS[component]?.[match?.groups.prefix.toLowerCase()]
  if (typeof endpoint !== 'string') return { component }
  const { identity } = match.groups
  const [first, second] = identity.split('_')
  const guest = component === '虚拟机OS日志'
  const firstIp = first.split('-')[0]
  const secondIp = second?.split('-')[0]
  const vmid = guest && !isIP(firstIp) && isIP(secondIp ?? '') && !/[<>]/u.test(first) ? first : null
  const ip = vmid ? secondIp : firstIp
  return {
    component, endpoint, instance_directory: directory,
    ...(isIP(ip) ? { ip } : {}),
    ...(guest ? {
      os: match.groups.prefix.toLowerCase(), ...(vmid ? { vmid } : {}),
    } : {}),
  }
}

export async function vdiMaterialFormat(file) {
  const path = file.path.toLowerCase()
  const handle = await open(file.target, 'r')
  const buffer = Buffer.alloc(8192)
  let head
  try {
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    head = buffer.subarray(0, bytesRead)
  } finally { await handle.close() }
  if (head.subarray(0, 4).equals(Buffer.from([0xab, 0xcd, 0x12, 0x34]))) return 'encrypted_vdi_log'
  if (/\.(pcap|pcapng|cap)$/u.test(path)) return 'packet_capture'
  if (/\.(dmp|mdmp|hdmp)$/u.test(path)) return 'windows_dump'
  if (/\.(evtx|etl)$/u.test(path)) return 'windows_trace'
  if (/\.xml$/u.test(path)) {
    const prefix = head.toString('utf8').replace(/^\uFEFF/u, '')
    if (/<(?:procmon|ProcessMonitor)\b/iu.test(prefix) || (/<processlist\b/iu.test(prefix) && /<eventlist\b/iu.test(prefix))) {
      return 'procmon_xml'
    }
  }
  const magic = head.subarray(0, 4).toString('hex')
  if (/\.(zip|tar|tgz|gz|bz2|xz|zst|zstd|rar|7z)$/u.test(path)
    || ['504b0304', '504b0506', '504b0708', '28b52ffd'].includes(magic)
    || magic.startsWith('1f8b')) return 'archive'
  if (/^(fffe|feff)/u.test(head.toString('hex'))) return 'utf16'
  return 'unknown'
}

export function describePath(path) {
  const parts = path.split('/')
  const result = { path, product: 'unknown', component: 'unknown' }
  const hciRoot = parts[0] === 'hci'
  const hciParts = hciRoot ? parts.slice(1) : parts
  const collectedNode = /^sp_/u.test(hciParts[0] ?? '')
  const collectionMetadata = ['log_list.json', 'collect_record.txt', '.sync-meta.json',
    '_members', 'cfgmaster_ini']
    .includes(hciParts[0])
  if (hciRoot || collectedNode || collectionMetadata) {
    result.product = 'hci'
    result.layout = hciRoot ? 'combined' : 'ticket_sync'
    if (collectedNode) {
      result.component = 'host'
      result.host = hciParts[0]
      const vmCapture = /^net-packet-(?<vmid>[^-]+)-(?<iface>eth[^_]+)_(?<declared_window>.+)\.pcap(?:ng)?$/iu.exec(parts.at(-1))
      const hostCapture = /^net-packet-(?<iface>eth[^_]+)_(?<declared_window>.+)\.pcap(?:ng)?$/iu.exec(parts.at(-1))
      const capture = vmCapture ?? hostCapture
      if (capture) {
        result.component = vmCapture ? 'vm_vlink_capture' : 'host_interface_capture'
        Object.assign(result, capture.groups)
      }
    } else if (collectionMetadata) {
      result.component = 'collection_metadata'
    } else {
      const guest = /^(?<os>windows|linux)_(?<vmid>[^_]+)_(?<ip>.+)$/iu.exec(hciParts[0] ?? '')
      if (guest) Object.assign(result, { component: 'guest', ...guest.groups })
    }
  } else if (parts[0] === 'vdi') {
    result.product = 'vdi'
    Object.assign(result, describeVdi(parts))
  }
  return result
}

export async function bundleMap(roots, args = {}) {
  const listing = await inventory(roots, {
    directory: args.directory, after_path: args.after_path, entry_limit: args.entry_limit,
    pattern: args.pattern ?? '*', offset: args.offset, limit: args.limit ?? 100, refresh: args.refresh,
  })
  const files = await Promise.all(listing.files.map(async path => {
    const descriptor = describePath(path)
    try {
      const source = await resolveSourceFile(roots, path)
      const materialFormat = descriptor.product === 'vdi' && source.info.size
        ? await vdiMaterialFormat(source) : undefined
      return { ...descriptor, bytes: source.info.size, readable: true,
        content_status: source.info.size === 0 ? 'empty' : 'present',
        ...(materialFormat ? { material_format: materialFormat } : {}),
        ...(materialFormat === 'windows_trace' ? {
          trace_format: /\.evtx$/iu.test(path) ? 'evtx' : 'etl',
        } : {}) }
    } catch (error) {
      return { ...descriptor, readable: false, error: String(error) }
    }
  }))
  return {
    files, inventory_complete: listing.inventory_complete,
    next_offset: listing.next_offset, next_after_path: listing.next_after_path,
    entries_visited: listing.entries_visited, skipped: listing.skipped,
  }
}

export async function collectorManifest(roots, args = {}) {
  const path = args.path ?? 'log_list.json'
  if (!['log_list.json', 'hci/log_list.json'].includes(path)
    && !/^hci\/\.collection-batches\/[0-9]+-[0-9]+\/log_list\.json$/u.test(path)) {
    throw new Error('Expected the HCI collection manifest at the bound case root')
  }
  const source = await resolveSourceFile(roots, path)
  if (source.info.size > 8 * 1024 * 1024) throw new Error('Collection manifest exceeds the read budget')
  const content = await readFile(source.target)
  const data = JSON.parse(content.toString('utf8'))
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid collection manifest')
  }
  const entries = Object.entries(data).filter(([, value]) =>
    value && typeof value === 'object' && !Array.isArray(value) && 'copy' in value)
  const isPresent = value => value?.exists === true || Number(value?.exists) === 1
  const isMissing = value => value?.exists === false || Number(value?.exists) === 0
  const isFailed = value => Number.isFinite(Number(value?.code)) && Number(value.code) !== 0
  const nodes = entries.slice(0, 100).map(([node, result]) => {
    const copies = Object.entries(result.copy ?? {})
    const missing = copies.filter(([, value]) => isMissing(value))
    const commands = Object.values(result.command ?? {})
    const scripts = Object.values(result.script ?? {})
    return {
      node,
      copy_actions: copies.length,
      copy_present: copies.filter(([, value]) => isPresent(value)).length,
      copy_with_files: copies.filter(([, value]) => Number(value?.count) > 0).length,
      copy_missing: missing.length,
      copy_unknown: copies.filter(([, value]) => !isPresent(value) && !isMissing(value)).length,
      missing_copy_examples: missing.slice(0, 12).map(([action]) => action),
      command_actions: commands.length,
      command_failures: commands.filter(isFailed).length,
      script_actions: scripts.length,
      script_failures: scripts.filter(isFailed).length,
    }
  })
  return {
    path: source.path,
    source_sha256: createHash('sha256').update(content).digest('hex'),
    total_time_seconds: typeof data.total_time === 'number' ? data.total_time : null,
    node_count: entries.length,
    nodes,
    nodes_truncated: entries.length > nodes.length,
    interpretation: 'Collection actions are shared across selected modules. This manifest does not prove module order or earlier merged batches; read collect_record.txt and task parameters before citing.',
  }
}
