// Scenario 8 (plan Item 6.3, #8): draft present but fetch-manifest missing/
// failing validation -> nothing persisted, `unreachable` with
// validation-error reasons and required fresh finalization fails.
//
// "Failing validation" is exercised as: the manifest IS present, but its only
// grounding-eligible-looking attempt is Tavily (discovery-only -- can NEVER
// ground a claim per ADR 0025 §4/revision 27), and the draft cites it anyway
// -- validateCapabilityDraft rejects every stanza source + evidence-binding
// row, so persistCapabilityDraft is never reached.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { readParityShard } from '../../../scripts/lib/capability/parityMapStore.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'draft-manifest-validation-fail'
export const number = 8
export const description = 'draft present but fetch-manifest fails validation -> nothing persisted, unreachable with validation-error reasons, required fresh finalization fails'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S08'

  const runDir = F.makeRunDir(base, featureId)
  F.writeManifestFixture(runDir, featureId, { attempts: [F.tavilyAttempt()] }) // discovery-only, never groundable
  F.writeDraft(runDir, featureId, { status: 'reviewed', sourceToken: 'receipt:att-3#att-3' }) // cites the ungroundable attempt
  F.writeSpine(runDir, F.baseSpineNotApplicable(featureId)) // nothing to consume even if it had resolved

  const env = F.buildEnv(mapDir, {
    KNOWLEDGE_DIR: knowledgeDir,
    FQPO_FEATURE_TYPE: `feature_type=parity-port legacy_reference=${F.REFERENCE} capability_applicability=required`,
  })

  try {
    const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
    check(!outcome.ok, 'required fresh finalization must fail')
    check(!outcome.exited, 'this is a thrown error, not a halt')
    check(/CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED/.test(outcome.error?.message || ''),
      `expected CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED, got: ${outcome.error?.message}`)
    check(outcome.warns.some((w) => w.includes('CAPABILITY_DRAFT_INVALID') && w.includes('not a groundable receipt')),
      `expected validation-error reasons on the warn channel, got: ${JSON.stringify(outcome.warns)}`)

    check(!existsSync(join(knowledgeDir, 'domain', `${F.SLUG}.md`)), 'nothing should be persisted to the knowledge dir')
    const shard = await readParityShard(mapDir, featureId)
    check(shard?.capability_matrix === undefined, `map must not gain an association, got: ${JSON.stringify(shard)}`)
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
