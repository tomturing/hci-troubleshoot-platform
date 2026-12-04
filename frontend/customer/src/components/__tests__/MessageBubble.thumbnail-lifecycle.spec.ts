import { shallowMount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/stores/chat', () => ({ useChatStore: () => ({ conversationId: 'conv-thumbnail', messages: [] }) }))

async function mountBubble() {
  const component = (await import('../MessageBubble.vue')).default
  return shallowMount(component, { props: { message: {
    id: 'thumbnail', role: 'assistant', content: '', timestamp: new Date(),
    metadata: { kind: 'tool_result', toolName: 'qkv_vm_console', artifactId: 'artifact-1' },
  } as any } })
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('截图资源生命周期', () => {
  it('卸载时取消请求并回收已分配的 Blob URL', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:thumbnail')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const fetch = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['image']) })
    vi.stubGlobal('fetch', fetch)
    const wrapper = await mountBubble()
    const vm = wrapper.vm as unknown as { vmConsoleThumbnail(id: string): string }
    vm.vmConsoleThumbnail('artifact-1')
    await flushPromises()
    expect(create).toHaveBeenCalledOnce()
    const signal = fetch.mock.calls[0][1].signal as AbortSignal
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
    expect(revoke).toHaveBeenCalledWith('blob:thumbnail')
  })

  it('卸载后的迟到响应不能重新分配 Blob URL', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:late')
    let finish!: (value: Blob) => void
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: () => new Promise<Blob>(resolve => { finish = resolve }) }))
    const wrapper = await mountBubble()
    ;(wrapper.vm as unknown as { vmConsoleThumbnail(id: string): string }).vmConsoleThumbnail('artifact-1')
    await flushPromises()
    wrapper.unmount()
    finish(new Blob(['late']))
    await flushPromises()
    expect(create).not.toHaveBeenCalled()
  })
})
