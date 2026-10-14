import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { readCommittedExecutionPolicy } from '../execution-control/policyRepository.mjs'
import { inspectBehavioralCandidates } from './behavioralCandidate.mjs'
import { charterPaths } from './charterRepository.mjs'
import { validateCharter } from './charters.mjs'

const journalPath = (runDir) => join(runDir, 'exploration', 'risk_journal.jsonl')
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
const exactTerminal = (result, receipt) => receipt?.schema_version
    === 'qbt-auxiliary-terminal-receipt/v1'
  && receipt.aux_id === result?.aux_id && receipt.generation === result.generation
  && receipt.outcome === result.outcome
  && receipt.canonical_result_sha256 === sha256Bytes(canonicalLeanJson(result))

function dispositionOf(charter, result, candidates) {
  if (result.outcome === 'failed') {
    return candidates.length > 0
      ? 'finding' : 'inconclusive'
  }
  if (result.outcome === 'passed') {
    return charter?.oracle?.source_ref && result.evidence_refs?.length > 0
      ? 'passed' : 'inconclusive'
  }
  return ['blocked', 'inconclusive', 'budget_exhausted', 'cancelled'].includes(result.outcome)
    ? result.outcome : 'inconclusive'
}

async function readDispositionAuthority(runDir, result) {
  const paths = charterPaths(runDir, result?.aux_id)
  const [charter, auxiliary, pointer, committed, canonicalResult, receipt] = await Promise.all([
    readJson(paths.charter, null), readJson(paths.auxiliary, null), readJson(paths.pointer, null),
    readCommittedExecutionPolicy(runDir),
    readJson(join(runDir, 'auxiliary', result?.aux_id, 'result.json'), null),
    readJson(join(runDir, 'auxiliary', result?.aux_id, 'attempts',
      String(result?.generation), 'terminal_actor_receipt.json'), null),
  ])
  return { charter, auxiliary, pointer, committed, canonicalResult, receipt }
}

function charterAuthority(auxiliary, generation) {
  const body = auxiliary?.body
  return body && { aux_id: auxiliary.aux_id, run_id: auxiliary.run_id,
    generation, source_fingerprint: auxiliary.source_fingerprint,
    proposal_digest: auxiliary.proposal_digest, base_plan_digest: body.base_plan_digest,
    base_manifest_digest: body.base_manifest_digest, requirement_ids: body.parent_requirement_ids,
    prerequisite_ids: body.prerequisite_ids, scope: auxiliary.scope,
    reset_epoch: auxiliary.reset_epoch, fixture_lease: body.fixture_lease,
    lineage: body.lineage, risk_source: body.risk_source }
}

const dispositionCandidates = (canonicalResult, auxiliary, result) => inspectBehavioralCandidates(
  canonicalResult, { runId: auxiliary?.run_id,
    unitKind: 'auxiliary', unitId: result?.aux_id, generation: result?.generation,
    sourceFingerprint: auxiliary?.source_fingerprint, scope: auxiliary?.scope,
    evidencePrefix: `auxiliary/${result?.aux_id}/attempts/${result?.generation}/`,
    requireExecutionAuthority: true })

function exactDispositionAuthority(source, result, terminalReceipt, candidates) {
  const { charter, auxiliary, pointer, committed, canonicalResult, receipt } = source
  const body = auxiliary?.body
  return canonicalLeanJson(result) === canonicalLeanJson(canonicalResult)
    && canonicalLeanJson(terminalReceipt) === canonicalLeanJson(receipt)
    && charter?.charter_id === result?.aux_id && exactTerminal(canonicalResult, receipt)
    && pointer?.schema_version === 'qbt-exploration-commit/v1'
    && pointer.aux_id === result.aux_id && pointer.proposal_digest === auxiliary?.proposal_digest
    && pointer.base_policy_digest === committed?.pointer?.policy_digest
    && auxiliary.run_id === committed?.policy?.run_id
    && body.base_plan_digest === committed?.policy?.plan_digest
    && body.base_manifest_digest === committed?.policy?.manifest_digest
    && pointer.charter_digest === sha256Bytes(canonicalLeanJson(charter))
    && pointer.auxiliary_digest === sha256Bytes(canonicalLeanJson(auxiliary))
    && result.run_id === auxiliary.run_id && result.proposal_digest === auxiliary.proposal_digest
    && result.source_fingerprint === auxiliary.source_fingerprint
    && canonicalLeanJson(result.scope) === canonicalLeanJson(auxiliary.scope)
    && result.reset_epoch === auxiliary.reset_epoch && candidates.failures.length === 0
    && (canonicalResult.outcome !== 'passed'
      || canonicalLeanJson(canonicalResult.oracle) === canonicalLeanJson(charter.oracle))
    && validateCharter(charter, charterAuthority(auxiliary, result.generation)).valid
}

export async function projectCharterDisposition({ runDir, result, terminalReceipt }) {
  const source = await readDispositionAuthority(runDir, result)
  const { charter, canonicalResult, receipt } = source
  const candidates = dispositionCandidates(canonicalResult, source.auxiliary, result)
  if (!exactDispositionAuthority(source, result, terminalReceipt, candidates)) {
    throw fail('CHARTER_JOURNAL_AUTHORITY_INVALID', 'committed result and terminal receipt differ')
  }
  const resultSha256 = receipt.canonical_result_sha256
  const disposition = dispositionOf(charter, canonicalResult, candidates.candidates)
  const recordId = sha256Bytes(canonicalLeanJson({ aux_id: result.aux_id,
    generation: result.generation, result_sha256: resultSha256 }))
  return Object.freeze({ schema_version: 'qbt-exploration-risk-disposition/v1',
    record_id: recordId, charter_id: result.aux_id, generation: result.generation,
    disposition, outcome: result.outcome, result_sha256: resultSha256,
    evidence_refs: Object.freeze([...(canonicalResult.evidence_refs ?? [])]), planned_credit: false })
}

const recordIdentity = (record) => ({ aux_id: record.charter_id,
  generation: record.generation, result_sha256: record.result_sha256 })
function validateRecord(record) {
  const valid = record?.schema_version === 'qbt-exploration-risk-disposition/v1'
    && typeof record.charter_id === 'string' && Number.isInteger(record.generation)
    && /^[a-f0-9]{64}$/.test(record.result_sha256 ?? '')
    && record.record_id === sha256Bytes(canonicalLeanJson(recordIdentity(record)))
    && ['passed', 'finding', 'blocked', 'inconclusive', 'budget_exhausted', 'cancelled']
      .includes(record.disposition)
    && record.planned_credit === false && Array.isArray(record.evidence_refs)
  if (!valid) throw fail('CHARTER_JOURNAL_RECORD_INVALID', 'risk disposition record is invalid')
  return record
}

export async function readCharterJournal(runDir) {
  const raw = await readFile(journalPath(runDir), 'utf8').catch((error) => (
    error.code === 'ENOENT' ? '' : Promise.reject(error)))
  return raw.split('\n').filter(Boolean).map(JSON.parse)
}

export async function appendCharterDisposition(runDir, record, { commitClaim } = {}) {
  return withCommitLock(runDir, async () => {
    validateRecord(record)
    const rows = await readCharterJournal(runDir)
    const existing = rows.find((row) => row.record_id === record.record_id)
    if (existing) {
      if (canonicalLeanJson(existing) !== canonicalLeanJson(record)) {
        throw fail('CHARTER_JOURNAL_CONFLICT', `record ${record.record_id} differs`)
      }
      return Object.freeze(existing)
    }
    await mkdir(dirname(journalPath(runDir)), { recursive: true })
    await appendFile(journalPath(runDir), canonicalLeanJson(record), 'utf8')
    return Object.freeze(record)
  }, commitClaim ? { claim: commitClaim } : {})
}
