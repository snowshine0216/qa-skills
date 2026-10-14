import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, normalize, relative, sep } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { validateActionBudgetState } from '../run-reporting/usageTiming.mjs'
import { validateExplorationAuxiliaryWork } from './auxiliaryWork.mjs'
import { inspectBehavioralCandidates } from '../exploration/behavioralCandidate.mjs'
import { validateCharter } from '../exploration/charters.mjs'
import { validatePolicyCommitInputs } from './policyRepository.mjs'
import { validatePrerequisiteBindings } from './prerequisites.mjs'
import { validateDispatchIdentity } from '../dispatch-control/dispatchAttemptIdentity.mjs'
import { buildLiveProgress, gateBehavioralFindingsByTriage, parseBehavioralFindings } from './liveProgress.mjs'
import { enumerateFindingsContainer, readConfinedFindings } from './confinedFindingsRead.mjs'
import { blockerId } from './scopedAdmission.mjs'
import { latestBlockerRequestResolution } from './auxiliaryWork.mjs'
import { readRawCapabilityAdmissionSync, validateRawPolicyAuthoritySync } from './rawCapabilitySource.mjs'
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex'), sourceName = (runDir, path) => relative(runDir, path) || '.'
function confinedDigest(root, path) { try { const info = lstatSync(path), rel = relative(realpathSync(root), realpathSync(path)); return info.isFile() && !info.isSymbolicLink() && rel && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel) ? digest(readFileSync(path)) : null } catch { return null } }
const sourceMeta = (path, state = 'missing') => ({ path, state, digest: null, modified_at: null, cursor: null })
function readSource(runDir, path, { required = false, jsonl = false, parse } = {}) {
  const name = sourceName(runDir, path)
  let meta = sourceMeta(name)
  try {
    if (!existsSync(path)) return { value: null, error: required ? { source: name, kind: 'missing' } : null, meta }
    const stat = statSync(path), bytes = readFileSync(path)
    meta = { path: name, state: 'available', digest: digest(bytes), modified_at: stat.mtime.toISOString(), cursor: null }
    const raw = bytes.toString('utf8'), parsed = parse ? parse(raw) : null
    const value = parsed ? parsed.value : jsonl ? raw.split('\n').flatMap((line, index, lines) => {
      if (!line) return []
      try { return [JSON.parse(line)] } catch (error) {
        if (index === lines.length - 1 && !raw.endsWith('\n')) return []
        throw error
      }
    }) : JSON.parse(raw)
    const sample = jsonl || Array.isArray(value) ? value[0] : value, cursor = parsed?.cursor ?? (jsonl || Array.isArray(value) ? value.length : Array.isArray(value?.events) ? value.events.length : null)
    return { value, error: null, errors: parsed?.errors ?? [], meta: { ...meta, state: parsed?.state ?? meta.state, cursor, schema: parsed?.schema ?? sample?.schema_version ?? sample?.coverage_contract_version ?? null } }
  } catch (error) {
    const kind = error instanceof SyntaxError ? 'corrupt' : 'unreadable', sourceError = { source: name, kind, detail: error.message }
    return { value: parse ? { availability: 'partial', records: [], errors: [sourceError] } : null, error: sourceError, meta: { ...meta, state: kind } }
  }
}
const blockerAction = (events, id, causeClass, current) => {
  if (current.successful) return 'continue'
  if (current.request || events.some((event) => event.blocker_id === id && event.type === 'blocker_reprobe_requested')) return 'run_reprobe'
  if (events.some((event) => event.blocker_id === id && event.type === 'diagnosis_requested')) return 'diagnose_prerequisite'
  return ['unknown', 'unresolved'].includes(causeClass) ? 'diagnose_prerequisite' : 'repair_prerequisite'
}
const blockersFrom = (events, runId) => [...events.filter((event) => event.observation_kind === 'prerequisite_failure' && event.blocker_candidate).reduce((byId, event) => {
  const candidate = event.blocker_candidate, id = candidate.blocker_id ?? blockerId({ runId, scope: candidate.scope, prerequisiteId: candidate.prerequisite_id, resetEpoch: candidate.reset_epoch })
  const current = latestBlockerRequestResolution(events, { blocker_id: id, scope: candidate.scope, reset_epoch: candidate.reset_epoch }, { legacyPolicy: 'blocker-id' })
  const causeClass = candidate.cause_class ?? candidate.cause ?? 'unresolved', affected = Array.isArray(candidate.derived_hold_ids) ? candidate.derived_hold_ids : [], resolved = current.successful
  return byId.set(id, { blocker_id: id, prerequisite_id: candidate.prerequisite_id, cause_class: causeClass, scope: candidate.scope, reset_epoch: candidate.reset_epoch, source_unit_id: event.unit_id ?? null,
    state: resolved ? 'resolved' : current.request ? 'reprobe_requested' : 'confirmed', uncertainty: ['unknown', 'unresolved'].includes(causeClass) ? 'uncertain' : 'evidence_backed',
    provenance: 'controller_journal', affected_ids: affected, derived_hold_ids: affected, evidence_refs: event.evidence_refs ?? [], evidence: { refs: event.evidence_refs ?? [],
      summary: event.summary ?? null, source_fingerprint: event.source_fingerprint ?? null }, next_action: blockerAction(events, id, causeClass, current) })
}, new Map()).values()]
function readVersionInputs(runDir, manifestSource) {
  if (!manifestSource.value) return { version: manifestSource.error ? null : 1, journal: null, checkJournals: {}, sources: [], errors: [] }
  const version = manifestSource.value.coverage_contract_version
  if (version === 3) {
    const journal = readSource(runDir, join(runDir, 'coverage_v3_unit_journal.json'), { required: true }); return { version, journal: journal.value, checkJournals: {}, sources: [['unit_journal', journal]], errors: [journal.error].filter(Boolean) }
  }
  if (version === 2) {
    const entries = (manifestSource.value.execution_units ?? []).map((unit) => { const id = unit.id ?? unit.unit_id; return [id, readSource(runDir, join(runDir, 'scenarios', id, 'check_journal.json'))] })
    return { version, journal: null, checkJournals: Object.fromEntries(entries.map(([id, source]) => [id, source.value ?? []])),
      sources: entries.map(([id, source]) => [`check_journal:${id}`, source]), errors: entries.map(([, source]) => source.error).filter(Boolean) }
  }
  return { version, journal: null, checkJournals: {}, sources: [], errors: [ { source: 'coverage_execution_manifest.json', kind: 'unsupported_version', detail: String(version) }] }
}
function readV1Results(runDir, task) {
  const entries = (task?.scenarios ?? []).map((scenario) => [scenario.id, readSource(runDir, join(runDir, 'scenarios', scenario.id, 'result.json'))]); return { values: Object.fromEntries(entries.filter(([, source]) => source.value) .map(([id, source]) => [id, source.value])),
    sources: entries.map(([id, source]) => [`result:${id}`, source]), errors: entries.map(([, source]) => source.error).filter(Boolean) }
}
function trustedPolicyFile(root, path) { try { const rootInfo = lstatSync(root), info = lstatSync(path), lexical = relative(root, path), physical = relative(realpathSync(root), realpathSync(path)); return rootInfo.isDirectory() && !rootInfo.isSymbolicLink() && info.isFile() && !info.isSymbolicLink() && normalize(path) === path && lexical && !lexical.includes(sep) && physical === lexical ? path : false }
  catch (error) { return error.code === 'ENOENT' ? null : false } }
function readPolicy(runDir, manifest, task, runId) {
  const contextRoot = join(runDir, 'context'), pointerCandidate = join(contextRoot, 'execution_policy_commit.json'), pointerTrust = trustedPolicyFile(contextRoot, pointerCandidate)
  const pointer = pointerTrust === false ? { value: null, error: { source: 'context/execution_policy_commit.json', kind: 'invalid_policy_commit' }, meta: sourceMeta('context/execution_policy_commit.json', 'invalid_path') } : readSource(runDir, pointerCandidate)
  if (!pointer.value) return { mode: pointer.error ? 'unavailable' : 'legacy', state: pointer.error ? 'unavailable' : 'legacy', sources: [['policy_pointer', pointer]], errors: [pointer.error].filter(Boolean) }
  const preparedRoot = join(contextRoot, 'execution-policy-prepared'), resolve = (candidate) => { const path = typeof candidate === 'string' ? (isAbsolute(candidate) ? candidate : join(runDir, candidate)) : null; return path && trustedPolicyFile(preparedRoot, path) === path ? path : null }
  const policyPath = resolve(pointer.value.policy_path), bindingsPath = resolve(pointer.value.bindings_path)
  const confined = Boolean(policyPath && bindingsPath), policy = readSource(runDir, policyPath ?? join(runDir, '__invalid_policy__'), { required: true }), bindings = readSource(runDir, bindingsPath ?? join(runDir, '__invalid_bindings__'), { required: true })
  const digestsMatch = policy.meta.digest === pointer.value.policy_digest && bindings.meta.digest === pointer.value.bindings_digest, retained = ['committed', 'disabled', 'disabling'].includes(pointer.value.status)
  let inputsValid = false, typed = false
  try { validatePolicyCommitInputs(policy.value, bindings.value); inputsValid = policy.value.run_id === runId; const raw = inputsValid && pointer.value.publication_source === 'operator' && validateRawPolicyAuthoritySync(runDir, { manifest, policy: policy.value, bindings: bindings.value, task, currentRunId: runId }); if (inputsValid && !raw) validatePrerequisiteBindings(manifest, bindings.value, task?.scenarios ?? []); typed = inputsValid }
  catch { typed = false }
  const structural = pointer.value.schema_version === 'qbt-execution-policy-commit/v1' && ['automatic', 'operator'].includes(pointer.value.publication_source) && confined && retained && digestsMatch && inputsValid, valid = structural && typed
  const disabled = ['disabled', 'disabling'].includes(pointer.value.status)
  return { mode: valid ? (disabled ? 'off' : policy.value.mode) : 'unavailable', state: valid ? pointer.value.status : 'unavailable',
    committed: valid ? { pointer: pointer.value, policy: policy.value, bindings: bindings.value } : null, admissionCommitted: structural && pointer.value.publication_source === 'operator' ? { pointer: pointer.value, policy: policy.value, bindings: bindings.value } : null, sources: [['policy_pointer', pointer], ['policy', policy], ['bindings', bindings]],
    errors: [policy.error, bindings.error, valid ? null : { source: 'context/execution_policy_commit.json', kind: 'invalid_policy_commit' }].filter(Boolean) }
}
function readAuxiliary(runDir, io = { existsSync, readdirSync }) {
  const root = join(runDir, 'auxiliary'); if (!io.existsSync(root)) return { value: [], error: null }
  try {
    const value = io.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()) .map((entry) => {
      const result = readSource(runDir, join(root, entry.name, 'result.json')).value; return { aux_id: entry.name, status: result?.outcome ?? 'pending', attempted: result != null } })
    return { value, error: null }
  } catch (error) { return { value: [], error: { source: 'auxiliary', kind: error?.code === 'ENOENT' ? 'missing' : 'unreadable', detail: error.message } } }
}
const riskIdentity = (row) => ({ aux_id: row.charter_id, generation: row.generation, result_sha256: row.result_sha256 }), riskError = (source, kind) => ({ source, kind })
function bindingsMatch(auxiliary, bindings) {
  const parents = new Set(auxiliary.parent_planned_ids ?? []), rows = (bindings?.bindings ?? []).filter((row) => parents.has(row.unit_id)), requires = rows.flatMap((row) => row.requires ?? [])
  const ids = [...new Set(requires.map((row) => row.prerequisite_id))].sort(), leases = Object.assign({}, ...requires.map((row) => row.lease_requirements ?? {}))
  return rows.length === parents.size && canonicalLeanJson(ids) === canonicalLeanJson([...(auxiliary.body?.prerequisite_ids ?? [])].sort()) && canonicalLeanJson(leases) === canonicalLeanJson(auxiliary.lease_requirements ?? {})
}
function charterAuthority(auxiliary, generation) {
  const body = auxiliary?.body; return body && { aux_id: auxiliary.aux_id, run_id: auxiliary.run_id, generation, source_fingerprint: auxiliary.source_fingerprint, proposal_digest: auxiliary.proposal_digest, base_plan_digest: body.base_plan_digest, base_manifest_digest: body.base_manifest_digest,
    requirement_ids: body.parent_requirement_ids, prerequisite_ids: body.prerequisite_ids, scope: auxiliary.scope, reset_epoch: auxiliary.reset_epoch, fixture_lease: body.fixture_lease, lineage: body.lineage, risk_source: body.risk_source }
}
function readExplorationRisk(runDir, context) {
  const root = join(runDir, 'exploration', 'commits'), journal = readSource(runDir, join(runDir, 'exploration', 'risk_journal.jsonl'), { jsonl: true }); let names = []
  try { names = existsSync(root) ? readdirSync(root).filter((name) => name.endsWith('.json')) : [] }
  catch (error) { return { value: { availability: 'partial', records: [] }, sources: [['risk_journal', journal]], errors: [riskError('exploration/commits', error.code === 'ENOENT' ? 'missing' : 'unreadable')] } }
  const sources = [['risk_journal', journal]], errors = [journal.error].filter(Boolean), journalRows = (journal.value ?? []).filter((row) => row && typeof row === 'object' && !Array.isArray(row))
  if (journalRows.length !== (journal.value ?? []).length) errors.push(riskError('exploration/risk_journal.jsonl', 'invalid_record')); const records = names.flatMap((name) => {
    const id = name.slice(0, -5), pointer = readSource(runDir, join(root, name)), charter = readSource(runDir, join(runDir, 'exploration', 'charters', name))
    const auxiliary = readSource(runDir, join(runDir, 'auxiliary', id, 'manifest.json'))
    const generation = pointer.value?.reservation_identity?.generation, budget = readSource(runDir, join(runDir, 'exploration', 'action-budgets', `${id}-${generation}.json`))
    const result = readSource(runDir, join(runDir, 'auxiliary', id, 'result.json')), receipt = readSource(runDir, join(runDir, 'auxiliary', id, 'attempts', String(generation), 'terminal_actor_receipt.json'))
    sources.push([`exploration_pointer:${id}`, pointer], [`exploration_charter:${id}`, charter], [`exploration_auxiliary:${id}`, auxiliary], [`exploration_budget:${id}`, budget])
    let validBudget = null, validAuxiliary = null
    try { validBudget = validateActionBudgetState(budget.value) } catch { errors.push(riskError(`exploration/action-budgets/${id}-${generation}.json`, 'invalid_budget')) } try { validAuxiliary = validateExplorationAuxiliaryWork(auxiliary.value) } catch { errors.push(riskError(`auxiliary/${id}/manifest.json`, 'invalid_auxiliary')) }
    const authority = charterAuthority(validAuxiliary, generation)
    const exactPointer = validBudget && validAuxiliary && pointer.value?.schema_version === 'qbt-exploration-commit/v1' && pointer.value.aux_id === id && pointer.value.base_policy_digest === context.policy?.pointer?.policy_digest
      && pointer.value.charter_digest === charter.meta.digest && pointer.value.auxiliary_digest === auxiliary.meta.digest && pointer.value.proposal_digest === auxiliary.value?.proposal_digest
      && pointer.value.reservation_identity?.aux_id === id && /^[a-f0-9]{64}$/.test(pointer.value.reservation_identity?.reservation_digest ?? '')
      && pointer.value.reservation_identity.reservation_digest === validBudget.reservation_digest && pointer.value.reservation_identity.generation === validBudget.generation
      && context.policy?.policy?.mode === 'enforce' && context.policy.policy.budgets?.exploration === 1 && context.run?.run_id === validAuxiliary.run_id && context.policy.policy.run_id === validAuxiliary.run_id
      && context.policy.policy.plan_digest === validAuxiliary.body.base_plan_digest && context.policy.policy.manifest_digest === validAuxiliary.body.base_manifest_digest && context.manifestDigest === context.policy.policy.manifest_digest
      && charter.value?.charter_id === id && charter.value.generation === generation && charter.value.proposal_digest === validAuxiliary.proposal_digest && charter.value.source_fingerprint === validAuxiliary.source_fingerprint
      && bindingsMatch(validAuxiliary, context.policy.bindings) && validateCharter(charter.value, authority).valid
    const matchingRows = journalRows.filter((entry) => entry.charter_id === id && entry.generation === generation); if (matchingRows.length > 1) { errors.push(riskError('exploration/risk_journal.jsonl', 'conflicting_records')); return [] } const row = matchingRows[0]
    if (!exactPointer) { errors.push(riskError(`exploration/commits/${name}`, 'invalid_pointer')); return [] }
    if (charter.value?.applicability !== 'available') { if (row) { errors.push(riskError('exploration/risk_journal.jsonl', 'contradictory_record')); return [] } return [{ charter_id: id, state: 'not_explored', reason: charter.value.applicability_reason ?? 'applicability_unavailable', planned_credit: false, budget: validBudget }] }
    if (!row) {
      if (validBudget.status === 'reserved') return [{ charter_id: id, state: validBudget.browser_binding_state === 'bound' ? 'running' : 'proposed', reason: null, planned_credit: false, budget: validBudget }]
      errors.push(riskError('exploration/risk_journal.jsonl', 'terminal_record_missing')); return []
    }
    const candidates = inspectBehavioralCandidates(result.value, { runId: validAuxiliary.run_id, unitKind: 'auxiliary', unitId: id, generation, sourceFingerprint: validAuxiliary.source_fingerprint, scope: validAuxiliary.scope, evidencePrefix: `auxiliary/${id}/attempts/${generation}/`, requireExecutionAuthority: true })
    const expectedDisposition = result.value?.outcome === 'failed' ? (candidates.candidates.length ? 'finding' : 'inconclusive') : result.value?.outcome === 'passed' ? (charter.value.oracle?.source_ref && result.value.evidence_refs?.length > 0 && result.value.evidence_refs.every((ref) => confinedDigest(join(runDir, 'auxiliary', id, 'attempts', String(generation)), join(runDir, ref))) && result.value.positive_control?.passed === true && result.value.positive_control.evidence_refs?.length > 0 && result.value.positive_control.evidence_refs.every((ref) => result.value.evidence_refs.includes(ref)) ? 'passed' : 'inconclusive') : result.value?.outcome
    const resultExact = result.value?.schema_version === 'qbt-auxiliary-result/v1' && ['passed', 'failed', 'blocked', 'inconclusive', 'budget_exhausted', 'cancelled'].includes(result.value.outcome) && result.value.run_id === validAuxiliary.run_id && result.value.aux_id === id && result.value.generation === generation
      && result.value.proposal_digest === validAuxiliary.proposal_digest && result.value.source_fingerprint === validAuxiliary.source_fingerprint
      && canonicalLeanJson(result.value.scope) === canonicalLeanJson(validAuxiliary.scope) && result.value.reset_epoch === validAuxiliary.reset_epoch && candidates.failures.length === 0
      && (result.value.outcome !== 'passed' || canonicalLeanJson(result.value.oracle) === canonicalLeanJson(charter.value.oracle))
    let dispatch = null; try { dispatch = validateDispatchIdentity(receipt.value?.dispatch_identity) } catch { dispatch = null }
    const fullReceipt = receipt.value?.finished_at === result.value.finished_at && dispatch?.kind === 'auxiliary' && dispatch.unit_id === id && dispatch.generation === generation && Object.hasOwn(receipt.value ?? {}, 'actor')
      && Array.isArray(receipt.value?.screenshot_basenames) && Array.isArray(receipt.value?.screenshots) && receipt.value.screenshots.length === receipt.value.screenshot_basenames.length
      && receipt.value.screenshots.every((shot, index) => shot?.basename === receipt.value.screenshot_basenames[index] && /^[A-Za-z0-9._-]+$/.test(shot.basename) && !['.', '..'].includes(shot.basename) && /^[a-f0-9]{64}$/.test(shot.sha256 ?? '') && confinedDigest(join(runDir, 'auxiliary', id, 'screenshots'), join(runDir, 'auxiliary', id, 'screenshots', shot.basename)) === shot.sha256)
    const exactTerminal = resultExact && fullReceipt && row.schema_version === 'qbt-exploration-risk-disposition/v1' && row.disposition === expectedDisposition
      && row.record_id === digest(canonicalLeanJson(riskIdentity(row))) && row.planned_credit === false && row.result_sha256 === result.meta.digest && receipt.value?.schema_version === 'qbt-auxiliary-terminal-receipt/v1'
      && receipt.value.aux_id === id && receipt.value.generation === generation && receipt.value.outcome === result.value?.outcome && receipt.value.canonical_result_sha256 === row.result_sha256
      && row.outcome === result.value?.outcome && validBudget.status === 'settled' && validBudget.terminal_receipt_sha256 === receipt.meta.digest && canonicalLeanJson(row.evidence_refs) === canonicalLeanJson(result.value?.evidence_refs ?? [])
    if (!exactTerminal) { errors.push(riskError('exploration/risk_journal.jsonl', 'stale_record')); return [] }
    return [{ charter_id: id, state: row.disposition, reason: null, planned_credit: false, evidence_refs: row.evidence_refs ?? [], budget: validBudget }]
  })
  if (journalRows.some((row) => !names.includes(`${row.charter_id}.json`))) errors.push(riskError('exploration/risk_journal.jsonl', 'orphan_record')); const missing = journal.meta.state === 'missing', availability = errors.length ? 'partial' : missing ? (names.length ? 'partial' : 'unavailable') : 'available'
  return { value: { availability, records }, sources, errors }
}
const validSummaryUnit = (unit) => unit && typeof unit === 'object' && !Array.isArray(unit) && typeof unit.artifact_path === 'string'
const validSummaryShape = (source) => {
  if (source.meta.state !== 'available') return true
  const value = source.value; return value && typeof value === 'object' && !Array.isArray(value) && (value.units === undefined || (Array.isArray(value.units) && value.units.every(validSummaryUnit)))
}
function readCanonicalFindings(runDir, findingsIo) {
  const rawSummary = readConfinedFindings({ runDir, path: join(runDir, 'findings_summary.json'), source: 'findings_summary.json', kind: 'summary', format: 'json' }, { io: findingsIo })
  const invalidShape = !validSummaryShape(rawSummary)
  const summary = invalidShape ? { value: null, error: { source: 'findings_summary.json', kind: 'invalid_shape',
      detail: 'expected units to contain objects with string artifact_path' }, meta: { ...rawSummary.meta, state: 'invalid_shape' } } : rawSummary
  const declared = (summary.value?.units ?? []).map((unit) => unit.artifact_path).filter((path) => typeof path === 'string'), containers = ['scenarios', 'objects'].map((name) => enumerateFindingsContainer(runDir, name, { io: findingsIo })), discovered = containers.flatMap((container) => container.paths)
  const paths = [...[...declared, ...discovered].reduce((unique, path) => {
    const key = isAbsolute(path) ? path : join(runDir, path)
    return unique.has(key) ? unique : unique.set(key, path)
  }, new Map()).values()]
  const entries = paths.map((path) => [path, readConfinedFindings({ runDir, path, source: isAbsolute(path) ? sourceName(runDir, path) : path, kind: 'unit', format: 'jsonl', required: true }, { io: findingsIo })])
  return { value: { summary: summary.value, records: entries.flatMap(([, source]) => source.value ?? []) },
    sources: [['findings_summary', summary], ...entries.map(([path, source]) => [ `finding:${sourceName(runDir, isAbsolute(path) ? path : join(runDir, path))}`, source])],
    errors: [summary.error, ...containers.map((container) => container.error), ...entries.map(([, source]) => source.error)].filter(Boolean) }
}
export function collectLiveProgressInputs(runDir, { now = new Date().toISOString(), findingsIo, auxiliaryIo } = {}) {
  const task = readSource(runDir, join(runDir, 'task.json'), { required: true }), manifest = readSource(runDir, join(runDir, 'coverage_execution_manifest.json')), run = readSource(runDir, join(runDir, 'run.json'))
  const versionInputs = readVersionInputs(runDir, manifest), v1 = versionInputs.version === 1 ? readV1Results(runDir, task.value) : { values: {}, sources: [], errors: [] }
  const controller = readSource(runDir, join(runDir, 'control', 'events.jsonl'), { jsonl: true }), ticks = readSource(runDir, join(runDir, 'control', 'ticks.jsonl'), { jsonl: true })
  const findings = readCanonicalFindings(runDir, findingsIo), behavioral = readSource(runDir, join(runDir, 'behavioral_findings.jsonl'), { parse: parseBehavioralFindings })
  const behavioralTriage = readSource(runDir, join(runDir, 'defect_candidates_triage.json')), behavioralBase = behavioral.value ?? { availability: 'unavailable', records: [], errors: [] }
  const gatedBehavioral = gateBehavioralFindingsByTriage(behavioralBase, { report: behavioralTriage.value, reportState: behavioralTriage.meta.state, storeDigest: behavioral.meta.digest, storeCursor: behavioral.meta.cursor ?? 0 }), behavioralGateErrors = gatedBehavioral === behavioralBase ? [] : gatedBehavioral.errors
  const auxiliary = readAuxiliary(runDir, auxiliaryIo), lanes = readSource(runDir, join(runDir, 'context', 'lane_account_selection.json')), usage = readSource(runDir, join(runDir, 'run_usage.json'))
  const policy = readPolicy(runDir, manifest.value, task.value, run.value?.run_id ?? task.value?.run_id), exploration = readExplorationRisk(runDir, { policy: policy.committed, run: run.value, manifestDigest: manifest.meta.digest })
  const rawPolicy = readRawCapabilityAdmissionSync(runDir, { manifest: manifest.value, committed: policy.committed ?? policy.admissionCommitted })
  const named = [['task', task], ['run', run], ['manifest', manifest], ['controller', controller], ['ticks', ticks], ['lanes', lanes], ['usage', usage], ['behavioral_findings', behavioral], ['behavioral_triage', behavioralTriage], ...findings.sources, ...policy.sources, ...exploration.sources, ...versionInputs.sources, ...v1.sources]
  const events = controller.value ?? []; return { now, runId: task.value?.run_id ?? null, version: versionInputs.version, manifest: manifest.value, task: task.value, journal: versionInputs.journal, checkJournals: versionInputs.checkJournals, resultsById: v1.values, observations: events.filter((event) => event.observation_kind),
    blockers: blockersFrom(events, task.value?.run_id), ticks: ticks.value ?? [], auxiliary: auxiliary.value,
    findings: findings.value, behavioralFindings: { ...gatedBehavioral, evidence_path: join(runDir, 'behavioral_findings.jsonl') }, explorationRisk: exploration.value, lanes: lanes.value, usage: usage.value,
    policyState: policy.state === 'legacy' ? (rawPolicy.state ?? policy.state) : policy.state, policyMode: policy.mode === 'legacy' ? (rawPolicy.mode ?? policy.mode) : policy.mode,
    persistedControlState: run.value?.control_state, policyAdmission: rawPolicy.admission, sourceVersions: Object.fromEntries(named.map(([name, source]) => [name, source.meta])),
    eventCursor: controller.meta.cursor ?? 0, inputErrors: [task.error, run.error, manifest.error, controller.error, ticks.error, auxiliary.error, lanes.error, usage.error, rawPolicy.error, behavioral.error, behavioralTriage.error, ...(behavioral.errors ?? []).map((error) => ({ source: 'behavioral_findings.jsonl', ...error })), ...behavioralGateErrors.map((error) => ({ source: 'defect_candidates_triage.json', ...error })), ...findings.errors, ...policy.errors, ...exploration.errors, ...versionInputs.errors, ...v1.errors].filter(Boolean) }
}
export const readLiveProgress = (runDir, options) => buildLiveProgress(collectLiveProgressInputs(runDir, options))
export const persistLiveProgress = async (runDir, { now = new Date().toISOString() } = {}) => { const projection = readLiveProgress(runDir, { now }); await writeJsonAtomic(join(runDir, 'reports', 'live_progress.json'), projection); return projection }
