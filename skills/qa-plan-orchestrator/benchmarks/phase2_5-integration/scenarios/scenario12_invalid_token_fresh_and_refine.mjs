// Scenario 12 (plan Item 6.3, #12): invalid capability token or
// operator-added platform provenance -> fresh hard-fails and refine retains
// prior spine. Two halves: fresh (dimension id-mismatch token) and refine
// (operator-added platform_matrix provenance citing an unknown stanza).
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { runRefine } from '../../../scripts/lib/refine.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'invalid-capability-token-fresh-and-refine'
export const number = 12
export const description = 'invalid capability token / operator-added platform provenance -> fresh hard-fails and refine retains prior spine'

function seedMap(mapDir, featureId) {
  F.writeShard(mapDir, featureId, {
    feature_type: 'parity-port',
    legacy_reference: F.REFERENCE,
    capability_applicability: 'required',
    capability_matrix: F.SLUG,
    capability_reference_hash: hashCapabilityReference(F.REFERENCE),
  })
}

async function freshHalf(check) {
  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S12F'
  seedMap(mapDir, featureId)
  F.writeLocalArticle(knowledgeDir, { status: 'reviewed' })
  const runDir = F.makeRunDir(base, featureId)
  const candidate = F.baseSpineInvalidToken(featureId, F.SLUG) // id-mismatch: token cites a real stanza on the WRONG dimension
  F.writeSpine(runDir, candidate)
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
  check(!outcome.ok, 'fresh authoring must hard-fail on an invalid capability token')
  check(/CAPABILITY_PROVENANCE_INVALID/.test(outcome.error?.message || ''),
    `expected CAPABILITY_PROVENANCE_INVALID, got: ${outcome.error?.message}`)
  check(/id-mismatch/.test(outcome.error?.message || ''), 'expected the specific id-mismatch reason')
  check(JSON.stringify(F.readSpine(runDir)) === JSON.stringify(candidate), 'coverage_spine.json must be byte-unchanged')
}

async function refineHalf(check) {
  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S12R'
  seedMap(mapDir, featureId)
  F.writeLocalArticle(knowledgeDir, { status: 'reviewed' })
  const priorSpine = F.withV2Stamp(F.baseSpineConsuming(featureId, F.SLUG)) // a GOOD, already-consuming spine
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: false })
  // The resolver's fresh output carries an operator-added platform_matrix
  // provenance token citing an UNKNOWN stanza.
  F.writeRefineSpineResolution(runDir, {
    feature_key: featureId,
    dimensions: [],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd', provenance: `capability:${F.SLUG}#unknown-stanza` }],
    taxonomy_dispositions: F.AXIS_DISPOSITIONS,
  })
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  const outcome = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
  check(outcome.ok && !outcome.exited, `refine must not crash or halt -- it degrades: ${outcome.error?.stack}`)
  check(outcome.warns.some((w) => w.includes('spine re-resolution rejected') && w.includes('unknown-stanza')),
    `expected a rejected-re-resolution warning, got: ${JSON.stringify(outcome.warns)}`)
  check(JSON.stringify(F.readSpine(runDir)) === JSON.stringify(priorSpine), 'refine must retain the prior (GOOD, consuming) spine byte-for-byte')
}

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }
  try {
    await freshHalf(check)
    await refineHalf(check)
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }
  return { id, number, description, pass: failures.length === 0, failures }
}
