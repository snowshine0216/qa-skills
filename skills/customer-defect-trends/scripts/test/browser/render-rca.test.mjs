import { describe, expect, it } from 'vitest'
import { renderRca } from '../../../static/render-rca.mjs'

const rca = {
  unlabeledRate: 0.1,
  rows: [
    {
      rcaClass: 'missed-test',
      count: 4,
      splits: {
        escalated: { yes: 1, no: 3 },
        regression: { yes: 2, no: 2 },
      },
    },
    {
      rcaClass: 'no-test',
      count: 1,
      splits: {
        escalated: { yes: 0, no: 1 },
        regression: { yes: 0, no: 1 },
      },
    },
  ],
}

describe('renderRca', () => {
  it('makes the class name a bucket-list button and tells the clerk to click class or count', () => {
    const html = renderRca(rca, 'escalated')
    expect(html).toMatch(/Click a class or count for that bucket list\./)
    expect(html).toMatch(/Drafts fill unlabeled until stamp/)
    expect(html).toMatch(
      'Missed existing test = a suite existed and this case was not in it (extend or fix). No coverage = no suite existed (add a test).',
    )
    expect(html).toMatch(
      /data-click data-kind="rca" data-rca-class="missed-test" data-side="all">Missed existing test/,
    )
    expect(html).toMatch(
      /data-click data-kind="rca" data-rca-class="no-test" data-side="all">No coverage/,
    )
    expect(html).not.toMatch(/data-rca-class="Missed existing test"/)
    expect(html).not.toMatch(/data-rca-class="No coverage"/)
    expect(html).toMatch(/data-kind="rca"[^>]*data-side="yes"/)
    expect(html).toMatch(/data-kind="rca"[^>]*data-side="no"/)
  })
})
