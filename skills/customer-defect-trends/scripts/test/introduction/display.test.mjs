import { describe, expect, it } from 'vitest'
import { displayFeatureOutcome } from '../../lib/introduction/display.mjs'

const inCohort = (featureKey) => ({
  decision: 'in-cohort',
  introducedByFeature: featureKey,
})

describe('displayFeatureOutcome', () => {
  it('returns a stamped escape even when drafts disagree', () => {
    expect(displayFeatureOutcome('FEAT-1', {
      stampedOutcome: 'escape',
      drafts: [inCohort('FEAT-2')],
    })).toBe('escape')
  })

  it('lets a stamped no-known-escape win over an in-cohort draft', () => {
    expect(displayFeatureOutcome('FEAT-1', {
      stampedOutcome: 'no-known-escape',
      drafts: [inCohort('FEAT-1')],
    })).toBe('no-known-escape')
  })

  it('fills escape from an in-cohort draft when the sidecar is unresolved', () => {
    expect(displayFeatureOutcome('FEAT-1', {
      stampedOutcome: 'unresolved',
      drafts: [inCohort('FEAT-1')],
    })).toBe('escape')
  })

  it('does not treat not-in-cohort drafts as no-known-escape', () => {
    expect(displayFeatureOutcome('FEAT-1', {
      stampedOutcome: 'unresolved',
      drafts: [{ decision: 'not-in-cohort', introducedByFeature: null }],
    })).toBe('unresolved')
  })

  it('defaults a missing stamp to unresolved when no draft matches', () => {
    expect(displayFeatureOutcome('FEAT-1', { drafts: [inCohort('FEAT-2')] })).toBe('unresolved')
  })
})
