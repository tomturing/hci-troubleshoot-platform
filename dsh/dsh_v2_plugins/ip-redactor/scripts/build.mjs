import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripTypeScriptTypes } from 'node:module'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const sourceRoot = join(root, 'src')
const outputRoot = join(root, 'lib')

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(entries.map(entry => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? files(path) : [path]
  }))
  return nested.flat()
}

await rm(outputRoot, { recursive: true, force: true })
for (const source of await files(sourceRoot)) {
  if (extname(source) !== '.ts') continue
  const target = join(outputRoot, relative(sourceRoot, source).replace(/\.ts$/, '.js'))
  const typescript = await readFile(source, 'utf8')
  const javascript = stripTypeScriptTypes(typescript, { mode: 'transform' })
    .replace(/(from\s+['"][^'"]+)\.ts(['"])/g, '$1.js$2')
    .replace(/(export\s+[^;]*from\s+['"][^'"]+)\.ts(['"])/g, '$1.js$2')
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, javascript)
}
