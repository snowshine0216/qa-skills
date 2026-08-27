// skills/strategy-knowledge/scripts/test/retrieval/cmd-list.requiresValue.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../../lib/retrieval/cmd-list.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-list-rv-'))
  writeFileSync(join(kb, '_catalog.json'),
    JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
  return kb
}

const FLAGS = ['--type', '--tag', '--status']

describe('cmd-list argparse hardening (ADR-0005)', () => {
  for (const flag of FLAGS) {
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
      // Pick a foreign flag that isn't this one, to demonstrate "stolen by flag".
      const other = flag === '--type' ? '--tag' : '--type'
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
})
