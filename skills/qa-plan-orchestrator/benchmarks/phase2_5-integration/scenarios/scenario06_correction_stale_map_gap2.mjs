// Scenario 6 (plan Item 6.3, #6) -- THE GAP 2 REGRESSION PIN: correction
// against a stale map (map: parity-port + slug; FQPO_FEATURE_TYPE=
// "feature_type=net-new") -> no capability path anywhere in the resolver
// prompt or spine, temp map updated, stale-slug notice.
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { resolveDecisionContext } from '../../../scripts/lib/featureRouting/decisionContext.mjs'
import { buildSpineResolverPrompt } from '../../../scripts/lib/spine/spineResolverInputs.mjs'
import { readParityShard } from '../../../scripts/lib/capability/parityMapStore.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'gap2-stale-map-correction'
export const number = 6
export const description = 'correction against a stale map (parity-port+slug -> net-new) -- no capability path anywhere in the prompt or spine (Gap 2 regression pin)'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S06'

  F.writeShard(mapDir, featureId, {
    feature_type: 'parity-port',
    legacy_reference: F.REFERENCE,
    capability_applicability: 'required',
    capability_matrix: F.SLUG,
    capability_reference_hash: hashCapabilityReference(F.REFERENCE),
  })
  F.writeLocalArticle(knowledgeDir, { status: 'reviewed' })

  const runDir = F.makeRunDir(base, featureId)
  F.writeSpine(runDir, F.baseSpineNotApplicable(featureId))
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir, FQPO_FEATURE_TYPE: 'feature_type=net-new' })

  try {
    const dc = await resolveDecisionContext({ featureId, task: {}, env, allowTaskSelfHeal: false })
    check(dc.ok, `decision should resolve: ${JSON.stringify(dc)}`)
    check(dc.decision.feature_type === 'net-new', 'correction should win')
    check(dc.decision.capability_applicability === 'not-applicable', 'net-new default is not-applicable')
    check(dc.capabilityMatrixPaths.length === 0, `stale slug must be inert: ${JSON.stringify(dc.capabilityMatrixPaths)}`)

    const prompt = buildSpineResolverPrompt({ featureId, runDir, decision: dc.decision, capabilityMatrixPaths: dc.capabilityMatrixPaths, capabilitySlug: dc.capabilitySlug })
    check(!prompt.includes(F.SLUG), 'the resolver prompt must not mention the stale slug')
    check(!prompt.includes('Capability-matrix article'), 'the resolver prompt must not carry a capability-article input line')

    const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
    check(outcome.ok, `runPhase2_5 threw: ${outcome.error?.stack}`)
    check(!outcome.exited, `should not halt: ${outcome.logs.join('\n')}`)
    check(outcome.warns.some((w) => w.includes('PARITY_MAP_STALE_CAPABILITY_SLUG')),
      `expected the stale-slug notice, got: ${JSON.stringify(outcome.warns)}`)

    const spine = F.readSpine(runDir)
    check(!JSON.stringify(spine).includes(F.SLUG), 'the persisted spine must not mention the stale slug anywhere')
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'not-applicable', `expected not-applicable, got ${JSON.stringify(capEntry)}`)

    const shardAfter = await readParityShard(mapDir, featureId)
    check(shardAfter.feature_type === 'net-new', 'temp map must be updated with the corrected type')
    check(shardAfter.capability_applicability === 'not-applicable', 'temp map must be updated with the corrected applicability')
    // ADR 0019 additive merge: the stale association is RETAINED (inert), not
    // erased, by a correction that gates it off.
    check(shardAfter.capability_matrix === F.SLUG, 'the stale association is retained per ADR 0019, only made inert')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
