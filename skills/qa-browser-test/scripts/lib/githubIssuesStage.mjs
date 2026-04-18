// Thin re-export — implementation lives in lib/github-issue-creator/stageRunner.mjs
// so qa-plan-orchestrator can reuse the same flow without duplication.
import { runGithubIssuesStage as sharedRun } from '../../../../lib/github-issue-creator/stageRunner.mjs'

export async function runGithubIssuesStage({
  runId, runDir, selectionInput, dryRun = false, repo, runReportRelPath,
}) {
  const reportRelPath = runReportRelPath ?? `output/qa-browser-test/${runId}/final_report.md`
  return sharedRun({ runId, runDir, selectionInput, dryRun, repo, runReportRelPath: reportRelPath })
}
