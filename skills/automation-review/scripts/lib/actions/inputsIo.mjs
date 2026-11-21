// The action indicators' inputs, read at the I/O edge (SPEC-actions F3 "Facts, one writer each"):
//   approvals  <dataRoot>/…/registry/approvals.jsonl     (handoff/io.mjs)
//   outcomes   <dataRoot>/…/registry/outcomes.jsonl      (outcomes/events.mjs)
//   results    handoff/<jira|fix>/<slug>.result.json { status, reason?, at, ref? }, written by run.sh file (F4) /
//              run.sh fix-record (F5), the latest of the caseKey across the window (actions/resultsIo.mjs); an
//              unreadable or unknown one is a failed attempt
//   repro      <runDir>/hand/<slug>/REPRO.md of each hand result (run.json hand.results), by caseKey
// An invalid registry never stops a render: it is read as empty with a warning.
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { readApprovals } from '../handoff/io.mjs'
import { resultsAcrossWindow } from './resultsIo.mjs'
import { readOutcomes } from '../outcomes/events.mjs'

export { RESULT_STATUSES, resultPath } from './resultsIo.mjs'

const exists = (path) => access(path).then(() => true, () => false)
const caseKeyOf = (caseId) => caseId.slice((runIdOfCaseId(caseId) ?? '').length + 1)
const siblingIds = (r) => (r.siblings ?? []).map((s) => (typeof s === 'string' ? s : s.caseId))

const reproOf = async (runDir, handResults) => {
  const found = await Promise.all(handResults.map(async (r) => {
    const rel = `hand/${r.slug}/REPRO.md`
    return (await exists(join(runDir, rel))) ? [r.caseId, ...siblingIds(r)].map((id) => [caseKeyOf(id), rel]) : []
  }))
  return Object.fromEntries(found.flat())
}

const registry = (read, key, name) => (read.ok
  ? { list: read[key], warnings: [], invalid: [] }
  : { list: [], warnings: [`${name}.jsonl unreadable (${read.errors[0]}); read as empty`], invalid: [{ registry: name, path: read.path, errors: read.errors }] })

/**
 * approvals.jsonl and outcomes.jsonl, read once: { approvals, outcomes, warnings, invalid }. A caller that reads many
 * runs (actions/recentRunsIo.mjs) passes them to readActionInputs as `registries` (Checkpoint F O3).
 */
export const readActionRegistries = async (dataRoot) => {
  const [approvals, outcomes] = await Promise.all([
    readApprovals(dataRoot).then((r) => registry(r, 'approvals', 'approvals')),
    readOutcomes(dataRoot).then((r) => registry(r, 'outcomes', 'outcomes')),
  ])
  return {
    approvals: approvals.list, outcomes: outcomes.list,
    warnings: [...approvals.warnings, ...outcomes.warnings], invalid: [...approvals.invalid, ...outcomes.invalid],
  }
}

/**
 * `invalid` names each unreadable registry ({ registry, path, errors }): a render goes on with the warning,
 * an approval refuses (cli/approveGate.mjs). `registries` = readActionRegistries' result when already read.
 * @returns {Promise<{ approvals, outcomes, results, repro, warnings, invalid }>}
 */
export const readActionInputs = async ({ runDir, run, cases, dataRoot, registries = null }) => {
  const [reg, results, repro] = await Promise.all([
    registries ?? readActionRegistries(dataRoot),
    resultsAcrossWindow({ dataRoot, run, runDir, cases }),
    reproOf(runDir, run?.hand?.results ?? []),
  ])
  return { approvals: reg.approvals, outcomes: reg.outcomes, results, repro, warnings: reg.warnings, invalid: reg.invalid }
}
