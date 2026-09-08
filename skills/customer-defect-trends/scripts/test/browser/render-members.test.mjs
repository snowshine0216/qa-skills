import { describe, expect, it } from 'vitest'
import { renderMembers } from '../../../static/render-members.mjs'

describe('renderMembers', () => {
  it('lists numerator and denominator ids only', () => {
    const html = renderMembers({
      metricId: 'test-customer-defect-ratio',
      numeratorIds: ['fam-t1', 'chg-1'],
      denominatorIds: ['fam-c1', 'fam-c2'],
    })
    expect(html).toMatch(/data-members/)
    expect(html).toMatch(/test-customer-defect-ratio/)
    expect(html).toMatch(/Numerator/)
    expect(html).toMatch(/Denominator/)
    expect(html).toMatch(/fam-t1/)
    expect(html).toMatch(/chg-1/)
    expect(html).toMatch(/fam-c1/)
    expect(html).toMatch(/fam-c2/)
    expect(html).not.toMatch(/Acme|INC|SN\d+/)
  })

  it('reads membership ids from a metrics detail payload', () => {
    const html = renderMembers({
      metricId: 'test-customer-defect-ratio',
      membership: {
        numeratorIds: ['fam-t1'],
        denominatorIds: ['fam-c1'],
      },
    })
    expect(html).toMatch(/fam-t1/)
    expect(html).toMatch(/fam-c1/)
  })
})
