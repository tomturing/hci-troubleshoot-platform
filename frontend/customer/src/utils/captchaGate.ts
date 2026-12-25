/**
 * 4443 自适应滑动验证码门控（单例）。
 *
 * 仅在网关返回 429 + X-Captcha-Required: 1 时由 shared axios 拦截器触发；
 * 多个并发请求同时被挑战时共享同一个 Promise，只弹一次滑块。
 */

import { ref } from 'vue'
import { registerCaptchaSolver } from '@hci/shared'

export const captchaDialogVisible = ref(false)

let pending: Promise<boolean> | null = null
let resolver: ((ok: boolean) => void) | null = null

export function solveCaptcha(): Promise<boolean> {
  if (pending) return pending
  captchaDialogVisible.value = true
  pending = new Promise<boolean>((resolve) => {
    resolver = resolve
  }).finally(() => {
    pending = null
    resolver = null
  })
  return pending
}

export function finishCaptcha(ok: boolean): void {
  captchaDialogVisible.value = false
  resolver?.(ok)
}

export function installCaptchaGate(): void {
  registerCaptchaSolver(solveCaptcha)
}

export function uninstallCaptchaGate(): void {
  registerCaptchaSolver(null)
}
