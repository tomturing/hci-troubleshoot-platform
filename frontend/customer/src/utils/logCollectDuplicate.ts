/**
 * 日志收集「同参重复下发」识别。
 *
 * 第一性原理：一次下发能否成功，只取决于「这次的目标参数」× 「节点侧的物理前提」。
 * 参数一字未改、上一次失败的原因又落在节点侧（免密、磁盘、插件），那么再点一次
 * 只会得到同一条 failed——平台侧除了多留一行记录，什么都不会变。
 * 现场 Q2026121500811 正是这样：27.60 免密不可用，用户 12 分钟内点了 4 次，
 * 每次都在写清单阶段失败，直到第 5 次才被人工发现根因。
 *
 * 对抗性审查（为什么不在服务端硬拒绝）：
 *  - 用户完全可能在两次下发之间把免密补好了。服务端无法知道节点侧是否已经恢复，
 *    硬拒绝会把「刚修好要重试」这条唯一正确的路径一起堵死；
 *  - 这里只做**提示与确认**：把上一次的失败码与处置建议摆出来，让用户自己判断
 *    「我已经修了」还是「我只是又点了一次」。改参数、换目标、换路径都会天然不算重复。
 */

import type { LogCollectTask } from '@/api/logCollect'

/** 判定为「同一组参数」需要比对的字段集合。 */
export interface DuplicateKey {
  originNodeIp: string
  modules: string[]
  dateFrom: string
  dateTo: string
  /** 归一化后的目标主机串：`all` 或逗号分隔且已排序的 IP。 */
  hosts: string
  extraPaths: string[]
  /** 自定义场景（`-c`）的 ID；默认场景为空串。 */
  scenarioId: string
}

/**
 * 把「目标主机」归一化成可逐字比对的形态。
 *
 * 为什么必须排序：用户在输入框里调换 IP 顺序不改变采集范围，不排序会把
 * 「192.0.2.1,192.0.2.2」与「192.0.2.2,192.0.2.1」判成两次不同的采集。
 */
export function normalizeHostKey(hosts: string): string {
  const items = hosts
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  // 空串代表"目标非法"而不是"全部节点"：把非法值悄悄当成 all 会让两次不同的
  // 非法输入被判成同一组参数，确认弹窗就变成误导。合法的 all 由调用方显式给出。
  if (!items.length) return ''
  if (items.includes('all')) return items.length === 1 ? 'all' : ''
  return [...new Set(items)].sort().join(',')
}

/**
 * 从任务记录里取回「当时实际下发的参数」。
 *
 * 读 `detail.request`（服务端归一化快照）而不是任务列：自定义场景的 modules
 * 会被服务端改写成 `["core"]`，交付路径也可能被降级改写过，任务列是投影，
 * 拿它比对会把「同一次下发」误判成两次不同采集。
 * 没有快照（P1 之前的历史任务）时返回 null，调用方按"无法判定"处理——不猜。
 */
export function readTaskDuplicateKey(task: LogCollectTask): DuplicateKey | null {
  const detail = (task.detail ?? {}) as Record<string, unknown>
  const request = detail['request'] as Record<string, unknown> | undefined
  if (!request) return null
  const ips = Array.isArray(request['ips']) ? request['ips'].map(String) : []
  const extraPaths = Array.isArray(request['extra_paths']) ? request['extra_paths'].map(String) : []
  const scenario = request['custom_scenario'] as Record<string, unknown> | undefined
  return {
    originNodeIp: String(request['origin_node_ip'] ?? ''),
    modules: Array.isArray(request['modules']) ? request['modules'].map(String) : [],
    dateFrom: String(request['date_from'] ?? ''),
    dateTo: String(request['date_to'] ?? ''),
    // 空 ips 与 ["all"] 同义：都是"集群全部在线节点"。这里必须显式归一，
    // 否则同一组参数会因为"上次存了 all、这次存了空数组"被判成不同。
    hosts: ips.length ? normalizeHostKey(ips.join(',')) : 'all',
    extraPaths: extraPaths
      .map((item) => item.trim())
      .filter(Boolean)
      .sort(),
    scenarioId: scenario && scenario['id'] ? String(scenario['id']) : '',
  }
}

/** 逐字段比对两组参数是否等价（顺序无关的集合按集合比）。 */
export function isSameCollectRequest(a: DuplicateKey, b: DuplicateKey): boolean {
  if (a.originNodeIp !== b.originNodeIp) return false
  if (a.dateFrom !== b.dateFrom || a.dateTo !== b.dateTo) return false
  if (a.scenarioId !== b.scenarioId) return false
  if (normalizeHostKey(a.hosts) !== normalizeHostKey(b.hosts)) return false
  if ([...a.modules].sort().join(',') !== [...b.modules].sort().join(',')) return false
  return a.extraPaths.join('\n') === b.extraPaths.join('\n')
}

/** 最近一次失败的同参任务，供确认弹窗展示。 */
export interface DuplicateFailure {
  task: LogCollectTask
  /** 上次失败的规范码（可能为空：老任务只记了文案）。 */
  errorCode: string
  /** 上次失败的原文，用于告诉用户"还是同一个原因"。 */
  reason: string
  /** 该失败属于"改参数无用"的节点侧确定性原因。 */
  nodeSide: boolean
}

/**
 * 判断这个失败是否属于「改采集参数、再点一次都不会好转」的确定性原因。
 *
 * 只有确定性原因才值得在重复下发前拦住并解释：
 *  - LC-SPC-007 目标节点 SSH 认证失败（免密/密钥/账号）；
 *  - LC-SPC-001/003/004/009 场景目录缺失、备份/写入失败、清单文件缺失（磁盘、权限）；
 *  - LC-INSTALL-010/011 插件不完整、分区空间不足。
 *
 * 刻意**不**包含 LC-SPC-006（不可达）、LC-SPC-008（超时）、LC-SPC-011（主机忙）：
 * 这几个是可能随环境自愈的瞬态原因，把它们说成"再点也没用"会误导用户不敢重试。
 * 也不包含 LC-SPC-012（节点枚举为空）：那是目标集合没解析出来，改参数正是对的修法。
 */
export function isNodeSideFailure(errorCode: string | null | undefined): boolean {
  const code = String(errorCode ?? '').trim().toUpperCase()
  if (!code) return false
  return [
    'LC-SPC-001',
    'LC-SPC-003',
    'LC-SPC-004',
    'LC-SPC-007',
    'LC-SPC-009',
    'LC-INSTALL-010',
    'LC-INSTALL-011',
  ].includes(code)
}

/**
 * 在历史任务里找出「与本次参数完全一致、且因节点侧原因失败」的最近一条。
 *
 * 为什么要最近一条而不是全部：用户可能连续失败多次，弹窗只需要说清楚
 * 「上一次是什么原因」，列一堆历史只会让人更想直接点掉。
 */
export function findDuplicateFailure(
  tasks: LogCollectTask[],
  current: DuplicateKey,
): DuplicateFailure | null {
  for (const task of tasks) {
    if (task.status !== 'failed') continue
    const key = readTaskDuplicateKey(task)
    if (!key || !isSameCollectRequest(key, current)) continue
    const errorCode = String(task.error_code ?? '')
    return {
      task,
      errorCode,
      reason: String(task.error_message ?? '').trim(),
      nodeSide: isNodeSideFailure(errorCode),
    }
  }
  return null
}

/**
 * 组装确认弹窗正文。
 *
 * 必须同时回答三件事：上次为什么失败、为什么再点一次也不会变、正确的一步是什么。
 * 只说「检测到重复下发」等于把判断责任推回给用户，用户照样会点确认。
 */
export function buildDuplicateNotice(failure: DuplicateFailure): string {
  const code = failure.errorCode || '未记录错误码'
  const reason = failure.reason || '（上次未记录失败原因）'
  // 错误码与原因分成两段用「·」连接，而不是套成「（码：原因）」：
  // 原因本身常带括号（"（目标 2 台，成功 1 台）"），嵌套后浏览器里读不出层级。
  const lines = [
    '本次参数与上一次失败的任务完全一致。',
    `上次失败：${code} · ${reason}`,
    '',
  ]
  if (failure.nodeSide) {
    lines.push(
      '该原因在目标节点侧（SSH 免密/磁盘/插件），改采集参数或再点一次都不会消失。',
      '请先在节点上修复上述问题，确认恢复后再下发；若已修复，直接确认即可。',
    )
  } else {
    lines.push('该失败可能随环境变化自愈；若不确定，请先查看上一次的任务详情再下发。')
  }
  return lines.join('\n')
}
