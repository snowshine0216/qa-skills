import { lstat, readFile, realpath } from 'node:fs/promises'
import { isAbsolute, join, normalize, relative, sep } from 'node:path'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { buildFindingsSummary } from '../unit-commit/findingsSummary.mjs'
import { listUnitDirNames } from '../unit-commit/unitContainer.mjs'
import { gateBehavioralFindingsByTriage, parseBehavioralFindings } from '../execution-control/liveProgress.mjs'
const errorDetail = (error) => `${error?.code ?? 'READ_ERROR'}: unable to read findings JSONL`, BEHAVIORAL_STATES = Object.freeze(['candidate', 'confirmed', 'inconclusive', 'disproved'])
const RISK_STATES = Object.freeze(['proposed', 'running', 'not_explored', 'blocked', 'inconclusive', 'budget_exhausted', 'cancelled', 'passed', 'finding'])
const behaviorStorePath = (runDir) => join(runDir, 'behavioral_findings.jsonl'), riskPath = (runDir) => join(runDir, 'reports', 'live_progress.json')
export function parseJsonlState(raw) {
  const state = String(raw ?? '').split('\n').reduce((acc, line, index) => {
    if (!line.trim()) return acc
    try {
      const value = JSON.parse(line)
      if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...acc, errors: [...acc.errors, `line ${index + 1}: expected a JSON object`] }
      return { ...acc, records: [...acc.records, value] }
    } catch { return { ...acc, errors: [...acc.errors, `line ${index + 1}: invalid JSON`] } }
  }, { records: [], errors: [] })
  return { ...state, status: state.errors.length > 0 ? 'malformed' : 'readable' }
}
async function readJsonlState(path, readText = readFile) {
  try {
    return parseJsonlState(await readText(path, 'utf8'))
  } catch (error) { return error?.code === 'ENOENT' ? { records: [], errors: [], status: 'absent' }
    : { records: [], errors: [errorDetail(error)], status: 'unreadable' } }
}
export async function readBehavioralFindingsArtifact(runDir, { readText = readFile } = {}) {
  const path = behaviorStorePath(runDir)
  let artifact, storeDigest = null, storeCursor = 0
  try {
    const raw = await readText(path, 'utf8'); storeDigest = sha256Bytes(raw); storeCursor = raw.split('\n').filter((line) => line.trim()).length
    const { availability, records, errors } = parseBehavioralFindings(raw).value
    const counts = availability === 'partial' && records.length === 0 ? null : Object.fromEntries(
      BEHAVIORAL_STATES.map((status) => [status, records.filter((record) => record.confirmation === status).length]))
    artifact = { availability, counts, records, errors, evidence_path: path }
  } catch (error) {
    artifact = error?.code === 'ENOENT' ? { availability: 'unavailable', counts: null, records: [], errors: [], evidence_path: path }
      : { availability: 'partial', counts: null, records: [], errors: [{ kind: 'unreadable', line: null, detail: error.message }], evidence_path: path }
  }
  const triagePath = join(runDir, 'defect_candidates_triage.json'); let report = null, reportState = 'missing'
  try { report = JSON.parse(await readText(triagePath, 'utf8')); reportState = 'available' }
  catch (error) { if (error?.code !== 'ENOENT') reportState = 'unreadable' }
  const gated = gateBehavioralFindingsByTriage(artifact, { report, reportState, storeDigest, storeCursor })
  return gated === artifact ? artifact : { ...gated, counts: null }
}
const emptyRisk = (availability, path, errors = []) => ({ availability, total: null, status_counts: null,
  records: [], time: { spent_seconds: null, outstanding_reserved_seconds: null, refunded_seconds: null, provenance: availability },
  actions: { used: null, limit: null, provenance: availability }, errors, evidence_path: path })
const validRiskRecord = (record) => record && RISK_STATES.includes(record.state)
  && typeof record.charter_id === 'string' && record.planned_credit === false
  && (record.evidence_refs === undefined || Array.isArray(record.evidence_refs))
const nonnegative = (value) => Number.isFinite(value) && value >= 0
const exactKeys = (value, keys) => JSON.stringify(Object.keys(value ?? {}).sort()) === JSON.stringify([...keys].sort())
const expectedSourcePath = (key) => {
  const fixed = { run: 'run.json', task: 'task.json', manifest: 'coverage_execution_manifest.json', controller: 'control/events.jsonl', risk_journal: 'exploration/risk_journal.jsonl', behavioral_triage: 'defect_candidates_triage.json' }
  if (fixed[key]) return fixed[key]
  const [kind, id] = key.split(':')
  return kind === 'exploration_pointer' ? `exploration/commits/${id}.json` : kind === 'exploration_charter' ? `exploration/charters/${id}.json` : kind === 'exploration_auxiliary' ? `auxiliary/${id}/manifest.json` : null
}
function sourceCursor(raw, path) {
  if (path.endsWith('.jsonl')) return raw.split('\n').filter(Boolean).length
  const value = JSON.parse(raw); return Array.isArray(value) ? value.length : Array.isArray(value?.events) ? value.events.length : null
}
async function exactNamedSource(runDir, key, source, root, readText) {
  if (!source || typeof source.path !== 'string' || isAbsolute(source.path) || normalize(source.path) !== source.path) return false
  const expected = expectedSourcePath(key)
  if (expected && source.path !== expected) return false
  if (key.startsWith('exploration_budget:')) {
    const id = key.split(':')[1], pointer = JSON.parse(await readText(join(runDir, `exploration/commits/${id}.json`), 'utf8'))
    if (source.path !== `exploration/action-budgets/${id}-${pointer.reservation_identity?.generation}.json`) return false
  }
  const path = join(runDir, source.path), info = await lstat(path).catch(() => null)
  if (source.state === 'missing') return info === null && source.digest === null && source.cursor === null
  if (source.state !== 'available' || !info?.isFile() || info.isSymbolicLink()) return false
  const resolved = await realpath(path), rel = relative(root, resolved)
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`)) return false
  const raw = await readText(path, 'utf8'); return source.digest === sha256Bytes(raw) && source.cursor === sourceCursor(raw, source.path)
}
async function boundLiveSource(runDir, live, readText) {
  const root = await realpath(runDir), named = Object.entries(live.source_versions ?? {}), statusSourceRequired = Object.hasOwn(live.source_versions ?? {}, 'behavioral_triage') || await readText(join(runDir, 'defect_candidates_triage.json'), 'utf8').then((raw) => JSON.parse(raw)?.behavioral_triage?.status !== undefined).catch((error) => error?.code !== 'ENOENT')
  const required = ['run', 'task', 'manifest', 'controller', 'risk_journal', ...(statusSourceRequired ? ['behavioral_triage'] : []), ...(live.exploration_risk?.records ?? []).flatMap((row) => ['exploration_pointer', 'exploration_charter', 'exploration_auxiliary', 'exploration_budget'].map((kind) => `${kind}:${row.charter_id}`))]
  const sourcesExact = required.every((key) => Object.hasOwn(live.source_versions ?? {}, key))
    && (live.exploration_risk?.availability !== 'available' || required.every((key) => live.source_versions[key].state === 'available'))
    && (await Promise.all(named.map(([key, source]) => exactNamedSource(runDir, key, source, root, readText)))).every(Boolean)
  const run = JSON.parse(await readText(join(runDir, 'run.json'), 'utf8'))
  const generated = Date.parse(live.generated_at), age = Date.now() - generated
  const controllerCursor = live.source_versions?.controller?.state === 'missing' ? 0 : live.source_versions?.controller?.cursor
  return live.schema_version === 'qbt-live-progress/v1' && live.run_identity?.run_id === run.run_id
    && sourcesExact && Number.isInteger(live.event_cursor) && live.event_cursor === controllerCursor
    && Number.isFinite(generated) && age >= -60_000 && age <= 5 * 60_000
}
async function confinedRiskRecords(runDir, rows) {
  if (!Array.isArray(rows)) return []
  const root = await realpath(runDir)
  const accepted = await Promise.all(rows.map(async (record) => {
    if (!validRiskRecord(record)) return null
    const refs = record.evidence_refs ?? []
    const exact = await Promise.all(refs.map(async (ref) => {
      if (typeof ref !== 'string' || !ref || isAbsolute(ref) || normalize(ref) !== ref) return false
      const path = join(runDir, ref), info = await lstat(path).catch(() => null)
      const resolved = info?.isFile() && !info.isSymbolicLink() ? await realpath(path).catch(() => null) : null
      const rel = resolved && relative(root, resolved)
      return Boolean(rel && rel !== '..' && !rel.startsWith(`..${sep}`))
    }))
    return exact.every(Boolean) ? record : null
  }))
  return accepted.filter(Boolean)
}
export async function readExplorationRiskArtifact(runDir, { readText = readFile } = {}) {
  const path = riskPath(runDir)
  try {
    const live = JSON.parse(await readText(path, 'utf8'))
    if (!await boundLiveSource(runDir, live, readText)) {
      return emptyRisk('partial', path, [{ kind: 'stale_projection' }])
    }
    const source = live.exploration_risk
    if (!source) return emptyRisk('unavailable', path)
    const records = await confinedRiskRecords(runDir, source.records)
    if (source.availability !== 'available') return { ...emptyRisk(
      ['partial', 'unavailable'].includes(source.availability) ? source.availability : 'partial',
      path, source.errors ?? []), records }
    const countsValid = exactKeys(source.status_counts, RISK_STATES) && RISK_STATES.every((state) => (
      Number.isInteger(source.status_counts[state]) && source.status_counts[state] >= 0))
    const time = source.time, actions = source.actions
    const exact = records.length === source.records?.length && source.total === records.length
      && countsValid && RISK_STATES.every((state) => source.status_counts[state]
        === records.filter((record) => record.state === state).length)
      && ['spent_seconds', 'outstanding_reserved_seconds', 'refunded_seconds']
        .every((field) => nonnegative(time?.[field]))
      && nonnegative(actions?.used) && nonnegative(actions?.limit) && actions.used <= actions.limit
      && time?.provenance === 'known' && actions?.provenance === 'known'
    return exact ? { ...structuredClone(source), errors: [], evidence_path: path }
      : emptyRisk('partial', path, [{ kind: 'invalid_projection' }])
  } catch (error) { return error?.code === 'ENOENT' ? emptyRisk('unavailable', path)
    : emptyRisk('partial', path, [{ kind: error instanceof SyntaxError ? 'corrupt' : 'unreadable', detail: error.message }]) }
}
async function collectUnits(runDir, container, unitType, readText) {
  const names = container === 'scenarios' ? await listUnitDirNames(runDir)
    : await import('node:fs/promises').then(({ readdir }) => readdir(join(runDir, container)).catch(() => []))
  return Promise.all(names.sort().map(async (unitId) => {
    const dir = join(runDir, container, unitId)
    const artifactPath = join(dir, 'findings.jsonl')
    const [meta, findings] = await Promise.all([readJson(join(dir, 'meta.json'), null), readJsonlState(artifactPath, readText)])
    const findingRows = findings.records
    if (!meta && findingRows.length === 0) return null
    return {
      unit_id: meta?.scenario_id ?? meta?.object_name ?? unitId,
      unit_type: unitType,
      declared_count: Number.isInteger(meta?.findings_captured) ? meta.findings_captured : findingRows.length,
      findings: findingRows,
      artifact_path: artifactPath,
    }
  })).then((rows) => rows.filter(Boolean))
}
async function collectLegacyUnits(runDir) {
  const { readdir } = await import('node:fs/promises')
  const names = await readdir(runDir).catch(() => [])
  const candidates = names.flatMap((name) => {
    const scenario = name.match(/^scenario_meta_(.+)\.json$/)
    if (scenario) return [{ name, unitId: scenario[1], unitType: 'scenario' }]
    const object = name.match(/^object_meta_(.+)\.json$/)
    return object ? [{ name, unitId: object[1], unitType: 'object' }] : []
  })
  return Promise.all(candidates.map(async ({ name, unitId, unitType }) => {
    const meta = await readJson(join(runDir, name), null)
    if (!meta) return null
    return {
      unit_id: meta.scenario_id ?? meta.object_name ?? unitId,
      unit_type: unitType,
      declared_count: Number.isInteger(meta.findings_captured) ? meta.findings_captured : 0,
      findings: [],
      artifact_path: join(runDir, name),
    }
  })).then((rows) => rows.filter(Boolean))
}
export async function writeFindingsSummaryArtifact(runDir, { readText = readFile } = {}) {
  const run = await readJson(join(runDir, 'run.json'), null)
  const consolidatedPath = run?.strategy_test_run_dir ? join(run.strategy_test_run_dir, 'findings.jsonl') : null
  const [scenarios, objects, legacy, authoritativeInput, behavioralFindings,
    explorationRisk] = await Promise.all([
    collectUnits(runDir, 'scenarios', 'scenario', readText),
    collectUnits(runDir, 'objects', 'object', readText),
    collectLegacyUnits(runDir),
    consolidatedPath
      ? readJsonlState(consolidatedPath, readText)
      : { records: [], errors: [], status: 'absent' },
    readBehavioralFindingsArtifact(runDir, { readText }),
    readExplorationRiskArtifact(runDir, { readText }),
  ])
  const containerIds = new Set([...scenarios, ...objects].map((unit) => unit.unit_id))
  const summary = { ...buildFindingsSummary({
    units: [...scenarios, ...objects, ...legacy.filter((unit) => !containerIds.has(unit.unit_id))],
    consolidatedFindings: authoritativeInput.records,
    consolidatedPath,
    authoritativeInput,
  }), behavioral_findings: behavioralFindings, exploration_risk: explorationRisk }
  await writeJson(join(runDir, 'findings_summary.json'), summary)
  return summary
}
