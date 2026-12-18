// resolveApiErrorMessage / resolveRequestError 纯逻辑单测：
// 确保后端结构化 detail 不再被渲染成 [object Object]，422 校验数组不再产生空弹框。
import { describe, expect, it } from 'vitest'
import { resolveApiErrorMessage, resolveRequestError } from '../apiError'

describe('resolveApiErrorMessage', () => {
  it('detail 为字符串时直接返回', () => {
    expect(resolveApiErrorMessage({ detail: '服务未就绪' }, 503)).toBe('服务未就绪')
  })

  it('detail 对象优先取 message（回归：不再出现 [object Object]）', () => {
    const errData = {
      detail: {
        code: 'SIGNAL_ALL_REJECTED',
        message: '模型产出的 4 条候选信号全部未通过契约/门禁校验',
        review: { issues: [{ message: '无关问题' }] },
      },
    }
    expect(resolveApiErrorMessage(errData, 422)).toBe('模型产出的 4 条候选信号全部未通过契约/门禁校验')
  })

  it('detail 对象无 message 时回退到 review.issues 文案', () => {
    const errData = {
      detail: {
        code: 'SIGNAL_REVIEW_BLOCKED',
        review: { issues: [{ message: '画像变更后正反例不再通过' }, { message: '命令不在 catalog' }] },
      },
    }
    expect(resolveApiErrorMessage(errData, 422)).toBe('画像变更后正反例不再通过；命令不在 catalog')
  })

  it('detail 对象既无 message 也无 issues 文案时 JSON 兜底', () => {
    const errData = { detail: { code: 'X', retryable: true } }
    expect(resolveApiErrorMessage(errData, 422)).toBe(JSON.stringify(errData.detail))
  })

  it('空/缺失 detail 回退到 HTTP 状态码', () => {
    expect(resolveApiErrorMessage({}, 500)).toBe('HTTP 500')
    expect(resolveApiErrorMessage(undefined, 0)).toBe('HTTP 0')
    expect(resolveApiErrorMessage({ detail: '   ' }, 404)).toBe('HTTP 404')
  })

  it('detail 为 FastAPI 422 校验数组时压成可读文案（回归：不再空弹框）', () => {
    const errData = {
      detail: [
        {
          type: 'value_error',
          loc: ['body', 'items', 1],
          msg: 'Value error, copy 条目必须是绝对路径（以 / 开头）',
          ctx: { error: 'copy 条目必须是绝对路径（以 / 开头）' },
          input: { action: 'copy', path: 'cat /proc/cmdline', category: 'log' },
        },
      ],
    }
    expect(resolveApiErrorMessage(errData, 422)).toBe('copy 条目必须是绝对路径（以 / 开头）')
  })

  it('校验数组多条报错去重后按序拼接', () => {
    const errData = {
      detail: [
        { msg: 'Value error, path 不能为空', ctx: { error: 'path 不能为空' } },
        { msg: 'Value error, path 不能为空', ctx: { error: 'path 不能为空' } },
        { msg: 'Value error, script 只允许脚本文件名' },
      ],
    }
    expect(resolveApiErrorMessage(errData, 422)).toBe('path 不能为空；script 只允许脚本文件名')
  })

  it('校验数组无可提取文案时用自定义兜底', () => {
    expect(resolveApiErrorMessage({ detail: [{ type: 'x' }] }, 422, '校验失败')).toBe('校验失败')
  })
})

describe('resolveRequestError', () => {
  it('优先用共享拦截器压好的 error.message', () => {
    const error = {
      message: 'copy 条目必须是绝对路径（以 / 开头）',
      response: { status: 422, data: { detail: [{ msg: '原始数组' }] } },
    }
    expect(resolveRequestError(error, '校验失败')).toBe('copy 条目必须是绝对路径（以 / 开头）')
  })

  it('error.message 是 axios 通用文案时下钻响应体 422 数组', () => {
    const error = {
      message: 'Request failed with status code 422',
      response: {
        status: 422,
        data: {
          detail: [
            { msg: 'Value error, copy 条目必须是绝对路径（以 / 开头）', ctx: { error: 'copy 条目必须是绝对路径（以 / 开头）' } },
          ],
        },
      },
    }
    expect(resolveRequestError(error, '校验失败')).toBe('copy 条目必须是绝对路径（以 / 开头）')
  })

  it('无响应体且 message 为空时用兜底文案', () => {
    expect(resolveRequestError({ message: '' }, '校验失败')).toBe('校验失败')
    expect(resolveRequestError(undefined, '校验失败')).toBe('校验失败')
  })
})
