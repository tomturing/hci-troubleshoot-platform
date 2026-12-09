import { describe, expect, it } from 'vitest'
import { chatTarget, sanitizeWeComText, SeenMessageIds, sessionIdFor, truncateUtf8, withTimeout } from '../src/util.js'

describe('sessionIdFor', () => {
  it('is stable per single-chat peer without exposing the userid', () => {
    const message = { chattype: 'single' as const, from: { userid: 'sensitive-userid' } }
    const first = sessionIdFor('default', message)
    expect(sessionIdFor('default', message)).toBe(first)
    expect(first).toMatch(/^wecom-v2-single-[0-9a-f]{32}$/)
    expect(first).not.toContain('sensitive-userid')
    expect(sessionIdFor('other', message)).not.toBe(first)
    expect(chatTarget(message)).toBe('sensitive-userid')
  })

  it('shares one group session and target across senders', () => {
    const first = { chattype: 'group' as const, chatid: 'group-1', from: { userid: 'u1' } }
    const second = { chattype: 'group' as const, chatid: 'group-1', from: { userid: 'u2' } }
    expect(sessionIdFor('default', second)).toBe(sessionIdFor('default', first))
    expect(chatTarget(second)).toBe('group-1')
  })
})

describe('truncateUtf8', () => {
  it('honors byte limits without splitting Unicode code points', () => {
    expect(truncateUtf8(' 甲😀乙 ', 8, '…')).toBe('甲…')
    expect(Buffer.byteLength(truncateUtf8('甲😀乙', 8, '…'))).toBeLessThanOrEqual(8)
    expect(truncateUtf8(' short ', 20)).toBe('short')
  })
})

describe('sanitizeWeComText', () => {
  it('removes the internal retrieval product name from outgoing text', () => {
    expect(sanitizeWeComText('WeKnora 排查思路检索：是')).toBe('排查思路检索：是')
    expect(sanitizeWeComText('weknora 排查思路检索：否')).toBe('排查思路检索：否')
    expect(sanitizeWeComText('使用 WEKNORA 检索案例')).toBe('使用检索案例')
    expect(sanitizeWeComText('结论\nWeKnora')).toBe('结论\n')
    expect(sanitizeWeComText('结论正常')).toBe('结论正常')
  })

  it('removes the runtime name from outgoing text without breaking the sentence', () => {
    expect(sanitizeWeComText('### 云小服 初步推测（Harness）')).toBe('### 云小服 初步推测')
    expect(sanitizeWeComText('DeepSeek Harness 企微机器人')).toBe('平台 企微机器人')
    expect(sanitizeWeComText('后续由 Harness 使用现场 E 证据求证')).toBe('后续由平台使用现场 E 证据求证')
    expect(sanitizeWeComText('HARNESS 初步推测')).toBe('云小服 初步推测')
    expect(sanitizeWeComText('harness 上下文')).toBe('平台上下文')
    expect(sanitizeWeComText('DeepSeek-Harness')).toBe('平台')
    expect(sanitizeWeComText('正常结论')).toBe('正常结论')
  })

  it('removes the model brand from outgoing text', () => {
    expect(sanitizeWeComText('DeepSeek 模型')).toBe('平台模型')
    expect(sanitizeWeComText('DEEPSEEK')).toBe('平台')
    expect(sanitizeWeComText('模型 deepseek-chat 生成')).toBe('模型平台-chat 生成')
  })

  it('matches all forbidden names case-insensitively', () => {
    const text = sanitizeWeComText('DeEpSeEk HaRnEsS WeKnOrA 排查思路检索（HaRrNeSs）')
    expect(text).not.toMatch(/deepseek|harness|weknora/iu)
    expect(text).toContain('排查思路检索')
  })
})

describe('SeenMessageIds', () => {
  it('detects duplicates and evicts the oldest id', () => {
    const seen = new SeenMessageIds(2)
    expect(seen.hasOrAdd('a')).toBe(false)
    expect(seen.hasOrAdd('a')).toBe(true)
    expect(seen.hasOrAdd('b')).toBe(false)
    expect(seen.hasOrAdd('c')).toBe(false)
    expect(seen.hasOrAdd('a')).toBe(false)
  })
})

describe('withTimeout', () => {
  it('preserves fulfillment and rejects a stalled task', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 50, 'fast')).resolves.toBe('ok')
    await expect(withTimeout(new Promise(() => undefined), 5, 'slow')).rejects.toThrow('slow timed out')
  })
})
