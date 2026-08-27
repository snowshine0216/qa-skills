// skills/strategy-knowledge/scripts/test/ingest/cmd-collect.requiresValue.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../../lib/ingest/cmd-collect.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-collect-rv-'))
  return kb
}

describe('cmd-collect argparse hardening (ADR-0005)', () => {
  for (const flag of ['--source', '--run']) {
    it(`${flag} at end of args exits 2 with "${flag} requires a value"`, () => {
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })

    it(`${flag} followed by another flag exits 2`, () => {
      const other = flag === '--source' ? '--run' : '--source'
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag, other, 'x'],
          { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value \\(got '${other}'\\)`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })
  }

  it('AC-EU-1 (Q4 unification): missing --source / --run entirely exits 2 (was 1)', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--source and --run are required/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})
