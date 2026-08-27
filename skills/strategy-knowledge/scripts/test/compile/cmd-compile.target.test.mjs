// skills/strategy-knowledge/scripts/test/compile/cmd-compile.target.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../../lib/compile/cmd-compile.mjs')
const NODE = process.execPath

function setupKb() {
  const root = mkdtempSync(join(tmpdir(), 'cmd-compile-target-'))
  const kb = join(root, 'kb')
  mkdirSync(join(kb, 'raw', 'qa-browser-test', 'BCIN-1'), { recursive: true })
  mkdirSync(join(kb, 'operational'), { recursive: true })
  writeFileSync(join(kb, 'raw', 'qa-browser-test', 'BCIN-1', 'lessons_learned.md'), '# x')
  writeFileSync(join(kb, '_catalog.json'),
    JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
  return { root, kb }
}

describe('cmd-compile --target gate (AC-CC-1..6, AC-T-3)', () => {
  it('AC-CC-2 + AC-CC-5: --target cross_functional exits 2 with stderr message before any side effect', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
        '--target', 'cross_functional',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--target cross_functional is not writable via compile')
      expect(r.stderr).toContain('qa-plan-gap-miner')
      expect(r.stderr).toContain('ADR-0001')
      // No manifest must have been written.
      const rawRunDir = join(kb, 'raw', 'qa-browser-test', 'BCIN-1')
      const files = readdirSync(rawRunDir)
      expect(files.includes('spawn_manifest_compile.json')).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-CC-4: --target foo exits 2 with the canonical "must be one of" message', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
        '--target', 'foo',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--target must be one of domain, operational, cross_functional')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-CC-1 + AC-CC-3: --target domain proceeds and emits a manifest as before', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
        '--target', 'domain',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-CC-1 + AC-CC-3: --target operational proceeds and emits a manifest', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
        '--target', 'operational',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-CC-1: absence of --target preserves today\'s behavior (manifest emitted, exit 0)', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-CC-6: --help documents --target with the accepted values and the rejection rule', () => {
    const r = spawnSync(NODE, [CMD, '--help'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/--target/)
    expect(r.stdout).toMatch(/cross_functional/)
    // Documents the rejection
    expect(r.stdout.toLowerCase()).toMatch(/reject|not writable|gap-miner/)
  })

  it('AC-EV-1: --target at end of args exits 2 with "--target requires a value"', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
        '--target',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--target requires a value/)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-EV-2: --target followed by another flag exits 2 with "(got \'--source\')"', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--target', '--source', 'qa-browser-test', '--run', 'BCIN-1',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--target requires a value \(got '--source'\)/)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-EU-1 (Q4 exit-code unification): missing --source / --run exits 2 (was 1)', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb],
        { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--source and --run are required/)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
