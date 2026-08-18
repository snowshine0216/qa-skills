import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { frameJournalEvent } from '../../lib/campaign/journalRecord.mjs'
import { deriveReconciliationProjection, receiptFromSnapshot } from '../../lib/campaign/reconciliationProjection.mjs'
import { createReportRepository } from '../../lib/campaign/reportRepository.mjs'
import { semanticDestination } from '../../lib/campaign/semanticContract.mjs'

const hash = value => createHash('sha256').update(value).digest('hex')
const json = value => `${JSON.stringify(value)}\n`
const coordinate = path => ({ path, digest: 'a'.repeat(64), line: 1, ordinal: 1, title: 'scenario' })
const measured = value => ({ value, measurable: true, reason: null })
const unmeasurable = reason => ({ value: null, measurable: false, reason })

const replayConfig = ({ id = 'dynamic-template-v5-replay', cases = ['BCVE-6124', 'BCFR-4963', 'BCED-5432'] } = {}) => ({
  id, cases, lanes: ['unified'], canaries: [], laneTrialCount: () => 3, modelPolicy: { generator: 'dynamic-template-v5' },
})
const goldenConfig = () => ({
  id: 'golden-backtest-v1', cases: ['BCVE-6124'], lanes: ['unified'], canaries: [], laneTrialCount: () => 3,
  modelPolicy: { orchestrator: { model: 'gpt-5.6-sol' } },
})

const tempRoot = async prefix => realpath(await mkdtemp(join(tmpdir(), prefix)))

const normalizeRow = (row, attempt) => {
  const kind = row.kind ?? 'golden'
  const missing = row.disposition === 'missing'
  return {
    id: row.id, kind, priority: row.priority ?? 'P0',
    status: missing || (kind === 'generated' && row.unsupported) ? 'missing' : 'covered',
    post_cutoff: false, unsupported: row.unsupported === true,
    generated_coordinate: coordinate(`/plan/${row.id}/a${attempt}`),
    answer_coordinate: kind === 'generated' ? null : coordinate(`/answer/${row.id}/a${attempt}`),
    support_coordinates: [], support_refs: [],
    judges: kind === 'golden' ? ['generated-vs-golden'] : kind === 'defect' ? ['generated-vs-defects'] : [],
  }
}

const writeAttempt = async ({ outputRoot, campaign, case_id = 'BCVE-6124', lane = 'unified', trial = 1, attempt = 1, rows = [{ id: 'golden-1', kind: 'golden', disposition: 'covered_exact' }], contamination = 0 }) => {
  const value = { campaign, case_id, lane, trial, attempt }
  const root = join(outputRoot, 'evaluations', case_id, lane, `trial-${trial}`, `attempt-${attempt}`)
  await mkdir(root, { recursive: true })
  const exactRows = rows.map(row => normalizeRow(row, attempt))
  const exact = { status: 'valid', identity: value, rows: exactRows, checks: [{ name: `t${trial}-a${attempt}`, status: 'valid', evidence_coordinates: [coordinate(`/evidence/t${trial}`)] }], measurements: { contamination_count: contamination } }
  const receipts = []
  for (const judge of [...new Set(exactRows.flatMap(row => row.judges))]) {
    const role = judge === 'generated-vs-golden' ? 'qa-plan-comparator' : 'qa-gap-analyzer'
    const group = exactRows.filter(row => row.judges[0] === judge)
    for (const run of [1, 2]) {
      const destination = semanticDestination({ outputRoot, identity: value, judge, run })
      await mkdir(destination, { recursive: true })
      const verdicts = Object.fromEntries(group.map(row => [row.id, rows.find(source => source.id === row.id).disposition === 'missing' ? 'missing' : 'covered']))
      const resultBytes = json({ role, verdicts })
      await writeFile(join(destination, 'result.json'), resultBytes)
      const directoryDigest = hash(`result.json\0${resultBytes}\0`)
      receipts.push(...group.map(row => ({
        schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', identity: value, judge, run, role,
        source: `/source/${judge}/${run}`, destination, source_digest: directoryDigest, destination_digest: directoryDigest,
        created: true, no_replace: true, artifact: { path: join(destination, 'result.json'), digest: hash(resultBytes) },
        id: row.id, verdict: verdicts[row.id],
      })))
    }
  }
  const snapshots = [...new Set(exactRows.flatMap(row => row.judges))].flatMap(judge => [1, 2].map(run => {
    const group = exactRows.filter(row => row.judges[0] === judge)
    const receipt = receipts.filter(item => item.judge === judge && item.run === run).at(-1)
    const verdicts = Object.fromEntries(group.map(row => [row.id, rows.find(source => source.id === row.id).disposition === 'missing' ? 'missing' : 'covered']))
    return { receipt, results: { verdicts } }
  }))
  const reconciliation = {
    status: 'valid',
    rows: exactRows.map(row => deriveReconciliationProjection({
      identity: value, exact: row,
      semantic_receipts: row.kind === 'generated' ? [] : snapshots
        .filter(snapshot => snapshot.receipt.judge === row.judges[0])
        .toSorted((left, right) => left.receipt.run - right.receipt.run)
        .map(snapshot => receiptFromSnapshot({ snapshot, id: row.id })),
    })),
  }
  const paths = { exact: join(root, 'exact.json'), semantic: join(root, 'semantic-receipts.json'), reconciliation: join(root, 'reconciliation.json') }
  await Promise.all([writeFile(paths.exact, json(exact)), writeFile(paths.semantic, json({ receipts })), writeFile(paths.reconciliation, json(reconciliation))])
  const issued = Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([name, path]) => [name, { path, digest: hash(await readFile(path)) }])))
  await writeFile(join(root, 'issued-receipts.json'), json(issued))
  return value
}

const writeRunReport = async ({ outputRoot, identity, calls = 4, tokens = 30_000, source = 'estimated', wall = 1_800_000, tokensMeasured = true }) => {
  const dir = join(outputRoot, 'trials', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`, 'generator')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'run_report.json'), json({
    metrics: {
      llm_calls_total: measured(calls),
      llm_tokens_total: tokensMeasured ? measured({ total: tokens }) : unmeasurable('no token source'),
      llm_tokens_source: tokensMeasured ? measured(source) : unmeasurable('no token source'),
      wall_clock_ms: measured(wall),
    },
  }))
}

const writeOperatorClosed = async (outputRoot, { case_id = 'BCVE-6124', lane = 'unified', trial = 1 } = {}) => {
  const event = { event_id: `operator_closed-${case_id}-${lane}-${trial}`, type: 'operator_closed', identity: { case_id, lane, trial } }
  await writeFile(join(outputRoot, 'events.jsonl'), frameJournalEvent(event))
}

const officialRow = (report, caseId = 'BCVE-6124') => report.json.official.cases.find(row => row.case_id === caseId)

describe('A2 fail closed without bars on a v5-generator campaign', () => {
  it('throws when modelPolicy.generator is dynamic-template-v5 and bars are missing', async () => {
    const outputRoot = await tempRoot('qpo-v5-s5-a2-missing-')
    const campaignsRoot = await tempRoot('qpo-v5-s5-a2-campaigns-missing-')
    const config = replayConfig({ id: 'other-v5-cohort', cases: ['BCVE-6124'] })
    await expect(createReportRepository({ outputRoot, config, campaignsRoot }).report({ campaign: config.id }))
      .rejects.toThrow(/bars\.json/)
  })

  it('throws when modelPolicy.generator is dynamic-template-v5 and bars are invalid', async () => {
    const outputRoot = await tempRoot('qpo-v5-s5-a2-invalid-')
    const campaignsRoot = await tempRoot('qpo-v5-s5-a2-campaigns-invalid-')
    const config = replayConfig({ id: 'other-v5-cohort', cases: ['BCVE-6124'] })
    const barDir = join(campaignsRoot, config.id)
    await mkdir(barDir, { recursive: true })
    await writeFile(join(barDir, 'bars.json'), '{not-json')
    await expect(createReportRepository({ outputRoot, config, campaignsRoot }).report({ campaign: config.id }))
      .rejects.toThrow(/bars\.json/)
    await writeFile(join(barDir, 'bars.json'), json({ schema_version: 1, campaign_id: config.id, cases: [] }))
    await expect(createReportRepository({ outputRoot, config, campaignsRoot }).report({ campaign: config.id }))
      .rejects.toThrow(/bars\.json/)
    await writeFile(join(barDir, 'bars.json'), json({
      schema_version: 1, campaign_id: config.id, baseline_campaign: 'golden-backtest-v1', contamination_max: 0,
      cases: [{ case_id: 'BCVE-6124', golden_recall_floor: '0.537', unsupported_rate_cap: 0.580, calls_max: 19, tokens_max: 115944 }],
    }))
    await expect(createReportRepository({ outputRoot, config, campaignsRoot }).report({ campaign: config.id }))
      .rejects.toThrow(/bars\.json/)
  })
})

describe('A3 golden-backtest-v1 report unchanged', () => {
  it('throws on zero issued receipts and keeps today\'s metrics heading when receipts exist', async () => {
    const outputRoot = await tempRoot('qpo-v5-s5-a3-golden-')
    const config = goldenConfig()
    const repository = createReportRepository({ outputRoot, config })
    await expect(repository.report({ campaign: 'golden-backtest-v1' })).rejects.toThrow(/no reportable evaluation receipts/)
    await writeAttempt({ outputRoot, campaign: 'golden-backtest-v1' })
    const report = await repository.report({ campaign: 'golden-backtest-v1' })
    expect(report.json).not.toHaveProperty('official')
    expect(report.markdown).toMatch(/## Metrics\n/)
    expect(report.markdown).not.toMatch(/diagnostic, not official/)
  })
})

describe('Replay official report', () => {
  it('succeeds on operator-close-only with no Case score and writes preliminary files', async () => {
    const outputRoot = await tempRoot('qpo-v5-s5-operator-close-')
    const config = replayConfig()
    await writeOperatorClosed(outputRoot)
    const report = await createReportRepository({ outputRoot, config }).report({ campaign: config.id })
    expect(report.path).toBe(join(outputRoot, 'reports', 'preliminary.md'))
    const [md, raw, digest] = await Promise.all([
      readFile(report.path, 'utf8'), readFile(report.json_path, 'utf8'), readFile(report.digest_path, 'utf8'),
    ])
    expect(md).toBe(report.markdown)
    expect(raw).toBe(`${JSON.stringify(report.json, null, 2)}\n`)
    expect(digest.trim()).toBe(report.digest)
    expect(digest.trim()).toBe(hash(raw))
    const bcve = officialRow(report)
    expect(bcve).toMatchObject({ case_id: 'BCVE-6124', status: 'operator_closed', similarity_bar: 'fail' })
    expect(bcve).not.toHaveProperty('golden_recall')
    expect(bcve).not.toHaveProperty('unsupported_rate')
    expect(bcve).not.toHaveProperty('cost_bar')
    expect(JSON.stringify(bcve)).not.toMatch(/"golden_recall"|"unsupported_rate"|1\.0/)
    expect(officialRow(report, 'BCFR-4963').status).toBe('not_run')
    const officialAt = md.indexOf('## Official')
    const metricsAt = md.indexOf('## Metrics (diagnostic, not official)')
    expect(officialAt).toBeGreaterThan(-1)
    expect(metricsAt).toBeGreaterThan(officialAt)
    expect(md).not.toMatch(/## Metrics\n/)
    expect(md).toMatch(/BCVE-6124 \| operator_closed/)
    expect(md).not.toMatch(/go-with-caveat|no-go/)
  })

  it('scores a Case as the pooled fraction, omits score on two trials, and applies similarity bars', async () => {
    const outputRoot = await tempRoot('qpo-v5-s5-scored-')
    const config = replayConfig({ cases: ['BCVE-6124'] })
    const campaign = config.id
    const pooled = [
      { trial: 1, rows: [{ id: 'g1', kind: 'golden', disposition: 'covered_exact' }] },
      { trial: 2, rows: [{ id: 'g1', kind: 'golden', disposition: 'covered_exact' }, { id: 'g2', kind: 'golden', disposition: 'missing' }] },
      { trial: 3, rows: [{ id: 'g1', kind: 'golden', disposition: 'covered_exact' }, { id: 'g2', kind: 'golden', disposition: 'missing' }] },
    ]
    const identity1 = await writeAttempt({ outputRoot, campaign, trial: 1, rows: pooled[0].rows })
    const identity2 = await writeAttempt({ outputRoot, campaign, trial: 2, rows: pooled[1].rows })
    await writeRunReport({ outputRoot, identity: identity1 })
    await writeRunReport({ outputRoot, identity: identity2 })
    const two = await createReportRepository({ outputRoot, config }).report({ campaign, case_id: 'BCVE-6124' })
    expect(officialRow(two)).toEqual(expect.objectContaining({ case_id: 'BCVE-6124', status: 'incomplete' }))
    expect(officialRow(two)).not.toHaveProperty('golden_recall')
    expect(officialRow(two)).not.toHaveProperty('similarity_bar')

    const identity3 = await writeAttempt({ outputRoot, campaign, trial: 3, rows: pooled[2].rows })
    await writeRunReport({ outputRoot, identity: identity3 })
    const scored = await createReportRepository({ outputRoot, config }).report({ campaign, case_id: 'BCVE-6124' })
    expect(officialRow(scored)).toMatchObject({
      case_id: 'BCVE-6124', status: 'scored', golden_recall: 0.6, unsupported_rate: 0, similarity_bar: 'pass',
    })
    expect(officialRow(scored).golden_recall).not.toBeCloseTo((1 + 0.5 + 0.5) / 3)

    const dirtyRoot = await tempRoot('qpo-v5-s5-contam-')
    await writeAttempt({ outputRoot: dirtyRoot, campaign, trial: 1, rows: pooled[0].rows })
    await writeAttempt({ outputRoot: dirtyRoot, campaign, trial: 2, rows: pooled[1].rows })
    await writeAttempt({ outputRoot: dirtyRoot, campaign, trial: 3, rows: pooled[2].rows, contamination: 1 })
    const dirty = await createReportRepository({ outputRoot: dirtyRoot, config }).report({ campaign, case_id: 'BCVE-6124' })
    expect(officialRow(dirty)).toMatchObject({ status: 'scored', golden_recall: 0.6, similarity_bar: 'fail' })

    const lowRoot = await tempRoot('qpo-v5-s5-low-recall-')
    const low = [{ id: 'g1', kind: 'golden', disposition: 'missing' }, { id: 'g2', kind: 'golden', disposition: 'missing' }]
    await writeAttempt({ outputRoot: lowRoot, campaign, trial: 1, rows: low })
    await writeAttempt({ outputRoot: lowRoot, campaign, trial: 2, rows: low })
    await writeAttempt({ outputRoot: lowRoot, campaign, trial: 3, rows: [{ id: 'g1', kind: 'golden', disposition: 'covered_exact' }, { id: 'g2', kind: 'golden', disposition: 'missing' }] })
    const missed = await createReportRepository({ outputRoot: lowRoot, config }).report({ campaign, case_id: 'BCVE-6124' })
    expect(officialRow(missed).golden_recall).toBe(1 / 6)
    expect(officialRow(missed).similarity_bar).toBe('fail')
  })

  it('writes Cost records and cost_bar from bound generator run_report.json', async () => {
    const config = replayConfig({ cases: ['BCVE-6124'] })
    const campaign = config.id
    const passRoot = await tempRoot('qpo-v5-s5-cost-pass-')
    const passIds = []
    for (const trial of [1, 2, 3]) {
      passIds.push(await writeAttempt({ outputRoot: passRoot, campaign, trial }))
      await writeRunReport({ outputRoot: passRoot, identity: passIds.at(-1), calls: 4, tokens: 30_000 })
    }
    const passed = await createReportRepository({ outputRoot: passRoot, config }).report({ campaign, case_id: 'BCVE-6124' })
    expect(officialRow(passed).cost_bar).toBe('pass')
    expect(officialRow(passed).cost_records).toEqual([
      expect.objectContaining({ trial: 1, llm_calls_total: 4, llm_tokens_total: 30_000, llm_tokens_source: 'estimated', wall_clock_ms: 1_800_000 }),
      expect.objectContaining({ trial: 2, llm_calls_total: 4, llm_tokens_total: 30_000 }),
      expect.objectContaining({ trial: 3, llm_calls_total: 4, llm_tokens_total: 30_000 }),
    ])

    const unmeasuredRoot = await tempRoot('qpo-v5-s5-cost-unmeasured-')
    for (const trial of [1, 2, 3]) {
      const identity = await writeAttempt({ outputRoot: unmeasuredRoot, campaign, trial })
      await writeRunReport({ outputRoot: unmeasuredRoot, identity, tokensMeasured: trial !== 2 })
    }
    const unmeasured = officialRow(await createReportRepository({ outputRoot: unmeasuredRoot, config }).report({ campaign, case_id: 'BCVE-6124' }))
    expect(unmeasured.cost_bar).toBe('fail')
    const hole = unmeasured.cost_records.find(row => row.trial === 2)
    expect(hole).not.toHaveProperty('llm_tokens_total')
    expect(JSON.stringify(hole)).not.toMatch(/"llm_tokens_total": 0/)

    const overRoot = await tempRoot('qpo-v5-s5-cost-over-')
    await writeRunReport({ outputRoot: overRoot, identity: await writeAttempt({ outputRoot: overRoot, campaign, trial: 1 }), calls: 20 })
    await writeRunReport({ outputRoot: overRoot, identity: await writeAttempt({ outputRoot: overRoot, campaign, trial: 2 }), calls: 4 })
    const over = officialRow(await createReportRepository({ outputRoot: overRoot, config }).report({ campaign, case_id: 'BCVE-6124' }))
    expect(over.status).toBe('incomplete')
    expect(over.cost_bar).toBe('fail')

    const omitRoot = await tempRoot('qpo-v5-s5-cost-omit-')
    await writeRunReport({ outputRoot: omitRoot, identity: await writeAttempt({ outputRoot: omitRoot, campaign, trial: 1 }), calls: 4 })
    await writeRunReport({ outputRoot: omitRoot, identity: await writeAttempt({ outputRoot: omitRoot, campaign, trial: 2 }), calls: 4 })
    const omitted = officialRow(await createReportRepository({ outputRoot: omitRoot, config }).report({ campaign, case_id: 'BCVE-6124' }))
    expect(omitted.status).toBe('incomplete')
    expect(omitted).not.toHaveProperty('cost_bar')
  })

  it('E1: captures operator-close preliminary.md with official table first', async () => {
    const outputRoot = await tempRoot('qpo-v5-s5-e1-')
    const config = replayConfig()
    await writeOperatorClosed(outputRoot)
    const report = await createReportRepository({ outputRoot, config }).report({ campaign: config.id })
    const md = report.markdown
    expect(md.indexOf('| Case |')).toBeLessThan(md.indexOf('## Metrics (diagnostic, not official)'))
    expect(md).toMatch(/BCVE-6124 \| operator_closed/)
    expect(md).not.toMatch(/operator_closed \| 0 \| 1(?:\.0)?/)
    expect(md).toContain(report.digest)
  })
})
