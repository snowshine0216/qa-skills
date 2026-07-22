// Scenario 11 (plan Item 6.3, #11): not-applicable refine -> no capability
// input/accounting use.
import { runRefine } from '../../../scripts/lib/refine.mjs'
import { buildRefineSpineResolvePrompt } from '../../../scripts/lib/refine/spineRefreshPrompt.mjs'
import { resolveDecisionContext } from '../../../scripts/lib/featureRouting/decisionContext.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'refine-not-applicable'
export const number = 11
export const description = 'not-applicable refine -> no capability input/accounting use'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S11'

  F.writeShard(mapDir, featureId, { feature_type: 'net-new' }) // default applicability -> not-applicable

  const priorSpine = F.withV2Stamp(F.baseSpineNotApplicable(featureId))
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: false })
  F.writeRefineSpineResolution(runDir, F.baseSpineNotApplicable(featureId))
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)

  const env = F.buildEnv(mapDir)

  try {
    const dc = await resolveDecisionContext({ featureId, task: {}, env, allowTaskSelfHeal: false })
    check(dc.ok && dc.decision.capability_applicability === 'not-applicable', `expected not-applicable: ${JSON.stringify(dc.decision)}`)
    const prompt = buildRefineSpineResolvePrompt({
      featureId, runDir, decision: dc.decision, capabilityMatrixPaths: dc.capabilityMatrixPaths,
      capabilitySlug: dc.capabilitySlug, resolutionPath: `${runDir}/refine_spine_resolution.json`,
    })
    check(!prompt.includes('Capability-matrix article'), 'not-applicable refine prompt must carry no capability input line')

    const outcome = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
    check(outcome.ok && !outcome.exited, `runRefine failed: ${outcome.error?.stack}`)
    check(outcome.logs.some((l) => /REFINE_APPLIED/.test(l)), `expected REFINE_APPLIED, got: ${JSON.stringify(outcome.logs)}`)

    const spine = F.readSpine(runDir)
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'not-applicable', `expected not-applicable, got ${JSON.stringify(capEntry)}`)
    check(!capEntry?.consumed || capEntry.consumed.length === 0, 'nothing should be consumed')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
