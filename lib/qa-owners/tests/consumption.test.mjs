import { describe, expect, it } from 'vitest'
import { CONSUMPTION_QA_OWNERS, consumptionQueueJql, jqlAccountList } from '../consumption.mjs'

describe('consumption QA owner roster', () => {
  it('holds the 13 RTT accounts of filter 30581, frozen', () => {
    expect(CONSUMPTION_QA_OWNERS.accounts).toHaveLength(13)
    expect(CONSUMPTION_QA_OWNERS.filterId).toBe('30581')
    expect(Object.isFrozen(CONSUMPTION_QA_OWNERS.accounts)).toBe(true)
  })
  it('renders a comma-separated JQL account list', () => {
    expect(jqlAccountList(['a', 'b'])).toBe('a, b')
  })
  it('builds the auto-mode queue: QA Owner or assignee in the roster', () => {
    const jql = consumptionQueueJql(['x1', 'x2'])
    expect(jql).toBe('type = Defect AND status = "Ready For Validation" AND ("QA Owner" in (x1, x2) OR assignee in (x1, x2)) ORDER BY updatedDate ASC')
  })
  it('refuses an account id that is not a plain Jira account id', () => {
    expect(() => jqlAccountList(['ok', 'bad) OR 1=1'])).toThrow('BAD_ACCOUNT_ID')
  })
})
