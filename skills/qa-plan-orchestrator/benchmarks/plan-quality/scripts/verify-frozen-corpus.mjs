import { createHash } from 'node:crypto'
import { link, lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createImmutablePublisher } from '../lib/campaign/immutablePublication.mjs'
import { createInputMaterializer } from '../lib/campaign/inputMaterialization.mjs'
import { createInputVerifier } from '../lib/campaign/productionRuntime.mjs'
import { createPortableFrozenCorpus, portableCorpusRoot, resolvePortableCorpusPath } from '../lib/campaign/portableFrozenCorpus.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(here, '../../../../../')
const campaign = process.argv[process.argv.indexOf('--campaign') + 1]
const fail = message => { throw new Error(`FROZEN_CORPUS_VERIFY: ${message}`) }
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonical = value => `${JSON.stringify(value, null, 2)}\n`

const loadContract = async () => {
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(campaign ?? '')) fail('--campaign is required')
  const root = join(repositoryRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns', campaign)
  const lockPath = join(root, 'inputs.lock.json')
  const [lockBytes, receipt, ledger, config] = await Promise.all([
    readFile(lockPath),
    readFile(`${lockPath}.receipt.json`, 'utf8').then(JSON.parse),
    readFile(join(root, 'input-digest-ledger.json'), 'utf8').then(JSON.parse),
    readFile(join(root, 'campaign.json'), 'utf8').then(JSON.parse),
  ])
  const lock = JSON.parse(lockBytes)
  const expectedPath = `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/${campaign}/inputs.lock.json`
  if (receipt?.schema_version !== 2 || receipt.issuer !== 'plan-quality-node-lock' || receipt.campaign !== campaign || receipt.path !== expectedPath || receipt.digest !== sha(lockBytes) || receipt.corpus_tree_digest !== lock.corpus_tree_digest || receipt.status !== 'issued' || receipt.no_replace !== true) fail('portable lock receipt is invalid')
  if (ledger?.schema_version !== 2 || ledger.campaign !== campaign || ledger.corpus_tree_digest !== lock.corpus_tree_digest || JSON.stringify(ledger.files) !== JSON.stringify(lock.files)) fail('input digest ledger is invalid')
  return { root, lockPath, lockBytes, lock, config }
}

const expectedTrialCount = ({ config, caseId, laneName }) => {
  if (!config.cases?.includes(caseId) || !config.lanes?.[laneName]) fail(`unexpected campaign lane ${caseId}/${laneName}`)
  const lane = config.lanes[laneName]
  return lane.trials_required + (lane.additional_trials_on_delta ?? 0)
}

const verifyMaterialization = async ({ lockPath, lockBytes, lock, config }) => {
  const scratch = await mkdtemp(join(tmpdir(), 'qpo-frozen-consumption-'))
  const syncFile = async path => { const handle = await open(path, 'r'); try { await handle.sync() } finally { await handle.close() } }
  const publisher = createImmutablePublisher({ fs: { readFile, writeFile, mkdir, link, unlink, syncFile, syncDirectory: syncFile }, hashBytes: sha, canonicalJson: canonical })
  const resolveTrackedPath = ({ lock: value, path }) => resolvePortableCorpusPath({ repositoryRoot, lock: value, path })
  const materializer = createInputMaterializer({ fs: { readFile, writeFile, mkdir, readdir, lstat, realpath }, publisher, hashBytes: sha, resolveTrackedPath })
  let manifests = 0
  try {
    if (Object.keys(lock.cases ?? {}).length !== config.cases.length || !config.cases.every(caseId => lock.cases?.[caseId])) fail('campaign case topology drift')
    for (const [caseId, record] of Object.entries(lock.cases ?? {})) for (const [laneName, lane] of Object.entries(record.lanes ?? {})) {
      const expected = expectedTrialCount({ config, caseId, laneName })
      if (Object.keys(record.lanes ?? {}).length !== Object.keys(config.lanes).length || lane.manifest_ledger?.length !== expected || !lane.manifest_ledger.every((row, index) => row.trial === index + 1)) fail(`trial topology drift for ${caseId}/${laneName}`)
      for (const row of lane.manifest_ledger ?? []) {
      const identity = { campaign, case_id: caseId, lane: laneName, trial: row.trial, attempt: 1 }
      const resolvedLane = { ...lane, knowledge_root: resolveTrackedPath({ lock, path: lane.knowledge_root }), manifest_coordinate: row.manifest_path, manifest_path: resolveTrackedPath({ lock, path: row.manifest_path }), manifest_digest: row.manifest_digest }
      const result = await materializer.materialize({ approvedInputs: { lockPath, lockBytes, lockDigest: sha(lockBytes), lock, lane: resolvedLane }, identity, attemptRoot: join(scratch, caseId, laneName, `trial-${row.trial}`) })
      const derived = JSON.parse(await readFile(result.manifestPath, 'utf8'))
      if (derived.feature_id !== caseId || derived.lane !== laneName || derived.trial !== row.trial) fail('QPO materialization identity drift')
      manifests += 1
      }
    }
  } finally { await rm(scratch, { recursive: true, force: true }) }
  const expected = config.cases.length * Object.values(config.lanes).reduce((total, lane) => total + lane.trials_required + (lane.additional_trials_on_delta ?? 0), 0)
  if (manifests !== expected) fail(`expected ${expected} QPO-consumable manifests, found ${manifests}`)
  return manifests
}

const main = async () => {
  const contract = await loadContract()
  const corpus = createPortableFrozenCorpus({ fs: { lstat, readdir, readFile, writeFile, mkdir, rename, rm }, hashBytes: sha })
  await corpus.validateCorpus({ repositoryRoot, lock: contract.lock })
  const frozenRoot = join(repositoryRoot, portableCorpusRoot(campaign))
  const semantic = await createInputVerifier(frozenRoot, campaign, { repositoryRoot })(contract.lock)
  if (!semantic.ok) fail(`semantic lock validation failed: ${JSON.stringify(semantic.rows)}`)
  const manifests = await verifyMaterialization(contract)
  process.stdout.write(`${JSON.stringify({ campaign, corpus_tree_digest: contract.lock.corpus_tree_digest, files: contract.lock.files.length, manifests })}\nFROZEN_CORPUS_VALID\n`)
}

main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1 })
