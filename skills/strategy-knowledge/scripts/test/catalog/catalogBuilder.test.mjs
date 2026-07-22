// skills/strategy-knowledge/scripts/test/catalog/catalogBuilder.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildCatalog } from '../../lib/catalog/catalogBuilder.mjs'

function makeKbRoot() {
  return mkdtempSync(join(tmpdir(), 'catalog-builder-xf-'))
}

describe('catalogBuilder — cross_functional scan (AC-CB-1, AC-CB-2)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('scans knowledge/cross_functional/ alongside domain/ and operational/', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'xf-reentry.md'),
      '---\ntype: cross_functional\ntitle: Reentry\n---\nbody')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    expect(catalog.entries[0].type).toBe('cross_functional')
    expect(catalog.entries[0].body_path).toBe('cross_functional/xf-reentry.md')
    expect(warnings).toEqual([])
  })

  it('tolerates a missing cross_functional/ directory silently (no warning)', async () => {
    // No cross_functional/ on disk.
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'a.md'),
      '---\ntype: domain\ntitle: A\n---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    expect(warnings).toEqual([])
  })
})

describe('catalogBuilder — unrecognized type warning (AC-CB-3)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('warns on an unrecognized frontmatter type and falls back to subdir name', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'x.md'),
      '---\ntype: not_a_real_type\ntitle: X\n---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    expect(catalog.entries[0].type).toBe('cross_functional') // fell back to subdir
    expect(catalog.entries[0].type).not.toBe('not_a_real_type') // AC-T-6 (004): coercion contract pinned — raw typo MUST NOT pass through to catalog entry
    expect(warnings.some(w => w.includes('cross_functional/x.md') && w.includes('not_a_real_type'))).toBe(true)
  })
})

describe('catalogBuilder — backward compat content_hash invariant (AC-CB-4)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('produces identical entries + content_hash for a domain+operational-only tree (no cross_functional dir present)', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    mkdirSync(join(kb, 'operational'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\ntags: [t]\n---\nbody d')
    writeFileSync(join(kb, 'operational', 'o.md'),
      '---\ntype: operational\ntitle: O\ntags: [t]\n---\nbody o')
    const { catalog } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(2)
    expect(catalog.entries.map(e => e.slug).sort()).toEqual(['d', 'o'])
    expect(catalog.content_hash).toMatch(/^[a-f0-9]{32}$/)
    // Re-run on the same tree → same hash (determinism).
    const { catalog: again } = await buildCatalog(kb)
    expect(again.content_hash).toBe(catalog.content_hash)
  })
})

describe('catalogBuilder — slug collision warning (AC-CB-5)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('emits a warning naming both body_paths and still indexes both entries', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'foo.md'),
      '---\ntype: domain\ntitle: D-foo\n---\n')
    writeFileSync(join(kb, 'cross_functional', 'foo.md'),
      '---\ntype: cross_functional\ntitle: X-foo\n---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries.filter(e => e.slug === 'foo')).toHaveLength(2)
    const collisionWarning = warnings.find(w => w.includes('foo') && w.includes('domain/foo.md') && w.includes('cross_functional/foo.md'))
    expect(collisionWarning).toBeTruthy()
    // Deterministic scan order: domain before cross_functional.
    const idxs = catalog.entries.map((e, i) => ({ p: e.body_path, i })).filter(x => x.p.endsWith('foo.md'))
    expect(idxs[0].p).toBe('domain/foo.md')
    expect(idxs[1].p).toBe('cross_functional/foo.md')
  })
})

describe('catalogBuilder — underscore-prefix exclusion (AC-FS-3)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('excludes _template.md and any other _-prefixed .md from the catalog', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', '_template.md'),
      '---\ntype: cross_functional\ntitle: Template\n---\n')
    writeFileSync(join(kb, 'cross_functional', '_template_cross_cut_ac.md'),
      '---\ntype: cross_functional\ntitle: Template2\n---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(0)
    expect(warnings).toEqual([])
  })
})
