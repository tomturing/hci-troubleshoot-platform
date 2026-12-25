/**
 * 4443 自适应滑动验证码前端契约：
 * 1. 只有 429 + X-Captcha-Required 才触发求解器；正常请求零干扰；
 * 2. 求解成功后自动重放一次原请求；求解失败则原错误照常上抛；
 * 3. 并发触发共享同一个弹窗 Promise，不重复弹窗。
 */

import { createApiClient, registerCaptchaSolver } from '@hci/shared'
import { AxiosError } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  captchaDialogVisible,
  finishCaptcha,
  solveCaptcha,
} from '@/utils/captchaGate'

afterEach(() => {
  registerCaptchaSolver(null)
  finishCaptcha(false)
  captchaDialogVisible.value = false
})

function makeAdapter(responses: Array<{ status: number; data: unknown; headers?: Record<string, string> }>) {
  let index = 0
  return vi.fn(async (config) => {
    const item = responses[Math.min(index, responses.length - 1)]
    index += 1
    if (item.status >= 400) {
      const response = {
        data: item.data,
        status: item.status,
        statusText: 'Error',
        headers: item.headers || {},
        config,
      }
      throw new AxiosError(
        `Request failed with status code ${item.status}`,
        'ERR_BAD_RESPONSE',
        config,
        undefined,
        response,
      )
    }
    return {
      data: item.data,
      status: item.status,
      statusText: 'OK',
      headers: item.headers || {},
      config,
    }
  })
}

describe('4443 自适应滑块拦截器', () => {
  it('429 + X-Captcha-Required 求解成功后自动重放并拿到结果', async () => {
    const solver = vi.fn().mockResolvedValue(true)
    registerCaptchaSolver(solver)
    const client = createApiClient('/api')
    client.defaults.adapter = makeAdapter([
      { status: 429, data: { code: 'CAPTCHA_REQUIRED' }, headers: { 'x-captcha-required': '1' } },
      { status: 200, data: { case_id: 'Q2026122400001' } },
    ])

    const res = await client.get('/cases/Q2026122400001')
    expect(solver).toHaveBeenCalledTimes(1)
    expect(res.data).toEqual({ case_id: 'Q2026122400001' })
  })

  it('求解失败时原 429 错误照常上抛', async () => {
    registerCaptchaSolver(vi.fn().mockResolvedValue(false))
    const client = createApiClient('/api')
    client.defaults.adapter = makeAdapter([
      { status: 429, data: { code: 'CAPTCHA_REQUIRED' }, headers: { 'x-captcha-required': '1' } },
    ])

    await expect(client.get('/cases/Q2026122400001')).rejects.toMatchObject({
      response: { status: 429 },
    })
  })

  it('普通 429 或无求解器时不触发滑块', async () => {
    const solver = vi.fn().mockResolvedValue(true)
    registerCaptchaSolver(solver)
    const client = createApiClient('/api')
    client.defaults.adapter = makeAdapter([{ status: 429, data: { code: 'RATE_LIMITED' } }])
    await expect(client.get('/cases/Q2026122400001')).rejects.toMatchObject({
      response: { status: 429 },
    })
    expect(solver).not.toHaveBeenCalled()
  })

  it('captchaGate 并发共享一次弹窗，完成后复位', async () => {
    const first = solveCaptcha()
    const second = solveCaptcha()
    expect(first).toBe(second)
    expect(captchaDialogVisible.value).toBe(true)
    finishCaptcha(true)
    await expect(first).resolves.toBe(true)
    expect(captchaDialogVisible.value).toBe(false)
  })
})
