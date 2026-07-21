// Scenario 4 (plan Item 6.3, #4): enhancement with stored
// capability_applicability: not-applicable (explicit disproof) -> lane gated
// off, `not-applicable` accounting -- even though a fully valid mapped
// article/association still sits on the shard (ADR 0019 additive-merge
// retention). Proves the gate keys on the DECIDED applicability, not on the
// mere presence of a capability_matrix slug.
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { resolveDecisionContext } from '../../../scripts/lib/featureRouting/decisionContext.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'enhancement-explicit-not-applicable'
export const number = 4
export const description = 'enhancement with stored capability_applicability=not-applicable -> lane gated off, not-applicable accounting'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S04'

  F.writeShard(mapDir, featureId, {
    feature_type: 'enhancement',
    legacy_reference: F.REFERENCE,
    capability_applicability: 'not-applicable', // explicit disproof, overrides the enhancement default
    capability_matrix: F.SLUG,
    capability_reference_hash: hashCapabilityReference(F.REFERENCE),
  })
  const articlePath = F.writeLocalArticle(knowledgeDir, { status: 'reviewed' }) // present but must never be consulted

  const runDir = F.makeRunDir(base, featureId)
  F.writeSpine(runDir, F.baseSpineNotApplicable(featureId))
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  try {
    const dc = await resolveDecisionContext({ featureId, task: {}, env, allowTaskSelfHeal: false })
    check(dc.ok, `decision should resolve: ${JSON.stringify(dc)}`)
    check(dc.decision.capability_applicability === 'not-applicable', 'explicit disproof should be honored')
    check(dc.capabilityMatrixPaths.length === 0, `article must be gated off despite existing at ${articlePath}: ${JSON.stringify(dc.capabilityMatrixPaths)}`)

    const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
    check(outcome.ok, `runPhase2_5 threw: ${outcome.error?.stack}`)
    check(!outcome.exited, `should not halt: ${outcome.logs.join('\n')}`)
    check(outcome.warns.some((w) => w.includes('PARITY_MAP_STALE_CAPABILITY_SLUG')),
      `expected a stale-slug notice, got: ${JSON.stringify(outcome.warns)}`)

    const spine = F.readSpine(runDir)
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'not-applicable', `expected not-applicable, got ${JSON.stringify(capEntry)}`)
    check(!capEntry?.consumed || capEntry.consumed.length === 0, 'nothing should be consumed')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
