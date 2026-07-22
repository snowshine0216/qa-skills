// Structural pin for the hand-curated capability-matrix article (Gap 3 / plan
// Item 3). This suite is the regression fence for a real incident: an LLM fuse
// in strategy-knowledge `promote` merged this single-capability article with the
// narratives of three unrelated QA features (BCIN-8729 + BCIN-8038 + BCIN-8337),
// rewrote its provenance to a run-derived `source:`, and flipped it to
// `status: reviewed` — which is HOW a machine-merged article bypassed review.
//
// The previous version of this file was itself loosened to accept the fused
// state ("reconciled with the 3-feature consolidation... the status itself is
// not reverted merely to satisfy the pre-consolidation assertion"). That is the
// test accommodating the defect. The assertions below are deliberately strict
// again: an unpromoted capability article is `draft`, is sourced ONLY from
// legacy research, and contains no per-feature narrative.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const ARTICLE = resolve(REPO_ROOT, 'knowledge', 'domain', 'capability-matrix-advanced-sort.md')

const raw = readFileSync(ARTICLE, 'utf8')
const frontmatter = raw.split('---')[1]
const section = (heading) => (raw.split(heading)[1] || '').split('\n## ')[0]
const fenced = ((raw.split('## Capability matrix')[1] || '').match(/```[\s\S]*?```/) || [''])[0]

// Pure mirror of the article's own stanza grammar, so the disjointness check
// below reads values the way the resolver does.
function parseStanzas(block) {
  return block.split(/\n\s*\n/).flatMap((b) => {
    const id = (b.match(/^id:\s*(.+)$/m) || [])[1]
    if (!id) return []
    const values = ((b.match(/^values:\s*(.+)$/m) || [])[1] || '').split('|').map((v) => v.trim()).filter(Boolean)
    return [{ id: id.trim(), values }]
  })
}

describe('frontmatter — the trust boundary', () => {
  it('is a domain article tagged capability-matrix', () => {
    expect(frontmatter).toMatch(/type:\s*domain/)
    expect(frontmatter).toMatch(/tags:.*capability-matrix/)
    expect(frontmatter).toMatch(/created_at:/)
    expect(frontmatter).toMatch(/updated_at:/)
  })

  // ADR 0025 §5: an unreviewed article is `draft` and becomes trusted ONLY by
  // explicit operator promotion (capability-draft-admin.mjs promote) — never by
  // a machine fuse flipping it, and never by mere file existence. History alone
  // is not an operator review.
  it('is status: draft until an operator promotes it', () => {
    expect(frontmatter).toMatch(/status:\s*draft/)
    expect(frontmatter).not.toMatch(/status:\s*reviewed/)
  })

  // The article is authored ONLY from legacy sources. A run-derived `source:`
  // means some pipeline wrote it, which is exactly what the fuse did.
  it('is sourced from legacy research, never from a run', () => {
    expect(frontmatter).toMatch(/^\s*source:\s*legacy-capability-research\//m)
    expect(frontmatter).not.toMatch(/source:\s*qa-plan-orchestrator\//)
    expect(frontmatter).not.toMatch(/source_history:/)
  })
})

// The pinned regression for the fusion incident: this article is keyed
// per-legacy-capability, not per-feature. No feature narrative belongs in it.
describe('no fused per-feature narrative (the Gap 3 incident pin)', () => {
  it.each(['BCIN-8729', 'BCIN-8038'])('contains no %s narrative', (key) => {
    expect(raw).not.toContain(key)
  })

  it('does not carry the fused multi-feature title', () => {
    expect(frontmatter).not.toMatch(/Multi-Select and Report Authoring/i)
    expect(frontmatter).toMatch(/title:\s*Capability Matrix/)
  })

  it('does not carry tags dragged in from unrelated fused features', () => {
    for (const tag of ['snapshot', 'accessibility', 'i18n', 'navigation', 'consumption']) {
      expect(frontmatter).not.toMatch(new RegExp(`tags:.*\\b${tag}\\b`))
    }
  })
})

describe('the machine-liftable "## Capability matrix" block', () => {
  it('enumerates the required dimensions', () => {
    expect(fenced).toContain('id: metric-data-type')
    for (const v of ['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML']) {
      expect(fenced).toContain(v)
    }
    expect(fenced).toMatch(/axes:\s*rows\|columns/)
    for (const id of ['grid-metric-position', 'object-type', 'hierarchical-variant', 'xfunc-mode', 'platform-leg']) {
      expect(fenced).toContain(`id: ${id}`)
    }
    for (const v of ['derived metric', 'metric (OP)', 'derived attribute', 'custom group', 'multi-form attribute', 'consolidation']) {
      expect(fenced).toContain(v)
    }
    expect(fenced).toMatch(/source:/)
  })

  it('every stanza value is "|"-separated with NO ";" anywhere (ADR 0018 Iterates: grammar)', () => {
    expect(fenced.includes(';')).toBe(false)
  })

  // Q2 (plan v5 §7b): `middle` was in the trusted machine block AND declared
  // unconfirmed — the concrete Gap 3 unsoundness, since neither the stanza
  // parser nor the per-axis expansion reads `## Unconfirmed`, so `middle` flowed
  // into the spine as confirmed and produced unsupported coverage. The value
  // leaves the machine block; the honest unconfirmed row stays.
  it('grid-metric-position enumerates exactly top | bottom (middle removed)', () => {
    const stanza = parseStanzas(fenced).find((s) => s.id === 'grid-metric-position')
    expect(stanza.values).toEqual(['top', 'bottom'])
  })
})

// Defense in depth for the same defect class: a value may be confirmed or
// unconfirmed, never both.
describe('disjointness — no ## Unconfirmed row names a value present in its own stanza', () => {
  const unconfirmedIds = [...section('## Unconfirmed').matchAll(/^-\s*id:\s*(.+)$/gm)].map((m) => m[1].trim())

  it('parses the unconfirmed rows it is about to check (guards a vacuous pass)', () => {
    expect(unconfirmedIds.length).toBeGreaterThan(0)
    for (const id of unconfirmedIds) expect(id).toMatch(/^[^:]+:.+$/)
  })

  it.each([['grid-metric-position:middle'], ['metric-data-type:Binary'], ['xfunc-mode:subtotal-function-selection']])(
    'keeps %s as an honest unconfirmed record', (id) => expect(unconfirmedIds).toContain(id))

  it('every unconfirmed <stanzaId>:<value> is absent from that stanza values list', () => {
    const stanzas = new Map(parseStanzas(fenced).map((s) => [s.id, s.values]))
    for (const id of unconfirmedIds) {
      const idx = id.indexOf(':')
      const [stanzaId, value] = [id.slice(0, idx), id.slice(idx + 1)]
      expect(stanzas.get(stanzaId) ?? [], `"${id}" is declared unconfirmed but its value is still in the trusted stanza`)
        .not.toContain(value)
    }
  })
})

describe('legacy sourcing (criterion 3)', () => {
  it('cites legacy sources and references NO golden fixture', () => {
    expect(raw).toMatch(/KB236004|KB8453|KB220151|www2\.strategy\.com\/producthelp/)
    expect(raw).toMatch(/verified:/)
    expect(raw).not.toMatch(/goldens\//)
    expect(raw).not.toMatch(/BCIN-8337\.xmind/)
    expect(raw).not.toMatch(/qa_plan_final\.md/)
  })

  // The fuse dropped the article's "## Sources" section outright, and the later
  // partial fix (2d3b5518) restored only the machine block — so these 13 legacy
  // citations were silently missing from HEAD until this restore. Pinned so a
  // future fuse cannot quietly drop them again.
  it('retains its full ## Sources citation list', () => {
    const sources = section('## Sources')
    for (const kb of ['KB236004', 'KB8453', 'KB220151']) expect(sources).toContain(kb)
    expect([...sources.matchAll(/^-\s/gm)].length).toBeGreaterThanOrEqual(13)
  })

  it('has no NUL bytes (criterion 4)', () => {
    expect(raw.includes('\u0000')).toBe(false)
  })
})
