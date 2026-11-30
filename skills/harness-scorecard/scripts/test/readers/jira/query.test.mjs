import { describe, expect, it } from 'vitest'
import { aiLabelJql, claimTextJql, TEXT_FIELDS, TEXT_PAGE_SIZE, chunk, linkedJql, ownedFields, ownedJql, pageOutcome, projectJql, searchFields } from '../../../lib/readers/jira/query.mjs'

describe('JQL builders', () => {
  it('AI-label search covers every claim, verify and ai-missed label since the cutoff', () => {
    expect(aiLabelJql('2026-10-01')).toBe(
      'labels in (ai-discovered, ai-filed, ai-verify-pass, ai-verify-blocked, ai-verify-failed, ai-verify-block, ai-fix-confirmation, ai-missed, ai-verify-not-testable) AND created >= "2026-10-01" ORDER BY key ASC')
  })

  it('owned search uses the discovered QA Owner field number', () => {
    expect(ownedJql('customfield_10520')).toBe('cf[10520] = currentUser() ORDER BY key ASC')
    expect(ownedJql(null)).toBe(null)
  })

  // SPEC defect-verify-auto-mode B2: the QA consumption team's ownership, not only yours.
  it('owned search reads the roster accounts when given, else falls back to currentUser()', () => {
    expect(ownedJql('customfield_10520', ['acc-1', '5f00:abc-2'])).toBe('cf[10520] in (acc-1, 5f00:abc-2) ORDER BY key ASC')
    expect(ownedJql('customfield_10520', [])).toBe('cf[10520] = currentUser() ORDER BY key ASC')
    expect(ownedJql(null, ['acc-1'])).toBe(null)
  })

  it('owned search never puts a value that is not an account id into JQL', () => {
    expect(() => ownedJql('customfield_10520', ['acc-1) OR (1=1'])).toThrow('BAD_ACCOUNT_ID')
  })

  it('owned fields add the QA Owner field so each owned feature keeps its owner', () => {
    expect(ownedFields('customfield_10520')).toEqual(['issuetype', 'issuelinks', 'project', 'status', 'customfield_10520'])
    expect(ownedFields(null)).toEqual(['issuetype', 'issuelinks', 'project', 'status'])
  })

  it('linked-defect search joins children and linked keys, created since the cutoff', () => {
    expect(linkedJql({ parents: ['BCIN-152'], keys: ['BCFR-6617', 'BCIN-10631'], cutoff: '2026-10-01' }))
      .toBe('(parent in (BCIN-152) OR key in (BCFR-6617, BCIN-10631)) AND created >= "2026-10-01" ORDER BY key ASC')
    expect(linkedJql({ parents: [], keys: ['BCIN-1'], cutoff: '2026-10-01' }))
      .toBe('(key in (BCIN-1)) AND created >= "2026-10-01" ORDER BY key ASC')
    expect(linkedJql({ parents: [], keys: [], cutoff: '2026-10-01' })).toBe(null)
  })

  it('never puts a value that is not an issue key into JQL', () => {
    expect(linkedJql({ parents: ['BCIN-1) OR (1=1'], keys: [], cutoff: '2026-10-01' })).toBe(null)
    expect(projectJql('BCIN')).toBe('project = "BCIN"')
    expect(projectJql('bad"')).toBe(null)
  })

  it('search fields add the discovered custom fields only when found', () => {
    expect(searchFields({ qaOwner: 'customfield_10520', affectedCustomers: null })).toContain('customfield_10520')
    expect(searchFields({ qaOwner: null, affectedCustomers: null })).not.toContain(null)
  })

  it('search fields bring the summary and assignee (spec §4.8) but never the description', () => {
    const fields = searchFields({ qaOwner: null, affectedCustomers: null })
    expect(fields).toEqual(expect.arrayContaining(['summary', 'assignee', 'fixVersions']))
    expect(fields).not.toContain('description')
  })

  it('search fields bring Jira last updated, which orders the defect tables (SPEC-data-accuracy §4.6)', () => {
    expect(searchFields({ qaOwner: null, affectedCustomers: null })).toContain('updated')
  })

  it('the TC-id text search covers the claim labels only, asks for summary and description only, in small pages', () => {
    expect(claimTextJql('2026-10-01')).toBe('labels in (ai-discovered, ai-filed) AND created >= "2026-10-01" ORDER BY key ASC')
    expect(TEXT_FIELDS).toEqual(['summary', 'description'])
    expect(TEXT_PAGE_SIZE).toBeLessThan(100)
    expect(() => claimTextJql('soon')).toThrow('BAD_CUTOFF')
  })

  it('chunk splits a list without mutating it', () => {
    const list = [1, 2, 3, 4, 5]
    expect(chunk(list, 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(list).toEqual([1, 2, 3, 4, 5])
  })
})

describe('pageOutcome (token paging)', () => {
  it('isLast → last page', () => {
    expect(pageOutcome({ isLast: true, issues: [{ key: 'A-1' }] })).toEqual({ kind: 'last', issues: [{ key: 'A-1' }] })
  })
  it('a next-page token → more', () => {
    expect(pageOutcome({ isLast: false, nextPageToken: 'T2', issues: [] })).toEqual({ kind: 'more', issues: [], token: 'T2' })
  })
  it('a non-final page with no way to continue → incomplete (receipt partial)', () => {
    expect(pageOutcome({ isLast: false, issues: [{ key: 'A-1' }] }).kind).toBe('incomplete')
    expect(pageOutcome({ issues: [] }).kind).toBe('incomplete')
  })
  it('no issues array → malformed', () => {
    expect(pageOutcome({ isLast: true }).kind).toBe('malformed')
    expect(pageOutcome(null).kind).toBe('malformed')
  })
})
