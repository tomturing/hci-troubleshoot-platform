import { describe, expect, it } from 'vitest'

import type { LogCollectTask } from '@/api/logCollect'
import {
  buildDuplicateNotice,
  findDuplicateFailure,
  isNodeSideFailure,
  isSameCollectRequest,
  normalizeHostKey,
  readTaskDuplicateKey,
  type DuplicateKey,
} from '../logCollectDuplicate'

function makeKey(patch: Partial<DuplicateKey> = {}): DuplicateKey {
  return {
    originNodeIp: '192.168.24.245',
    modules: ['slowdisk'],
    dateFrom: '2026-12-14',
    dateTo: '2026-12-14',
    hosts: '192.168.27.60,192.168.27.62',
    extraPaths: [],
    scenarioId: '',
    ...patch,
  }
}

function makeTask(patch: Partial<LogCollectTask> = {}): LogCollectTask {
  return {
    task_id: '3d290937-2839-4959-8356-a345ece7ef7a',
    case_id: 'Q2026121500811',
    origin_node_ip: '192.168.24.245',
    modules: ['slowdisk'],
    date_from: '2026-12-14',
    date_to: '2026-12-14',
    ips: ['192.168.27.60', '192.168.27.62'],
    status: 'failed',
    progress: 0,
    cleanup_state: 'none',
    archive_deleted: false,
    relay_status: 'none',
    relay_restarts: 0,
    error_code: 'LC-SPC-007',
    error_message: '场景清单写入未通过（目标 2 台，成功 1 台）：192.168.27.60 — 目标节点 SSH 认证失败',
    detail: {
      request: {
        origin_node_ip: '192.168.24.245',
        modules: ['slowdisk'],
        date_from: '2026-12-14',
        date_to: '2026-12-14',
        ips: ['192.168.27.60', '192.168.27.62'],
        extra_paths: [],
        upload_mode: 'bridge_relay',
      },
    },
    ...patch,
  } as LogCollectTask
}

describe('normalizeHostKey', () => {
  it('调换 IP 顺序不改变目标集合', () => {
    expect(normalizeHostKey('192.168.27.62,192.168.27.60')).toBe(
      normalizeHostKey('192.168.27.60,192.168.27.62'),
    )
  })

  it('all 与具体 IP 混写判为非法（返回空串）', () => {
    expect(normalizeHostKey('all,192.168.27.60')).toBe('')
  })

  it('空值不是 all', () => {
    expect(normalizeHostKey('')).toBe('')
  })

  it('all 原样保留', () => {
    expect(normalizeHostKey('all')).toBe('all')
  })
})

describe('isSameCollectRequest', () => {
  it('同参判为相同', () => {
    expect(isSameCollectRequest(makeKey(), makeKey())).toBe(true)
  })

  it('目标集合顺序不同仍判相同', () => {
    expect(
      isSameCollectRequest(makeKey(), makeKey({ hosts: '192.168.27.62,192.168.27.60' })),
    ).toBe(true)
  })

  it('专项集合顺序不同仍判相同', () => {
    expect(
      isSameCollectRequest(makeKey({ modules: ['a', 'b'] }), makeKey({ modules: ['b', 'a'] })),
    ).toBe(true)
  })

  it('时间范围不同判为不同', () => {
    expect(isSameCollectRequest(makeKey(), makeKey({ dateTo: '2026-12-13' }))).toBe(false)
  })

  it('发起节点不同判为不同', () => {
    expect(isSameCollectRequest(makeKey(), makeKey({ originNodeIp: '192.168.24.244' }))).toBe(false)
  })

  it('自定义场景不同判为不同', () => {
    expect(isSameCollectRequest(makeKey(), makeKey({ scenarioId: 'abc' }))).toBe(false)
  })

  it('额外路径不同判为不同', () => {
    expect(isSameCollectRequest(makeKey(), makeKey({ extraPaths: ['/sf/log'] }))).toBe(false)
  })
})

describe('isNodeSideFailure', () => {
  it('认证失败与插件/磁盘类属于确定性失败', () => {
    for (const code of ['LC-SPC-007', 'LC-INSTALL-010', 'LC-INSTALL-011', 'LC-SPC-004']) {
      expect(isNodeSideFailure(code)).toBe(true)
    }
  })

  it('瞬态原因不算确定性失败，避免吓住用户不敢重试', () => {
    for (const code of ['LC-SPC-006', 'LC-SPC-008', 'LC-SPC-011', 'LC-SPC-012']) {
      expect(isNodeSideFailure(code)).toBe(false)
    }
  })

  it('无码或平台码不提示', () => {
    expect(isNodeSideFailure('')).toBe(false)
    expect(isNodeSideFailure(null)).toBe(false)
    expect(isNodeSideFailure('LC-PLATFORM-011')).toBe(false)
  })
})

describe('readTaskDuplicateKey', () => {
  it('从服务端参数快照读取，而不是任务列', () => {
    const key = readTaskDuplicateKey(makeTask())
    expect(key?.originNodeIp).toBe('192.168.24.245')
    expect(key?.hosts).toBe('192.168.27.60,192.168.27.62')
  })

  it('空 ips 与 all 同义', () => {
    const task = makeTask()
    ;(task.detail as Record<string, unknown>)['request'] = {
      origin_node_ip: '192.168.24.245',
      ips: [],
    }
    expect(readTaskDuplicateKey(task)?.hosts).toBe('all')
  })

  it('没有快照的历史任务返回 null，不做猜测', () => {
    expect(readTaskDuplicateKey(makeTask({ detail: null }))).toBeNull()
  })
})

describe('findDuplicateFailure', () => {
  it('命中同参的最近一条失败', () => {
    const found = findDuplicateFailure([makeTask()], makeKey())
    expect(found?.errorCode).toBe('LC-SPC-007')
    expect(found?.nodeSide).toBe(true)
  })

  it('参数不同不命中', () => {
    expect(findDuplicateFailure([makeTask()], makeKey({ dateTo: '2026-12-13' }))).toBeNull()
  })

  it('已成功的同参任务不算重复失败', () => {
    expect(findDuplicateFailure([makeTask({ status: 'completed' })], makeKey())).toBeNull()
  })

  it('无参数快照的失败任务不当证据', () => {
    expect(findDuplicateFailure([makeTask({ detail: null })], makeKey())).toBeNull()
  })
})

describe('buildDuplicateNotice', () => {
  it('确定性失败要说清"改参数无用"并给出正确动作', () => {
    const found = findDuplicateFailure([makeTask()], makeKey())!
    const text = buildDuplicateNotice(found)
    expect(text).toContain('LC-SPC-007')
    expect(text).toContain('192.168.27.60')
    expect(text).toContain('改采集参数或再点一次都不会消失')
    expect(text).toContain('确认即可')
  })

  it('瞬态失败不宣称重试无效', () => {
    const task = makeTask({ error_code: 'LC-SPC-008' })
    const found = findDuplicateFailure([task], makeKey())!
    expect(found.nodeSide).toBe(false)
    expect(buildDuplicateNotice(found)).toContain('可能随环境变化自愈')
  })

  /**
   * 错误码与原因必须分行呈现。
   *
   * 浏览器实测（真实 Element Plus 渲染）暴露过两次问题：
   *  1. 早期把两者套成「（码：原因）」，而原因自己就带括号
   *     （"（目标 2 台，成功 1 台）"），括号嵌套后读不出层级；
   *  2. 正文靠 \n 分段，但消息框默认 white-space: normal，换行被折叠成空格，
   *     三句诊断挤成一大段。样式侧已在组件里用 pre-line 兜住，这里锁住分段本身。
   */
  it('错误码与原因分行，且不嵌套括号', () => {
    const found = findDuplicateFailure([makeTask()], makeKey())!
    const lines = buildDuplicateNotice(found).split('\n')
    expect(lines[0]).toBe('本次参数与上一次失败的任务完全一致。')
    expect(lines[1]).toContain('LC-SPC-007')
    expect(lines[1]).toContain('192.168.27.60')
    // 第一行不该再套一层括号把码和原因包起来
    expect(lines[0]).not.toContain('LC-SPC-007')
  })

  it('原因为空时说明未记录，而不是留半个冒号', () => {
    const task = makeTask({ error_code: 'LC-SPC-007', error_message: '' })
    const found = findDuplicateFailure([task], makeKey())!
    const text = buildDuplicateNotice(found)
    expect(text).toContain('未记录失败原因')
    expect(text).not.toMatch(/：\s*$/)
  })
})
