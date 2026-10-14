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
import { stripTrailingUsageSection } from '../generator/stripTrailingUsageSection.mjs'
import { applyXfAudit, summarizeAudit } from './xfAuditTransformer.mjs'
import { emitInvariantsJson } from './xfInvariants.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { applyBacktestArticleFilter } from './backtestReservoirFilter.mjs'
import { buildReservoirRetrievalContext, excludeSameFeatureLineage } from './reservoirGovernance.mjs'
import { readFile } from 'node:fs/promises'
import { readFrozenRuntime } from '../frozenEvidence/runtime.mjs'
import { requireFrozenFamily } from '../frozenEvidence/phaseAdapters.mjs'
import { safeReservoirRetrieve } from './xfReservoirRetrieval.mjs'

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
/**
 * Side-effect-free retrieval + projection + partition (#963: shared by the
 * simplified-path XF selection that runs before the outline). Returns
 * { status: 'ok'|'empty'|'failed', entries, failure, warnings }.
 */
export async function retrieveReservoirEntries({ featureContextBundle, featureId, runDir, state, log = console.log, frozenProvider = null, readRuntime = readFrozenRuntime, liveRetrieval = null }) {
  const runtime = await readRuntime({ runDir })
  const retrieved = runtime
    ? await resolveFrozenReservoir({ frozenProvider, runDir, runtime, featureId })
    : await resolveLiveReservoir({ liveRetrieval, featureContextBundle, featureId, state })
  // Backtest lane (insertion point 3): qa-plan-gap-miner mines XF articles from
  // a feature's QA plan AND its defect report, so an exclusion applied at phase
  // 1 alone still lets the same defects' lessons back in here, laundered
  // through the wiki. Inert on a normal run.
  const reservoirResult = await applyBacktestArticleFilter({ retrieved, featureId, runDir, task: state.task, log })
  // Status values: 'ok'|'degraded' with zero articles -> 'empty';
  //                'failed' -> failure visible in xf_audit.json (per item 003).
  //                'empty'   -> from FQPO_XF_RESERVOIR_OPTIONAL=1 silent-degrade.
  if (!reservoirResult.articles || reservoirResult.articles.length === 0) {
    return {
      status: reservoirResult.status === 'failed' ? 'failed' : 'empty',
      entries: [], failure: reservoirResult.failure || null, warnings: reservoirResult.warnings || [],
    }
  }
  const projection = projectXfReservoirArticles(reservoirResult.articles)
  const partitioned = partitionReservoirProjection(excludeSameFeatureLineage(projection, featureId))
  for (const w of partitioned.skippedWarnings) {
    log(`[phase4.5] XF article skipped (kept ${partitioned.entries.length} valid): ${w}`)
  }
  if (partitioned.status === 'failed') {
    const message = `all selected XF articles invalid: ${partitioned.skippedWarnings.join('; ')}`
    return { status: 'failed', entries: [], failure: { category: 'PARSE_ERROR', message, source: 'reservoir_projection_invalid' }, warnings: [message] }
  }
  return { status: 'ok', entries: partitioned.entries, failure: null, warnings: [] }
}

export async function resolveProjectedReservoir({ featureContextBundle, featureId, runDir, draftMarkdown, state, startedAt, PHASE_GATE, log = console.log, frozenProvider = null, readRuntime = readFrozenRuntime, liveRetrieval = null }) {
  const result = await retrieveReservoirEntries({ featureContextBundle, featureId, runDir, state, log, frozenProvider, readRuntime, liveRetrieval })
  if (result.status !== 'ok') {
    // Empty/failed reservoir → degenerate happy path, NO LLM dispatch.
    await emitEmptyReservoir({
      featureId, runDir, draftMarkdown, state, PHASE_GATE,
      reservoirStatus: result.status, reservoirFailure: result.failure, warnings: result.warnings, startedAt, log,
    })
    return { handled: true }
  }
  return { handled: false, projectedReservoir: result.entries }
}

async function resolveLiveReservoir({ liveRetrieval, featureContextBundle, featureId, state }) {
  const { loadRelevantKnowledge } = await import('../../../../../lib/wiki-retrieval.mjs')
  return safeReservoirRetrieve(liveRetrieval || loadRelevantKnowledge, buildReservoirRetrievalContext({ featureContextBundle, featureId, state }))
}

async function resolveFrozenReservoir({ frozenProvider, runDir, runtime, featureId }) {
  if (frozenProvider) {
    const selected = await frozenProvider({ runDir, runtime, featureId })
    if (!isFrozenReservoirSelection(selected)) throw new Error('FROZEN_EVIDENCE_GAP: xf_knowledge has no valid frozen selection')
    return selected
  }
  const inventory = requireFrozenFamily({ runDir, runtime, family: 'xf_knowledge' })
  const selectionPaths = inventory.targetPaths.filter((path) => path.endsWith('.json'))
  if (selectionPaths.length === 0) throw new Error('FROZEN_EVIDENCE_GAP: xf_knowledge selection record is missing')
  const candidates = await Promise.all(selectionPaths.map(async (path) => JSON.parse(await readFile(path, 'utf8'))))
  const parsed = candidates.find(isFrozenReservoirSelection)
  if (!isFrozenReservoirSelection(parsed)) throw new Error('FROZEN_EVIDENCE_GAP: xf_knowledge selection record has no articles')
  return { ...parsed, status: parsed.status || 'ok' }
}

function isFrozenReservoirSelection(selection) {
  return Boolean(selection) && !Array.isArray(selection) && Array.isArray(selection.articles)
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
  const transformed = applyXfAudit({
    auditJson,
    reservoir: [],
    draftMarkdown: stripTrailingUsageSection(draftMarkdown),
    priorAuditJson: null,
    now: new Date(),
  })
  const round = getNextPhaseRound(state.task, 'phase4_5') || 1
  const draftOutPath = join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFileAtomic(draftOutPath, stripTrailingUsageSection(transformed.appendsToDraft[0].content))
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
