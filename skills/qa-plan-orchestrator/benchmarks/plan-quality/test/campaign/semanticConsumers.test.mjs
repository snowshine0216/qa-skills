import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, realpath, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createProductionEvaluation } from '../../lib/campaign/semanticRuntime.mjs'
import { createReportRepository, discoverIssuedAttempts } from '../../lib/campaign/reportRepository.mjs'
import { semanticDestination } from '../../lib/campaign/semanticContract.mjs'

const hash = value => createHash('sha256').update(value).digest('hex')
const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 })
const config = Object.freeze({ cases: [identity.case_id], lanes: [identity.lane], laneTrialCount: () => 1, laneMaxTrialCount: () => 1 })
const exactFor = rows => ({ status: 'valid', identity, rows })
const coordinate = path => ({ path, digest: 'a'.repeat(64), line: 1, ordinal: 1, title: 'scenario' })
const golden = { id: 'golden-1', kind: 'golden', priority: 'P0', status: 'missing', post_cutoff: false, unsupported: false, generated_coordinate: coordinate('/plan.md'), answer_coordinate: coordinate('/golden.json'), support_coordinates: [], support_refs: [], judges: ['generated-vs-golden'] }
const golden2 = { ...golden, id: 'golden-2', generated_coordinate: coordinate('/plan-2.md'), answer_coordinate: coordinate('/golden-2.json') }
const generated = { id: 'generated-1', kind: 'generated', status: 'covered', judges: [] }
const dirDigest = files => hash(files.toSorted((a, b) => a.path.localeCompare(b.path)).map(file => `${file.path}\0${file.bytes}\0`).join(''))
const json = value => `${JSON.stringify(value)}\n`

const writeAttempt = async ({ rows = [golden], mutate = () => {} } = {}) => {
  const outputRoot = await realpath(await mkdtemp(join(tmpdir(), 'semantic-consumers-')))
  const exact = exactFor(rows)
  const receipts = []
  for (const run of [1, 2]) {
    for (const judge of [...new Set(rows.filter(item => item.kind !== 'generated').map(item => item.judges[0]))]) {
      const role = judge === 'generated-vs-golden' ? 'qa-plan-comparator' : 'qa-gap-analyzer'
      const destination = semanticDestination({ outputRoot, identity, judge, run })
      await mkdir(destination, { recursive: true })
      const group = rows.filter(item => item.judges[0] === judge)
      const result = json({ role, verdicts: Object.fromEntries(group.map(row => [row.id, 'covered'])) })
      await writeFile(join(destination, 'result.json'), result)
      const digest = dirDigest([{ path: 'result.json', bytes: result }])
      receipts.push(...group.map(row => ({ schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', identity, judge, run, role, source: `/source/${judge}/${run}`, destination, source_digest: digest, destination_digest: digest, created: true, no_replace: true, artifact: { path: join(destination, 'result.json'), digest: hash(result) }, id: row.id, verdict: 'covered' })))
    }
  }
  await mutate({ outputRoot, exact, receipts })
  const root = join(outputRoot, 'evaluations', identity.case_id, identity.lane, 'trial-1', 'attempt-1')
  await mkdir(root, { recursive: true })
  const exactBytes = json(exact); const semanticBytes = json({ receipts }); const reconciliationBytes = json({ status: 'valid', rows: [] })
  const paths = { exact: join(root, 'exact.json'), semantic: join(root, 'semantic-receipts.json'), reconciliation: join(root, 'reconciliation.json') }
  await Promise.all(Object.entries({ exact: exactBytes, semantic: semanticBytes, reconciliation: reconciliationBytes }).map(([name, bytes]) => writeFile(paths[name], bytes)))
  await writeFile(join(root, 'issued-receipts.json'), json(Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, { path, digest: hash({ exact: exactBytes, semantic: semanticBytes, reconciliation: reconciliationBytes }[name]) }]))))
  return { outputRoot, exact, receipts, paths }
}

const expectConsumersFail = async setup => {
  const fixture = await setup()
  const runtime = createProductionEvaluation({ outputRoot: fixture.outputRoot })
  await expect(runtime.semanticEvaluate({ identity, exact: fixture.exact })).rejects.toThrow(/semantic|archive|receipt/i)
  await expect(runtime.reconcile({ identity, exact: fixture.exact, semantic: { receipts: fixture.receipts, issued_receipt: { path: fixture.paths.semantic, digest: hash(await readFile(fixture.paths.semantic)) } } })).rejects.toThrow(/semantic|archive|receipt/i)
  await expect(discoverIssuedAttempts({ outputRoot: fixture.outputRoot, campaign: identity.campaign })).rejects.toThrow(/semantic|archive|receipt/i)
  const repository = createReportRepository({ outputRoot: fixture.outputRoot, config })
  await expect(repository.verifyFeature({ campaign: identity.campaign, case_id: identity.case_id })).rejects.toThrow(/semantic|archive|receipt/i)
  await expect(repository.report({ campaign: identity.campaign, case_id: identity.case_id })).rejects.toThrow(/semantic|archive|receipt/i)
}

describe('semantic consumer contracts', () => {
  it('requires trusted exact Golden rows and accepts a valid no-judge exact set without archives', async () => {
    await expectConsumersFail(() => writeAttempt({ mutate: data => { data.receipts.length = 0 } }))
    const empty = await writeAttempt({ rows: [generated] })
    const runtime = createProductionEvaluation({ outputRoot: empty.outputRoot })
    const result = await runtime.semanticEvaluate({ identity, exact: empty.exact })
    expect(result.receipts).toEqual([])
  })

  it('rejects a missing required semantic run explicitly', async () => {
    await expectConsumersFail(() => writeAttempt({ mutate: data => data.receipts.splice(data.receipts.findIndex(receipt => receipt.run === 2), 1) }))
  })

  it('rejects a missing required semantic judge explicitly', async () => {
    const requiredBothJudges = { ...golden, judges: ['generated-vs-golden', 'generated-vs-defects'] }
    await expectConsumersFail(() => writeAttempt({ rows: [requiredBothJudges] }))
  })

  it.each([
    ['missing receipt', data => data.receipts.pop()], ['wrong verdict id', data => { data.receipts[0].id = 'wrong' }],
    ['extra group', data => data.receipts.push({ ...data.receipts[0], judge: 'generated-vs-defects' })],
    ['wrong destination', data => { data.receipts[0].destination = `${data.receipts[0].destination}-wrong` }],
    ['malformed result', async data => writeFile(data.receipts[0].artifact.path, json({ role: 'qa-plan-comparator', verdicts: { 'golden-1': 'NONREPRESENTATIVE' } }))],
  ])('rejects consumer input with %s', async (_label, mutate) => {
    await expectConsumersFail(() => writeAttempt({ mutate }))
  })

  it('rejects changed archives for reuse, reconciliation, discovery, report, and verification', async () => {
    await expectConsumersFail(() => writeAttempt({ mutate: async data => writeFile(data.receipts[0].artifact.path, json({ role: 'qa-plan-comparator', verdicts: { 'golden-1': 'missing' } })) }))
  })

  it('projects compact snapshot evidence without raw files or byte arrays', async () => {
    const fixture = await writeAttempt()
    const repository = createReportRepository({ outputRoot: fixture.outputRoot, config })
    const report = await repository.report({ campaign: identity.campaign, case_id: identity.case_id })
    const payload = JSON.stringify(report.json)
    expect(payload).not.toMatch(/"files"|semantic\.archives|Buffer/)
    expect(report.json.attempts[0].semantic_archives).toEqual(expect.arrayContaining([expect.objectContaining({ destination: expect.any(String), digest: expect.stringMatching(/^[0-9a-f]{64}$/), results: expect.objectContaining({ verdicts: { 'golden-1': 'covered' } }) })]))
    expect(report.json).toEqual(JSON.parse(await readFile(report.json_path, 'utf8')))
  })

  it.each([
    ['schema version', row => { row.schema_version = 99 }], ['issuer', row => { row.issuer = 'forged' }],
    ['status', row => { row.status = 'pending' }], ['created flag', row => { row.created = false }],
    ['no-replace flag', row => { row.no_replace = false }], ['source', row => { row.source = '/forged' }],
    ['source digest', row => { row.source_digest = 'b'.repeat(64) }], ['destination digest', row => { row.destination_digest = 'b'.repeat(64) }],
    ['artifact path', row => { row.artifact = { ...row.artifact, path: '/forged/result.json' } }], ['artifact digest', row => { row.artifact = { ...row.artifact, digest: 'b'.repeat(64) } }],
    ['identity', row => { row.identity = { ...row.identity, attempt: 2 } }], ['judge', row => { row.judge = 'generated-vs-defects' }],
    ['run', row => { row.run = 2 }], ['role', row => { row.role = 'qa-gap-analyzer' }],
  ])('rejects forged non-representative %s at every consumer', async (_label, forge) => {
    await expectConsumersFail(() => writeAttempt({ rows: [golden, golden2], mutate: data => forge(data.receipts.find(row => row.id === golden2.id && row.run === 1)) }))
  })

  it('uses one canonical root through issue, reuse, reconcile, discovery, report, and verification', async () => {
    const canonical = await realpath(await mkdtemp(join(tmpdir(), 'semantic-canonical-')))
    const alias = `${canonical}-alias`; await symlink(canonical, alias)
    const runtime = createProductionEvaluation({ outputRoot: alias })
    const root = join(canonical, 'evaluations', identity.case_id, identity.lane, 'trial-1', 'attempt-1')
    const exactPath = join(root, 'exact.json'); await mkdir(root, { recursive: true })
    const exact = { ...exactFor([golden]), issued_receipt: { path: exactPath } }
    const exactBytes = json(exactFor([golden])); await writeFile(exactPath, exactBytes); exact.issued_receipt.digest = hash(exactBytes)
    const pending = await runtime.semanticEvaluate({ identity, exact })
    await Promise.all(pending.spawn_manifests.map(async manifest => {
      const value = JSON.parse(await readFile(manifest, 'utf8'))
      expect(manifest.startsWith(canonical)).toBe(true)
      await writeFile(value.output_path, json({ role: value.role, verdicts: { 'golden-1': 'covered' } }))
    }))
    const semantic = await runtime.semanticEvaluate({ identity, exact })
    expect(semantic.receipts.every(row => row.destination.startsWith(canonical) && !row.destination.includes('-alias'))).toBe(true)
    expect((await runtime.semanticEvaluate({ identity, exact })).issued_receipt.path.startsWith(canonical)).toBe(true)
    await runtime.reconcile({ identity, exact, semantic })
    expect(await discoverIssuedAttempts({ outputRoot: alias, campaign: identity.campaign })).toHaveLength(1)
    const repository = createReportRepository({ outputRoot: alias, config })
    await expect(repository.report({ campaign: identity.campaign, case_id: identity.case_id })).resolves.toMatchObject({ json: expect.any(Object) })
    await expect(repository.verifyFeature({ campaign: identity.campaign, case_id: identity.case_id })).resolves.toMatchObject({ ok: true })
  })
})
