import { createCipheriv } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { TicketOwnerClient, encryptLoginCode, md5 } from '../src/ticket-owner.js'

describe('TicketOwnerClient', () => {
  it('uses the same AES and MD5 contracts as the iCare Python client', () => {
    const plaintext = '{"clientId":"client","timesstamp":"1"}'
    const cipher = createCipheriv('aes-128-cbc', '1234567890123456', '1234567890123456')
    const expected = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
      .toString('base64').replaceAll('+', '-').replaceAll('/', '_')
    expect(encryptLoginCode(plaintext, '1234567890123456', '1234567890123456')).toBe(expected)
    expect(md5('icare')).toMatch(/^[a-f0-9]{32}$/u)
  })

  it('exchanges a token and records personLiable for the requested ticket', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, rows: { access_token: 'jwt-token' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        code: 0,
        rows: { rows: [{ id: 'Q2026091200031', personLiable: '陈怀86893' }] },
      }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    try {
      const client = new TicketOwnerClient({
        appStoreUrl: 'https://it-gw.sangfor.com/',
        clientId: 'client',
        clientSecret: '1234567890123456',
        iv: '1234567890123456',
        icareApp: 'icare-app',
        icareSecret: 'icare-secret',
        timeoutMs: 1000,
      })

      await expect(client.lookup('Q2026091200031')).resolves.toBe('陈怀86893')
      expect(fetchMock).toHaveBeenCalledTimes(2)
      const loginUrl = new URL(String(fetchMock.mock.calls[0]?.[0]))
      expect(loginUrl.pathname).toBe('/api/api-auth/oauth/get/jwttoken')
      expect(loginUrl.searchParams.get('clientId')).toBe('client')
      const detailRequest = fetchMock.mock.calls[1]?.[1] as RequestInit
      expect(JSON.parse(String(detailRequest.body))).toEqual({ code: 'Q2026091200031' })
      expect((detailRequest.headers as Record<string, string>).Authorization).toBe('jwt-token')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('is disabled until all credentials are present', () => {
    const client = new TicketOwnerClient({
      appStoreUrl: 'https://it-gw.sangfor.com', clientId: '', clientSecret: '', iv: '',
      icareApp: '', icareSecret: '', timeoutMs: 1000,
    })
    expect(client.enabled).toBe(false)
  })
})
