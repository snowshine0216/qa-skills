// skills/strategy-knowledge/scripts/test/fuse/cmd-fuse.requiresValue.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../../lib/fuse/cmd-fuse.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-fuse-rv-'))
  writeFileSync(join(kb, '_catalog.json'),
    JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
  return kb
}

const FLAGS = ['--source', '--run', '--fuse-output']

describe('cmd-fuse argparse hardening (ADR-0005)', () => {
  for (const flag of FLAGS) {
    it(`${flag} at end of args exits 2 with "${flag} requires a value"`, () => {
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag],
          { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })
  }

  it('AC-EU-1 (Q4 unification): missing --source / --run entirely exits 2 (was 1)', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb],
        { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--source and --run/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('canary: downstream IO failure ("missing manifest") still exits 1, not 2', () => {
    // Replicates the existing cmd-fuse.test.mjs case but as an explicit assertion
    // that the argparse/runtime split holds after refactor.
    const kb = mkdtempSync(join(tmpdir(), 'cmd-fuse-canary-'))
    writeFileSync(join(kb, '_catalog.json'),
      JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
    const rawDir = join(kb, 'raw', 'qa-browser-test', 'BCIN-2681')
    mkdirSync(rawDir, { recursive: true })
    const fuseOutFile = join(rawDir, 'llm_fuse_output.md')
    writeFileSync(fuseOutFile, 'content')
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-2681',
        '--fuse-output', fuseOutFile,
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(1)
      expect(r.stderr).toMatch(/missing manifest/i)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})
