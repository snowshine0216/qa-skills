// Scenario 19 (plan Item 6.3, #19) -- THE ONE-LIFECYCLE PIN (delta 3): the
// restored historical `status:draft` article -> pending-review marker and
// all notices, never silently reviewed, and BYTE-IDENTICAL treatment to a
// remote-built draft.
//
// Reads the REAL committed knowledge/domain/capability-matrix-advanced-sort.md
// as a READ-ONLY fixture (per the dispatching agent's instruction) -- copied
// into a temp knowledge dir rather than pointing KNOWLEDGE_DIR at the real
// tree, keeping the "never touch the real knowledge/ tree" invariant uniform
// across all 19 scenarios. The real committed file's bytes are hashed before
// and after and asserted unchanged.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runRefine } from '../../../scripts/lib/refine.mjs'
import { buildCapabilityPendingReviewNoticeText } from '../../../scripts/lib/capability/capabilityPendingReviewNotice.mjs'
import { hashCapabilityReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'historical-draft-article-one-lifecycle'
export const number = 19
export const description = 'the restored historical status:draft article -> pending-review marker and notices, never silently reviewed, byte-identical treatment to a remote-built draft'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const REAL_ARTICLE_PATH = join(REPO_ROOT, 'knowledge', 'domain', 'capability-matrix-advanced-sort.md')
const REAL_SLUG = 'capability-matrix-advanced-sort'
const REAL_REFERENCE = 'Developer / Workstation Report Editor > Data > Sorting (old Web parity)'

function extractNoticeLine(plan) {
  return plan.split('\n').find((l) => /Capability article \S+ is an UNREVIEWED draft/.test(l))
}

function genericize(line, slug, featureId) {
  return String(line || '').replace(new RegExp(slug, 'g'), '<SLUG>').replace(new RegExp(featureId, 'g'), '<FEATURE>')
}

async function localHalf(check, originalBytes) {
  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S19A'

  F.writeShard(mapDir, featureId, {
    feature_type: 'parity-port',
    legacy_reference: REAL_REFERENCE,
    capability_applicability: 'required',
    capability_matrix: REAL_SLUG,
    capability_reference_hash: hashCapabilityReference(REAL_REFERENCE),
  })
  mkdirSync(join(knowledgeDir, 'domain'), { recursive: true })
  writeFileSync(join(knowledgeDir, 'domain', `${REAL_SLUG}.md`), originalBytes) // READ-ONLY copy, never the real path

  const priorSpine = F.withV2Stamp({
    feature_key: featureId,
    dimensions: [{ id: 'object-type', values: ['derived metric'], source: `capability:${REAL_SLUG}#object-type`, status: 'confirmed' }],
    platform_matrix: F.PLATFORM_MATRIX,
    taxonomy_dispositions: F.AXIS_DISPOSITIONS,
  })
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: false })
  F.writeRefineSpineResolution(runDir, priorSpine)
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)
  const env = F.buildEnv(mapDir, { KNOWLEDGE_DIR: knowledgeDir })

  const outcome = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
  check(outcome.ok && !outcome.exited, `local (real article) refine failed: ${outcome.error?.stack}`)
  check(outcome.logs.some((l) => l.includes(`CAPABILITY_DRAFT_PENDING_REVIEW: ${REAL_SLUG}`)), 'expected the pending-review log')

  const plan = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
  check(plan.includes(buildCapabilityPendingReviewNoticeText({ slug: REAL_SLUG }, featureId)),
    'the committed plan must carry the deterministic pending-review notice -- never silently reviewed')

  const task = F.readTask(runDir)
  check(task.capability_draft_pending_review?.slug === REAL_SLUG, `task marker must be stamped, got: ${JSON.stringify(task.capability_draft_pending_review)}`)

  const spine = F.readSpine(runDir)
  check(spine.capability_draft_pending_review?.slug === REAL_SLUG, 'spine top-level marker must be stamped')
  check(spine.dimensions[0]?.evidence_status === 'draft-pending-review', 'the consumed dimension row must carry evidence_status')
  const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
  check(capEntry?.outcome === 'used', `full chain must still credit consumption, got: ${JSON.stringify(capEntry)}`)
  check(capEntry?.evidence_status === 'draft-pending-review', 'the accounting entry must carry evidence_status too')

  return { plan, featureId, slug: REAL_SLUG }
}

async function remoteHalf(check) {
  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S19B'

  const priorSpine = F.withV2Stamp(F.baseSpineNotApplicable(featureId))
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: false })
  F.writeManifestFixture(runDir, featureId, { attempts: [F.okExportAttempt(), F.tavilyAttempt()] })
  F.writeDraft(runDir, featureId, { status: 'reviewed' }) // resolver's own claim is IGNORED -- forced to draft anyway
  F.writeRefineSpineResolution(runDir, F.baseSpineConsuming(featureId, F.SLUG))
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)
  const env = F.buildEnv(mapDir, {
    KNOWLEDGE_DIR: knowledgeDir,
    FQPO_FEATURE_TYPE: `feature_type=parity-port legacy_reference=${F.REFERENCE} capability_applicability=required`,
  })

  const outcome = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
  check(outcome.ok && !outcome.exited, `remote (freshly built draft) refine failed: ${outcome.error?.stack}`)
  check(outcome.logs.some((l) => l.includes(`CAPABILITY_DRAFT_PENDING_REVIEW: ${F.SLUG}`)), 'expected the pending-review log')

  const plan = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
  check(plan.includes(buildCapabilityPendingReviewNoticeText({ slug: F.SLUG }, featureId)), 'the committed plan must carry the notice')

  const task = F.readTask(runDir)
  check(task.capability_draft_pending_review?.slug === F.SLUG, 'task marker must be stamped for the remote-built draft too')

  return { plan, featureId, slug: F.SLUG }
}

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  try {
    const originalBytes = readFileSync(REAL_ARTICLE_PATH)

    const local = await localHalf(check, originalBytes)
    const remote = await remoteHalf(check)

    // ADR 0025 §5 / delta 3 -- the one-lifecycle pin: a restored historical
    // local draft and a freshly remote-built draft render the IDENTICAL
    // notice modulo slug/feature id.
    const localLine = genericize(extractNoticeLine(local.plan), local.slug, local.featureId)
    const remoteLine = genericize(extractNoticeLine(remote.plan), remote.slug, remote.featureId)
    check(Boolean(localLine) && Boolean(remoteLine), 'both plans must carry a notice line to compare')
    check(localLine === remoteLine, `notices must be byte-identical modulo slug/feature:\n  local:  ${localLine}\n  remote: ${remoteLine}`)

    // The one legitimate reader of the committed article: prove it is
    // genuinely untouched, not merely "we never opened a write handle."
    const afterBytes = readFileSync(REAL_ARTICLE_PATH)
    check(Buffer.compare(originalBytes, afterBytes) === 0, 'the REAL committed article must be byte-unchanged by this benchmark run')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
