// Scenario 18 (plan Item 6.3, #18): direct refine after draft
// promotion/demotion -> lifecycle fingerprint changes, respectively clearing
// the marker or entering fallback. Two halves, each two refine rounds.
import { readFileSync, writeFileSync } from 'node:fs'
import { runRefine } from '../../../scripts/lib/refine.mjs'
import { ensureCapabilityEvidence } from '../../../scripts/lib/ensureCapabilityEvidence.mjs'
import { resolveDecisionContext } from '../../../scripts/lib/decisionContext.mjs'
import { removeCapabilityAssociationIfUnreferenced } from '../../../scripts/lib/parityMapStore.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'refine-draft-promotion-demotion-lifecycle'
export const number = 18
export const description = 'direct refine after draft promotion/demotion -> lifecycle fingerprint changes, clearing the marker or entering fallback respectively'

async function promotionHalf(check) {
  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S18A'

  F.writeShard(mapDir, featureId, {
    feature_type: 'parity-port',
    legacy_reference: F.REFERENCE,
    capability_applicability: 'required',
    capability_matrix: F.SLUG,
    capability_reference_hash: hashCapabilityReference(F.REFERENCE),
  })
  const articlePath = F.writeLocalArticle(knowledgeDir, { status: 'draft' })

  const priorSpine = F.withV2Stamp(F.baseSpineNotApplicable(featureId))
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: false })
  F.writeRefineSpineResolution(runDir, F.baseSpineConsuming(featureId, F.SLUG))
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  const round1 = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
  check(round1.ok && !round1.exited, `round 1 must apply cleanly: ${round1.error?.stack}`)
  check(round1.logs.some((l) => l.includes('CAPABILITY_DRAFT_PENDING_REVIEW')), 'round 1 (draft article) must surface the pending-review notice')
  check(F.readTask(runDir).capability_draft_pending_review?.slug === F.SLUG, 'task marker should be stamped after round 1 (still draft)')

  const dcBefore = await resolveDecisionContext({ featureId, task: {}, env, allowTaskSelfHeal: false })
  const ensuredBefore = await ensureCapabilityEvidence({ decisionContext: dcBefore, runDir, featureId, env })
  check(Boolean(ensuredBefore.pendingReview), 'pendingReview marker should be present before promotion')

  // Promote (simulate `capability-draft-admin.mjs promote`'s effect: flip status on disk).
  const before = readFileSync(articlePath, 'utf8')
  writeFileSync(articlePath, before.replace(/^status: draft$/m, 'status: reviewed'))

  // Round 2 -- nothing else changed. If the lifecycle fingerprint didn't fold
  // in the article's own bytes, this would be a false REFINE_NOOP.
  F.writeRefineSpineResolution(runDir, F.baseSpineConsuming(featureId, F.SLUG))
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)
  const round2 = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
  check(round2.ok && !round2.exited, `round 2 must apply cleanly: ${round2.error?.stack}`)
  check(!round2.logs.some((l) => /REFINE_NOOP/.test(l)), 'round 2 must NOT be a no-op -- promotion is a lifecycle change')
  check(round2.logs.some((l) => /REFINE_APPLIED/.test(l)), `round 2 should apply, got: ${JSON.stringify(round2.logs)}`)
  check(F.readTask(runDir).capability_draft_pending_review === undefined, 'promotion must clear the task-level marker on the very next resolution')

  const dcAfter = await resolveDecisionContext({ featureId, task: {}, env, allowTaskSelfHeal: false })
  const ensuredAfter = await ensureCapabilityEvidence({ decisionContext: dcAfter, runDir, featureId, env })
  check(ensuredAfter.pendingReview === null, `promotion must clear the pending-review marker, got: ${JSON.stringify(ensuredAfter.pendingReview)}`)
}

async function demotionHalf(check) {
  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S18B'

  F.writeShard(mapDir, featureId, {
    feature_type: 'parity-port',
    legacy_reference: F.REFERENCE,
    capability_applicability: 'required',
    capability_matrix: F.SLUG,
    capability_reference_hash: hashCapabilityReference(F.REFERENCE),
  })
  F.writeLocalArticle(knowledgeDir, { status: 'reviewed' })

  const priorSpine = F.withV2Stamp(F.baseSpineNotApplicable(featureId))
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: false })
  F.writeRefineSpineResolution(runDir, F.baseSpineConsuming(featureId, F.SLUG))
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  const round1 = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
  check(round1.ok && !round1.exited, `round 1 must apply cleanly: ${round1.error?.stack}`)

  // Demote (the real production store-level demotion writer).
  const demoted = await removeCapabilityAssociationIfUnreferenced(mapDir, featureId, F.SLUG)
  check(demoted.remaining.length === 0, 'no other feature references this slug -- demote should fully clear it')
  check(demoted.entry.capability_matrix === undefined, 'the shard must lose the association')

  F.writeRefineSpineResolution(runDir, F.baseSpineNotApplicable(featureId))
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)
  const round2 = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
  check(round2.ok && !round2.exited, `round 2 must apply cleanly (degraded, never crash): ${round2.error?.stack}`)
  check(!round2.logs.some((l) => /REFINE_NOOP/.test(l)), 'round 2 must NOT be a no-op -- demotion is a lifecycle change')
  check(round2.warns.some((w) => w.includes('CAPABILITY_FETCH_FAILED')),
    `demotion must re-enter the remote-fallback preparation lane (never live-fetch), got: ${JSON.stringify(round2.warns)}`)

  const dcAfter = await resolveDecisionContext({ featureId, task: {}, env, allowTaskSelfHeal: false })
  check(dcAfter.capabilityMatrixPaths.length === 0, 'no local article should resolve after demotion')
  const ensuredAfter = await ensureCapabilityEvidence({ decisionContext: dcAfter, runDir, featureId, env })
  check(ensuredAfter.stage === 'unreachable', `expected the fallback lane to be entered (and degrade offline), got stage=${ensuredAfter.stage}`)
}

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }
  try {
    await promotionHalf(check)
    await demotionHalf(check)
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }
  return { id, number, description, pass: failures.length === 0, failures }
}
