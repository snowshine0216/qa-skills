import { describe, expect, it } from 'vitest'
import reviewedPolicy from '../../config/comment-author-policy.json' with { type: 'json' }
import { classifyAuthor } from '../lib/author-kind.mjs'

const automationAccountId = reviewedPolicy.automationAccountIds.at(0)
const integrationAccountId = reviewedPolicy.integrationAccountIds.at(0)
const automationDisplayName = reviewedPolicy.automationDisplayNames.at(0)

describe('classifyAuthor', () => {
  it.each([
    [{ accountId: automationAccountId, accountType: 'app' }, 'automation'],
    [{ accountId: integrationAccountId, accountType: 'app' }, 'integration'],
    [{ accountId: 'person-1', accountType: 'atlassian' }, 'human'],
    [{ accountId: null, accountType: 'unknown' }, 'unknown'],
  ])('classifies %j as %s', (author, expected) => {
    expect(classifyAuthor(author, reviewedPolicy)).toBe(expected)
  })

  it('binds the reviewed policy to its non-authorizing historical evidence and revised promotion context', () => {
    expect(reviewedPolicy.automationAccountIds).toHaveLength(2)
    expect(reviewedPolicy.integrationAccountIds).toHaveLength(1)
    expect(reviewedPolicy.provenance).toEqual({
      decisionAuthority: 'reviewed_stage2_policy',
      historicalEvidence: {
        artifactPath: '/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1/author-provenance.md',
        sha256: '7c9b7757d05ba7ff319decaf3e40eb0adc436032d287cb827ee637f18fe06fe6',
        generatedFromCommit: 'ac43c1db7b815fa8dbc74d81d7d13c7f28e137a0',
        authorizing: false,
      },
      revisedStage1: {
        gateCommit: 'f50a8cc1fa902eff083e6cc6723b79bc869414d3',
        promotionSealSha256: '8e76f4cde18ed8d7a41fa83d23182c2e4e113d9f5b98498722b2849bc6da0f9a',
        bootstrapCommit: '6445032d80df7a4d7bac9c7002c69fe1b2b3c0eb',
      },
    })
  })

  it('gives an exact account ID precedence over conflicting display metadata', () => {
    expect(classifyAuthor({
      accountId: integrationAccountId, displayName: automationDisplayName, accountType: 'atlassian',
    }, reviewedPolicy)).toBe('integration')
  })

  it('keeps unreviewed app accounts unknown even when they use a reviewed display name', () => {
    expect(classifyAuthor({
      accountId: 'unreviewed-app', displayName: automationDisplayName, accountType: 'app',
    }, reviewedPolicy)).toBe('unknown')
  })

  it('does not let a reviewed display name replace a known Atlassian author', () => {
    expect(classifyAuthor({
      accountId: 'unreviewed-atlassian', displayName: automationDisplayName, accountType: 'atlassian',
    }, reviewedPolicy)).toBe('human')
  })

  it('uses a reviewed display name only when the account ID is missing', () => {
    expect(classifyAuthor({
      accountId: null, displayName: automationDisplayName, accountType: 'atlassian',
    }, reviewedPolicy)).toBe('automation')
  })
})
