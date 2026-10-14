import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { confirmationReceiptValid, evidenceRefsAvailable } from './behavioralConfirmationEvidence.mjs'
export const BEHAVIORAL_DISPOSITIONS_PATH = 'control/behavioral_dispositions.jsonl'
const FINDING_SCHEMA = 'qbt-behavioral-finding/v1'
const DISPOSITION_SCHEMA = 'qbt-behavioral-disposition/v1'
const STATES = new Set(['candidate', 'confirmed', 'inconclusive', 'disproved'])
const present = (value) => typeof value === 'string' && value.trim() !== ''
const fingerprint = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
const stringList = (value, allowEmpty = false) => Array.isArray(value)
  && (allowEmpty || value.length > 0) && value.every(present)
const failure = (code, detail, path = null) => ({ code, detail, result_path: path })
const authoritativeFinding = (finding) => present(finding?.scope?.environment_build)
  && present(finding.scope.account) && Array.isArray(finding.scope.prerequisite_ids)
  && canonicalLeanJson(finding.scope) === canonicalLeanJson(finding.claimed_scope)
  && !finding.sources?.some((source) => source.source_authority_state === 'invalid')
function parentDisposition(finding, evidence, state) {
  const confirmed = state === 'confirmed'
  const valid = authoritativeFinding(finding) && present(finding?.oracle?.description)
    && present(finding.oracle.source_ref) && evidence?.authored_by === 'parent'
    && present(evidence.source_ref) && Array.isArray(evidence.evidence_refs)
    && evidence.evidence_refs.length > 0 && evidence.evidence_refs.every(present)
    && (confirmed
      ? evidence.reproduced === true && fingerprint(evidence.source_sha256)
      : present(evidence.reason))
  if (!valid) return { ...finding, confirmation: 'inconclusive',
    disposition_reason: `${confirmed ? 'confirmation' : 'disproof'}_evidence_invalid` }
  return { ...finding, confirmation: state,
    ...(confirmed ? { confirmation_evidence: structuredClone(evidence) }
      : { disposition_reason: evidence.reason, disposition_evidence: structuredClone(evidence) }) }
}
export const confirmBehavioralFinding = (finding, evidence) => parentDisposition(finding, evidence, 'confirmed')
export const disproveBehavioralFinding = (finding, evidence) => parentDisposition(finding, evidence, 'disproved')
function parentEvidenceValid(evidence, state) {
  return evidence?.authored_by === 'parent' && present(evidence.source_ref)
    && Array.isArray(evidence.evidence_refs) && evidence.evidence_refs.length > 0
    && evidence.evidence_refs.every(present)
    && (state === 'confirmed'
      ? evidence.reproduced === true && fingerprint(evidence.source_sha256)
      : present(evidence.reason))
}
const validScope = (scope) => present(scope?.environment_build) && present(scope?.account)
  && stringList(scope?.prerequisite_ids, true)
const validSource = (source) => ['invariant', 'exploration', 'assertion'].includes(source?.candidate_source)
  && present(source?.result_path) && stringList(source?.evidence_refs)
  && present(source?.execution?.run_id) && ['scenario', 'auxiliary'].includes(source.execution.unit_kind)
  && present(source.execution.unit_id) && Number.isInteger(source.execution.generation)
  && source.execution.generation > 0 && fingerprint(source.execution.source_fingerprint)
  && (source.source_authority_state === undefined
    || ['valid', 'missing', 'invalid'].includes(source.source_authority_state))

export function validBehavioralFinding(record) {
  if (record?.schema_version !== FINDING_SCHEMA || !fingerprint(record.fingerprint)
      || !['invariant', 'exploration', 'assertion'].includes(record.source)
      || !present(record.oracle?.description)
      || !present(record.oracle?.source_ref) || !present(record.expected_behavior)
      || !present(record.observed_behavior) || !stringList(record.reproduction_steps)
      || !STATES.has(record.confirmation) || !validScope(record.claimed_scope)
      || !Number.isInteger(record.occurrences) || record.occurrences < 1
      || !Array.isArray(record.sources) || record.sources.length === 0
      || record.sources.some((source) => !validSource(source))) return false
  const unavailable = record.confirmation === 'inconclusive' && record.scope === null
    && ['scope_authority_missing', 'source_authority_invalid'].includes(record.disposition_reason)
  if (!validScope(record.scope) && !unavailable) return false
  if (record.confirmation === 'confirmed') return parentEvidenceValid(record.confirmation_evidence, 'confirmed')
  if (record.confirmation === 'disproved') return parentEvidenceValid(record.disposition_evidence, 'disproved')
  return true
}
function candidateFromStored(finding, source) {
  return { schema_version: 'qbt-behavioral-candidate/v1', source: source.candidate_source,
    oracle: structuredClone(finding.oracle), expected_behavior: finding.expected_behavior,
    observed_behavior: finding.observed_behavior, reproduction_steps: structuredClone(finding.reproduction_steps),
    evidence_refs: structuredClone(source.evidence_refs), execution: structuredClone(source.execution),
    scope: structuredClone(finding.claimed_scope), confirmation: 'candidate' }
}
export function invalidStoredSources(findings, resultPaths) {
  return findings.flatMap((finding) => finding.sources
    .filter((source) => resultPaths.has(source.result_path))
    .map((source) => ({ candidate: candidateFromStored(finding, source), authorityState: 'invalid',
      authoritativeScope: finding.scope, scopeProvenance: finding.scope_provenance ?? null,
      priorFingerprint: finding.fingerprint, resultPath: source.result_path, evidenceMissing: false })))
}
export async function readBehavioralStore(path) {
  let text
  try { text = await readFile(path, 'utf8') }
  catch (error) {
    return error.code === 'ENOENT' ? { records: [], failures: [] }
      : { records: [], failures: [failure('BEHAVIORAL_STORE_UNREADABLE', error.message, path)] }
  }
  const parsed = text.split('\n').filter((line) => line.trim()).map((line, index) => {
    try {
      const record = JSON.parse(line)
      return validBehavioralFinding(record) ? { record }
        : { failure: failure('BEHAVIORAL_STORE_RECORD_INVALID', `line ${index + 1}`, path),
          rejectedTerminalFingerprint: terminalFingerprint(record) }
    } catch (error) {
      return { failure: failure('BEHAVIORAL_STORE_UNREADABLE', `line ${index + 1}: ${error.message}`, path) }
    }
  })
  const dispositions = await readDispositions(dirname(path))
  const verified = await Promise.all(parsed.map(async (item, index) => {
    if (!item.record || !['confirmed', 'disproved'].includes(item.record.confirmation)) return item
    if (await terminalProjectionValid(dirname(path), item.record, dispositions.entries)) return item
    const rejected = { rejectedTerminalFingerprint: item.record.fingerprint }
    return terminalDecisionMatches(item.record, dispositions.entries) ? rejected
      : { ...rejected, failure: failure(
        'BEHAVIORAL_STORE_TERMINAL_UNVERIFIED', `line ${index + 1}`, path) }
  }))
  return { records: verified.flatMap((item) => item.record ? [item.record] : []),
    failures: verified.flatMap((item) => item.failure ? [item.failure] : []),
    rejectedTerminalFingerprints: verified.flatMap((item) => item.rejectedTerminalFingerprint
      ? [item.rejectedTerminalFingerprint] : []) }
}
async function readDispositions(runDir) {
  const path = join(runDir, BEHAVIORAL_DISPOSITIONS_PATH)
  let text
  try { text = await readFile(path, 'utf8') }
  catch (error) { return error.code === 'ENOENT' ? { entries: [], failures: [] }
    : { entries: [], failures: [failure('BEHAVIORAL_DISPOSITION_UNREADABLE', error.message, path)] } }
  const parsed = await Promise.all(text.split('\n').filter((line) => line.trim()).map(async (line, index) => {
    try {
      const decision = JSON.parse(line)
      const shaped = decision?.schema_version === DISPOSITION_SCHEMA && fingerprint(decision.fingerprint)
        && ['confirmed', 'disproved'].includes(decision.state)
        && parentEvidenceValid(decision, decision.state)
      if (!shaped) return { failure: failure('BEHAVIORAL_DISPOSITION_INVALID', `line ${index + 1}`, path) }
      return await evidenceRefsAvailable(runDir, decision.evidence_refs)
        ? { entry: { state: 'valid', decision } }
        : { entry: { state: 'expired', decision }, failure: failure(
          'BEHAVIORAL_DISPOSITION_EVIDENCE_UNAVAILABLE', `line ${index + 1}`, path) }
    } catch (error) {
      return { failure: failure('BEHAVIORAL_DISPOSITION_UNREADABLE',
        `line ${index + 1}: ${error.message}`, path) }
    }
  }))
  return { entries: parsed.flatMap((item) => item.entry ? [item.entry] : []),
    failures: parsed.flatMap((item) => item.failure ? [item.failure] : []) }
}
function downgradeExpiredDisposition(finding) {
  const { confirmation_evidence: _confirmation, disposition_evidence: _disposition, ...rest } = finding
  return { ...rest, confirmation: 'inconclusive',
    disposition_reason: 'disposition_evidence_unavailable' }
}
function terminalFingerprint(record) {
  return fingerprint(record?.fingerprint) && ['confirmed', 'disproved'].includes(record?.confirmation)
    ? record.fingerprint : null
}
async function terminalProjectionValid(runDir, record, entries) {
  const evidence = record.confirmation === 'confirmed'
    ? record.confirmation_evidence : record.disposition_evidence
  const matches = entries.filter((entry) => entry.state === 'valid'
    && entry.decision.fingerprint === record.fingerprint
    && entry.decision.state === record.confirmation
    && canonicalLeanJson(entry.decision) === canonicalLeanJson(evidence))
  if (record.confirmation === 'disproved') return matches.length > 0
  const checks = await Promise.all(matches.map(({ decision }) => confirmationReceiptValid(
    runDir, record, decision)))
  return checks.some(Boolean)
}
function terminalDecisionMatches(record, entries) {
  const evidence = record.confirmation === 'confirmed' ? record.confirmation_evidence : record.disposition_evidence
  return entries.some((entry) => entry.decision.fingerprint === record.fingerprint
    && entry.decision.state === record.confirmation
    && canonicalLeanJson(entry.decision) === canonicalLeanJson(evidence))
}
function downgradeInvalidConfirmation(finding) {
  const { confirmation_evidence: _evidence, ...rest } = finding
  return { ...rest, confirmation: 'inconclusive',
    disposition_reason: 'confirmation_evidence_invalid' }
}
export async function reconcileBehavioralDispositions(runDir, findings) {
  const read = await readDispositions(runDir)
  const byFingerprint = new Map(findings.map((finding) => [finding.fingerprint, finding]))
  const failures = [...read.failures]
  for (const entry of read.entries) {
    const { decision } = entry
    const finding = byFingerprint.get(decision.fingerprint)
    if (!finding) {
      failures.push(failure('BEHAVIORAL_DISPOSITION_UNKNOWN', decision.fingerprint,
        join(runDir, BEHAVIORAL_DISPOSITIONS_PATH)))
      continue
    }
    if (finding.sources.some((source) => source.source_authority_state === 'invalid')) continue
    if (entry.state === 'expired') {
      byFingerprint.set(decision.fingerprint, downgradeExpiredDisposition(finding))
      continue
    }
    if (decision.state === 'confirmed'
        && !(await confirmationReceiptValid(runDir, finding, decision))) {
      failures.push(failure('BEHAVIORAL_CONFIRMATION_BASELINE_INVALID', decision.fingerprint,
        join(runDir, BEHAVIORAL_DISPOSITIONS_PATH)))
      byFingerprint.set(decision.fingerprint, downgradeInvalidConfirmation(finding))
      continue
    }
    const apply = decision.state === 'confirmed' ? confirmBehavioralFinding : disproveBehavioralFinding
    byFingerprint.set(decision.fingerprint, apply(finding, decision))
  }
  return { findings: [...byFingerprint.values()], failures }
}
