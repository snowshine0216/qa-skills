import { unitCreditStatus } from '../progress-tracking/checkpointCredit.mjs'
// skills/qa-browser-test/scripts/lib/run-reporting/finalReportPromptInput.mjs
// Split out of run-reporting/finalReportStage.mjs's runFinalReport: the PURE assembly of
// buildFinalReportPrompt's argument. Every field is passed through or derived from values
// already read — the reads themselves live in the collaborators the driver calls first —
// so the whole prompt-shaping surface is testable without a run dir.

// Pure: Phase 1c — a skipped knowledge_save means nothing durable was captured by the run.
// Surface it, with the reason the skip recorded, or a generic one when it recorded none. A
// pending or completed knowledge_save is not a skip and reports nothing.
export function deriveKnowledgeSaveSkipped(task) {
  const stage = task.stages?.knowledge_save
  if (stage?.status !== 'skipped') return null
  return stage.skipped_reason ?? 'knowledge_save was skipped'
}

// Pure: the complete buildFinalReportPrompt input.
// S5.2: the stage hands over collectReportEnrichment's table load result ({ rows, markdown, … })
// or, for a direct caller, the markdown itself; the prompt embeds a string or nothing.
const testObjectsMarkdown = (table) => {
  const markdown = typeof table === 'string' ? table : table?.markdown
  return markdown ? markdown : null
}

export function buildFinalReportPromptInput({
  task, runDir, reportPath, tally, snapshots, coverage,
  findingsSection, strategyTestRunDir, costReportAvailable, executionFindings = null, reportSecrets = [], executionScope = null, testObjectsTable = null,
}) {
  const needsCreditProjection = (coverage.checkResults || []).some(hasPresentationCredit)
  const scenarioResults = needsCreditProjection ? tally.allScenarioResults.map((result) => {
    const checks = (coverage.checkResults || []).filter((c) => c.unit_id === result.scenario_id)
    if (!checks.some(hasPresentationCredit)) return result
    return { ...result, historical_status: result.status, status: unitCreditStatus(checks, result.status), check_results: checks }
  }) : tally.allScenarioResults
  return {
    runId: task.run_id,
    runDir,
    // D3: total counts every planned scenario, including those with no result.json.
    summary: { total: tally.allScenarioResults.length, ...reclassifiedCounts(tally, scenarioResults) },
    capture_failure_count: tally.captureFailureCount ?? 0,
    progressSnapshotPath: snapshots.progressSnapshotPath,
    objectsSnapshotPath: snapshots.objectsSnapshotPath,
    reviewSnapshotPath: snapshots.reviewSnapshotPath,
    scenarioResults,
    outputFile: reportPath,
    strategyTestRunDir,
    costReportAvailable,
    findingsSection,
    executionFindings,
    secrets: reportSecrets,
    coverageStatus: coverage.coverageStatus,
    checkResults: coverage.checkResults,
    gateWaivers: coverage.gateWaivers,
    knowledgeSaveSkipped: deriveKnowledgeSaveSkipped(task),
    promotionSummary: task.stages?.knowledge_save?.promotion_summary ?? null,
    executionScope,
    // S5.1: family keys/titles for the Excluded-by-scope block and per-unit headings; a
    // legacy tally without the key yields null (headings keep today's shape).
    families: tally.families ?? null,
    // S5.2: the pre-rendered `## Test objects` table (markdown) the summarizer copies verbatim.
    testObjectsTable: testObjectsMarkdown(testObjectsTable),
  }
}

function hasPresentationCredit(check) {
  return ['unknown', 'mismatch', 'match'].includes(check.presentation_compatibility)
    || check.presentation_compatibility === 'unobserved' && typeof check.description === 'string'
}
function reclassifiedCounts(tally, current) {
  return current.reduce((counts, row, index) => {
    const historical = tally.allScenarioResults[index].status
    if (historical === row.status) return counts
    return { ...counts, [historical]: Math.max(0, (counts[historical] ?? 0) - 1), [row.status]: (counts[row.status] ?? 0) + 1 }
  }, tally.counts)
}
