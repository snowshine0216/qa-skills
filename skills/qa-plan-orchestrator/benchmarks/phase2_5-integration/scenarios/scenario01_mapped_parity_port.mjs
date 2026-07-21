// Scenario 1 (plan Item 6.3, #1): mapped parity-port -> article injected,
// consumed pairs validated, `used`.
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { resolveDecisionContext } from '../../../scripts/lib/featureRouting/decisionContext.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'mapped-parity-port-used'
export const number = 1
export const description = 'mapped parity-port -> article injected, consumed pairs validated, used'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S01'

  F.writeShard(mapDir, featureId, {
    feature_type: 'parity-port',
    legacy_reference: F.REFERENCE,
    capability_applicability: 'required',
    capability_matrix: F.SLUG,
    capability_reference_hash: hashCapabilityReference(F.REFERENCE),
  })
  const articlePath = F.writeLocalArticle(knowledgeDir, { status: 'reviewed' })

  const runDir = F.makeRunDir(base, featureId)
  F.writeSpine(runDir, F.baseSpineConsuming(featureId, F.SLUG))

  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  try {
    // Decision -> article: independently prove the chain BEFORE finalization,
    // so a failure here (vs. inside runPhase2_5) is diagnosable on its own.
    const dc = await resolveDecisionContext({ featureId, task: {}, env, allowTaskSelfHeal: false })
    check(dc.ok, `decision should resolve: ${JSON.stringify(dc)}`)
    check(dc.decision?.feature_type === 'parity-port', `expected parity-port, got ${dc.decision?.feature_type}`)
    check(dc.decision?.capability_applicability === 'required', 'expected capability_applicability=required')
    check(JSON.stringify(dc.capabilityMatrixPaths) === JSON.stringify([articlePath]), `article should be injected: ${JSON.stringify(dc.capabilityMatrixPaths)}`)

    const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
    check(outcome.ok, `runPhase2_5 threw: ${outcome.error?.stack}`)
    check(!outcome.exited, `should not halt: ${outcome.logs.join('\n')}`)

    // article -> spine -> source_accounting
    const spine = F.readSpine(runDir)
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'used', `expected used, got ${JSON.stringify(capEntry)}`)
    check(Array.isArray(capEntry?.consumed) && capEntry.consumed.length > 0, 'expected >=1 consumed pair')
    check(capEntry?.consumed?.[0]?.stanzaId === F.STANZA_ID, `expected consumed stanzaId ${F.STANZA_ID}`)

    const task = F.readTask(runDir)
    check(task.feature_type === 'parity-port', 'task.feature_type should be persisted')
    check(task.capability_applicability === 'required', 'task.capability_applicability should be persisted')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
