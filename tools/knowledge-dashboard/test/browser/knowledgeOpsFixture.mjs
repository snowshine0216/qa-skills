import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { knowledgeDisplayRoot } from '../../lib/dashboardRoots.mjs'
import { referenceId } from '../../lib/referenceReader.mjs'

const repositoryRoot = resolve(import.meta.dirname, '..', '..', '..', '..')
const fixtureRoot = resolve(import.meta.dirname, '..', 'fixtures', 'knowledge-ops')
const legacyRunId = 'legacy-v1-all-fixture'
const ledgerRuns = Object.freeze([
  { run_id: 'new-all-ledger', created_at: '2026-08-07T10:00:00.000Z', updated_at: '2026-08-07T10:01:00.000Z', scope: 'all-releases', selected_release: null, status: 'awaiting-review', total_targets: 2, completed_targets: 2, targets: [{ target_key: 'source-a::26.08', source_id: 'source-a', release: '26.08' }, { target_key: 'source-b::26.07', source_id: 'source-b', release: '26.07' }], target_results: [{ target_key: 'source-a::26.08', source_id: 'source-a', release: '26.08', status: 'awaiting-review', counts: { writes: 0, downloads: 0 } }, { target_key: 'source-b::26.07', source_id: 'source-b', release: '26.07', status: 'awaiting-review', counts: { writes: 0, downloads: 0 } }] },
  { run_id: 'new-release-ledger', created_at: '2026-08-07T09:00:00.000Z', updated_at: '2026-08-07T09:01:00.000Z', scope: 'release', selected_release: '26.08', status: 'partial', total_targets: 1, completed_targets: 1, targets: [{ target_key: 'source-a::26.08', source_id: 'source-a', release: '26.08' }], target_results: [{ target_key: 'source-a::26.08', source_id: 'source-a', release: '26.08', title: 'New target evidence', status: 'partial', retry_eligible: true, counts: { writes: 0, downloads: 0 }, references: [{ reference_id: referenceId('knowledge', 'runs/sync-all-a193/manifest.json'), label: 'knowledge/runs/sync-all-a193/manifest.json' }] }] },
  { run_id: 'legacy-all-ledger', created_at: '2026-08-07T08:00:00.000Z', updated_at: '2026-08-07T08:01:00.000Z', scope: 'all-configured-sources', status: 'awaiting-review', total_sources: 2, completed_sources: 2, items: [{ item_id: 'legacy-unchanged', title: 'Multi-selection snapshots', source_id: 'source-a', release: '26.08', state: 'unchanged', produced_artifacts: [], retry_eligible: false }, { item_id: 'legacy-changed', title: 'Changed knowledge', source_id: 'source-a', release: '26.08', state: 'changed', produced_artifacts: [] }, { item_id: 'legacy-conflict', title: 'Conflicted knowledge', source_id: 'source-a', release: '26.08', state: 'conflict', produced_artifacts: [] }, { item_id: 'legacy-blocked', title: 'Google Map XMind', source_id: 'source-a', release: '26.08', state: 'blocked', diagnosis: 'XMind attachment is incomplete', produced_artifacts: [], retry_eligible: true, resume_eligible: true }] },
  { run_id: 'legacy-release-ledger', created_at: '2026-08-07T07:00:00.000Z', updated_at: '2026-08-07T07:01:00.000Z', source_id: 'source-a', release: '26.08', status: 'failed', items: [] },
  { run_id: 'unknown-ledger', created_at: '2026-08-07T06:00:00.000Z', updated_at: '2026-08-07T06:01:00.000Z', status: 'interrupted', items: [] },
])

const fillerCase = (suite, index) => ({
  case_id: `${suite.toUpperCase()}-fixture-${String(index).padStart(2, '0')}`,
  passed: true,
  metrics: { recall: 1, precision: 1, ndcg: 1, negative_hits: [] },
  selected: [`${suite}:fixture-${index}`],
  trace: { eligible: [], rejected: [] },
})

const phaseZeroCase = fixture => ({
  ...fixture,
  passed: true,
  metrics: { recall: 1, precision: 1, ndcg: 1, negative_hits: [] },
  selected: ['knowledge:document'],
  trace: {
    eligible: [{ artifact_id: 'knowledge:document', label: 'positive', reason: 'matched' }],
    rejected: [{ artifact_id: 'knowledge:dashboard', label: 'negative', reason: 'facet_mismatch' }],
  },
})

const goldenCase = {
  case_id: 'BCFR-4963',
  passed: true,
  scored: false,
  status: 'candidate',
  hierarchy_metrics: {
    branch_preservation: 1,
    hierarchy_digest_match: true,
    internal_group_count: 84,
    leaf_denominator: 118,
    section_placement_accuracy: 1,
    sibling_order_accuracy: 1,
  },
  compatibility_failures: [],
}

const legacyResult = phaseZero => ({
  schema_version: 1,
  suite: 'all',
  passed: true,
  offline: true,
  network_attempts: [],
  mutations: [],
  suites: [
    { suite: 'phase0', cases: [phaseZeroCase(phaseZero), ...Array.from({ length: 13 }, (_, index) => fillerCase('phase0', index + 1))] },
    { suite: 'phase45', cases: Array.from({ length: 11 }, (_, index) => fillerCase('phase45', index + 1)) },
    { suite: 'golden', cases: [goldenCase, ...Array.from({ length: 7 }, (_, index) => fillerCase('golden', index + 1))] },
  ],
})

const writeLegacyArtifacts = async (runRoot, result) => {
  const bytes = Buffer.from(`${JSON.stringify(result, null, 2)}\n`)
  const digest = createHash('sha256').update(bytes).digest('hex')
  await Promise.all([
    writeFile(join(runRoot, 'result.json'), bytes),
    writeFile(join(runRoot, 'result-digest.txt'), `${digest}\n`),
    writeFile(join(runRoot, 'eval-report.md'), '# Deterministic browser evaluation fixture\n\n33/33 cases passed.\n'),
    writeFile(join(runRoot, 'eval-report.html'), '<!doctype html><title>Deterministic browser evaluation fixture</title><p>33/33 cases passed.</p>\n'),
    writeFile(join(runRoot, 'import-metadata.json'), `${JSON.stringify({ schema_version: 1, imported: true, policy: 'legacy-v1/non-xmind-policy' }, null, 2)}\n`),
  ])
}

const mutableRoots = root => ({
  stateRoot: join(root, 'state'),
  syncRoot: join(root, 'state', 'sync'),
  evaluationRoot: join(root, 'evaluation'),
})

const seed = async root => {
  const mutable = mutableRoots(root)
  await Promise.all([
    cp(join(fixtureRoot, 'knowledge'), join(root, 'knowledge'), { recursive: true }),
    cp(join(fixtureRoot, 'config'), join(root, 'config'), { recursive: true }),
    cp(join(fixtureRoot, 'evaluation'), mutable.evaluationRoot, { recursive: true }),
    mkdir(mutable.stateRoot, { recursive: true }),
    mkdir(join(mutable.stateRoot, 'evaluation-runs'), { recursive: true }),
    mkdir(mutable.syncRoot, { recursive: true }),
    mkdir(join(mutable.syncRoot, 'runs'), { recursive: true }),
  ])
  return mutable
}

export async function createKnowledgeOpsFixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'knowledge-ops-fixture-')))
  const mutable = await seed(root)
  const roots = Object.freeze({
    codeRoot: repositoryRoot,
    mainRoot: repositoryRoot,
    configRoot: join(root, 'config'),
    knowledgeRoot: join(root, 'knowledge'),
    displayKnowledgeRoot: knowledgeDisplayRoot(root, join(root, 'knowledge')),
    outputRoot: join(root, 'state'),
    verificationRoot: join(root, 'verification'),
    ...mutable,
  })
  const reset = async () => {
    await rm(root, { recursive: true, force: true })
    await mkdir(root, { recursive: true })
    await seed(root)
  }
  const resetReviewState = async () => {
    await Promise.all(['journal', 'feedback', 'review-state'].map(async name => {
      const path = join(mutable.stateRoot, name)
      await rm(path, { recursive: true, force: true })
      await mkdir(path, { recursive: true })
    }))
  }
  const resetSyncState = async () => {
    await rm(join(mutable.syncRoot, 'runs'), { recursive: true, force: true })
    await mkdir(join(mutable.syncRoot, 'runs'), { recursive: true })
  }
  const resetEvaluationState = async () => {
    await Promise.all([
      'evaluation-drafts', 'evaluation-replays', 'evaluation-promotions', 'evaluation-requests',
    ].map(name => rm(join(mutable.stateRoot, name), { recursive: true, force: true })))
    const entries = await readdir(mutable.evaluationRoot, { withFileTypes: true })
    await Promise.all(entries.filter(entry => entry.isDirectory() && entry.name !== legacyRunId)
      .map(entry => rm(join(mutable.evaluationRoot, entry.name), { recursive: true, force: true })))
    await Promise.all([
      join(mutable.stateRoot, 'evaluation-replays', 'jobs'),
      join(mutable.stateRoot, 'evaluation-replays', 'requests'),
      join(mutable.stateRoot, 'evaluation-promotions', 'promotions'),
      join(mutable.stateRoot, 'evaluation-promotions', 'requests'),
      join(mutable.stateRoot, 'evaluation-promotions', 'decisions'),
    ].map(path => mkdir(path, { recursive: true })))
  }
  const dispose = () => rm(root, { recursive: true, force: true })
  return Object.freeze({ root, roots, reset, resetReviewState, resetSyncState, resetEvaluationState, dispose })
}

export async function seedLegacyEvaluation(evaluationRoot) {
  const phaseZero = JSON.parse(await readFile(join(fixtureRoot, 'evaluation', 'phase0.json'), 'utf8')).cases[0]
  const runRoot = join(evaluationRoot, legacyRunId)
  await mkdir(runRoot, { recursive: true })
  await writeLegacyArtifacts(runRoot, legacyResult(phaseZero))
  return runRoot
}

export async function seedSyncLedger(syncRoot) {
  await Promise.all(ledgerRuns.map(async run => {
    const directory = join(syncRoot, 'runs', run.run_id)
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'run.json'), `${JSON.stringify({ schema_version: 4, phases: [], attempts: [], items: [], ...run }, null, 2)}\n`)
  }))
  return ledgerRuns
}
