import { access, lstat, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { parseJsonNamed, readJson, readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import { resolveProducerAccountUsername } from '../coverage-contract/producerAccount.mjs'
import { readCommittedExecutionPolicy, validatePolicyCommitInputs } from '../execution-control/policyRepository.mjs'
import { canonicalResultSha256 } from '../unit-commit/currentGenerationFence.mjs'
import { readOrRepairPlannedReceipt } from '../unit-commit/plannedActiveReceipt.mjs'
import { inspectBehavioralCandidates } from './behavioralCandidate.mjs'
const present = (value) => typeof value === 'string' && value.trim() !== ''
const invalidAuthority = (detail) => ({ state: 'invalid', detail })
const manifestUnits = (manifest) => manifest?.units ?? manifest?.execution_units
const scenarioIdOf = (event) => event?.scenario_id ?? event?.id
const generationKey = (unitId, generation) => `${unitId}:${generation}`
const failure = (code, detail, resultPath, unitId, generation) => ({ code, detail, result_path: resultPath, scenario_generation: { unit_id: unitId, generation } })
async function exists(path) { try { await access(path); return true } catch { return false } }
async function markerState(path) {
  try { return { present: true, symlink: (await lstat(path)).isSymbolicLink() } }
  catch (error) { return error.code === 'ENOENT' ? { present: false, symlink: false }
    : { present: null, symlink: false, error } }
}
function committedAuthorityFailure(committed, manifest, run) {
  try { validatePolicyCommitInputs(committed.policy, committed.bindings) }
  catch (error) { return error.message }
  const planDigest = manifest?.plan_sha256 ?? manifest?.source_sha256 ?? sha256Bytes(canonicalLeanJson(manifest))
  if (committed.policy.plan_digest !== planDigest) return 'committed plan digest differs from frozen manifest'
  if (!present(run?.run_id) || committed.policy.run_id !== run.run_id
      || (committed.bindings.run_id !== undefined && committed.bindings.run_id !== run.run_id)) return 'committed policy or bindings name a foreign run'
  return null
}
function validateScenarioAuthority({ committed, manifest, dispatches, run, unitId, generation }) {
  if (!committed) return { state: 'missing' }
  if (!manifest || ![undefined, 1, 2, 3].includes(manifest.coverage_contract_version)
      || !Array.isArray(manifestUnits(manifest)) || !Array.isArray(committed.bindings?.bindings)) return invalidAuthority('frozen manifest or prerequisite bindings are missing or malformed')
  const committedFailure = committedAuthorityFailure(committed, manifest, run)
  if (committedFailure) return invalidAuthority(committedFailure)
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  if (committed.policy?.manifest_digest !== manifestDigest
      || committed.bindings?.manifest_digest !== manifestDigest
      || committed.policy?.plan_digest !== committed.bindings?.plan_digest) return invalidAuthority('committed policy, bindings, and frozen manifest digests differ')
  if (!Array.isArray(dispatches)) return invalidAuthority('dispatch ledger is malformed')
  const matchingDispatches = dispatches.filter((item) => ['execution', 'execution_v3'].includes(item?.stage)
    && item.unit_id === unitId && item.generation === generation)
  const dispatch = matchingDispatches[0]
  if (matchingDispatches.length !== 1 || dispatch.unit_kind !== 'scenario'
      || !present(dispatch.account_username)) return invalidAuthority('exact scenario dispatch authority is missing or malformed')
  const bindings = committed.bindings.bindings.filter((item) => item.unit_id === unitId)
  const units = manifestUnits(manifest).filter((item) => (item?.unit_id ?? item?.id ?? item) === unitId)
  const prerequisites = units[0]?.requires ?? (manifest.coverage_contract_version === 3 ? [] : null)
  if (units.length !== 1 || bindings.length !== 1 || !Array.isArray(prerequisites)
      || !prerequisites.every((item) => present(item?.prerequisite_id))
      || !Array.isArray(bindings[0].requires)
      || canonicalLeanJson(bindings[0].requires) !== canonicalLeanJson(prerequisites)) return invalidAuthority('exact frozen scenario authority is missing or ambiguous')
  return { state: 'valid', manifestDigest, dispatch, prerequisites }
}
async function scenarioAuthority(runDir, unitId, generation, events) {
  let committed
  const manifestPath = join(runDir, 'coverage_execution_manifest.json')
  const [pointer, manifestEntry] = await Promise.all([markerState(join(runDir, 'context', 'execution_policy_commit.json')), markerState(manifestPath)])
  if (pointer.error || manifestEntry.error) return invalidAuthority(`scenario authority entry cannot be inspected: ${(pointer.error ?? manifestEntry.error).message}`)
  if (pointer.symlink || manifestEntry.symlink) return invalidAuthority('scenario authority entry symlinks are invalid')
  try { committed = await readCommittedExecutionPolicy(runDir) } catch (error) { return invalidAuthority(error.message) }
  if (pointer.present && !committed) return invalidAuthority('committed policy pointer is malformed')
  const reads = await Promise.all([readJsonOrFailure(manifestPath, null), readJsonOrFailure(join(runDir, 'dispatch',
    'stage_pool_requests.json'), null), readJsonOrFailure(join(runDir, 'lane_auth.json'), null),
  readJsonOrFailure(join(runDir, 'run.json'), null)])
  if (reads[0].failure || reads[1].failure || reads[3].failure) return invalidAuthority(reads[0].failure ?? reads[1].failure ?? reads[3].failure)
  if (!pointer.present && manifestEntry.present) return invalidAuthority('frozen manifest exists without a committed policy pointer')
  const checked = validateScenarioAuthority({ committed, manifest: reads[0].value,
    dispatches: reads[1].value, run: reads[3].value, unitId, generation })
  if (checked.state !== 'valid') return checked
  const account = resolveProducerAccountUsername({ unitId, dispatches: [checked.dispatch],
    laneAuth: reads[2].value, events: events.filter((event) => event.attempt === generation) })
  const builds = [...new Set(checked.prerequisites
    .map((item) => item.scope?.environment_build).filter(present))]
  const manifestBuild = reads[0].value?.env_build_identity?.build
  const opaqueBuild = checked.prerequisites.length === 0 && present(committed.policy?.run_id)
    ? `opaque:${committed.policy.run_id}` : null
  const environmentBuild = builds.length === 1 ? builds[0] : manifestBuild ?? opaqueBuild
  const provenance = builds.length === 1 ? 'frozen_prerequisite'
    : present(manifestBuild) ? 'frozen_manifest' : opaqueBuild ? 'run_scoped_opaque' : null
  return present(account) && present(environmentBuild)
    ? { state: 'valid', manifestDigest: checked.manifestDigest,
      scope: { environment_build: environmentBuild, account,
        prerequisite_ids: checked.prerequisites.map((item) => item.prerequisite_id) }, provenance }
    : invalidAuthority('frozen account or environment build authority is missing')
}
async function scenarioGenerations(runDir, unitId, events, currentGeneration, priorSources) {
  const attemptsRoot = join(runDir, 'scenarios', unitId, 'attempts')
  const names = await readdir(attemptsRoot)
    .catch((error) => error.code === 'ENOENT' ? [] : Promise.reject(error))
  const marked = (await Promise.all(names.filter((name) => /^[1-9]\d*$/.test(name))
    .map(async (name) => (await Promise.all(['committed_result.json',
      'planned_active_receipt.json'].map((file) => markerState(join(attemptsRoot, name, file)))))
      .some((state) => state.present !== false) ? Number(name) : null)))
    .filter((value) => value !== null)
  const fromEvents = events.filter((event) => event.kind === 'scenario_end'
    && scenarioIdOf(event) === unitId).map((event) => event.attempt)
  return [...new Set([...marked, ...fromEvents, ...priorSources.map((source) => source.execution?.generation), currentGeneration]
    .filter((value) => Number.isInteger(value) && value > 0))]
    .sort((left, right) => left - right)
}
function exactTerminal(events, unitId, generation, resultDigest) {
  const matches = events.filter((event) => event.kind === 'scenario_end'
    && event.stage === 'execution' && scenarioIdOf(event) === unitId
    && event.attempt === generation)
  return matches.length === 1 && matches[0].canonical_result_sha256 === resultDigest
}
async function readAttemptSource(runDir, unitId, generation, currentGeneration, events) {
  const attemptRoot = join(runDir, 'scenarios', unitId, 'attempts', String(generation))
  const frozenPath = join(attemptRoot, 'committed_result.json')
  const receiptPath = join(attemptRoot, 'planned_active_receipt.json')
  const [frozen, receipt] = await Promise.all([markerState(frozenPath), markerState(receiptPath)])
  const markerError = frozen.error ?? receipt.error
  if (markerError) return { failure: failure('BEHAVIORAL_SOURCE_UNCOMMITTED', `scenario proof marker cannot be inspected: ${markerError.message}`, frozen.error ? frozenPath : receiptPath, unitId, generation) }
  if (frozen.symlink || receipt.symlink) return { failure: failure('BEHAVIORAL_SOURCE_UNCOMMITTED', 'scenario proof marker symlinks are invalid', frozen.symlink ? frozenPath : receiptPath, unitId, generation) }
  if (!frozen.present) {
    if (receipt.present || generation !== currentGeneration) return { failure: failure(
      'BEHAVIORAL_RESULT_UNREADABLE', 'committed scenario result is unavailable',
      frozenPath, unitId, generation) }
    const canonicalPath = join(runDir, 'scenarios', unitId, 'result.json')
    const read = await readJsonOrFailure(canonicalPath, null)
    if (read.failure || !read.value) return { failure: failure('BEHAVIORAL_RESULT_UNREADABLE',
      read.failure ?? 'current scenario result is unavailable', canonicalPath, unitId, generation) }
    return { result: read.value, resultPath: canonicalPath,
      resultDigest: canonicalResultSha256(read.value) }
  }
  try {
    const receipt = await readOrRepairPlannedReceipt({ runDir, kind: 'scenario', unitId, generation })
    const bytes = await readFile(frozenPath, 'utf8')
    const resultDigest = sha256Bytes(bytes)
    if (!receipt || receipt.frozen_result_sha256 !== resultDigest) {
      throw new Error('planned-active receipt differs from re-read frozen result bytes')
    }
    return { result: parseJsonNamed(bytes, frozenPath), resultPath: frozenPath, resultDigest }
  } catch (error) {
    return { failure: failure('BEHAVIORAL_SOURCE_UNCOMMITTED', error.message,
      frozenPath, unitId, generation) }
  }
}
async function inspectGeneration(runDir, unitId, generation, currentGeneration, events, priorSources) {
  const read = await readAttemptSource(runDir, unitId, generation, currentGeneration, events)
  if (read.failure) return { sources: [], failures: [read.failure], failed: true }
  const hasPrior = priorSources.some((source) => source.execution?.unit_id === unitId
    && source.execution?.generation === generation)
  if (!read.result?.behavioral_candidates) {
    if (hasPrior) return { sources: [], failures: [failure('BEHAVIORAL_CANDIDATE_MALFORMED',
      'stored source candidate container is absent or invalid', read.resultPath,
      unitId, generation)], failed: true }
    return exactTerminal(events, unitId, generation, read.resultDigest)
      ? { sources: [], failures: [] } : { sources: [], failures: [failure(
        'BEHAVIORAL_SOURCE_UNCOMMITTED', 'scenario result lacks one exact execution-stage terminal commit',
        read.resultPath, unitId, generation)], failed: true }
  }
  if (!exactTerminal(events, unitId, generation, read.resultDigest)) return { sources: [],
    failures: [failure('BEHAVIORAL_SOURCE_UNCOMMITTED',
      'scenario result lacks one exact execution-stage terminal commit',
      read.resultPath, unitId, generation)], failed: true }
  const run = await readJson(join(runDir, 'run.json'), null)
  const inspected = inspectBehavioralCandidates(read.result, { runId: run?.run_id,
    unitKind: 'scenario', unitId, generation })
  const authorityRead = await scenarioAuthority(runDir, unitId, generation, events)
  const authority = authorityRead.state === 'valid' && inspected.candidates.every((candidate) => (
    candidate.execution.source_fingerprint === authorityRead.manifestDigest))
    ? authorityRead : authorityRead.state === 'valid'
      ? invalidAuthority('candidate source fingerprint differs from frozen manifest') : authorityRead
  const sources = await Promise.all(inspected.candidates.map(async (candidate) => ({ candidate,
    authorityState: authority.state, authoritativeScope: authority.scope ?? null,
    scopeProvenance: authority.provenance ?? null, resultPath: read.resultPath,
    evidenceMissing: !(await Promise.all(candidate.evidence_refs
      .map((ref) => exists(join(runDir, ref))))).every(Boolean) })))
  const failures = inspected.failures.map((item) => ({ ...item, result_path: read.resultPath,
    scenario_generation: { unit_id: unitId, generation } }))
  if (authority.state === 'invalid') failures.push(failure(
    'BEHAVIORAL_SOURCE_AUTHORITY_INVALID', authority.detail, read.resultPath, unitId, generation))
  return { sources, failures, failed: inspected.failures.length > 0 }
}
export const scenarioGenerationKey = ({ unit_id: unitId, generation }) => generationKey(unitId, generation)
export async function inspectBehavioralScenarioAttempts(runDir, unitId, events, priorSources = []) {
  const metaPath = join(runDir, 'scenarios', unitId, 'meta.json')
  const meta = await readJsonOrFailure(metaPath, null)
  const currentGeneration = Number.isInteger(meta.value?.attempt) && meta.value.attempt > 0
    ? meta.value.attempt : null
  const metaFailures = currentGeneration ? [] : [failure('BEHAVIORAL_SOURCE_UNCOMMITTED',
    meta.failure ?? 'current scenario generation is unavailable', metaPath, unitId, null)]
  const generations = await scenarioGenerations(runDir, unitId, events, currentGeneration, priorSources)
  const inspected = await Promise.all(generations.map((generation) => inspectGeneration(
    runDir, unitId, generation, currentGeneration, events, priorSources)))
  const failed = generations.filter((_, index) => inspected[index].failed)
  const failures = inspected.flatMap((item) => item.failures)
  const currentHasTerminal = events.some((event) => event.kind === 'scenario_end'
    && scenarioIdOf(event) === unitId && event.attempt === currentGeneration)
  const reportedFailures = currentGeneration && !currentHasTerminal && failures.length > 1
    ? [failure('BEHAVIORAL_SOURCE_UNCOMMITTED',
      `scenario metadata has no terminal proof; failed generations: ${failed.join(', ')}`,
      join(runDir, 'scenarios', unitId, 'result.json'), unitId, failed[0])]
    : failures
  return { sources: inspected.flatMap((item) => item.sources), failures: [...metaFailures, ...reportedFailures],
    failedScenarioGenerations: failed.map((generation) => ({ unit_id: unitId, generation })) }
}
