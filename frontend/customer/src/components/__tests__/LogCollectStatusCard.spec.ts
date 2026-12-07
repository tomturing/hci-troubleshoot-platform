/**
 * LogCollectStatusCard 单测：LC-INSTALL-010 专属「重新安装」入口。
 *
 * 这个入口不与 acliFailure 安装卡共用状态：工具已装好、只是插件没落盘，
 * 复用安装卡会谎报"工具未安装"。这里锁死显示条件与事件契约。
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { ElButton, ElTag } from 'element-plus'
import LogCollectStatusCard from '@/components/LogCollectStatusCard.vue'

function mountCard(
  code: string | null,
  showDiagnosis = true,
  reinstalling = false,
  reinstallApplied = false,
) {
  return mount(LogCollectStatusCard, {
    props: { variant: 'result', code, showDiagnosis, reinstalling, reinstallApplied },
    // 该组件单独挂载时没有面板的全局组件注册，显式注册按钮才能断言原生 button。
    global: { components: { ElButton, ElTag } },
  })
}

function reinstallButton(wrapper: ReturnType<typeof mountCard>) {
  return wrapper.findAll('button').find((button) => button.text().includes('重新安装'))
}

describe('LogCollectStatusCard - 插件不完整重新安装入口', () => {
  it('LC-INSTALL-010 显示「重新安装」，点击抛出 reinstall 事件', async () => {
    const wrapper = mountCard('LC-INSTALL-010')
    const button = reinstallButton(wrapper)
    expect(button).toBeTruthy()
    expect(wrapper.text()).toContain('清空集群节点的插件目录并重新分发')
    await button!.trigger('click')
    expect(wrapper.emitted('reinstall')).toHaveLength(1)
  })

  it('LC-INSTALL-011（插件目录空间不足）同样给「重新安装」入口', async () => {
    // 011 与 010 是同一个处置动作：清空间后重装。少了这个码，
    // 空间不足的现场会在诊断卡上看到"重新安装"建议却点不到按钮。
    const wrapper = mountCard('LC-INSTALL-011')
    const button = reinstallButton(wrapper)
    expect(button).toBeTruthy()
    await button!.trigger('click')
    expect(wrapper.emitted('reinstall')).toHaveLength(1)
  })

  it('其它错误码不显示该入口', () => {
    expect(reinstallButton(mountCard('LC-EXEC-003'))).toBeUndefined()
    expect(reinstallButton(mountCard(null))).toBeUndefined()
  })

  it('诊断卡隐藏时不显示该入口（避免成功态残留错误码误显示）', () => {
    expect(reinstallButton(mountCard('LC-INSTALL-010', false))).toBeUndefined()
  })

  it('重新安装进行中按钮置灰，杜绝并发点击', () => {
    const button = reinstallButton(mountCard('LC-INSTALL-010', true, true))
    expect(button).toBeTruthy()
    expect(button!.attributes('disabled')).toBeDefined()
  })

  it('失败已被之后的成功重装处理过：撤掉按钮并说明为何诊断仍在', () => {
    const wrapper = mountCard('LC-INSTALL-010', true, false, true)
    // 关键断言：不能再给按钮。插件已落盘时再点一次会全集群清空重发。
    expect(reinstallButton(wrapper)).toBeUndefined()
    // 撤按钮必须给出解释，否则用户以为功能丢了、或以为修复没生效
    expect(wrapper.text()).toContain('完成过一次强制重装')
    expect(wrapper.text()).toContain('重新收集')
  })

  it('reinstallApplied 只影响 LC-INSTALL-010 入口，不影响诊断本身', () => {
    const wrapper = mountCard('LC-INSTALL-010', true, false, true)
    // 诊断信息（错误码、原因）照旧展示：这是历史事实，不能因为重装过就抹掉
    expect(wrapper.text()).toContain('LC-INSTALL-010')
  })
})

// 只测字典不够：用户看到的是状态卡里渲染出来的诊断卡。这里把两个下载类
// 错误码挂到真实组件上，验证「谁该负责」的文案确实到了页面上。
describe('LogCollectStatusCard - 官方源下载 502 的用户可见文案', () => {
  it('LC-INSTALL-012 指向客户机代理直连，不再让用户盲目重试', () => {
    const text = mountCard('LC-INSTALL-012').text()
    expect(text).toContain('LC-INSTALL-012')
    expect(text).toContain('本机代理或出口网关拦截安装包下载')
    expect(text).toContain('直连')
    expect(text).toContain('HTTP_PROXY')
    expect(text).not.toContain('安装包源返回异常状态，请稍后重试')
  })

  it('LC-INSTALL-003 要求先按链路事实定责，不直接归咎下载源', () => {
    const text = mountCard('LC-INSTALL-003').text()
    expect(text).toContain('LC-INSTALL-003')
    expect(text).toContain('proxy_mode')
    expect(text).toContain('LC-INSTALL-012')
    expect(text).not.toContain('安装包源返回异常状态，请稍后重试')
  })
})
