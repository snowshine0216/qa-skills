import { describe, expect, it } from 'vitest'
import { assertPublishableArtifacts } from '../../lib/causation/draft-preflight.mjs'
import { baseLedger, provenRegressionLedger } from '../causation/fixtures.mjs'
import { compactDraft } from './compact-draft.mjs'

function provenDraft(claim) {
  return compactDraft().replaceAll('not a proven regression', 'proven regression') + `\n${claim}`
}

describe('compact inline claim normalization', () => {
  it.each([
    'Introducing PR **#99**.',
    'Introduced by **PR #99**.',
    'Introduced by **commit deadbeef**.',
  ])('rejects an emphasized introducing identity absent from the ledger: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(claim), ledger: provenRegressionLedger() }))
      .toThrow(/introducing.*match/)
  })
  it.each([
    'The root cause **is** the row-binding guard.',
    'The **root cause** is the row-binding guard.',
    'Confirmed **causation** explains the failure.',
  ])('rejects an emphasized causal assertion without established evidence: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: `${compactDraft()}\n${claim}`, ledger: baseLedger() }))
      .toThrow(/established/)
  })
})

const FORMATTED_CAUSES = [
  'The root cause *is* the row-binding guard.',
  'The __root cause__ is the row-binding guard.',
  'The _root cause_ is the row-binding guard.',
  'The `root cause` is the row-binding guard.',
  'The root cause ``is`` the row-binding guard.',
  'The [root **cause**](https://docs.example/cause) is the row-binding guard.',
  'Confirmed [causation](https://docs.example/cause) explains the failure.',
]

describe('compact formatted causal qualifications', () => {
  it.each(FORMATTED_CAUSES)('rejects affirmative visible claims: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: `${compactDraft()}\n${claim}`, ledger: baseLedger() }))
      .toThrow(/established/)
  })
  it.each([
    'The **root cause** is still _under investigation_.',
    'The root cause **is** not yet **established**.',
    'No `root cause` is **established**.',
    'No [established root cause](https://docs.example/cause) is claimed.',
  ])('accepts formatted local uncertainty: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: `${compactDraft()}\n${claim}`, ledger: baseLedger() }))
      .not.toThrow()
  })
  it.each([
    'The deployment remains **unknown**. The root cause **is** the guard.',
    'No **root cause** is established; however, confirmed **causation** explains the failure.',
  ])('does not let adjacent uncertainty hide an assertion: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: `${compactDraft()}\n${claim}`, ledger: baseLedger() }))
      .toThrow(/established/)
  })
  it('accepts established formatted claims with established evidence', () => {
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(FORMATTED_CAUSES.join('\n')),
      ledger: provenRegressionLedger() })).not.toThrow()
  })
})

describe('compact formatted introducing identities', () => {
  it.each([
    ['Introducing PR **#10**.', 'Introducing PR **#99**.'],
    ['Introduced by __PR #10__.', 'Introduced by __PR #99__.'],
    ['Introduced [by](https://docs.example/claim) **PR #10**.', 'Introduced [by](https://docs.example/claim) **PR #99**.'],
    ['*Introducing PR* #10.', '*Introducing PR* #99.'],
    ['Introduced by `PR #10`.', 'Introduced by `PR #99`.'],
    ['Introduced by [PR #10](https://github.example/pr/10).', 'Introduced by [PR #99](https://github.example/pr/99).'],
    ['Introduced by [**PR #10**](https://docs.example/pr).', 'Introduced by [**PR #99**](https://docs.example/pr).'],
  ])('matches PR identity through formatting: %s', (matched, mismatched) => {
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(matched), ledger: provenRegressionLedger() })).not.toThrow()
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(mismatched), ledger: provenRegressionLedger() }))
      .toThrow(/introducing.*match/)
  })
})

describe('compact formatted introducing commits', () => {
  it.each([
    ['Introduced by **commit deadbeef**.', 'Introduced by **commit aaaaa**.'],
    ['Introducing _commit_ `deadbeef`.', 'Introducing _commit_ `aaaaa`.'],
    ['**Introduced by** [commit deadbeef](https://github.example/_owner_/_repo_/commit/deadbeef).',
      '**Introduced by** [commit aaaaa](https://github.example/_owner_/_repo_/commit/aaaaa).'],
  ])('matches commit identity through formatting: %s', (matched, mismatched) => {
    const ledger = provenRegressionLedger()
    const candidateChanges = ledger.candidateChanges.map((candidate) => ({ ...candidate,
      url: 'https://github.example/_owner_/_repo_/commit/deadbeef' }))
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(matched), ledger: { ...ledger, candidateChanges } })).not.toThrow()
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(mismatched), ledger: { ...ledger, candidateChanges } }))
      .toThrow(/introducing.*match/)
  })
  it.each([
    'Introduced by **PR #10**.',
    '**Introduced by** commit `deadbeef`.',
  ])('requires introducing evidence even when the claim is formatted: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: `${compactDraft()}\n${claim}`, ledger: baseLedger() }))
      .toThrow(/introducing/)
  })
})

describe('compact introducing link identity preservation', () => {
  it('preserves percent-encoded repository URL bytes in bare and code references', () => {
    const ledger = provenRegressionLedger()
    const url = 'https://github.example/org/product%5Fcore/pull/10'
    const candidateChanges = ledger.candidateChanges.map((candidate) => ({ ...candidate, url }))
    const markdown = provenDraft('Introduced by ' + url + ' and `' + url + '`.')
    expect(() => assertPublishableArtifacts({ markdown, ledger: { ...ledger, candidateChanges } })).not.toThrow()
  })
  it('validates link destinations independently of the visible PR label', () => {
    const claim = 'Introducing [PR #10](https://github.example/pr/99).'
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(claim), ledger: provenRegressionLedger() }))
      .toThrow(/introducing.*match/)
  })
  it('supports reference links without splitting a causal phrase or losing its destination', () => {
    const claim = 'Introducing [**PR #10**][candidate].\n\n[candidate]: https://github.example/pr/10'
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(claim), ledger: provenRegressionLedger() })).not.toThrow()
    const mismatch = claim.replace('https://github.example/pr/10', 'https://github.example/pr/99')
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(mismatch), ledger: provenRegressionLedger() }))
      .toThrow(/introducing.*match/)
  })
  it.each([
    'https://github.example/_owner_/_repo_/pull/10',
    '**https://github.example/_owner_/_repo_/pull/10**',
    '`https://github.example/_owner_/_repo_/pull/10`',
    '[PR #10](https://github.example/_owner_/_repo_/pull/10)',
  ])('preserves repository underscores in literal URLs: %s', (reference) => {
    const ledger = provenRegressionLedger()
    const candidateChanges = ledger.candidateChanges.map((candidate) => ({ ...candidate,
      url: 'https://github.example/_owner_/_repo_/pull/10' }))
    const claim = `Introduced by ${reference}.`
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(claim), ledger: { ...ledger, candidateChanges } })).not.toThrow()
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(claim), ledger })).toThrow(/introducing.*match/)
  })
})

describe('compact formatted regression qualification', () => {
  it.each(['**regression**', '*regression*', '__regression__', '`regression`', '[regression](https://docs.example/regression)'])
    ('accepts consistent qualification with %s', (word) => {
      const markdown = compactDraft().replaceAll('not a proven regression', `not a proven ${word}`)
      expect(() => assertPublishableArtifacts({ markdown, ledger: baseLedger() })).not.toThrow()
    })
  it('rejects formatted qualifications that contradict ledger changeStatus', () => {
    const markdown = compactDraft().replaceAll('not a proven regression', '**suspected** regression')
    expect(() => assertPublishableArtifacts({ markdown, ledger: baseLedger() })).toThrow(/changeStatus/)
  })
})
