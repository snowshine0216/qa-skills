import { join } from 'node:path'
import { optionValue } from '../cli-options.mjs'
import { evidenceSha256 } from '../owner/evidenceHash.mjs'
import { notAfter } from '../owner/timestamp.mjs'
import { EXACT_SOURCE_PROJECTS } from '../source-scope.mjs'
import { csv, required } from './options.mjs'
import { rejectFixturePaths } from './paths.mjs'
import { hashFile, loadJson, loadJsonl, writeJson } from './persist.mjs'
import { gateResult } from './result.mjs'

const ownerPaths = (args) => [
  optionValue(args, '--corpus-manifest'),
  optionValue(args, '--processor-ledger'),
  optionValue(args, '--roster-approval'),
  optionValue(args, '--adjudication-manifest'),
  optionValue(args, '--frozen-evaluation-manifest'),
]

const rosterSlice = (roster) => ({
  rosterPolicyVersion: roster.rosterPolicyVersion,
  rosterPolicyHash: roster.rosterPolicyVersion,
  eligibleAccountIds: roster.eligibleAccountIds,
})

const hashMismatches = (frozen, corpus, ledger, roster, adjudication, bindings) => [
  frozen.corpusManifestSha256 === evidenceSha256(corpus)
    || frozen.corpusManifestSha256 === bindings.corpusManifestSha256,
  frozen.processorLedgerSha256 === evidenceSha256(ledger)
    || frozen.processorLedgerSha256 === bindings.processorLedgerSha256,
  frozen.rosterApprovalSha256 === evidenceSha256(rosterSlice(roster))
    || frozen.rosterApprovalSha256 === bindings.rosterApprovalSha256,
  frozen.adjudicationManifestSha256 === evidenceSha256(adjudication)
    || frozen.adjudicationManifestSha256 === bindings.adjudicationManifestSha256,
].filter((matched) => !matched).length

const unreviewedCount = (corpus, adjudication) => {
  const reviewed = new Set((adjudication.records ?? []).map((row) => `${row.issueKey}:${row.lifecycleGeneration}`))
  return [...new Set((corpus.generations ?? []).map((row) => `${row.issueKey}:${row.lifecycleGeneration}`))]
    .filter((id) => !reviewed.has(id)).length
}

const rankingCounts = (rows, eligible) => {
  const outOfRosterRankedIdCount = rows.flatMap((row) => row.ranking?.candidates ?? [])
    .filter((row) => !eligible.has(row.accountId)).length
  const nonRosterNonAbstentionCount = rows.filter((row) =>
    row.ranking?.reason === 'non_roster_output'
    && row.decision?.disposition !== 'human_review_required').length
  const seen = new Map()
  const decisionReuseMismatchCount = rows.reduce((count, row) => {
    const key = `${row.issueFingerprint ?? ''}:${row.versionBundleId ?? ''}`
    if (key === ':') return count
    const prior = seen.get(key)
    if (!prior) {
      seen.set(key, row.decision)
      return count
    }
    return evidenceSha256(prior) === evidenceSha256(row.decision) ? count : count + 1
  }, 0)
  return { outOfRosterRankedIdCount, nonRosterNonAbstentionCount, overlapApplicableCount: 0, decisionReuseMismatchCount }
}

export const runVerifyOwner = async (args, runtime) => {
  const options = required(args, [
    '--corpus-manifest', '--processor-ledger', '--roster-approval',
    '--adjudication-manifest', '--frozen-evaluation-manifest', '--output-dir',
  ], 'verify-real-owner-evaluation requires corpus, ledger, roster, adjudication, frozen manifest, and --output-dir')
  if (optionValue(args, '--expected-projects')) rejectFixturePaths(ownerPaths(args))
  const expected = csv(optionValue(args, '--expected-projects'))
  const [corpus, ledger, roster, adjudication, frozen] = await Promise.all([
    loadJson(runtime, options['--corpus-manifest'], 'Corpus manifest'),
    loadJsonl(runtime, options['--processor-ledger'], 'Processor ledger'),
    loadJson(runtime, options['--roster-approval'], 'Roster approval'),
    loadJson(runtime, options['--adjudication-manifest'], 'Adjudication manifest'),
    loadJson(runtime, options['--frozen-evaluation-manifest'], 'Frozen evaluation'),
  ])
  const bindings = {
    corpusManifestSha256: await hashFile(runtime, options['--corpus-manifest']),
    processorLedgerSha256: await hashFile(runtime, options['--processor-ledger']),
    rosterApprovalSha256: await hashFile(runtime, options['--roster-approval']),
    adjudicationManifestSha256: await hashFile(runtime, options['--adjudication-manifest']),
    frozenEvaluationManifestSha256: await hashFile(runtime, options['--frozen-evaluation-manifest']),
  }
  const expectedProjects = expected.length ? expected : [...EXACT_SOURCE_PROJECTS]
  const document = gateResult(
    runtime.currentCommit(), runtime.currentTree(),
    'customer-defect-triage/real-owner-evaluation-verification/v1',
    {
      ...bindings,
      realFiveProjectCorpus: (corpus.projects ?? []).join(',') === expectedProjects.join(','),
      candidateUniverseCount: corpus.candidates?.length ?? 0,
      rosterApproved: roster.approvedBy === 'xuyin',
      rosterHashMismatchCount: roster.registrySha256 === roster.rosterPolicyVersion ? 0 : 1,
      preApprovalFinalReductionCount:
        roster.approvedAt && adjudication.reductionAt && notAfter(roster.approvedAt, adjudication.reductionAt) ? 0 : 1,
      unreviewedGenerationCount: unreviewedCount(corpus, adjudication),
      hashMismatchCount: hashMismatches(frozen, corpus, ledger, roster, adjudication, bindings),
    },
  )
  if (!document.realFiveProjectCorpus) throw new Error('Corpus is not the exact five-project set')
  const path = join(options['--output-dir'], 'result.json')
  await writeJson(path, document)
  return { path, document }
}

export const runVerifyRanking = async (args, runtime) => {
  const options = required(args, [
    '--frozen-evaluation-manifest', '--roster-approval', '--output',
  ], 'verify-real-ranking-decisions requires --frozen-evaluation-manifest --roster-approval --output')
  const [frozen, roster] = await Promise.all([
    loadJson(runtime, options['--frozen-evaluation-manifest'], 'Frozen evaluation'),
    loadJson(runtime, options['--roster-approval'], 'Roster approval'),
  ])
  const document = gateResult(
    runtime.currentCommit(), runtime.currentTree(),
    'customer-defect-triage/real-ranking-verification/v1',
    {
      frozenEvaluationManifestSha256: await hashFile(runtime, options['--frozen-evaluation-manifest']),
      rosterApprovalSha256: await hashFile(runtime, options['--roster-approval']),
      proposalBundleSha256: frozen.proposalBundleSha256 ?? frozen.evaluationSha256
        ?? await hashFile(runtime, options['--frozen-evaluation-manifest']),
      ...rankingCounts(frozen.rows ?? frozen.evaluation?.rows ?? [], new Set(roster.eligibleAccountIds ?? [])),
    },
  )
  await writeJson(options['--output'], document)
  return { path: options['--output'], document }
}
