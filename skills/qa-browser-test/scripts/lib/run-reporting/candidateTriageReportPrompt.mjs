// Pure final-report instructions for the Stage 8 C3 candidate-triage artifact.
import { join } from 'node:path'

export const candidateTriageInputLine = (runDir) =>
  `- \`${join(runDir, 'defect_candidates_triage.json')}\` — Stage 8 C3 candidate counts and attributable triage failures only`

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
`
