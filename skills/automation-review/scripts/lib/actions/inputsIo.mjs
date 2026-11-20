// The action indicators' inputs, read at the I/O edge (SPEC-actions F3 "Facts, one writer each"):
//   approvals  <dataRoot>/…/registry/approvals.jsonl     (handoff/io.mjs)
//   outcomes   <dataRoot>/…/registry/outcomes.jsonl      (outcomes/events.mjs)
//   results    <runDir>/handoff/<jira|fix>/<slug>.result.json { status, reason?, at }, written by
//              run.sh file (F4) / run.sh fix-record (F5); an unreadable or unknown one is a failed attempt
//   repro      <runDir>/hand/<slug>/REPRO.md of each hand result (run.json hand.results), by caseKey
// An invalid registry never stops a render: it is read as empty with a warning.
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runIdOfCaseId, slug } from '../../../../../lib/qa-review/index.mjs'
import { readApprovals } from '../handoff/io.mjs'
import { readOutcomes } from '../outcomes/events.mjs'
import { dataRootOfRun } from '../runstate/handoffPhase.mjs'

export const RESULT_STATUSES = Object.freeze({ jira: ['filed', 'linked', 'failed'], fix: ['draft-pr', 'proposal-only', 'failed'] })

export const resultPath = (target, caseId) => join('handoff', target, `${slug(caseId)}.result.json`)

const unreadable = (rel, detail = '') => ({ status: 'failed', reason: `unreadable result file ${rel}${detail}`, at: null })

// A reason is trimmed; a blank one is dropped (cases[].actions reasons must be non-empty).
const reasonOf = (reason) => (typeof reason === 'string' && reason.trim() !== '' ? { reason: reason.trim() } : {})

// { missing } | { value } | { broken }: a missing file is no attempt; a broken one a failed attempt.
const readJson = async (path) => {
  try {
    return { value: JSON.parse(await readFile(path, 'utf8')) }
  } catch (error) {
    return error.code === 'ENOENT' ? { missing: true } : { broken: true }
  }
}

const readResult = async (runDir, target, caseId) => {
  const rel = resultPath(target, caseId)
  const read = await readJson(join(runDir, rel))
  if (read.missing) return null
  if (read.broken) return unreadable(rel)
  const { value } = read
  if (!RESULT_STATUSES[target].includes(value?.status)) return unreadable(rel, ` (status ${value?.status})`)
  return { status: value.status, ...reasonOf(value.reason), at: value.at ?? null }
}

const resultsOf = async (runDir, cases) => Object.fromEntries(await Promise.all(cases.map(async (c) => [
  c.caseId, { jira: await readResult(runDir, 'jira', c.caseId), fix: await readResult(runDir, 'fix', c.caseId) },
])))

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
 * `invalid` names each unreadable registry ({ registry, path, errors }): a render goes on with the warning,
 * an approval refuses (cli/approveGate.mjs).
 * @returns {Promise<{ approvals, outcomes, results, repro, warnings, invalid }>}
 */
export const readActionInputs = async ({ runDir, run, cases, dataRoot = dataRootOfRun(runDir) }) => {
  const [approvals, outcomes, results, repro] = await Promise.all([
    readApprovals(dataRoot).then((r) => registry(r, 'approvals', 'approvals')),
    readOutcomes(dataRoot).then((r) => registry(r, 'outcomes', 'outcomes')),
    resultsOf(runDir, cases),
    reproOf(runDir, run?.hand?.results ?? []),
  ])
  return {
    approvals: approvals.list, outcomes: outcomes.list, results, repro,
    warnings: [...approvals.warnings, ...outcomes.warnings], invalid: [...approvals.invalid, ...outcomes.invalid],
  }
}
