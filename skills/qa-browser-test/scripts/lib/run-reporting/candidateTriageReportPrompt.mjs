// Pure final-report instructions for the Stage 8 C3 candidate-triage artifact.
import { join } from 'node:path'

export const candidateTriageInputLine = (runDir) =>
  `- \`${join(runDir, 'defect_candidates_triage.json')}\` — Stage 8 C3 candidate counts and attributable triage failures`

export const candidateTriageReportSection = (runDir) => `
## Product Defects — Candidate Triage (report-only)

Read \`${join(runDir, 'defect_candidates_triage.json')}\` and render its counts distinctly:
raw candidates; removed by allowlisting/deduplication; surviving product-defect candidates;
and triage failures. List every triage failure with its scenario and result path. If
\`${join(runDir, 'product_defects.jsonl')}\` exists, use it for the surviving candidates'
severity, title, source/channel, observed vs expected, evidence, and intermittency.
These are report-only — do not put them in the scenario failure matrix and do not file issues.
`
