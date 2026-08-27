// skills/strategy-knowledge/scripts/test/catalog/cmd-reindex.crossFunctionalCount.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../../lib/catalog/cmd-reindex.mjs')
const NODE = process.execPath

function writeArticle(path, type, slug, title) {
  writeFileSync(path,
    `---\ntitle: ${title}\ntype: ${type}\nstatus: published\ntags: [t]\nslug: ${slug}\n---\nbody`)
}

describe('cmd-reindex summary includes cross_functional count (Fix 1)', () => {
  it('summary reports (X domain, Y operational, Z cross_functional) — non-zero XF', () => {
    const kb = mkdtempSync(join(tmpdir(), 'cmd-reindex-xf-'))
    try {
      mkdirSync(join(kb, 'domain'), { recursive: true })
      mkdirSync(join(kb, 'operational'), { recursive: true })
      mkdirSync(join(kb, 'cross_functional'), { recursive: true })
      writeArticle(join(kb, 'domain', 'd1.md'), 'domain', 'd1', 'D1')
      writeArticle(join(kb, 'operational', 'o1.md'), 'operational', 'o1', 'O1')
      writeArticle(join(kb, 'cross_functional', 'x1.md'), 'cross_functional', 'x1', 'X1')
      writeArticle(join(kb, 'cross_functional', 'x2.md'), 'cross_functional', 'x2', 'X2')
      const r = spawnSync(NODE, [CMD, kb], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/Indexed 4 articles \(1 domain, 1 operational, 2 cross_functional\)\./)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('summary reports cross_functional count even when zero XF articles exist', () => {
    const kb = mkdtempSync(join(tmpdir(), 'cmd-reindex-noxf-'))
    try {
      mkdirSync(join(kb, 'domain'), { recursive: true })
      mkdirSync(join(kb, 'operational'), { recursive: true })
      writeArticle(join(kb, 'domain', 'd1.md'), 'domain', 'd1', 'D1')
      writeArticle(join(kb, 'operational', 'o1.md'), 'operational', 'o1', 'O1')
      const r = spawnSync(NODE, [CMD, kb], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/Indexed 2 articles \(1 domain, 1 operational, 0 cross_functional\)\./)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('header comment in cmd-reindex.mjs references cross_functional/ (locked by Q6)', () => {
    const src = readFileSync(CMD, 'utf8')
    expect(src).toMatch(/cross_functional/)
  })
})
