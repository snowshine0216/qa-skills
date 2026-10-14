import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { assertPublishedExplorationAuxiliary, validateAuxiliaryWork,
  validateExplorationAuxiliaryWork, auxiliaryAttemptPath } from './auxiliaryWork.mjs'
import { buildAuxiliaryPrompt } from './auxiliaryPrompt.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { stampDispatchAttempt } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { screenshotHopPaths } from '../unit-commit/screenshotHop.mjs'
import { appendControllerEvent, readControllerEvents } from './controllerRepository.mjs'
import { readCommittedExecutionPolicy } from './policyRepository.mjs'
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
  return raw.split('\n').filter(Boolean).map(JSON.parse)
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

async function nextGeneration(runDir, frozen, rows) {
  const events = await readEvents(runDir)
  const scopeIds = new Set(rows.filter((row) => row.subtype === frozen.subtype
    && row.reset_epoch === frozen.reset_epoch
    && canonicalLeanJson(row.scope) === canonicalLeanJson(frozen.scope)).map((row) => row.aux_id))
  scopeIds.add(frozen.aux_id)
  const starts = events.filter((event) => event.kind === 'object_start'
    && event.unit_kind === 'auxiliary' && scopeIds.has(event.object_name))
  const latest = starts.filter((event) => event.object_name === frozen.aux_id).at(-1)
  const terminal = latest && events.some((event) => event.kind === 'object_end'
    && event.object_name === frozen.aux_id && event.attempt === latest.attempt)
  if (latest && !terminal) return latest.attempt
  const generation = starts.length + 1
  if (generation > frozen.budgets.max_attempts) throw fail('AUXILIARY_BUDGET_EXHAUSTED', 'attempt budget exhausted')
  return generation
}

async function attemptBudget(runDir, maxActiveSeconds) {
  const [run, task] = await Promise.all([
    readJson(join(runDir, 'run.json'), {}), readJson(join(runDir, 'task.json'), {}),
  ])
  const authorities = [['run.json.deadline', run.deadline], ['run.json.budget_deadline', run.budget_deadline],
    ['task.json.deadline', task.deadline], ['task.json.budget_deadline', task.budget_deadline]]
    .filter(([, value]) => Number.isFinite(Date.parse(value)))
    .map(([source, value]) => ({ source, deadline: new Date(Date.parse(value)).toISOString() }))
    .sort((left, right) => Date.parse(left.deadline) - Date.parse(right.deadline))
  const auxiliaryDeadline = new Date(Date.now() + maxActiveSeconds * 1000).toISOString()
  const authority = authorities[0]
  if (!authority || Date.parse(auxiliaryDeadline) <= Date.parse(authority.deadline)) {
    return { deadline: auxiliaryDeadline, overall: authority ?? 'unavailable' }
  }
  return { deadline: authority.deadline, overall: authority }
}

export async function dispatchAuxiliaryWork(runDir, input, { sessionOwnerDir } = {}) {
  const exploration = input?.subtype === 'exploration'
  const proposed = exploration ? validateExplorationAuxiliaryWork(input) : validateAuxiliaryWork(input)
  const rows = await readManifestLog(runDir)
  const existing = rows.find((row) => row.aux_id === proposed.aux_id)
  const frozen = existing ? (exploration ? validateExplorationAuxiliaryWork : validateAuxiliaryWork)(
    await readJson(frozenPath(runDir, proposed.aux_id), null)) : proposed
  if (existing && canonicalLeanJson(frozen) !== canonicalLeanJson(proposed)) {
    throw fail('AUXILIARY_MANIFEST_CONFLICT', `frozen auxiliary ${proposed.aux_id} differs`)
  }
  if (!existing && !exploration) {
    await mkdir(dirname(manifestLog(runDir)), { recursive: true })
    await writeJsonAtomic(frozenPath(runDir, frozen.aux_id), frozen)
    await appendFile(manifestLog(runDir), canonicalLeanJson(frozen), 'utf8')
  }
  const explorationAuthority = exploration ? await assertPublishedExplorationAuxiliary(
    runDir, frozen).catch(() => { throw fail('AUXILIARY_SUBTYPE_UNSUPPORTED',
      'exploration lacks committed publication authority') }) : null
  if (exploration) await assertExplorationAdmission(runDir, explorationAuthority.pointer.base_policy_digest)
  const generation = explorationAuthority?.generation ?? await nextGeneration(runDir, frozen, existing ? rows : [...rows, frozen])
  const charter = explorationAuthority?.charter
  if (exploration && (charter?.charter_id !== frozen.aux_id || charter.generation !== generation
      || charter.source_fingerprint !== frozen.source_fingerprint)) {
    throw fail('EXPLORATION_CHARTER_AUTHORITY_INVALID', 'frozen charter identity differs')
  }
  const explorationPrompt = charter ? buildCharterPrompt(charter, { runDir, generation }) : ''
  const manifest = dispatchManifest(runDir, frozen, generation, sessionOwnerDir, explorationPrompt)
  const manifestPath = join(runDir, 'dispatch', `auxiliary-${frozen.aux_id}.json`)
  await writeJsonAtomic(manifestPath, manifest)
  const attemptPath = join(runDir, 'auxiliary', frozen.aux_id, 'attempts', String(generation), 'attempt.json')
  if (!await readJson(attemptPath, null)) {
    const budget = explorationAuthority
      ? { deadline: explorationAuthority.budget.deadline,
        overall: { source: 'exploration/action-budgets', deadline: explorationAuthority.budget.deadline } }
      : await attemptBudget(runDir, frozen.budgets.max_active_seconds)
    await writeJsonAtomic(attemptPath, { schema_version: 'qbt-auxiliary-attempt/v1',
      aux_id: frozen.aux_id, generation, status: 'reserved', lease_requirements: frozen.lease_requirements,
      deadline: budget.deadline,
      budget_provenance: { auxiliary_limit_seconds: frozen.budgets.max_active_seconds,
        overall_run_budget: budget.overall },
      output_path: manifest.requests[0].dispatch.args.output_file,
      ...(sessionOwnerDir ? { session_owner_dir: sessionOwnerDir } : {}) })
  }
  return {
    status: existing || exploration ? 'already_prepared' : 'prepared', aux_id: frozen.aux_id,
    scope: frozen.scope, proposal_digest: frozen.proposal_digest,
    source_fingerprint: frozen.source_fingerprint, generation, manifest_path: manifestPath,
    output_path: manifest.requests[0].dispatch.args.output_file,
  }
}

export async function assertKnownAuxiliary(runDir, auxId) {
  const manifest = await readJson(frozenPath(runDir, auxId), null)
  const known = manifest?.subtype === 'exploration'
    ? await assertPublishedExplorationAuxiliary(runDir, manifest).catch(() => null)
    : manifest ? { auxiliary: validateAuxiliaryWork(manifest) } : null
  if (!known || known.auxiliary.aux_id !== auxId) {
    throw fail('AUXILIARY_IDENTITY_UNKNOWN', `unregistered auxiliary ${auxId}`)
  }
  return known.auxiliary
}

async function prerequisiteAuthority(runDir, manifest) {
  const committed = await readCommittedExecutionPolicy(runDir)
  if (!committed) return null
  const matches = committed?.bindings.bindings.flatMap((binding) => (
    manifest.parent_planned_ids.includes(binding.unit_id) ? binding.requires ?? [] : []
  )).filter((requirement) => requirement.readiness_probe
    && canonicalLeanJson(requirement.scope) === canonicalLeanJson(manifest.scope)
    && (requirement.reset_epoch ?? 'initial') === manifest.reset_epoch)
  const [first] = matches ?? []
  if (!first || matches.some((item) => item.prerequisite_id !== first.prerequisite_id)) {
    throw fail('AUXILIARY_READINESS_AUTHORITY_INVALID', 'parent bindings do not name one prerequisite')
  }
  return { requirement: first, policyFingerprint: committed.policy.manifest_digest }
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
  const authority = await prerequisiteAuthority(runDir, manifest)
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
