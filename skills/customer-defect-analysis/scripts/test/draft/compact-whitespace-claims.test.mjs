import { describe, expect, it } from 'vitest'
import { assertPublishableArtifacts } from '../../lib/causation/draft-preflight.mjs'
import { baseLedger, provenRegressionLedger } from '../causation/fixtures.mjs'
import { compactDraft } from './compact-draft.mjs'

const SEPARATORS = [
  ['soft break', '\n'], ['two-space hard break', '  \n'], ['backslash hard break', '\\\n'],
  ['tab', '\t'], ['repeated spaces', '   '],
]

function provenDraft(claim) {
  return compactDraft().replaceAll('not a proven regression', 'proven regression') + `\n${claim}`
}

function ledgerWithUrl(url) {
  const ledger = provenRegressionLedger()
  return { ...ledger, candidateChanges: ledger.candidateChanges.map((candidate) => ({ ...candidate, url })) }
}

describe('compact claim whitespace', () => {
  it('rejects an affirmative root cause split across a Markdown soft break', () => {
    const markdown = `${compactDraft()}\nThe **root cause**\nis the row-binding guard.`
    expect(() => assertPublishableArtifacts({ markdown, ledger: baseLedger() })).toThrow(/established/)
  })
})

describe.each(SEPARATORS)('compact claims separated by %s', (_name, space) => {
  it.each([
    `The **root cause**${space}is the row-binding guard.`,
    `Confirmed${space}causation explains the failure.`,
  ])('rejects affirmative causation without established evidence: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: `${compactDraft()}\n${claim}`, ledger: baseLedger() }))
      .toThrow(/established/)
  })
  it.each([
    `Introducing${space}PR #99.`,
    `Introduced${space}by **PR #99**.`,
    `Introducing${space}commit deadbeef.`,
  ])('rejects a mismatched introducing identity: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: provenDraft(claim), ledger: provenRegressionLedger() }))
      .toThrow(/introducing.*match/)
  })
  it('requires introducing evidence despite a line-wrapped claim', () => {
    const markdown = `${compactDraft()}\nIntroduced${space}by **PR #10**.`
    expect(() => assertPublishableArtifacts({ markdown, ledger: baseLedger() })).toThrow(/introducing/)
  })
})

describe.each(SEPARATORS)('compact qualifications separated by %s', (_name, space) => {
  it.each([
    `The **root cause** is${space}still under${space}investigation.`,
    `The **root cause** is${space}unknown.`,
    `The **root cause** is${space}not yet established.`,
    `No${space}established root cause is claimed.`,
  ])('accepts local uncertainty or negation: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: `${compactDraft()}\n${claim}`, ledger: baseLedger() }))
      .not.toThrow()
  })
  it.each([
    `The deployment remains unknown. The **root cause**${space}is the guard.`,
    `No root cause is established; however, confirmed${space}causation explains the failure.`,
  ])('rejects a separate affirmative clause after uncertainty: %s', (claim) => {
    expect(() => assertPublishableArtifacts({ markdown: `${compactDraft()}\n${claim}`, ledger: baseLedger() }))
      .toThrow(/established/)
  })
  it('accepts consistent summary and assessment regression qualifications', () => {
    const markdown = compactDraft().replaceAll('not a proven regression', `not a proven${space}regression`)
    expect(() => assertPublishableArtifacts({ markdown, ledger: baseLedger() })).not.toThrow()
  })
  it('rejects an additional contradictory regression qualification', () => {
    const markdown = `${compactDraft()}\nThis is suspected${space}regression.`
    expect(() => assertPublishableArtifacts({ markdown, ledger: baseLedger() })).toThrow(/regression clarification/)
  })
  it('accepts matching PR and commit identities', () => {
    const pr = provenDraft(`Introduced${space}by **PR #10**.`)
    const commit = provenDraft(`Introducing${space}commit deadbeef.`)
    expect(() => assertPublishableArtifacts({ markdown: pr, ledger: provenRegressionLedger() })).not.toThrow()
    expect(() => assertPublishableArtifacts({ markdown: commit,
      ledger: ledgerWithUrl('https://github.example/_owner_/_repo_/commit/deadbeef') })).not.toThrow()
  })
})

describe('line-wrapped introducing URL identity', () => {
  it.each([
    'https://github.example/_owner_/_repo_/pull/10',
    'https://github.example/org/product%5Fcore/pull/10',
  ])('retains literal URL bytes and separates link labels from destinations: %s', (url) => {
    const ledger = ledgerWithUrl(url)
    const markdown = provenDraft(`Introduced\nby [**PR #10**](${url}), ${url} and \`${url}\`.`)
    expect(() => assertPublishableArtifacts({ markdown, ledger })).not.toThrow()
    expect(() => assertPublishableArtifacts({ markdown, ledger: provenRegressionLedger() })).toThrow(/introducing.*match/)
  })
  it('rejects a mismatched href despite a matching line-wrapped label', () => {
    const markdown = provenDraft('Introducing\n[PR #10](https://github.example/pr/99).')
    expect(() => assertPublishableArtifacts({ markdown, ledger: provenRegressionLedger() })).toThrow(/introducing.*match/)
  })
})
