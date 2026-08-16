import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createReportRepository, discoverIssuedAttempts, repetitionStatus } from '../../lib/campaign/reportRepository.mjs'
import { buildCampaignReport } from '../../lib/campaign/reportBuilder.mjs'
import { semanticDestination } from '../../lib/campaign/semanticContract.mjs'
import { deriveReconciliationProjection } from '../../lib/campaign/reconciliationProjection.mjs'
import { frameJournalEvent } from '../../lib/campaign/journalRecord.mjs'

const hash = value => createHash('sha256').update(value).digest('hex')
const json = value => `${JSON.stringify(value)}\n`
const resultBytes = json({ role: 'qa-plan-comparator', verdicts: { 'golden-1': 'covered' } })
const directoryDigest = hash(`result.json\0${resultBytes}\0`)
const identity = (attempt, { case_id = 'BCVE-6124', lane = 'unified', trial = 1 } = {}) => ({ campaign: 'golden-backtest-v1', case_id, lane, trial, attempt })
const coordinate = path => ({ path, digest: 'a'.repeat(64), line: 1, ordinal: 1, title: 'scenario' })
const golden = { id: 'golden-1', kind: 'golden', priority: 'P0', status: 'covered', post_cutoff: false, unsupported: false, generated_coordinate: coordinate('/plan.md'), answer_coordinate: coordinate('/golden.json'), support_coordinates: [], support_refs: [], judges: ['generated-vs-golden'] }
const receipt = ({ value, destination, run }) => ({ schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', identity: value, judge: 'generated-vs-golden', run, role: 'qa-plan-comparator', source: `/source/${run}`, destination, source_digest: directoryDigest, destination_digest: directoryDigest, created: true, no_replace: true, artifact: { path: join(destination, 'result.json'), digest: hash(resultBytes) }, id: 'golden-1', verdict: 'covered' })

const writeAttempt = async ({ outputRoot, attempt, case_id, lane, trial, exactStatus = 'valid', reconciliationStatus = exactStatus }) => {
  const value = identity(attempt, { case_id, lane, trial }); const root = join(outputRoot, 'evaluations', value.case_id, value.lane, `trial-${value.trial}`, `attempt-${attempt}`)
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

const writeExactOnlyCanary = async (outputRoot, { status = 'valid' } = {}) => {
  const value = identity(1)
  const root = join(outputRoot, 'evaluations', value.case_id, value.lane, 'trial-1', 'attempt-1')
  const exact = { status, identity: value, rows: [golden], checks: [{ name: 'canary-exact', status: 'valid', evidence_coordinates: [coordinate('/canary/exact')] }], measurements: { contamination_count: 0 } }
  await mkdir(root, { recursive: true })
  const path = join(root, 'exact.json'); const bytes = json(exact)
  await writeFile(path, bytes)
  await writeFile(`${path}.sha256`, `${hash(bytes)}\n`)
  const bindingDigest = 'b'.repeat(64)
  const events = [
    { event_id: 'canary-started', type: 'attempt_started', identity: value },
    { event_id: 'canary-bound', type: 'qpo_bound', identity: value, binding_digest: bindingDigest },
    { event_id: 'canary-qpo-complete', type: 'qpo_completed', identity: value, binding_digest: bindingDigest },
    { event_id: 'canary-evaluation-started', type: 'evaluation_started', identity: value },
    { event_id: 'canary-exact-complete', type: 'exact_completed', identity: value, exact_digest: hash(bytes) },
  ]
  await writeFile(join(outputRoot, 'events.jsonl'), events.map(frameJournalEvent).join(''))
  return { path, bytes }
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
    const config = { cases: ['BCVE-6124'], lanes: ['unified'], laneTrialCount: () => 1 }
    expect(repetitionStatus({ attempts, config, case_id: 'BCVE-6124' }).rows[0]).toMatchObject({ observed: 1, complete: true })
  })

  it('retains a reconciliation-invalid attempt without blocking a later canonical attempt', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-reconciliation-')))
    await writeAttempt({ outputRoot, attempt: 1, reconciliationStatus: 'invalid' })
    await writeAttempt({ outputRoot, attempt: 2 })
    const attempts = await discoverIssuedAttempts({ outputRoot, campaign: 'golden-backtest-v1' })
    expect(buildCampaignReport({ attempts }).json.attempts.map(row => row.canonical_status)).toEqual(['ineligible', 'canonical'])
  })

  it('keeps a configured exact-only canary visible and unscored before and after its measured attempt', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-canary-')))
    const config = { cases: ['BCVE-6124'], lanes: ['unified'], canaries: [identity(1)], laneTrialCount: () => 1 }
    const repository = createReportRepository({ outputRoot, config })
    const exactReceipt = await writeExactOnlyCanary(outputRoot)

    const canaryOnly = await repository.report({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124' })
    expect(canaryOnly.json.attempts).toMatchObject([{ reporting_role: 'canary', score_eligible: false, canonical_status: 'unscored_canary' }])
    expect(canaryOnly.markdown).toContain('unscored_canary')
    expect(canaryOnly.json.repetition.rows[0]).toMatchObject({ observed: 0, complete: false })

    const changed = json({ status: 'valid', identity: identity(1), rows: [], checks: [], measurements: { contamination_count: 0 } })
    await writeFile(exactReceipt.path, changed)
    await writeFile(`${exactReceipt.path}.sha256`, `${hash(changed)}\n`)
    await expect(repository.report({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124' })).rejects.toThrow(/event|digest|canary receipt/i)
    await writeFile(exactReceipt.path, exactReceipt.bytes)
    await writeFile(`${exactReceipt.path}.sha256`, `${hash(exactReceipt.bytes)}\n`)

    await writeAttempt({ outputRoot, attempt: 2 })
    const measured = await repository.report({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124' })
    expect(measured.json.attempts.map(row => row.canonical_status)).toEqual(['unscored_canary', 'canonical'])
    expect(measured.markdown).toContain('Score denominator: 1')
    expect(measured.json.repetition.rows[0]).toMatchObject({ observed: 1, complete: true })
  })

  it('selects the event-bound forward-only exact recovery while retaining the invalid canonical receipt', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-canary-recovery-')))
    const config = { cases: ['BCVE-6124'], lanes: ['unified'], canaries: [identity(1)], laneTrialCount: () => 1 }
    const repository = createReportRepository({ outputRoot, config }); const canonical = await writeExactOnlyCanary(outputRoot)
    const recoveryPath = canonical.path.replace(/\.json$/, '.recovery-1.json'); await writeFile(recoveryPath, canonical.bytes); await writeFile(`${recoveryPath}.sha256`, `${hash(canonical.bytes)}\n`)
    const invalid = json({ status: 'invalid', identity: identity(1), rows: [], checks: [], measurements: { contamination_count: 0 } }); await writeFile(canonical.path, invalid); await writeFile(`${canonical.path}.sha256`, `${hash(invalid)}\n`)

    await expect(repository.report({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124' })).resolves.toMatchObject({ json: { attempts: [{ canonical_status: 'unscored_canary' }] } })
  })

  it('rejects an exact-only canary whose receipt status contradicts the valid event projection', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-canary-status-')))
    const config = { cases: ['BCVE-6124'], lanes: ['unified'], canaries: [identity(1)], laneTrialCount: () => 1 }
    const repository = createReportRepository({ outputRoot, config })
    await writeExactOnlyCanary(outputRoot, { status: 'invalid' })

    await expect(repository.report({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124' })).rejects.toThrow(/canary receipt|event binding/i)
  })

  it('excludes issued attempts outside the configured case and lane scope', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-config-scope-')))
    const config = { cases: ['BCVE-6124'], lanes: ['unified'], canaries: [], laneTrialCount: () => 1 }
    const repository = createReportRepository({ outputRoot, config })
    await writeAttempt({ outputRoot, attempt: 1, lane: 'cutoff_clean' })
    await writeAttempt({ outputRoot, attempt: 1 })

    const report = await repository.report({ campaign: 'golden-backtest-v1' })
    expect(report.json.attempts.map(row => row.identity.lane)).toEqual(['unified'])
    expect(report.markdown).not.toContain('cutoff_clean')
  })

  it('does not validate another case canary during a scoped report', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-case-scope-')))
    const config = { cases: ['BCVE-6124', 'BCFR-4963'], lanes: ['unified'], canaries: [identity(1)], laneTrialCount: () => 1 }
    const repository = createReportRepository({ outputRoot, config })
    await writeExactOnlyCanary(outputRoot, { status: 'invalid' })
    await writeAttempt({ outputRoot, case_id: 'BCFR-4963', attempt: 1 })

    const report = await repository.report({ campaign: 'golden-backtest-v1', case_id: 'BCFR-4963' })
    expect(report.json.attempts.map(row => row.identity.case_id)).toEqual(['BCFR-4963'])
  })

  it('ignores a torn final journal append after a valid exact-only canary event', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-torn-journal-')))
    const config = { cases: ['BCVE-6124'], lanes: ['unified'], canaries: [identity(1)], laneTrialCount: () => 1 }
    const repository = createReportRepository({ outputRoot, config })
    await writeExactOnlyCanary(outputRoot)
    await writeFile(join(outputRoot, 'events.jsonl'), `${await readFile(join(outputRoot, 'events.jsonl'), 'utf8')}{"event_id":"torn`)

    await expect(repository.report({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124' })).resolves.toMatchObject({ json: { attempts: [{ canonical_status: 'unscored_canary' }] } })
  })

  it('excludes unified attempts outside the configured trial range', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-trial-scope-')))
    const config = { cases: ['BCVE-6124'], lanes: ['unified'], canaries: [], laneTrialCount: () => 1 }
    const repository = createReportRepository({ outputRoot, config })
    await writeAttempt({ outputRoot, attempt: 1, trial: 0 })
    await writeAttempt({ outputRoot, attempt: 1, trial: 1 })
    await writeAttempt({ outputRoot, attempt: 1, trial: 4 })

    const report = await repository.report({ campaign: 'golden-backtest-v1' })
    expect(report.json.attempts.map(row => row.identity.trial)).toEqual([1])
  })

  it('ignores malformed attempt paths outside configured case and lane scope', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-malformed-foreign-')))
    const config = { cases: ['BCVE-6124'], lanes: ['unified'], canaries: [], laneTrialCount: () => 1 }
    const repository = createReportRepository({ outputRoot, config })
    const foreign = join(outputRoot, 'evaluations/QAT-9001/retired/trial-nope/attempt-x')
    await mkdir(foreign, { recursive: true }); await writeFile(join(foreign, 'issued-receipts.json'), '{}')
    await writeAttempt({ outputRoot, attempt: 1 })

    await expect(repository.report({ campaign: 'golden-backtest-v1' })).resolves.toMatchObject({ json: { attempts: [{ identity: { case_id: 'BCVE-6124', lane: 'unified' } }] } })
  })

  it('rejects leading-zero aliases for configured attempt coordinates', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-coordinate-alias-')))
    const alias = join(outputRoot, 'evaluations/BCVE-6124/unified/trial-01/attempt-01')
    await mkdir(alias, { recursive: true }); await writeFile(join(alias, 'issued-receipts.json'), '{}')
    const config = { cases: ['BCVE-6124'], lanes: ['unified'], canaries: [], laneTrialCount: () => 1 }

    await expect(createReportRepository({ outputRoot, config }).report({ campaign: 'golden-backtest-v1' })).rejects.toThrow(/invalid attempt artifact path/i)
  })

  it('rejects attempt coordinates outside the safe integer range', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-unsafe-coordinate-')))
    const alias = join(outputRoot, 'evaluations/BCVE-6124/unified/trial-1/attempt-9007199254740992')
    await mkdir(alias, { recursive: true }); await writeFile(join(alias, 'issued-receipts.json'), '{}')
    const config = { cases: ['BCVE-6124'], lanes: ['unified'], canaries: [], laneTrialCount: () => 1 }

    await expect(createReportRepository({ outputRoot, config }).report({ campaign: 'golden-backtest-v1' })).rejects.toThrow(/invalid attempt artifact path/i)
  })

  it('fails closed if a valid attempt archive changes after issuance', async () => {
    const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'report-discovery-drift-')))
    const issued = await writeAttempt({ outputRoot, attempt: 1 })
    await writeFile(issued.receipts[0].artifact.path, json({ role: 'qa-plan-comparator', verdicts: { 'golden-1': 'missing' } }))
    await expect(discoverIssuedAttempts({ outputRoot, campaign: 'golden-backtest-v1' })).rejects.toThrow(/archive|digest|semantic/i)
  })
})
