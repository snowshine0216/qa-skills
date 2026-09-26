// Pure: prompt + spawn-manifest builders for the final_report stage.

import { join } from 'node:path'
import { ERROR_CODES } from '../defect-detection/errorCodes.mjs'
import { renderSummaryCounts } from './finalReportSummaryCounts.mjs'
import {
  formatVerificationEvidence, VERIFICATION_SECTION_SPEC, VERIFICATION_BREVITY_RULE,
} from './verificationEvidence.mjs'
// Its physical home since the 200-line split — imported from there rather than
// re-exported through verificationEvidence, which the facade-import gate rejects.
import { formatCoverageEvidenceSection } from './coverageEvidence.mjs'
import { candidateTriageInputLine, candidateTriageReportSection } from './candidateTriageReportPrompt.mjs'
import { formatKnowledgePromotionLine } from './knowledgePromotionLine.mjs'
import { formatCostReportPromptLines } from './costReportPromptLines.mjs'
import { partitionScopeRows, renderScenarioRows, renderExcludedByScope } from './finalReportScopeRows.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { formatReportEvidenceContract } from './reportEvidenceContract.mjs'
export { resolvePlannedScenarios } from './plannedScenarios.mjs'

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

function formatCaptureFailureLines(count) {
  const normalized = Number.isInteger(count) && count >= 0 ? count : 0
  return [
    `- Capture failures (instrumentation only): ${normalized}`,
    '- Capture failures are evidence-collection problems; they never change scenario status.',
    '',
  ].join('\n')
}

function formatScopeSegmentsLine(scope) {
  const segments = scope.segments
  if (!Array.isArray(segments) || segments.length <= 1) return []
  const latest = segments[segments.length - 1]
  const added = Array.isArray(latest?.added_ids) ? latest.added_ids.length : 0
  return [`- Scope segments: ${segments.length} (latest added ${added} units on ${latest.created_at}); every segment is listed in execution_scope.json`]
}

function formatExecutionScopeSection(scope) {
  if (!scope) return ''
  return [
    '',
    '### Execution Scope',
    `- Selector: \`${scope.expression ?? 'all'}\``,
    `- Selected execution units: ${(scope.selected_ids ?? []).length}`,
    `- Out of scope: ${(scope.excluded_ids ?? []).length}`,
    '- Preserve `out_of_scope` as a distinct non-failure outcome; never classify excluded cases as blocked.',
    '- Cite `execution_scope.json` as the authoritative frozen scope.',
    ...formatScopeSegmentsLine(scope),
    '',
  ].join('\n')
}

export function buildFinalReportPrompt({
  runId, runDir, summary, scenarioResults, outputFile, strategyTestRunDir, costReportAvailable = true, findingsSection = '',
  coverageStatus = null, checkResults = [], gateWaivers = [], knowledgeSaveSkipped = null,
  promotionSummary = null, capture_failure_count = 0,
  executionScope = null, families = null, testObjectsTable = null,
  progressSnapshotPath = null, objectsSnapshotPath = null, reviewSnapshotPath = null,
}) {
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildFinalReportPrompt: strategyTestRunDir is required')
  }
  const counts = renderSummaryCounts(summary)
  // S5.1: excluded (out_of_scope) units render ONCE, as the Excluded-by-scope block below;
  // both per-unit sections receive only `rendered`. The tally itself is untouched.
  const { rendered, excluded_by_family } = partitionScopeRows({ scenarioResults, families })

  const phaseEventsPath = join(runDir, 'events.jsonl')
  const runUsagePath = join(runDir, 'run_usage.json')
  const qbtCostJson = join(runDir, 'cost_report.json')
  const qbtCostMd = join(runDir, 'cost_report.md')
  const strategyTestCostReport = join(strategyTestRunDir, 'cost_report.json')
  const { costReportEntry, costReportRef } = formatCostReportPromptLines({
    qbtCostJson, qbtCostMd, strategyTestCostReport, strategyTestRunDir, costReportAvailable,
  })

  // Immutable, content-addressed snapshots (materialized by the caller immediately
  // before this prompt is built) — never the mutable root artifact name. Absent when
  // the underlying artifact could not be snapshotted (e.g. a v1 run with no objects to
  // create); the note keeps the summarizer from inferring outcomes from mutable files.
  const objectsInputLine = objectsSnapshotPath
    ? `\`${objectsSnapshotPath}\` — immutable objects-manifest snapshot`
    : '(objects-manifest snapshot unavailable — do not infer object outcomes from mutable per-unit files)'
  const progressUsageRef = progressSnapshotPath ? `\`${progressSnapshotPath}\`` : '(progress snapshot unavailable)'
  const reviewUsageRef = reviewSnapshotPath ? `\`${reviewSnapshotPath}\`` : '(review snapshot unavailable)'

  return `You are a QA run summarizer. Build the final, customer-facing report for run ${runId}.

## Inputs (already on disk)

- \`task.json\` and \`run.json\` under ${runDir} — workflow state and run metadata
- The admission-filtered \`Per-scenario raw input\` embedded below — authoritative per-scenario fields: status, step counts/details, errors[], observations[], and lessons; do not re-read mutable \`scenarios/<scenario-id>/result.json\` files; must never read or treat defect_candidates[] as authoritative
- \`scenarios/<scenario-id>/screenshots/\` — referenceable screenshots
- ${objectsInputLine}; snapshot entries carry commit-synchronized status + errors[]
${candidateTriageInputLine(runDir)}
${costReportEntry}

## Cost-tracking inputs

The Cost Summary files are a pre-summarizer snapshot; re-aggregate after the summarizer. Do not recompute totals and do not dispatch another LLM to update a cost footer.

- \`${qbtCostJson}\` — admitted QBT cost snapshot
- \`${qbtCostMd}\` — already-written cost snapshot markdown to copy
- \`${runUsagePath}\` — canonical run usage ledger
- \`${phaseEventsPath}\` — phase lifecycle events (do not recompute cost from these)
- Per-stage candidate usage files (immutable snapshots, when available): ${progressUsageRef}, ${reviewUsageRef}
${costReportRef}

## Required output (write to ${outputFile} via the Write tool)

# QA Run Report — ${runId}

## Summary
- ${counts.split('\n').join('\n- ')}
${formatCaptureFailureLines(capture_failure_count)}${formatKnowledgePromotionLine(promotionSummary)}- Duration: <minutes>
- Test environment: <library URL from environment.json>
${formatKnowledgeSaveSection(knowledgeSaveSkipped)}${formatExecutionScopeSection(executionScope)}${formatGateWaiverSection(gateWaivers)}${formatCoverageStatusSection(coverageStatus)}
${renderExcludedByScope({ excluded_by_family, executionScope })}## Pass / Fail / Blocked Matrix
(one row per SELECTED unit: unit id | scenario title | status | steps; excluded units appear only in the "Excluded by scope" block — copy that block verbatim)

## Failures
(one canonical error-code heading per code, with evidence-qualified findings beneath it; cite screenshot paths if present)

Group failures by the canonical \`errors[].code\` value from the admission-filtered per-scenario input.
The canonical error-code enum is: ${ERROR_CODES.join(', ')}.
Emit one sub-group per code that appears; within each sub-group list the affected scenarios.
If a scenario has no errors[] use code OTHER. Do NOT invent groupings outside this enum.

## Aggregated Product Findings
(group findings from cost_report.json (if available) plus per-scenario observations into 3-7 top-level findings; deduplicate)

When describing product gaps, reference the canonical error code bucket (${ERROR_CODES.join(', ')}) for each finding so readers can trace back to the raw failures.

## Per-Scenario Detail
(condensed per-scenario block: title, status, knowledge_required, key observations)
${VERIFICATION_SECTION_SPEC}
${testObjectsTable ? `\n${testObjectsTable}\n(The Test objects table above is pre-resolved from manifest bindings — copy it verbatim; never invent ids or URLs.)\n` : ''}## Per-Object Outcomes

(Using only the immutable objects-manifest snapshot, for every Stage 5 object with status partial or failed, list:
 the object name, status, the count of errors[], and a one-line summary of the most
 severe error. When the snapshot entry carries a \`components[]\` array, ALSO render a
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

(Use the pre-summarizer snapshot for totals and the per-phase table; operators re-aggregate after the summarizer. Preserve columns: Stage | Attempt | Duration | Input tok | Output tok | Cache read | Cache creation | Total | **USD est.** | Source.)

## Admission-filtered per-scenario raw input (use as ground truth)

${renderScenarioRows({ rendered, families })}
${formatVerificationEvidence(rendered, checkResults)}${formatCoverageEvidenceSection(checkResults)}${findingsSection ? `\n## Findings captured\n\n${findingsSection}\n` : ''}
${candidateTriageReportSection(runDir)}

${formatReportEvidenceContract(undefined, { includeFinalReportFormat: true })}

## Rules

- Output ONLY the markdown file — no fences, no commentary.
- Keep observed findings independent from causal confidence and follow the report evidence contract for every group.
- Copy admitted screenshot and evidence locators byte-for-byte; never normalize, shorten, rebase, or fabricate an alternate path.
${VERIFICATION_BREVITY_RULE}
- Do not hallucinate metadata — read the inputs.
`
}

export function buildFinalReportManifest(runDir, prompt) {
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'qa-run-summarizer',
        args: {
          label: 'final-report',
          task: prompt,
          output_file: join(runDir, 'final_report.md'),
          output_format: 'markdown',
        },
      }),
    ],
  }
}
