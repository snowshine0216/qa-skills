// Batch-8 extraction from runPhase5bReconciliation.mjs: the write half of the
// Phase 5b reconciliation pass (AC-WIRE-1..6, AC-SUMMARY-2..4, AC-FEEDBACK-1,
// 3-5) — everything that runs once reconcileXfAudit found at least one
// overridden pattern. Moved verbatim, no behavior change. Split into this
// sibling module (rather than kept inline) purely to bring
// runPhase5bReconciliation.mjs and this file both under the 200-line module
// limit and applyReconciliationOutcome under the 50-line function limit.
import { mkdir, readFile, appendFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { writeJsonAtomic, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { applyXfAudit, summarizeAudit } from './xfAuditTransformer.mjs'
import { pruneInvariantsByPattern } from './xfInvariants.mjs'
import { composeFeedbackRows } from './xfReconciliation.mjs'

const LOG_TAG = '[phase5b-reconcile]'

export async function readJsonFile(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

// The write half of runPhase5bReconciliation — re-renders the audit section,
// writes the sibling _reconciled.md + overwritten xf_audit.json/summary,
// prunes invariants.json, appends jsonl feedback rows, and (only once every
// write has succeeded) mutates ctx.state.
export async function applyReconciliationOutcome({ featureId, runDir, draftPath, mergedDraftMarkdown, priorAuditJson, auditPath, reconciliation, ctx }) {
  const summaryPath = join(runDir, 'xf_audit_summary.json')
  const updatedSummary = await buildUpdatedSummary(summaryPath, reconciliation)
  const reconciledDraftContent = renderReconciledDraft({ reconciliation, priorAuditJson, mergedDraftMarkdown })

  // AC-WIRE-3: write the sibling _reconciled.md.
  const reconciledDraftPath = draftPath.replace(/\.md$/, '_reconciled.md')
  const completionPath = `${reconciledDraftPath}.accepted.json`
  await rm(completionPath, { force: true })
  await writeFileAtomic(reconciledDraftPath, reconciledDraftContent)

  // Overwrite xf_audit.json + xf_audit_summary.json.
  await writeJsonAtomic(auditPath, reconciliation.reconciledAuditJson)
  await writeJsonAtomic(summaryPath, updatedSummary)

  await pruneInvariantsFile(runDir, reconciliation.overriddenPatterns)

  // Append jsonl feedback rows.
  const outputDir = resolveOutputDir(featureId)
  await emitFeedbackRows(reconciliation.overriddenPatterns, outputDir)
  await writeJsonAtomic(completionPath, { status: 'complete' })

  // AC-P5B-4 sequencing fix: mutate state ONLY after every artifact write +
  // feedback append has succeeded. If any await above throws, ctx.state is
  // unchanged and the caller's saveState sees the pre-reconciliation
  // latest_draft_path. See docs/2026-05-22-xf-stage-a-cleanup/items/002-spec.md.
  if (ctx.state && ctx.state.task) {
    ctx.state.task.latest_draft_path = reconciledDraftPath
  }

  console.log(`${LOG_TAG} ${reconciliation.overriddenPatterns.length} pattern(s) overridden by review; appended to ${join(outputDir, 'xf_audit_feedback.jsonl')}`)
  return { overriddenCount: reconciliation.overriddenPatterns.length, reconciledDraftPath }
}

// Read prior summary for wall_clock_ms + verdict_drift_count preservation (AC-SUMMARY-3).
async function buildUpdatedSummary(summaryPath, reconciliation) {
  const priorSummary = existsSync(summaryPath) ? await readJsonFile(summaryPath) : {}
  return summarizeAudit(reconciliation.reconciledAuditJson, {
    wallClockMs: Number(priorSummary.wall_clock_ms || 0),
    driftCount: Number(priorSummary.verdict_drift_count || 0),
    overriddenByReview: reconciliation.overriddenPatterns.length,
  })
}

// Re-render the audit section via item 004's applyXfAudit (idempotent: replaces existing section).
function renderReconciledDraft({ reconciliation, priorAuditJson, mergedDraftMarkdown }) {
  const reservoir = reconstructReservoirFromAudit(priorAuditJson)
  const transformed = applyXfAudit({
    auditJson: reconciliation.reconciledAuditJson,
    reservoir,
    draftMarkdown: mergedDraftMarkdown,
    priorAuditJson,
    now: new Date(),
  })
  return transformed.appendsToDraft?.[0]?.content || mergedDraftMarkdown
}

// Prune invariants.json by overridden pattern_ids (only when the file exists).
async function pruneInvariantsFile(runDir, overriddenPatterns) {
  const invariantsPath = join(runDir, 'invariants.json')
  if (!existsSync(invariantsPath)) return
  const overriddenPatternIds = overriddenPatterns.map((p) => p.pattern_id)
  const invariantsJson = JSON.parse(await readFile(invariantsPath, 'utf8'))
  const pruned = pruneInvariantsByPattern(invariantsJson, overriddenPatternIds)
  await writeJsonAtomic(invariantsPath, pruned)
}

/**
 * AC-FEEDBACK-1,3,4,5: append jsonl rows; dedup per pattern_id; no-op when input empty.
 * Exported for direct unit testing (xfAuditFeedbackEmitter.test.mjs).
 */
export async function emitFeedbackRows(overriddenPatterns, outputDir) {
  if (!overriddenPatterns || overriddenPatterns.length === 0) {
    return { appended: 0, skipped: 0 }
  }
  await mkdir(outputDir, { recursive: true })
  const path = join(outputDir, 'xf_audit_feedback.jsonl')
  const { seen, malformedCount, firstMalformedLine } = await loadSeenPatternIds(path)
  if (malformedCount > 0) {
    console.warn(`${LOG_TAG} xf_audit_feedback.jsonl: skipped ${malformedCount} malformed line(s); first at line ${firstMalformedLine}`)
  }
  const fresh = overriddenPatterns.filter(o => !seen.has(o.pattern_id))
  if (fresh.length === 0) return { appended: 0, skipped: overriddenPatterns.length }
  const lines = composeFeedbackRows(fresh)
  await appendFile(path, lines.join('\n') + '\n', 'utf8')
  return { appended: fresh.length, skipped: overriddenPatterns.length - fresh.length }
}

async function loadSeenPatternIds(path) {
  if (!existsSync(path)) return { seen: new Set(), malformedCount: 0, firstMalformedLine: null }
  const content = await readFile(path, 'utf8')
  const seen = new Set()
  let malformedCount = 0
  let firstMalformedLine = null
  const lines = content.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed) continue
    try {
      seen.add(JSON.parse(trimmed).pattern_id)
    } catch {
      malformedCount++
      if (firstMalformedLine === null) firstMalformedLine = i + 1
    }
  }
  return { seen, malformedCount, firstMalformedLine }
}

function resolveOutputDir(featureId) {
  const base = process.env.FQPO_OUTPUT_BASE || join(process.cwd(), 'output')
  return join(base, 'qa-plan-orchestrator', featureId)
}

/**
 * AC-REC-7 reservoir shim: applyXfAudit's idempotent path (alreadyHasAudit=true)
 * reads only `reservoir.length` and `reservoir[*].status`. We reconstruct a
 * minimal reservoir from the prior audit json so the reconciliation pass
 * doesn't need to re-invoke the wiki-retrieval facade.
 */
function reconstructReservoirFromAudit(priorAuditJson) {
  return (priorAuditJson?.verdicts || []).map(v => ({ pattern_id: v.pattern_id, status: 'published' }))
}
