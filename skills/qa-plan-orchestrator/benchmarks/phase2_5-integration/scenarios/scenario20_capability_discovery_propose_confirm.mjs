// Scenario 20 (Task 5, docs/2026-07-17-capability-evidence-acquisition/
// plan.md): capability DISCOVERY — blocker #1's fix. A matching entry in the
// knowledge catalog PROPOSES a candidate and HALTS (throws a distinct,
// greppable HALT_CAPABILITY_DISCOVERY_PROPOSED error) BEFORE the fetch
// lane — never auto-binds. An operator confirmation
// (`capability_matrix=<slug>` appended to the declaration, featureTypeRouting
// .mjs's new reserved field) associates it through the SAME writer the
// remote-research lane uses (parityMapStore.associateCapabilityArticle), and
// the very next run resolves the article LOCALLY — the fetch lane is never
// reached in EITHER half of this scenario.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { runRefine } from '../../../scripts/lib/refine.mjs'
import { readParityShard } from '../../../scripts/lib/capability/parityMapStore.mjs'
import { hashCapabilityReference, normalizeReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'capability-discovery-propose-confirm'
export const number = 20
export const description = 'a matching catalog article PROPOSES a candidate and HALTS (no auto-bind, no exit-code claimed); operator ACCEPT via capability_matrix=<slug> associates it and resolves LOCALLY; operator REJECT via capability_matrix_rejected=<slug> persists and reaches the research lane without binding'

// Deliberately its own reference/slug — never F.REFERENCE/F.SLUG — so this
// scenario's catalog match is self-contained and never coincides with any
// other scenario's fixtures.
const DISCOVERY_REFERENCE = 'Report Editor Sort'
const DISCOVERY_SLUG = 'capability-matrix-report-editor-sort-fixture'

function writeDiscoveryCatalog(knowledgeDir) {
  mkdirSync(knowledgeDir, { recursive: true })
  writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({
    schema_version: 1,
    entries: [{
      slug: DISCOVERY_SLUG,
      title: 'Capability Matrix — Report Editor Sort Fixture',
      tags: ['capability-matrix', 'report-editor-sort', 'fixture'],
      status: 'draft',
      body_path: `domain/${DISCOVERY_SLUG}.md`,
    }],
  }, null, 2))
}

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S20'

  writeDiscoveryCatalog(knowledgeDir)
  F.writeLocalArticle(knowledgeDir, { slug: DISCOVERY_SLUG, status: 'draft' })

  const runDir = F.makeRunDir(base, featureId)

  try {
    // ---- half 1: the proposal HALTS, no auto-bind ----------------------
    const envPropose = F.buildEnv(mapDir, {
      KNOWLEDGE_DIR: knowledgeDir,
      FQPO_FEATURE_TYPE: `feature_type=parity-port legacy_reference=${DISCOVERY_REFERENCE} capability_applicability=required`,
    })
    const proposeOutcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, envPropose))
    check(!proposeOutcome.ok, `expected a genuine throw (HALT_CAPABILITY_DISCOVERY_PROPOSED), got ok:true; logs: ${JSON.stringify(proposeOutcome.logs)}`)
    check(!proposeOutcome.exited, 'must be a THROW, not a process.exit — Task 6 owns exit-code mapping, this module claims none')
    check(
      /HALT_CAPABILITY_DISCOVERY_PROPOSED/.test(proposeOutcome.error?.message || ''),
      `expected HALT_CAPABILITY_DISCOVERY_PROPOSED, got: ${proposeOutcome.error?.stack || proposeOutcome.error?.message}`,
    )
    check((proposeOutcome.error?.message || '').includes(DISCOVERY_SLUG), 'halt text should name the candidate slug')

    check(!existsSync(F.manifestPathFor(runDir, featureId)), 'the fetch lane must never be reached — no manifest written')
    check(!F.spineExists(runDir), 'no spine should be written on a discovery halt')

    const shardAfterPropose = await readParityShard(mapDir, featureId)
    check(shardAfterPropose?.feature_type === 'parity-port', `the base TWO-FIELD decision should still persist (unaffected by the halt), got ${JSON.stringify(shardAfterPropose)}`)
    check(shardAfterPropose?.capability_matrix === undefined, 'NO AUTO-BIND — capability_matrix must be absent until the operator confirms')

    // ---- half 2: operator confirmation -> associates + resolves LOCALLY ---
    F.writeSpine(runDir, F.baseSpineConsuming(featureId, DISCOVERY_SLUG, { stanzaId: F.STANZA_ID, values: ['Top'] }))
    const envConfirm = F.buildEnv(mapDir, {
      KNOWLEDGE_DIR: knowledgeDir,
      FQPO_FEATURE_TYPE: `feature_type=parity-port legacy_reference=${DISCOVERY_REFERENCE} capability_applicability=required capability_matrix=${DISCOVERY_SLUG}`,
    })
    const confirmOutcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, envConfirm))
    check(confirmOutcome.ok, `runPhase2_5 threw on confirmation: ${confirmOutcome.error?.stack}`)
    check(!confirmOutcome.exited, `should not halt on confirmation: ${confirmOutcome.logs.join('\n')}`)
    check(!existsSync(F.manifestPathFor(runDir, featureId)), 'the fetch lane must STILL never be reached — the article resolved LOCALLY, never remote-researched')

    const shardAfterConfirm = await readParityShard(mapDir, featureId)
    check(shardAfterConfirm?.capability_matrix === DISCOVERY_SLUG, `expected the confirmed slug bound, got ${JSON.stringify(shardAfterConfirm)}`)
    check(
      shardAfterConfirm?.capability_reference_hash === hashCapabilityReference(normalizeReference(DISCOVERY_REFERENCE)),
      'reference hash should match the confirmed reference',
    )

    const spine = F.readSpine(runDir)
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'used', `expected used, got ${JSON.stringify(capEntry)}`)

    // ---- half 3: REJECTION reaches the research lane, and PERSISTS --------
    // Round 2, Important 1: round 1 had no way to decline a proposed candidate
    // while keeping capability_applicability=required and a correct
    // legacy_reference — the halt reproduced itself forever. A fresh feature
    // (same catalog, same reference) proves the rejection path end to end.
    await rejectHalf(check)
    // ---- half 4: the SAME proposal, on the --refine leg ----------------
    // Final-whole-branch-review Critical fix: this halt used to be an
    // ordinary Error, indistinguishable inside refine.mjs's
    // prepareRefineCapabilityEvidence catch from a genuine capability-fetch
    // FAILURE — so it was demoted to a CAPABILITY_EVIDENCE_PREPARE_FAILED
    // warning and the round proceeded as if nothing had happened. Proves the
    // SAME halt half 1 pins on the fresh leg now propagates, unswallowed, on
    // --refine too.
    await refineHalf(check)
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}

async function refineHalf(check) {
  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S20F'

  writeDiscoveryCatalog(knowledgeDir)
  const runDir = F.seedRefineRunDir(base, featureId, {
    taskOverrides: {
      feature_type: 'parity-port',
      legacy_reference: DISCOVERY_REFERENCE,
      capability_applicability: 'required',
    },
  })
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  const outcome = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))

  check(!outcome.ok, `expected a genuine throw (HALT_CAPABILITY_DISCOVERY_PROPOSED) on the refine leg, got ok:true; logs: ${JSON.stringify(outcome.logs)}`)
  check(!outcome.exited, 'must be a THROW, not a process.exit — Task 6 owns exit-code mapping, this module claims none')
  const message = outcome.error?.message || ''
  check(/HALT_CAPABILITY_DISCOVERY_PROPOSED/.test(message), `expected HALT_CAPABILITY_DISCOVERY_PROPOSED, got: ${outcome.error?.stack || message}`)
  check(message.includes(DISCOVERY_SLUG), 'halt text should name the candidate slug')
  check(
    !outcome.warns.some((w) => /CAPABILITY_EVIDENCE_PREPARE_FAILED/.test(w)),
    `THE bug: the halt must NOT be demoted to a degrade warning, got warns: ${JSON.stringify(outcome.warns)}`,
  )
  check(!/REFINE_SPINE_INVALID/.test(message), 'must not fall through to the requiredConsumption gate — the halt should stop the round first')
  check(!/capability_applicability=not-applicable/.test(message), 'the swallowed-halt failure mode told operators to declare not-applicable — must never appear here')
  // Refine-leg remedy: --refine <KEY>, never --resume (run.sh's --refine verb
  // is a separate CLI branch with no --resume option at all).
  check(message.includes(`--refine ${featureId}`), `expected the refine-leg remedy naming --refine ${featureId}, got: ${message}`)
  check(!/then --resume/.test(message), `must not tell the operator to --resume on the refine leg, got: ${message}`)

  check(!existsSync(F.manifestPathFor(runDir, featureId)), 'the fetch lane must never be reached on the refine leg either')
}

async function rejectHalf(check) {
  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S20R'

  writeDiscoveryCatalog(knowledgeDir)
  const runDir = F.makeRunDir(base, featureId)

  // The operator declines the candidate. Applicability stays `required` and
  // the reference stays correct — the two things round 1 forced them to
  // corrupt in order to escape.
  const env = F.buildEnv(mapDir, {
    KNOWLEDGE_DIR: knowledgeDir,
    FQPO_FEATURE_TYPE: `feature_type=parity-port legacy_reference=${DISCOVERY_REFERENCE} capability_applicability=required capability_matrix_rejected=${DISCOVERY_SLUG}`,
  })
  const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))

  // It must NOT re-halt on the discovery proposal. The run still fails to
  // finalize (no spine, no evidence — buildEnv forces the fetch lane off, so
  // research cannot actually run offline), but the failure must be a
  // DOWNSTREAM one, never HALT_CAPABILITY_DISCOVERY_PROPOSED.
  const message = outcome.error?.message || ''
  check(!/HALT_CAPABILITY_DISCOVERY_PROPOSED/.test(message),
    `a rejected candidate must never re-propose — got: ${message.split('\n')[0]}`)

  const shard = await readParityShard(mapDir, featureId)
  check(
    JSON.stringify(shard?.capability_discovery_rejections) === JSON.stringify([
      { slug: DISCOVERY_SLUG, reference_hash: hashCapabilityReference(normalizeReference(DISCOVERY_REFERENCE)) },
    ]),
    `the rejection must persist to the shard, got ${JSON.stringify(shard?.capability_discovery_rejections)}`,
  )
  // Rejection binds NOTHING — the whole point of not stuffing a sentinel into
  // capability_matrix.
  check(shard?.capability_matrix === undefined, `rejection must not bind an article, got ${JSON.stringify(shard?.capability_matrix)}`)
  check(shard?.capability_reference_hash === undefined, 'rejection must not fabricate a capability_reference_hash')
  check(shard?.capability_applicability === 'required', `the decision must stay required, got ${shard?.capability_applicability}`)
  check(shard?.legacy_reference === DISCOVERY_REFERENCE, `the reference must stay correct, got ${JSON.stringify(shard?.legacy_reference)}`)

  // ...and it ROUND-TRIPS: a --resume with NO declaration at all (the shard
  // now decides) must still not re-halt. This is what makes the fix a fix
  // rather than a relocation of the livelock.
  const resumeEnv = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })
  const resumed = await F.runCaptured(() => runPhase2_5(featureId, runDir, resumeEnv))
  check(!/HALT_CAPABILITY_DISCOVERY_PROPOSED/.test(resumed.error?.message || ''),
    `a persisted rejection must survive --resume — got: ${(resumed.error?.message || '').split('\n')[0]}`)
}
