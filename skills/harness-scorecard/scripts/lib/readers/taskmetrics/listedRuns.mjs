// The run folders (under output/) a task-metric record's context lists besides its own folder. Pure.
// A shared_session record's context.shared_runs holds `<skill>/<folder>/…` paths; a defect-verify verify_batch
// record's context.batch_runs holds `KEY/run`, relative to output/defect-verify (defect-verify batchRecord.mjs).
const VERIFY_SKILL = 'defect-verify'

// `KEY/run` → `defect-verify/KEY/run`; a path already under defect-verify/ stays as it is.
const underVerify = (run) => (run.startsWith(`${VERIFY_SKILL}/`) ? run : `${VERIFY_SKILL}/${run}`)

const split = (value) => (typeof value === 'string' ? value.split(';').map((d) => d.trim()).filter(Boolean) : [])

/** row: a task-metric row → the run folders its context lists, shared runs first. */
export const listedRuns = (row) => {
  const context = row.facts?.context
  const batch = row.facts?.skill === VERIFY_SKILL ? split(context?.batch_runs).map(underVerify) : []
  return [...split(context?.shared_runs), ...batch]
}
