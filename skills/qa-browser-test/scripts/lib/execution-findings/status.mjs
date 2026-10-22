export function executionFindingsStatus(index) {
  return { index_path: index.index_path, unresolved: index.unresolved,
    records: index.records.map(({ title, state, context, affected_cases, next_action, record_path, readiness }) =>
      ({ title, state, attempt: context.attempt, affected_cases, next_action, record_path, readiness })),
    failures: index.failures, errors: index.errors }
}
export function formatExecutionFindings(status) {
  if (!status || (!status.records?.length && !status.failures?.length && !status.errors?.length)) return []
  return [`  execution findings: ${status.index_path} (${status.unresolved} unresolved)`,
    ...(status.records ?? []).map((row) => `    ${row.state}: ${row.title}; next: ${row.next_action}`),
    ...(status.failures ?? []).map((row) => `    PAUSED ${row.unit_id}: ${row.next_action}`),
    ...(status.errors ?? []).map(() => '    Execution findings store unreadable; repair storage before continuing affected executors.')]
}
