const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { Readable } = require('node:stream')
const { spawn } = require('node:child_process')
const { startDiagnostics, rotate } = require('../heap-diagnostics.cjs')

test('snapshot admission skips unsafe memory pressure and never invokes the serializer', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-heap-admit-'))
  let invoked = false
  const handle = startDiagnostics({ directory, maxFiles: 3, maxBytes: 1024 }, {
    admitted: () => false, noReadyFile: true,
    snapshot: () => { invoked = true; return Readable.from(['{}']) },
  })
  try {
    assert.equal(await handle.capture('test'), false)
    assert.equal(invoked, false)
    assert.equal(fs.readdirSync(directory).length, 0)
  } finally { handle.stop(); fs.rmSync(directory, { recursive: true, force: true }) }
})

test('snapshots publish atomically, obey count/byte retention and are rate limited', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-heap-retain-'))
  const config = { directory, maxFiles: 2, maxBytes: 100 }
  for (let index = 0; index < 3; index += 1) {
    const file = path.join(directory, `Heap.${index}.heapsnapshot`)
    fs.writeFileSync(file, 'x'.repeat(40))
    fs.utimesSync(file, index + 1, index + 1)
  }
  assert.deepEqual(rotate(config), { bytes: 80, count: 2 })
  const handle = startDiagnostics(config, {
    admitted: () => true, noReadyFile: true, snapshot: () => Readable.from(['{"snapshot":{}}']),
  })
  try {
    assert.equal(await handle.capture('test'), true)
    assert.equal(await handle.capture('test'), false)
    const files = fs.readdirSync(directory)
    assert.equal(files.some(file => file.endsWith('.partial')), false)
    assert.equal(files.includes('.capture-lock'), false)
    assert.ok(files.length <= 2)
    assert.ok(files.reduce((sum, file) => sum + fs.statSync(path.join(directory, file)).size, 0) <= 100)
    const latest = files.find(file => fs.readFileSync(path.join(directory, file), 'utf8').startsWith('{'))
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory, latest), 'utf8')), { snapshot: {} })
  } finally { handle.stop(); fs.rmSync(directory, { recursive: true, force: true }) }
})

test('oversized snapshots clean their partial output and lock', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-heap-size-'))
  const handle = startDiagnostics({ directory, maxFiles: 2, maxBytes: 10 }, {
    admitted: () => true, noReadyFile: true, snapshot: () => Readable.from(['x'.repeat(100)]),
  })
  try {
    assert.equal(await handle.capture('test'), false)
    assert.deepEqual(fs.readdirSync(directory), [])
  } finally { handle.stop(); fs.rmSync(directory, { recursive: true, force: true }) }
})

test('entrypoint terminates its own DSH child after a safe diagnostic attempt', { timeout: 25000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-entrypoint-'))
  const home = path.join(root, 'home')
  const token = path.join(root, 'token')
  fs.mkdirSync(token)
  fs.writeFileSync(path.join(root, 'dsh'), '#!/usr/bin/env node\nconsole.log("dsh web: http://localhost/?token=test");setInterval(()=>{},1000)\n', { mode: 0o755 })
  const child = spawn('sh', ['-c', 'umask 077; exec sh "$1"', 'sh', path.resolve(__dirname, '../docker-entrypoint.sh')], {
    env: { ...process.env, PATH: root + path.delimiter + process.env.PATH, NODE_OPTIONS: '',
      DSH_HOME: home, TOKEN_DIR: token, DSH_PLUGIN_PACKAGES: '', DSH_PROFILE_PATCH_SOURCE: '',
      DSH_SKILL_ADMIN_ENABLED: 'false', DSH_SEED_SKILLS: '', DSH_SEED_GLOBAL_INSTRUCTIONS: 'false',
      DSH_HEAP_SNAPSHOT_ON_TERM: 'true', DSH_HEAP_DIAGNOSTICS_MODULE: path.resolve(__dirname, '../heap-diagnostics.cjs') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', data => { output += data.toString() })
  child.stderr.on('data', data => { output += data.toString() })
  const exited = new Promise(resolve => child.once('exit', code => resolve(code)))
  try {
    for (let attempt = 0; attempt < 100 && !fs.existsSync(path.join(token, 'token')); attempt += 1) await new Promise(resolve => setTimeout(resolve, 50))
    assert.equal(fs.statSync(path.join(token, 'token')).mode & 0o777, 0o644)
    assert.ok(fs.existsSync(path.join(token, 'heap-snapshot-ready')), output)
    child.kill('SIGTERM')
    assert.equal(await exited, 143)
    assert.match(output, /dsh_heap_snapshot_(completed|skipped)/)
    const files = fs.readdirSync(path.join(home, 'heap-snapshots')).filter(name => name.endsWith('.heapsnapshot'))
    for (const file of files) assert.ok(JSON.parse(fs.readFileSync(path.join(home, 'heap-snapshots', file), 'utf8')).snapshot)
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL')
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('入口等待超过 120 次轮询后仍捕获 token，并允许 sidecar 读取', { timeout: 20000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-delayed-token-'))
  const home = path.join(root, 'home')
  const tokenDir = path.join(root, 'token')
  const marker = path.join(root, 'warned')
  fs.mkdirSync(tokenDir)
  fs.writeFileSync(path.join(root, 'sleep'), '#!/bin/sh\nexec /bin/sleep 0.01\n', { mode: 0o755 })
  fs.writeFileSync(path.join(root, 'dsh'),
    '#!/usr/bin/env node\nconst fs = require("node:fs"); const timer = setInterval(() => { if (!fs.existsSync(process.env.TOKEN_DELAY_MARKER)) return; clearInterval(timer); console.log("dsh web: http://localhost/?token=late"); setInterval(() => {}, 1000) }, 10)\n',
    { mode: 0o755 })
  const child = spawn('sh', ['-c', 'umask 077; exec sh "$1"', 'sh', path.resolve(__dirname, '../docker-entrypoint.sh')], {
    env: { ...process.env, PATH: root + path.delimiter + process.env.PATH, NODE_OPTIONS: '',
      DSH_HOME: home, TOKEN_DIR: tokenDir, DSH_PLUGIN_PACKAGES: '', DSH_PROFILE_PATCH_SOURCE: '',
      DSH_SKILL_ADMIN_ENABLED: 'false', DSH_SEED_SKILLS: '', DSH_SEED_GLOBAL_INSTRUCTIONS: 'false',
      DSH_HEAP_SNAPSHOT_ON_TERM: 'false', TOKEN_DELAY_MARKER: marker },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  let output = ''
  child.stdout.on('data', data => { output += data.toString() })
  child.stderr.on('data', data => {
    output += data.toString()
    if (output.includes('120s 内未捕获 launch token') && !fs.existsSync(marker)) fs.writeFileSync(marker, '')
  })
  const exited = new Promise(resolve => child.once('exit', code => resolve(code)))
  try {
    const tokenFile = path.join(tokenDir, 'token')
    for (let attempt = 0; attempt < 300 && !fs.existsSync(tokenFile); attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    assert.match(output, /120s 内未捕获 launch token，继续等待上游就绪/)
    assert.equal(fs.readFileSync(tokenFile, 'utf8'), 'late')
    assert.equal(fs.statSync(tokenFile).mode & 0o777, 0o644)
    child.kill('SIGTERM')
    assert.equal(await exited, 143)
  } finally {
    try { process.kill(-child.pid, 'SIGKILL') } catch {}
    fs.rmSync(root, { recursive: true, force: true })
  }
})
