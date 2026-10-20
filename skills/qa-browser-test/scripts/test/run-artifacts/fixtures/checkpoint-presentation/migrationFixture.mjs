import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { proseFixture } from '../../../progress-tracking/proseLifecycle.fixtures.mjs'
import { initializeProgressStore } from '../../../../lib/progress-tracking/progressStore.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../../../lib/canonical-json.mjs'

export async function writeJson(path, value) {
  await writeFile(path, canonicalLeanJson(value))
}

export async function reviewFixture(directory, context) {
  await mkdir(directory, { recursive: true })
  const binding = { coverage_manifest_content_hash: context.coverageManifest.content_hash, source_plan_sha256: context.sourcePlanSha256 }
  const entries = context.checkpointPresentation.entries
  const draft = { schema: 'qbt-reviewed-checkpoint-source-draft/v1', runtime_supported: false, ...binding, entries, readiness_blockers: [] }
  const review = { schema: 'qbt-checkpoint-semantic-review-draft/v1', ...binding, entries: entries.map((e, i) => ({ ...e, text: i ? 'Old incomplete wording.' : e.text,
    disposition: i ? 'needs_change' : 'grounded', reason: 'Synthetic source action and oracle reviewed.' })), readiness_blockers: [] }
  const corrected = { ...review, entries: [{ ...entries[1], disposition: 'grounded', reason: 'Independent recorded correction confirmation.' }] }
  await writeJson(join(directory, 'source.json'), draft)
  await writeJson(join(directory, 'primary.json'), review)
  await writeJson(join(directory, 'corrected.json'), corrected)
  const manifest = { schema: 'qbt-checkpoint-semantic-review-manifest/v1', ...binding, entries_reviewed: 2, corrected_entries_independently_confirmed: 1,
    description_entries_sha256: sha256Bytes(JSON.stringify(JSON.parse(canonicalLeanJson(draft)).entries)), readiness_blockers: [], evidence: [
      { file: 'primary.json', sha256: sha256Bytes(canonicalLeanJson(review)) }, { file: 'corrected.json', sha256: sha256Bytes(canonicalLeanJson(corrected)) }] }
  await writeJson(join(directory, 'review.json'), manifest)
  const input = { schema: 'qa-browser-checkpoint-review-conversion-input/v1', review_manifest: { file: 'review.json', sha256: sha256Bytes(canonicalLeanJson(manifest)) },
    source_draft: { file: 'source.json', sha256: sha256Bytes(canonicalLeanJson(draft)) }, primary_reviews: ['primary.json'], correction_reviews: ['corrected.json'] }
  await writeJson(join(directory, 'review-input.json'), input)
  await writeJson(join(directory, 'presentation.json'), context.checkpointPresentation)
  return { presentation: join(directory, 'presentation.json'), reviewArtifact: join(directory, 'review-input.json') }
}

export async function migrationFixture(root) {
  const context = proseFixture()
  const runDir = join(root, 'live')
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(join(runDir, 'context/qa_plan_input.md'), context.sourcePlanBytes)
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), context.coverageManifest)
  await writeJson(join(runDir, 'task.json'), { scenarios: [], stages: { test_plan: { status: 'completed' }, review: { status: 'completed' }, user_plan_approval: { status: 'completed' } }, user_plan_approved_snapshot_sha256: 'a'.repeat(64) })
  await initializeProgressStore(runDir, { ...context, checkpointPresentation: null })
  const inputs = await reviewFixture(join(root, 'review'), context)
  return { runDir, context, ...inputs, output: join(root, 'preview') }
}
