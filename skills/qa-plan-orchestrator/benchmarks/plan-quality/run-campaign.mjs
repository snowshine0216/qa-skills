import { appendFile, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, unlink, writeFile } from 'node:fs/promises'; import { createHash } from 'node:crypto'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url'
import { createCampaignCli } from './lib/campaign/campaignCli.mjs'; import { readCampaignConfig, supportedCampaignId } from './lib/campaign/campaignConfig.mjs'; import { parseCampaignArgs } from './lib/campaign/cliArgs.mjs'
import { campaignPaths } from './lib/campaign/campaignPaths.mjs'; import { createEventStore } from './lib/campaign/eventStore.mjs'
import { createLease } from './lib/campaign/lease.mjs'
import { issueExactAttempt } from './lib/campaign/exactAttemptReader.mjs'
import { createReconciler } from './lib/campaign/reconciliation.mjs'
import { buildCampaignReport } from './lib/campaign/reportBuilder.mjs'
import { createSemanticArchive } from './lib/campaign/semanticArchive.mjs'
import { createSemanticArchiveReader } from './lib/campaign/semanticArchiveReader.mjs'
import { expectedSemanticGroups, validateSemanticGroupRows } from './lib/campaign/semanticContract.mjs'
import { createAnswerKeyFirewall } from './lib/campaign/answerKeyFirewall.mjs'
import { createFilesystemProjectionLock } from './lib/campaign/projectionLock.mjs'
import { createProductionRuntime } from './lib/campaign/productionRuntime.mjs'
import { createProductionOutputPolicy } from './lib/campaign/productionOutputPolicy.mjs'
const here = dirname(fileURLToPath(import.meta.url)); const repoRoot = join(here, '../../../../'); const defaultOutputRoot = join(repoRoot, 'output/plan-quality/golden-backtest-v1-fixture')
const attemptRoot = (root, identity, kind) => join(root, kind, identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)
const isConfiguredCanary = (identity, config) => identity.campaign === config.id && (config.canaries ?? []).some(canary => ['case_id', 'lane', 'trial', 'attempt'].every(key => identity[key] === canary[key]))
const issuedFile = async (io, path, value) => {
  await mkdir(dirname(path), { recursive: true }); await writeFile(path, JSON.stringify(value), { flag: 'wx' })
  return Object.freeze({ path, digest: await io.hashFile(path), issued: true })
}
const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex')
const semanticReader = () => createSemanticArchiveReader({ fs: { readdir, readFile, lstat, realpath }, hashBytes, hashDirectorySnapshot: files => files.toSorted((left, right) => left.relativePath.localeCompare(right.relativePath)).reduce((hash, file) => hash.update(file.relativePath).update('\0').update(file.bytes).update('\0'), createHash('sha256')).digest('hex') })
const semanticKey = row => `${row.judge}/${row.run}/${row.destination}`
const semanticGroups = receipts => [...new Map(receipts.map(row => [semanticKey(row), { row, rows: receipts.filter(other => semanticKey(other) === semanticKey(row)), ids: receipts.filter(other => semanticKey(other) === semanticKey(row)).map(other => other.id).toSorted() }])).values()]
const validateSemantic = async ({ receipts, exact, identity, outputRoot }) => {
  const expected = expectedSemanticGroups({ exact, identity, outputRoot })
  const actual = semanticGroups(receipts ?? [])
  if ((receipts ?? []).length !== expected.reduce((total, group) => total + group.ids.length, 0) || actual.length !== expected.length) throw new Error('FIXTURE_SOURCE: semantic receipt groups are incomplete or extra')
  return Promise.all(expected.map(group => {
    const found = actual.find(item => semanticKey(item.row) === semanticKey(group))
    if (!found || JSON.stringify(found.ids) !== JSON.stringify(group.ids) || !found.ids.every(id => receipts.filter(row => semanticKey(row) === semanticKey(group) && row.id === id).length === 1) || !receipts.filter(row => semanticKey(row) === semanticKey(group)).every(row => row.destination === group.destination && row.judge === group.judge && row.run === group.run && row.role === group.role && JSON.stringify(row.identity) === JSON.stringify(group.identity))) throw new Error('FIXTURE_SOURCE: semantic receipt group contract failed')
    return semanticReader().readSemanticArchive({ destination: group.destination, receipt: found.row, identity: group.identity, judge: group.judge, run: group.run, expectedVerdictIds: group.ids }).then(snapshot => validateSemanticGroupRows({ rows: found.rows, group, snapshot }))
  }))
}
const createEvaluationServices = ({ io, outputRoot, fixture, adapters, boundaries, config }) => {
  const { fixtureFs, hashDirectory } = adapters
  const evaluationRoot = identity => attemptRoot(outputRoot, identity, 'evaluations')
  const openEvaluation = async ({ identity, binding_digest }) => {
    const bindingPath = join(attemptRoot(outputRoot, identity, 'trials'), 'qpo-binding.json')
    if (await io.hashFile(bindingPath) !== binding_digest) throw new Error('FIXTURE_SOURCE: QPO binding digest mismatch')
    const evaluatorPath = join(evaluationRoot(identity), 'evaluator'); await mkdir(evaluatorPath, { recursive: true })
    const answerSetPath = io.path('evidence/golden.json')
    const firewall = createAnswerKeyFirewall({ exists: fixtureFs.exists, lstat, verifyTerminal: async requested => ({ identity: requested, qpo: 'terminal', phase7: 'terminal', knowledge_hook: 'terminal' }) })
    await firewall.assertAccessible({ identity, evaluatorPath, answerSetPath })
    return { binding_digest, evaluatorPath, answerSetPath }
  }
  const exactEvaluate = ({ identity, opened }) => boundaries.fixture('exact', () => issueExactAttempt({ outputRoot, repoRoot, config: { exactSources: { [identity.case_id]: { golden_path: io.path('evidence/golden.json') } } }, identity, opened }))
  const semanticEvaluate = ({ identity, exact }) => boundaries.fixture('semantic', async () => {
    const workRoot = join(evaluationRoot(identity), 'semantic-work'); const archiveRoot = join(outputRoot, 'semantic-archives')
    await Promise.all([mkdir(workRoot, { recursive: true }), mkdir(archiveRoot, { recursive: true })])
    const service = createSemanticArchive({ canonical_gap_miner_root: workRoot, archive_root: archiveRoot, realpath, exists: fixtureFs.exists,
      dispatch: async request => { const source = `semantic/${request.judge}/run-${request.run}/result.json`; const result = await io.json(source); if (result.role !== request.role) throw new Error('FIXTURE_SOURCE: semantic role mismatch'); await io.copyOwned(source, join(request.canonical_directory, 'result.json')); return { role: result.role, output_directory: request.canonical_directory } },
      archiveDirectoryNoReplace: input => io.directoryReceipt(input), hashDirectory,
    })
    const expected = expectedSemanticGroups({ exact, identity, outputRoot })
    const judges = [...new Set(expected.map(group => group.judge))]
    const archives = (await Promise.all(judges.map(judge => service.runJudgePair({ identity, judge })))).flatMap(pair => pair.archives)
    const receipts = []
    for (const archive of archives) {
      const artifactPath = join(archive.destination, 'result.json'); const result = JSON.parse(await readFile(artifactPath, 'utf8'))
      const group = expected.find(item => item.destination === archive.destination)
      for (const id of group.ids) receipts.push({ ...archive, verdict: result.verdicts[id], artifact: { path: artifactPath, digest: await io.hashFile(artifactPath) }, id })
    }
    const snapshots = await validateSemantic({ receipts, exact, identity, outputRoot })
    const value = { receipts }; const issued_receipt = await issuedFile(io, join(evaluationRoot(identity), 'semantic-receipts.json'), value)
    return { ...value, snapshots, issued_receipt }
  })
  const reconcile = async ({ identity, exact, semantic }) => {
    if (await io.hashFile(exact.issued_receipt.path) !== exact.issued_receipt.digest || await io.hashFile(semantic.issued_receipt.path) !== semantic.issued_receipt.digest) throw new Error('FIXTURE_SOURCE: issued evaluation receipt digest mismatch')
    const exactValue = JSON.parse(await readFile(exact.issued_receipt.path, 'utf8')); const semanticValue = JSON.parse(await readFile(semantic.issued_receipt.path, 'utf8'))
    const expected = expectedSemanticGroups({ exact: exactValue, identity, outputRoot })
    const snapshots = await validateSemantic({ receipts: semanticValue.receipts ?? [], exact: exactValue, identity, outputRoot })
    const cache = new Map()
    const service = createReconciler({ readExactReceipt: async () => exactValue, readSemanticArchive: async ({ identity: requested, id, judge, run }) => {
      const group = semanticGroups(semanticValue.receipts).find(item => item.row.judge === judge && item.row.run === run && item.ids.includes(id))
      if (!group) return null
      const expectedGroup = expected.find(item => item.destination === group.row.destination)
      if (!expectedGroup) return null
      const key = semanticKey(group.row); if (!cache.has(key)) cache.set(key, Promise.resolve(snapshots.find(snapshot => snapshot.receipt.destination === expectedGroup.destination)))
      return cache.get(key)
    } })
    const result = await service.reconcile({ identity, exact_receipt: exact.issued_receipt })
    const reconciliation = await issuedFile(io, join(evaluationRoot(identity), 'reconciliation.json'), result)
    await issuedFile(io, join(evaluationRoot(identity), 'issued-receipts.json'), { exact: exact.issued_receipt, semantic: semantic.issued_receipt, reconciliation })
    return result
  }
  const report = async ({ campaign, case_id }) => {
    const identity = fixture.evaluation_identity; if (identity.campaign !== campaign || (case_id && identity.case_id !== case_id)) throw new Error('FIXTURE_SOURCE: report scope mismatch')
    const root = evaluationRoot(identity); const receipts = JSON.parse(await readFile(join(root, 'issued-receipts.json'), 'utf8'))
    for (const receipt of Object.values(receipts)) if (await io.hashFile(receipt.path) !== receipt.digest) throw new Error('FIXTURE_SOURCE: report receipt digest mismatch')
    const [exact, reconciliation, semantic] = await Promise.all([receipts.exact.path, receipts.reconciliation.path, receipts.semantic.path].map(path => readFile(path, 'utf8').then(JSON.parse)))
    const snapshots = await validateSemantic({ receipts: semantic.receipts ?? [], exact, identity, outputRoot })
    const semantic_archives = snapshots.map(snapshot => ({ destination: snapshot.receipt.destination, judge: snapshot.receipt.judge, run: snapshot.receipt.run, role: snapshot.receipt.role, identity: snapshot.receipt.identity, digest: snapshot.directoryDigest, results: snapshot.results }))
    const reporting_role = isConfiguredCanary(identity, config) ? 'canary' : 'measured'
    const report = buildCampaignReport({ exact, reconciliation, semantic_archives, attempts: [{ identity, reporting_role, exact, reconciliation, semantic_snapshots: snapshots, semantic_archives }], scope: { campaign, case_id: case_id ?? null } })
    const path = join(outputRoot, 'reports/preliminary.md'); await mkdir(dirname(path), { recursive: true })
    const markdown = report.markdown.replaceAll(outputRoot, '.').replaceAll(io.root, 'fixture'); await writeFile(path, markdown)
    const jsonPath = join(outputRoot, 'reports/preliminary.json'); await writeFile(jsonPath, `${JSON.stringify(report.json, null, 2)}\n`)
    const digestPath = join(outputRoot, 'reports/preliminary.sha256'); await writeFile(digestPath, `${report.digest}\n`)
    return { markdown, path, json_path: jsonPath, digest_path: digestPath, digest: report.digest }
  }
  return Object.freeze({ openEvaluation, exactEvaluate, semanticEvaluate, reconcile, report })
}
const requestedCampaignId = argv => {
  const index = argv.indexOf('--campaign')
  return supportedCampaignId(index >= 0 ? argv[index + 1] : 'golden-backtest-v1')
}
const readTrackedCampaign = argv => {
  const campaignId = requestedCampaignId(argv)
  return readCampaignConfig({ readFile }, join(here, 'campaigns', campaignId, 'campaign.json'), join(here, 'cases.json'))
}
const createRuntime = async ({ config, parsed }) => {
  const requestedFixtureRoot = process.env.PLAN_QUALITY_FIXTURES_DIR; if (!requestedFixtureRoot) {
    const outputPolicy = await createProductionOutputPolicy({ repoRoot, campaign: config.id, requestedOutputRoot: process.env.PLAN_QUALITY_OUTPUT_ROOT })
    return createProductionRuntime({ config, parsed, outputRoot: outputPolicy.outputRoot, outputPolicy, repoRoot })
  }
  if (config.id !== 'golden-backtest-v1') throw new Error('FIXTURE_SOURCE: fixture mode supports golden-backtest-v1 only')
  const adapters = await import('./test/fixtures/campaign/fixtureAdapters.mjs')
  const { createFixtureQpoServices } = await import('./test/fixtures/campaign/fixtureQpoServices.mjs')
  const { createFixtureBoundaryGuard, createFixtureIo, createFixturePreparation, createLiveTripwires, fixtureFs, resetFixtureOutput } = adapters
  const fixtureRoot = await realpath(requestedFixtureRoot)
  const requestedOutputRoot = process.env.PLAN_QUALITY_OUTPUT_ROOT ?? defaultOutputRoot
  const live = createLiveTripwires(process.env.PLAN_QUALITY_LIVE_TRIPWIRE_LOG)
  const fixtureReader = createFixtureIo({ fixtureRoot, outputRoot: requestedOutputRoot }); const fixture = await fixtureReader.json('golden-backtest-v1.json')
  if (parsed.command === 'prepare') await resetFixtureOutput({ outputRoot: requestedOutputRoot, defaultRoot: defaultOutputRoot, campaign: fixture.campaign })
  else await mkdir(requestedOutputRoot, { recursive: true })
  const outputRoot = await realpath(requestedOutputRoot); const io = createFixtureIo({ fixtureRoot, outputRoot })
  const boundaries = createFixtureBoundaryGuard({ live, probe: process.env.PLAN_QUALITY_PROBE_LIVE_BOUNDARY, recordSelection: row => appendFile(join(outputRoot, 'fixture-boundary-selections.jsonl'), `${JSON.stringify(row)}\n`) })
  await writeFile(join(outputRoot, 'events.jsonl'), '', { flag: 'wx' }).catch(error => { if (error?.code !== 'EEXIST') throw error })
  const projectionLock = createFilesystemProjectionLock({ root: outputRoot, mkdir, rm })
  const eventStore = createEventStore({ fs: { readFile, appendFile, writeFile, rename }, root: outputRoot, now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: projectionLock.withLock })
  const leaseFor = identity => createLease({ fs: { open: async (...args) => { await fixtureFs.ensureParent(args[0]); return open(...args) }, readFile, unlink }, path: campaignPaths(outputRoot, identity).lease, now: () => '2026-08-09T00:00:00.000Z', terminalEventExists: async () => ['qpo_paused', 'qpo_halted', 'qpo_completed', 'terminal'].includes((await eventStore.replay()).attempts[`${identity.case_id}/${identity.lane}/${identity.trial}/${identity.attempt}`]?.stage) })
  const preparation = createFixturePreparation({ io, outputRoot, fixture, boundaries, eventStore })
  const services = { ...preparation, ...createFixtureQpoServices({ io, outputRoot, fixture, adapters, boundaries, repoRoot }), ...createEvaluationServices({ io, outputRoot, fixture, adapters, boundaries, config }) }
  const eventId = ({ type, identity }) => `fixture-${type}-${identity.case_id}-${identity.lane}-${identity.trial}-${identity.attempt}`
  return createCampaignCli({ readConfig: async () => ({ ...config, outputRoot }), parseArgs: () => parsed, mode: 'fixture', eventStore, leaseFor, services, eventId })
}
const main = async () => {
  const argv = process.argv.slice(2); const config = await readTrackedCampaign(argv); const parsed = parseCampaignArgs(argv, config)
  const result = await (await createRuntime({ config, parsed })).execute(argv)
  for (const claim of result.relay_claims ?? []) {
    if (claim?.state === 'claimed' && typeof claim.manifest_path === 'string') process.stdout.write(`SPAWN_MANIFEST: ${claim.manifest_path}\n`)
  }
  if (result.report?.markdown) process.stdout.write(`${result.report.markdown}\n`)
  process.stdout.write(`${result.text}\n`)
}
main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1 })
