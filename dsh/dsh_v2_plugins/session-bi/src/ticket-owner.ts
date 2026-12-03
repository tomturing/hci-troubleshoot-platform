import { createCipheriv, createHash } from 'node:crypto'

export interface TicketOwnerConfig {
  readonly appStoreUrl: string
  readonly clientId: string
  readonly clientSecret: string
  readonly iv: string
  readonly icareApp: string
  readonly icareSecret: string
  readonly timeoutMs: number
}

interface JsonObject {
  readonly [key: string]: unknown
}

/** 通过 iCare 开放接口查询工单责任人。 */
export class TicketOwnerClient {
  private readonly baseUrl: string

  constructor(private readonly config: TicketOwnerConfig) {
    this.baseUrl = config.appStoreUrl.trim().replace(/\/+$/u, '')
  }

  get enabled(): boolean {
    return Boolean(
      this.baseUrl
      && this.config.clientId.trim()
      && this.config.clientSecret
      && this.config.iv
      && this.config.icareApp.trim()
      && this.config.icareSecret,
    )
  }

  async lookup(ticketId: string): Promise<string | undefined> {
    if (!this.enabled) return undefined
    const accessToken = await this.getAccessToken()
    const body = JSON.stringify({ code: ticketId })
    const timestamp = Math.floor(Date.now() / 1000).toString()
    const requestToken = md5(`${this.config.icareApp}${this.config.icareSecret}${timestamp}${md5(body)}`)
    const url = new URL(`${this.baseUrl}/icare/api/sf-icare-openapi/openapi/questionManage/getQuestionDetailList`)
    url.search = new URLSearchParams({ app: this.config.icareApp, time: timestamp, token: requestToken }).toString()

    const response = await fetchWithTimeout(url, this.config.timeoutMs, {
      method: 'POST',
      headers: { Authorization: accessToken, 'Content-Type': 'application/json' },
      body,
    })
    const result = await readJson(response, '查询工单责任人')
    if (result.code !== 0) throw new Error(`查询工单责任人失败：${String(result.msg ?? result.code)}`)

    const rows = asObject(result.rows)
    const records = Array.isArray(rows?.rows) ? rows.rows : []
    const record = records.find(item => asObject(item)?.id === ticketId) ?? records[0]
    const responsiblePerson = asObject(record)?.personLiable
    return typeof responsiblePerson === 'string' && responsiblePerson.trim()
      ? responsiblePerson.trim()
      : undefined
  }

  private async getAccessToken(): Promise<string> {
    const timestamp = Date.now().toString()
    const content = JSON.stringify({ clientId: this.config.clientId, timesstamp: timestamp })
    const loginCode = encryptLoginCode(content, this.config.clientSecret, this.config.iv)
    const url = new URL(`${this.baseUrl}/api/api-auth/oauth/get/jwttoken`)
    url.search = new URLSearchParams({ loginCode, clientId: this.config.clientId }).toString()
    const response = await fetchWithTimeout(url, this.config.timeoutMs, { method: 'POST' })
    const result = await readJson(response, '获取工单接口访问令牌')
    if (result.code !== 0) throw new Error(`获取工单接口访问令牌失败：${String(result.msg ?? result.code)}`)
    const token = asObject(result.rows)?.access_token
    if (typeof token !== 'string' || !token.trim()) throw new Error('获取工单接口访问令牌失败：响应中没有 access_token')
    return token
  }
}

/** 与 Python 示例保持一致：AES-CBC、PKCS7 填充、URL-safe Base64。 */
export function encryptLoginCode(text: string, secret: string, iv: string): string {
  const key = Buffer.from(secret, 'utf8')
  const ivBytes = Buffer.from(iv, 'utf8')
  if (![16, 24, 32].includes(key.length)) throw new Error('工单接口 client secret 必须编码为 16/24/32 字节')
  if (ivBytes.length !== 16) throw new Error('工单接口 iv 必须编码为 16 字节')
  const cipher = createCipheriv(`aes-${key.length * 8}-cbc`, key, ivBytes)
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return encrypted.toString('base64').replaceAll('+', '-').replaceAll('/', '_')
}

export function md5(value: string): string {
  return createHash('md5').update(value, 'utf8').digest('hex')
}

async function fetchWithTimeout(url: URL, timeoutMs: number, init: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response
  } finally {
    clearTimeout(timer)
  }
}

async function readJson(response: Response, action: string): Promise<JsonObject> {
  let value: unknown
  try {
    value = await response.json()
  } catch (error) {
    throw new Error(`${action}失败：响应不是合法 JSON`, { cause: error })
  }
  const object = asObject(value)
  if (object === undefined) throw new Error(`${action}失败：响应不是 JSON 对象`)
  return object
}

function asObject(value: unknown): JsonObject | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as JsonObject
    : undefined
}
