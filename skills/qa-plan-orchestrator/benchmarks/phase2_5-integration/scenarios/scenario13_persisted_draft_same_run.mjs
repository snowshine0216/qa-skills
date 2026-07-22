// Scenario 13 (plan Item 6.3, #13): persisted draft returns fresh shard
// entry and resolves in the same run. Distinct from scenario 2 (which uses a
// declaration-driven fresh decision on a genuinely unmapped feature) --
// scenario 13 starts from an ALREADY-DECIDED map entry (as if a prior run
// declared the decision but never got as far as capability research) with NO
// capability_matrix association yet, and asserts the association +
// consumption happen within a single runPhase2_5 call (never a stale
// pre-write mapEntry snapshot -- ensureCapabilityEvidence's own documented
// contract).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { readParityShard } from '../../../scripts/lib/capability/parityMapStore.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'persisted-draft-resolves-same-run'
export const number = 13
export const description = 'persisted draft returns fresh shard entry and resolves in the same run'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S13'

  // Already-decided, but not yet capability-associated.
  F.writeShard(mapDir, featureId, { feature_type: 'parity-port', legacy_reference: F.REFERENCE, capability_applicability: 'required' })

  const runDir = F.makeRunDir(base, featureId)
  F.writeManifestFixture(runDir, featureId, { attempts: [F.okExportAttempt(), F.tavilyAttempt()] })
  F.writeDraft(runDir, featureId, { status: 'reviewed' })
  F.writeSpine(runDir, F.baseSpineConsuming(featureId, F.SLUG))

  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir }) // no declaration -- self-decides from disk

  try {
    const before = await readParityShard(mapDir, featureId)
    check(before.capability_matrix === undefined, 'sanity: no association should exist before this run')

    const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
    check(outcome.ok && !outcome.exited, `runPhase2_5 failed: ${outcome.error?.stack}`)
    check(outcome.logs.some((l) => l.includes(`CAPABILITY_DRAFT_PENDING_REVIEW: ${F.SLUG}`)), 'expected the pending-review log')

    // article -> spine -> source_accounting, all within THIS call.
    const spine = F.readSpine(runDir)
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'used', `expected used within the same run, got ${JSON.stringify(capEntry)}`)
    check(Array.isArray(capEntry?.consumed) && capEntry.consumed.length > 0, 'expected a consumed pair in the same run')
    check(capEntry.evidence && !capEntry.evidence.includes('parity-map'), 'evidence should point at the freshly persisted article, not the map fallback path')

    const articlePath = join(knowledgeDir, 'domain', `${F.SLUG}.md`)
    check(readFileSync(articlePath, 'utf8').length > 0, 'the article must actually exist on disk by the time the spine cites it')

    const after = await readParityShard(mapDir, featureId)
    check(after.capability_matrix === F.SLUG, `map must gain the fresh association, got: ${JSON.stringify(after)}`)

    // Item 5.5: the same-run resolution also stamps the pending-review marker.
    const task = F.readTask(runDir)
    check(task.capability_draft_pending_review?.slug === F.SLUG, `task marker should be stamped in the same run, got: ${JSON.stringify(task.capability_draft_pending_review)}`)
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
