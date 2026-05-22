// Thin I/O orchestrator for the Phase 5b reconciliation pass (AC-WIRE-1).
// Composes pure helpers from xfReconciliation.mjs and xfAuditTransformer.mjs.
// Side effects (fs read/write, env read) isolated here. Wall-clock-fast: no LLM.

import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { isXfAuditEnabled, isXfAuditDisabledByCli } from './xfAuditEnv.mjs'
import { reconcileXfAudit, parseRemovedInjectionsHints, composeFeedbackRows } from './xfReconciliation.mjs'
import { applyXfAudit, summarizeAudit } from './xfAuditTransformer.mjs'

const LOG_TAG = '[phase5b-reconcile]'

/**
 * AC-WIRE-1..6, AC-SUMMARY-2..4: Phase 5b reconciliation orchestrator.
 *
 * @param {string} featureId
 * @param {string} runDir
 * @param {{ draftPath: string, state: object, reservoir?: object[] }} ctx
 * @returns {Promise<{skipped: true, reason: string} | {overriddenCount: number, reconciledDraftPath: string|null}>}
 */
export async function runPhase5bReconciliation(featureId, runDir, ctx) {
  if (!isXfAuditEnabled(process.env)) {
    console.log(`${LOG_TAG} FQPO_XF_AUDIT_ENABLED is false; skipping`)
    return { skipped: true, reason: 'disabled-by-env' }
  }
  if (isXfAuditDisabledByCli(process.env)) {
    console.log(`${LOG_TAG} disabled via --no-xf-audit; skipping`)
    return { skipped: true, reason: 'disabled-by-cli' }
  }

  const auditPath = join(runDir, 'xf_audit.json')
  if (!existsSync(auditPath)) {
    console.log(`${LOG_TAG} no xf_audit.json (Phase 4.5 was disabled or unrun); skipping reconciliation`)
    return { skipped: true, reason: 'no-audit-file' }
  }

  const priorAuditJson = await readJsonFile(auditPath)
  const draftPath = ctx.draftPath
  const mergedDraftMarkdown = await readFile(draftPath, 'utf8')

  // Forward-compat: scrape the checkpoint-delta for `## Removed XF Injections`.
  const checkpointDeltaPath = join(runDir, 'context', `checkpoint_delta_${featureId}.md`)
  const checkpointDeltaContent = existsSync(checkpointDeltaPath) ? await readFile(checkpointDeltaPath, 'utf8') : ''
  const removedInjectionsHints = parseRemovedInjectionsHints(checkpointDeltaContent)

  const reconciliation = reconcileXfAudit({ priorAuditJson, mergedDraftMarkdown, removedInjectionsHints, now: new Date() })

  if (reconciliation.overriddenPatterns.length === 0) {
    console.log(`${LOG_TAG} 0 patterns overridden by review; no changes`)
    return { overriddenCount: 0, reconciledDraftPath: null }
  }

  // Read prior summary for wall_clock_ms + verdict_drift_count preservation (AC-SUMMARY-3).
  const summaryPath = join(runDir, 'xf_audit_summary.json')
  const priorSummary = existsSync(summaryPath) ? await readJsonFile(summaryPath) : {}
  const updatedSummary = summarizeAudit(reconciliation.reconciledAuditJson, {
    wallClockMs: Number(priorSummary.wall_clock_ms || 0),
    driftCount: Number(priorSummary.verdict_drift_count || 0),
    overriddenByReview: reconciliation.overriddenPatterns.length,
  })

  // Re-render the audit section via item 004's applyXfAudit (idempotent: replaces existing section).
  const reservoir = reconstructReservoirFromAudit(priorAuditJson)
  const transformed = applyXfAudit({
    auditJson: reconciliation.reconciledAuditJson,
    reservoir,
    draftMarkdown: mergedDraftMarkdown,
    priorAuditJson,
    now: new Date(),
  })
  const reconciledDraftContent = transformed.appendsToDraft?.[0]?.content || mergedDraftMarkdown

  // AC-WIRE-3: write the sibling _reconciled.md.
  const reconciledDraftPath = draftPath.replace(/\.md$/, '_reconciled.md')
  await writeFile(reconciledDraftPath, reconciledDraftContent, 'utf8')

  // Overwrite xf_audit.json + xf_audit_summary.json.
  await writeFile(auditPath, JSON.stringify(reconciliation.reconciledAuditJson, null, 2) + '\n', 'utf8')
  await writeFile(summaryPath, JSON.stringify(updatedSummary, null, 2) + '\n', 'utf8')

  // Append jsonl feedback rows.
  const outputDir = resolveOutputDir(featureId)
  await emitFeedbackRows(reconciliation.overriddenPatterns, outputDir)

  // Update task state — caller (postValidatePhase5b) will saveState.
  if (ctx.state && ctx.state.task) {
    ctx.state.task.latest_draft_path = reconciledDraftPath
  }

  console.log(`${LOG_TAG} ${reconciliation.overriddenPatterns.length} pattern(s) overridden by review; appended to ${join(outputDir, 'xf_audit_feedback.jsonl')}`)
  return { overriddenCount: reconciliation.overriddenPatterns.length, reconciledDraftPath }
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
  const seen = await loadSeenPatternIds(path)
  const fresh = overriddenPatterns.filter(o => !seen.has(o.pattern_id))
  if (fresh.length === 0) return { appended: 0, skipped: overriddenPatterns.length }
  const lines = composeFeedbackRows(fresh)
  await appendFile(path, lines.join('\n') + '\n', 'utf8')
  return { appended: fresh.length, skipped: overriddenPatterns.length - fresh.length }
}

async function loadSeenPatternIds(path) {
  if (!existsSync(path)) return new Set()
  const content = await readFile(path, 'utf8')
  const out = new Set()
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try { out.add(JSON.parse(trimmed).pattern_id) } catch { /* skip malformed */ }
  }
  return out
}

async function readJsonFile(path) {
  return JSON.parse(await readFile(path, 'utf8'))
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
