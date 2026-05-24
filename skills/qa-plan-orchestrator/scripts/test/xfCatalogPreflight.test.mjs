import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { reindexXfCatalog } from '../lib/xfCatalogPreflight.mjs'

const REPO_ROOT = resolve(import.meta.dirname, '../../../..')

describe('reindexXfCatalog — success path', () => {
  let kb
  beforeEach(() => {
    kb = mkdtempSync(join(tmpdir(), 'xf-preflight-ok-'))
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'ok.md'),
      '---\ntype: cross_functional\npattern_id: ok\ntitle: OK\nstatus: draft\ntier: edge\napplies_to_keywords: [foo]\napplies_when: feature has X\nskip_if: never\nscenario_template: "Open <name>. Expect Y."\nplaceholders: [name]\nacceptance_invariants: [Y]\ntarget_category: Regression\n---\nbody')
  })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('returns ok: true when reindex succeeds', async () => {
    const r = await reindexXfCatalog({ knowledgeDir: kb, repoRoot: REPO_ROOT, timeoutMs: 30_000 })
    expect(r.ok).toBe(true)
    expect(existsSync(join(kb, '_catalog.json'))).toBe(true)
  })
})

describe('reindexXfCatalog — failure path', () => {
  it('returns ok: false with command, exit code, and stderr excerpt when knowledge dir is missing', async () => {
    const missing = '/no/such/dir/should/not/exist'
    const r = await reindexXfCatalog({ knowledgeDir: missing, repoRoot: REPO_ROOT, timeoutMs: 10_000 })
    expect(r.ok).toBe(false)
    expect(r.command).toContain('cmd-reindex.mjs')
    expect(typeof r.exitCode).toBe('number')
    expect(typeof r.stderrExcerpt).toBe('string')
  })
})
