// The reading order of the heatmap's From states (SPEC formal-integration S3). Pure.
import { describe, expect, it } from 'vitest'
import { compareStates, stateRank } from '../../lib/ui/formalStates.mjs'

const LIVE = 'Editor live, matches saved'
const LIVE_RO = 'Editor live, matches saved, Report Objects changed (unsaved)'
const PAUSED = 'Editor paused, matches saved'
const ASKED = 'Asked: save your report?, Report Objects changed (unsaved)'

describe('stateRank: closed / consumption, live clean, live changed, paused clean, paused changed, asked', () => {
  it('orders the report-editor state labels as a tester reads them', () => {
    const labels = [ASKED, 'Editor paused, unsaved change', PAUSED, LIVE_RO, LIVE, 'Consumption, saved report', 'Report closed', 'Something else']
    expect([...labels].sort((a, b) => stateRank(a) - stateRank(b))).toEqual(['Report closed', 'Consumption, saved report', LIVE, LIVE_RO, PAUSED, 'Editor paused, unsaved change', ASKED, 'Something else'])
  })
})

describe('compareStates', () => {
  it('rank first, then the label alphabetically within a rank', () => {
    const labels = ['Editor live, unsaved change executed', LIVE_RO, 'Editor live, matches saved, grid changed (unsaved)', LIVE]
    expect([...labels].sort(compareStates)).toEqual([LIVE, 'Editor live, matches saved, grid changed (unsaved)', LIVE_RO, 'Editor live, unsaved change executed'])
  })
})

