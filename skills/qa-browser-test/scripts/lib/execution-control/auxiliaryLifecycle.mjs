import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { assertPublishedExplorationAuxiliary, validateAuxiliaryWork,
  validateExplorationAuxiliaryWork, auxiliaryAttemptPath } from './auxiliaryWork.mjs'
import { buildAuxiliaryPrompt } from './auxiliaryPrompt.mjs'
import { stampDispatchAttempt } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { screenshotHopPaths } from '../unit-commit/screenshotHop.mjs'
import { appendControllerEvent, readControllerEvents } from './controllerRepository.mjs'
import { withNamedRunLock, withCommitLock } from '../unit-commit/commitLock.mjs'
import { readAuxiliaryBudget, auxiliaryAttemptBudget } from './auxiliaryBudget.mjs'
import { readReadinessAuthority } from './auxiliaryReadinessAuthority.mjs'
import { assertExplorationAdmission } from '../exploration/admissionControl.mjs'
import { buildCharterPrompt } from '../exploration/charterPrompt.mjs'

const manifestLog = (runDir) => join(runDir, 'control', 'auxiliary_manifest.jsonl')
const frozenPath = (runDir, auxId) => join(runDir, 'auxiliary', auxId, 'manifest.json')
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

async function readManifestLog(runDir) {
  const raw = await readFile(manifestLog(runDir), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
  return raw.split('\n').filter(Boolean).map(JSON.parse).map((row) => (
    row.subtype === 'exploration' ? validateExplorationAuxiliaryWork(row) : validateAuxiliaryWork(row)))
}

function dispatchManifest(runDir, frozen, generation, sessionOwnerDir, explorationPrompt = '') {
  const outputPath = auxiliaryAttemptPath(runDir, frozen.aux_id, generation)
  const screenshotDir = sessionOwnerDir
    ? screenshotHopPaths({ sessionOwnerDir, runDir, kind: 'auxiliary', unitId: frozen.aux_id }).writeDir
    : undefined
  const request = { generation, ...structuredClone(frozen.lease_requirements ?? {}), dispatch: {
    agentName: 'qa-scenario-executor',
    args: { task: `${buildAuxiliaryPrompt(frozen, { runDir, generation, outputPath })}${explorationPrompt
      ? `\n${explorationPrompt}` : ''}`, output_file: outputPath },
    env: { QA_BROWSER_UNIT_ID: frozen.aux_id, QA_BROWSER_WORK_KIND: 'auxiliary',
      ...(screenshotDir ? { QA_BROWSER_SCREENSHOT_DIR: screenshotDir } : {}) },
  } }
  return {
    schema_version: 1,
    requests: [stampDispatchAttempt(request, { kind: 'auxiliary', unitId: frozen.aux_id,
      generation, runDir })],
  }
}

export function dispatchAuxiliaryWork(runDir, input, options = {}) {
  const prepare = () => prepareAuxiliaryWork(runDir, input, options)
  return input?.subtype === 'exploration' ? prepare()
    : withNamedRunLock(runDir, '.auxiliary-budget.lock', prepare, { preserveLiveOwner: true })
}

export function withReservedAuxiliaryBooking(runDir, auxiliary, generation, commitClaim, book) {
  if (!commitClaim) throw fail('AUXILIARY_BOOKING_CLAIM_REQUIRED', 'active commit claim required')
  return withCommitLock(runDir, () => withNamedRunLock(runDir, '.auxiliary-budget.lock', async () => {
    const budget = await readAuxiliaryBudget(runDir, auxiliary, await readManifestLog(runDir))
      .catch((error) => {
        if (error.message.includes('retired preparation cannot be replayed')) {
          throw fail('AUXILIARY_ATTEMPT_NOT_RESERVED', 'preparation was retired')
        }
        throw error
      })
    if (!budget.attempt || budget.generation !== generation) {
      throw fail('AUXILIARY_ATTEMPT_NOT_RESERVED', 'exact live reservation required')
    }
    return book()
  }, { preserveLiveOwner: true }), { claim: commitClaim })
}

async function prepareAuxiliaryWork(runDir, input, { sessionOwnerDir, retireReprobe, commitClaim, _afterRetirement } = {}) {
  const exploration = input?.subtype === 'exploration'
  const proposed = exploration ? validateExplorationAuxiliaryWork(input) : validateAuxiliaryWork(input)
  const rows = await readManifestLog(runDir)
  const existing = rows.find((row) => row.aux_id === proposed.aux_id)
  const frozen = existing ? (exploration ? validateExplorationAuxiliaryWork : validateAuxiliaryWork)(
    await readJson(frozenPath(runDir, proposed.aux_id), null)) : proposed
  if (existing && canonicalLeanJson(frozen) !== canonicalLeanJson(proposed)) {
    throw fail('AUXILIARY_MANIFEST_CONFLICT', `frozen auxiliary ${proposed.aux_id} differs`)
  }
  await readReadinessAuthority(runDir, frozen)
  if (!existing && !exploration) {
    await mkdir(dirname(manifestLog(runDir)), { recursive: true })
    await writeJsonAtomic(frozenPath(runDir, frozen.aux_id), frozen)
    await appendFile(manifestLog(runDir), canonicalLeanJson(frozen), 'utf8')
  }
  const explorationAuthority = exploration ? await assertPublishedExplorationAuxiliary(
    runDir, frozen).catch(() => { throw fail('AUXILIARY_SUBTYPE_UNSUPPORTED',
      'exploration lacks committed publication authority') }) : null
  if (exploration) await assertExplorationAdmission(runDir, explorationAuthority.pointer.base_policy_digest)
  const cumulative = exploration ? null : await readAuxiliaryBudget(runDir, frozen,
    existing ? rows : [...rows, frozen], { retireReprobe, commitClaim, _afterRetirement })
  const generation = explorationAuthority?.generation ?? cumulative.generation
  const charter = explorationAuthority?.charter
  if (exploration && (charter?.charter_id !== frozen.aux_id || charter.generation !== generation
      || charter.source_fingerprint !== frozen.source_fingerprint)) {
    throw fail('EXPLORATION_CHARTER_AUTHORITY_INVALID', 'frozen charter identity differs')
  }
  const explorationPrompt = charter ? buildCharterPrompt(charter, { runDir, generation }) : ''
  const manifest = dispatchManifest(runDir, frozen, generation, sessionOwnerDir, explorationPrompt)
  const manifestPath = join(runDir, 'dispatch', `auxiliary-${frozen.aux_id}.json`)
  await writeJsonAtomic(manifestPath, manifest)
  await reserveAttempt({ runDir, frozen, generation, sessionOwnerDir, explorationAuthority, cumulative, manifest })
  return {
    status: existing || exploration ? 'already_prepared' : 'prepared', aux_id: frozen.aux_id,
    scope: frozen.scope, proposal_digest: frozen.proposal_digest,
    source_fingerprint: frozen.source_fingerprint, generation, manifest_path: manifestPath,
    output_path: manifest.requests[0].dispatch.args.output_file,
  }
}

async function reserveAttempt({ runDir, frozen, generation, sessionOwnerDir, explorationAuthority, cumulative, manifest }) {
  const attemptPath = join(runDir, 'auxiliary', frozen.aux_id, 'attempts', String(generation), 'attempt.json')
  const previous = await readJson(attemptPath, null)
  const budget = explorationAuthority
    ? { deadline: explorationAuthority.budget.deadline,
      overall: { source: 'exploration/action-budgets', deadline: explorationAuthority.budget.deadline } }
    : await auxiliaryAttemptBudget(runDir, cumulative.seconds)
  if (previous) {
    if (!explorationAuthority && Date.parse(budget.deadline) < Date.parse(previous.deadline)) {
      await writeJsonAtomic(attemptPath, { ...previous, deadline: budget.deadline, budget_provenance: {
        ...previous.budget_provenance, overall_run_budget: budget.overall } })
    }
    return
  }
  await writeJsonAtomic(attemptPath, { schema_version: 'qbt-auxiliary-attempt/v1',
    aux_id: frozen.aux_id, generation, status: 'reserved', lease_requirements: frozen.lease_requirements,
    deadline: budget.deadline,
    budget_provenance: { auxiliary_limit_seconds: frozen.budgets.max_active_seconds,
      ...(!explorationAuthority ? { reserved_active_seconds: cumulative.seconds } : {}),
      overall_run_budget: budget.overall },
    output_path: manifest.requests[0].dispatch.args.output_file,
    ...(sessionOwnerDir ? { session_owner_dir: sessionOwnerDir } : {}) })
}

export async function assertKnownAuxiliary(runDir, auxId) {
  const manifest = await readJson(frozenPath(runDir, auxId), null)
  const known = manifest?.subtype === 'exploration'
    ? await assertPublishedExplorationAuxiliary(runDir, manifest).catch(() => null)
    : manifest ? { auxiliary: validateAuxiliaryWork(manifest) } : null
  if (!known || known.auxiliary.aux_id !== auxId) {
    throw fail('AUXILIARY_IDENTITY_UNKNOWN', `unregistered auxiliary ${auxId}`)
  }
  await readReadinessAuthority(runDir, known.auxiliary)
  return known.auxiliary
}

export async function publishAuxiliaryEffect(runDir, manifest, result, commitClaim) {
  if (!['readiness', 'diagnosis'].includes(manifest.subtype)) return
  const events = await readControllerEvents(runDir)
  if (events.some((event) => event.aux_id === result.aux_id && event.generation === result.generation
    && (event.type?.startsWith('prerequisite_') || event.type === 'diagnosis_observed'))) return
  if (manifest.subtype === 'diagnosis') {
    await appendControllerEvent(runDir, { type: 'diagnosis_observed', state: 'uncertain',
      aux_id: result.aux_id, generation: result.generation, scope: manifest.scope,
      reset_epoch: manifest.reset_epoch, observations: result.observations,
      evidence_refs: result.evidence_refs }, { commitClaim })
    return
  }
  const authority = await readReadinessAuthority(runDir, manifest)
  if (!authority) return
  const { requirement, policyFingerprint } = authority
  const passed = result.outcome === 'passed'
  await appendControllerEvent(runDir, { type: passed ? 'prerequisite_ready' : 'prerequisite_readiness_failed',
    successful: passed, state: passed ? 'ready' : 'confirmed', prerequisite_id: requirement.prerequisite_id,
    cause_class: passed ? null : requirement.cause_class ?? 'unresolved', scope: manifest.scope,
    reset_epoch: manifest.reset_epoch, source_fingerprint: manifest.source_fingerprint,
    policy_fingerprint: policyFingerprint,
    aux_id: result.aux_id, generation: result.generation, oracle: result.oracle ?? null,
    outcome: result.outcome, evidence_refs: result.evidence_refs }, { commitClaim })
}
