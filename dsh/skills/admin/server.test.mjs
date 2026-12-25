/**
 * DSH 技能管理服务测试（node --test）
 *
 * 覆盖的是"热编辑 + 版本管理"最容易出错的边界：
 * - 现场目录必须被接管成基线版本，否则只读展示没有版本可比；
 * - 保存必须产生新快照且现场立即变化（热生效的前提）；
 * - 回滚必须把旧快照完整物化，不能残留新版本文件；
 * - 未开播种的实例（DSH-V2）必须拒绝一切写入；
 * - 路径穿越、frontmatter 名称不一致、删除生效版本必须被拦截。
 */

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'server.mjs')

/** 写一个最小可用的技能包，frontmatter 版本号可控。 */
async function writeSkill(home, name, version, scriptBody = '#!/bin/sh\necho v1\n') {
  const dir = path.join(home, 'skills', name)
  await fs.mkdir(path.join(dir, 'scripts'), { recursive: true })
  await fs.writeFile(
    path.join(dir, 'SKILL.md'),
    ['---', `name: ${name}`, 'description: 测试技能', 'user-invocable: true', 'disable-model-invocation: true', 'metadata:', `  version: ${version}`, '---', '', '# 测试技能', ''].join('\n'),
    'utf8',
  )
  await fs.writeFile(path.join(dir, 'scripts', 'run.sh'), scriptBody, { mode: 0o755 })
  return dir
}

/** 启动一个被测服务；端口交给内核分配，从启动日志里读回真实端口。 */
async function startServer(home, seeds) {
  const child = spawn(process.execPath, [SERVER], {
    env: {
      ...process.env,
      DSH_HOME: home,
      DSH_SEED_SKILLS: seeds,
      DSH_SKILL_ADMIN_PORT: '0',
      DSH_SKILL_ADMIN_HOST: '127.0.0.1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const port = await new Promise((resolve, reject) => {
    let buffer = ''
    const timer = setTimeout(() => reject(new Error('技能管理服务启动超时')), 10_000)
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      for (const line of buffer.split('\n')) {
        if (!line.includes('dsh_skill_admin_started')) continue
        try {
          const parsed = JSON.parse(line)
          clearTimeout(timer)
          resolve(parsed.port)
        } catch {
          /* 半行继续等 */
        }
      }
    })
    child.stderr.on('data', (chunk) => {
      process.stderr.write(`[server] ${chunk}`)
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`技能管理服务提前退出：${code}`))
    })
  })
  return { child, base: `http://127.0.0.1:${port}` }
}

async function call(base, method, pathname, body) {
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

let workdir
let home
let server

before(async () => {
  workdir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-skill-admin-'))
  home = path.join(workdir, 'home')
  await writeSkill(home, 'ai-troubleshoot', '1.0.0')
  server = await startServer(home, 'ai-troubleshoot')
})

after(async () => {
  server?.child.kill('SIGKILL')
  await fs.rm(workdir, { recursive: true, force: true })
})

test('现场目录被接管为基线版本并可只读展示', async () => {
  const list = await call(server.base, 'GET', '/skills')
  assert.equal(list.status, 200)
  const skill = list.body.skills.find((item) => item.name === 'ai-troubleshoot')
  assert.ok(skill)
  assert.equal(skill.enabled, true)
  assert.equal(skill.status, 'active')
  assert.equal(skill.activeVersion, '1.0.0')
  assert.equal(skill.fileCount, 2)
  assert.equal(skill.drift, false)
  assert.equal(skill.frontmatter.userInvocable, true)
  assert.equal(skill.frontmatter.modelInvocable, false)
})

test('保存文件立即热更新现场并生成新版本', async () => {
  const before = await call(server.base, 'GET', '/skills/ai-troubleshoot')
  const saved = await call(server.base, 'PUT', '/skills/ai-troubleshoot/file', {
    path: 'scripts/run.sh',
    content: '#!/bin/sh\necho v2\n',
    note: '热修脚本',
  })
  assert.equal(saved.status, 200)
  assert.ok(saved.body.savedVersion.startsWith('edit-'))
  assert.equal(saved.body.activeVersion, saved.body.savedVersion)
  assert.notEqual(saved.body.savedVersion, before.body.activeVersion)

  const live = await fs.readFile(path.join(home, 'skills', 'ai-troubleshoot', 'scripts', 'run.sh'), 'utf8')
  assert.match(live, /v2/)

  const detail = await call(server.base, 'GET', '/skills/ai-troubleshoot')
  assert.ok(detail.body.versionsDetail.some((item) => item.version === saved.body.savedVersion))
  assert.equal(detail.body.drift, false)
})

test('SKILL.md 声明的新版本号优先作为版本标识', async () => {
  const saved = await call(server.base, 'PUT', '/skills/ai-troubleshoot/file', {
    path: 'SKILL.md',
    content: ['---', 'name: ai-troubleshoot', 'description: 测试技能（新版）', 'user-invocable: true', 'metadata:', '  version: 1.1.0', '---', '', '# 测试技能 v1.1.0', ''].join('\n'),
    note: '升版',
  })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.savedVersion, '1.1.0')
  assert.equal(saved.body.activeVersion, '1.1.0')
})

test('回滚会把旧版本完整物化，不残留新版本文件', async () => {
  const rolled = await call(server.base, 'POST', '/skills/ai-troubleshoot/activate', { version: '1.0.0' })
  assert.equal(rolled.status, 200)
  assert.equal(rolled.body.activeVersion, '1.0.0')
  const liveScript = await fs.readFile(path.join(home, 'skills', 'ai-troubleshoot', 'scripts', 'run.sh'), 'utf8')
  assert.match(liveScript, /v1/)
  const skillMd = await fs.readFile(path.join(home, 'skills', 'ai-troubleshoot', 'SKILL.md'), 'utf8')
  assert.match(skillMd, /1\.0\.0/)
  assert.equal(rolled.body.drift, false)
})

test('不能删除当前生效版本', async () => {
  const removed = await call(server.base, 'DELETE', '/skills/ai-troubleshoot/versions/1.0.0')
  assert.equal(removed.status, 409)
  assert.equal(removed.body.code, 'active_version')
})

test('路径穿越被拒绝', async () => {
  const escaped = await call(server.base, 'PUT', '/skills/ai-troubleshoot/file', {
    path: '../../etc/passwd',
    content: 'x',
  })
  assert.equal(escaped.status, 400)
  assert.equal(escaped.body.code, 'invalid_path')
})

test('SKILL.md 名称与目录不一致被拒绝', async () => {
  const mismatch = await call(server.base, 'PUT', '/skills/ai-troubleshoot/file', {
    path: 'SKILL.md',
    content: ['---', 'name: other-skill', 'description: x', '---', ''].join('\n'),
  })
  assert.equal(mismatch.status, 400)
  assert.equal(mismatch.body.code, 'invalid_frontmatter')
})

test('现场被外部改动时标记漂移', async () => {
  await fs.appendFile(path.join(home, 'skills', 'ai-troubleshoot', 'SKILL.md'), '\n人工追加\n', 'utf8')
  const detail = await call(server.base, 'GET', '/skills/ai-troubleshoot')
  assert.equal(detail.body.drift, true)
  assert.equal(detail.body.status, 'drift')
})

test('未开播种的实例拒绝写入但允许只读展示', async () => {
  const emptyHome = path.join(workdir, 'offline-home')
  await writeSkill(emptyHome, 'ai-troubleshoot', '1.0.0')
  const offline = await startServer(emptyHome, '')
  try {
    const list = await call(offline.base, 'GET', '/skills')
    assert.equal(list.status, 200)
    assert.equal(list.body.skills[0].enabled, false)
    assert.equal(list.body.skills[0].status, 'disabled')

    const rejected = await call(offline.base, 'PUT', '/skills/ai-troubleshoot/file', {
      path: 'SKILL.md',
      content: 'x',
    })
    assert.equal(rejected.status, 409)
    assert.equal(rejected.body.code, 'skill_not_enabled')
  } finally {
    offline.child.kill('SIGKILL')
  }
})

test('新建多层目录文件会生成版本，删除后清理空目录并再次生成版本', async () => {
  const created = await call(server.base, 'PUT', '/skills/ai-troubleshoot/file', {
    path: 'references/deep/new.md',
    content: '# 新建文件\n',
    note: '新增参考文档',
  })
  assert.equal(created.status, 200)
  const liveFile = path.join(home, 'skills', 'ai-troubleshoot', 'references', 'deep', 'new.md')
  assert.equal(await fs.readFile(liveFile, 'utf8'), '# 新建文件\n')

  const removed = await call(
    server.base,
    'DELETE',
    `/skills/ai-troubleshoot/file?path=${encodeURIComponent('references/deep/new.md')}`,
  )
  assert.equal(removed.status, 200)
  assert.ok(removed.body.deletedVersion.startsWith('delete-'))
  await assert.rejects(fs.access(liveFile))
  await assert.rejects(fs.access(path.dirname(liveFile)))

  const detail = await call(server.base, 'GET', '/skills/ai-troubleshoot')
  assert.ok(detail.body.versionsDetail.some((item) => item.version === removed.body.deletedVersion))
})

test('SKILL.md 作为技能入口不能删除（含归一化变体）', async () => {
  for (const variant of ['SKILL.md', './SKILL.md', 'x/../SKILL.md', '././SKILL.md']) {
    const removed = await call(
      server.base,
      'DELETE',
      `/skills/ai-troubleshoot/file?path=${encodeURIComponent(variant)}`,
    )
    assert.equal(removed.status, 409, `删除变体 ${variant} 应被保护`)
    assert.equal(removed.body.code, 'skill_md_protected')
  }
  await assert.doesNotReject(fs.access(path.join(home, 'skills', 'ai-troubleshoot', 'SKILL.md')))
})

test('技能目录内符号链接不得越界读写删', async () => {
  const outside = path.join(workdir, 'outside')
  await fs.mkdir(outside, { recursive: true })
  const secret = path.join(outside, 'secret.txt')
  await fs.writeFile(secret, 'original', 'utf8')
  const link = path.join(home, 'skills', 'ai-troubleshoot', 'escape-link')
  await fs.symlink(outside, link, 'dir')
  try {
    const saved = await call(server.base, 'PUT', '/skills/ai-troubleshoot/file', {
      path: 'escape-link/secret.txt',
      content: 'overwritten',
    })
    assert.equal(saved.status, 400)
    assert.equal(await fs.readFile(secret, 'utf8'), 'original')

    const removed = await call(
      server.base,
      'DELETE',
      `/skills/ai-troubleshoot/file?path=${encodeURIComponent('escape-link/secret.txt')}`,
    )
    assert.equal(removed.status, 400)
    await assert.doesNotReject(fs.access(secret))
  } finally {
    await fs.rm(link, { force: true })
  }
})
