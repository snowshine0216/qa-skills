// skills/strategy-knowledge/scripts/test/retrieval/cmd-list.crossFunctionalCount.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../../lib/retrieval/cmd-list.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-list-xf-'))
  writeFileSync(join(kb, '_catalog.json'), JSON.stringify({
    schema_version: 1, content_hash: 'x',
    entries: [
      { slug: 'd1', title: 'D1', type: 'domain', status: 'published', tags: [] },
      { slug: 'o1', title: 'O1', type: 'operational', status: 'published', tags: [] },
      { slug: 'o2', title: 'O2', type: 'operational', status: 'published', tags: [] },
      { slug: 'x1', title: 'X1', type: 'cross_functional', status: 'published', tags: [] },
      { slug: 'x2', title: 'X2', type: 'cross_functional', status: 'published', tags: [] },
      { slug: 'x3', title: 'X3', type: 'cross_functional', status: 'published', tags: [] },
    ],
  }))
  return kb
}

describe('cmd-list summary includes cross_functional breakdown when unfiltered (Q8/A)', () => {
  it('unfiltered call shows (X domain, Y operational, Z cross_functional) breakdown', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/6 articles \(1 domain, 2 operational, 3 cross_functional\)/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('--type cross_functional preserves existing (type: cross_functional) shape (Q8/A asymmetry)', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--type', 'cross_functional'],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      // Asymmetric: breakdown only when unfiltered; filtered call keeps existing shape.
      expect(r.stdout).toMatch(/3 articles \(type: cross_functional\)/)
      expect(r.stdout).not.toMatch(/1 domain, 2 operational/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('--help advertises --type cross_functional (locked by Q6)', () => {
    const r = spawnSync(NODE, [CMD, '--help'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/cross_functional/)
  })
})
