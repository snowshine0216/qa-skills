// Scenario 2 (plan Item 6.3, #2): unmapped parity-port + recorded draft +
// fetch manifest -> draft persisted to the temp knowledge dir, temp map
// upserted, `used`, `capability_draft_pending_review` stamped (via the
// CAPABILITY_DRAFT_PENDING_REVIEW log line — see the finalizeSpineContract.mjs
// comment: task/spine-level `evidence_status` stamping is Item 5.5, not yet
// wired at this call site; the log line IS wired and is what this scenario
// asserts).
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { runPhase2_5 } from '../../../scripts/lib/runPhase2_5.mjs'
import { readParityShard } from '../../../scripts/lib/capability/parityMapStore.mjs'
import { hashCapabilityReference, normalizeReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'unmapped-draft-adoption'
export const number = 2
export const description = 'unmapped parity-port + recorded draft + fetch manifest -> draft persisted, map upserted, used, pending-review stamped'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S02'

  // No shard written -- genuinely unmapped. The declaration channel decides.
  const runDir = F.makeRunDir(base, featureId)
  F.writeManifestFixture(runDir, featureId, { attempts: [F.okExportAttempt(), F.tavilyAttempt()] })
  F.writeDraft(runDir, featureId, { status: 'reviewed' })
  F.writeSpine(runDir, F.baseSpineConsuming(featureId, F.SLUG))

  const env = F.buildEnv(mapDir, {
    KNOWLEDGE_DIR: knowledgeDir,
    FQPO_FEATURE_TYPE: `feature_type=parity-port legacy_reference=${F.REFERENCE} capability_applicability=required`,
  })

  try {
    check(await readParityShard(mapDir, featureId) === null, 'sanity: feature should start unmapped')

    const outcome = await F.runCaptured(() => runPhase2_5(featureId, runDir, env))
    check(outcome.ok, `runPhase2_5 threw: ${outcome.error?.stack}`)
    check(!outcome.exited, `should not halt: ${outcome.logs.join('\n')}`)
    check(outcome.logs.some((l) => l.includes(`CAPABILITY_DRAFT_PENDING_REVIEW: ${F.SLUG}`)),
      `expected CAPABILITY_DRAFT_PENDING_REVIEW log, got: ${JSON.stringify(outcome.logs)}`)

    const articlePath = join(knowledgeDir, 'domain', `${F.SLUG}.md`)
    check(existsSync(articlePath), 'draft should be persisted to the temp knowledge dir')
    const onDisk = readFileSync(articlePath, 'utf8')
    check(/^status: draft$/m.test(onDisk), 'persisted article must be forced to status: draft regardless of the draft text claiming reviewed')

    const shard = await readParityShard(mapDir, featureId)
    check(shard?.capability_matrix === F.SLUG, `temp map should be upserted with the slug, got ${JSON.stringify(shard)}`)
    check(shard?.capability_reference_hash === hashCapabilityReference(normalizeReference(F.REFERENCE)), 'reference hash should match')

    const spine = F.readSpine(runDir)
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'used', `expected used, got ${JSON.stringify(capEntry)}`)

    // Item 5.5: the pending-review marker is stamped on task.json AND the
    // spine top level, and every capability-consumed row carries evidence_status.
    const task = F.readTask(runDir)
    check(task.capability_draft_pending_review?.slug === F.SLUG, `task marker should be stamped, got: ${JSON.stringify(task.capability_draft_pending_review)}`)
    check(spine.capability_draft_pending_review?.slug === F.SLUG, 'spine top-level marker should be stamped')
    check(capEntry?.evidence_status === 'draft-pending-review', 'accounting entry should carry evidence_status')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
