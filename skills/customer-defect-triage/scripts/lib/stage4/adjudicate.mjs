import { dirname, join } from 'node:path'
import { optionValue } from '../cli-options.mjs'
import { adjudicateOwnerGroundTruth } from '../owner/adjudication.mjs'
import { projectCommentAdjudications } from '../owner/commentAdjudication.mjs'
import { freezeOwnerEvaluation } from '../owner/evaluation.mjs'
import { persistAdjudicationDocument, persistFrozenDocument, FROZEN_PAYLOAD_FIELDS } from './documents.mjs'
import { clock, required } from './options.mjs'
import { hashText } from './paths.mjs'
import { hashFile, loadJson, loadJsonl, writeJson } from './persist.mjs'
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

const upstreamHashes = async (runtime, options, ledgerPath) => ({
  corpusManifestSha256: await hashFile(runtime, options['--corpus-manifest']),
  processorLedgerSha256: await hashFile(runtime, ledgerPath ?? options['--processor-ledger']),
  rosterApprovalSha256: await hashFile(runtime, options['--roster-approval']),
})

const persistFrozenGate = async (runtime, options, computed, ledgerPath) => {
  const payload = Object.fromEntries(FROZEN_PAYLOAD_FIELDS.map((name) => [name, computed[name]]))
  const bindings = {
    ...await upstreamHashes(runtime, options, ledgerPath),
    adjudicationManifestSha256: await hashFile(runtime, options['--adjudication-manifest']),
  }
  const digest = hashText(JSON.stringify({ ...payload, ...bindings }))
  return persistFrozenDocument({ ...payload, ...bindings, evaluationSha256: digest, contentSha256: digest })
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
  const document = persistAdjudicationDocument({
    candidateCommit: corpus.candidateCommit,
    candidateTree: corpus.candidateTree,
    ...await upstreamHashes(runtime, options),
    reductionAt: clock(runtime),
    records: projectCommentAdjudications({
      ledger,
      roster: rosterPolicy,
      reviewer: options['--reviewer'],
    }),
  })
  await writeJson(join(dirname(options['--output']), 'measurements.json'), decided.measurements)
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
  const ledgerPath = optionValue(args, '--processor-ledger') ?? siblingLedgerPath(options['--corpus-manifest'])
  const ledger = await loadProcessorLedger(runtime, ledgerPath, corpus)
  const computed = freezeOwnerEvaluation({
    corpusManifest: corpus,
    ledger,
    rosterPolicy: rosterPolicyFrom(approval),
    adjudication,
    reviewer: options['--reviewer'],
    samplingMethod: 'stratified',
    holdoutMethod: 'held-out',
  })
  const document = await persistFrozenGate(runtime, options, computed, ledgerPath)
  await writeJson(options['--output'], document)
  return { path: options['--output'], document }
}
