// Item 3.5 — consumption-side disjointness + typed parse diagnosis.
//
// Defense in depth for Gap 3. The article's own structural test pins that a value
// is never both confirmed and unconfirmed; this module makes the CONSUMER refuse
// to enumerate an unconfirmed value even if a future article regresses. Neither
// parseCapabilityMatrixStanzas nor expandPerAxisDimensions ever read
// `## Unconfirmed`, so `grid-metric-position:middle` flowed into the spine as
// confirmed and produced unsupported coverage.
//
// It also replaces the old readCapabilityMatrixStanzas, which degraded EVERY
// failure to `[]` — an unreadable or malformed required article was
// indistinguishable from an article with no stanzas.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, symlinkSync, mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  parseUnconfirmedIds,
  subtractUnconfirmedValues,
  readCapabilityMatrixArticle,
  writeCapabilityProjection,
} from '../../lib/capability/capabilityArticle.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cap-article-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }); vi.restoreAllMocks() })

const article = ({ status = 'draft', matrix, unconfirmed = '' } = {}) => `---
title: Capability Matrix — Test
type: domain
tags: [capability-matrix, test]
source: legacy-capability-research/test
status: ${status}
---

Prose.

## Capability matrix

\`\`\`
${matrix}
\`\`\`

## Unconfirmed
${unconfirmed}

## Sources

- KB1 — https://example.invalid (verified 2026-07-13)
`

const MATRIX = `id: metric-data-type
values: Integer | Text | HTML
axes: rows|columns
source: KB1 verified: 2026-07-13

id: grid-metric-position
values: top | bottom
axes: rows|columns
source: KB2 verified: 2026-07-13`

const write = (name, text) => { const p = join(dir, name); writeFileSync(p, text); return p }

describe('parseUnconfirmedIds', () => {
  it('parses <stanzaId>:<value> rows from the bounded ## Unconfirmed section', () => {
    const text = article({ matrix: MATRIX, unconfirmed: '- id: grid-metric-position:middle\n  reason: not enumerated in any legacy source\n- id: metric-data-type:Binary\n  reason: SQL alias type only' })
    expect(parseUnconfirmedIds(text)).toEqual([
      { dimensionId: 'grid-metric-position', value: 'middle' },
      { dimensionId: 'metric-data-type', value: 'Binary' },
    ])
  })

  // The section is BOUNDED: `## Sources` rows are not unconfirmed declarations.
  it('stops at the next "## " heading and never bleeds into ## Sources', () => {
    const text = article({ matrix: MATRIX, unconfirmed: '- id: grid-metric-position:middle\n  reason: r' })
    expect(parseUnconfirmedIds(text).map((u) => u.value)).toEqual(['middle'])
  })

  it('returns [] when there is no ## Unconfirmed section at all', () => {
    expect(parseUnconfirmedIds('## Capability matrix\n```\nid: x\nvalues: a\n```')).toEqual([])
  })

  it('preserves a value containing a colon (splits on the FIRST colon only)', () => {
    const text = article({ matrix: MATRIX, unconfirmed: '- id: xfunc-mode:subtotal:function\n  reason: r' })
    expect(parseUnconfirmedIds(text)).toEqual([{ dimensionId: 'xfunc-mode', value: 'subtotal:function' }])
  })

  it.each([
    ['a malformed row with no colon', '- id: nocolon\n  reason: r'],
    ['a duplicate id', '- id: a:b\n  reason: r\n- id: a:b\n  reason: r2'],
  ])('throws on %s rather than silently dropping it', (_label, unconfirmed) => {
    expect(() => parseUnconfirmedIds(article({ matrix: MATRIX, unconfirmed }))).toThrow(/CAPABILITY_UNCONFIRMED_/)
  })

  it('is pure — never logs', () => {
    const spies = ['log', 'warn', 'error'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    parseUnconfirmedIds(article({ matrix: MATRIX, unconfirmed: '- id: a:b\n  reason: r' }))
    for (const s of spies) expect(s).not.toHaveBeenCalled()
  })
})

describe('subtractUnconfirmedValues', () => {
  const stanzas = [
    { id: 'metric-data-type', values: ['Integer', 'Text', 'HTML'], axes: ['rows', 'columns'], source: 'KB1' },
    { id: 'grid-metric-position', values: ['top', 'middle', 'bottom'], axes: [], source: 'KB2' },
  ]

  it('removes an unconfirmed value from its stanza and reports it', () => {
    const { stanzas: out, diagnostics } = subtractUnconfirmedValues(stanzas, [{ dimensionId: 'grid-metric-position', value: 'middle' }])
    expect(out.find((s) => s.id === 'grid-metric-position').values).toEqual(['top', 'bottom'])
    expect(diagnostics).toEqual([expect.objectContaining({ code: 'CAPABILITY_UNCONFIRMED_OVERLAP', dimensionId: 'grid-metric-position', value: 'middle' })])
  })

  it('leaves stanzas untouched when nothing overlaps (the healthy article)', () => {
    const { stanzas: out, diagnostics } = subtractUnconfirmedValues(stanzas, [{ dimensionId: 'metric-data-type', value: 'Binary' }])
    expect(out).toEqual(stanzas)
    expect(diagnostics).toEqual([])
  })

  it('matches values case/whitespace-insensitively but preserves DISPLAY values', () => {
    const { stanzas: out } = subtractUnconfirmedValues(stanzas, [{ dimensionId: 'metric-data-type', value: '  html ' }])
    expect(out.find((s) => s.id === 'metric-data-type').values).toEqual(['Integer', 'Text'])
  })

  it('reports a stanza emptied by subtraction', () => {
    const { diagnostics } = subtractUnconfirmedValues(
      [{ id: 'x', values: ['only'], axes: [] }], [{ dimensionId: 'x', value: 'only' }])
    expect(diagnostics.map((d) => d.code)).toContain('CAPABILITY_STANZA_EMPTY_AFTER_SUBTRACTION')
  })

  it('does not mutate its inputs', () => {
    const frozen = Object.freeze([Object.freeze({ id: 'x', values: Object.freeze(['a', 'b']), axes: [] })])
    subtractUnconfirmedValues(frozen, [{ dimensionId: 'x', value: 'a' }])
    expect(frozen[0].values).toEqual(['a', 'b'])
  })

  it('is pure — never logs', () => {
    const spies = ['log', 'warn', 'error'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    subtractUnconfirmedValues(stanzas, [{ dimensionId: 'grid-metric-position', value: 'middle' }])
    for (const s of spies) expect(s).not.toHaveBeenCalled()
  })
})

describe('readCapabilityMatrixArticle — typed diagnosis, never a silent []', () => {
  it('reads a healthy draft: post-subtraction stanzas, reviewStatus, contentHash', async () => {
    const p = write('ok.md', article({ matrix: MATRIX, unconfirmed: '- id: metric-data-type:Binary\n  reason: r' }))
    const r = await readCapabilityMatrixArticle(p)
    expect(r.readStatus).toBe('ok')
    expect(r.reviewStatus).toBe('draft')
    expect(r.stanzas.map((s) => s.id)).toEqual(['metric-data-type', 'grid-metric-position'])
    expect(r.contentHash).toMatch(/^[a-f0-9]{64}$/)
  })

  it('subtracts unconfirmed values before returning stanzas (an unconfirmed value can never be consumed)', async () => {
    const p = write('overlap.md', article({
      matrix: 'id: grid-metric-position\nvalues: top | middle | bottom\naxes: -\nsource: KB2',
      unconfirmed: '- id: grid-metric-position:middle\n  reason: r',
    }))
    const r = await readCapabilityMatrixArticle(p)
    expect(r.stanzas[0].values).toEqual(['top', 'bottom'])
    expect(r.diagnostics.map((d) => d.code)).toContain('CAPABILITY_UNCONFIRMED_OVERLAP')
  })

  it('reports reviewStatus reviewed for a promoted article', async () => {
    const p = write('rev.md', article({ status: 'reviewed', matrix: MATRIX }))
    expect((await readCapabilityMatrixArticle(p)).reviewStatus).toBe('reviewed')
  })

  // File existence never promotes an article to trusted — a draft that predates
  // this remediation is still a draft (ADR 0025 §5).
  it('treats a missing status as draft, never as reviewed', async () => {
    const p = write('nostatus.md', '---\ntags: [capability-matrix]\n---\n\n## Capability matrix\n\n```\nid: x\nvalues: a\naxes: -\nsource: KB\n```')
    expect((await readCapabilityMatrixArticle(p)).reviewStatus).toBe('draft')
  })

  // "absent" (nothing to read yet) and "unreadable" (evidence LOST — EISDIR,
  // EACCES, a transient FS fault) must stay distinguishable: for a REQUIRED
  // article the first is a research trigger and the second is a hard failure.
  // A dangling symlink reads as ENOENT, so it is genuinely `absent`.
  it.each([
    ['absent', () => join(dir, 'nope.md')],
    ['absent', () => { const p = join(dir, 'dangling.md'); symlinkSync(join(dir, 'missing-target.md'), p); return p }],
    ['unreadable', () => { const p = join(dir, 'a-directory.md'); mkdirSync(p); return p }],
  ])('diagnoses an %s article distinctly (never [])', async (expected, make) => {
    const r = await readCapabilityMatrixArticle(make())
    expect(r.readStatus).toBe(expected)
    expect(r.stanzas).toEqual([])
    expect(r.diagnostics.length).toBeGreaterThan(0)
  })

  it.each([
    ['no machine fence', '---\nstatus: draft\n---\n## Capability matrix\n\n(no fence here)'],
    ['multiple machine fences', '---\nstatus: draft\n---\n## Capability matrix\n\n```\nid: a\nvalues: v\n```\n\n```\nid: b\nvalues: v\n```'],
    ['no ## Capability matrix section', '---\nstatus: draft\n---\n\nJust prose.'],
    ['a stanza with no values', '---\nstatus: draft\n---\n## Capability matrix\n\n```\nid: a\naxes: -\nsource: KB\n```'],
    ['duplicate stanza ids', '---\nstatus: draft\n---\n## Capability matrix\n\n```\nid: a\nvalues: v\n\nid: a\nvalues: w\n```'],
  ])('diagnoses %s as malformed with a typed reason', async (_label, text) => {
    const r = await readCapabilityMatrixArticle(write('bad.md', text))
    expect(r.readStatus).toBe('malformed')
    expect(r.diagnostics.length).toBeGreaterThan(0)
    expect(r.stanzas).toEqual([])
  })

  it('the contentHash changes when the article body changes and is stable otherwise', async () => {
    const a = await readCapabilityMatrixArticle(write('h1.md', article({ matrix: MATRIX })))
    const b = await readCapabilityMatrixArticle(write('h2.md', article({ matrix: MATRIX })))
    const c = await readCapabilityMatrixArticle(write('h3.md', article({ matrix: MATRIX, status: 'reviewed' })))
    expect(a.contentHash).toBe(b.contentHash)
    expect(c.contentHash).not.toBe(a.contentHash)
  })
})

describe('writeCapabilityProjection — the only article view a resolver prompt sees', () => {
  it('renders validated post-subtraction stanzas + source citations to the run dir', async () => {
    const outputPath = join(dir, 'projection.md')
    await writeCapabilityProjection({
      stanzas: [{ id: 'grid-metric-position', values: ['top', 'bottom'], axes: ['rows'], source: 'KB2 verified: 2026-07-13' }],
      sourceArticle: 'knowledge/domain/capability-matrix-advanced-sort.md',
      outputPath,
    })
    const text = await readFile(outputPath, 'utf8')
    expect(text).toContain('id: grid-metric-position')
    expect(text).toContain('values: top | bottom')
    expect(text).toContain('KB2 verified: 2026-07-13')
    expect(text).toContain('knowledge/domain/capability-matrix-advanced-sort.md')
  })

  // The projection is the subtraction's enforcement point: if an unconfirmed
  // value could reappear here, the resolver could still enumerate it.
  it('cannot carry a value that was subtracted upstream', async () => {
    const outputPath = join(dir, 'p2.md')
    await writeCapabilityProjection({
      stanzas: [{ id: 'grid-metric-position', values: ['top', 'bottom'], axes: [], source: 'KB2' }],
      sourceArticle: 'a.md',
      outputPath,
    })
    expect(await readFile(outputPath, 'utf8')).not.toContain('middle')
  })

  it('creates the output directory when it does not exist', async () => {
    const outputPath = join(dir, 'nested', 'deep', 'p3.md')
    await writeCapabilityProjection({ stanzas: [{ id: 'a', values: ['v'], axes: [], source: 'KB' }], sourceArticle: 'a.md', outputPath })
    expect(await readFile(outputPath, 'utf8')).toContain('id: a')
  })
})
