// Pure final-report instructions for the Stage 8 C3 candidate-triage artifact.
import { join } from 'node:path'

export const candidateTriageInputLine = (runDir) =>
  `- \`${join(runDir, 'defect_candidates_triage.json')}\` — Stage 8 C3 candidate counts and attributable triage failures only\n- \`${join(runDir, 'findings_summary.json')}\` → \`behavioral_findings.records\` — validated latest-by-fingerprint Stage 8 behavioral projection; report-only authority\n- \`${join(runDir, 'findings_summary.json')}\` → \`exploration_risk\` — typed live charter-risk and spend projection; report-only authority`

export const candidateTriageReportSection = (runDir) => `
## Product Defects — Candidate Triage (report-only)

Read \`${join(runDir, 'defect_candidates_triage.json')}\` for counts and triage failures only,
plus \`groups[]\` (fingerprint, count, representative signal, member evidence paths). Render its
counts distinctly: raw candidates; removed by allowlisting/deduplication; fallback-suppressed
candidates; surviving product-defect candidates; and triage failures. Summarize repeated
fingerprints from \`groups[]\` for reading efficiency without dropping raw rows. List every
triage failure with its scenario and result path. If
\`${join(runDir, 'product_defects.jsonl')}\` exists, use it as the only detail source for surviving candidates'
severity, title, source/channel, observed vs expected, evidence, and intermittency.
Never read or use any scenario result's raw \`defect_candidates[]\` for Product Defects. These are
report-only — do not put them in the scenario failure matrix and do not file issues.

## Behavioral Findings (report-only)

Read only \`${join(runDir, 'findings_summary.json')}\` → \`behavioral_findings.records\`.
It is the validated latest-by-fingerprint projection. Preserve candidate, confirmed,
inconclusive, and disproved as distinct states. For each finding retain its source and oracle,
expected behavior, observed behavior, reproduction steps, scope, and evidence-bearing sources.
Do not read \`behavioral_findings.jsonl\` directly. Never read or use any scenario result's raw
\`behavioral_candidates[]\`. These findings add no planned coverage or verdict credit and must
never be sent through the C3 GitHub filing path.

## Exploration Charter Risk (report-only)

Read only \`${join(runDir, 'findings_summary.json')}\` → \`exploration_risk\`. Distinguish
proposed, running, not_explored, blocked, inconclusive, budget_exhausted, cancelled,
passed, and finding. Report time and action usage with their provenance. For each record,
retain its source evidence and next action: monitor running; resolve applicability for
not_explored; resolve prerequisites for blocked; review or follow up inconclusive;
stop at budget_exhausted; inspect confirmed termination for cancelled; retain passed as
exploratory evidence; and triage finding through Behavioral Findings. Proposed work awaits
admission. Charter risk is report-only and adds no planned coverage or verdict credit.
Missing, corrupt, or partial risk is unknown, never zero or pass. Never read
\`exploration/risk_journal.jsonl\`, auxiliary results, or raw behavioral candidates directly.
`
