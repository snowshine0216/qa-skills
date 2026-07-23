// Pure: shared status-count aggregation for progress artifacts. Every
// consumer that derives a status_summary from a list of scenarios (v1/v2
// parseTestProgress, later sharded-progress assembly) routes through this
// single taxonomy so the five categories never drift apart between call
// sites.
//
// Taxonomy: pass → completed; fail/degraded → failed; blocked → blocked;
// skipped/reference → skipped; every other status → pending. All five
// category keys are always present, even at zero, and always sum to total.

const CATEGORY_BY_STATUS = {
  pass: 'completed',
  fail: 'failed',
  degraded: 'failed',
  blocked: 'blocked',
  'no-result': 'no_result',
  skipped: 'skipped',
  reference: 'skipped',
}

function categoryFor(status) {
  return CATEGORY_BY_STATUS[status] ?? 'pending'
}

const EMPTY_SUMMARY = {
  total: 0, completed: 0, failed: 0, blocked: 0, no_result: 0, skipped: 0, pending: 0,
}

/**
 * Pure: fold `scenarios` (each with a `.status`) into
 * { total, completed, failed, blocked, skipped, pending }. Does not mutate
 * `scenarios` or any scenario entry.
 */
export function summarizeProgressStatuses(scenarios) {
  return scenarios.reduce(
    (acc, scenario) => {
      const category = categoryFor(scenario.status)
      return {
        ...acc,
        total: acc.total + 1,
        [category]: acc[category] + 1,
      }
    },
    { ...EMPTY_SUMMARY },
  )
}
