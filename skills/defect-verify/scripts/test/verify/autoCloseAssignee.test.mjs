// A passed auto-mode defect whose assignee is on the auto-close list is closed without DEFECT_VERIFY_AUTO_CLOSE.
import { describe, it, expect } from 'vitest'
import { assigneeAutoCloses, autoCloseAssigneesOf, DEFAULT_AUTO_CLOSE_ASSIGNEES } from '../../lib/verify/autoCloseAssignee.mjs'

const XUYIN = '5c6689ca27daf22edc5dc5be'
const issueOf = (accountId) => ({ fields: { assignee: accountId === undefined ? null : { accountId } } })

describe('autoCloseAssigneesOf', () => {
  it('defaults to the xuyin Jira account', () => {
    expect(DEFAULT_AUTO_CLOSE_ASSIGNEES).toEqual([XUYIN])
    expect(autoCloseAssigneesOf({})).toEqual([XUYIN])
    expect(autoCloseAssigneesOf(undefined)).toEqual([XUYIN])
  })
  it('DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES replaces the list (comma separated, trimmed)', () => {
    expect(autoCloseAssigneesOf({ DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES: ' a1 , b2,,' })).toEqual(['a1', 'b2'])
  })
  it('an empty value switches the per-assignee close off', () => {
    expect(autoCloseAssigneesOf({ DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES: '' })).toEqual([])
  })
})

describe('assigneeAutoCloses', () => {
  it('is true for an assignee on the list', () => {
    expect(assigneeAutoCloses(issueOf(XUYIN), {})).toBe(true)
  })
  it('is false for another assignee, no assignee or a malformed issue', () => {
    expect(assigneeAutoCloses(issueOf('someone-else'), {})).toBe(false)
    expect(assigneeAutoCloses(issueOf(undefined), {})).toBe(false)
    expect(assigneeAutoCloses(null, {})).toBe(false)
    expect(assigneeAutoCloses({}, {})).toBe(false)
  })
  it('follows the env override', () => {
    expect(assigneeAutoCloses(issueOf('a1'), { DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES: 'a1' })).toBe(true)
    expect(assigneeAutoCloses(issueOf(XUYIN), { DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES: 'a1' })).toBe(false)
  })
})
