import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { isUnder, normalizePath } from '../src/execution-router.js'
import { Config } from '../index.js'

describe('remote-ssh-router 基础契约', () => {
  it('默认配置指向容器内只读运行时与马来只读目录', () => {
    const cfg = Config({})
    assert.equal(cfg.sshAlias, 'my-acli')
    assert.equal(cfg.mountRoot, '/home/dsh/remote-mounts/my/tickets')
    assert.equal(cfg.remoteTicketsRoot, '/sf/tickets')
    assert.equal(cfg.sshProfileDir, '/opt/dsh-ssh-runtime')
    assert.equal(cfg.permissionMode, 'read-only')
  })

  it('路径前缀匹配能精准区分深圳本地与马来占位目录', () => {
    const mountRoot = normalizePath('/home/dsh/remote-mounts/my/tickets')
    assert.equal(isUnder(mountRoot, normalizePath('/home/dsh/remote-mounts/my/tickets/Q2026120500203')), true)
    assert.equal(isUnder(mountRoot, normalizePath('/home/dsh/workspaces/Q2026120500203/sess-1')), false)
    assert.equal(isUnder(mountRoot, normalizePath('/data/tickets/Q2026120500203')), false)
  })
})
