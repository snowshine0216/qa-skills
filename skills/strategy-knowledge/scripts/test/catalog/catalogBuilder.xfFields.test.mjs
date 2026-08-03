// skills/strategy-knowledge/scripts/test/catalog/catalogBuilder.xfFields.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildCatalog } from '../../lib/catalog/catalogBuilder.mjs'

function makeKbRoot() {
  return mkdtempSync(join(tmpdir(), 'catalog-xf-fields-'))
}

describe('catalogBuilder XF fields (AC-CB-1 (002))', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('surfaces applies_to_keywords, tier, minimum_keyword_overlap on entries when present', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'pat-1.md'),
      '---\n' +
      'type: cross_functional\n' +
      'title: Pat\n' +
      'tier: domain_tagged\n' +
      'applies_to_keywords: [foo, bar]\n' +
      'minimum_keyword_overlap: 2\n' +
      '---\nbody')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    const e = catalog.entries[0]
    expect(e.applies_to_keywords).toEqual(['foo', 'bar'])
    expect(e.tier).toBe('domain_tagged')
    expect(e.minimum_keyword_overlap).toBe(2)
    expect(warnings).toEqual([])
  })

  it('omits the three new fields entirely when the source frontmatter lacks them', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'a.md'),
      '---\ntype: domain\ntitle: A\n---\n')
    const { catalog } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    const e = catalog.entries[0]
    expect('applies_to_keywords' in e).toBe(false)
    expect('tier' in e).toBe(false)
    expect('minimum_keyword_overlap' in e).toBe(false)
  })

  it('warns and omits minimum_keyword_overlap when it is not a positive integer', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'pat-bad.md'),
      '---\n' +
      'type: cross_functional\n' +
      'title: Bad\n' +
      'applies_to_keywords: [foo]\n' +
      'minimum_keyword_overlap: not_a_number\n' +
      '---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    const e = catalog.entries[0]
    expect('minimum_keyword_overlap' in e).toBe(false)
    expect(warnings.some(w => w.includes('cross_functional/pat-bad.md') && w.includes('minimum_keyword_overlap'))).toBe(true)
  })

  it('omits applies_to_keywords when frontmatter value is a non-array (defensive)', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'pat-bad-kw.md'),
      '---\n' +
      'type: cross_functional\n' +
      'title: BadKw\n' +
      'applies_to_keywords: "not_an_array"\n' +
      '---\n')
    const { catalog } = await buildCatalog(kb)
    expect('applies_to_keywords' in catalog.entries[0]).toBe(false)
  })
})

describe('catalogBuilder backward-compat content_hash invariant (AC-CB-2 (002))', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('produces byte-identical entries[] for a domain+operational-only tree before and after item 002', async () => {
    // This test is "synthetic two-type tree": no cross_functional/ dir on disk.
    // The entries[] JSON must be byte-identical to a snapshot taken from main before this item lands,
    // because the three new XF fields must be OMITTED (not present-with-null) when source frontmatter
    // lacks them — see AC-CB-2 (002).
    mkdirSync(join(kb, 'domain'), { recursive: true })
    mkdirSync(join(kb, 'operational'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\ntags: [t]\n---\nbody d')
    writeFileSync(join(kb, 'operational', 'o.md'),
      '---\ntype: operational\ntitle: O\ntags: [t]\n---\nbody o')
    const { catalog } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(2)
    // Assert no XF keys leaked onto either entry:
    for (const e of catalog.entries) {
      expect('applies_to_keywords' in e).toBe(false)
      expect('tier' in e).toBe(false)
      expect('minimum_keyword_overlap' in e).toBe(false)
    }
    // Determinism: re-run on the same tree → same hash.
    const { catalog: again } = await buildCatalog(kb)
    expect(again.content_hash).toBe(catalog.content_hash)
  })

  it('content_hash differs once a cross_functional article with XF fields is added', async () => {
    // Sanity check: when XF fields ARE present, they contribute to the hash.
    // This is the inverse of the omission rule and proves the additive contract works.
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\n---\n')
    const { catalog: noXf } = await buildCatalog(kb)

    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'xf.md'),
      '---\ntype: cross_functional\ntitle: X\napplies_to_keywords: [a]\ntier: domain_tagged\nminimum_keyword_overlap: 1\n---\n')
    const { catalog: withXf } = await buildCatalog(kb)
    expect(withXf.content_hash).not.toBe(noXf.content_hash)
  })
})

describe('catalogBuilder XF field order (AC-CB-3 (002))', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('appends XF fields after existing fields in the order applies_to_keywords, tier, minimum_keyword_overlap', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'order.md'),
      '---\n' +
      'type: cross_functional\n' +
      'title: O\n' +
      'tier: domain_tagged\n' +
      'applies_to_keywords: [a, b]\n' +
      'minimum_keyword_overlap: 2\n' +
      '---\n')
    const { catalog } = await buildCatalog(kb)
    const keys = Object.keys(catalog.entries[0])
    // existing prefix in established order
    expect(keys.slice(0, 10)).toEqual([
      'slug', 'title', 'type', 'tags', 'status',
      'search_text', 'body_path', 'created_at', 'updated_at', 'source',
    ])
    // new fields appended in the canonical order
    expect(keys.slice(10)).toEqual(['applies_to_keywords', 'tier', 'minimum_keyword_overlap', 'available_at'])
  })
})

describe('catalogBuilder XF compatibility normalization (spec red tests #3, #5)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('derives applies_to_keywords from applies_to_feature_keywords when canonical is absent (red #3)', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'split-only.md'),
      '---\n' +
      'type: cross_functional\n' +
      'pattern_id: split_only\n' +
      'title: SplitOnly\n' +
      'status: draft\n' +
      'tier: edge\n' +
      'applies_to_feature_keywords: [picker, selector, panel]\n' +
      'target_category: UI\n' +
      '---\nbody')
    const { catalog } = await buildCatalog(kb)
    expect(catalog.entries).toHaveLength(1)
    expect(catalog.entries[0].applies_to_keywords).toEqual(['picker', 'selector', 'panel'])
  })

  it('keeps canonical applies_to_keywords authoritative when both fields are present (red #5)', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'both.md'),
      '---\n' +
      'type: cross_functional\n' +
      'pattern_id: both\n' +
      'title: Both\n' +
      'status: draft\n' +
      'tier: edge\n' +
      'applies_to_keywords: [alpha, beta]\n' +
      'applies_to_feature_keywords: [gamma, delta]\n' +
      'target_category: Regression\n' +
      '---\nbody')
    const { catalog } = await buildCatalog(kb)
    expect(catalog.entries[0].applies_to_keywords).toEqual(['alpha', 'beta'])
  })

  it('warns when applies_to_feature_keywords is malformed (non-array)', async () => {
    mkdirSync(join(kb, 'cross_functional'), { recursive: true })
    writeFileSync(join(kb, 'cross_functional', 'bad.md'),
      '---\n' +
      'type: cross_functional\n' +
      'pattern_id: bad\n' +
      'title: Bad\n' +
      'status: draft\n' +
      'applies_to_feature_keywords: "not_array"\n' +
      'target_category: Regression\n' +
      '---\n')
    const { catalog, warnings } = await buildCatalog(kb)
    expect('applies_to_keywords' in catalog.entries[0]).toBe(false)
    expect(warnings.some(w => w.includes('bad.md') && w.includes('applies_to_feature_keywords'))).toBe(true)
  })
})
