import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createCommandRegistry, dispatchCommand } from '../../lib/command-registry.mjs'
import { runCli } from '../../cli.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import {
  AS_OF, BUDGET_FIXTURE, PROJECTS, ROSTER_POLICY, TEST_FIXTURE_JSON, UNIVERSE,
  oid, runtime, tree, writeHistory, writeJson, writeProposalDataset, writeSourceManifest,
} from './fixtures.mjs'

const tempDir = (label) => mkdtemp(join(tmpdir(), `stage4-${label}-`))
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const csvProjects = ['--projects', PROJECTS]
const hash64 = /^[a-f0-9]{64}$/

const researchArgs = async (dir, extra = []) => {
  const fixture = await writeHistory(dir)
  const source = await writeSourceManifest(dir)
  return [
    'research-owner-history', '--fixture', fixture, ...csvProjects,
    '--source-manifest', source, '--output-dir', dir, ...extra,
  ]
}

const seedOwner = async (dir) => {
  const researched = await runCli(await researchArgs(dir), runtime)
  expect(researched.exitCode).toBe(0)
  const rosterPath = join(dir, 'final-eligible-roster.json')
  const rostered = await runCli([
    'review-owner-roster', '--candidate-universe', UNIVERSE, '--roster-policy', ROSTER_POLICY,
    '--corpus-manifest', join(dir, 'corpus', 'corpus-manifest.json'),
    '--processor-ledger', join(dir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'),
    '--approved-by', 'xuyin', '--output', rosterPath,
  ], runtime)
  expect(rostered.exitCode).toBe(0)
  const adjudicationPath = join(dir, 'adjudication', 'adjudication-manifest.json')
  const adjudicated = await runCli([
    'adjudicate-owner-ground-truth', '--read-only',
    '--corpus-manifest', join(dir, 'corpus', 'corpus-manifest.json'),
    '--processor-ledger', join(dir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'),
    '--roster-approval', rosterPath, '--reviewer', 'xuyin', '--output', adjudicationPath,
  ], runtime)
  expect(adjudicated.exitCode).toBe(0)
  const frozenPath = join(dir, 'frozen', 'frozen-evaluation-manifest.json')
  const frozen = await runCli([
    'freeze-owner-evaluation',
    '--corpus-manifest', join(dir, 'corpus', 'corpus-manifest.json'),
    '--adjudication-manifest', adjudicationPath, '--roster-approval', rosterPath,
    '--reviewer', 'xuyin', '--output', frozenPath,
  ], runtime)
  expect(frozen.exitCode).toBe(0)
  return {
    corpus: join(dir, 'corpus', 'corpus-manifest.json'),
    ledger: join(dir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'),
    roster: rosterPath,
    adjudication: adjudicationPath,
    frozen: frozenPath,
  }
}

describe('stage4 runtime commands', () => {
  it('research-owner-history writes a body-free corpus and ledger under the injected temp root', async () => {
    const outputDir = await tempDir('research')
    const result = await runCli(await researchArgs(outputDir), runtime)
    const corpus = await readJson(join(outputDir, 'corpus', 'corpus-manifest.json'))
    const ledger = (await readFile(join(outputDir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'), 'utf8'))
      .trim().split('\n').map((line) => JSON.parse(line))
    expect(result.exitCode).toBe(0)
    expect(corpus.jiraAsOf).toBe(AS_OF)
    expect(corpus.projects).toEqual(PROJECTS.split(','))
    expect(corpus.candidates).toHaveLength(12)
    expect(corpus.candidateCommit).toBe(oid)
    expect(JSON.stringify({ corpus, ledger })).not.toMatch(/body|displayName|description/i)
    expect(ledger.every((row) => row.schemaVersion === 'customer-defect-triage/comment-processor-ledger/v1')).toBe(true)
  })

  it('research-owner-history --live --read-only uses the injected adapter and never writes Jira', async () => {
    const outputDir = await tempDir('live')
    const source = await writeSourceManifest(outputDir, {
      candidates: [{ key: 'BCDA-10700' }, { key: 'BCFR-100' }],
      records: [{ issueKey: 'BCDA-10700' }, { issueKey: 'BCIN-9' }],
    })
    const adapter = {
      fetchCompleteIssues: vi.fn(async () => ({ issues: [] })),
      addComment: vi.fn(async () => {
        throw new Error('adapter write')
      }),
    }
    const result = await runCli([
      'research-owner-history', '--live', '--read-only', ...csvProjects,
      '--source-manifest', source, '--output-dir', outputDir,
    ], { ...runtime, createReadOnlyJiraAdapter: () => adapter, jiraConfig: {} })
    expect(result.exitCode).toBe(0)
    expect(adapter.fetchCompleteIssues).toHaveBeenCalledOnce()
    expect(adapter.addComment).not.toHaveBeenCalled()
  })

  it('research-owner-history --live hydrates Stage 1 keys and does not pass the cutoff as since', async () => {
    const outputDir = await tempDir('live-keys')
    const keys = ['BCDA-10700', 'BCFR-201', 'BCIN-9']
    const source = await writeSourceManifest(outputDir, {
      generatedAt: AS_OF,
      candidates: keys.map((key) => ({ key })),
      records: keys.map((issueKey) => ({ issueKey })),
    })
    const adapter = {
      fetchCompleteIssues: vi.fn(async (_config, _source, options) => {
        if (options?.since === AS_OF) throw new Error('cutoff must not be used as since')
        return { issues: [] }
      }),
    }
    const result = await runCli([
      'research-owner-history', '--live', '--read-only', ...csvProjects,
      '--jira-as-of', AS_OF, '--source-manifest', source, '--output-dir', outputDir,
    ], { ...runtime, createReadOnlyJiraAdapter: () => adapter, jiraConfig: {} })
    const [, , options] = adapter.fetchCompleteIssues.mock.calls[0] ?? []
    expect(result.exitCode).toBe(0)
    expect(adapter.fetchCompleteIssues).toHaveBeenCalledOnce()
    expect(options.since).toBeUndefined()
    expect(options.issueKeys).toEqual(keys)
    expect(options.trackedOpenKeys).toBeUndefined()
  })

  it('research-owner-history keeps the requested Stage 1 issue key after a Jira move', async () => {
    const outputDir = await tempDir('moved-key')
    const source = await writeSourceManifest(outputDir, {
      candidates: [{ key: 'BCDA-2945' }],
      records: [{ issueKey: 'BCDA-2945' }],
    })
    const adapter = {
      fetchCompleteIssues: vi.fn(async () => ({
        issues: [{
          issue: { key: 'CILI-65', fields: { updated: '2026-08-05T06:00:00.000Z' } },
          comments: [{
            id: '1',
            created: '2026-08-05T05:01:00.000Z',
            author: { accountId: 'x', accountType: 'atlassian' },
          }],
        }],
      })),
    }
    const result = await runCli([
      'research-owner-history', '--live', '--read-only', ...csvProjects,
      '--source-manifest', source, '--output-dir', outputDir,
    ], { ...runtime, createReadOnlyJiraAdapter: () => adapter, jiraConfig: {} })
    const corpus = await readJson(join(outputDir, 'corpus', 'corpus-manifest.json'))
    const ledger = (await readFile(join(outputDir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'), 'utf8'))
      .trim().split('\n').map((line) => JSON.parse(line))
    expect(result.exitCode).toBe(0)
    expect(corpus.generations.map((row) => row.issueKey)).toEqual(['BCDA-2945'])
    expect(ledger.map((row) => row.issueKey)).toEqual(['BCDA-2945'])
  })

  it('research-owner-history binds ledger facts to the Stage 2 comment inventory', async () => {
    const outputDir = await tempDir('inventory-bind')
    const inventoryAsOf = '2026-08-10T01:33:05.412Z'
    const inventoryRevision = '2026-08-05T06:00:00.000Z'
    const source = await writeSourceManifest(outputDir, {
      generatedAt: AS_OF,
      candidates: [{ key: 'BCDA-2945' }],
      records: [{ issueKey: 'BCDA-2945' }],
    })
    const inventory = await writeJson(join(outputDir, 'full-comment-inventory.json'), {
      schemaVersion: 'customer-defect-triage/full-comment-inventory/v1',
      comments: [{
        issueKey: 'BCDA-2945',
        lifecycleGeneration: 1,
        commentId: '1',
        commentCreatedAt: '2026-08-05T05:01:00.000Z',
        authorAccountId: 'x',
        authorAccountType: 'atlassian',
        sourceRevision: inventoryRevision,
        sourcePolicyVersion: 'customer-defect-source-v2',
        redactionProfileVersion: 'customer-defect-redaction-v2',
        asOfCutoff: inventoryAsOf,
      }],
    })
    const adapter = {
      fetchCompleteIssues: vi.fn(async () => ({
        issues: [{
          issue: { key: 'CILI-65', fields: { updated: '2026-08-12T00:00:00.000Z' } },
          comments: [{
            id: '1',
            created: '2026-08-05T05:01:00.000Z',
            author: { accountId: 'x', accountType: 'atlassian' },
          }],
        }],
      })),
    }
    const result = await runCli([
      'research-owner-history', '--live', '--read-only', ...csvProjects,
      '--source-manifest', source, '--comment-inventory', inventory, '--output-dir', outputDir,
    ], { ...runtime, createReadOnlyJiraAdapter: () => adapter, jiraConfig: {} })
    const corpus = await readJson(join(outputDir, 'corpus', 'corpus-manifest.json'))
    const [row] = (await readFile(join(outputDir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'), 'utf8'))
      .trim().split('\n').map((line) => JSON.parse(line))
    expect(result.exitCode).toBe(0)
    expect(corpus.jiraAsOf).toBe(inventoryAsOf)
    expect(row).toMatchObject({
      issueKey: 'BCDA-2945',
      commentId: '1',
      commentCreatedAt: '2026-08-05T05:01:00.000Z',
      authorAccountId: 'x',
      authorAccountType: 'atlassian',
      sourceRevision: inventoryRevision,
      asOfCutoff: inventoryAsOf,
    })
    expect(row.sourceRevision).not.toBe('2026-08-12T00:00:00.000Z')
  })

  it('research-owner-history fails closed when live author facts disagree with the inventory', async () => {
    const outputDir = await tempDir('inventory-mismatch')
    const source = await writeSourceManifest(outputDir, {
      candidates: [{ key: 'BCDA-2945' }],
      records: [{ issueKey: 'BCDA-2945' }],
    })
    const inventory = await writeJson(join(outputDir, 'full-comment-inventory.json'), {
      schemaVersion: 'customer-defect-triage/full-comment-inventory/v1',
      comments: [{
        issueKey: 'BCDA-2945',
        lifecycleGeneration: 1,
        commentId: '1',
        commentCreatedAt: '2026-08-05T05:01:00.000Z',
        authorAccountId: 'x',
        authorAccountType: 'atlassian',
        sourceRevision: '2026-08-05T06:00:00.000Z',
        asOfCutoff: '2026-08-10T01:33:05.412Z',
      }],
    })
    const adapter = {
      fetchCompleteIssues: vi.fn(async () => ({
        issues: [{
          issue: { key: 'CILI-65', fields: { updated: '2026-08-12T00:00:00.000Z' } },
          comments: [{
            id: '1',
            created: '2026-08-05T05:01:00.000Z',
            author: { accountId: 'other', accountType: 'atlassian' },
          }],
        }],
      })),
    }
    const result = await runCli([
      'research-owner-history', '--live', '--read-only', ...csvProjects,
      '--source-manifest', source, '--comment-inventory', inventory, '--output-dir', outputDir,
    ], { ...runtime, createReadOnlyJiraAdapter: () => adapter, jiraConfig: {} })
    expect(result.exitCode).toBe(3)
    expect(result.stderr).toMatch(/inventory fact mismatch/i)
  })

  it('research-owner-history --live without --read-only is a usage error', async () => {
    const outputDir = await tempDir('live-write')
    const result = await runCli([
      'research-owner-history', '--live', ...csvProjects, '--output-dir', outputDir,
    ], runtime)
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(/--read-only/)
  })

  it('review-owner-roster succeeds only for approved-by xuyin', async () => {
    const dir = await tempDir('roster')
    await runCli(await researchArgs(dir), runtime)
    const denied = await runCli([
      'review-owner-roster', '--candidate-universe', UNIVERSE, '--roster-policy', ROSTER_POLICY,
      '--corpus-manifest', join(dir, 'corpus', 'corpus-manifest.json'),
      '--processor-ledger', join(dir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'),
      '--approved-by', 'not-xuyin', '--output', join(dir, 'denied.json'),
    ], runtime)
    const allowed = await runCli([
      'review-owner-roster', '--candidate-universe', UNIVERSE, '--roster-policy', ROSTER_POLICY,
      '--corpus-manifest', join(dir, 'corpus', 'corpus-manifest.json'),
      '--processor-ledger', join(dir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'),
      '--approved-by', 'xuyin', '--output', join(dir, 'approved.json'),
    ], runtime)
    expect(denied.exitCode).toBe(3)
    expect(allowed.exitCode).toBe(0)
    expect(await readJson(join(dir, 'approved.json'))).toMatchObject({
      approvedBy: 'xuyin', candidateCommit: oid, candidateTree: tree,
    })
  })

  it('verify-real-owner-evaluation writes the sealed owner verification schema', async () => {
    const dir = await tempDir('verify')
    const paths = await seedOwner(dir)
    const outputDir = join(dir, 'verification')
    const result = await runCli([
      'verify-real-owner-evaluation', '--expected-projects', PROJECTS,
      '--corpus-manifest', paths.corpus, '--processor-ledger', paths.ledger,
      '--roster-approval', paths.roster, '--adjudication-manifest', paths.adjudication,
      '--frozen-evaluation-manifest', paths.frozen, '--output-dir', outputDir,
    ], runtime)
    const document = await readJson(join(outputDir, 'result.json'))
    expect(result.exitCode).toBe(0)
    expect(document).toMatchObject({
      schemaVersion: 'customer-defect-triage/real-owner-evaluation-verification/v1',
      candidateCommit: oid, candidateTree: tree, status: 'green', residualFindingCount: 0,
      realFiveProjectCorpus: true, candidateUniverseCount: 12, rosterApproved: true,
      rosterHashMismatchCount: 0, preApprovalFinalReductionCount: 0,
      unreviewedGenerationCount: 0, hashMismatchCount: 0,
    })
    expect(document.metrics).toEqual(expect.any(Object))
    for (const key of [
      'corpusManifestSha256', 'processorLedgerSha256', 'rosterApprovalSha256',
      'adjudicationManifestSha256', 'frozenEvaluationManifestSha256',
    ]) expect(document[key]).toMatch(hash64)
  })

  it('verify-real-owner-evaluation rejects scripts/test fixture paths when --expected-projects is set', async () => {
    const dir = await tempDir('reject-a1')
    const result = await runCli([
      'verify-real-owner-evaluation', '--expected-projects', PROJECTS,
      '--corpus-manifest', TEST_FIXTURE_JSON, '--processor-ledger', TEST_FIXTURE_JSON,
      '--roster-approval', TEST_FIXTURE_JSON, '--adjudication-manifest', TEST_FIXTURE_JSON,
      '--frozen-evaluation-manifest', TEST_FIXTURE_JSON, '--output-dir', dir,
    ], runtime)
    expect(result.exitCode).toBe(3)
    expect(result.stderr).toMatch(/fixture/i)
  })

  it('verify-real-ranking-decisions writes ranking profile hashes and zero counts', async () => {
    const dir = await tempDir('ranking')
    const paths = await seedOwner(dir)
    const output = join(dir, 'real-result.json')
    const result = await runCli([
      'verify-real-ranking-decisions', '--frozen-evaluation-manifest', paths.frozen,
      '--roster-approval', paths.roster, '--output', output,
    ], runtime)
    const document = await readJson(output)
    expect(result.exitCode).toBe(0)
    expect(document).toMatchObject({
      candidateCommit: oid, candidateTree: tree, status: 'green', residualFindingCount: 0,
      outOfRosterRankedIdCount: 0, nonRosterNonAbstentionCount: 0,
      overlapApplicableCount: 0, decisionReuseMismatchCount: 0,
    })
    expect(document.frozenEvaluationManifestSha256).toMatch(hash64)
    expect(document.rosterApprovalSha256).toMatch(hash64)
    expect(document.proposalBundleSha256).toMatch(hash64)
  })

  it('evaluate-proposals and metrics/budget verifiers write the sealed result profiles', async () => {
    const dir = await tempDir('proposals')
    const dataset = await writeProposalDataset(dir)
    const a3 = join(dir, 'A3')
    const evaluated = await runCli([
      'evaluate-proposals', '--dataset-manifest', dataset,
      '--threshold', '0.90', '--minimum-lower-bound', '0.85', '--output-dir', a3,
    ], runtime)
    const calibration = await readJson(join(a3, 'result.json'))
    expect(evaluated.exitCode).toBe(0)
    expect(calibration).toMatchObject({
      candidateCommit: oid, candidateTree: tree, status: 'green', residualFindingCount: 0,
      rawScoresPresentedAsProbabilities: false, crossCohortPoolCount: 0,
    })
    expect(calibration.acceptedConfidenceFloor).toBeGreaterThanOrEqual(0.9)
    expect(calibration.acceptedLowerPrecisionBound).toBeGreaterThanOrEqual(0.85)
    expect(calibration.frozenEvaluationManifestSha256).toMatch(hash64)
    expect(calibration.evaluationSha256).toMatch(hash64)
    const a4 = join(dir, 'A4')
    const metrics = await runCli([
      'reconcile-proposal-metrics', '--evaluation', join(a3, 'result.json'),
      '--frozen-evaluation-manifest', dataset, '--output-dir', a4,
    ], runtime)
    const metricDoc = await readJson(join(a4, 'result.json'))
    expect(metrics.exitCode).toBe(0)
    expect(metricDoc).toMatchObject({
      metricMismatchCount: 0, zeroDenominatorRenderedNull: true, cohortFieldsComplete: true,
    })
    expect(metricDoc.evaluationSha256).toMatch(hash64)
    expect(metricDoc.frozenEvaluationManifestSha256).toMatch(hash64)
    const a5 = join(dir, 'A5')
    const budgets = await runCli([
      'verify-proposal-budgets', '--boundary-fixture', BUDGET_FIXTURE,
      '--evaluation', join(a3, 'result.json'), '--frozen-evaluation-manifest', dataset,
      '--output-dir', a5,
    ], runtime)
    const budgetDoc = await readJson(join(a5, 'result.json'))
    expect(budgets.exitCode).toBe(0)
    expect(budgetDoc).toMatchObject({
      missingAttemptEvidenceCount: 0, budgetMismatchCount: 0, backfillCountersIsolated: true,
    })
    expect(budgetDoc.versionBundleSha256).toMatch(hash64)
    expect(budgetDoc.evaluationSha256).toMatch(hash64)
    expect(budgetDoc.frozenEvaluationManifestSha256).toMatch(hash64)
  })

  it('evaluate-proposals, metrics, and E1/E2 reject scripts/test fixture inputs', async () => {
    const dir = await tempDir('reject-rest')
    const a3 = await runCli([
      'evaluate-proposals', '--dataset-manifest', TEST_FIXTURE_JSON,
      '--threshold', '0.90', '--minimum-lower-bound', '0.85', '--output-dir', dir,
    ], runtime)
    const a4 = await runCli([
      'reconcile-proposal-metrics', '--evaluation', TEST_FIXTURE_JSON,
      '--frozen-evaluation-manifest', TEST_FIXTURE_JSON, '--output-dir', dir,
    ], runtime)
    const e1 = await runCli([
      'review-owner-ground-truth', '--corpus-manifest', TEST_FIXTURE_JSON,
      '--processor-ledger', TEST_FIXTURE_JSON, '--roster-approval', TEST_FIXTURE_JSON,
      '--adjudication-manifest', TEST_FIXTURE_JSON, '--frozen-evaluation-manifest', TEST_FIXTURE_JSON,
      '--approved-by', 'xuyin', '--output-dir', dir,
    ], runtime)
    const e2 = await runCli([
      'render-proposal-evaluation', '--evaluation', TEST_FIXTURE_JSON,
      '--metrics', TEST_FIXTURE_JSON, '--output-dir', dir,
    ], runtime)
    expect([a3.exitCode, a4.exitCode, e1.exitCode, e2.exitCode]).toEqual([3, 3, 3, 3])
    expect(`${a3.stderr}${a4.stderr}${e1.stderr}${e2.stderr}`).toMatch(/fixture/i)
  })

  it('review-owner-ground-truth and render-proposal-evaluation write E1/E2 markdown contracts', async () => {
    const dir = await tempDir('reviews')
    const paths = await seedOwner(dir)
    const e1Dir = join(dir, 'E1')
    const e1 = await runCli([
      'review-owner-ground-truth', '--corpus-manifest', paths.corpus,
      '--processor-ledger', paths.ledger, '--roster-approval', paths.roster,
      '--adjudication-manifest', paths.adjudication, '--frozen-evaluation-manifest', paths.frozen,
      '--approved-by', 'xuyin', '--output-dir', e1Dir,
    ], runtime)
    const ground = await readFile(join(e1Dir, 'ground-truth-review.md'), 'utf8')
    const processing = await readFile(join(e1Dir, 'processing-review.md'), 'utf8')
    const seedHashes = await Promise.all([
      paths.corpus, paths.ledger, paths.roster, paths.adjudication, paths.frozen,
    ].map(async (path) => sha256(await readFile(path))))
    expect(e1.exitCode).toBe(0)
    expect(ground).toContain('# Owner Ground Truth Review')
    expect(processing).toContain('# Processing Evidence Review')
    for (const markdown of [ground, processing]) {
      expect(markdown).toContain('## Approved roster')
      expect(markdown).toContain('## Frozen evaluation')
      expect(markdown).toContain(`candidateCommit: ${oid}`)
      expect(markdown).toContain(`candidateTree: ${tree}`)
      expect(markdown).toMatch(/status:\s*green\b/)
      for (const hex of seedHashes) expect(markdown).toContain(hex)
    }
    const a3 = join(dir, 'A3')
    await runCli([
      'evaluate-proposals', '--dataset-manifest', paths.frozen,
      '--threshold', '0.90', '--minimum-lower-bound', '0.85', '--output-dir', a3,
    ], runtime)
    const a4 = join(dir, 'A4')
    await runCli([
      'reconcile-proposal-metrics', '--evaluation', join(a3, 'result.json'),
      '--frozen-evaluation-manifest', paths.frozen, '--output-dir', a4,
    ], runtime)
    const e2Dir = join(dir, 'E2')
    const e2 = await runCli([
      'render-proposal-evaluation', '--evaluation', join(a3, 'result.json'),
      '--metrics', join(a4, 'result.json'), '--output-dir', e2Dir,
    ], runtime)
    const proposal = await readFile(join(e2Dir, 'proposal-evaluation.md'), 'utf8')
    expect(e2.exitCode).toBe(0)
    expect(proposal).toContain('# Proposal Evaluation Review')
    expect(proposal).toContain('0.90')
    expect(proposal).toContain('0.85')
    expect(proposal).toContain('## Cohort isolation')
    for (const hex of seedHashes) expect(proposal).toContain(hex)
  })

  it('registers Stage 4 verbs without overriding write-gate or require-gate', async () => {
    const help = await dispatchCommand(['help'], createCommandRegistry({}))
    const writeGate = vi.fn(async () => ({ path: '/tmp/gate.json' }))
    const written = await runCli([
      'write-gate', '--stage', '1', '--automated', 'A1,A2,A3,A4,A5',
      '--eyeball', 'E1,E2', '--decision', 'green', '--approved-by', 'xuyin',
    ], { home: () => '/tmp', writeGate })
    const requireGate = await runCli(['require-gate'])
    expect(help.stdout).toContain('research-owner-history')
    expect(help.stdout).toContain('render-proposal-evaluation')
    expect(written.exitCode).toBe(0)
    expect(writeGate).toHaveBeenCalledOnce()
    expect(requireGate.exitCode).toBe(1)
    expect(requireGate.stderr).toContain('require-gate requires --stage')
  })
})
