// Scenario 5 (plan Item 6.3, #5): net-new -> not-applicable.
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'net-new-not-applicable'
export const number = 5
export const description = 'net-new -> not-applicable'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S05'

  const runDir = F.makeRunDir(base, featureId)
  F.writeSpine(runDir, F.baseSpineNotApplicable(featureId))
  const env = F.buildEnv(mapDir, { FQPO_FEATURE_TYPE: 'net-new' })

  try {
    const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
    check(outcome.ok, `runPhase2_5 threw: ${outcome.error?.stack}`)
    check(!outcome.exited, `should not halt: ${outcome.logs.join('\n')}`)

    const task = F.readTask(runDir)
    check(task.feature_type === 'net-new', `expected net-new, got ${task.feature_type}`)
    check(task.capability_applicability === 'not-applicable', `expected default not-applicable, got ${task.capability_applicability}`)

    const spine = F.readSpine(runDir)
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'not-applicable', `expected not-applicable, got ${JSON.stringify(capEntry)}`)
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
