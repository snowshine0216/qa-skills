import { describe, expect, it } from 'vitest'
import { reproducedDraftMeetsContract, didNotReproDraftMeetsContract } from '../../lib/draft/comment-structure.mjs'
import { assertPublishableArtifacts } from '../../lib/causation/draft-preflight.mjs'
import { baseLedger, provenRegressionLedger } from '../causation/fixtures.mjs'
import { reproducedCommentDraft } from './comment-draft.mjs'
import { compactDraft } from './compact-draft.mjs'

describe('compact format and claims', () => {
  it('accepts a variable title, substantive sections and repeated consistent qualification', () => {
    expect(reproducedDraftMeetsContract(compactDraft())).toBe(true)
    expect(() => assertPublishableArtifacts({ markdown: compactDraft(), ledger: baseLedger() })).not.toThrow()
    expect(reproducedDraftMeetsContract(compactDraft({ title: '# ISSUE-1 — Revenue' }))).toBe(true)
  })
  it('supports artifact-only mode and an absent code analysis section', () => {
    const markdown = compactDraft({ artifactOnly: true }).replace(/### Code-path finding[\s\S]*?(?=### Assessment)/, '')
    expect(didNotReproDraftMeetsContract(markdown)).toBe(true)
    expect(reproducedDraftMeetsContract(markdown)).toBe(false)
  })
  it.each([
    ['missing expected', (m) => m.replace('Expected:', 'Desired:')],
    ['missing actual', (m) => m.replace('Actual:', 'Observed:')],
    ['empty action', (m) => m.replace(/### Assessment and next action[\s\S]*/, '### Assessment and next action\n<!-- todo -->')],
    ['unnumbered steps', (m) => m.replace(/^[12]\. /gm, '- ')],
    ['wrong order', (m) => m.replace('### Environment', '### Steps to reproduce')],
    ['missing limits', (m) => m.replace(/No equivalent prior Library build was checked\. /, '').replace('full refresh remains unverified.', 'complete refresh confirmed.')],
  ])('rejects %s', (_, transform) => expect(reproducedDraftMeetsContract(transform(compactDraft()))).toBe(false))
  it.each(['Password: hidden', 'token=hidden', 'Authorization: Bearer hidden', '`Password`: hidden', '"client_secret": "hidden"', '| Password | hidden |'])('rejects credential fields %s', (secret) => {
    expect(() => assertPublishableArtifacts({ markdown: compactDraft() + '\n' + secret, ledger: baseLedger() })).toThrow(/credential/i)
  })
  it('rejects contradictory or ledger-inconsistent regression and introducing claims in any allowed causal section', () => {
    expect(() => assertPublishableArtifacts({ markdown: compactDraft() + '\nThis is a suspected regression.', ledger: baseLedger() })).toThrow(/regression/)
    expect(() => assertPublishableArtifacts({ markdown: compactDraft(), ledger: provenRegressionLedger() })).toThrow(/changeStatus/)
    expect(() => assertPublishableArtifacts({ markdown: compactDraft() + '\nIntroduced by https://github.com/example/product/pull/10.', ledger: baseLedger() })).toThrow(/introducing/)
  })
  it('keeps legacy validation and does not reinterpret malformed legacy as compact', () => {
    const markdown = reproducedCommentDraft(baseLedger())
    expect(() => assertPublishableArtifacts({ markdown, ledger: baseLedger() })).not.toThrow()
    expect(reproducedDraftMeetsContract(markdown.replace('### Network findings', '### Environment'))).toBe(false)
  })
  it('allows absent code-path analysis and accepts the approved prose style', () => {
    const markdown = compactDraft().replace(/### Code-path finding[\s\S]*?(?=### Assessment)/, '')
    expect(reproducedDraftMeetsContract(markdown)).toBe(true)
  })
  it('rejects unsupported established-cause claims in compact causal sections', () => {
    const markdown = compactDraft() + '\nThe root cause is established by these checks.'
    expect(() => assertPublishableArtifacts({ markdown, ledger: baseLedger() })).toThrow(/established/)
  })
  it('accepts equivalent human complaint prose without literal lock metadata', () => {
    const lock = { schemaVersion: 1, primary: { surface: 'consumption', objectKind: 'grid', objectId: null,
      symptom: 'Revenue opens without data', evidence: ['ticket/description.md'] }, secondary: [] }
    expect(() => assertPublishableArtifacts({ markdown: compactDraft(), ledger: baseLedger(), lock })).not.toThrow()
  })

  it('requires a named introducing PR to match the validated introducing candidate', () => {
    const ledger = provenRegressionLedger()
    const markdown = compactDraft().replaceAll('not a proven regression', 'proven regression')
      + '\nIntroduced by https://github.com/example/product/pull/99.'
    expect(() => assertPublishableArtifacts({ markdown, ledger })).toThrow(/introducing.*match/)
  })
  it('does not let an unrelated uncertainty excuse an affirmative established claim', () => {
    const markdown = compactDraft() + '\nNo equivalent history, but the root cause is established.'
    expect(() => assertPublishableArtifacts({ markdown, ledger: baseLedger() })).toThrow(/established/)
  })

  it('accepts validated introducing/established claims and rejects inadequate controls', () => {
    const ledger = provenRegressionLedger()
    const markdown = compactDraft().replaceAll('not a proven regression', 'proven regression')
      + '\nThe root cause is established. Introduced by https://github.example/pr/10.'
    expect(() => assertPublishableArtifacts({ markdown, ledger })).not.toThrow()
    const invalid = { ...ledger, discriminatingTests: ledger.discriminatingTests.map(({ controls, ...test }) => test) }
    expect(() => assertPublishableArtifacts({ markdown, ledger: invalid })).toThrow(/control evidence/)
  })

  it('allows a natural skip reason without treating the workflow reason as a defect-cause claim', () => {
    const markdown = compactDraft({ artifactOnly: true, sections: {
      'In-house reproduction decision': 'Skipped because the captured evidence is configuration-only; request the missing runtime logs.',
    } })
    expect(() => assertPublishableArtifacts({ markdown, ledger: baseLedger() })).not.toThrow()
  })

})
