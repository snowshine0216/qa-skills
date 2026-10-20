import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { buildHeaderReviewObjectsBytes } from './fixtureReviewProjection.mjs'
import { assertReviewedFixtureCompatibility } from '../object-provisioning/reviewedFixtureCompatibility.mjs'
import { validateExecutionScope } from '../scenario-execution/executionScope.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'

const fail = () => { throw checkpointError('CHECKPOINT_REVIEW_REQUIRED') }
const snapshotPath = (runDir, stem, hash) => join(runDir, 'derived', `${stem}.${hash}.json`)

async function snapshotBytes(runDir, stem, hash, optional = false) {
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) fail()
  const path = snapshotPath(runDir, stem, hash)
  const stat = await lstat(path).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (!stat && optional) return null
  if (!stat?.isFile() || stat.isSymbolicLink()) fail()
  const bytes = await readFile(path, 'utf8')
  if (sha256Bytes(bytes) !== hash) fail()
  return bytes
}
function snapshotJson(bytes) {
  try { return JSON.parse(bytes) } catch { fail() }
}

async function lifecycleContext(runDir, manifest) {
  const scope = await readJson(join(runDir, 'execution_scope.json'), null)
  if (scope) validateExecutionScope(scope, { candidates: manifest.execution_units, sourceDigest: manifest.content_hash })
  return { scope }
}

export async function loadReviewedFixtureInputs(runDir, liveObjects, presentation, manifest, { admitted = false } = {}) {
  const review = await readJson(join(runDir, 'reviews/test-plan/header.json'), null)
  const hash = review?.input_hashes?.objects_slice_sha256
  const summaryBytes = await snapshotBytes(runDir, 'reviewed_progress_objects', hash, true)
  if (!summaryBytes) {
    // Old prose can remain exact-current-only. Never backfill its missing
    // historical fixture baseline after drift, or capture one retrospectively.
    if (sha256Bytes(buildHeaderReviewObjectsBytes(liveObjects, presentation, false)) === hash) return { objects: liveObjects, bindReviewedFixtures: false }
    if (!admitted && sha256Bytes(buildHeaderReviewObjectsBytes(liveObjects, presentation)) === hash) return { objects: liveObjects, bindReviewedFixtures: true }
    fail()
  }
  const summary = snapshotJson(summaryBytes)
  if (!summary.reviewed_fixture_inputs_sha256) {
    if (sha256Bytes(buildHeaderReviewObjectsBytes(liveObjects, presentation, false)) !== hash) fail()
    return { objects: liveObjects, bindReviewedFixtures: false }
  }
  const bytes = await snapshotBytes(runDir, 'reviewed_fixture_inputs', summary.reviewed_fixture_inputs_sha256)
  const baseline = snapshotJson(bytes)
  if (buildHeaderReviewObjectsBytes(baseline, presentation) !== summaryBytes) fail()
  assertReviewedFixtureCompatibility({ reviewedBaseline: baseline, liveObjects,
    lifecycleContext: await lifecycleContext(runDir, manifest) })
  return { objects: baseline, bindReviewedFixtures: true }
}

export async function captureReviewedFixtureInputs(runDir, bound, presentation) {
  if (!bound.bindReviewedFixtures) return
  await materializeDerivedSnapshot({ runDir, stem: 'reviewed_fixture_inputs', extension: 'json', bytes: canonicalLeanJson(bound.objects ?? null) })
  await materializeDerivedSnapshot({ runDir, stem: 'reviewed_progress_objects', extension: 'json', bytes: buildHeaderReviewObjectsBytes(bound.objects, presentation) })
}
