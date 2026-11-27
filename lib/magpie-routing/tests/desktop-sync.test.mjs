import { describe, expect, it } from 'vitest'

import { mergeSettings, parseConfigDir, planLinks, SHARED_ITEMS } from '../desktop-sync.mjs'

const SRC = '/home/u/.claude'
const DST = '/home/u/.claude-magpie-desktop'
const state = (overrides = {}) =>
  SHARED_ITEMS.map((name) => ({ name, sourceExists: true, target: { kind: 'missing' }, ...overrides[name] }))

describe('SHARED_ITEMS', () => {
  it('lists exactly the shared skills, agents, rules, CLAUDE.md and plugin files', () => {
    expect(SHARED_ITEMS).toEqual([
      'skills',
      'agents',
      'rules',
      'CLAUDE.md',
      'plugins/installed_plugins.json',
      'plugins/known_marketplaces.json',
      'plugins/marketplaces',
      'plugins/cache',
      'plugins/blocklist.json',
    ])
  })
})

describe('planLinks', () => {
  it('links every missing target to its source', () => {
    const plan = planLinks(state(), SRC, DST)
    expect(plan.every(({ action }) => action === 'link')).toBe(true)
    expect(plan[4]).toEqual({
      name: 'plugins/installed_plugins.json',
      action: 'link',
      source: `${SRC}/plugins/installed_plugins.json`,
      target: `${DST}/plugins/installed_plugins.json`,
    })
  })

  it('reports a link that already points at its source as ok', () => {
    const plan = planLinks(state({ skills: { target: { kind: 'link', linkTo: `${SRC}/skills` } } }), SRC, DST)
    expect(plan[0].action).toBe('ok')
  })

  it('skips an item whose source does not exist', () => {
    const plan = planLinks(state({ rules: { sourceExists: false } }), SRC, DST)
    expect(plan[2].action).toBe('skipped')
  })

  it('reports a real file, a directory or a foreign link at a target as a conflict', () => {
    const plan = planLinks(
      state({
        'CLAUDE.md': { target: { kind: 'file' } },
        agents: { target: { kind: 'dir' } },
        skills: { target: { kind: 'link', linkTo: '/elsewhere/skills' } },
      }),
      SRC,
      DST,
    )
    expect(plan.filter(({ action }) => action === 'conflict').map(({ name }) => name)).toEqual(['skills', 'agents', 'CLAUDE.md'])
    expect(plan[0].detail).toContain('/elsewhere/skills')
  })
})

describe('mergeSettings', () => {
  it('copies only enabledPlugins and extraKnownMarketplaces, keeping every other target key', () => {
    const target = { env: { A: '1' }, modelSettings: { opus: 'x' }, enabledPlugins: { old: true } }
    const source = { enabledPlugins: { p: true }, extraKnownMarketplaces: { m: {} }, permissions: { allow: [] }, env: { B: '2' } }
    expect(mergeSettings(target, source)).toEqual({
      env: { A: '1' },
      modelSettings: { opus: 'x' },
      enabledPlugins: { p: true },
      extraKnownMarketplaces: { m: {} },
    })
    expect(target.enabledPlugins).toEqual({ old: true })
  })

  it('leaves a target key alone when the source does not have it', () => {
    expect(mergeSettings({ extraKnownMarketplaces: { m: {} } }, { enabledPlugins: {} })).toEqual({
      extraKnownMarketplaces: { m: {} },
      enabledPlugins: {},
    })
  })
})

describe('parseConfigDir', () => {
  it('reads CLAUDE_CONFIG_DIR from the launcher, quoted or not', () => {
    expect(parseConfigDir("#!/bin/sh\nexport CLAUDE_CONFIG_DIR='/Users/a/.cfg dir'\nexe=x\n")).toBe('/Users/a/.cfg dir')
    expect(parseConfigDir('CLAUDE_CONFIG_DIR="/x/y"\n')).toBe('/x/y')
    expect(parseConfigDir('export CLAUDE_CONFIG_DIR=/x/z\n')).toBe('/x/z')
  })

  it('returns null when the launcher sets no folder', () => {
    expect(parseConfigDir('#!/bin/sh\nexec claude\n')).toBeNull()
  })
})
