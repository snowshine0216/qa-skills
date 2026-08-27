// skills/strategy-knowledge/scripts/test/retrieval/cmd-retrieve.requiresValue.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../../lib/retrieval/cmd-retrieve.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-retrieve-rv-'))
  mkdirSync(join(kb, 'domain'), { recursive: true })
  return kb
}

const FLAGS = ['--query', '--limit', '--type', '--exclude-type', '--keywords', '--min-overlap']

describe('cmd-retrieve argparse hardening (ADR-0005)', () => {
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

    it(`${flag} followed by another flag exits 2 with "(got '<flag>')"`, () => {
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag, '--json'],
          { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value \\(got '--json'\\)`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })
  }

  it('--help text mentions ADR-0002 atomic tokenization', () => {
    const r = spawnSync(NODE, [CMD, '--help'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/ADR-0002/)
    expect(r.stdout).toMatch(/personal-view/)
  })

  it('AC-K-4: --query "" exits 2 with the empty-value diagnostic', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', ''],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--query requires a value \(got ''\)/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})
