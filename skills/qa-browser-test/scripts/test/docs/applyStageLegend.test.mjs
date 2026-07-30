// The splice must be a fixed point and must refuse to no-op.
//
// A doc-regeneration step that silently does nothing when its markers are gone is
// worse than one that crashes: the drift-guard test then fails with no clue that
// the writer never wrote, and the obvious next move — hand-editing the table — is
// the thing the guard exists to stop.
import { describe, it, expect } from 'vitest'
import { LEGEND_START, LEGEND_END, renderStageLegendBlock } from '../../lib/docs/stageLegend.mjs'
import { spliceStageLegend } from '../../lib/docs/applyStageLegend.mjs'

const doc = (middle) => `# heading\n\nprose above\n\n${middle}\n\nprose below\n`

describe('spliceStageLegend', () => {
  it('replaces the marker region and leaves the prose around it alone', () => {
    const spliced = spliceStageLegend(doc(`${LEGEND_START}\nstale table\n${LEGEND_END}`))
    expect(spliced).toContain(renderStageLegendBlock())
    expect(spliced).not.toContain('stale table')
    expect(spliced).toContain('prose above')
    expect(spliced).toContain('prose below')
  })

  it('is a fixed point — re-splicing an already-current doc changes nothing', () => {
    const once = spliceStageLegend(doc(`${LEGEND_START}\nstale\n${LEGEND_END}`))
    expect(spliceStageLegend(once)).toBe(once)
  })

  it('throws when a marker is missing rather than returning the doc unchanged', () => {
    expect(() => spliceStageLegend(doc('no markers here'))).toThrow(/markers not found/)
  })

  it('throws when the markers are out of order', () => {
    expect(() => spliceStageLegend(doc(`${LEGEND_END}\ntable\n${LEGEND_START}`))).toThrow(/out of order/)
  })
})
