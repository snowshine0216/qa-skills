// The design-link decision gate — phase 0's "ask once" for the design document.
//
// The 2026-07-27 BCIN-8194 pilot ran a full 2h45m pipeline whose entire wiki
// retrieval was driven by the bare string "BCIN-8194", because the invocation
// carried no --confluence-url and NOTHING SAID SO. The trace recorded it honestly
// (`no_seed_url`), but only after the fact: by then the degraded query had already
// selected the run's prior knowledge. A missing design link is not a detail to
// discover in a report — it changes what the plan can possibly cover.
//
// So this halts, once, before any token is spent, and takes one of two answers:
// a link, or an operator's signed decision to proceed without one. The answer is
// persisted per feature and never asked again — the same ask-once shape ADR 0025
// uses for the feature decision, for the same reason: a question re-asked every
// run is a question operators learn to answer carelessly.
//
// Exit code 7. 0/1/2/3/4/5 and 6 are already spoken for (see
// spine/finalizeAndValidateSpine.mjs, which documents 6 as its own).
import { DESIGN_INGESTION, persistDesignDecision, readDesignShard } from './designMapStore.mjs'

export const DESIGN_SEED_EXIT_CODE = 7
export const DESIGN_SEED_STEP = 'design_ingestion'

/** Machine-readable outcome codes, per S4's convention (reason leads with the code). */
export const DESIGN_SEED_OUTCOMES = Object.freeze({
  SEEDED: 'seeded',
  OPERATOR_SKIPPED: 'operator_skipped',
  SHARD_INGEST: 'shard_ingest',
  SHARD_SKIPPED: 'shard_skipped',
  TASK_SEEDED: 'task_seeded',
})

// Pure: the halt block, in the HALT_*/PHASE/FEATURE/REASON/NEXT_ACTION shape
// featureRouting/routingHalt.mjs established.
export function renderDesignSeedHalt({ featureId }) {
  return [
    'HALT_DESIGN_LINK_UNCONFIRMED',
    'PHASE: phase0',
    `FEATURE: ${featureId}`,
    'REASON: no design document is on file for this feature, and no one has decided to do without one.',
    '  The design doc is the source of the testable contracts Phase 4a drafts against and',
    '  Phase 5a audits. Without it the wiki retrieval runs on the Jira key alone — the',
    '  degraded query the enrichment exists to prevent — and the plan silently loses the',
    '  normative clauses, negative requirements, and permutation matrices it would have cited.',
    'NEXT_ACTION: re-run with ONE of:',
    '    --confluence-url <url>   the design page for this feature (a full /pages/<id>/ URL)',
    '    --no-design              proceed WITHOUT design ingestion, recorded against your name',
    '  Choose --no-design only when you know there is no design doc — not merely because you',
    '  do not have the link to hand. It is a coverage decision, and it is signed as one.',
    `  Either answer is persisted to references/design-map/${featureId}.json and is asked`,
    '  ONCE EVER: the next run of this feature auto-decides from that shard. Supplying',
    '  --confluence-url later overwrites an earlier --no-design.',
  ].join('\n')
}

const trimmed = (value) => String(value ?? '').trim()

const decided = (outcome, seedUrl, detail) => ({
  ok: true, outcome, seedUrl: seedUrl || null, reason: `${outcome}: ${detail}`,
})

/**
 * I/O: resolve this feature's design-link decision, persisting a declaration.
 *
 * Precedence, highest first: an explicit declaration on this invocation, then a
 * seed already on the task (a resumed run), then the persisted shard, then halt.
 * A declaration is persisted; nothing else writes. The halt writes NOTHING — a
 * question that was asked and not answered must not leave an answer behind.
 */
export async function resolveDesignSeedDecision({
  featureId, mapDir, declaredUrl, declaredSkip, taskSeedUrl, decidedBy, nowIso,
}) {
  const url = trimmed(declaredUrl)

  if (url && declaredSkip) {
    throw new Error(
      'DESIGN_SEED_CONTRADICTORY_DECLARATION: --confluence-url and --no-design were both given. ' +
      'Supply the link, or decide to do without it — not both.'
    )
  }

  if (url) {
    await persistDesignDecision(mapDir, featureId, {
      design_ingestion: DESIGN_INGESTION.INGEST,
      seed_confluence_url: url,
      decided_by: decidedBy,
      decided_at: nowIso,
    })
    return decided(DESIGN_SEED_OUTCOMES.SEEDED, url, `design page declared on this invocation and persisted for ${featureId}`)
  }

  if (declaredSkip) {
    await persistDesignDecision(mapDir, featureId, {
      design_ingestion: DESIGN_INGESTION.SKIPPED,
      decided_by: decidedBy,
      decided_at: nowIso,
    })
    return decided(DESIGN_SEED_OUTCOMES.OPERATOR_SKIPPED, null,
      `design ingestion skipped by ${decidedBy} on ${nowIso}; no design evidence will be gathered`)
  }

  const fromTask = trimmed(taskSeedUrl)
  if (fromTask) {
    return decided(DESIGN_SEED_OUTCOMES.TASK_SEEDED, fromTask, 'the run already carries a seed design URL')
  }

  const shard = await readDesignShard(mapDir, featureId)
  if (shard?.design_ingestion === DESIGN_INGESTION.INGEST && trimmed(shard.seed_confluence_url)) {
    return decided(DESIGN_SEED_OUTCOMES.SHARD_INGEST, trimmed(shard.seed_confluence_url),
      `design page answered by this feature's persisted shard (decided by ${shard.decided_by ?? 'unknown'})`)
  }
  if (shard?.design_ingestion === DESIGN_INGESTION.SKIPPED) {
    return decided(DESIGN_SEED_OUTCOMES.SHARD_SKIPPED, null,
      `design ingestion was skipped for this feature by ${shard.decided_by ?? 'unknown'} on ${shard.decided_at ?? 'an unrecorded date'}`)
  }

  return { ok: false, outcome: null, seedUrl: null, haltText: renderDesignSeedHalt({ featureId }) }
}
