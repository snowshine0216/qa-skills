// Scenario 9 (plan Item 6.3, #9): finalized refine with no complete decision
// -> no dispatch, prior spine byte-identical, exit 5.
import { readdirSync, existsSync } from 'node:fs'
import { runRefine } from '../../../scripts/lib/refine.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'refine-no-complete-decision-exit5'
export const number = 9
export const description = 'finalized refine with no complete decision -> no dispatch, prior spine byte-identical, exit 5'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir() // deliberately empty -- no shard for this feature
  const base = F.freshRunBase()
  const featureId = 'BCIN-S09'

  const priorSpine = F.withV2Stamp(F.baseSpineNotApplicable(featureId))
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: false })

  const env = F.buildEnv(mapDir) // no FQPO_FEATURE_TYPE declared -- genuinely undecided
  try {
    const outcome = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
    check(outcome.ok, `unexpected throw: ${outcome.error?.stack}`)
    check(outcome.exited && outcome.exitCode === 5, `expected exit 5, got exited=${outcome.exited} code=${outcome.exitCode}`)
    check(outcome.logs.some((l) => /HALT_ROUTING_UNCONFIRMED/.test(l)), 'expected the decision halt text')
    check(!outcome.logs.some((l) => /REFINE_NOOP/.test(l)), 'must not report REFINE_NOOP')
    check(!outcome.logs.some((l) => /REFINE_APPLIED/.test(l)), 'must not apply a refine round')

    check(JSON.stringify(F.readSpine(runDir)) === JSON.stringify(priorSpine), 'prior spine must be byte-identical after the halt')

    // No dispatch: neither the spine-resolver leg nor the diff-agent leg ever
    // ran, so their scratch artifacts must not exist.
    check(!existsSync(`${runDir}/refine_spine_resolution.json`), 'spine-resolver leg must never have dispatched')
    check(!existsSync(`${runDir}/refine_dispositions.json`), 'diff-agent leg must never have dispatched')
    const orchManifests = readdirSync(runDir).filter((f) => /^\.orch-.*manifest\.json$/.test(f))
    check(orchManifests.length === 0, `no orchestrator dispatch manifest should exist, found: ${JSON.stringify(orchManifests)}`)
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
