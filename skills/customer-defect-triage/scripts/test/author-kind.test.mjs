import { describe, expect, it } from 'vitest'
import reviewedPolicy from '../../config/comment-author-policy.json' with { type: 'json' }
import { classifyAuthor } from '../lib/author-kind.mjs'

const POLICY = {
  automationDisplayNames: ['Gamma AI'],
  integrationDisplayNames: ['Jira Integration'],
  automationAccountIds: ['gamma-account-id'],
  integrationAccountIds: ['jira-integration-account-id'],
}

describe('classifyAuthor', () => {
  it.each([
    [{ accountId: 'gamma-account-id', accountType: 'app' }, 'automation'],
    [{ accountId: 'jira-integration-account-id', accountType: 'app' }, 'integration'],
    [{ accountId: 'person-1', accountType: 'atlassian' }, 'human'],
    [{ accountId: null, accountType: 'unknown' }, 'unknown'],
  ])('classifies %j as %s', (author, expected) => {
    expect(classifyAuthor(author, POLICY)).toBe(expected)
  })

  it('uses reviewed account IDs for configured author kinds', () => {
    expect(classifyAuthor({
      accountId: '712020:e5c05069-12d8-41be-ad70-467f670ccdca', accountType: 'app',
    }, reviewedPolicy)).toBe('automation')
    expect(classifyAuthor({
      accountId: '712020:82dc7a64-83b7-48c8-9fe6-ce896a320b6c', accountType: 'app',
    }, reviewedPolicy)).toBe('integration')
  })

  it('gives an exact account ID precedence over conflicting display metadata', () => {
    expect(classifyAuthor({
      accountId: 'jira-integration-account-id', displayName: 'Gamma AI', accountType: 'atlassian',
    }, POLICY)).toBe('integration')
  })

  it('keeps unreviewed app accounts unknown even when they use a reviewed display name', () => {
    expect(classifyAuthor({
      accountId: 'unreviewed-app', displayName: 'Gamma AI', accountType: 'app',
    }, POLICY)).toBe('unknown')
  })

  it('uses a reviewed display name only as a non-app identity-less fallback', () => {
    expect(classifyAuthor({
      accountId: null, displayName: 'Gamma AI', accountType: 'atlassian',
    }, POLICY)).toBe('automation')
  })
})
