// Phase 2.5 sibling-manifest digest gate + attempt-scoped dispatch (spec §8).
// I/O edge: reads the sibling manifest, dispatches the resolver to an attempt file, and renames a rejected attempt.
// All DECISIONS are delegated to the pure scripts/lib/sibling/provenance.mjs
// and scripts/lib/sibling/manifest.mjs — this module only wires them to disk.
import { createHash } from 'node:crypto'
import { readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { validateSiblingManifest } from '../sibling/manifest.mjs'
import { extractSiblingProvenance, validateSiblingProvenance, decideSpineSiblingRefresh } from '../sibling/provenance.mjs'
import { buildSpineResolverPrompt } from './spineResolverInputs.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { readManifestJson } from './siblingManifestReader.mjs'

export const SIBLING_RANKER_VERSION = 'sibling-ranker-v1'

export function deterministicAttemptId({ manifestDigest, generationId, rejectedCount }) {
  const digest = createHash('sha256').update(`${manifestDigest}:${generationId}`).digest('hex').slice(0, 16)
  return `${digest}-r${rejectedCount}`
}

function toRepoRelative(repoRoot, absPath) {
  return relative(repoRoot, absPath).split(sep).join('/')
}

function prefixDigest(digest) {
  return digest ? `sha256:${digest}` : null
}

function isSafeGenerationId(generationId) {
  return typeof generationId === 'string' && generationId.length > 0 && !/[\\/]/.test(generationId) && generationId !== '.' && generationId !== '..'
}

// I/O: three-way manifest diagnosis (absent/error/ok) PLUS full structural
// validation (spec §7's path/hash/bijection checks via validateSiblingManifest)
// for a schema_version 2 manifest only. A pre-Wave-F2 v1-shaped manifest (no
// schema_version 2 — e.g. the legacy `{ outcome, selected, count }` shape) is
// real and legitimate; it predates the digest-gate concept entirely, so it is
// reported as 'legacy' rather than wrongly flagged 'invalid' by the stricter
// v2 structural checks (which require generation_path/artifact bijection that
// only schema_version 2 manifests ever carried).
export async function readCurrentSiblingManifestState({ featureId, runDir, repoRoot }) {
  const manifestPathAbs = join(runDir, 'context', `sibling_plans_${featureId}`, '_fetch.json')
  const manifestPath = toRepoRelative(repoRoot, manifestPathAbs)
  const diag = await readManifestJson(manifestPathAbs)
  if (diag.status !== 'ok') {
    return { status: diag.status, manifest: null, manifestPath, digest: null, errors: diag.error ? [diag.error] : [] }
  }
  if (diag.value?.schema_version !== 2) {
    return { status: 'legacy', manifest: diag.value, manifestPath, digest: null, errors: [] }
  }
  if (!isSafeGenerationId(diag.value.generation_id)) {
    return { status: 'invalid', manifest: diag.value, manifestPath, digest: null, errors: ['generation_id must be a non-empty path-safe name'] }
  }
  const { ok, errors, digest } = await validateSiblingManifest({ manifest: diag.value, repoRoot })
  return { status: ok ? 'ok' : 'invalid', manifest: diag.value, manifestPath, digest, errors }
}

// Pure(ish): the caller-side wiring for decideSpineSiblingRefresh (spec §8).
// "Grandfathered" covers BOTH a spine authored before spine_contract_version 2
// AND any spine whose CURRENT manifest state isn't a validated schema_version-2
// manifest (absent/legacy/error/invalid all count) — the digest gate has
// nothing live to compare against or reconcile in either case, so the safe
// default is to preserve existing behavior rather than force a pointless (or,
// for 'invalid'/'error', premature) re-dispatch. A genuinely malformed
// schema_version 2 manifest is NOT swallowed by this — manifestValid below
// still routes it to 'fail' regardless of isGrandfathered (checked first by
// decideSpineSiblingRefresh itself).
export function decideSiblingSpineGate({ spine, manifestState, force, refine }) {
  const isPostV2Spine = Number(spine?.spine_contract_version) >= 2
  const isGrandfathered = !isPostV2Spine || manifestState.status !== 'ok'
  const manifestValid = manifestState.status !== 'invalid' && manifestState.status !== 'error'
  return decideSpineSiblingRefresh({
    spineDigest: spine?.sibling_manifest_digest || null,
    manifestDigest: prefixDigest(manifestState.digest),
    isGrandfathered,
    force,
    refine,
    manifestValid,
  })
}

function attemptPaths({ runDir, manifestState, attemptId }) {
  const generationId = manifestState?.manifest?.generation_id || 'no-generation'
  const dir = join(runDir, 'coverage_spine_resolution_attempts', generationId)
  return {
    path: join(dir, `${attemptId}.json`),
    invalidPath: join(dir, `${attemptId}.invalid.json`),
    errorsPath: join(dir, `${attemptId}.invalid.errors.json`),
  }
}

async function rejectedAttemptCount({ runDir, manifestState }) {
  const generationId = manifestState?.manifest?.generation_id || 'no-generation'
  const dir = join(runDir, 'coverage_spine_resolution_attempts', generationId)
  try {
    return (await readdir(dir)).filter((name) => name.endsWith('.invalid.json')).length
  } catch (err) {
    if (err?.code === 'ENOENT') return 0
    throw err
  }
}

async function readAttemptSpine(attemptPath) {
  try {
    return { ok: true, value: JSON.parse(await readFile(attemptPath, 'utf8')) }
  } catch (err) {
    return { ok: false, error: err.message }
  }
}

// I/O: reject an attempt — rename it out of the live namespace (never glob-
// discovered, never accepted as a resume input — spec §8) and record the
// errors beside it for debugging. Best-effort: a rename/write failure here
// must not mask the real validation error the caller is about to throw.
async function markAttemptInvalid(paths, errors) {
  await rename(paths.path, paths.invalidPath).catch(() => {})
  await writeFile(paths.errorsPath, `${JSON.stringify({ errors }, null, 2)}\n`, 'utf8').catch(() => {})
}

// I/O: the 'resolve' branch — dispatch the resolver to a FRESH attempt file
// (never coverage_spine.json directly), gate it on JSON-parseability + sibling
// provenance validity against the CURRENT manifest, and only then inject the
// two orchestrator-owned fields (sibling_manifest_digest, sibling_ranker_version
// — spec §8, the resolver must never author them) and hand the content back to
// the caller for its own (unchanged) sanitize/expand/validate/write pipeline.
// This function NEVER writes coverage_spine.json itself — "a failed
// re-resolution never deletes/truncates the last valid spine" (spec §8) holds
// structurally, not by special-casing the write site.
async function dispatchAttempt({ featureId, runDir, decision, collapseDecisions, capabilityMatrixPaths, capabilitySlug, manifestState, attemptIdFactory, roundFeedbackPath = null }) {
  const generationId = manifestState?.manifest?.generation_id || 'no-generation'
  const rejectedCount = await rejectedAttemptCount({ runDir, manifestState })
  const attemptId = attemptIdFactory({ manifestDigest: manifestState.digest, generationId, rejectedCount: rejectedCount + (roundFeedbackPath ? 1 : 0) })
  const paths = attemptPaths({ runDir, manifestState, attemptId })
  const prompt = buildSpineResolverPrompt({
    featureId, runDir, decision, collapseDecisions, capabilityMatrixPaths, capabilitySlug,
    siblingManifest: manifestState.manifest,
    outputPath: paths.path,
    roundFeedbackPath,
  })
  // Under orchestrator dispatch with no cached output yet, this throws
  // OrchestratorSpawnSignal (relayed by runPhaseCli as SPAWN_MANIFEST);
  // control reaches the code below only once the attempt file already exists
  // (a cache hit) or a non-orchestrator bridge ran synchronously.
  await runSingleAgent(`spine-resolve-${featureId}`, prompt, paths.path, { phaseId: 'phase2_5', runDir, agentName: 'qa-spine-resolver' })

  const read = await readAttemptSpine(paths.path)
  if (!read.ok) {
    await markAttemptInvalid(paths, [{ reason: 'malformed-json', message: read.error }])
    throw new Error(
      `PHASE_2_5_SIBLING_ATTEMPT_INVALID: ${paths.path} is not valid JSON (${read.error}); ` +
      `renamed to ${paths.invalidPath}. coverage_spine.json is unchanged.`
    )
  }
  const tokens = extractSiblingProvenance(read.value)
  const provenance = validateSiblingProvenance({ tokens, manifest: manifestState.manifest })
  if (!provenance.ok) {
    await markAttemptInvalid(paths, provenance.errors)
    throw new Error(
      `PHASE_2_5_SIBLING_ATTEMPT_INVALID: ${paths.path} cites invalid sibling provenance ` +
      `(${provenance.errors.map((e) => `${e.token}: ${e.reason}`).join('; ')}); ` +
      `renamed to ${paths.invalidPath}. coverage_spine.json is unchanged.`
    )
  }
  return {
    ...read.value,
    sibling_manifest_digest: prefixDigest(manifestState.digest),
    sibling_ranker_version: SIBLING_RANKER_VERSION,
  }
}

// I/O edge: the whole spec §8 decision table for a spine that ALREADY exists
// on disk ("no spine: dispatch the normal resolver" is decided by the caller
// before ever reaching here — sibling/provenance.mjs's own comment). Returns
// the spine to carry forward into the caller's existing
// sanitize/expand/validate/write pipeline; never writes coverage_spine.json.
export async function resolveSiblingSpine({
  featureId, runDir, decision, collapseDecisions = {}, capabilityMatrixPaths, capabilitySlug, spine, manifestState, env = process.env, refine, siblingFeedbackRedispatch = false,
  attemptIdFactory = deterministicAttemptId,
}) {
  const force = Boolean(env.FQPO_FORCE_SIBLING_FETCH)
  // `gate` is the spec §8 reuse/resolve/grandfather/fail verdict — distinct from
  // `decision`, which is the feature's two-field ask-once answer (ADR 0025).
  const gate = siblingFeedbackRedispatch ? 'resolve' : decideSiblingSpineGate({ spine, manifestState, force, refine })

  if (gate === 'fail') {
    throw new Error(
      `PHASE_2_5_SIBLING_MANIFEST_MALFORMED: ${manifestState.manifestPath}` +
      `${manifestState.errors?.length ? ` — ${manifestState.errors.join('; ')}` : ''}; ` +
      'coverage_spine.json is unchanged. Fix or delete the manifest, then re-run with --resume.'
    )
  }
  if (gate === 'reuse' || gate === 'grandfather') return spine
  return dispatchAttempt({
    featureId, runDir, decision, collapseDecisions, capabilityMatrixPaths, capabilitySlug, manifestState, attemptIdFactory,
    roundFeedbackPath: siblingFeedbackRedispatch ? join(runDir, 'context', 'phase2_5_round_feedback.md') : null,
  })
}
