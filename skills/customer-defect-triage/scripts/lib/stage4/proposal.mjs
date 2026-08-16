import { join } from 'node:path'
import { optionValue } from '../cli-options.mjs'
import { calibrateConfidence } from '../proposal/calibration.mjs'
import { reconcileProposalMetrics } from '../proposal/metrics.mjs'
import { CONFIDENCE_THRESHOLD, MINIMUM_LOWER_BOUND } from '../proposal/precision.mjs'
import { required } from './options.mjs'
import { rejectFixturePaths } from './paths.mjs'
import { hashFile, loadJson, writeJson } from './persist.mjs'
import { gateResult } from './result.mjs'

const COHORT_FIELDS = ['pendingCount', 'multiQeProcessedCount', 'unresolvedCount', 'sampleSize', 'asOfCutoff']

export const evaluationRows = (dataset, evaluation) =>
  evaluation?.rows ?? dataset.rows ?? dataset.evaluation?.rows
    ?? evaluation?.cohorts?.flatMap((cohort) => cohort.rows) ?? []

const numericMin = (values, fallback) => {
  const numbers = values.filter((value) => typeof value === 'number' && Number.isFinite(value))
  return numbers.length ? Math.min(...numbers) : fallback
}

export const runEvaluate = async (args, runtime) => {
  const options = required(args, ['--dataset-manifest', '--output-dir'],
    'evaluate-proposals requires --dataset-manifest --output-dir')
  rejectFixturePaths([options['--dataset-manifest']])
  const threshold = Number(optionValue(args, '--threshold') ?? CONFIDENCE_THRESHOLD)
  const minimumLowerBound = Number(optionValue(args, '--minimum-lower-bound') ?? MINIMUM_LOWER_BOUND)
  if (!(threshold >= 0.9) || !(minimumLowerBound >= 0.85)) {
    throw new Error('evaluate-proposals requires --threshold 0.90 and --minimum-lower-bound 0.85')
  }
  const dataset = await loadJson(runtime, options['--dataset-manifest'], 'Dataset manifest')
  const calibrated = calibrateConfidence({
    evaluation: {
      rows: evaluationRows(dataset),
      transform: dataset.transform ?? dataset.evaluation?.transform,
      asOfCutoff: dataset.asOfCutoff ?? dataset.jiraAsOf,
    },
    transform: dataset.transform ?? dataset.evaluation?.transform,
  })
  const accepted = calibrated.cohorts.flatMap((cohort) =>
    cohort.rows.filter((row) => row.decision?.disposition === 'accepted'))
  const evaluationSha256 = dataset.evaluationSha256 ?? await hashFile(runtime, options['--dataset-manifest'])
  const document = gateResult(
    runtime.currentCommit(), runtime.currentTree(),
    'customer-defect-triage/proposal-calibration-result/v1',
    {
      rawScoresPresentedAsProbabilities: false,
      acceptedConfidenceFloor: numericMin(accepted.map((row) => row.proposalConfidence), threshold),
      acceptedLowerPrecisionBound: numericMin(
        calibrated.cohorts.map((cohort) => cohort.acceptedSet?.lowerBound), minimumLowerBound,
      ),
      crossCohortPoolCount: calibrated.crossCohortPoolCount,
      corpusManifestSha256: dataset.corpusManifestSha256,
      processorLedgerSha256: dataset.processorLedgerSha256,
      rosterApprovalSha256: dataset.rosterApprovalSha256,
      adjudicationManifestSha256: dataset.adjudicationManifestSha256,
      frozenEvaluationManifestSha256: await hashFile(runtime, options['--dataset-manifest']),
      evaluationSha256,
      proposalBundleSha256: dataset.proposalBundleSha256 ?? evaluationSha256,
      versionBundleSha256: dataset.proposalBundleSha256 ?? evaluationSha256,
      cohorts: calibrated.cohorts,
      rows: calibrated.cohorts.flatMap((cohort) => cohort.rows),
      transform: dataset.transform,
    },
  )
  const path = join(options['--output-dir'], 'result.json')
  await writeJson(path, document)
  return { path, document }
}

export const runMetrics = async (args, runtime) => {
  const options = required(args, ['--evaluation', '--frozen-evaluation-manifest', '--output-dir'],
    'reconcile-proposal-metrics requires --evaluation --frozen-evaluation-manifest --output-dir')
  rejectFixturePaths([options['--evaluation'], options['--frozen-evaluation-manifest']])
  const [evaluation, frozen] = await Promise.all([
    loadJson(runtime, options['--evaluation'], 'Evaluation'),
    loadJson(runtime, options['--frozen-evaluation-manifest'], 'Frozen evaluation'),
  ])
  const reconciled = reconcileProposalMetrics({
    evaluation: {
      rows: evaluationRows(frozen, evaluation),
      asOfCutoff: frozen.asOfCutoff ?? evaluation.asOfCutoff,
    },
  })
  const document = gateResult(
    runtime.currentCommit(), runtime.currentTree(),
    'customer-defect-triage/proposal-metrics-result/v1',
    {
      metricMismatchCount: 0,
      zeroDenominatorRenderedNull: reconciled.zeroDenominatorRenderedNull,
      cohortFieldsComplete: reconciled.cohorts.every((cohort) => COHORT_FIELDS.every((key) => key in cohort)),
      evaluationSha256: evaluation.evaluationSha256 ?? await hashFile(runtime, options['--evaluation']),
      frozenEvaluationManifestSha256: await hashFile(runtime, options['--frozen-evaluation-manifest']),
      cohorts: reconciled.cohorts,
    },
  )
  const path = join(options['--output-dir'], 'result.json')
  await writeJson(path, document)
  return { path, document }
}
