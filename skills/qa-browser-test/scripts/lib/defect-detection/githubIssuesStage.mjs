// Thin wrapper — suggestions delegation lives in lib/github-issue-creator/stageRunner.mjs.
// After delegating suggestions, this wrapper also handles the product-defect pass:
//   • always writes product_defects_triage.json (report-only surface)
//   • only files defect issues when QA_BROWSER_FILE_DEFECTS + QA_BROWSER_DEFECTS_PRECISION_MEASURED
//     are both true (both default OFF → report-only, never auto-files)
import { writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { runGithubIssuesStage as sharedRun } from '../../../../../lib/github-issue-creator/stageRunner.mjs'
import { readDefects } from './productDefectStore.mjs'
import { fileIssuesForSuggestions } from '../../../../../lib/github-issue-creator/index.mjs'
import {
  dedupeDefectsByFingerprint,
  filterDefectsBySeverity,
  redactDefectForOutput,
  defectToSuggestion,
  decideDefectFiling,
} from './defectTriage.mjs'
import { readBehavioralFindingsArtifact } from '../run-reporting/findingsSummaryArtifact.mjs'

const reportOnlyBehavioralFindings = (artifact) => ({ ...artifact, report_only: true })

async function writeEmptyTriage(runDir, defectsPath, behavioralFindings, severityGate) {
  if (!existsSync(defectsPath) && behavioralFindings.availability === 'unavailable') return
  await writeFile(join(runDir, 'product_defects_triage.json'), JSON.stringify({
    total: 0, deduped: 0, gated: 0, severity_gate: severityGate,
    filing_decision: { file: false, reason: existsSync(defectsPath)
      ? 'no-parseable-defects' : 'no-product-defects' },
    defects: [], behavioral_findings: behavioralFindings,
  }, null, 2) + '\n', 'utf8')
}

function triageDefects(defects, severityGate, filing) {
  const deduped = dedupeDefectsByFingerprint(defects)
  const redacted = filterDefectsBySeverity(deduped, severityGate).map(redactDefectForOutput)
  return { redacted, payload: { total: defects.length, deduped: deduped.length,
    gated: redacted.length, severity_gate: severityGate, filing_decision: filing,
    defects: redacted } }
}

async function fileDefectIssues({ redacted, filedPath, decision, runId,
  reportRelPath, selectionInput, dryRun, repo }) {
  if (!decision.file) {
    await writeFile(filedPath, JSON.stringify({ filed: [], skipped: decision.reason }, null, 2) + '\n', 'utf8')
    return
  }
  const suggestions = redacted.map((defect, index) => defectToSuggestion(defect, index + 1))
  const result = await fileIssuesForSuggestions(suggestions, { runId,
    runReportRelPath: reportRelPath }, { selectionInput: 'all', dryRun, repo })
  await writeFile(filedPath, JSON.stringify(result, null, 2) + '\n', 'utf8')
}

export async function runGithubIssuesStage({
  runId, runDir, selectionInput, dryRun = false, repo, runReportRelPath,
  // Optional params for testing without env; default to env reads
  fileDefects = process.env.QA_BROWSER_FILE_DEFECTS === 'true',
  defectSeverityGate = process.env.QA_BROWSER_DEFECT_SEVERITY_GATE || 'high',
  defectsPrecisionMeasured = process.env.QA_BROWSER_DEFECTS_PRECISION_MEASURED === 'true',
}) {
  const reportRelPath = runReportRelPath ?? `output/qa-browser-test/${runId}/final_report.md`

  // ─── suggestions delegation (unchanged) ────────────────────────────────────
  await sharedRun({ runId, runDir, selectionInput, dryRun, repo, runReportRelPath: reportRelPath })

  // ─── defect pass ────────────────────────────────────────────────────────────
  const defectsPath = join(runDir, 'product_defects.jsonl')
  const [defects, behavioralArtifact] = await Promise.all([
    readDefects(defectsPath), readBehavioralFindingsArtifact(runDir),
  ])
  const behavioralFindings = reportOnlyBehavioralFindings(behavioralArtifact)

  // No parseable defects. Distinguish a MISSING file (back-compat: no artifact) from an
  // existing-but-empty / all-malformed file (never silent — review finding b: write a
  // minimal triage artifact so an all-corrupt store does not look identical to "no defects").
  if (defects.length === 0) {
    await writeEmptyTriage(runDir, defectsPath, behavioralFindings, defectSeverityGate)
    return
  }
  const decision = decideDefectFiling({ fileDefects, precisionMeasured: defectsPrecisionMeasured })
  const { redacted, payload } = triageDefects(defects, defectSeverityGate, decision)
  await writeFile(join(runDir, 'product_defects_triage.json'), JSON.stringify({
    ...payload, behavioral_findings: behavioralFindings }, null, 2) + '\n', 'utf8')
  const filedPath = join(runDir, 'product_defects_filed.json')
  await fileDefectIssues({ redacted, filedPath, decision, runId, reportRelPath,
    selectionInput, dryRun, repo })
}
