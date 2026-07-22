// Batch-8 extraction from runPhase.mjs (phase7Finalization.mjs, split further):
// the promote-and-write half of runPhase7 — copies the winning draft to
// qa_plan_final.md, writes the deterministic header, then the finalization
// record + summary + objects manifest + XMindMark companion. Moved, then
// split, purely to keep phase7Finalization.mjs under the 200-line module
// limit — no behavior change, no reordering.
import { copyFile, readFile, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { findLatestPhaseDraftPath, normalizeDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { buildFinalizationLineage } from '../workflowState/requestFulfillmentTracking.mjs'
import { applyCapabilityPendingReviewNotice } from '../capability/capabilityPendingReviewNotice.mjs'
import { generateFinalPlanSummaryFromRunDir } from './finalPlanSummary.mjs'
import { writeXmindmarkCompanion } from './xmindmarkCompanion.mjs'

// I/O: resolve the source draft to promote at phase 7. Newest-phase-first scan.
// phase4_5 (XF audit) sits between phase5a and phase4b in the pipeline, so it
// is scanned ahead of phase4b — otherwise a lost task.json would silently
// promote the pre-XF phase4b draft (Defect C).
export async function selectPromotionSource(runDir, task = null) {
  const taskDraftPath = normalizeDraftPath(runDir, task?.latest_draft_path)
  if (taskDraftPath && await fileExists(taskDraftPath)) return taskDraftPath

  const phases = ['phase6', 'phase5b', 'phase5a', 'phase4_5', 'phase4b', 'phase4a']
  for (const phaseId of phases) {
    const latestPhaseDraft = await findLatestPhaseDraftPath(runDir, phaseId)
    if (latestPhaseDraft) return latestPhaseDraft
  }

  const legacyCandidates = ['qa_plan_v3.md', 'qa_plan_v2.md', 'qa_plan_v1.md']
    .map((name) => join(runDir, 'drafts', name))
  for (const candidate of legacyCandidates) {
    if (await fileExists(candidate)) return candidate
  }
  throw new Error('No draft artifact available for promotion.')
}

// Promotes the source draft to qa_plan_final.md and writes the deterministic
// header. Split out of runPhase7 (batch-8) purely to bring it under the
// 50-line function limit.
export async function promoteAndWriteFinalPlan({ featureId, runDir, state, pendingReview }) {
  const sourcePath = await selectPromotionSource(runDir, state.task)
  const finalPath = join(runDir, 'qa_plan_final.md')
  const archiveTimestamp = nowCompactTimestamp()
  if (await fileExists(finalPath)) {
    const archiveName = `qa_plan_final_${archiveTimestamp}.md`
    await rename(finalPath, join(runDir, archiveName))
  }

  await copyFile(sourcePath, finalPath)

  // Set finalized_at before building the header so it renders correctly
  state.run.finalized_at = new Date().toISOString()

  // Prepend deterministic metadata header
  const { buildFinalPlanHeader } = await import('./finalPlanHeader.mjs')
  const jiraIssueArtifactPath = join(runDir, 'context', `jira_issue_${featureId}.md`)
  const jiraIssueArtifactBody = (await fileExists(jiraIssueArtifactPath))
    ? await readFile(jiraIssueArtifactPath, 'utf8')
    : ''
  const header = buildFinalPlanHeader({
    featureId,
    task: state.task,
    run: state.run,
    jiraBaseUrl: process.env.JIRA_BASE_URL,
    jiraIssueArtifactBody,
  })
  const existingBody = await readFile(finalPath, 'utf8')
  // Strip the LLM-generated leading H1 if present so the deterministic header is canonical.
  const bodyWithoutLeadingH1 = existingBody.replace(/^#\s+[^\n]*\n+/, '')
  // Item 5.5: finalization is a persisted-plan write boundary like every
  // phase post-validator — re-derive the notice deterministically rather
  // than trusting it survived every prior phase untouched.
  const finalBody = applyCapabilityPendingReviewNotice(bodyWithoutLeadingH1, pendingReview, featureId)
  await writeFile(finalPath, header + finalBody, 'utf8')

  return { sourcePath, finalPath, archiveTimestamp }
}

// Writes the finalization record, the final plan summary, the objects manifest,
// and the XMindMark companion. Split out of runPhase7 (batch-8) purely to
// bring it under the 50-line function limit.
export async function writeFinalizationCompanions({ featureId, runDir, pendingReview, sourcePath, finalPath, archiveTimestamp }) {
  const lineage = await buildFinalizationLineage(featureId, runDir)
  const finalizationRecordPath = join(runDir, 'context', `finalization_record_${featureId}.md`)
  await writeFile(
    finalizationRecordPath,
    `# Finalization Record\n\n- Source: ${sourcePath}\n- Promoted at: ${new Date().toISOString()}\n\n## Supporting Context Lineage\n${lineage.supporting}\n\n## Deep Research Lineage\n${lineage.research}\n`,
    'utf8'
  )

  await generateFinalPlanSummaryFromRunDir(featureId, runDir, pendingReview)

  // Emit objects_to_create.json companion manifest
  const { emitObjectsManifest } = await import('../objectsManifestEmitter.mjs')
  const objectsPath = join(runDir, 'objects_to_create.json')
  const objResult = await emitObjectsManifest({ planPath: finalPath, outputPath: objectsPath, featureId })
  if (objResult.written) {
    console.log(`PHASE_7_COMPLETE_OBJECTS: ${objectsPath}`)
  } else {
    console.log(`[objects] skipped: ${objResult.reason}`)
  }

  // XMindMark companion artifact — see
  // docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md.
  const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
  const xmindmarkWritten = await writeXmindmarkCompanion(
    xmindmarkPath,
    finalPath,
    finalizationRecordPath,
    archiveTimestamp,
    runDir
  )

  return { xmindmarkWritten, xmindmarkPath }
}
