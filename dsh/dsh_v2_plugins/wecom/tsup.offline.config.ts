import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  outDir: 'dist-offline',
  format: ['esm'],
  platform: 'node',
  target: 'es2024',
  clean: true,
  sourcemap: true,
  splitting: false,
  shims: true,
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  noExternal: [
    '@deepseek-ai/schemastery',
    '@wecom/aibot-node-sdk',
  ],
})
