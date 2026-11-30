import { describe, it, expect } from 'vitest'
import { QA_OWNER_FIELD_NAME, pickOwner, qaOwnerFieldId, runOwner } from '../../lib/verify/owner.mjs'

const NAMES = { summary: 'Summary', customfield_10520: 'QA Owner', assignee: 'Assignee' }
const QA = { accountId: '557058:qa', displayName: 'Quinn QA' }
const DEV = { accountId: '5c-dev', displayName: 'Dana Dev' }
const issue = (fields, names = NAMES) => ({ key: 'BCIN-1', names, fields })

describe('qaOwnerFieldId', () => {
  it('finds the field named "QA Owner" in the issue names', () => {
    expect(QA_OWNER_FIELD_NAME).toBe('QA Owner')
    expect(qaOwnerFieldId(NAMES)).toBe('customfield_10520')
    expect(qaOwnerFieldId({ customfield_99: 'QA Owner' })).toBe('customfield_99')
  })
  it('is null when no field has that name', () => {
    for (const names of [{}, null, undefined, { customfield_1: 'QA owner (old)' }]) expect(qaOwnerFieldId(names)).toBeNull()
  })
})

describe('pickOwner', () => {
  it('the QA Owner field wins', () => {
    expect(pickOwner(issue({ customfield_10520: QA, assignee: DEV }))).toEqual({ ...QA, source: 'qa-owner' })
  })
  it('falls back to the assignee when QA Owner is empty or the field is unknown', () => {
    expect(pickOwner(issue({ customfield_10520: null, assignee: DEV }))).toEqual({ ...DEV, source: 'assignee' })
    expect(pickOwner(issue({ customfield_10520: QA, assignee: DEV }, {}))).toEqual({ ...DEV, source: 'assignee' })
  })
  it('none when neither is set', () => {
    expect(pickOwner(issue({ customfield_10520: null, assignee: null }))).toEqual({ accountId: null, displayName: null, source: 'none' })
    expect(pickOwner({})).toEqual({ accountId: null, displayName: null, source: 'none' })
  })
  it('a user without a display name shows its account id', () => {
    expect(pickOwner(issue({ customfield_10520: { accountId: 'a1' } }))).toEqual({ accountId: 'a1', displayName: 'a1', source: 'qa-owner' })
  })
  it('carries the email only when Jira shows one (V4.4)', () => {
    const withEmail = { ...QA, emailAddress: 'quinn@example.com' }
    expect(pickOwner(issue({ customfield_10520: withEmail }))).toEqual({ ...QA, email: 'quinn@example.com', source: 'qa-owner' })
    expect(pickOwner(issue({ customfield_10520: { ...QA, emailAddress: '' } }))).toEqual({ ...QA, source: 'qa-owner' })
  })
})

describe('runOwner', () => {
  const deps = (raw) => ({ env: { X: '1' }, fetchIssueWithNames: async (key, env) => { deps.seen = [key, env]; return raw } })
  it('prints one line, read-only', async () => {
    const res = await runOwner(['BCIN-1'], deps(issue({ customfield_10520: QA })))
    expect(res).toEqual({ code: 0, stdout: 'Quinn QA (557058:qa) from QA Owner\n', stderr: '' })
  })
  it('--json prints { accountId, displayName, source }', async () => {
    const res = await runOwner(['BCIN-1', '--json'], deps(issue({ assignee: DEV })))
    expect(JSON.parse(res.stdout)).toEqual({ ...DEV, source: 'assignee' })
  })
  it('none prints a warning and exits 0', async () => {
    const res = await runOwner(['BCIN-1', '--json'], deps(issue({})))
    expect(res.code).toBe(0)
    expect(JSON.parse(res.stdout).source).toBe('none')
    expect(res.stderr).toMatch(/warning.*no QA Owner or assignee.*no mention/i)
  })
  it('exits 1 on a bad key without reading Jira', async () => {
    const d = { fetchIssueWithNames: async () => { throw new Error('must not read') } }
    expect((await runOwner(['nope'], d)).code).toBe(1)
  })
})
