#!/usr/bin/env node

import { createHash } from 'node:crypto'
import { chmod, copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(scriptDirectory, '../..')
const manifestPath = join(repositoryRoot, 'dsh/plugin-manifest.json')
const digestFile = '.plugin-digest'

function fail(message) {
  console.error(`[dsh-plugins] ${message}`)
  process.exit(1)
}

function run(command, args, cwd, options = {}) {
  console.log(`[dsh-plugins] ${command} ${args.join(' ')} (${cwd})`)
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    env: { ...process.env, CI: process.env.CI || 'true' },
  })
  if (result.status !== 0) {
    if (options.capture) {
      process.stderr.write(result.stdout || '')
      process.stderr.write(result.stderr || '')
    }
    fail(`${command} 执行失败，退出码 ${result.status ?? 'unknown'}`)
  }
  return result.stdout || ''
}

function parseJsonOutput(output, description) {
  const start = output.indexOf('[')
  const end = output.lastIndexOf(']')
  if (start < 0 || end < start) fail(`${description} 未返回 JSON 数组`)
  try {
    return JSON.parse(output.slice(start, end + 1))
  } catch (error) {
    fail(`${description} 返回非法 JSON：${error.message}`)
  }
}

async function loadManifest() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  if (manifest.schemaVersion !== 1 || !manifest.instances || !manifest.plugins) {
    fail('dsh/plugin-manifest.json 结构非法')
  }
  return manifest
}

function selectedPluginIds(manifest, target) {
  if (!target || target === 'all') return Object.keys(manifest.plugins)
  if (manifest.instances[target]) return [...manifest.instances[target]]
  if (manifest.plugins[target]) return [target]
  fail(`未知插件或实例：${target}`)
}

async function validatePlugin(id, plugin) {
  const source = join(repositoryRoot, plugin.source)
  const packagePath = join(source, 'package.json')
  let packageJson
  try {
    packageJson = JSON.parse(await readFile(packagePath, 'utf8'))
  } catch (error) {
    fail(`${id} 无法读取 package.json：${error.message}`)
  }
  if (packageJson.name !== plugin.packageName) {
    fail(`${id} 包名不一致：manifest=${plugin.packageName}，package.json=${packageJson.name}`)
  }
  const patch = packageJson.dsh?.bundle?.patch
  if (typeof patch !== 'string' || !patch) fail(`${id} 未声明 dsh.bundle.patch`)
  try {
    await stat(join(source, patch))
  } catch {
    fail(`${id} 的 dsh.bundle.patch 文件不存在：${patch}`)
  }
  return { source, packageJson }
}

async function packageFiles(source) {
  const output = run('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], source, { capture: true })
  const result = parseJsonOutput(output, 'npm pack --dry-run')
  const files = result[0]?.files
  if (!Array.isArray(files) || files.length === 0) fail(`${source} 没有可安装文件`)
  return files.map((item) => item.path).filter((path) => path !== digestFile).sort()
}

async function writeDigest(source) {
  const hash = createHash('sha256')
  for (const relativePath of await packageFiles(source)) {
    hash.update(relativePath)
    hash.update('\0')
    hash.update(await readFile(join(source, relativePath)))
    hash.update('\0')
  }
  const digest = hash.digest('hex')
  await writeFile(join(source, digestFile), `${digest}\n`, 'utf8')
  return digest
}

async function buildPlugin(id, plugin) {
  const { source } = await validatePlugin(id, plugin)
  for (const [command, ...args] of plugin.commands || []) run(command, args, source)
  const digest = await writeDigest(source)
  console.log(`[dsh-plugins] ${id} 构建完成，digest=${digest.slice(0, 12)}`)
}

async function materializePlugin(id, plugin, outputRoot) {
  const { source, packageJson } = await validatePlugin(id, plugin)
  const target = join(outputRoot, plugin.runtimePath)
  await rm(target, { recursive: true, force: true })
  await mkdir(target, { recursive: true })
  const files = [...await packageFiles(source), digestFile]
  for (const relativePath of files) {
    const sourceFile = join(source, relativePath)
    const targetFile = join(target, relativePath)
    const sourceStat = await stat(sourceFile)
    await mkdir(dirname(targetFile), { recursive: true })
    await copyFile(sourceFile, targetFile)
    await chmod(targetFile, sourceStat.mode)
  }
  const installedManifest = JSON.parse(await readFile(join(target, 'package.json'), 'utf8'))
  if (installedManifest.name !== packageJson.name || installedManifest.version !== packageJson.version) {
    fail(`${id} 运行目录 manifest 与源码不一致`)
  }
  const sourceDigest = (await readFile(join(source, digestFile), 'utf8')).trim()
  const installedDigest = (await readFile(join(target, digestFile), 'utf8')).trim()
  if (sourceDigest !== installedDigest) fail(`${id} 运行目录摘要与源码不一致`)
  await stat(join(target, installedManifest.main))
  console.log(`[dsh-plugins] ${id} → ${target}`)
}

function optionValue(args, name) {
  const index = args.indexOf(name)
  if (index < 0 || index + 1 >= args.length) return undefined
  return args[index + 1]
}

async function main() {
  const [, , action = 'verify', ...args] = process.argv
  const manifest = await loadManifest()

  if (action === 'packages') {
    const instance = args[0]
    if (!manifest.instances[instance]) fail(`未知实例：${instance || '<empty>'}`)
    const packages = manifest.instances[instance].map((id) => {
      const plugin = manifest.plugins[id]
      if (!plugin) fail(`${instance} 引用了未知插件：${id}`)
      return `file:/opt/dsh-plugins/${plugin.runtimePath}`
    })
    process.stdout.write(`${packages.join(' ')}\n`)
    return
  }

  const target = args.find((item) => !item.startsWith('--') && item !== optionValue(args, '--output')) || 'all'
  const ids = [...new Set(selectedPluginIds(manifest, target))]
  for (const id of ids) {
    if (!manifest.plugins[id]) fail(`manifest 缺少插件：${id}`)
    await validatePlugin(id, manifest.plugins[id])
  }
  if (action === 'verify') {
    console.log(`[dsh-plugins] manifest 校验通过，插件数=${ids.length}`)
    return
  }
  if (action !== 'build' && action !== 'materialize') fail(`未知动作：${action}`)

  for (const id of ids) await buildPlugin(id, manifest.plugins[id])
  if (action === 'materialize') {
    const output = optionValue(args, '--output')
    if (!output) fail('materialize 必须提供 --output')
    const outputRoot = resolve(output)
    await mkdir(outputRoot, { recursive: true })
    for (const id of ids) await materializePlugin(id, manifest.plugins[id], outputRoot)
  }
}

await main()
