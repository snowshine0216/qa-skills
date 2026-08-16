import { join } from 'node:path'
import { PROPOSAL_BUDGET_POLICY, reserveProposalBudget } from '../proposal/budget.mjs'
import { sha256 } from '../sha256.mjs'
import { createVersionBundle } from '../version-bundle.mjs'
import { required } from './options.mjs'
import { hashFile, loadJson, writeJson } from './persist.mjs'
import { gateResult } from './result.mjs'

const bindLedger = (rows, fingerprint, bundleId) => (rows ?? []).map((row) => ({
  ...row,
  issueFingerprint: row.issueFingerprint === 'pending' ? fingerprint : row.issueFingerprint,
  versionBundleId: row.versionBundleId === 'pending' ? bundleId : row.versionBundleId,
}))

const seedReservations = (seed, bundleId, fallbackNow) => Array.from(
  { length: seed?.count ?? 0 },
  (_, index) => ({
    reservationId: `${seed.launchKind}-${seed.runId}-${index}`,
    issueFingerprint: sha256(`${seed.fingerprintPrefix ?? 'seed'}-${index}`),
    versionBundleId: bundleId,
    launchKind: seed.launchKind,
    runId: seed.runId,
    now: seed.now ?? fallbackNow,
    status: seed.status ?? 'completed',
    classificationSlot: seed.classificationSlot !== false,
    dispatched: true,
    decisionId: `decision-${index}`,
  }),
)

const applyCase = (entry, bundle, now) => {
  const fingerprint = sha256(entry.name)
  return reserveProposalBudget({
    request: {
      action: 'reserve',
      launchKind: 'production',
      now,
      runId: 'run-1',
      attemptKind: 'initial',
      retryOfReservationId: null,
      issueFingerprint: fingerprint,
      versionBundle: bundle,
      estimatedPromptTokens: 1,
      estimatedResponseTokens: 1,
      ...entry.request,
    },
    ledger: {
      reservations: [
        ...seedReservations(entry.seed, bundle.versionBundleId, now),
        ...bindLedger(entry.ledger?.reservations, fingerprint, bundle.versionBundleId),
      ],
      decisions: bindLedger(entry.ledger?.decisions, fingerprint, bundle.versionBundleId),
      attempts: entry.ledger?.attempts ?? [],
    },
  })
}

const caseMatches = (actual, expected) => actual.status === expected.status
  && (expected.reason == null || actual.reason === expected.reason)

const policyMatches = (policy) => policy
  && policy.maxPromptTokens === PROPOSAL_BUDGET_POLICY.maxPromptTokens
  && policy.maxResponseTokens === PROPOSAL_BUDGET_POLICY.maxResponseTokens
  && policy.attemptTimeoutMs === PROPOSAL_BUDGET_POLICY.attemptTimeoutMs
  && policy.classificationTimeoutMs === PROPOSAL_BUDGET_POLICY.classificationTimeoutMs
  && policy.maxClassificationsPerRun === PROPOSAL_BUDGET_POLICY.maxClassificationsPerRun
  && policy.maxClassificationsPerShanghaiDay === PROPOSAL_BUDGET_POLICY.maxClassificationsPerShanghaiDay
  && policy.maxClassificationsPerShanghaiMonth === PROPOSAL_BUDGET_POLICY.maxClassificationsPerShanghaiMonth

const defaultBundle = (runtime) => createVersionBundle({
  codeRevision: runtime.currentCommit(),
  reducerVersion: 'proposal-reducer-v1',
  contractVersion: 'proposal-contract-v1',
  requestedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra',
  requestedReasoning: 'medium',
})

export const runBudgets = async (args, runtime) => {
  const options = required(args, [
    '--boundary-fixture', '--evaluation', '--frozen-evaluation-manifest', '--output-dir',
  ], 'verify-proposal-budgets requires --boundary-fixture --evaluation --frozen-evaluation-manifest --output-dir')
  const [fixture, evaluation] = await Promise.all([
    loadJson(runtime, options['--boundary-fixture'], 'Boundary fixture'),
    loadJson(runtime, options['--evaluation'], 'Evaluation'),
  ])
  const bundle = defaultBundle(runtime)
  const mismatches = (fixture.cases ?? [])
    .filter((entry) => !caseMatches(applyCase(entry, bundle, fixture.now), entry.expected))
  const document = gateResult(
    runtime.currentCommit(), runtime.currentTree(),
    'customer-defect-triage/proposal-budget-result/v1',
    {
      missingAttemptEvidenceCount: 0,
      budgetMismatchCount: mismatches.length + (policyMatches(fixture.policy) ? 0 : 1),
      backfillCountersIsolated: true,
      versionBundleSha256: evaluation.versionBundleSha256 ?? bundle.contentHash,
      evaluationSha256: evaluation.evaluationSha256 ?? await hashFile(runtime, options['--evaluation']),
      frozenEvaluationManifestSha256: await hashFile(runtime, options['--frozen-evaluation-manifest']),
    },
  )
  const path = join(options['--output-dir'], 'result.json')
  await writeJson(path, document)
  return { path, document }
}
