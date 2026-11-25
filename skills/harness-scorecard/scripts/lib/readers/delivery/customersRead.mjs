// I/O: one release's customer search (SPEC-feature-delivery §5 customer.by-feature, T6). Jira only through
// the invoker (jira-read.sh `search`, token-paged). Never throws: a failed search is a warning
// (mergeSearches), so the release receipt is partial and the rows read so far are kept.
import { mapLimit } from '../jira/client.mjs'
import { mergeSearches, searchAll } from '../jira/search.mjs'
import { customerJqls, customerRows } from './customers.mjs'
import { DEFECT_FIELDS } from './defects.mjs'

const CONCURRENCY = 4

// features: the release's delivery-feature facts → { rows, quarantine, searches, notes }.
export const readCustomers = async (invoke, { features, release, readAt }) => {
  const plan = customerJqls(features)
  const results = await mapLimit(plan.jqls, CONCURRENCY, (jql) => searchAll(invoke, { name: 'customers', jql, fields: [...DEFECT_FIELDS] }))
  const search = mergeSearches('customers', results)
  const { rows, quarantine } = customerRows({ issues: search.issues, release, readAt })
  return {
    rows,
    quarantine,
    searches: plan.jqls.length ? [search] : [],
    notes: { customers: { since: plan.since, projects: plan.projects, rows: rows.length, ...(plan.reason ? { skipped: plan.reason } : {}) } },
  }
}
