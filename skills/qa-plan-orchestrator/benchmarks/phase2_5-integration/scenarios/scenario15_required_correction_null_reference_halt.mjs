// Scenario 15 (plan Item 6.3, #15): `required` correction with retained
// slug/hash(A) but null new reference -> completeness halt before shard
// mutation or fetch.
import { existsSync } from 'node:fs'
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { readParityShard } from '../../../scripts/lib/capability/parityMapStore.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'required-correction-null-reference-halt'
export const number = 15
export const description = 'required correction with retained slug/hash(A) but null new reference -> completeness halt before shard mutation or fetch'

const REFERENCE_A = 'Legacy Developer Sort Dialog A'
const SLUG_A = 'capability-matrix-legacy-a-fixture'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S15'

  F.writeShard(mapDir, featureId, {
    feature_type: 'parity-port',
    legacy_reference: REFERENCE_A,
    capability_applicability: 'required',
    capability_matrix: SLUG_A,
    capability_reference_hash: hashCapabilityReference(REFERENCE_A),
  })

  const runDir = F.makeRunDir(base, featureId)
  F.writeSpine(runDir, F.baseSpineNotApplicable(featureId))

  // A correction that carries required + explicitly NO reference -- the
  // retained slug/hash(A) is stale (bound to A, not to "no reference"), so
  // it can never substitute.
  const env = F.buildEnv(mapDir, { FQPO_FEATURE_TYPE: 'feature_type=parity-port capability_applicability=required' })

  try {
    const before = await readParityShard(mapDir, featureId)

    const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
    check(outcome.ok, `unexpected throw: ${outcome.error?.stack}`)
    check(outcome.exited && outcome.exitCode === 5, `expected exit 5, got exited=${outcome.exited} code=${outcome.exitCode}`)
    check(outcome.logs.some((l) => l.includes('DECISION_REQUIRED_WITHOUT_REFERENCE')), `expected the completeness diagnostic, got: ${JSON.stringify(outcome.logs)}`)

    const after = await readParityShard(mapDir, featureId)
    check(JSON.stringify(before) === JSON.stringify(after), 'the shard must be byte-unchanged -- the halt happens before any persist')

    const manifestPath = `${runDir}/context/capability_fetch_manifest_${featureId}.json`
    check(!existsSync(manifestPath), 'no fetch must ever have been attempted before the completeness halt')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
