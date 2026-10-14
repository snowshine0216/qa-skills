import { access, appendFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { computeBehavioralFingerprint } from '../defect-detection/defectFingerprint.mjs'
import { inspectBehavioralCandidates } from './behavioralCandidate.mjs'
import { listUnitDirNames } from '../unit-commit/unitContainer.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { invalidStoredSources, readBehavioralStore, reconcileBehavioralDispositions } from './behavioralDisposition.mjs'
import { inspectBehavioralAuxiliary } from './behavioralAuxiliarySources.mjs'
import { inspectBehavioralScenarioAttempts, scenarioGenerationKey } from './behavioralScenarioSources.mjs'
export { confirmBehavioralFinding, disproveBehavioralFinding } from './behavioralDisposition.mjs'
export const BEHAVIORAL_FINDINGS_FILENAME = 'behavioral_findings.jsonl'
const SCHEMA = 'qbt-behavioral-finding/v1', behavioralIdentity = (value) => [value?.expected_behavior, value?.observed_behavior, value?.oracle]
const sourceKey = (source, behavior = null) => canonicalLeanJson([source.candidate_source, source.execution, behavioralIdentity(behavior)])
const inspectedSourceKey = (source) => sourceKey({ candidate_source: source.candidate.source,
  execution: source.candidate.execution }, source.candidate)
const failure = (code, detail, resultPath = null) => ({ code, detail, result_path: resultPath })
function disposition(source) {
  if (source.dispositionReason) return ['inconclusive', source.dispositionReason]
  if (source.authorityState === 'invalid') return ['inconclusive', 'source_authority_invalid']
  if (!source.authoritativeScope) return ['inconclusive', 'scope_authority_missing']
  if (canonicalLeanJson(source.candidate.scope) !== canonicalLeanJson(source.authoritativeScope)) return ['inconclusive', 'scope_authority_mismatch']
  if (source.evidenceMissing) return ['inconclusive', 'evidence_missing']
  return ['candidate', null]
}
function findingFrom(source, detectedAt) {
  const candidate = source.candidate
  const identityScope = source.authoritativeScope ?? { unknown_execution: candidate.execution }
  const [confirmation, dispositionReason] = disposition(source)
  return {
    schema_version: SCHEMA, fingerprint: source.priorFingerprint ?? computeBehavioralFingerprint(candidate, identityScope),
    source: candidate.source, oracle: structuredClone(candidate.oracle),
    expected_behavior: candidate.expected_behavior, observed_behavior: candidate.observed_behavior,
    reproduction_steps: structuredClone(candidate.reproduction_steps), scope: source.authoritativeScope,
    claimed_scope: structuredClone(candidate.scope), confirmation,
    ...(source.scopeProvenance ? { scope_provenance: source.scopeProvenance } : {}), ...(dispositionReason ? { disposition_reason: dispositionReason } : {}),
    occurrences: 1, sources: [{ candidate_source: candidate.source, execution: structuredClone(candidate.execution), source_authority_state: source.authorityState, evidence_refs: structuredClone(candidate.evidence_refs), result_path: source.resultPath }],
    first_detected_at: detectedAt, last_detected_at: detectedAt }
}
function mergeFinding(left, right, { simultaneous = false } = {}) {
  const sources = new Map(left.sources.map((source) => [sourceKey(source), source]))
  right.sources.forEach((source) => sources.set(sourceKey(source), source))
  const mergedSources = [...sources.values()]
  const invalid = mergedSources.some((source) => source.source_authority_state === 'invalid')
  const parent = [left, right].find((item) => ['confirmed', 'disproved'].includes(item.confirmation))
  const recovered = left.confirmation === 'inconclusive' && right.confirmation === 'candidate'
  const degraded = right.confirmation === 'inconclusive' ? right
    : simultaneous && left.confirmation === 'inconclusive' ? left : null
  const chosen = invalid ? degraded
    ?? { confirmation: 'inconclusive', disposition_reason: 'source_authority_invalid' }
    : degraded ?? parent ?? (recovered ? right : null) ?? left
  const { disposition_reason: _reason, confirmation_evidence: _confirmation, disposition_evidence: _disposition, ...base } = left
  const terminalEvidence = chosen.confirmation === 'confirmed' ? { confirmation_evidence: chosen.confirmation_evidence }
    : chosen.confirmation === 'disproved' ? { disposition_evidence: chosen.disposition_evidence } : {}
  return { ...base, confirmation: chosen.confirmation, ...terminalEvidence, ...(chosen.disposition_reason ? { disposition_reason: chosen.disposition_reason } : {}),
    occurrences: mergedSources.length, sources: mergedSources, last_detected_at: right.last_detected_at }
}
export function triageBehavioralCandidates(inputs, { detectedAt = nowIso() } = {}) {
  const inspected = inputs.map((input, index) => {
    const source = input?.candidate ? input : { candidate: input }
    const result = inspectBehavioralCandidates({ behavioral_candidates: [source.candidate] })
    return result.failures.length > 0 ? { failure: { ...result.failures[0], source_index: index } } : { finding: findingFrom(source, detectedAt) }
  })
  const found = inspected.flatMap((item) => item.finding ? [item.finding] : [])
  const findings = [...new Map(found.map((item) => [item.fingerprint, item])).values()]
  const grouped = findings.map((finding) => found.filter((item) => item.fingerprint === finding.fingerprint)
    .reduce((left, right) => mergeFinding(left, right, { simultaneous: true })))
  return { findings: grouped, failures: inspected.flatMap((item) => item.failure ? [item.failure] : []) }
}
async function exists(path) { try { await access(path); return true } catch { return false } }
async function directoryNames(path) { try { return (await readdir(path, { withFileTypes: true })).filter((item) => item.isDirectory()).map((item) => item.name) }
  catch (error) { if (error.code === 'ENOENT') return []; throw error } }
const sourceGenerationKey = (source) => {
  const execution = source.execution ?? source.candidate?.execution
  return execution?.unit_kind === 'scenario' ? scenarioGenerationKey({
    unit_id: execution.unit_id, generation: execution.generation }) : null
}
function invalidScenarioSources(findings, failedKeys) {
  const narrowed = findings.map((finding) => ({ ...finding,
    sources: finding.sources.filter((source) => failedKeys.has(sourceGenerationKey(source))) }))
    .filter((finding) => finding.sources.length > 0)
  return invalidStoredSources(narrowed, new Set(narrowed
    .flatMap((finding) => finding.sources.map((source) => source.result_path))))
}
function rejectMissingPriorAuthority(inspected, storedEntries) {
  const priorKeys = new Set(storedEntries.filter(({ finding, source }) => (
    source.execution?.unit_kind === 'scenario' && (source.source_authority_state === 'valid'
      || ['confirmed', 'disproved'].includes(finding.confirmation))))
    .map(({ finding, source }) => sourceKey(source, finding)))
  return inspected.map((item) => {
    const rejected = item.sources.filter((source) => source.authorityState === 'missing'
      && priorKeys.has(inspectedSourceKey(source)))
    const rejectedKeys = new Set(rejected.map(inspectedSourceKey))
    const failures = rejected.map((source) => ({ ...failure('BEHAVIORAL_SOURCE_AUTHORITY_INVALID',
      'previously stored scenario source lost committed execution authority', source.resultPath),
    scenario_generation: { unit_id: source.candidate.execution.unit_id,
      generation: source.candidate.execution.generation } }))
    return { ...item, sources: item.sources.map((source) => rejectedKeys.has(
      inspectedSourceKey(source)) ? { ...source, authorityState: 'invalid' } : source),
    failures: [...item.failures, ...failures] }
  })
}
function reconcileCurrentSource(source, previous, validScopes) {
  const claimedFingerprint = computeBehavioralFingerprint(source.candidate, source.candidate.scope)
  const fallbackScope = previous?.finding.scope
    ?? (source.requiresPriorSource ? null : validScopes.get(claimedFingerprint))
  if (source.authorityState === 'invalid' && !fallbackScope) return []
  const normalized = source.authorityState === 'invalid' ? { ...source,
    authoritativeScope: fallbackScope,
    priorFingerprint: previous?.finding.fingerprint ?? claimedFingerprint } : source
  if (!previous) return [normalized]
  const [currentDisposition, dispositionReason] = disposition(normalized)
  if (currentDisposition === 'inconclusive') {
    const terminalPrior = ['confirmed', 'disproved'].includes(previous.finding.confirmation)
    return [{ ...normalized, priorFingerprint: previous.finding.fingerprint,
      ...(terminalPrior ? { authorityState: 'invalid', dispositionReason } : {}) }]
  }
  if (canonicalLeanJson(previous.finding.scope)
      === canonicalLeanJson(normalized.authoritativeScope)) return [normalized]
  return [{ ...normalized, authorityState: 'invalid',
    authoritativeScope: previous.finding.scope,
    priorFingerprint: previous.finding.fingerprint }, normalized]
}
async function collectBehavioralSources({ runDir, events, existing, scenarioIds, auxiliaryIds }) {
  const storedEntries = existing.records.flatMap((finding) => finding.sources
    .map((source) => ({ finding, source })))
  const storedSources = storedEntries.map((item) => item.source)
  const storedPaths = new Set(storedSources.map((source) => source.result_path))
  const inspected = rejectMissingPriorAuthority(await Promise.all([...scenarioIds.sort().map((id) => (
    inspectBehavioralScenarioAttempts(runDir, id, events,
      storedSources.filter((source) => source.execution?.unit_id === id)))),
  ...auxiliaryIds.sort().map((id) => inspectBehavioralAuxiliary(runDir, id, storedPaths))]),
  storedEntries)
  const validSourceKeys = new Set(inspected.flatMap((item) => item.sources)
    .filter((source) => source.authorityState === 'valid').map(inspectedSourceKey))
  const missingEntries = (await Promise.all(storedEntries.map(async (entry) => await exists(
    entry.source.result_path) ? null : entry))).filter(Boolean)
    .filter((item) => item.source.execution?.unit_kind !== 'scenario'
      || !validSourceKeys.has(sourceKey(item.source, item.finding)))
    .map(({ source }) => ({ source, failure: { ...failure('BEHAVIORAL_RESULT_UNREADABLE',
      'stored source result is unavailable', source.result_path),
    ...(source.execution?.unit_kind === 'scenario' ? { scenario_generation: {
      unit_id: source.execution.unit_id, generation: source.execution.generation } } : {}) } }))
  const missingFailures = [...new Map(missingEntries.map((item) => [
    `${item.source.result_path}:${sourceGenerationKey(item.source)}`,
    item.failure])).values()]
  const sourceFailures = [...new Map([...inspected.flatMap((item) => item.failures),
    ...missingFailures].map((item) => [`${item.code}:${item.result_path}:${item.scenario_generation
      ? scenarioGenerationKey(item.scenario_generation) : ''}`, item])).values()]
  const failedScenarioKeys = new Set(inspected.flatMap((item) => (
    item.failedScenarioGenerations ?? [])).map(scenarioGenerationKey))
  missingEntries.filter((item) => item.source.execution?.unit_kind === 'scenario')
    .forEach((item) => failedScenarioKeys.add(sourceGenerationKey(item.source)))
  const failedPaths = new Set(sourceFailures.filter((item) => !item.scenario_generation
    && ['BEHAVIORAL_RESULT_UNREADABLE', 'BEHAVIORAL_SOURCE_UNCOMMITTED',
      'BEHAVIORAL_CANDIDATE_MALFORMED'].includes(item.code)).map((item) => item.result_path))
  return { sourceFailures, scannedSources: [...inspected.flatMap((item) => item.sources),
    ...invalidStoredSources(existing.records, failedPaths),
    ...invalidScenarioSources(existing.records, failedScenarioKeys)] }
}
export async function runBehavioralTriage({ runDir, now = nowIso } = {}) {
  const events = await readEvents(runDir, { strict: true })
  const [scenarioIds, auxiliaryIds] = await Promise.all([listUnitDirNames(runDir), directoryNames(join(runDir, 'auxiliary'))])
  const path = join(runDir, BEHAVIORAL_FINDINGS_FILENAME)
  const existing = await readBehavioralStore(path)
  const prior = new Map(existing.records.map((item) => [item.fingerprint, item]))
  const priorSources = new Map(existing.records.flatMap((item) => item.sources.map((source) => [sourceKey(source, item), { finding: item, source }])))
  const { sourceFailures, scannedSources } = await collectBehavioralSources({ runDir, events,
    existing, scenarioIds, auxiliaryIds })
  const validScopes = new Map(scannedSources.filter((source) => source.authorityState === 'valid').map((source) => [computeBehavioralFingerprint(source.candidate, source.authoritativeScope), source.authoritativeScope]))
  const currentSources = scannedSources.flatMap((source) => {
    const previous = priorSources.get(sourceKey({ candidate_source: source.candidate.source, execution: source.candidate.execution }, source.candidate))
    return reconcileCurrentSource(source, previous, validScopes)
  })
  const triaged = triageBehavioralCandidates(currentSources, { detectedAt: now() })
  const reconciled = triaged.findings.map((item) => prior.has(item.fingerprint) ? mergeFinding(prior.get(item.fingerprint), item) : item)
  const staged = new Map(prior)
  reconciled.forEach((item) => staged.set(item.fingerprint, item))
  const dispositions = await reconcileBehavioralDispositions(runDir, [...staged.values()])
  const appended = dispositions.findings.filter((item) => {
    const priorFinding = prior.get(item.fingerprint)
    if (existing.rejectedTerminalFingerprints?.includes(item.fingerprint)) return true
    if (!priorFinding) return true
    return canonicalLeanJson({ ...priorFinding, first_detected_at: null, last_detected_at: null }) !== canonicalLeanJson({ ...item, first_detected_at: null, last_detected_at: null })
  })
  if (appended.length > 0) await appendFile(path, appended.map((item) => JSON.stringify(item)).join('\n') + '\n')
  const latest = new Map(dispositions.findings.map((item) => [item.fingerprint, item]))
  const failures = [...sourceFailures, ...triaged.failures, ...existing.failures, ...dispositions.failures]
  return { path, written: latest.size > 0, findingCount: latest.size, appendedCount: appended.length, inconclusiveCount: [...latest.values()].filter((item) => item.confirmation === 'inconclusive').length, rejectedCount: failures.length, failures }
}
