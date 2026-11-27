import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { runDesktop } from '../cli/commands/desktop.mjs'
import { LAUNCHER_PATH, runDesktopSync } from '../cli/commands/desktop-sync.mjs'

let home
let source
let target
const out = []

function seedSource() {
  ;['skills', 'agents', 'rules', 'plugins/marketplaces', 'plugins/cache'].forEach((dir) => mkdirSync(join(source, dir), { recursive: true }))
  ;['CLAUDE.md', 'plugins/installed_plugins.json', 'plugins/known_marketplaces.json', 'plugins/blocklist.json'].forEach((file) =>
    writeFileSync(join(source, file), '{}'),
  )
  writeFileSync(
    join(source, 'settings.json'),
    JSON.stringify({ enabledPlugins: { 'p@m': true }, extraKnownMarketplaces: { m: { source: 'x' } }, permissions: { allow: ['Bash'] } }),
  )
}

const sync = () => runDesktopSync({ home, writeImpl: (text) => out.push(text) })
const printed = () => out.join('')
const targetSettings = () => JSON.parse(readFileSync(join(target, 'settings.json'), 'utf8'))

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'desktop-sync-'))
  source = join(home, '.claude')
  target = join(home, '.claude-magpie-desktop')
  mkdirSync(target, { recursive: true })
  writeFileSync(join(target, 'settings.json'), JSON.stringify({ env: { ANTHROPIC_BASE_URL: 'http://x' }, modelSettings: { opus: 'g' } }))
  seedSource()
  out.length = 0
})

afterEach(() => rmSync(home, { recursive: true, force: true }))

describe('cc-magpie desktop sync', () => {
  it('first run links every shared item and merges the plugin settings, keeping env', () => {
    expect(sync()).toEqual({ status: 0, signal: null })
    expect(readlinkSync(join(target, 'skills'))).toBe(join(source, 'skills'))
    expect(readlinkSync(join(target, 'plugins/cache'))).toBe(join(source, 'plugins/cache'))
    expect(printed().match(/^linked /gm)).toHaveLength(9)
    expect(targetSettings()).toEqual({
      env: { ANTHROPIC_BASE_URL: 'http://x' },
      modelSettings: { opus: 'g' },
      enabledPlugins: { 'p@m': true },
      extraKnownMarketplaces: { m: { source: 'x' } },
    })
    expect(lstatSync(join(target, 'settings.json')).mode & 0o777).toBe(0o600)
    expect(printed()).toContain('Restart Claude Magpie.app')
  })

  it('second run reports every item ok and changes nothing', () => {
    sync()
    const before = readFileSync(join(target, 'settings.json'), 'utf8')
    out.length = 0
    expect(sync()).toEqual({ status: 0, signal: null })
    expect(printed().match(/^ok /gm)).toHaveLength(10)
    expect(printed()).not.toMatch(/^(linked|updated) /m)
    expect(readFileSync(join(target, 'settings.json'), 'utf8')).toBe(before)
  })

  it('never deletes a real file at a target: names it and exits 1, linking the rest', () => {
    writeFileSync(join(target, 'CLAUDE.md'), 'mine')
    expect(sync()).toEqual({ status: 1, signal: null })
    expect(readFileSync(join(target, 'CLAUDE.md'), 'utf8')).toBe('mine')
    expect(printed()).toMatch(new RegExp(`^conflict .*${join(target, 'CLAUDE.md')}`, 'm'))
    expect(readlinkSync(join(target, 'skills'))).toBe(join(source, 'skills'))
  })

  it('skips a shared item whose source does not exist', () => {
    rmSync(join(source, 'rules'), { recursive: true })
    expect(sync()).toEqual({ status: 0, signal: null })
    expect(existsSync(join(target, 'rules'))).toBe(false)
    expect(printed()).toMatch(/^skipped +rules/m)
  })

  it('creates the target settings with mode 0600 when it has none, and writes nothing inside ~/.claude', () => {
    rmSync(join(target, 'settings.json'))
    const sourceSettings = readFileSync(join(source, 'settings.json'), 'utf8')
    chmodSync(source, 0o555)
    try {
      expect(sync()).toEqual({ status: 0, signal: null })
    } finally {
      chmodSync(source, 0o755)
    }
    expect(targetSettings()).toEqual({ enabledPlugins: { 'p@m': true }, extraKnownMarketplaces: { m: { source: 'x' } } })
    expect(readFileSync(join(source, 'settings.json'), 'utf8')).toBe(sourceSettings)
  })

  it('syncs into the folder the Claude Magpie.app launcher names', () => {
    const elsewhere = join(home, 'other-config')
    mkdirSync(join(home, LAUNCHER_PATH, '..'), { recursive: true })
    writeFileSync(join(home, LAUNCHER_PATH), `#!/bin/sh\nexport CLAUDE_CONFIG_DIR='${elsewhere}'\n`)
    sync()
    expect(readlinkSync(join(elsewhere, 'agents'))).toBe(join(source, 'agents'))
    expect(existsSync(join(target, 'agents'))).toBe(false)
  })

  it('is reached through cc-magpie desktop sync', async () => {
    const result = await runDesktop({ args: ['sync'], home, writeImpl: (text) => out.push(text) })
    expect(result).toEqual({ status: 0, signal: null })
    expect(readlinkSync(join(target, 'rules'))).toBe(join(source, 'rules'))
  })

  it('lists sync in the usage text', async () => {
    await expect(runDesktop({ args: ['bogus'], home })).rejects.toThrow('Usage: cc-magpie desktop groups|direct|status|sync')
  })
})
