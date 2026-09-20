import { lstat, readFile, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { prepareSpineCoverageReceipt } from '../spineEvidence/prepareSpineCoverageReceipt.mjs'
import { validateSourceObligations } from '../spineEvidence/sourceObligations.mjs'
import { canonicalJsonBytes, verifySpineCoverageReceipt } from '../spineEvidence/spineCoverageReceipt.mjs'
import { buildSourceObligationPacket } from '../spineEvidence/sourcePacket.mjs'
import { copyBytes, confinedPath, digest, readJsonBytes, writeJson } from './io.mjs'
import { copyVerifiedSourceSnapshot } from './evidence.mjs'
import { candidateSpec, ensureDecisionSnapshot, resolverSpec, sourceReviewSpec, spineReviewSpec, writeSpineDispatch } from './spineDispatch.mjs'

const stateFile = (root) => join(root, 'replay_state.json')
async function exists(path) {
  try { await lstat(path); return true } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
}

async function firstFile(paths) {
  for (const path of paths) if (await exists(path)) return path
  return null
}

export async function prepareSpineReviewPacket({ sourceRunDir, outputDir }) {
  if (await exists(outputDir)) throw new Error(`DESTINATION_EXISTS: ${outputDir}`)
  const copied = await copyVerifiedSourceSnapshot({ sourceRunDir, outputDir })
  await copyBytes(join(sourceRunDir, 'coverage_spine.json'), join(outputDir, 'control', 'coverage_spine.json'))
  const decisions = await firstFile([join(sourceRunDir, 'clarification', 'decisions.json'), join(sourceRunDir, 'clarification-decisions.json')])
  if (!decisions) throw new Error('DECISIONS_MISSING')
  await copyBytes(decisions, join(outputDir, 'clarification', 'decisions.json'))
  await writeJson(join(outputDir, 'effective-source-snapshot.json'), copied.snapshot)
  const state = { schema: 'qa-plan-spine-replay-state/v1', feature_id: copied.snapshot.feature_id,
    source_run_id: copied.snapshot.source_run_id, source_snapshot_sha256: copied.snapshotSha256,
    requested_families: copied.snapshot.families.map(({ id }) => id), supplement_sha256: null }
  await writeJson(stateFile(outputDir), state)
  return { featureId: copied.snapshot.feature_id, statePath: stateFile(outputDir) }
}

async function mergeCandidates(root, state) {
  const candidates = await Promise.all(state.requested_families.map(async (family) => ({
    ...(await readJsonBytes(join(root, 'context', `spine_source_candidates_${family}.json`), `${family} candidates`)).value, source_family: family,
  })))
  const { manifest, ledger } = buildSourceObligationPacket(state.feature_id, candidates)
  await writeJson(join(root, 'context', 'spine_source_manifest.json'), manifest)
  await writeJson(join(root, 'context', 'spine_source_obligations.json'), ledger)
  return { manifest, ledger }
}

async function validateSourceReview(root, packet) {
  const review = await readJsonBytes(join(root, 'context', 'spine_source_review.json'), 'source review')
  if (review.value.status === 'changes_required') return { ok: false, changesRequired: true, review: review.value }
  const sourceBytesById = Object.fromEntries(await Promise.all(packet.manifest.sources.map(async (source) => [source.source_id, await readFile(confinedPath(root, source.path), 'utf8')])))
  const result = validateSourceObligations({ manifest: packet.manifest, manifestBytes: canonicalJsonBytes(packet.manifest),
    ledger: packet.ledger, ledgerBytes: canonicalJsonBytes(packet.ledger), review: review.value, sourceBytesById }, { allowPending: true })
  if (!result.ok) throw new Error(`SPINE_SOURCE_REVIEW_INVALID: ${result.failures.join('; ')}`)
  return { ok: true }
}

async function reopenSourceReview(root, state, review) {
  const family = review.findings?.find(({ source_family }) => source_family)?.source_family ?? state.requested_families[0]
  if (!family) throw new Error('SOURCE_REVIEW_CHANGES_REQUIRED_WITHOUT_FAMILY')
  const reviewPath = join(root, 'context', 'spine_source_review.json')
  await rename(reviewPath, `${reviewPath}.changes-required-${digest(JSON.stringify(review)).slice(0, 12)}`)
  await rm(join(root, 'context', `spine_source_candidates_${family}.json`), { force: true })
  return writeSpineDispatch(root, candidateSpec(root, family, state.feature_id))
}

async function acceptReceipt(root, state) {
  const spine = (await readJsonBytes(join(root, 'coverage_spine_candidate.json'), 'candidate spine')).value
  await writeJson(join(root, 'coverage_spine_candidate.json'), spine)
  await writeJson(join(root, 'coverage_spine.json'), spine)
  const built = await prepareSpineCoverageReceipt({ featureId: state.feature_id, runDir: root, spine })
  const receipt = { ...built, dependencies: built.dependencies.map((row) => row.role === 'spine'
    ? { ...row, path: 'coverage_spine_candidate.json' } : row) }
  await writeJson(join(root, 'context', 'spine_coverage_receipt.json'), receipt)
  const checked = await verifySpineCoverageReceipt({ receipt, packetRoot: root, expectedFeatureId: state.feature_id })
  if (!checked.ok) throw new Error(`SPINE_RECEIPT_INVALID: ${checked.failures.join('; ')}`)
  return { status: 'accepted', receiptPath: join(root, 'context', 'spine_coverage_receipt.json') }
}

export async function nextSpineReviewAction({ outputDir }) {
  const state = (await readJsonBytes(stateFile(outputDir), 'spine replay state')).value
  for (const family of state.requested_families) {
    if (!(await exists(join(outputDir, 'context', `spine_source_candidates_${family}.json`)))) return writeSpineDispatch(outputDir, candidateSpec(outputDir, family, state.feature_id))
  }
  const packet = await mergeCandidates(outputDir, state)
  if (!(await exists(join(outputDir, 'context', 'spine_source_review.json')))) return writeSpineDispatch(outputDir, sourceReviewSpec(outputDir, state.feature_id))
  const sourceReview = await validateSourceReview(outputDir, packet)
  if (sourceReview.changesRequired) return reopenSourceReview(outputDir, state, sourceReview.review)
  const candidate = join(outputDir, 'coverage_spine_candidate.json')
  const bindings = join(outputDir, 'context', 'spine_obligation_bindings.json')
  if (!(await exists(candidate)) || !(await exists(bindings))) return writeSpineDispatch(outputDir, resolverSpec(outputDir, state.feature_id))
  await ensureDecisionSnapshot(outputDir)
  const reviewPath = join(outputDir, 'context', 'spine_obligation_review.json')
  const reviewSpec = await spineReviewSpec(outputDir, state.feature_id)
  if (!(await exists(reviewPath))) return writeSpineDispatch(outputDir, reviewSpec)
  const review = (await readJsonBytes(reviewPath, 'spine review')).value
  if (review.status === 'changes_required') {
    await rename(reviewPath, `${reviewPath}.changes-required-${digest(JSON.stringify(review)).slice(0, 12)}`)
    await rm(candidate, { force: true }); await rm(bindings, { force: true })
    return writeSpineDispatch(outputDir, resolverSpec(outputDir, state.feature_id))
  }
  for (const [field, expected] of Object.entries(reviewSpec.digests)) if (review[field] !== expected) throw new Error(`SPINE_REVIEW_HASH_MISMATCH: ${field}`)
  return acceptReceipt(outputDir, state)
}

export async function applySupplementManifest({ outputDir, supplementManifest }) {
  const loaded = await readJsonBytes(supplementManifest, 'supplement manifest')
  const base = dirname(supplementManifest)
  const snapshot = (await readJsonBytes(join(outputDir, 'effective-source-snapshot.json'))).value
  const state = (await readJsonBytes(stateFile(outputDir))).value
  const supplementSha = digest(loaded.bytes)
  const additions = []
  for (const row of loaded.value.files ?? []) {
    const source = confinedPath(base, row.path, 'supplement path')
    const bytes = await readFile(source)
    if (digest(bytes) !== row.sha256) throw new Error(`SUPPLEMENT_HASH_MISMATCH: ${row.path}`)
    await copyBytes(source, confinedPath(join(outputDir, 'supplemental'), row.path, 'supplement destination'))
    additions.push({ path: `supplemental/${row.path}`, family: row.family, bytes: bytes.length, sha256: row.sha256,
      source_id: row.source_id, capture_provenance: row.capture_provenance })
  }
  if (state.supplement_sha256 === supplementSha) return nextSpineReviewAction({ outputDir })
  const familyIds = [...new Set([...snapshot.families.map(({ id }) => id), ...additions.map(({ family }) => family).filter(Boolean)])]
  const additionPaths = new Set(additions.map(({ path }) => path))
  const effective = { ...snapshot, families: familyIds.map((id) => ({ id, files: [
    ...new Set([...(snapshot.families.find((row) => row.id === id)?.files ?? []), ...additions.filter(({ family }) => family === id).map(({ path }) => path)]),
  ] })), files: [...snapshot.files.filter(({ path }) => !additionPaths.has(path)), ...additions] }
  await writeJson(join(outputDir, 'effective-source-snapshot.json'), effective)
  const affected = [...new Set(additions.map(({ family }) => family).filter(Boolean))]
  await writeJson(stateFile(outputDir), { ...state, requested_families: familyIds, supplement_sha256: supplementSha })
  for (const family of affected) await rm(join(outputDir, 'context', `spine_source_candidates_${family}.json`), { force: true })
  for (const name of ['spine_source_review.json', 'spine_obligation_review.json', 'spine_coverage_receipt.json']) await rm(join(outputDir, 'context', name), { force: true })
  for (const name of ['spine_source_manifest.json', 'spine_source_obligations.json', 'spine_obligation_bindings.json']) await rm(join(outputDir, 'context', name), { force: true })
  await rm(join(outputDir, 'coverage_spine_candidate.json'), { force: true })
  return nextSpineReviewAction({ outputDir })
}
