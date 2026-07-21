// Scenario 16 (plan Item 6.3, #16): required enhancement + mapped article +
// resolver output with no valid capability token ->
// CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED, no fresh spine persisted.
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'enhancement-no-valid-token-fresh'
export const number = 16
export const description = 'required enhancement + mapped article + resolver output with no valid capability token -> CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED, no fresh spine persisted'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S16'

  F.writeShard(mapDir, featureId, {
    feature_type: 'enhancement',
    legacy_reference: F.REFERENCE,
    capability_applicability: 'required',
    capability_matrix: F.SLUG,
    capability_reference_hash: hashCapabilityReference(F.REFERENCE),
  })
  F.writeLocalArticle(knowledgeDir, { status: 'reviewed' })

  const runDir = F.makeRunDir(base, featureId)
  // The "resolver output" cites NOTHING from the article -- a mechanically
  // complete spine (all axes disposed) but zero capability tokens anywhere.
  const candidate = F.baseSpineNotApplicable(featureId)
  F.writeSpine(runDir, candidate)

  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  try {
    const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
    check(!outcome.ok, 'a required enhancement with zero consumed pairs must not finalize')
    check(!outcome.exited, 'this is a thrown error, not a halt')
    check(/CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/.test(outcome.error?.message || ''),
      `expected CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED, got: ${outcome.error?.message}`)
    check(/"empty"/.test(outcome.error?.message || ''), 'the article resolved but nothing consumed it (outcome "empty", distinct from "unreachable")')

    check(JSON.stringify(F.readSpine(runDir)) === JSON.stringify(candidate), 'no fresh spine may be persisted -- coverage_spine.json stays exactly the pre-seeded candidate')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
