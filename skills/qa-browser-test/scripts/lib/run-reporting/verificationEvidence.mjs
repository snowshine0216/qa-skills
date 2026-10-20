import { checkpointDescription } from '../progress-tracking/checkpointResolution.mjs'
// skills/qa-browser-test/scripts/lib/run-reporting/verificationEvidence.mjs
// PURE: the report's PER-SCENARIO evidence block — how each scenario was checked.
//
// Split from finalReportBuilder.mjs, which owns the prompt's SHAPE and had grown past its
// module ratchet holding this as well. It then held the run-wide coverage roll-up too,
// and crossed the same ratchet in turn; that half now lives in coverageEvidence.mjs. The
// header used to argue they belonged together because both answer "what evidence does
// this run actually have" — true, but they answer it at different grains, render into
// different report sections, and share not one helper, which is why that was the seam.
//
// Verification evidence: HOW each scenario was checked, not just what it concluded.
//
// The report said the second and never the first. `## Per-Scenario Detail` is one
// prose line per scenario, and this prompt's own Rules said "Keep section bodies
// concise (~3-6 lines each)" and "Aggregate, do not transcribe" — so it actively
// forbade the detail a reader needs to trust a pass.
//
// The substrate was already on disk and unused. Every scenario's result.json carries
// `check_results[]` with an expected value, a status, prose evidence and screenshot
// paths, and only a `(dimension, value)` roll-up of it reached the report.
//
// TWO SOURCES, IN PRIORITY ORDER. `verification[]` is the executor's own structured
// account, including an explicit `method` — the only place manual-vs-automated is
// RECORDED rather than guessed. `check_results[]` is the fallback, and it is what
// makes this work on runs already on disk: they have no `verification[]` at all.
//
// A METHOD NOBODY RECORDED READS AS UNRECORDED. Inferring "automated" from the
// shape of a check would put a claim about how the work was done into a
// customer-facing report on no evidence — the same class of invention the whole
// `unmeasurable` discipline exists to prevent.
//
// Built HERE, in code, and handed to the summarizer as ground truth, exactly as
// coverageEvidence.mjs's formatCoverageEvidenceSection is. An agent asked to compose
// these rows from raw files would be inventing the one thing a reader actually checks.
export const NO_METHOD = 'method not recorded'
const NOTHING_RECORDED = 'no verification was recorded for this scenario — neither the executor\'s '
  + 'verification[] nor a coverage check names anything that was checked here'

// A SCENARIO THAT NEVER RAN IS A DIFFERENT FINDING, and until this existed the
// section gave it the sentence above — which reads as a negligent executor for a
// scenario that had no executor at all. On BCIN-8194 that was 7 of the 21
// "recorded nothing" scenarios, overstating the executor gap by a third and
// pointing it at the wrong place; the real gap was 14 of the 16 that ran.
//
// finalReportScenarios.synthesizeMissingResults invents these entries so the
// report's Total counts every PLANNED scenario, and it already knows why each has
// nothing — a dormant canary whose master never passed, a scheduling block, or an
// executor that produced no result.json. The reason is carried through verbatim
// rather than re-derived here.
//
// JSON.stringify for a non-string: isSchedulingBlocked's branch carries a
// STRUCTURED `{code, detail}`, and interpolating it renders "[object Object]" —
// unreadable filler in the one section built to replace unreadable filler.
const reasonText = (reason) => (typeof reason === 'string' ? reason : JSON.stringify(reason))
const notExecuted = (result) => `not executed (${reasonText(result.status_reason ?? 'reason not recorded')}) `
  + '— nothing was verified here because the scenario never ran'

// A bare pipe would open an extra column and shift every later cell one place
// right, so the row after it describes a different check. Newlines collapse for the
// same reason — a table cell cannot hold one.
const vcell = (value) => (value === null || value === undefined || value === ''
  ? '—'
  : String(value).replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' '))

const screenshotList = (shots) => (Array.isArray(shots) && shots.length > 0 ? shots.join(', ') : null)

// One row from the executor's own record. `method` is passed through verbatim: it is
// the recorded fact, and normalising it here would hide an executor emitting a value
// outside the contract's enum.
const verificationRow = (entry) => `| ${vcell(entry.step)} | ${vcell(entry.method || NO_METHOD)} `
  + `| ${vcell(entry.expected)} | ${vcell(entry.observed)} | ${vcell(entry.status)} `
  + `| ${vcell([entry.evidence, screenshotList(entry.screenshots)].filter(Boolean).join(' · '))} |`

// One row from a coverage check. The `check_id` rides along with the action rather
// than only standing in for a missing one: it is the coordinate the frozen manifest
// ordered the check under, and a row a reader cannot trace back to the manifest is
// most of the way to being unverifiable itself.
const checkLabel = (check) => (check.description ?? (check.action
  ? `${check.action} (\`${check.check_id}\`)`
  : `\`${check.check_id}\``))

const checkRow = (check) => `| ${vcell(checkLabel(check))} | ${NO_METHOD} `
  + `| ${vcell(check.expected)} | — | ${vcell(check.credit_status && check.credit_status !== check.status ? `${check.status} (historical; current credit: ${check.credit_status}, presentation: ${check.presentation_compatibility})` : check.status)} `
  + `| ${vcell([check.evidence, screenshotList(check.screenshots)].filter(Boolean).join(' · '))} |`

const TABLE_HEAD = ['| check / step | method | expected | observed | status | evidence |', '|---|---|---|---|---|---|']

// THREE SOURCES, and the order matters because attribution works differently in each.
//
//   result.verification    the executor's own account. The only one carrying a METHOD.
//   result.check_results   the scenario's OWN array, attributed by the file it lives in.
//                          BCIN-8194's real rows carry `{check_id, status, evidence,
//                          screenshots}` and NO source_scenario_id or unit_id at all, so
//                          matching them by field drops every one of them — which is
//                          exactly what a first draft of this did, rendering "nothing
//                          recorded" for the two scenarios that had the most evidence.
//   the flattened list     manifest-derived v2/v3 rows, which DO carry the coordinate.
//                          Matched by field, and only for a scenario with no array of
//                          its own, so a row is never rendered twice.
const checksFor = (checkResults, scenarioId) => (checkResults || []).filter((check) => (
  check.unit_id === scenarioId || check.source_scenario_id === scenarioId
))

function checksOf(result, checkResults) {
  const own = Array.isArray(result.check_results) ? result.check_results : []
  return own.length > 0 ? own : checksFor(checkResults, result.scenario_id)
}

function verificationBlock(result, checkResults, checkpointPresentation) {
  const recorded = Array.isArray(result.verification) ? result.verification : []
  const checks = recorded.length > 0 ? [] : checksOf(result, checkResults).map((check) => {
    const current = checkResults.find((c) => c.check_id === check.check_id)
    const unitId = current?.unit_id ?? check.unit_id ?? result.scenario_id
    return { ...check, ...((checkpointPresentation || current?.description || ['unknown', 'mismatch', 'match'].includes(current?.presentation_compatibility)) ? current : {}), ...(checkpointPresentation ? { description: checkpointDescription(checkpointPresentation, unitId, check.check_id) } : {}) }
  })
  const rows = [...recorded.map(verificationRow), ...checks.map(checkRow)]
  const header = `### ${result.scenario_id} — ${String(result.status || 'unknown').toUpperCase()}`

  // Checked only when there is nothing to render: a synthesized entry never has
  // rows anyway, and ordering it this way means a real result could never be
  // silenced by a stray `result_absent` on a file that does have evidence.
  if (rows.length === 0) {
    return [header, '', result.result_absent === true ? notExecuted(result) : NOTHING_RECORDED, ''].join('\n')
  }
  return [header, '', ...TABLE_HEAD, ...rows, ''].join('\n')
}

/**
 * Pure: the ground-truth verification block, one section per scenario.
 *
 * Scenario order follows `scenarioResults` — the report's own order — so the section
 * reads alongside the pass/fail matrix rather than in a second arrangement the
 * reader has to reconcile.
 */
export function formatVerificationEvidence(scenarioResults = [], checkResults = [], { checkpointPresentation } = {}) {
  const results = Array.isArray(scenarioResults) ? scenarioResults : []
  if (results.length === 0) return ''
  return [
    '',
    '## Verification evidence per scenario (use as ground truth)',
    '',
    ...results.map((result) => verificationBlock(result, checkResults, checkpointPresentation)),
  ].join('\n')
}

// The prompt's instructions for the section this module renders, kept BESIDE the renderer
// rather than in finalReportBuilder: the columns named here and the columns emitted below
// have to agree, and two files is one more place for them to drift.
export const VERIFICATION_SECTION_SPEC = `
## Verification Detail
(One subsection per scenario, in the matrix's order, rendered from "Verification evidence
per scenario" below — GROUND TRUTH computed from the admission-filtered result projection. Keep its columns and
every row; cite screenshots as relative paths. State the METHOD exactly as recorded, and
where it reads "${NO_METHOD}" say so — never infer that a check was automated or manual
from how it is worded. A scenario whose block carries a sentence instead of a table gets
that sentence VERBATIM rather than being dropped or reworded — "no verification was
recorded" (it ran and recorded nothing) and "not executed" (it never ran) are different
findings about different people, and collapsing them into one is the misreport this
distinction exists to prevent. Units excluded by the frozen execution scope have no block here — they are listed once under "Excluded by scope" and must not be reported as "not executed".
A reader uses this section to decide whether to trust the
matrix, so an omitted check is what makes it worse than absent.)
`

// The one Rules bullet this section has to override. The report's brevity rule and its
// "aggregate, do not transcribe" rule both forbid an evidence appendix outright, so the
// exemption ships with the section instead of being remembered separately.
export const VERIFICATION_BREVITY_RULE = `- Keep section bodies concise (~3-6 lines each), and aggregate rather than transcribe —
  **except \`## Verification Detail\`**, the evidence appendix, exempt from both: every
  recorded check gets its row.`
