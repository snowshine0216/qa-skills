// Scenario 14 (plan Item 6.3, #14): required parity reference A->B
// correction with retained slug/hash(A) -> old article absent from
// prompt/accounting, mismatch notice emitted, new research associates
// slug/hash(B). Refine leg.
import { runRefine } from '../../../scripts/lib/refine.mjs'
import { resolveDecisionContext } from '../../../scripts/lib/featureRouting/decisionContext.mjs'
import { readParityShard } from '../../../scripts/lib/capability/parityMapStore.mjs'
import { hashCapabilityReference, normalizeReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'refine-reference-correction-a-to-b'
export const number = 14
export const description = 'required parity reference A->B correction with retained slug/hash(A) -> old article absent from prompt/accounting, mismatch notice, new research associates slug/hash(B)'

const REFERENCE_A = 'Legacy Developer Sort Dialog A'
const SLUG_A = 'capability-matrix-legacy-a-fixture'

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S14'

  F.writeShard(mapDir, featureId, {
    feature_type: 'parity-port',
    legacy_reference: REFERENCE_A,
    capability_applicability: 'required',
    capability_matrix: SLUG_A,
    capability_reference_hash: hashCapabilityReference(REFERENCE_A),
  })
  F.writeLocalArticle(knowledgeDir, { slug: SLUG_A, status: 'reviewed' })

  const priorSpine = F.withV2Stamp({
    feature_key: featureId,
    dimensions: [{ id: F.STANZA_ID, values: ['Top'], source: `capability:${SLUG_A}#${F.STANZA_ID}`, status: 'confirmed' }],
    platform_matrix: F.PLATFORM_MATRIX,
    taxonomy_dispositions: F.AXIS_DISPOSITIONS,
  })
  const runDir = F.seedRefineRunDir(base, featureId, { priorSpine, withEvidenceManifest: false })
  // "New research" for B already ran (pre-seeded manifest+draft — never a live fetch).
  F.writeManifestFixture(runDir, featureId, { attempts: [F.okExportAttempt(), F.tavilyAttempt()], reference: F.REFERENCE })
  F.writeDraft(runDir, featureId, { status: 'reviewed' })
  F.writeRefineSpineResolution(runDir, F.baseSpineConsuming(featureId, F.SLUG))
  F.writeRefineDispositions(runDir, F.NO_CHANGE_DISPOSITIONS)

  const env = F.buildEnv(mapDir, {
    KNOWLEDGE_DIR: knowledgeDir,
    FQPO_FEATURE_TYPE: `feature_type=parity-port legacy_reference=${F.REFERENCE} capability_applicability=required`,
  })

  try {
    // Independent proof: the correction makes A's association inert BEFORE
    // any draft-adoption runs (the exact decisionContext the resolver prompt
    // would be built from).
    const preAdoptionDc = await resolveDecisionContext({ featureId, task: {}, env, allowTaskSelfHeal: false })
    check(preAdoptionDc.ok, `decision should resolve: ${JSON.stringify(preAdoptionDc)}`)
    check(preAdoptionDc.capabilityMatrixPaths.length === 0, `A's article must be inert: ${JSON.stringify(preAdoptionDc.capabilityMatrixPaths)}`)

    const outcome = await F.withProcessEnv(env, () => F.runCaptured(() => runRefine(featureId, runDir)))
    check(outcome.ok && !outcome.exited, `runRefine failed: ${outcome.error?.stack}`)
    check(outcome.warns.some((w) => w.includes('PARITY_MAP_CAPABILITY_REFERENCE_MISMATCH') && w.includes(SLUG_A)),
      `expected the mismatch notice naming the OLD slug, got: ${JSON.stringify(outcome.warns)}`)

    const spine = F.readSpine(runDir)
    const spineText = JSON.stringify(spine)
    check(!spineText.includes(SLUG_A), 'the OLD (A) article must be absent from the persisted spine/accounting')
    const capEntry = (spine.source_accounting || []).find((e) => e.source === 'capability_matrix')
    check(capEntry?.outcome === 'used', `expected used against the NEW (B) article, got ${JSON.stringify(capEntry)}`)
    check(capEntry?.evidence && !capEntry.evidence.includes(SLUG_A), 'evidence must point at the new article, not the old one')

    const after = await readParityShard(mapDir, featureId)
    check(after.capability_matrix === F.SLUG, `map must associate the NEW slug (B), got: ${JSON.stringify(after)}`)
    check(after.capability_reference_hash === hashCapabilityReference(normalizeReference(F.REFERENCE)), 'map must bind hash(B)')
    check(after.legacy_reference === F.REFERENCE, 'map legacy_reference must be corrected to B')
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
