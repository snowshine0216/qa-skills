import { describe, expect, it } from 'vitest'
import { renderRank } from '../../../static/render-rank.mjs'

const splits = {
  escalated: { yes: 2, no: 1 },
  regression: { yes: 0, no: 3 },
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
