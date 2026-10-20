import { readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { checkpointError, checkpointPresentationSha256, createCheckpointPresentation } from '../test-plan/checkpointPresentation.mjs'
import { childPath, readMigrationJson, safePath } from './checkpointMigrationFiles.mjs'

const reject = () => { throw checkpointError('CHECKPOINT_REVIEW_REQUIRED') }
const same = (a, b) => canonicalLeanJson(a) === canonicalLeanJson(b)
const entryContent = ({ unit_id, check_id, text, source_refs }) => ({ unit_id, check_id, text, source_refs })

async function boundFile(directory, ref) {
  if (!ref || !/^[a-f0-9]{64}$/.test(ref.sha256)) reject()
  const path = await safePath(childPath(directory, ref.file))
  const bytes = await readFile(path)
  if (sha256Bytes(bytes) !== ref.sha256) reject()
  return { path, value: await readMigrationJson(path), sha256: ref.sha256 }
}
function assertBinding(value, presentation) {
  if (value.coverage_manifest_content_hash !== presentation.coverage_manifest_content_hash
    || value.source_plan_sha256 !== presentation.source_plan_sha256) reject()
}
function indexEntries(entries) {
  if (!Array.isArray(entries)) reject()
  const indexed = new Map(entries.map((entry) => [entry.check_id, entry]))
  if (indexed.size !== entries.length) reject()
  return indexed
}
function validateEvidence(review, presentation) {
  if (review.schema !== 'qbt-checkpoint-semantic-review-draft/v1') reject()
  assertBinding(review, presentation)
  indexEntries(review.entries)
  if (review.entries.some((entry) => !['grounded', 'needs_change'].includes(entry.disposition)
    || typeof entry.reason !== 'string' || !entry.reason.trim())) reject()
  return review.entries
}
function validateRoles(input, manifest) {
  const names = [...(input.primary_reviews ?? []), ...(input.correction_reviews ?? [])]
  if (!Array.isArray(input.primary_reviews) || !input.primary_reviews.length || !Array.isArray(input.correction_reviews)
    || !Array.isArray(manifest.evidence) || new Set(names).size !== names.length
    || !same([...names].sort(), manifest.evidence.map((ref) => ref.file).sort())) reject()
}
function resolveReviewedEntries(primary, corrections, expected, manifest) {
  const original = indexEntries(primary), confirmed = indexEntries(corrections)
  if (original.size !== expected.size || manifest.entries_reviewed !== expected.size
    || confirmed.size !== manifest.corrected_entries_independently_confirmed) reject()
  for (const [id, entry] of original) {
    const final = expected.get(id), correction = confirmed.get(id)
    if (!final || entry.unit_id !== final.unit_id) reject()
    if ((entry.disposition === 'needs_change') !== !!correction) reject()
    if (correction && correction.disposition !== 'grounded') reject()
    if (!same(entryContent(correction ?? entry), entryContent(final))) reject()
  }
  if ([...confirmed.keys()].some((id) => !original.has(id))) reject()
  return [...expected.values()].map((entry) => ({ unit_id: entry.unit_id, check_id: entry.check_id, disposition: 'recorded_grounded',
    corrected_and_confirmed: confirmed.has(entry.check_id), text_sha256: sha256Bytes(entry.text), source_refs_sha256: sha256Bytes(canonicalLeanJson(entry.source_refs)) }))
}

// Narrow conversion of recorded per-check semantic review; never emits a reviewer
// PASS or plan/user approval, and never accepts a renamed legacy revision mapping.
export async function convertCheckpointSemanticReview(path, presentation, context) {
  const inputPath = await safePath(path), directory = dirname(inputPath)
  const input = await readMigrationJson(inputPath)
  if (input.schema !== 'qa-browser-checkpoint-review-conversion-input/v1') reject()
  const recorded = await boundFile(directory, input.review_manifest)
  const source = await boundFile(directory, input.source_draft)
  const manifest = recorded.value, draft = source.value
  if (manifest.schema !== 'qbt-checkpoint-semantic-review-manifest/v1'
    || draft.schema !== 'qbt-reviewed-checkpoint-source-draft/v1' || draft.runtime_supported !== false) reject()
  assertBinding(manifest, presentation)
  assertBinding(draft, presentation)
  validateRoles(input, manifest)
  if (sha256Bytes(JSON.stringify(draft.entries)) !== manifest.description_entries_sha256) reject()
  const expected = indexEntries(presentation.entries), authored = indexEntries(draft.entries)
  if (authored.size !== expected.size || [...expected].some(([id, e]) => !same(e, authored.get(id)))) reject()
  const ordered = context.coverageManifest.checks.filter((check) => context.coverageManifest.execution_units.some((unit) => unit.id === check.unit_id && unit.kind === 'browser')).map((check) => authored.get(check.check_id))
  const compiled = createCheckpointPresentation({ manifest: context.coverageManifest, parsedPlan: context.parsedPlan, sourcePlanSha256: context.sourcePlanSha256, entries: ordered })
  if (!same(compiled, presentation)) reject()
  const files = await Promise.all(manifest.evidence.map((ref) => boundFile(directory, ref)))
  const reviews = new Map(files.map((file, i) => [manifest.evidence[i].file, validateEvidence(file.value, presentation)]))
  const primary = input.primary_reviews.flatMap((file) => reviews.get(file))
  const corrections = input.correction_reviews.flatMap((file) => reviews.get(file))
  const entries = resolveReviewedEntries(primary, corrections, expected, manifest)
  if (!Array.isArray(manifest.readiness_blockers) || !same(manifest.readiness_blockers, draft.readiness_blockers)) reject()
  const fixtureKinds = ['fixture_mapping_unresolved', 'fixture_variant_mapping_unresolved', 'source_manifest_fixture_mismatch']
  const recordedBlockers = files.flatMap((file, i) => (file.value.readiness_blockers ?? []).map((blocker) => ({ ...blocker, file: manifest.evidence[i].file })))
  const blockers = manifest.readiness_blockers.map(({ unit_id, check_id, kind }) => {
    if (!expected.has(check_id) || expected.get(check_id).unit_id !== unit_id || typeof kind !== 'string') reject()
    const evidence = recordedBlockers.filter((row) => row.unit_id === unit_id && row.check_id === check_id).map((row) => ({ file: row.file, kind: row.kind }))
    return { unit_id, check_id, kind, gate: 'execution_readiness', recorded_kinds: [...new Set([kind, ...evidence.map((row) => row.kind)])].sort(), evidence }
  })
  if (new Set(blockers.map((blocker) => `${blocker.check_id}:${blocker.kind}`)).size !== blockers.length) reject()
  for (const blocker of recordedBlockers) {
    if (!blockers.some((row) => row.unit_id === blocker.unit_id && row.check_id === blocker.check_id
      && (row.kind === blocker.kind || fixtureKinds.includes(row.kind) && fixtureKinds.includes(blocker.kind)))) reject()
  }
  return { schema: 'qa-browser-checkpoint-semantic-review-conversion/v1', disposition: 'verified_recorded_review_conversion',
    coverage_manifest_content_hash: presentation.coverage_manifest_content_hash, source_plan_sha256: presentation.source_plan_sha256,
    checkpoint_presentation_sha256: checkpointPresentationSha256(presentation), review_artifact_sha256: sha256Bytes(await readFile(inputPath)),
    review_manifest_sha256: recorded.sha256, source_draft_sha256: source.sha256, description_entries_sha256: manifest.description_entries_sha256,
    input_files: [recorded, source, ...files].map(({ path, sha256 }) => ({ path, sha256 })),
    evidence: manifest.evidence, entries, readiness_blockers: blockers, confers_execution_credit: false, confers_user_approval: false }
}
