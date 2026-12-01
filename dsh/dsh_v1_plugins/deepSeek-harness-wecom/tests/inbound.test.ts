import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { detectImageMediaType, inboundContent } from '../src/inbound.js'
import { testConfig } from './fixtures.js'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const cleanup: string[] = []

async function inboundDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'dsh-wecom-inbound-content-'))
  cleanup.push(path)
  return path
}

afterEach(async () => {
  await Promise.all(cleanup.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

describe('detectImageMediaType', () => {
  it('recognizes Harness-supported image formats by magic bytes', () => {
    expect(detectImageMediaType(PNG)).toBe('image/png')
    expect(detectImageMediaType(Buffer.from([0xff, 0xd8, 0xff, 0x01]))).toBe('image/jpeg')
    expect(detectImageMediaType(Buffer.from('GIF89a'))).toBe('image/gif')
    expect(detectImageMediaType(Buffer.from('RIFFxxxxWEBP'))).toBe('image/webp')
    expect(() => detectImageMediaType(Buffer.from('bad'))).toThrow('unrecognized')
  })
})

describe('inboundContent', () => {
  it('parses mixed text and decrypts images through the official SDK', async () => {
    const ref = { attachmentId: 'sha256:wecom', mediaType: 'image/png', bytes: PNG.length, width: 1, height: 1 }
    const saveImage = vi.fn(async () => ref)
    const downloadFile = vi.fn(async () => ({ buffer: PNG, filename: 'input.png' }))
    const ctx = {
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
        saveImage,
      },
    } as never
    const blocks = await inboundContent(ctx, testConfig(), { downloadFile }, {
      msgid: 'm1', aibotid: 'bot', chattype: 'group', chatid: 'g1', from: { userid: 'alice-userid' },
      msgtype: 'mixed',
      mixed: { msg_item: [
        { msgtype: 'text', text: { content: 'hello' } },
        { msgtype: 'image', image: { url: 'https://wecom.test/encrypted', aeskey: 'aes-key' } },
      ] },
    } as never)

    expect(downloadFile).toHaveBeenCalledWith('https://wecom.test/encrypted', 'aes-key')
    expect(saveImage).toHaveBeenCalledWith({ data: PNG, mediaType: 'image/png', name: 'input.png' })
    expect(blocks[0]).toEqual({ type: 'text', text: '[WeCom group message from WeCom user alice-userid]\nhello' })
    expect(blocks[1]).toEqual({ type: 'image', attachment: ref })
  })

  it('stores an image but supplies metadata to a text-only model', async () => {
    const ref = { attachmentId: 'sha256:fallback', mediaType: 'image/png', bytes: PNG.length, width: 1, height: 1 }
    const ctx = {
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
        saveImage: vi.fn(async () => ref),
      },
    } as never
    const blocks = await inboundContent(ctx, testConfig(), {
      downloadFile: vi.fn(async () => ({ buffer: PNG, filename: 'fallback.png' })),
    }, {
      msgid: 'm2', aibotid: 'bot', chattype: 'single', from: { userid: 'u1' }, msgtype: 'image',
      image: { url: 'https://wecom.test/encrypted', aeskey: 'key' },
    } as never, false)

    expect(blocks).toHaveLength(1)
    expect((blocks[0] as { text: string }).text).toContain('sha256:fallback')
    expect((blocks[0] as { text: string }).text).toContain('text-only')
  })

  it('rejects decrypted image bytes over the Harness limit', async () => {
    const ctx = {
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 8, maxImageBytes: 8 },
        saveImage: vi.fn(),
      },
    } as never
    await expect(inboundContent(ctx, testConfig(), {
      downloadFile: vi.fn(async () => ({ buffer: PNG })),
    }, {
      msgid: 'm3', aibotid: 'bot', chattype: 'single', from: { userid: 'u1' }, msgtype: 'image',
      image: { url: 'https://wecom.test/encrypted' },
    } as never)).rejects.toThrow('attachment limit')
  })

  it('downloads and decrypts an inbound file to a model-readable local path', async () => {
    const root = await inboundDirectory()
    const data = Buffer.from('notes from WeCom\n')
    const downloadFile = vi.fn(async () => ({ buffer: data, filename: '../notes.txt' }))
    const ctx = {
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never

    const blocks = await inboundContent(ctx, testConfig({ inboundFileDirectory: root }), { downloadFile }, {
      msgid: 'm-file', aibotid: 'bot', chattype: 'single', from: { userid: 'u-file' }, msgtype: 'file',
      file: { url: 'https://wecom.test/encrypted-file', aeskey: 'file-key' },
    } as never)

    expect(downloadFile).toHaveBeenCalledWith('https://wecom.test/encrypted-file', 'file-key')
    const text = (blocks[0] as { text: string }).text
    expect(text).toContain('WeCom file received: "notes.txt"')
    expect(text).not.toContain('handles text and images only')
    const encodedPath = text.match(/local path ("(?:[^"\\]|\\.)*")/u)?.[1]
    expect(encodedPath).toBeDefined()
    const path = JSON.parse(encodedPath as string) as string
    expect(relative(await realpath(root), path)).not.toMatch(/^\.\./u)
    expect(await readFile(path)).toEqual(data)
  })

  it('downloads a quoted file and enforces the configured inbound limit', async () => {
    const root = await inboundDirectory()
    const ctx = {
      attachments: {
        imageLimits: { maxImagesPerMessage: 4, maxMessageImageBytes: 10_000, maxImageBytes: 10_000 },
      },
    } as never
    const message = {
      msgid: 'm-quote-file', aibotid: 'bot', chattype: 'single', from: { userid: 'u-file' },
      msgtype: 'text', text: { content: '分析引用文件' },
      quote: { msgtype: 'file', file: { url: 'https://wecom.test/quoted-file', aeskey: 'quote-key' } },
    } as never

    await expect(inboundContent(ctx, testConfig({
      inboundFileDirectory: root,
      maxInboundFileBytes: 4,
    }), {
      downloadFile: vi.fn(async () => ({ buffer: Buffer.from('12345'), filename: 'quoted.txt' })),
    }, message)).rejects.toThrow('configured inbound limit is 4 bytes')

    const blocks = await inboundContent(ctx, testConfig({ inboundFileDirectory: root }), {
      downloadFile: vi.fn(async () => ({ buffer: Buffer.from('ok'), filename: 'quoted.txt' })),
    }, message)
    expect((blocks[0] as { text: string }).text).toContain('Quoted WeCom file received')
  })
})
