import { describe, expect, it } from 'vitest'
import { assertPublishableArtifacts } from '../../lib/causation/draft-preflight.mjs'
import { baseLedger } from '../causation/fixtures.mjs'
import { compactDraft } from './compact-draft.mjs'

describe('compact causal claim qualifications', () => {
  it.each([
    'The root cause is still under investigation.',
    'The root cause is unknown.',
    'The root cause is still unverified.',
    'No root cause is established.',
    'The root cause is not yet established.',
    'No established root cause is claimed.',
  ])('accepts explicit uncertainty or negation: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: `${compactDraft()}\n${claim}`, ledger: baseLedger() })).not.toThrow()
  })
  it.each([
    'The root cause is the row-binding guard.',
    'The root cause is established.',
    'The root cause is unknown. The root cause is the row-binding guard.',
    'The root cause is still under investigation, but the root cause is established.',
    'No root cause is established; however, confirmed causation explains the failure.',
    'The deployment remains unknown, but the root cause is the guard.',
  ])('rejects affirmative causation independently of nearby uncertainty: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: `${compactDraft()}\n${claim}`, ledger: baseLedger() })).toThrow(/established/)
  })
})
