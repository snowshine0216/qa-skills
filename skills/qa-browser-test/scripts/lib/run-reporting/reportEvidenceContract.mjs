// Pure shared evidence policy for final-report and re-verification prompts.

const CAUSE_STATUSES = Object.freeze(['unknown', 'suspected', 'established'])
const FINDING_FIELDS = Object.freeze([
  'Finding',
  'Cause status',
  'Cause assessment',
  'Causal evidence',
  'Verification scope',
  'Unverified variants',
])

export const reportEvidenceContract = Object.freeze({
  schema: 'qa-report-evidence/v1',
  causeStatuses: CAUSE_STATUSES,
  findingFields: FINDING_FIELDS,
})

const finalReportFormat = `
Final-report finding syntax:
Each final-report finding under its canonical \`### Code: <CODE>\` heading must use exactly:
**Finding: <observed failure> (<scenario IDs>)**
Cause status: unknown | suspected | established
Cause assessment: <qualified explanation or unknown>
Causal evidence: <admitted evidence locators, or none>
Verification scope: <exact scenarios/configurations/operations/checks actually verified>
Unverified variants: <IDs or none supported by evidence>

Causal-evidence field rules:
- Causal evidence must discriminate among mechanisms. When no admitted evidence does that, write exactly \`Causal evidence: none\`.
- Error codes, screenshots, and observations that only show the symptom are finding or reproduction evidence, not causal evidence.
- Preserve and cite admitted discriminating evidence for an established cause; do not replace a supported positive control with \`none\`.

Evidence-locator fidelity:
- Copy every admitted screenshot or evidence locator byte-for-byte into the final report.
- Do not normalize, shorten, rebase, or fabricate an alternate path. A locator such as \`scenarios/<id>/screenshots/<file>\` must remain exactly that locator.
`

const reproDossierRules = `
Re-verification dossier rules:
- Before writing the cluster table, aggregate every included scenario's admitted sidecar \`checks[]\` using check ID/action/status only. Do not promote final_report.md Verification Detail into completed scope.
- In each cluster Reverification scope cell, render \`Completed: <scenario ID + check ID/action + status entries, or none>\`. The cluster row must not omit any completed check shown in one of its dossiers. Then render \`Proposed:\` with scenario-specific recommendations.
- Before writing dossiers, determine each related finding-family's Unverified variants cell from all admitted run evidence.
- Copy that exact cell verbatim into every relevant dossier.
- Do not recompute, invert, or rewrite the cell per dossier.
- Each scenario dossier repeats only its own proposal, never the full aggregated cluster proposal.
- Every proposed retest must enumerate: Object/data; Action; Permissions/flags; Relevant history; Named check. Use only this scenario's admitted final-report or sidecar values; write \`unknown\` for each coordinate absent from both admissible sources.
- Coordinate source precedence: sidecar wins status, checks, scope, and every coordinate it supplies. Current-scenario admitted final-report text may supplement only a missing, nonconflicting coordinate when cited. On conflict, keep the sidecar value and state the discrepancy. If neither admissible same-scenario source supplies a coordinate, state it as unknown and request a scenario-specific check; sidecar wins conflicts. Never borrow a sibling value.
- Screenshot and evidence paths are sidecar-only. Do not copy a path from final_report.md when it is absent from sidecar \`evidence.key\` and \`evidence.galleryDir\`.
- Choose exactly one scenario-specific proposed retest. Copy identical proposal text into both **Re-verify** and Reverification scope \`Proposed:\`. When the cluster row has no proposal for this scenario, label it \`dossier-only recommendation\` in both places and never imply that it came from the cluster.
- For a directly checked failed scenario, preserve its overall failed status and do not infer sibling closure.
- Preserve every admitted FAIL status. Unless an admitted same-scenario failing retest names the failed check or action, conclude \`reported/observed failure; reproducibility not established\` rather than calling it reproducible.
- State a passing-check/FAIL-status discrepancy explicitly; a passing check neither erases the FAIL nor establishes reproducibility for the failed operation.
- Never transfer a check or retest result to another scenario, even when scenarios share a cluster or code.
`

const finalMissingValueRule = '- Never reuse another scenario\'s expected value, data, object, configuration, or history. If the current scenario lacks a value, state it as unknown and request a scenario-specific check.'
const reproMissingValueRule = '- Never reuse another scenario\'s expected value, data, object, configuration, or history. If neither admissible same-scenario source supplies a coordinate, state it as unknown and request a scenario-specific check; sidecar wins conflicts.'

export function formatReportEvidenceContract(
  contract = reportEvidenceContract,
  { includeFinalReportFormat = false, includeReproDossierRules = false } = {},
) {
  const outputFormat = [
    includeFinalReportFormat ? finalReportFormat : '',
    includeReproDossierRules ? reproDossierRules : '',
  ].join('')
  return `## Report evidence contract (${contract.schema})

Evidence authority:
- Preserve every admitted failed or blocked observation independently of causal certainty.
- For the final report, the admission-filtered input is ground truth. Follow only admitted locators for context; do not re-read arbitrary mutable raw results to override it.
- For re-verification, final_report.md may supply finding/cluster wording, but the admitted sidecar wins for scenario status, checks, and verification scope. State any discrepancy.
${outputFormat}

Causal confidence and clustering:
- An error code, screenshot, repeated symptom, browser failure, or prior diagnosis does not establish a mechanism. Use established only when admitted causal evidence supports it; otherwise use suspected or unknown and name the gap.
- Group related observed symptom variants into one finding family even when cause is unknown; grouping never proves a shared cause.
- Treat legacy \`**Root cause: ...**\` text as a prior claim for grouping continuity, never as proof.
- If final_report.md is absent or has no usable code/finding cluster headings, fall back to admitted sidecar codes, retain every failed or blocked scenario, and use cause unknown.
- A cluster groups related evidence; it does not prove common causation.

Verification scope:
- \`steps_pass\` is a passed-step count, never an executed-step count. \`steps_total\` is the total step count; render the pair as passed/total and do not infer how many steps ran.
- Name a completed check only when an admitted \`checks[]\` or \`verification[]\` entry records it; include its check ID or action and status. Keep a passing check distinct from the scenario's overall status.
- Report generation proposes retests; it does not execute them. Name exact completed scenarios, configurations, operations, and checks separately from proposed coverage.
- A finding or cluster row may aggregate distinct scenario-specific proposed retests; label each proposal with its scenario ID.
- Compute Unverified variants across all admitted evidence for the related run/finding family. Include only IDs that lack direct admitted verification or cited load-bearing equivalence across that family. A directly verified scenario is excluded from that set while an untested related variant remains unverified even if output clusters split.
- Similarity does not verify another scenario: cited equivalence must bind object/data shape, action, flags/permissions, relevant history, and checks.
${includeReproDossierRules ? reproMissingValueRule : finalMissingValueRule}`
}
