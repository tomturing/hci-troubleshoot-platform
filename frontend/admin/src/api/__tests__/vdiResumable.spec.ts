import { describe, expect, it, vi } from 'vitest'

const transport = vi.hoisted(() => ({ post: vi.fn(), put: vi.fn() }))

vi.mock('@hci/shared', async importOriginal => ({
  ...(await importOriginal<typeof import('@hci/shared')>()),
  createApiClient: () => transport,
}))

const { uploadVdiArchive } = await import('../ticketSync')

describe('VDI 分片续传', () => {
  it('网络失败后重新查询会话，只补传缺失分片', async () => {
    transport.post.mockReset()
    transport.put.mockReset()
    const received = new Set<number>()
    const receipt = { batchId: 'resumable-test', fileCount: 1 }
    transport.post.mockImplementation(async (path: string) => {
      if (path === '/vdi-upload-sessions') return { data: {
        sessionId: 'a'.repeat(32), chunkSize: 4, chunkCount: 3,
        receivedChunks: [...received], status: 'uploading', result: null,
      } }
      if (path.endsWith('/complete')) return { data: { vdi: receipt } }
      throw new Error(`unexpected POST ${path}`)
    })
    let interrupted = false
    transport.put.mockImplementation(async (path: string) => {
      const index = Number(path.split('/').at(-1))
      if (index === 1 && !interrupted) {
        interrupted = true
        throw new Error('Network Error')
      }
      received.add(index)
      return { data: {} }
    })
    const file = new File(['abcdefghij'], 'bundle.zip')
    await expect(uploadVdiArchive('Q2026010100001', file)).rejects.toThrow('Network Error')
    expect([...received]).toEqual([0])
    const progress: number[] = []
    const result = await uploadVdiArchive('Q2026010100001', file, value => progress.push(value.loaded))
    expect(result.batchId).toBe('resumable-test')
    expect(transport.post.mock.calls[0][2]).toEqual({ timeout: 0 })
    expect(transport.put.mock.calls.map(call => call[0].split('/').at(-1))).toEqual(['0', '1', '1', '2'])
    expect(progress[0]).toBe(4)
    expect(progress.at(-1)).toBe(10)
  })
})
