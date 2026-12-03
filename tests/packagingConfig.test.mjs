import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

test('packaging: package.json, electron.vite.config.mjs, and forge.config.mjs are consistent', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'))
  assert.equal(pkg.main, './dist/main/index.js')
  assert.ok(pkg.scripts?.package?.includes('electron-forge package'))
  assert.ok(pkg.scripts?.make?.includes('electron-forge make'))
  assert.equal(pkg.config?.forge, './forge.config.mjs')

  // Renderer-only dependencies bundled by Vite must not stay in runtime dependencies
  assert.ok(pkg.dependencies?.['font-list'])
  assert.equal(pkg.dependencies?.['monaco-editor'], undefined)
  assert.equal(pkg.dependencies?.['prettier'], undefined)

  const viteCfg = await import('../electron.vite.config.mjs')
  assert.equal(viteCfg.default.main.build.outDir, 'dist/main')
  assert.equal(viteCfg.default.preload.build.outDir, 'dist/preload')
  assert.equal(viteCfg.default.renderer.build.outDir, 'dist/renderer')

  const forgeMod = await import('../forge.config.mjs')
  const forgeCfg = forgeMod.default
  assert.equal(forgeCfg.packagerConfig.name, 'Silicon')
  assert.equal(forgeCfg.packagerConfig.appBundleId, 'com.silicon.app')
  assert.equal(forgeCfg.packagerConfig.asar?.unpack, '**/node_modules/font-list/**')
  assert.ok(Array.isArray(forgeCfg.packagerConfig.extraResource))
  assert.ok(forgeCfg.packagerConfig.extraResource.includes('./resources/icon.ico'))
  assert.ok(forgeCfg.packagerConfig.extraResource.includes('./resources/icon.png'))

  // Ensure internal spec, dev caches, & source folders are ignored from packaged app.asar
  const ignores = forgeCfg.packagerConfig.ignore
  assert.ok(Array.isArray(ignores))
  for (const sample of ['/src', '/notebook-app', '/tests', '/scripts', '/out', '/node_modules/.vite']) {
    assert.ok(
      ignores.some((re) => re instanceof RegExp && re.test(sample)),
      `Expected ignore rule to exclude ${sample}`
    )
  }

  // Ensure Makers and FusesPlugin are configured
  const makerNames = forgeCfg.makers.map((m) => m.name)
  assert.ok(makerNames.includes('@electron-forge/maker-squirrel'))
  assert.ok(makerNames.includes('@electron-forge/maker-zip'))
  assert.ok(makerNames.includes('@electron-forge/maker-deb'))
  assert.ok(makerNames.includes('@electron-forge/maker-rpm'))

  assert.ok(Array.isArray(forgeCfg.plugins) && forgeCfg.plugins.length >= 1)
  const fusesPlugin = forgeCfg.plugins.find((p) => p?.name === 'fuses')
  assert.ok(fusesPlugin, 'Expected FusesPlugin in forge.config.mjs plugins')
})
