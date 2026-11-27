// The QA consumption team roster (Jira filter 30581) shared by defect-verify (auto-mode queue, pilot sample) and the
// harness scorecard (verify coverage scope). Pure apart from the one JSON import; edit consumption.json, not code.
import roster from './consumption.json' with { type: 'json' }

const ACCOUNT_ID = /^[A-Za-z0-9:-]+$/

export const CONSUMPTION_QA_OWNERS = Object.freeze({
  name: roster.name, filterId: roster.filterId, accounts: Object.freeze([...roster.accounts]),
})

/** accounts → "a, b" for a JQL `in (...)`; throws BAD_ACCOUNT_ID on anything that is not a plain account id. */
export const jqlAccountList = (accounts) => {
  if (accounts.some((a) => typeof a !== 'string' || !ACCOUNT_ID.test(a))) throw new Error('BAD_ACCOUNT_ID')
  return accounts.join(', ')
}

/** The auto-mode verify queue: Ready For Validation defects whose QA Owner or assignee is on the roster. */
export const consumptionQueueJql = (accounts = CONSUMPTION_QA_OWNERS.accounts) => {
  const list = jqlAccountList(accounts)
  return `type = Defect AND status = "Ready For Validation" AND ("QA Owner" in (${list}) OR assignee in (${list})) ORDER BY updatedDate ASC`
}
