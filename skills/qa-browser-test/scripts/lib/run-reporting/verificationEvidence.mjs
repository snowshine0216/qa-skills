// skills/qa-browser-test/scripts/lib/run-reporting/verificationEvidence.mjs
// PURE: the report's two evidence blocks — per-scenario verification, and the
// coverage-contract roll-up by (dimension, value) / (action, expected).
//
// Split from finalReportBuilder.mjs, which owns the prompt's SHAPE and had grown past its
// module ratchet holding these as well. They belong together: both answer "what evidence
// does this run actually have", and a reader comparing them should not have to switch files.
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
// formatCoverageEvidenceSection is. An agent asked to compose these rows from raw
// files would be inventing the one thing a reader actually checks.
export const NO_METHOD = 'method not recorded'
const NOTHING_RECORDED = 'no verification was recorded for this scenario — neither the executor\'s '
  + 'verification[] nor a coverage check names anything that was checked here'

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
const checkLabel = (check) => (check.action
  ? `${check.action} (\`${check.check_id}\`)`
  : `\`${check.check_id}\``)

const checkRow = (check) => `| ${vcell(checkLabel(check))} | ${NO_METHOD} `
  + `| ${vcell(check.expected)} | — | ${vcell(check.status)} `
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
  check.source_scenario_id === scenarioId || (!check.source_scenario_id && check.unit_id === scenarioId)
))

function checksOf(result, checkResults) {
  const own = Array.isArray(result.check_results) ? result.check_results : []
  return own.length > 0 ? own : checksFor(checkResults, result.scenario_id)
}

function verificationBlock(result, checkResults) {
  const recorded = Array.isArray(result.verification) ? result.verification : []
  const checks = recorded.length > 0 ? [] : checksOf(result, checkResults)
  const rows = [...recorded.map(verificationRow), ...checks.map(checkRow)]
  const header = `### ${result.scenario_id} — ${String(result.status || 'unknown').toUpperCase()}`

  if (rows.length === 0) return [header, '', NOTHING_RECORDED, ''].join('\n')
  return [header, '', ...TABLE_HEAD, ...rows, ''].join('\n')
}

/**
 * Pure: the ground-truth verification block, one section per scenario.
 *
 * Scenario order follows `scenarioResults` — the report's own order — so the section
 * reads alongside the pass/fail matrix rather than in a second arrangement the
 * reader has to reconcile.
 */
export function formatVerificationEvidence(scenarioResults = [], checkResults = []) {
  const results = Array.isArray(scenarioResults) ? scenarioResults : []
  if (results.length === 0) return ''
  return [
    '',
    '## Verification evidence per scenario (use as ground truth)',
    '',
    ...results.map((result) => verificationBlock(result, checkResults)),
  ].join('\n')
}

// Pure: one evidence row for an ITERATION check_result (dimension, value).
function formatDimensionEvidenceRow(c) {
  return `- (${c.dimension}, ${c.value}) — unit \`${c.unit_id ?? ''}\` — **${c.status}** — evidence: ${c.evidence ? JSON.stringify(c.evidence) : '(none)'}`
}

// Pure: one evidence row for an ACCEPTANCE check_result (action/expected, no dimension/
// value) — fix A3 part 3, Task 8.
function formatAcceptanceEvidenceRow(c) {
  return `- ${c.action} → ${c.expected} — unit \`${c.unit_id ?? ''}\` — **${c.status}** — evidence: ${c.evidence ? JSON.stringify(c.evidence) : '(none)'}`
}

// Pure: coverage-contract v2 (Task 8) — one evidence pointer per check, sorted within
// its own kind for a stable diff. `checkResults` is the run's flattened check_results[]
// (checkResult.mjs's deriveCheckResults). Distinguish what to render/drop by
// `check_kind`, never by null-ness: an ACCEPTANCE check_result (dimension/value are
// null, action/expected are the oracle) renders as its own `action → expected` row;
// the pre-existing null-dimension parity-canary ITERATION check (dimension/value both
// null — buildSecondaryCandidates' member fallback for a zero-iteration scenario) has
// no (dimension, value) coordinate worth rendering and stays dropped, exactly as
// before this task; every other ITERATION check_result renders its (dimension, value)
// row unchanged.
export function formatCoverageEvidenceSection(checkResults) {
  const all = checkResults || []
  const acceptanceRows = all.filter((c) => c.check_kind === 'acceptance')
  const dimensionRows = all.filter((c) => c.check_kind !== 'acceptance' && c.dimension != null && c.value != null)
  if (acceptanceRows.length === 0 && dimensionRows.length === 0) return ''

  const sortedDimension = [...dimensionRows].sort((a, b) =>
    String(a.dimension).localeCompare(String(b.dimension)) || String(a.value).localeCompare(String(b.value)))
  const sortedAcceptance = [...acceptanceRows].sort((a, b) =>
    String(a.action).localeCompare(String(b.action)) || String(a.expected).localeCompare(String(b.expected)))

  const rows = [...sortedDimension.map(formatDimensionEvidenceRow), ...sortedAcceptance.map(formatAcceptanceEvidenceRow)].join('\n')
  return `

## Coverage Evidence by (dimension, value)

${rows}
`
}

// The prompt's instructions for the section this module renders, kept BESIDE the renderer
// rather than in finalReportBuilder: the columns named here and the columns emitted below
// have to agree, and two files is one more place for them to drift.
export const VERIFICATION_SECTION_SPEC = `
## Verification Detail
(One subsection per scenario, in the matrix's order, rendered from "Verification evidence
per scenario" below — GROUND TRUTH computed from each result.json. Keep its columns and
every row; cite screenshots as relative paths. State the METHOD exactly as recorded, and
where it reads "${NO_METHOD}" say so — never infer that a check was automated or manual
from how it is worded. A scenario whose block says nothing was recorded gets that
sentence verbatim rather than being dropped. A reader uses this section to decide whether
to trust the matrix, so an omitted check is what makes it worse than absent.)
`

// The one Rules bullet this section has to override. The report's brevity rule and its
// "aggregate, do not transcribe" rule both forbid an evidence appendix outright, so the
// exemption ships with the section instead of being remembered separately.
export const VERIFICATION_BREVITY_RULE = `- Keep section bodies concise (~3-6 lines each), and aggregate rather than transcribe —
  **except \`## Verification Detail\`**, the evidence appendix, exempt from both: every
  recorded check gets its row.`
