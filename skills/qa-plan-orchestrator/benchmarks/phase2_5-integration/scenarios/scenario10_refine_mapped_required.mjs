// Scenario 10 (plan Item 6.3, #10): mapped required refine -> projection +
// token contract injected, contextual pairs credited.
import { runRefine } from '../../../scripts/lib/refine.mjs'
import { buildRefineSpineResolvePrompt } from '../../../scripts/lib/refine/spineRefreshPrompt.mjs'
import { resolveDecisionContext } from '../../../scripts/lib/featureRouting/decisionContext.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'refine-mapped-required'
export const number = 10
export const description = 'mapped required refine -> projection + token contract injected, contextual pairs credited'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S10'

  F.writeShard(mapDir, featureId, {
    feature_type: 'parity-port',
    legacy_reference: F.REFERENCE,
    capability_applicability: 'required',
    capability_matrix: F.SLUG,
    capability_reference_hash: hashCapabilityReference(F.REFERENCE),
  })
  F.writeLocalArticle(knowledgeDir, { status: 'reviewed' })

  const priorSpine = F.withV2Stamp(F.baseSpineNotApplicable(featureId)) // stale -- no capability dim yet
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: false })
  F.writeRefineSpineResolution(runDir, F.baseSpineConsuming(featureId, F.SLUG))
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)

  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  try {
    // Prompt-construction chain proof: the projection + citation-token
    // contract line are injected before any dispatch would occur.
    const dc = await resolveDecisionContext({ featureId, task: {}, env, allowTaskSelfHeal: false })
    check(dc.ok, `decision should resolve: ${JSON.stringify(dc)}`)
    const prompt = buildRefineSpineResolvePrompt({
      featureId, runDir, decision: dc.decision, capabilityMatrixPaths: dc.capabilityMatrixPaths,
      capabilitySlug: dc.capabilitySlug, resolutionPath: `${runDir}/refine_spine_resolution.json`,
    })
    check(prompt.includes(F.SLUG), 'prompt must name the slug')
    check(/capability:.*#<stanza-id>/.test(prompt), 'prompt must state the citation token contract')
    check(prompt.includes('Capability-matrix article'), 'prompt must inject the article as an input')

    const outcome = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
    check(outcome.ok && !outcome.exited, `runRefine failed: ${outcome.error?.stack}`)
    check(outcome.logs.some((l) => /REFINE_APPLIED/.test(l)), `expected REFINE_APPLIED, got: ${JSON.stringify(outcome.logs)}`)

    const spine = F.readSpine(runDir)
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'used', `expected used, got ${JSON.stringify(capEntry)}`)
    check(Array.isArray(capEntry?.consumed) && capEntry.consumed.length > 0, 'expected >=1 contextually consumed pair')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
