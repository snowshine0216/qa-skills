import { describe, expect, it } from 'vitest'
import { renderFindings } from '../../lib/changeImpact/renderFindings.mjs'
import { extractPromotedWarnFindings } from '../../lib/notify/promotedWarnFindings.mjs'

function row(overrides = {}) {
  return {
    change_id: 'PR-1',
    kind: 'named-coordinate-drop',
    subject: 'subject-a',
    mint: 'surfaces',
    state: 'open',
    status: 'warn',
    covers: '—',
    reason: 'unmet',
    ...overrides,
  }
}

const WARN_A = row({
  change_id: 'PR-9999',
  kind: 'named-coordinate-drop',
  subject: 'Library-Report/authoring',
})
const WARN_B = row({
  change_id: 'PR-9999',
  kind: 'unexercised-fallback',
  subject: 'pause mode still returns before that branch',
  mint: 'fallbacks',
})
const COVERED_OPEN = row({
  change_id: 'PR-1000',
  kind: 'unbound-oracle',
  subject: 'covered-open subject',
  status: 'covered',
  state: 'open',
})
const BLOCK = row({
  change_id: 'PR-2000',
  kind: 'named-coordinate-drop',
  subject: 'block subject',
  status: 'block',
  state: 'merged',
})
const OOS = row({
  change_id: 'PR-3000',
  kind: 'named-coordinate-drop',
  subject: 'oos subject',
  status: 'oos',
})

describe('extractPromotedWarnFindings', () => {
  it('returns only status:warn atoms in table order', () => {
    const planText = renderFindings([COVERED_OPEN, WARN_A, BLOCK, WARN_B, OOS])
    expect(extractPromotedWarnFindings({ planText, generator: 'simplified' })).toEqual([
      { change_id: 'PR-9999', kind: 'named-coordinate-drop', subject: 'Library-Report/authoring' },
      { change_id: 'PR-9999', kind: 'unexercised-fallback', subject: 'pause mode still returns before that branch' },
    ])
  })

  it('omits covered (including covered + state:open), block, and oos', () => {
    const planText = renderFindings([COVERED_OPEN, BLOCK, OOS])
    expect(extractPromotedWarnFindings({ planText, generator: 'simplified' })).toEqual([])
  })

  it('returns [] for the empty-state sentence (parseable zero-warn)', () => {
    expect(extractPromotedWarnFindings({
      planText: renderFindings([]),
      generator: 'simplified',
    })).toEqual([])
  })

  it('throws when the heading is missing on a non-comprehensive run', () => {
    expect(() => extractPromotedWarnFindings({
      planText: '## Journey Synthesis Table\n',
      generator: 'simplified',
    })).toThrow('Change-impact findings table missing or unparseable after promote')
  })

  it('throws when the table is unparseable on a non-comprehensive run', () => {
    expect(() => extractPromotedWarnFindings({
      planText: '## Change-impact findings\n\n| nope |\n',
      generator: 'simplified',
    })).toThrow('Change-impact findings table missing or unparseable after promote')
  })

  it('throws when the stamp is missing and the heading is missing', () => {
    expect(() => extractPromotedWarnFindings({
      planText: '# Plan\n',
    })).toThrow('Change-impact findings table missing or unparseable after promote')
  })

  it('omits without throwing when generator is comprehensive and the heading is missing', () => {
    expect(extractPromotedWarnFindings({
      planText: '# leftover comprehensive plan\n',
      generator: 'comprehensive',
    })).toEqual([])
  })

  it('omits without throwing when generator is comprehensive even if warn rows are present', () => {
    expect(extractPromotedWarnFindings({
      planText: renderFindings([WARN_A]),
      generator: 'comprehensive',
    })).toEqual([])
  })
})
