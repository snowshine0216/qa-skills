// XF reservoir resolution (batch-6). Extracted out of runPhase4_5.mjs:
// retrieves the cross-functional pattern reservoir, projects + partitions
// it, and — on an empty or failed reservoir — writes the degenerate
// xf_audit.json/draft/summary/invariants artifacts and advances state
// itself, so the caller only needs to check `handled`.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { recordNonLlmUsage } from '../../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { projectXfReservoirArticles } from '../../../../strategy-knowledge/scripts/lib/xf-reservoir/xfReservoirProjection.mjs'
import { partitionReservoirProjection } from './reservoirPartition.mjs'
import { isReservoirOptional } from './xfAuditEnv.mjs'
import { categorizeReservoirFailure } from './xfReservoirCategorize.mjs'
import { applyXfAudit, summarizeAudit } from './xfAuditTransformer.mjs'
import { emitInvariantsJson } from './xfInvariants.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { applyBacktestArticleFilter } from './backtestReservoirFilter.mjs'
import { buildReservoirRetrievalContext, excludeSameFeatureLineage } from './reservoirGovernance.mjs'

/**
 * Retrieves + projects + partitions the XF reservoir for this feature.
 * Returns `{ handled: true }` when an empty or failed reservoir was
 * short-circuited (xf_audit.json/draft/summary/invariants already written,
 * state already saved, PHASE_4_5_COMPLETE already logged) — the caller
 * should return immediately. Returns `{ handled: false, projectedReservoir }`
 * otherwise, so the caller can proceed to auditor dispatch.
 *
 * `log` defaults to console.log — injectable for tests, identical to
 * production when omitted.
 */
export async function resolveProjectedReservoir({ featureContextBundle, featureId, runDir, draftMarkdown, state, startedAt, PHASE_GATE, log = console.log }) {
  // Reservoir retrieval — programmatic facade.
  const { loadRelevantKnowledge } = await import('../../../../../lib/wiki-retrieval.mjs')
  const retrieved = await safeReservoirRetrieve(loadRelevantKnowledge, buildReservoirRetrievalContext({ featureContextBundle, featureId, state }))

  // Backtest lane (insertion point 3): qa-plan-gap-miner mines XF articles from
  // a feature's QA plan AND its defect report, so an exclusion applied at phase
  // 1 alone still lets the same defects' lessons back in here, laundered
  // through the wiki. Inert on a normal run.
  const reservoirResult = await applyBacktestArticleFilter({ retrieved, featureId, runDir, task: state.task, log })

  // Empty/failed reservoir → degenerate happy path, NO LLM dispatch.
  // Status values: 'ok'|'degraded' with zero articles -> 'empty';
  //                'failed' -> failure visible in xf_audit.json (per item 003).
  //                'empty'   -> from FQPO_XF_RESERVOIR_OPTIONAL=1 silent-degrade.
  if (!reservoirResult.articles || reservoirResult.articles.length === 0) {
    await emitEmptyReservoir({
      featureId, runDir, draftMarkdown, state, PHASE_GATE,
      reservoirStatus: reservoirResult.status === 'failed' ? 'failed' : 'empty',
      reservoirFailure: reservoirResult.failure || null,
      warnings: reservoirResult.warnings || [],
      startedAt, log,
    })
    return { handled: true }
  }

  const projection = projectXfReservoirArticles(reservoirResult.articles)
  const lineageFiltered = excludeSameFeatureLineage(projection, featureId)
  const partitioned = partitionReservoirProjection(lineageFiltered)
  for (const w of partitioned.skippedWarnings) {
    log(`[phase4.5] XF article skipped (kept ${partitioned.entries.length} valid): ${w}`)
  }
  if (partitioned.status === 'failed') {
    const message = `all selected XF articles invalid: ${partitioned.skippedWarnings.join('; ')}`
    await emitEmptyReservoir({
      featureId, runDir, draftMarkdown, state, PHASE_GATE,
      reservoirStatus: 'failed',
      reservoirFailure: { category: 'PARSE_ERROR', message, source: 'reservoir_projection_invalid' },
      warnings: [message],
      startedAt, log,
    })
    return { handled: true }
  }

  return { handled: false, projectedReservoir: partitioned.entries }
}

// xf_audit.json schema delta for item 003 (ADR-0006 — schema_version stays at 1):
//   reservoir_status: 'ok' | 'empty' | 'failed'   — ALWAYS present
//   reservoir_failure?: {                         — only when status === 'failed'
//     category: 'TIMEOUT' | 'PARSE_ERROR' | 'MISSING' | 'PROGRAMMING_ERROR',
//     message: string,
//     source: 'retrieve_threw' | 'retrieval_returned_unavailable'
//   }
// Stack traces are NEVER serialized into the audit JSON (AC-CAT-8).
async function emitEmptyReservoir({ featureId, runDir, draftMarkdown, state, PHASE_GATE, reservoirStatus, reservoirFailure, warnings, startedAt, log }) {
  if (reservoirStatus === 'failed') {
    for (const w of warnings) log(`[phase4.5] reservoir failed: ${w}`)
  } else {
    log(`[phase4.5] reservoir empty (0 articles); audit section renders 'Patterns evaluated: 0'`)
  }
  const auditJson = {
    schema_version: 1,
    feature_key: featureId,
    reservoir_size: 0,
    verdicts: [],
    reservoir_status: reservoirStatus === 'failed' ? 'failed' : 'empty',
    ...(reservoirStatus === 'failed' && reservoirFailure ? { reservoir_failure: reservoirFailure } : {}),
  }
  await writeJsonAtomic(join(runDir, 'xf_audit.json'), auditJson)
  const transformed = applyXfAudit({ auditJson, reservoir: [], draftMarkdown, priorAuditJson: null, now: new Date() })
  const round = getNextPhaseRound(state.task, 'phase4_5') || 1
  const draftOutPath = join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFileAtomic(draftOutPath, transformed.appendsToDraft[0].content)
  const summary = summarizeAudit(auditJson, { wallClockMs: Date.now() - startedAt, driftCount: 0 })
  await writeJsonAtomic(join(runDir, 'xf_audit_summary.json'), summary)
  // AC#3: always emit invariants.json (empty set) so downstream consumers can rely on it.
  await emitInvariantsJson(runDir, { auditJson, reservoir: [] })
  state.task.current_phase = PHASE_GATE
  state.task.latest_draft_path = draftOutPath
  state.task.latest_draft_phase = 'phase4_5'
  state.task[`phase4_5_round`] = round
  state.task.phase4_5_material_outputs_written = true
  await saveState(state)
  await recordNonLlmUsage('phase4_5', 1, runDir)
  log('PHASE_4_5_COMPLETE')
}

// `safeReservoirRetrieve` wraps `loadRelevantKnowledge` (programmatic facade for
// `lib/wiki-retrieval.mjs`) and translates BOTH thrown errors AND the facade's
// `status: 'unavailable'` return into a categorized `status: 'failed'` shape.
//
// In-memory return shape (item 003 / RD-16):
//   { articles, rejectedArticles, warnings, status: 'ok' | 'degraded' | 'empty' | 'failed',
//     failure?: { category, message, source: 'retrieve_threw' | 'retrieval_returned_unavailable' } }
//
// `'unavailable'` is no longer a valid return value of THIS function; the value is
// lifted to `'failed'` at this boundary. The facade's `status: 'unavailable'` stays
// as a separate in-memory contract (AC-X-3 — `lib/wiki-retrieval.mjs` is untouched).
//
// When `FQPO_XF_RESERVOIR_OPTIONAL=1`, the function suppresses the stderr warning
// and returns `status: 'empty'` (no `failure` key) — operators see pre-fix
// silent-degrade behavior.
async function safeReservoirRetrieve(loadRelevantKnowledge, { featureKeywordBag, featureId, asOf, sourceSnapshotId, knowledgeSnapshotId, excludeFeatureKeys }) {
  const optional = isReservoirOptional(process.env)
  try {
    const result = await loadRelevantKnowledge({
      queryTexts: [],
      type: 'cross_functional',
      keywords: new Set(featureKeywordBag),
      minOverlap: 2,
      includeUniversal: true,
      includeDeprecated: false,
      productionOnly: true,
      featureId,
      asOf,
      sourceSnapshotId,
      knowledgeSnapshotId,
      excludeFeatureKeys,
      limit: 100,
    })
    if (result && result.status === 'unavailable') {
      const message = (result.warnings && result.warnings[0]) || 'knowledge dir unavailable'
      return buildFailureResult({
        category: 'MISSING',
        message,
        source: 'retrieval_returned_unavailable',
        warnings: result.warnings || [],
        optional,
      })
    }
    return result
  } catch (err) {
    const categorized = categorizeReservoirFailure(err)
    if (!optional) {
      process.stderr.write(`[phase4.5] reservoir retrieval failed (category=${categorized.category}): ${categorized.message}\n`)
      if (process.env.DEBUG && err && err.stack) {
        process.stderr.write(`[phase4.5] stack: ${err.stack}\n`)
      }
    }
    return buildFailureResult({
      category: categorized.category,
      message: categorized.message,
      source: 'retrieve_threw',
      warnings: [`retrieval threw (${categorized.category}): ${categorized.message}`],
      optional,
    })
  }
}

// Pure builder for the failure-shaped result. Returns a fresh object on every call.
// When `optional` is true, downgrades to `status: 'empty'` and drops the failure
// metadata — the env-var contract per AC-SRR-5.
function buildFailureResult({ category, message, source, warnings, optional }) {
  if (optional) {
    return { articles: [], rejectedArticles: [], warnings, status: 'empty' }
  }
  return {
    articles: [],
    rejectedArticles: [],
    warnings,
    status: 'failed',
    failure: { category, message, source },
  }
}
