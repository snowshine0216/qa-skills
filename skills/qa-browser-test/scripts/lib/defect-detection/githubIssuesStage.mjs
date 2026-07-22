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
  const defects = await readDefects(defectsPath)

  // No parseable defects. Distinguish a MISSING file (back-compat: no artifact) from an
  // existing-but-empty / all-malformed file (never silent — review finding b: write a
  // minimal triage artifact so an all-corrupt store does not look identical to "no defects").
  if (defects.length === 0) {
    if (existsSync(defectsPath)) {
      await writeFile(join(runDir, 'product_defects_triage.json'), JSON.stringify({
        total: 0, deduped: 0, gated: 0, severity_gate: defectSeverityGate,
        filing_decision: { file: false, reason: 'no-parseable-defects' }, defects: [],
      }, null, 2) + '\n', 'utf8')
    }
    return
  }

  const deduped = dedupeDefectsByFingerprint(defects)
  const gated = filterDefectsBySeverity(deduped, defectSeverityGate)
  const redacted = gated.map(redactDefectForOutput)
  const decision = decideDefectFiling({ fileDefects, precisionMeasured: defectsPrecisionMeasured })

  // Always write the report-only triage artifact
  const triagePath = join(runDir, 'product_defects_triage.json')
  const triagePayload = {
    total: defects.length,
    deduped: deduped.length,
    gated: redacted.length,
    severity_gate: defectSeverityGate,
    filing_decision: decision,
    defects: redacted,
  }
  await writeFile(triagePath, JSON.stringify(triagePayload, null, 2) + '\n', 'utf8')

  // Write filed artifact — file only when decision says so
  const filedPath = join(runDir, 'product_defects_filed.json')
  if (!decision.file) {
    await writeFile(filedPath, JSON.stringify({ filed: [], skipped: decision.reason }, null, 2) + '\n', 'utf8')
    return
  }

  const suggestions = redacted.map((d, i) => defectToSuggestion(d, i + 1))
  const runReportRelPathForDefects = reportRelPath
  const result = await fileIssuesForSuggestions(
    suggestions,
    { runId, runReportRelPath: runReportRelPathForDefects },
    { selectionInput: 'all', dryRun, repo },
  )
  await writeFile(filedPath, JSON.stringify(result, null, 2) + '\n', 'utf8')
}
