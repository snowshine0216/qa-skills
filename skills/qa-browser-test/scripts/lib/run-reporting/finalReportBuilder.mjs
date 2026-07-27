// Pure: prompt + spawn-manifest builders for the final_report stage.

import { join } from 'node:path'
import { ERROR_CODES } from '../defect-detection/errorCodes.mjs'
import { materializeProjection } from '../coverage-contract/manifestReconcile.mjs'

// Pure: fix A1 (Task 2) — the set of planned scenarios the final report's
// Total/Pass/Fail/Blocked counts derive from. For a v1 run (no frozen manifest) this is
// exactly `taskScenarios`, unchanged. For a v2 run, `taskScenarios` is first materialized
// against the frozen manifest's browser execution units so a truncated or stale
// task.json projection can never undercount the report's denominator — every manifest
// browser unit is represented, seeded pending if it produced no result.
export function resolvePlannedScenarios({ manifest, taskScenarios = [] }) {
  if (!manifest) return taskScenarios
  return materializeProjection({ manifest, scenarios: taskScenarios }).scenarios
}

// Pure: coverage-contract v2 (Task 8) — render the run's strict-precedence status
// (statusAggregate.mjs) as its own report section, distinct from the plain pass/fail
// counts above. `coverageStatus` is a buildCoverageSummary()/aggregateStatus() result
// ({status, counts, review_waived}); a falsy value means a v1 run — no section at all.
function formatCoverageStatusSection(coverageStatus) {
  if (!coverageStatus) return ''
  const { status, counts: c, review_waived } = coverageStatus
  const waiverNote = review_waived
    ? '\n> **Review waiver in effect** — a qualitative review finding was waived (proceed-at-risk, never a deterministic coverage violation). See `review_waiver.json`.'
    : ''
  return `

## Coverage Status

**Overall:** ${status}${waiverNote}

- Source scenarios: ${c.source_scenarios}
- Browser execution units: ${c.browser_units}  ·  Unsupported (non-browser) units: ${c.unsupported_units}
- Master checks: ${c.master_pass}/${c.master_checks} pass
- Parity canaries: ${c.parity_canaries_pass}/${c.parity_canaries} pass
- Conditional/activated diagnostics: ${c.conditional_activated_pass}/${c.conditional_activated} pass (of ${c.conditional_total} predeclared)
- Setup steps: ${c.setup_steps_done ?? 0}/${c.setup_steps_total ?? 0}

Render \`pass_with_parity\` and \`partial\` distinctly from a bare \`pass\` wherever status appears in this report — never collapse them to the same label.
`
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
function formatCoverageEvidenceSection(checkResults) {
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

// Phase 2a (BCIN-8194): a run that completed only because a human waived a run-accounting
// gate must never read like a run that satisfied it. Every applied waiver is rendered in
// the report with its gate, its reason and the person who approved it. No waivers => the
// section is absent entirely, so an ordinary run's report is unchanged.
function formatGateWaiverSection(gateWaivers) {
  const applied = gateWaivers ?? []
  if (applied.length === 0) return ''
  const rows = applied
    .map((w) => `- \`${w.gate}\` — ${w.reason} (approved by ${w.approved_by}${w.waived_at ? ` on ${w.waived_at}` : ''})`)
    .join('\n')
  return [
    '',
    '### Waived Gates',
    'This run did NOT satisfy the following run-accounting gates; it completed under an',
    'explicit, recorded waiver. State this plainly — do not present a waived gate as passed.',
    rows,
    '',
  ].join('\n')
}

// Phase 1c (BCIN-8194): a skipped knowledge_save means this run captured NOTHING durable —
// exactly the failure that went unnoticed for days because the skip was a silent 40ms no-op.
// When it happens, the report says so at the top, with the reason.
function formatKnowledgeSaveSection(reason) {
  if (!reason) return ''
  return [
    '',
    '### Knowledge Capture — NOT SAVED',
    `This run did not persist its knowledge: ${reason}`,
    'Findings recorded during execution may be lost. Say so plainly; do not present this run',
    'as having contributed knowledge.',
    '',
  ].join('\n')
}

export function buildFinalReportPrompt({
  runId, runDir, summary, scenarioResults, outputFile, strategyTestRunDir, costReportAvailable = true, findingsSection = '',
  coverageStatus = null, checkResults = [], gateWaivers = [], knowledgeSaveSkipped = null,
  progressSnapshotPath = null, objectsSnapshotPath = null, reviewSnapshotPath = null,
}) {
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildFinalReportPrompt: strategyTestRunDir is required')
  }
  const counts = `Total: ${summary.total}\nPass: ${summary.pass}\nFail: ${summary.fail}\nBlocked: ${summary.blocked}`
  const perScenarioRows = scenarioResults
    .map(r => {
      const obsList = (r.observations || []).map(o => `    - ${o}`).join('\n')
      const lessons = (r.lessons || [])
        .map(l => typeof l === 'string' ? `    - ${l}` : `    - ${l.summary || ''}`)
        .join('\n')
      return [
        `### ${r.scenario_id} — ${r.status.toUpperCase()} (${r.steps_pass}/${r.steps_total} steps)`,
        r.knowledge_required ? `  - Knowledge required: ${r.knowledge_required}` : '',
        obsList ? `  - Observations:\n${obsList}` : '',
        lessons ? `  - Lessons:\n${lessons}` : '',
      ].filter(Boolean).join('\n')
    })
    .join('\n\n')

  const phaseEventsPath = join(runDir, 'events.jsonl')
  const runUsagePath = join(runDir, 'run_usage.json')
  const strategyTestCostReport = join(strategyTestRunDir, 'cost_report.json')

  const costReportEntry = costReportAvailable
    ? `- \`${strategyTestCostReport}\` — strategy-test consolidated cost / finding report\n- \`${strategyTestRunDir}/cost_report.md\` — human-readable cost summary`
    : `- (cost_report.json unavailable — knowledge_save was skipped; use events.jsonl + run_usage.json only)`

  const costReportRef = costReportAvailable
    ? `- (see strategy-test cost report above for consolidated totals)`
    : `- (strategy-test cost report not available — use events.jsonl + run_usage.json as the authoritative total)`

  // Immutable, content-addressed snapshots (materialized by the caller immediately
  // before this prompt is built) — never the mutable root artifact name. Absent when
  // the underlying artifact could not be snapshotted (e.g. a v1 run with no objects to
  // create); the note tells the summarizer to fall back to the per-unit result files.
  const objectsInputLine = objectsSnapshotPath
    ? `\`${objectsSnapshotPath}\` — immutable objects-manifest snapshot`
    : '(objects-manifest snapshot unavailable)'
  const progressUsageRef = progressSnapshotPath ? `\`${progressSnapshotPath}\`` : '(progress snapshot unavailable)'
  const reviewUsageRef = reviewSnapshotPath ? `\`${reviewSnapshotPath}\`` : '(review snapshot unavailable)'

  return `You are a QA run summarizer. Build the final, customer-facing report for run ${runId}.

## Inputs (already on disk)

- \`task.json\` and \`run.json\` under ${runDir} — workflow state and run metadata
- \`scenarios/<scenario-id>/result.json\` (one per scenario) under ${runDir} — authoritative per-scenario data
- \`scenarios/<scenario-id>/screenshots/\` — referenceable screenshots
- \`objects/<name>/result.json\` — Stage 5 object outcomes (status, location, errors[])
- ${objectsInputLine}; entries carry status + errors[] mirrored from the result files
${costReportEntry}

## Cost-tracking inputs

Use these to populate the Cost Summary section:

- \`${phaseEventsPath}\` — phase-level cost events (one JSON line per phase completion)
- \`${runUsagePath}\` — aggregated run-level usage (token counts, cost totals)
- Per-stage candidate usage files (immutable snapshots, when available): ${progressUsageRef}, ${reviewUsageRef}
${costReportRef}

To compute cost totals, call \`collectUsageReportsWithFallback\` on the per-stage files, then call \`aggregateEvents\` on \`${phaseEventsPath}\` to reconcile phase-level costs. Prefer \`run_usage.json\` as the authoritative total when available.

## Required output (write to ${outputFile} via the Write tool)

# QA Run Report — ${runId}

## Summary
- ${counts.split('\n').join('\n- ')}
- Duration: <minutes>
- Test environment: <library URL from environment.json>
${formatKnowledgeSaveSection(knowledgeSaveSkipped)}${formatGateWaiverSection(gateWaivers)}${formatCoverageStatusSection(coverageStatus)}
## Pass / Fail / Blocked Matrix
(one row per scenario)

## Failures
(one subsection per fail/blocked scenario; cite screenshot paths if present)

Group failures by the canonical \`errors[].code\` value from each scenario's result.json.
The canonical error-code enum is: ${ERROR_CODES.join(', ')}.
Emit one sub-group per code that appears; within each sub-group list the affected scenarios.
If a scenario has no errors[] use code OTHER. Do NOT invent groupings outside this enum.

## Aggregated Product Findings
(group findings from cost_report.json (if available) plus per-scenario observations into 3-7 top-level findings; deduplicate)

When describing product gaps, reference the canonical error code bucket (${ERROR_CODES.join(', ')}) for each finding so readers can trace back to the raw failures.

## Per-Scenario Detail
(condensed per-scenario block: title, status, knowledge_required, key observations)

## Per-Object Outcomes

(For every Stage 5 object with status partial or failed, list:
 the object name, status, the count of errors[], and a one-line summary of the most
 severe error. When the object's result carries a \`components[]\` array, ALSO render a
 component table — component | status | verified field | observed value | verified_at |
 evidence ref — one row per component; a cached field (location, object_id, row/column
 count) with no matching live-verification record is \`advisory — no live evidence\`, never
 an authoritative outcome. An out_of_scope object must NEVER be listed here — it is
 descoped-as-stale (its Stage-5 fixture binding no longer matches the current plan), not a
 defect in the object and not a test failure. If all objects are status:created or
 out_of_scope, emit "All Stage 5 objects created cleanly." instead — a run where every
 object is created or correctly descoped as out_of_scope has nothing outstanding. Optionally
 note the count of out_of_scope objects in one line so a human reviewer sees they exist,
 without cluttering the failure listing.)

## Cost Summary

> Token counts are estimated from prompt + response character length (≈4 chars/token, Anthropic's published rule-of-thumb). USD cost is a back-of-envelope estimate using public per-model rates; treat all numbers as ±30%. Cache columns (cache_read, cache_creation) read 0 because they are not estimable from text — leave them blank or 0 in the table.

(total tokens used, total cost in USD broken down by phase. Render the per-phase table with columns: Stage | Attempt | Duration | Input tok | Output tok | Cache read | Cache creation | Total | **USD est.** | Source. Sources from run_usage.json + events.jsonl + strategy-test cost_report.json.)

## Per-scenario raw input (use as ground truth)

${perScenarioRows}
${formatCoverageEvidenceSection(checkResults)}${findingsSection ? `\n## Findings captured\n\n${findingsSection}\n` : ''}
## Product Defects (report-only)

If \`product_defects_triage.json\` exists in ${runDir}, add a **Product Defects** section listing
each deduped defect: severity, title, observed vs expected, evidence pointers, occurrences.
These are **report-only** — do NOT file issues from this report; they are surfaced for visibility only.

## Rules

- Output ONLY the markdown file — no fences, no commentary.
- Group failures by root cause where they share one.
- Cite screenshot paths as relative paths.
- Keep section bodies concise (~3-6 lines each).
- Do not hallucinate metadata — read the inputs.
`
}

export function buildFinalReportManifest(runDir, prompt) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-run-summarizer',
          args: {
            label: 'final-report',
            task: prompt,
            output_file: join(runDir, 'final_report.md'),
            output_format: 'markdown',
          },
        },
      },
    ],
  }
}
