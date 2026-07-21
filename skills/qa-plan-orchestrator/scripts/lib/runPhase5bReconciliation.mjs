// Thin I/O orchestrator for the Phase 5b reconciliation pass (AC-WIRE-1).
// Composes pure helpers from xfReconciliation.mjs and xfAuditTransformer.mjs.
// Side effects (fs read/write, env read) isolated here. Wall-clock-fast: no LLM.

import { mkdir, readFile, appendFile } from 'node:fs/promises'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { isXfAuditEnabled, isXfAuditDisabledByCli } from './xfAudit/xfAuditEnv.mjs'
import { reconcileXfAudit, parseRemovedInjectionsHints, composeFeedbackRows } from './xfAudit/xfReconciliation.mjs'
import { applyXfAudit, summarizeAudit } from './xfAudit/xfAuditTransformer.mjs'
import { pruneInvariantsByPattern } from './xfAudit/xfInvariants.mjs'
import { formatMergesThisRoundSection } from './coveragePreservation/coveragePreservationAudit.mjs'

const LOG_TAG = '[phase5b-reconcile]'

/**
 * AC-WIRE-1..6, AC-SUMMARY-2..4: Phase 5b reconciliation orchestrator.
 *
 * @param {string} featureId
 * @param {string} runDir
 * @param {{ draftPath: string, state: object, reservoir?: object[], phase5aMergesSidecar?: object }} ctx
 * @returns {Promise<{skipped: true, reason: string} | {overriddenCount: number, reconciledDraftPath: string|null}>}
 */
export async function runPhase5bReconciliation(featureId, runDir, ctx) {
  // Task 3.4b: surfaces the phase5a round's coverage-preservation merges to
  // the operator (spec §4). Independent of the XF-pattern-audit machinery
  // below (a different, unrelated concern) — always runs first, regardless
  // of FQPO_XF_AUDIT_ENABLED / xf_audit.json, so it must not read from or
  // write to any state the XF gates below depend on. ctx.phase5aMergesSidecar
  // is read by the caller (runPhase.mjs postValidatePhase5b, the runPhase
  // edge) via the existing loadAuditSidecar + parseRoundFromDraftPath; when
  // absent (every pre-existing call site) this is a no-op.
  surfaceRoundMerges(ctx.phase5aMergesSidecar)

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
    // 0 overridden → nothing to prune from invariants.json; leave it as emitted by Phase 4.5.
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
  await writeFileAtomic(reconciledDraftPath, reconciledDraftContent)

  // Overwrite xf_audit.json + xf_audit_summary.json.
  await writeJsonAtomic(auditPath, reconciliation.reconciledAuditJson)
  await writeJsonAtomic(summaryPath, updatedSummary)

  // Prune invariants.json by overridden pattern_ids (only when the file exists).
  const invariantsPath = join(runDir, 'invariants.json')
  if (existsSync(invariantsPath)) {
    const overriddenPatternIds = reconciliation.overriddenPatterns.map(p => p.pattern_id)
    const invariantsJson = JSON.parse(await readFile(invariantsPath, 'utf8'))
    const pruned = pruneInvariantsByPattern(invariantsJson, overriddenPatternIds)
    await writeJsonAtomic(invariantsPath, pruned)
  }

  // Append jsonl feedback rows.
  const outputDir = resolveOutputDir(featureId)
  await emitFeedbackRows(reconciliation.overriddenPatterns, outputDir)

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

/**
 * Task 3.4b: console.log the phase5a round's "Merges this round" section
 * (pure-rendered by formatMergesThisRoundSection) so the operator reading
 * the CLI output — the same channel PHASE_5B_COMPLETE and every other
 * [phase5b-reconcile] line already use — sees what the just-run phase5a
 * review/refactor loop merged, superseded, or ruled out-of-scope. No-op
 * (prints nothing) when there is nothing to report, which is what keeps a
 * no-sidecar/no-removals run's output byte-identical to today.
 */
function surfaceRoundMerges(sidecar) {
  const section = formatMergesThisRoundSection(sidecar)
  if (section) console.log(`${LOG_TAG} round merges:\n${section}`)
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
