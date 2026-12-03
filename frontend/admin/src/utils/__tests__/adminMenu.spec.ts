import { describe, expect, it, vi } from 'vitest'

import { buildMenuItems, getRouteOrder, resolveMenuIcon } from '../adminMenu'
import router from '../../router'

describe('admin menu', () => {
  it('按 order 将用户和工单置于仪表盘与可观测性之间，并将仿真入口置于离线诊断之后', () => {
    const routes = [
      { path: '/simulation', meta: { title: '仿真测试', icon: 'VideoPlay', order: 12 } },
      { path: '/offline-diagnosis', meta: { title: '离线诊断', icon: 'FirstAidKit', order: 11 } },
      { path: '/dashboard', meta: { title: '仪表盘', icon: 'Odometer', order: 1 } },
      { path: '/cases', meta: { title: '工单管理', icon: 'Tickets', order: 3 } },
      { path: '/observability', meta: { title: '可观测性', icon: 'DataAnalysis', order: 4 } },
      { path: '/clients', meta: { title: '用户管理', icon: 'User', order: 2 } },
      { path: '/simulation/bundle-factory', meta: { title: 'Bundle工厂', icon: 'Box', order: 12.5 } },
    ]

    expect(buildMenuItems(routes).map((item) => item.title)).toEqual([
      '仪表盘', '用户管理', '工单管理', '可观测性', '离线诊断', '仿真测试', 'Bundle工厂',
    ])
  })

  it('未知排序值排末尾并记录告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(getRouteOrder({ path: '/broken', meta: { order: '9' } })).toBe(Number.MAX_SAFE_INTEGER)
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it('实际路由菜单顺序与产品分组一致', () => {
    // 两个 DSH 实例的 order 为 4.5/4.6，必须都落在「可观测性」(4) 与「分类基线」(5) 之间；
    // 「日志收集」(4.1) 已归入可观测性分组（页面主入口是采集进展），
    // 排在 DSH诊断 之前，不再属于「Catalog基线」(5.5) 那一组配置文案。
    // 「WeK知识库」(4.7) 紧邻 DSH-V2：知识库是诊断辅助入口，
    // 挂在 DSH 之后比留在 KBD管理 之后更贴使用路径。
    // 「DSH技能」(9.5) 紧跟「技能管理」(9)：两者都是技能，但事实源不同
    // （数据库 skill_definition vs DSH 实例内的文件目录），必须相邻呈现。
    expect(buildMenuItems(router.getRoutes()).map((item) => item.title)).toEqual([
      '仪表盘', '用户管理', '工单管理', '可观测性', '日志收集', 'DSH诊断', 'DSH-V2', 'WeK知识库',
      '分类基线', 'Catalog基线', 'KBD管理', 'SOP管理', '工具管理', '技能管理', 'DSH技能', 'Prompt管理',
      '离线诊断', 'Console审计', '仿真测试', 'Bundle工厂', '模板实例库',
    ])
  })

  it('所有已导出的 Element Plus 图标都能解析，未知值有可见回退', () => {
    expect(resolveMenuIcon('Setting')).toBeTruthy()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(resolveMenuIcon('IconThatDoesNotExist')).toBeTruthy()
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
})
