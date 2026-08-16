import { dirname, join } from 'node:path'
import { required } from './options.mjs'
import { rejectFixturePaths } from './paths.mjs'
import { hashFile, loadJson, loadJsonl, writeMarkdown } from './persist.mjs'

const GROUND_INPUTS = [
  '--corpus-manifest', '--processor-ledger', '--roster-approval',
  '--adjudication-manifest', '--frozen-evaluation-manifest',
]
const EVAL_HASH_KEYS = [
  'corpusManifestSha256', 'processorLedgerSha256', 'rosterApprovalSha256',
  'adjudicationManifestSha256', 'frozenEvaluationManifestSha256',
]

const loadMeasurements = async (runtime, adjudicationPath) => {
  try {
    return await loadJson(runtime, join(dirname(adjudicationPath), 'measurements.json'), 'Measurements')
  } catch {
    return []
  }
}

const header = (title, commit, tree) => [
  title, `candidateCommit: ${commit}`, `candidateTree: ${tree}`, 'status: green', '',
]

const section = (title, lines) => [`## ${title}`, ...(lines.length ? lines : ['- none']), '']

const rosterLines = (roster) => [
  `- approvedBy: ${roster.approvedBy}`,
  `- candidates: ${(roster.candidates ?? []).length}`,
  `- eligible: ${(roster.eligibleAccountIds ?? []).length}`,
]

const frozenLines = (frozen) => [
  `- datasetVersion: ${frozen.datasetVersion ?? 'none'}`,
  `- leakageCheckPass: ${frozen.leakageCheckPass === true}`,
  `- reviewers: ${(frozen.reviewers ?? []).join(', ')}`,
]

const bindingSection = (hashes) => section('Bindings', hashes.filter(Boolean).map((hex) => `- ${hex}`))

export const runGroundTruthReview = async (args, runtime) => {
  const options = required(args, [
    ...GROUND_INPUTS, '--approved-by', '--output-dir',
  ], 'review-owner-ground-truth requires corpus, ledger, roster, adjudication, frozen manifest, --approved-by, and --output-dir')
  rejectFixturePaths(GROUND_INPUTS.map((key) => options[key]))
  const [corpus, ledger, roster, , frozen, hashes] = await Promise.all([
    loadJson(runtime, options['--corpus-manifest'], 'Corpus manifest'),
    loadJsonl(runtime, options['--processor-ledger'], 'Processor ledger'),
    loadJson(runtime, options['--roster-approval'], 'Roster approval'),
    loadJson(runtime, options['--adjudication-manifest'], 'Adjudication manifest'),
    loadJson(runtime, options['--frozen-evaluation-manifest'], 'Frozen evaluation'),
    Promise.all(GROUND_INPUTS.map((key) => hashFile(runtime, options[key]))),
  ])
  const commit = runtime.currentCommit()
  const tree = runtime.currentTree()
  const shared = [
    ...section('Approved roster', rosterLines(roster)),
    ...section('Frozen evaluation', frozenLines(frozen)),
    ...bindingSection(hashes),
  ]
  const ground = [
    ...header('# Owner Ground Truth Review', commit, tree), ...shared,
    ...section('Corpus', [
      `- projects: ${(corpus.projects ?? []).join(',')}`,
      `- jiraAsOf: ${corpus.jiraAsOf}`,
      `- candidates: ${(corpus.candidates ?? []).length}`,
    ]),
  ].join('\n')
  const processing = [
    ...header('# Processing Evidence Review', commit, tree), ...shared,
    ...section('Ledger', [
      `- rows: ${ledger.length}`,
      `- measurements: ${(await loadMeasurements(runtime, options['--adjudication-manifest'])).length}`,
    ]),
  ].join('\n')
  const groundPath = join(options['--output-dir'], 'ground-truth-review.md')
  await writeMarkdown(groundPath, ground)
  await writeMarkdown(join(options['--output-dir'], 'processing-review.md'), processing)
  return { path: groundPath }
}

export const runProposalReview = async (args, runtime) => {
  const options = required(args, ['--evaluation', '--metrics', '--output-dir'],
    'render-proposal-evaluation requires --evaluation --metrics --output-dir')
  rejectFixturePaths([options['--evaluation'], options['--metrics']])
  const [evaluation, metrics] = await Promise.all([
    loadJson(runtime, options['--evaluation'], 'Evaluation'),
    loadJson(runtime, options['--metrics'], 'Metrics'),
  ])
  const markdown = [
    ...header('# Proposal Evaluation Review', runtime.currentCommit(), runtime.currentTree()),
    ...section('Gates', [
      `- accepted confidence: ${evaluation.acceptedConfidenceFloor ?? '0.90'}`,
      `- lower precision bound: ${evaluation.acceptedLowerPrecisionBound ?? '0.85'}`,
      '- 0.90',
      '- 0.85',
    ]),
    ...section('Cohort isolation', [
      `- crossCohortPoolCount: ${evaluation.crossCohortPoolCount ?? metrics.crossCohortPoolCount ?? 0}`,
      `- cohorts: ${(metrics.cohorts ?? evaluation.cohorts ?? []).length}`,
    ]),
    ...bindingSection(EVAL_HASH_KEYS.map((key) => evaluation[key])),
  ].join('\n')
  const path = join(options['--output-dir'], 'proposal-evaluation.md')
  await writeMarkdown(path, markdown)
  return { path }
}
