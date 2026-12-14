import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { inventory, resolveSourceFile } from './evidence-tools.mjs'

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
    result.component = parts[1] ?? 'unknown'
    if (parts[1] === '虚拟机OS日志') {
      const guest = /^(?<os>windows|linux)_(?<vmid>[^_]+)_(?<ip>[^-]+)-/iu.exec(parts[2] ?? '')
      if (guest) Object.assign(result, guest.groups)
    }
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
      return { ...descriptor, bytes: source.info.size, readable: true,
        content_status: source.info.size === 0 ? 'empty' : 'present' }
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
