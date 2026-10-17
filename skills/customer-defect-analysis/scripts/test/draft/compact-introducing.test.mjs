import { describe, expect, it } from 'vitest'
import { assertPublishableArtifacts } from '../../lib/causation/draft-preflight.mjs'
import { baseLedger, provenRegressionLedger } from '../causation/fixtures.mjs'
import { compactDraft } from './compact-draft.mjs'

const COMMIT = 'https://github.com/example/product/commit/deadbeef'
function markdown(claim) {
  return compactDraft().replaceAll('not a proven regression', 'proven regression') + `\n${claim}`
}
function commitLedger() {
  const ledger = provenRegressionLedger()
  return { ...ledger, candidateChanges: ledger.candidateChanges.map((candidate) => ({ ...candidate, url: COMMIT })) }
}

describe('compact introducing commit identity', () => {
  it.each([
    'Introducing commit https://github.com/example/product/commit/aaaaa.',
    'Introduced by commit deadbeef.',
    'Introduced by commit **deadbeef**.',
  ])('does not let a validated PR authorize a different commit: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: markdown(claim), ledger: provenRegressionLedger() })).toThrow(/introducing.*match/)
  })
  it.each([
    `Introducing commit ${COMMIT}.`,
    'Introduced by commit deadbeef.',
    'Introducing commit `deadbeef`.',
    'Introducing commit **deadbeef**.',
  ])('accepts the identity of a validated introducing commit: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: markdown(claim), ledger: commitLedger() })).not.toThrow()
  })
  it.each([
    'Introducing commit https://github.com/example/product/commit/aaaaa.',
    'Introduced by commit aaaaa.',
  ])('rejects mismatching commits despite other validated commit evidence: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: markdown(claim), ledger: commitLedger() })).toThrow(/introducing.*match/)
  })
  it('does not use a historical candidate to validate a named introducing commit', () => {
    const ledger = provenRegressionLedger()
    const historical = { ...baseLedger().candidateChanges[0], url: COMMIT }
    expect(() => assertPublishableArtifacts({ markdown: markdown('Introduced by commit deadbeef.'),
      ledger: { ...ledger, candidateChanges: [...ledger.candidateChanges, historical] } })).toThrow(/introducing.*match/)
  })
  it('preserves matching PR identities and rejects mismatching PRs', () => {
    expect(() => assertPublishableArtifacts({ markdown: markdown('Introduced by https://github.example/pr/10.'), ledger: provenRegressionLedger() })).not.toThrow()
    expect(() => assertPublishableArtifacts({ markdown: markdown('Introducing PR #10.'), ledger: provenRegressionLedger() })).not.toThrow()
    expect(() => assertPublishableArtifacts({ markdown: markdown('Introducing PR #99.'), ledger: provenRegressionLedger() })).toThrow(/introducing.*match/)
  })
  it('continues blocking introducing commit claims against unproven evidence', () => {
    const draft = compactDraft() + `\nIntroducing commit ${COMMIT}.`
    expect(() => assertPublishableArtifacts({ markdown: draft, ledger: baseLedger() })).toThrow(/introducing/)
  })
})
