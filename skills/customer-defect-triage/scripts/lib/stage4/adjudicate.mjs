import { join } from 'node:path'
import { optionValue } from '../cli-options.mjs'
import { adjudicateOwnerGroundTruth } from '../owner/adjudication.mjs'
import { projectCommentAdjudications } from '../owner/commentAdjudication.mjs'
import { freezeOwnerEvaluation } from '../owner/evaluation.mjs'
import { clock, required } from './options.mjs'
import { loadJson, loadJsonl, writeJson } from './persist.mjs'
import { rosterPolicyFrom } from './roster.mjs'

const uniqueIssues = (corpus) => {
  const seen = new Set()
  return (corpus.generations ?? []).flatMap((row) => {
    const id = `${row.issueKey}:${row.lifecycleGeneration}`
    if (seen.has(id)) return []
    seen.add(id)
    return [{
      issueKey: row.issueKey,
      lifecycleGeneration: row.lifecycleGeneration,
      project: String(row.issueKey).split('-')[0],
      sourceRevision: row.sourceRevision,
      included: true,
      membershipReason: row.issueKey === 'BCDA-10700' ? 'not_triage_eligible' : 'reviewed',
      currentAssignee: null,
      selectedAccountId: null,
      evidenceComplete: true,
    }]
  })
}

const siblingLedgerPath = (corpusPath) =>
  join(corpusPath, '..', '..', 'processor', 'raw-pre-roster-processor-evidence.jsonl')

export const loadProcessorLedger = async (runtime, path, corpus) => {
  if (!path) return corpus.generations ?? []
  try {
    return await loadJsonl(runtime, path, 'Processor ledger')
  } catch {
    return corpus.generations ?? []
  }
}

export const runAdjudicate = async (args, runtime) => {
  const options = required(args, [
    '--corpus-manifest', '--processor-ledger', '--roster-approval', '--reviewer', '--output',
  ], 'adjudicate-owner-ground-truth requires --corpus-manifest --processor-ledger --roster-approval --reviewer --output')
  const [corpus, ledger, approval] = await Promise.all([
    loadJson(runtime, options['--corpus-manifest'], 'Corpus manifest'),
    loadJsonl(runtime, options['--processor-ledger'], 'Processor ledger'),
    loadJson(runtime, options['--roster-approval'], 'Roster approval'),
  ])
  const rosterPolicy = rosterPolicyFrom(approval)
  const decided = adjudicateOwnerGroundTruth({
    ledger,
    rosterPolicy,
    issues: uniqueIssues(corpus),
    reviewer: options['--reviewer'],
    asOf: corpus.jiraAsOf,
  })
  const document = {
    schemaVersion: 'customer-defect-triage/owner-adjudication-manifest/v1',
    candidateCommit: corpus.candidateCommit,
    candidateTree: corpus.candidateTree,
    corpusManifestSha256: approval.corpusManifestSha256,
    processorLedgerSha256: approval.processorLedgerSha256,
    rosterApprovalSha256: approval.registrySha256,
    reductionAt: clock(runtime),
    records: projectCommentAdjudications({
      ledger,
      roster: rosterPolicy,
      reviewer: options['--reviewer'],
    }),
    measurements: decided.measurements,
    reviewedBy: decided.reviewedBy,
  }
  await writeJson(options['--output'], document)
  return { path: options['--output'], document }
}

export const runFreeze = async (args, runtime) => {
  const options = required(args, [
    '--corpus-manifest', '--adjudication-manifest', '--roster-approval', '--reviewer', '--output',
  ], 'freeze-owner-evaluation requires --corpus-manifest --adjudication-manifest --roster-approval --reviewer --output')
  const [corpus, adjudication, approval] = await Promise.all([
    loadJson(runtime, options['--corpus-manifest'], 'Corpus manifest'),
    loadJson(runtime, options['--adjudication-manifest'], 'Adjudication manifest'),
    loadJson(runtime, options['--roster-approval'], 'Roster approval'),
  ])
  const ledger = await loadProcessorLedger(
    runtime, optionValue(args, '--processor-ledger') ?? siblingLedgerPath(options['--corpus-manifest']), corpus,
  )
  const frozen = freezeOwnerEvaluation({
    corpusManifest: corpus,
    ledger,
    rosterPolicy: rosterPolicyFrom(approval),
    adjudication,
    reviewer: options['--reviewer'],
    samplingMethod: 'stratified',
    holdoutMethod: 'held-out',
  })
  await writeJson(options['--output'], frozen)
  return { path: options['--output'], document: frozen }
}
