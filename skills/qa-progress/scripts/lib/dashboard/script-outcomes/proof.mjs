import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { reviewInstant } from '../source.mjs'
import { buildIdentity, text } from './contract.mjs'
const fields = ['id', 'candidateRevision', 'tc', 'specFile', 'at', 'result', 'retries', 'visibleFailures']
export function qualifyProof(data, row, documents) {
  const proof = row.rerunEvidence
  const fail = reason => ({ state: 'unsupported', reason })
  if (!proof || !text(proof.candidateRevision) || !Array.isArray(proof.runs)) return fail('THREE_CLEAN_RUNS_REQUIRED')
  if (proof.runs.length !== 3) return fail('EXACTLY_THREE_RUNS_REQUIRED')
  if (new Set(proof.runs.map(run => run?.id)).size !== 3) return fail('DISTINCT_EXECUTIONS_REQUIRED')
  for (const run of proof.runs) {
    if (!text(run?.id) || run.candidateRevision !== proof.candidateRevision || run.tc !== row.tc ||
      run.specFile !== row.specFile || (run.job != null && run.job !== data.job) ||
      (run.build != null && buildIdentity(run.build) !== buildIdentity(data.build))) return fail('EXECUTION_SCOPE_MISMATCH')
    if (!reviewInstant(run.at) || !reviewInstant(row.at) || Date.parse(run.at) > Date.parse(row.at)) return fail('EXECUTION_TIME_UNPROVEN')
    if (run.result !== 'pass' || run.retries !== 0 || run.visibleFailures !== 0) return fail('RUN_NOT_CLEAN')
    const original = documents.find(doc => doc.path === run.evidence?.path && doc.sha256 === run.evidence?.sha256)?.data
    if (!original || fields.some(key => canonicalJson(original[key] ?? null) !== canonicalJson(run[key] ?? null)) ||
      (original.job != null && original.job !== data.job) || (original.build != null && buildIdentity(original.build) !== buildIdentity(data.build))) return fail('EXECUTION_ASSERTION_UNVERIFIED')
  }
  return { state: 'qualified', reason: 'EXACT_THREE_CLEAN_EXECUTIONS', candidateRevision: proof.candidateRevision,
    executionIds: proof.runs.map(run => run.id), references: proof.runs.map(run => run.evidence) }
}
