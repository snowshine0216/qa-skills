import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { PLOT_W } from '../../../static/charts/bar.mjs'
import { renderRank } from '../../../static/render-rank.mjs'

const COMPONENTS_CSS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../static/components.css'),
  'utf8',
)

const splits = {
  escalated: { yes: 2, no: 1 },
  regression: { yes: 0, no: 3 },
  done: { yes: 2, no: 1 },
}

const state = {
  split: 'escalated',
  expanded: { customer: false, deliverySurface: false },
}

describe('renderRank', () => {
  it('shows the display label and keeps the identity on data-slug', () => {
    const html = renderRank('customer', 'Customer', {
      caption: 'bar totals may exceed ticket count',
      bars: [{
        slug: 'acme fixture co',
        label: 'Acme Fixture Co',
        count: 3,
        splits,
      }],
      more: [],
      remainderCount: 0,
    }, state)
    expect(html).toMatch(/Customer ranking/)
    expect(html).toMatch(/Acme Fixture Co/)
    expect(html).toMatch(/data-slug="acme fixture co"/)
    expect(html).not.toMatch(/<div class="name">acme fixture co<\/div>/)
  })

  it('falls back to slug when a bar has no label', () => {
    const html = renderRank('deliverySurface', 'Delivery surface', {
      caption: 'bar totals may exceed ticket count',
      bars: [{ slug: 'Library-Report', count: 1, splits }],
      more: [],
      remainderCount: 0,
    }, state)
    expect(html).toMatch(/<div class="name">Library-Report<\/div>/)
  })

  it('maps customer ranking bars on a log scale across the full plot', () => {
    const html = renderRank('customer', 'Customer', {
      caption: 'bar totals may exceed ticket count',
      bars: [
        { slug: 'small co', label: 'Small Co', count: 1, splits: { escalated: { yes: 1, no: 0 }, regression: { yes: 0, no: 1 }, done: { yes: 1, no: 0 } } },
        { slug: 'large co', label: 'Large Co', count: 54, splits: { escalated: { yes: 54, no: 0 }, regression: { yes: 0, no: 54 }, done: { yes: 54, no: 0 } } },
      ],
      more: [],
      remainderCount: 0,
    }, state)
    const widths = [...html.matchAll(/<rect class="mark-yes"[^>]*width="(\d+)"/g)].map((match) => Number(match[1]))
    expect(widths).toHaveLength(2)
    const [small, large] = widths
    const linearSmall = Math.max(1, Math.round((1 / 54) * PLOT_W))
    const logSmall = Math.max(1, Math.round((Math.log10(2) / Math.log10(55)) * PLOT_W))
    expect(small).toBeGreaterThan(0)
    expect(small).toBe(logSmall)
    expect(small).not.toBe(linearSmall)
    expect(small).toBeLessThan(large / 2)
    expect(large).toBe(PLOT_W)
  })

  it('keeps delivery surface ranking on a linear scale', () => {
    const html = renderRank('deliverySurface', 'Delivery surface', {
      caption: 'bar totals may exceed ticket count',
      bars: [
        { slug: 'Library-Report', count: 1, splits: { escalated: { yes: 1, no: 0 }, regression: { yes: 0, no: 1 } } },
        { slug: 'Library-Dossier', count: 54, splits: { escalated: { yes: 54, no: 0 }, regression: { yes: 0, no: 54 } } },
      ],
      more: [],
      remainderCount: 0,
    }, state)
    const widths = [...html.matchAll(/<rect class="mark-yes"[^>]*width="(\d+)"/g)].map((match) => Number(match[1]))
    expect(widths).toEqual([
      Math.max(1, Math.round((1 / 54) * PLOT_W)),
      PLOT_W,
    ])
  })

  it('does not cap bar SVGs at 160px in CSS', () => {
    expect(COMPONENTS_CSS).toMatch(/\.bar-svg/)
    expect(COMPONENTS_CSS).not.toMatch(/max-width:\s*160px/)
  })

  it('caps bar and lead SVG height at 6px without height:auto', () => {
    const rule = COMPONENTS_CSS.match(/\.bar-svg,\s*\.lead-svg\s*\{[^}]*\}/)?.[0]
    expect(rule).toMatch(/height:\s*6px/)
    expect(rule).not.toMatch(/height:\s*auto/)
    expect(COMPONENTS_CSS).not.toMatch(/max-width:\s*160px/)
  })

  it('keeps lead-time labels compact while widening ordinary ranking labels', () => {
    const ruleFor = (selector) => [...COMPONENTS_CSS.matchAll(new RegExp(`${selector}\\s*\\{[^}]*\\}`, 'g'))]
      .map((match) => match[0])
      .find((rule) => rule.includes('grid-template-columns'))
    const markRule = ruleFor('\\.mark:not\\(\\.lead-mark\\)')
    const leadMarkRule = ruleFor('\\.lead-mark')
    const leadRule = ruleFor('\\.lead-gap')
    expect(markRule).toMatch(/grid-template-columns:\s*13rem minmax\(0, 1fr\) auto/)
    expect(leadMarkRule).toMatch(/grid-template-columns:\s*7\.5rem minmax\(0, 1fr\) auto/)
    expect(leadRule).toMatch(/grid-template-columns:\s*7\.5rem minmax\(0, 1fr\) auto/)
    expect(markRule).not.toMatch(/minmax\(7\.5rem,\s*auto\)/)
  })

  it('stretches every ranking bar SVG across its available track', () => {
    const html = renderRank('customer', 'Customer', {
      caption: 'bar totals may exceed ticket count',
      bars: [{ slug: 'acme fixture co', label: 'Acme Fixture Co', count: 3, splits }],
      more: [],
      remainderCount: 0,
    }, state)
    const bars = html.match(/<svg class="bar-svg"[^>]*>/g) ?? []
    expect(bars.length).toBeGreaterThan(0)
    expect(bars.every((bar) => bar.includes('preserveAspectRatio="none"'))).toBe(true)
  })

  it('renders customer ranking as Done / not Done even when the page split is escalated', () => {
    const html = renderRank('customer', 'Customer', {
      caption: 'bar totals may exceed ticket count',
      bars: [{
        slug: 'acme fixture co',
        label: 'Acme Fixture Co',
        count: 3,
        splits,
      }],
      more: [],
      remainderCount: 0,
    }, { ...state, split: 'escalated' })
    expect(html).toMatch(/Done/)
    expect(html).toMatch(/not Done/)
    expect(html).not.toMatch(/Escalated/)
  })

  it('keeps delivery surface ranking on the page Escalated split', () => {
    const html = renderRank('deliverySurface', 'Delivery surface', {
      caption: 'bar totals may exceed ticket count',
      bars: [{ slug: 'Library-Report', count: 1, splits }],
      more: [],
      remainderCount: 0,
    }, { ...state, split: 'escalated' })
    expect(html).toMatch(/Escalated/)
    expect(html).not.toMatch(/Done/)
  })

  it('surfaces the index-missing hint', () => {
    const html = renderRank('customer', 'Customer', {
      caption: '0 labeled; unlabeled 100%',
      reason: 'index-missing',
      hint: 'index missing; run refresh',
      bars: [],
      more: [],
      remainderCount: 0,
    }, state)
    expect(html).toMatch(/index missing; run refresh/)
  })
})
