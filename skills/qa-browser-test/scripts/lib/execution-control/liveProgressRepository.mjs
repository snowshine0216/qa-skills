import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { buildLiveProgress } from './liveProgress.mjs'
import { enumerateFindingsContainer, readConfinedFindings } from './confinedFindingsRead.mjs'
import { blockerId } from './scopedAdmission.mjs'
import { latestBlockerRequestResolution } from './auxiliaryWork.mjs'
import { readRawCapabilityAdmissionSync } from './rawCapabilitySource.mjs'
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const sourceName = (runDir, path) => relative(runDir, path) || '.'
const sourceMeta = (path, state = 'missing') => ({ path, state, digest: null, modified_at: null, cursor: null })
function readSource(runDir, path, { required = false, jsonl = false } = {}) {
  const name = sourceName(runDir, path)
  let meta = sourceMeta(name)
  try {
    if (!existsSync(path)) return { value: null, error: required ? { source: name, kind: 'missing' } : null,
      meta }
    const stat = statSync(path)
    const bytes = readFileSync(path)
    meta = { path: name, state: 'available', digest: digest(bytes), modified_at: stat.mtime.toISOString(), cursor: null }
    const raw = bytes.toString('utf8')
    const value = jsonl ? raw.split('\n').flatMap((line, index, lines) => {
      if (!line) return []
      try { return [JSON.parse(line)] } catch (error) {
        if (index === lines.length - 1 && !raw.endsWith('\n')) return []
        throw error
      }
    }) : JSON.parse(raw)
    const sample = jsonl || Array.isArray(value) ? value[0] : value
    const cursor = jsonl || Array.isArray(value) ? value.length : Array.isArray(value?.events) ? value.events.length : null
    return { value, error: null, meta: { ...meta, cursor,
      schema: sample?.schema_version ?? sample?.coverage_contract_version ?? null } }
  } catch (error) {
    const kind = error instanceof SyntaxError ? 'corrupt' : 'unreadable'
    return { value: null, error: { source: name, kind, detail: error.message },
      meta: { ...meta, state: kind } }
  }
}
const blockerAction = (events, id, causeClass, current) => {
  const resolved = current.successful
  if (resolved) return 'continue'
  if (current.request || events.some((event) => event.blocker_id === id
    && event.type === 'blocker_reprobe_requested')) return 'run_reprobe'
  if (events.some((event) => event.blocker_id === id && event.type === 'diagnosis_requested')) return 'diagnose_prerequisite'
  return ['unknown', 'unresolved'].includes(causeClass) ? 'diagnose_prerequisite' : 'repair_prerequisite'
}
const blockersFrom = (events, runId) => [...events.filter((event) => (
  event.observation_kind === 'prerequisite_failure' && event.blocker_candidate
)).reduce((byId, event) => {
  const candidate = event.blocker_candidate
  const id = candidate.blocker_id ?? blockerId({ runId, scope: candidate.scope,
    prerequisiteId: candidate.prerequisite_id, resetEpoch: candidate.reset_epoch })
  const current = latestBlockerRequestResolution(events, { blocker_id: id,
    scope: candidate.scope, reset_epoch: candidate.reset_epoch }, { legacyPolicy: 'blocker-id' })
  const causeClass = candidate.cause_class ?? candidate.cause ?? 'unresolved'
  const affected = Array.isArray(candidate.derived_hold_ids) ? candidate.derived_hold_ids : []
  const resolved = current.successful
  return byId.set(id, { blocker_id: id, prerequisite_id: candidate.prerequisite_id,
    cause_class: causeClass, scope: candidate.scope, reset_epoch: candidate.reset_epoch, source_unit_id: event.unit_id ?? null,
    state: resolved ? 'resolved' : current.request ? 'reprobe_requested' : 'confirmed',
    uncertainty: ['unknown', 'unresolved'].includes(causeClass) ? 'uncertain' : 'evidence_backed',
    provenance: 'controller_journal', affected_ids: affected, derived_hold_ids: affected,
    evidence_refs: event.evidence_refs ?? [], evidence: { refs: event.evidence_refs ?? [],
      summary: event.summary ?? null, source_fingerprint: event.source_fingerprint ?? null },
    next_action: blockerAction(events, id, causeClass, current) })
}, new Map()).values()]
function readVersionInputs(runDir, manifestSource) {
  if (!manifestSource.value) return { version: manifestSource.error ? null : 1, journal: null,
    checkJournals: {}, sources: [], errors: [] }
  const version = manifestSource.value.coverage_contract_version
  if (version === 3) {
    const journal = readSource(runDir, join(runDir, 'coverage_v3_unit_journal.json'), { required: true })
    return { version, journal: journal.value, checkJournals: {}, sources: [['unit_journal', journal]],
      errors: [journal.error].filter(Boolean) }
  }
  if (version === 2) {
    const entries = (manifestSource.value.execution_units ?? []).map((unit) => {
      const id = unit.id ?? unit.unit_id
      return [id, readSource(runDir, join(runDir, 'scenarios', id, 'check_journal.json'))]
    })
    return { version, journal: null,
      checkJournals: Object.fromEntries(entries.map(([id, source]) => [id, source.value ?? []])),
      sources: entries.map(([id, source]) => [`check_journal:${id}`, source]),
      errors: entries.map(([, source]) => source.error).filter(Boolean) }
  }
  return { version, journal: null, checkJournals: {}, sources: [],
    errors: [{ source: 'coverage_execution_manifest.json', kind: 'unsupported_version', detail: String(version) }] }
}
function readV1Results(runDir, task) {
  const entries = (task?.scenarios ?? []).map((scenario) => [scenario.id,
    readSource(runDir, join(runDir, 'scenarios', scenario.id, 'result.json'))])
  return { values: Object.fromEntries(entries.filter(([, source]) => source.value)
    .map(([id, source]) => [id, source.value])),
  sources: entries.map(([id, source]) => [`result:${id}`, source]),
  errors: entries.map(([, source]) => source.error).filter(Boolean) }
}
function readPolicy(runDir) {
  const pointer = readSource(runDir, join(runDir, 'context', 'execution_policy_commit.json'))
  if (!pointer.value) return { mode: pointer.error ? 'unavailable' : 'legacy',
    state: pointer.error ? 'unavailable' : 'legacy', sources: [['policy_pointer', pointer]],
    errors: [pointer.error].filter(Boolean) }
  const resolve = (candidate, fallback) => typeof candidate === 'string'
    ? (isAbsolute(candidate) ? candidate : join(runDir, candidate)) : join(runDir, fallback)
  const policyPath = resolve(pointer.value.policy_path, '__missing_policy__')
  const bindingsPath = resolve(pointer.value.bindings_path, '__missing_bindings__')
  const policy = readSource(runDir, policyPath, { required: true })
  const bindings = readSource(runDir, bindingsPath, { required: true })
  const digestsMatch = policy.meta.digest === pointer.value.policy_digest
    && bindings.meta.digest === pointer.value.bindings_digest
  const retained = ['committed', 'disabled', 'disabling'].includes(pointer.value.status)
  const valid = retained && digestsMatch && ['off', 'observe', 'enforce'].includes(policy.value?.mode)
  const disabled = ['disabled', 'disabling'].includes(pointer.value.status)
  return { mode: valid ? (disabled ? 'off' : policy.value.mode) : 'unavailable',
    state: valid ? pointer.value.status : 'unavailable',
    committed: valid ? { pointer: pointer.value, policy: policy.value, bindings: bindings.value } : null,
    sources: [['policy_pointer', pointer], ['policy', policy], ['bindings', bindings]],
    errors: [policy.error, bindings.error, valid ? null : { source: 'context/execution_policy_commit.json',
      kind: 'invalid_policy_commit' }].filter(Boolean) }
}
function readAuxiliary(runDir, io = { existsSync, readdirSync }) {
  const root = join(runDir, 'auxiliary')
  if (!io.existsSync(root)) return { value: [], error: null }
  try {
    const value = io.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory())
      .map((entry) => {
        const result = readSource(runDir, join(root, entry.name, 'result.json')).value
        return { aux_id: entry.name, status: result?.outcome ?? 'pending', attempted: result != null }
      })
    return { value, error: null }
  } catch (error) {
    return { value: [], error: { source: 'auxiliary', kind: error?.code === 'ENOENT' ? 'missing' : 'unreadable',
      detail: error.message } }
  }
}
const validSummaryUnit = (unit) => unit && typeof unit === 'object' && !Array.isArray(unit)
  && typeof unit.artifact_path === 'string'
const validSummaryShape = (source) => {
  if (source.meta.state !== 'available') return true
  const value = source.value
  return value && typeof value === 'object' && !Array.isArray(value)
    && (value.units === undefined || (Array.isArray(value.units) && value.units.every(validSummaryUnit)))
}
function readCanonicalFindings(runDir, findingsIo) {
  const rawSummary = readConfinedFindings({ runDir, path: join(runDir, 'findings_summary.json'),
    source: 'findings_summary.json', kind: 'summary', format: 'json' }, { io: findingsIo })
  const invalidShape = !validSummaryShape(rawSummary)
  const summary = invalidShape ? { value: null,
    error: { source: 'findings_summary.json', kind: 'invalid_shape',
      detail: 'expected units to contain objects with string artifact_path' },
    meta: { ...rawSummary.meta, state: 'invalid_shape' } } : rawSummary
  const declared = (summary.value?.units ?? []).map((unit) => unit.artifact_path)
    .filter((path) => typeof path === 'string')
  const containers = ['scenarios', 'objects'].map((name) => enumerateFindingsContainer(runDir, name,
    { io: findingsIo }))
  const discovered = containers.flatMap((container) => container.paths)
  const paths = [...[...declared, ...discovered].reduce((unique, path) => {
    const key = isAbsolute(path) ? path : join(runDir, path)
    return unique.has(key) ? unique : unique.set(key, path)
  }, new Map()).values()]
  const entries = paths.map((path) => [path, readConfinedFindings({ runDir, path,
    source: isAbsolute(path) ? sourceName(runDir, path) : path, kind: 'unit', format: 'jsonl', required: true },
  { io: findingsIo })])
  return { value: { summary: summary.value, records: entries.flatMap(([, source]) => source.value ?? []) },
    sources: [['findings_summary', summary], ...entries.map(([path, source]) => [
      `finding:${sourceName(runDir, isAbsolute(path) ? path : join(runDir, path))}`, source])],
    errors: [summary.error, ...containers.map((container) => container.error),
      ...entries.map(([, source]) => source.error)].filter(Boolean) }
}
export function collectLiveProgressInputs(runDir, { now = new Date().toISOString(), findingsIo, auxiliaryIo } = {}) {
  const task = readSource(runDir, join(runDir, 'task.json'), { required: true })
  const manifest = readSource(runDir, join(runDir, 'coverage_execution_manifest.json'))
  const run = readSource(runDir, join(runDir, 'run.json'))
  const versionInputs = readVersionInputs(runDir, manifest)
  const v1 = versionInputs.version === 1 ? readV1Results(runDir, task.value) : { values: {}, sources: [], errors: [] }
  const controller = readSource(runDir, join(runDir, 'control', 'events.jsonl'), { jsonl: true })
  const ticks = readSource(runDir, join(runDir, 'control', 'ticks.jsonl'), { jsonl: true })
  const findings = readCanonicalFindings(runDir, findingsIo)
  const auxiliary = readAuxiliary(runDir, auxiliaryIo)
  const lanes = readSource(runDir, join(runDir, 'context', 'lane_account_selection.json'))
  const usage = readSource(runDir, join(runDir, 'run_usage.json'))
  const policy = readPolicy(runDir)
  const rawPolicy = readRawCapabilityAdmissionSync(runDir, { manifest: manifest.value, committed: policy.committed })
  const named = [['task', task], ['run', run], ['manifest', manifest], ['controller', controller], ['ticks', ticks],
    ['lanes', lanes], ['usage', usage], ...findings.sources, ...policy.sources, ...versionInputs.sources, ...v1.sources]
  const events = controller.value ?? []; return { now, runId: task.value?.run_id ?? null,
    version: versionInputs.version, manifest: manifest.value,
    task: task.value, journal: versionInputs.journal, checkJournals: versionInputs.checkJournals,
    resultsById: v1.values, observations: events.filter((event) => event.observation_kind),
    blockers: blockersFrom(events, task.value?.run_id), ticks: ticks.value ?? [], auxiliary: auxiliary.value,
    findings: findings.value, lanes: lanes.value, usage: usage.value, policyState: policy.state === 'legacy' ? (rawPolicy.state ?? policy.state) : policy.state,
    policyMode: policy.mode === 'legacy' ? (rawPolicy.mode ?? policy.mode) : policy.mode,
    persistedControlState: run.value?.control_state, policyAdmission: rawPolicy.admission,
    sourceVersions: Object.fromEntries(named.map(([name, source]) => [name, source.meta])),
    eventCursor: controller.meta.cursor ?? 0,
    inputErrors: [task.error, run.error, manifest.error, controller.error, ticks.error, auxiliary.error, lanes.error, usage.error,
      rawPolicy.error, ...findings.errors, ...policy.errors, ...versionInputs.errors, ...v1.errors].filter(Boolean) }
}
export const readLiveProgress = (runDir, options) => buildLiveProgress(collectLiveProgressInputs(runDir, options))
export const persistLiveProgress = async (runDir, { now = new Date().toISOString() } = {}) => { const projection = readLiveProgress(runDir, { now }); await writeJsonAtomic(join(runDir, 'reports', 'live_progress.json'), projection); return projection }
