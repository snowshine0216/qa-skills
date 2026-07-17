// Scenario 17 (plan Item 6.3, #17): unchanged-context undecided direct
// refine -> exit 5 rather than REFINE_NOOP. Proves revision 25's ordering:
// decision resolution happens BEFORE the evidence-hash no-op check, so an
// undecided legacy plan can never silently no-op forever without ever being
// asked -- even when the evidence manifest is built to exactly match the
// current context/spine content (which WOULD otherwise be a genuine no-op).
import { runRefine } from '../../../scripts/lib/refine.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'refine-unchanged-undecided-exit5'
export const number = 17
export const description = 'unchanged-context undecided direct refine -> exit 5 rather than REFINE_NOOP'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir() // empty -- genuinely undecided
  const base = F.freshRunBase()
  const featureId = 'BCIN-S17'

  const priorSpine = F.withV2Stamp(F.baseSpineNotApplicable(featureId))
  // withEvidenceManifest:true builds a manifest whose hashes match the
  // CURRENT context/coverage_spine.json content exactly -- an evidence-only
  // check would call this REFINE_NOOP.
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: true })

  const env = F.buildEnv(mapDir)

  try {
    const outcome = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
    check(outcome.ok, `unexpected throw: ${outcome.error?.stack}`)
    check(outcome.exited && outcome.exitCode === 5, `expected exit 5, got exited=${outcome.exited} code=${outcome.exitCode}`)
    check(!outcome.logs.some((l) => /REFINE_NOOP/.test(l)), 'must NOT report REFINE_NOOP even though evidence is unchanged')
    check(outcome.logs.some((l) => /HALT_ROUTING_UNCONFIRMED/.test(l)), 'expected the decision halt')

    check(JSON.stringify(F.readSpine(runDir)) === JSON.stringify(priorSpine), 'prior spine must be byte-identical')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
