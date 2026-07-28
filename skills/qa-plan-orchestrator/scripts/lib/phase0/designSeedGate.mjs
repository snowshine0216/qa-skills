// The phase-0 I/O edge of the design-link gate. The decision policy is pure and
// lives in design/designSeedDecision.mjs; this module reads the declaration off
// the environment, applies the answer to the task, records the traced step, and
// owns the one exit(7).
//
// Placed BEFORE the knowledge refresh and wiki retrieval in runPhase0 on purpose:
// a feature with no design answer must halt having spent nothing. The 2026-07-27
// BCIN-8194 pilot spent 2h45m and ~2.58M subagent tokens on a run whose design
// evidence was never requested.
import {
  DESIGN_SEED_EXIT_CODE,
  DESIGN_SEED_OUTCOMES,
  DESIGN_SEED_STEP,
  resolveDesignSeedDecision,
} from '../design/designSeedDecision.mjs'
import { resolveDesignMapDir } from '../design/designMapStore.mjs'
import { ensureRequestedSourceFamilies } from '../workflowState/runtimeInputNormalization.mjs'
import { recordStep } from '../trace/stepTrace.mjs'
import { nowIso } from '../../../../../lib/json-io.mjs'

/** Outcomes that mean "no design evidence will be gathered on this run". */
const SKIPPED_OUTCOMES = new Set([
  DESIGN_SEED_OUTCOMES.OPERATOR_SKIPPED,
  DESIGN_SEED_OUTCOMES.SHARD_SKIPPED,
])

// Who signed the decision. An operator identity is better than a machine one —
// this signature is the whole reason a skip is allowed at all — but a run that
// cannot name a person still records SOMETHING attributable rather than dropping
// the field and failing the completeness check.
function resolveDecidedBy(env) {
  return String(
    env.FQPO_DESIGN_DECIDED_BY || env.JIRA_EMAIL || env.USER || env.LOGNAME || 'unknown-operator'
  ).trim()
}

/**
 * I/O: resolve and apply this feature's design-link decision.
 *
 * Mutates `task` in place (matching prepareTaskForPhase0's existing contract):
 * seeds `seed_confluence_url` on an ingest answer, sets `design_ingestion_skipped`
 * on a skip, and re-derives `requested_source_families` so the confluence source
 * family is present exactly when there is a design to fetch.
 *
 * Exits 7 on an unanswered question. Never writes a shard in that case.
 */
export async function applyDesignSeedDecision({ featureId, runDir, task, env = process.env } = {}) {
  // Eval runs supply their own frozen evidence set from EVAL_FIXTURES_DIR; asking
  // for a design link there would halt a fixture replay on a question the fixture
  // has already answered.
  if (env.EVAL_FIXTURES_DIR) return

  const decision = await resolveDesignSeedDecision({
    featureId,
    mapDir: resolveDesignMapDir(env),
    declaredUrl: env.FQPO_SEED_CONFLUENCE_URL,
    declaredSkip: String(env.FQPO_DESIGN_INGESTION || '').trim() === 'skipped',
    taskSeedUrl: task?.seed_confluence_url,
    decidedBy: resolveDecidedBy(env),
    nowIso: nowIso(),
  })

  if (!decision.ok) {
    console.log(decision.haltText)
    process.exit(DESIGN_SEED_EXIT_CODE)
    return
  }

  const skipped = SKIPPED_OUTCOMES.has(decision.outcome)
  if (skipped) {
    task.design_ingestion_skipped = true
  } else {
    task.seed_confluence_url = decision.seedUrl
    task.design_ingestion_skipped = false
  }
  // Re-derive after seeding: applyRequestModel ran before this gate, so a URL that
  // arrived from the persisted shard would otherwise never add its source family.
  ensureRequestedSourceFamilies(task)

  await recordStep(runDir, {
    phaseId: 'phase0',
    name: DESIGN_SEED_STEP,
    status: skipped ? 'skipped' : 'ok',
    reason: decision.reason,
  })
}
