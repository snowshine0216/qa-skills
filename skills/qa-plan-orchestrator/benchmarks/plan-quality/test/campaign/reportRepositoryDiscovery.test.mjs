import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { discoverIssuedAttempts, repetitionStatus } from '../../lib/campaign/reportRepository.mjs'
import { buildCampaignReport } from '../../lib/campaign/reportBuilder.mjs'
import { semanticDestination } from '../../lib/campaign/semanticContract.mjs'
import { deriveReconciliationProjection } from '../../lib/campaign/reconciliationProjection.mjs'

const hash = value => createHash('sha256').update(value).digest('hex')
const json = value => `${JSON.stringify(value)}\n`
const resultBytes = json({ role: 'qa-plan-comparator', verdicts: { 'golden-1': 'covered' } })
const directoryDigest = hash(`result.json\0${resultBytes}\0`)
const identity = attempt => ({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt })
const coordinate = path => ({ path, digest: 'a'.repeat(64), line: 1, ordinal: 1, title: 'scenario' })
const golden = { id: 'golden-1', kind: 'golden', priority: 'P0', status: 'covered', post_cutoff: false, unsupported: false, generated_coordinate: coordinate('/plan.md'), answer_coordinate: coordinate('/golden.json'), support_coordinates: [], support_refs: [], judges: ['generated-vs-golden'] }
const receipt = ({ value, destination, run }) => ({ schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', identity: value, judge: 'generated-vs-golden', run, role: 'qa-plan-comparator', source: `/source/${run}`, destination, source_digest: directoryDigest, destination_digest: directoryDigest, created: true, no_replace: true, artifact: { path: join(destination, 'result.json'), digest: hash(resultBytes) }, id: 'golden-1', verdict: 'covered' })

const writeAttempt = async ({ outputRoot, attempt, exactStatus = 'valid', reconciliationStatus = exactStatus }) => {
  const value = identity(attempt); const root = join(outputRoot, 'evaluations', value.case_id, value.lane, 'trial-1', `attempt-${attempt}`)
  await mkdir(root, { recursive: true })
  const exactRow = { ...golden, generated_coordinate: coordinate(`/plan/attempt-${attempt}`), answer_coordinate: coordinate(`/evidence/attempt-${attempt}`) }
  const exact = { status: exactStatus, identity: value, rows: exactStatus === 'valid' ? [exactRow] : [], checks: [{ name: `attempt-${attempt}-exact`, status: 'valid', evidence_coordinates: [{ path: `/evidence/attempt-${attempt}`, digest: 'a'.repeat(64) }] }], measurements: { contamination_count: 0 } }
  const receipts = exactStatus === 'valid' ? await Promise.all([1, 2].map(async run => {
    const destination = semanticDestination({ outputRoot, identity: value, judge: 'generated-vs-golden', run })
    await mkdir(destination, { recursive: true }); await writeFile(join(destination, 'result.json'), resultBytes)
    return receipt({ value, destination, run })
  })) : []
  const reconciliation = { status: reconciliationStatus, denominators: { eligible: attempt }, rows: exactStatus === 'valid' ? [deriveReconciliationProjection({ identity: value, exact: exactRow, semantic_receipts: receipts.map(row => ({ ...row, receipt: row })) })] : [] }
  const paths = { exact: join(root, 'exact.json'), semantic: join(root, 'semantic-receipts.json'), reconciliation: join(root, 'reconciliation.json') }
  await Promise.all([writeFile(paths.exact, json(exact)), writeFile(paths.semantic, json({ receipts })), writeFile(paths.reconciliation, json(reconciliation))])
  const issued = Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([name, path]) => [name, { path, digest: hash(await readFile(path)) }])))
  await writeFile(join(root, 'issued-receipts.json'), json(issued))
  return { value, paths, receipts }
}

describe('issued report-attempt discovery', () => {
  it('keeps invalid attempts visible and canonicalizes later trusted attempts', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-')))
    await writeAttempt({ outputRoot, attempt: 1, exactStatus: 'invalid' })
    await writeAttempt({ outputRoot, attempt: 2 })
    await writeAttempt({ outputRoot, attempt: 3 })
    const attempts = await discoverIssuedAttempts({ outputRoot, campaign: 'golden-backtest-v1' })
    const report = buildCampaignReport({ attempts })
    expect(report.json.attempts.map(row => row.canonical_status)).toEqual(['ineligible', 'canonical', 'noncanonical_duplicate'])
    expect(report.json.metrics.golden_recall).toBe(1)
    const exactSection = report.markdown.split('## Semantic evidence')[0]
    expect(exactSection).toContain('attempt-2-exact')
    expect(exactSection).not.toContain('attempt-1-exact')
    const semanticSection = report.markdown.split('## Semantic evidence')[1].split('## Semantic archives')[0]
    const archiveSection = report.markdown.split('## Semantic archives')[1].split('## Attempt ledger')[0]
    expect(semanticSection).toContain('/evidence/attempt-2')
    expect(semanticSection).not.toContain('/evidence/attempt-1')
    expect(archiveSection).toContain('attempt-2')
    expect(archiveSection).not.toContain('attempt-1')
    expect(report.markdown).toContain('Score denominator: 1')
    const config = { cases: ['BCVE-6124'], lanes: ['cutoff_clean'], laneTrialCount: () => 1, laneMaxTrialCount: () => 1 }
    expect(repetitionStatus({ attempts, config, case_id: 'BCVE-6124' }).rows[0]).toMatchObject({ observed: 1, complete: true })
  })

  it('retains a reconciliation-invalid attempt without blocking a later canonical attempt', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-reconciliation-')))
    await writeAttempt({ outputRoot, attempt: 1, reconciliationStatus: 'invalid' })
    await writeAttempt({ outputRoot, attempt: 2 })
    const attempts = await discoverIssuedAttempts({ outputRoot, campaign: 'golden-backtest-v1' })
    expect(buildCampaignReport({ attempts }).json.attempts.map(row => row.canonical_status)).toEqual(['ineligible', 'canonical'])
  })

  it('fails closed if a valid attempt archive changes after issuance', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-drift-')))
    const issued = await writeAttempt({ outputRoot, attempt: 1 })
    await writeFile(issued.receipts[0].artifact.path, json({ role: 'qa-plan-comparator', verdicts: { 'golden-1': 'missing' } }))
    await expect(discoverIssuedAttempts({ outputRoot, campaign: 'golden-backtest-v1' })).rejects.toThrow(/archive|digest|semantic/i)
  })
})
