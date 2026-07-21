// Scenario 3 (plan Item 6.3, #3): enhancement with a mapped legacy
// capability -> applicability `required`, lane runs, `used`.
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'enhancement-mapped-required-used'
export const number = 3
export const description = 'enhancement with a mapped legacy capability -> applicability required, lane runs, used'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S03'

  // ADR 0025 §1: enhancement DEFAULTS to required (no explicit
  // capability_applicability stored) -- this is the case the plan's
  // "Applicability defaults" decision row calls out as operationally visible.
  F.writeShard(mapDir, featureId, {
    feature_type: 'enhancement',
    legacy_reference: F.REFERENCE,
    capability_matrix: F.SLUG,
    capability_reference_hash: hashCapabilityReference(F.REFERENCE),
  })
  F.writeLocalArticle(knowledgeDir, { status: 'reviewed' })

  const runDir = F.makeRunDir(base, featureId)
  F.writeSpine(runDir, F.baseSpineConsuming(featureId, F.SLUG))
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  try {
    const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
    check(outcome.ok, `runPhase2_5 threw: ${outcome.error?.stack}`)
    check(!outcome.exited, `should not halt: ${outcome.logs.join('\n')}`)

    const task = F.readTask(runDir)
    check(task.feature_type === 'enhancement', `expected enhancement, got ${task.feature_type}`)
    check(task.capability_applicability === 'required', `expected default required, got ${task.capability_applicability}`)

    const spine = F.readSpine(runDir)
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'used', `expected used, got ${JSON.stringify(capEntry)}`)
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
