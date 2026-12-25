const assert = require('node:assert/strict')
const test = require('node:test')

let workspaceDescent

async function loadHelper() {
  workspaceDescent ??= (await import('../patch-workspace-files.mjs')).workspaceDescent
  return workspaceDescent
}

test('工作区内软链接的 POSIX 目录按词法路径保留工作区相对路径', async () => {
  const descent = await loadHelper()
  assert.equal(descent('/workspaces/session', '/workspaces/session/logs'), 'logs')
  assert.equal(descent('/workspaces/session', '/workspaces/session/logs/2026'), 'logs/2026')
  assert.equal(descent('/workspaces/session', '/workspaces/session'), '')
})

test('绝对越界路径和词法穿越路径仍被拒绝', async () => {
  const descent = await loadHelper()
  assert.equal(descent('/workspaces/session', '/data/tickets/Q1'), undefined)
  assert.equal(descent('/workspaces/session', '/workspaces/session/../other'), undefined)
  assert.equal(descent('/workspaces/session', '/workspaces/session/logs/../../other'), undefined)
})

test('工作区内软链接的 Windows 目录支持盘符大小写和分隔符', async () => {
  const descent = await loadHelper()
  assert.equal(descent('C:\\workspaces\\session', 'c:/workspaces/session/logs'), 'logs')
  assert.equal(descent('C:\\workspaces\\session', 'C:\\data\\tickets'), undefined)
})
