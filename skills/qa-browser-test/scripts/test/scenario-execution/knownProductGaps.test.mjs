import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { KNOWN_PRODUCT_GAPS, renderKnownGapsBlock } from '../../lib/scenario-execution/knownProductGaps.mjs'

const __testDir = dirname(fileURLToPath(import.meta.url))

// ── Shape & catalog constraints ──────────────────────────────────────────────

describe('KNOWN_PRODUCT_GAPS', () => {
  it('is a frozen array', () => {
    expect(Array.isArray(KNOWN_PRODUCT_GAPS)).toBe(true)
    expect(Object.isFrozen(KNOWN_PRODUCT_GAPS)).toBe(true)
  })

  it('contains exactly 3 gaps', () => {
    expect(KNOWN_PRODUCT_GAPS).toHaveLength(3)
  })

  it('each gap has all required fields', () => {
    for (const gap of KNOWN_PRODUCT_GAPS) {
      expect(gap).toHaveProperty('id')
      expect(gap).toHaveProperty('widget')
      expect(gap).toHaveProperty('operation')
      expect(gap).toHaveProperty('summary')
      expect(gap).toHaveProperty('confirm_hint')
      expect(gap).toHaveProperty('ref')
    }
  })

  it('ids are unique', () => {
    const ids = KNOWN_PRODUCT_GAPS.map(g => g.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('ids are stable tokens matching the known 26.07 gaps', () => {
    const ids = KNOWN_PRODUCT_GAPS.map(g => g.id)
    expect(ids).toContain('GAP-2607-SELECTOR-FORMAT-UI')
    expect(ids).toContain('GAP-2607-AM-SELECTOR-MOVE-TO')
    expect(ids).toContain('GAP-2607-GROUP-MOVE-TO')
  })

  it('all string fields are non-empty', () => {
    for (const gap of KNOWN_PRODUCT_GAPS) {
      for (const field of ['id', 'widget', 'operation', 'summary', 'confirm_hint', 'ref']) {
        expect(typeof gap[field]).toBe('string')
        expect(gap[field].trim().length).toBeGreaterThan(0)
      }
    }
  })

  it('GAP-2607-SELECTOR-FORMAT-UI covers E/V FilterBox and Panel Selector subtypes', () => {
    const gap = KNOWN_PRODUCT_GAPS.find(g => g.id === 'GAP-2607-SELECTOR-FORMAT-UI')
    expect(gap.widget).toMatch(/filter|selector/i)
    expect(gap.operation).toMatch(/format/i)
    expect(gap.summary).toMatch(/font|colour|color|border|fill/i)
  })

  it('GAP-2607-AM-SELECTOR-MOVE-TO covers AM selector in Selector Panel copy-to/move-to', () => {
    const gap = KNOWN_PRODUCT_GAPS.find(g => g.id === 'GAP-2607-AM-SELECTOR-MOVE-TO')
    expect(gap.widget).toMatch(/AM selector|selector panel/i)
    expect(gap.operation).toMatch(/copy|move/i)
  })

  it('GAP-2607-GROUP-MOVE-TO covers with-selector freeform group move-to', () => {
    const gap = KNOWN_PRODUCT_GAPS.find(g => g.id === 'GAP-2607-GROUP-MOVE-TO')
    expect(gap.widget).toMatch(/group/i)
    expect(gap.operation).toMatch(/move/i)
  })

  it('each confirm_hint is a single actionable check (short, no newlines)', () => {
    for (const gap of KNOWN_PRODUCT_GAPS) {
      expect(gap.confirm_hint).not.toMatch(/\n/)
      expect(gap.confirm_hint.length).toBeLessThan(300)
    }
  })

  it('each ref points to the selector-catalog or known-product-gaps doc', () => {
    for (const gap of KNOWN_PRODUCT_GAPS) {
      expect(gap.ref).toMatch(/selector-catalog\.md|known-product-gaps\.md/)
    }
  })

  it('GAP-2607-SELECTOR-FORMAT-UI carries an AM/Parameter exclusion note (over-blocking guard)', () => {
    const gap = KNOWN_PRODUCT_GAPS.find(g => g.id === 'GAP-2607-SELECTOR-FORMAT-UI')
    expect(typeof gap.note).toBe('string')
    expect(gap.note).toMatch(/AM Selector/i)
    expect(gap.note).toMatch(/Parameter Selector/i)
    expect(gap.note).toMatch(/do NOT block|test them normally/i)
  })
})

// ── Mechanical md ↔ mjs drift guard ─────────────────────────────────────────

describe('known-product-gaps.md drift guard', () => {
  it('the paired .md contains every id from KNOWN_PRODUCT_GAPS', () => {
    const mdPath = resolve(
      __testDir,
      '../../../../strategy-test/domain-skills/library/known-product-gaps.md',
    )
    const md = readFileSync(mdPath, 'utf8')
    for (const gap of KNOWN_PRODUCT_GAPS) {
      expect(md).toContain(gap.id)
    }
  })
})

// ── Block renderer ────────────────────────────────────────────────────────────

describe('renderKnownGapsBlock', () => {
  it('is a pure function returning a string', () => {
    const result = renderKnownGapsBlock()
    expect(typeof result).toBe('string')
    expect(result.length).toBeGreaterThan(0)
  })

  it('returns identical string on repeated calls (pure / no side effects)', () => {
    expect(renderKnownGapsBlock()).toBe(renderKnownGapsBlock())
  })

  it('contains every gap id', () => {
    const block = renderKnownGapsBlock()
    for (const gap of KNOWN_PRODUCT_GAPS) {
      expect(block).toContain(gap.id)
    }
  })

  it('contains each gap confirm_hint', () => {
    const block = renderKnownGapsBlock()
    for (const gap of KNOWN_PRODUCT_GAPS) {
      expect(block).toContain(gap.confirm_hint)
    }
  })

  it('instructs executor to check gaps BEFORE exhaustively probing menus', () => {
    const block = renderKnownGapsBlock()
    expect(block).toMatch(/before.*exhaustiv|exhaustiv.*before/i)
  })

  it('instructs executor to run only the single confirm_hint check on a gap match', () => {
    const block = renderKnownGapsBlock()
    expect(block).toMatch(/one.*confirm|single.*confirm|confirm.*screenshot|one.*screenshot/i)
  })

  it('instructs to record status=blocked with errors[].code=PRODUCT_GAP on match', () => {
    const block = renderKnownGapsBlock()
    expect(block).toContain('PRODUCT_GAP')
    expect(block).toMatch(/status.*blocked|blocked.*status/i)
  })

  it('includes detail=<gap id> instruction', () => {
    const block = renderKnownGapsBlock()
    expect(block).toMatch(/detail.*gap|gap.*detail/i)
  })

  it('instructs executor NOT to sweep every menu surface on a gap match', () => {
    const block = renderKnownGapsBlock()
    expect(block).toMatch(/do not.*sweep|stop.*menu|not.*exhaustiv/i)
  })

  it('instructs executor to proceed normally if the confirm check shows the gap is FIXED (do-not-mask-fixed-gap clause)', () => {
    const block = renderKnownGapsBlock()
    expect(block).toMatch(/fix(ed)?.*proceed|now exists.*proceed|control.*now.*proceed|no longer.*gap/i)
  })

  it('renders the SELECTOR-FORMAT-UI note so AM/Parameter selectors are excluded from over-blocking', () => {
    const block = renderKnownGapsBlock()
    expect(block).toMatch(/AM Selector/)
    expect(block).toMatch(/Parameter Selector/)
    expect(block).toMatch(/do NOT block|test them normally/i)
  })

  it('renders gap.note for every catalog entry that has one', () => {
    const block = renderKnownGapsBlock()
    for (const gap of KNOWN_PRODUCT_GAPS) {
      if (gap.note) expect(block).toContain(gap.note)
    }
  })

  it('gives a concrete detail example (exact gap id, not the literal "<gap id>" text)', () => {
    const block = renderKnownGapsBlock()
    expect(block).toContain('GAP-2607-SELECTOR-FORMAT-UI')
    expect(block).toMatch(/exact gap id/i)
    expect(block).toMatch(/not the literal/i)
  })
})
