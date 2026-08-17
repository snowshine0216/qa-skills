import { createHash } from 'node:crypto'
import { access, appendFile, copyFile, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, truncate, unlink, writeFile } from 'node:fs/promises'
import { execFile as execFileCallback } from 'node:child_process'
import { dirname, join, relative, resolve } from 'node:path'
import { buildCampaignCaptureManifest, buildCampaignCapturePreparation, capturePreparationPath, collectCampaignInputLock } from '../../../../scripts/lib/frozenEvidence/campaignCapture.mjs'
import { createAnswerKeyFirewall } from './answerKeyFirewall.mjs'
import { createCampaignCli } from './campaignCli.mjs'
import { campaignPaths } from './campaignPaths.mjs'
import { createEventStore } from './eventStore.mjs'
import { createInputLock, githubPartitionValid } from './inputLock.mjs'
import { createApprovedInputReader } from './approvedInputs.mjs'
import { createLease } from './lease.mjs'
import { createFilesystemProjectionLock } from './projectionLock.mjs'
import { createReportRepository } from './reportRepository.mjs'
import { issueExactAttempt } from './exactAttemptReader.mjs'
import { evaluationBindingFile, isReducedGenerator, issueReducedExactAttempt } from './readReducedExactAttempt.mjs'
import { createProductionEvaluation } from './semanticRuntime.mjs'
import { createProductionQpoRuntime } from './productionQpoRuntime.mjs'
import { createOperatorDecisionReader } from './operatorDecision.mjs'
import { createCasePreparation } from './casePreparation.mjs'
import { createPortableFrozenCorpus, portableCorpusRoot, resolvePortableCorpusPath } from './portableFrozenCorpus.mjs'
import { createReplayServices } from './replayBind.mjs'
import { publishCampaignFrozenCorpus } from './campaignCorpusPublication.mjs'
import { promisify } from 'node:util'

const exists = path => access(path).then(() => true, () => false)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const hashFile = async path => sha(await readFile(path))
const ensureParent = path => mkdir(dirname(path), { recursive: true })
const attemptRoot = (root, identity, kind) => join(root, kind, identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)
const readJson = path => readFile(path, 'utf8').then(JSON.parse)
const execFile = promisify(execFileCallback)
const trackedCampaignRoot = (repoRoot, campaign) => join(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns', campaign)
const persistSame = async (path, bytes) => {
  const existing = await readFile(path).catch(error => error?.code === 'ENOENT' ? null : Promise.reject(error))
  if (existing) {
    if (!Buffer.from(existing).equals(Buffer.from(bytes))) throw new Error(`CAMPAIGN_CAPTURE: no-replace artifact changed at ${path}`)
    return
  }
  await ensureParent(path)
  await writeFile(path, bytes, { flag: 'wx' }).catch(async error => {
    if (error?.code !== 'EEXIST' || !Buffer.from(await readFile(path)).equals(Buffer.from(bytes))) throw error
  })
}

const repairRuntimeLockReceipt = async ({ outputRoot, repoRoot, campaign }) => {
  const runtimeLockPath = join(outputRoot, 'inputs.lock.json')
  const runtimeReceiptPath = `${runtimeLockPath}.receipt.json`
  if (await exists(runtimeReceiptPath)) return
  const trackedLockPath = join(trackedCampaignRoot(repoRoot, campaign), 'inputs.lock.json')
  const [runtimeBytes, trackedBytes, trackedReceipt] = await Promise.all([
    readFile(runtimeLockPath),
    readFile(trackedLockPath),
    readJson(`${trackedLockPath}.receipt.json`),
  ])
  const trackedCoordinate = relative(repoRoot, trackedLockPath)
  if (!Buffer.from(runtimeBytes).equals(Buffer.from(trackedBytes)) || trackedReceipt?.schema_version !== 2 || trackedReceipt.issuer !== 'plan-quality-node-lock' || trackedReceipt.campaign !== campaign || trackedReceipt.path !== trackedCoordinate || trackedReceipt.digest !== sha(trackedBytes) || trackedReceipt.status !== 'issued' || trackedReceipt.no_replace !== true) throw new Error('CAMPAIGN_CAPTURE: runtime input-lock receipt is not recoverable')
  await persistSame(runtimeReceiptPath, Buffer.from(`${JSON.stringify({ schema_version: 1, issuer: 'plan-quality-node-lock', campaign, path: runtimeLockPath, digest: sha(runtimeBytes), status: 'issued', no_replace: true }, null, 2)}\n`))
}

const defaultLiveBoundaries = Object.freeze({
  jira: async () => {}, github: async () => {}, confluence: async () => {}, figma: async () => {}, research: async () => {},
  qpo: null, semantic: async () => {},
})
const productionBoundaries = value => Object.freeze({ ...defaultLiveBoundaries, ...(value ?? {}) })

const pinPreparationCommit = async ({ outputRoot, repoRoot }) => {
  const path = join(outputRoot, 'preparation', 'qpo-commit.json')
  const existing = await readJson(path).catch(error => error?.code === 'ENOENT' ? null : Promise.reject(error))
  const dirty = (await execFile('git', ['-C', repoRoot, 'status', '--porcelain'])).stdout.trim()
  if (dirty) throw new Error('CAMPAIGN_CAPTURE: preparation requires a clean QPO worktree')
  const commit = (await execFile('git', ['-C', repoRoot, 'rev-parse', '--verify', 'HEAD^{commit}'])).stdout.trim()
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('CAMPAIGN_CAPTURE: current QPO commit is invalid')
  if (existing && existing.qpo_commit !== commit) throw new Error('CAMPAIGN_CAPTURE: pinned QPO commit changed')
  if (!existing) {
    const bytes = `${JSON.stringify({ schema_version: 1, qpo_commit: commit, no_replace: true }, null, 2)}\n`
    await ensureParent(path); await writeFile(path, bytes, { flag: 'wx' })
  }
  return commit
}

const createPrepare = ({ outputRoot, repoRoot, config, validateInputs, validateStagingInputs, publishCorpus, pinCommit = pinPreparationCommit }) => async () => {
  const lockPath = join(outputRoot, 'inputs.lock.json')
  if (await exists(lockPath)) {
    await repairRuntimeLockReceipt({ outputRoot, repoRoot, campaign: config.id })
    const checked = await validateInputs()
    if (!checked.ok) throw new Error('CAMPAIGN_CAPTURE: existing input-lock receipt or contents failed validation')
    return { pending: false, lock_path: lockPath }
  }
  const qpoCommit = await pinCommit({ outputRoot, repoRoot })
  const pinnedConfig = { ...config, qpoCommit }
  const preparation = buildCampaignCapturePreparation({ outputRoot, config: pinnedConfig })
  const preparationPath = capturePreparationPath(outputRoot)
  await ensureParent(preparationPath)
  const preparationBytes = `${JSON.stringify(preparation, null, 2)}\n`
  const persistedPreparation = await readFile(preparationPath, 'utf8').catch(error => error?.code === 'ENOENT' ? null : Promise.reject(error))
  if (persistedPreparation == null) await writeFile(preparationPath, preparationBytes, { flag: 'wx' })
  else if (persistedPreparation !== preparationBytes) throw new Error('CAMPAIGN_CAPTURE: persisted capture contract changed')
  const manifest = { path: join(outputRoot, 'preparation', 'capture-manifest.json'), value: await buildCampaignCaptureManifest({ outputRoot, config: pinnedConfig, preparation }) }
  await ensureParent(manifest.path)
  await writeFile(manifest.path, `${JSON.stringify(manifest.value, null, 2)}\n`)
  try {
    const stagingLock = await collectCampaignInputLock({ config: pinnedConfig, outputRoot })
    const stagingChecked = await validateStagingInputs(stagingLock); if (!stagingChecked.ok) throw new Error('CAMPAIGN_CAPTURE: staging input-lock validation failed')
    const { lock } = await publishCorpus({ campaign: pinnedConfig, stagingLock, stagingRoot: outputRoot })
    const checked = await validateInputs(lock); if (!checked.ok) throw new Error('CAMPAIGN_CAPTURE: portable input-lock validation failed')
    const bytes = Buffer.from(`${JSON.stringify(lock, null, 2)}\n`)
    const trackedRoot = trackedCampaignRoot(repoRoot, config.id); const trackedLockPath = join(trackedRoot, 'inputs.lock.json')
    const trackedCoordinate = relative(repoRoot, trackedLockPath)
    await persistSame(trackedLockPath, bytes)
    await persistSame(`${trackedLockPath}.receipt.json`, Buffer.from(`${JSON.stringify({ schema_version: 2, issuer: 'plan-quality-node-lock', campaign: config.id, path: trackedCoordinate, digest: sha(bytes), corpus_tree_digest: lock.corpus_tree_digest, status: 'issued', no_replace: true }, null, 2)}\n`))
    await persistSame(join(trackedRoot, 'input-digest-ledger.json'), Buffer.from(`${JSON.stringify({ schema_version: 2, campaign: config.id, corpus_tree_digest: lock.corpus_tree_digest, files: lock.files }, null, 2)}\n`))
    await persistSame(lockPath, bytes)
    await persistSame(`${lockPath}.receipt.json`, Buffer.from(`${JSON.stringify({ schema_version: 1, issuer: 'plan-quality-node-lock', campaign: config.id, path: lockPath, digest: sha(bytes), status: 'issued', no_replace: true }, null, 2)}\n`))
    return { pending: false, lock_path: lockPath }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  return { pending: true, spawn_manifests: [manifest.path] }
}

const createCasePrepare = ({ outputRoot, repoRoot, config, pinCommit = pinPreparationCommit }) => {
  const preparation = createCasePreparation({ readFile, writeFile, mkdir, buildPreparation: buildCampaignCapturePreparation, buildManifest: buildCampaignCaptureManifest })
  return async ({ caseId, captureRequestPath, captureAuthorizationPath }) => {
    if (!caseId || !captureRequestPath || !captureAuthorizationPath) throw new Error('CAMPAIGN_CAPTURE: case prepare requires request and authorization paths')
    const [request, authorization, qpoCommit] = await Promise.all([readJson(captureRequestPath), readJson(captureAuthorizationPath), pinCommit({ outputRoot, repoRoot })])
    return preparation.prepare({ campaign: { ...config, qpoCommit }, outputRoot, caseId, request, authorization })
  }
}

export const createInputVerifier = (outputRoot, campaign, { repositoryRoot, allowLegacyFixture = false } = {}) => {
  const regularContainedPath = async ({ root, path }) => {
    const lexicalRoot = resolve(root); const lexicalPath = resolve(path); const child = relative(lexicalRoot, lexicalPath)
    if (child === '' || child.startsWith('..') || child.startsWith('/')) return false
    let current = lexicalRoot
    const rootEntry = await lstat(current)
    if (!rootEntry.isDirectory() || rootEntry.isSymbolicLink()) return false
    for (const part of child.split('/').filter(Boolean)) {
      current = join(current, part)
      const entry = await lstat(current)
      if (entry.isSymbolicLink() || (current === lexicalPath ? !entry.isFile() : !entry.isDirectory())) return false
    }
    return true
  }
  const verifyFrozenFile = async row => {
    try {
      if (!await regularContainedPath(row)) return { ...row, contained: false, ok: false }
      const [root, path] = await Promise.all([realpath(row.root), realpath(row.path)]); const child = relative(root, path)
      const contained = child !== '' && !child.startsWith('..') && !child.startsWith('/')
      return { ...row, root: row.root, contained, ok: contained && await hashFile(path) === row.sha256 }
    } catch { return { ...row, contained: false, ok: false } }
  }
  const scan = async root => {
    const walk = async path => (await Promise.all((await readdir(path, { withFileTypes: true })).map(async entry => {
      const child = join(path, entry.name)
      if (entry.isSymbolicLink()) return [child]
      return entry.isDirectory() ? walk(child) : [child]
    }))).flat()
    const paths = await walk(root); return paths.some(path => /(?:answer[-_ ]?sets?|coverage-obligations|defect-candidates|evaluator)/i.test(relative(root, path)))
  }
  const portableRoot = repositoryRoot ? resolve(repositoryRoot, portableCorpusRoot(campaign)) : null
  const acceptedRoot = async root => {
    const canonical = await realpath(root)
    return canonical === await realpath(outputRoot).catch(() => null) || (portableRoot && canonical === await realpath(portableRoot).catch(() => null))
  }
  const portableCorpus = repositoryRoot ? createPortableFrozenCorpus({ fs: { lstat, readdir, readFile, writeFile, mkdir, rename, rm }, hashBytes: sha }) : null
  const verifier = createInputLock({
    verifyFrozenFile,
    verifyGithubPartition: async ({ root, github }) => ({ ok: await acceptedRoot(root) && githubPartitionValid(github), root }),
    scanAnswerSets: async ({ root }) => { const accepted = await acceptedRoot(root); const found = accepted ? await scan(root) : true; return { ok: !found && accepted, root, answer_sets_present: found } },
    verifyPortableCorpus: portableCorpus ? lock => portableCorpus.validateCorpus({ repositoryRoot, lock }) : undefined,
    repositoryRoot,
    allowLegacyFixture,
  })
  return async candidate => {
    const supplied = candidate?.families || candidate?.cases ? candidate : null
    const lockPath = join(outputRoot, 'inputs.lock.json'); const lock = supplied ?? await readJson(lockPath)
    const rows = lock.cases ? Object.entries(lock.cases).flatMap(([case_id, record]) => Object.entries(record.lanes ?? {}).map(([lane, value]) => ({ frozen_root: lock.frozen_root, ...value, case_id, lane }))) : [lock]
    const results = lock.schema_version === 2 ? [await verifier.validate(lock)] : await Promise.all(rows.map(row => verifier.validate(row)))
    let receiptOk = true
    if (!supplied) {
      const receipt = await readJson(`${lockPath}.receipt.json`).catch(() => null); const digest = await hashFile(lockPath)
      receiptOk = receipt?.issuer === 'plan-quality-node-lock' && receipt?.campaign === campaign && receipt?.path === lockPath && receipt?.digest === digest && receipt?.status === 'issued' && receipt?.no_replace === true
    }
    return { ok: receiptOk && results.length > 0 && results.every(result => result.ok), rows: results, receipt_ok: receiptOk }
  }
}

const openEvaluation = ({ outputRoot, config }) => async ({ identity, binding_digest }) => {
  const bindingPath = join(attemptRoot(outputRoot, identity, 'trials'), evaluationBindingFile(config))
  if (await hashFile(bindingPath) !== binding_digest) throw new Error('CAMPAIGN_RUNTIME: binding digest drift')
  const evaluatorPath = join(attemptRoot(outputRoot, identity, 'evaluations'), 'evaluator'); await mkdir(evaluatorPath, { recursive: true })
  const answerSetPath = realpath(join(config.answerSets.golden_root, identity.case_id))
  const firewall = createAnswerKeyFirewall({ exists, lstat, verifyTerminal: async requested => ({ identity: requested, qpo: 'terminal', phase7: 'terminal', knowledge_hook: 'terminal' }) })
  return { binding_digest, ...await firewall.assertAccessible({ identity, evaluatorPath, answerSetPath: await answerSetPath }) }
}

export const createProductionRuntime = async ({ config, parsed, outputRoot, outputPolicy, repoRoot, liveBoundaries, qpoRuntimeDependencies = {}, pinPreparationCommitBoundary = pinPreparationCommit, allowLegacyFixtureForTests = false }) => {
  const live = productionBoundaries(liveBoundaries)
  await outputPolicy?.assertSafe(); await mkdir(outputRoot, { recursive: true }); await outputPolicy?.assertSafe(); if (!await exists(join(outputRoot, 'events.jsonl'))) await writeFile(join(outputRoot, 'events.jsonl'), '', { flag: 'wx' })
  const projectionLock = createFilesystemProjectionLock({ root: outputRoot, mkdir, rm })
  const syncFile = async handle => handle.sync()
  const syncDirectory = async path => { const handle = await open(path, 'r'); try { await handle.sync() } finally { await handle.close() } }
  const eventStore = createEventStore({ fs: { readFile, appendFile, writeFile, rename, open, copyFile, truncate, syncFile, syncDirectory }, root: outputRoot, now: () => new Date().toISOString(), withProjectionLock: projectionLock.withLock })
  const leaseFor = identity => createLease({ fs: { open: async (...args) => { await ensureParent(args[0]); return open(...args) }, readFile, unlink }, path: campaignPaths(outputRoot, identity).lease, now: () => new Date().toISOString(), terminalEventExists: async () => ['qpo_paused', 'qpo_halted', 'qpo_completed', 'terminal'].includes((await eventStore.replay()).attempts[`${identity.case_id}/${identity.lane}/${identity.trial}/${identity.attempt}`]?.stage) })
  const evaluation = createProductionEvaluation({ outputRoot, semanticBoundary: live.semantic })
  const reports = createReportRepository({ outputRoot, config })
  const verifyInputs = createInputVerifier(outputRoot, config.id, { repositoryRoot: repoRoot, allowLegacyFixture: allowLegacyFixtureForTests })
  const validateStagingInputs = createInputVerifier(outputRoot, config.id, { allowLegacyFixture: true })
  const resolveTrackedPath = ({ lock, path }) => resolvePortableCorpusPath({ repositoryRoot: repoRoot, lock, path })
  const approvedInputs = createApprovedInputReader({ fs: { readFile }, hashBytes: sha, validateInputLock: verifyInputs, resolveTrackedPath, allowLegacyFixture: allowLegacyFixtureForTests })
  const qpo = createProductionQpoRuntime({ outputRoot, repoRoot, readApprovedInputs: approvedInputs.readApprovedInputs, allowLegacyFixture: allowLegacyFixtureForTests, ...qpoRuntimeDependencies, ...(typeof live.qpo === 'function' ? { executeQpoBoundary: live.qpo } : {}) })
  const operatorDecisions = createOperatorDecisionReader({ fs: { readFile, realpath }, hashBytes: sha, validateOperatorDecisionReceipt: async receipt => ({ ok: receipt?.schema_version === 1 && receipt?.issuer === 'plan-quality-parent-operator-boundary' && receipt?.no_replace === true }) })
  const portableCorpus = createPortableFrozenCorpus({ fs: { lstat, readdir, readFile, writeFile, mkdir, rename, rm }, hashBytes: sha })
  const publishCorpus = args => publishCampaignFrozenCorpus({ fs: { lstat, readdir, readFile, realpath }, hashBytes: sha, repositoryRoot: repoRoot, portableCorpus, ...args })
  const campaignPrepare = createPrepare({ outputRoot, repoRoot, config, validateInputs: verifyInputs, validateStagingInputs, publishCorpus, pinCommit: pinPreparationCommitBoundary })
  const casePrepare = createCasePrepare({ outputRoot, repoRoot, config, pinCommit: pinPreparationCommitBoundary })
  const services = {
    prepare: args => args.caseId ? casePrepare(args) : campaignPrepare(args), verifyInputs,
    ...createReplayServices({ outputRoot, repoRoot }),
    ...qpo, ...operatorDecisions, openEvaluation: openEvaluation({ outputRoot, config }),
    exactEvaluate: args => (isReducedGenerator(config) ? issueReducedExactAttempt : issueExactAttempt)({ outputRoot, repoRoot, config, ...args }), ...evaluation,
    verifyFeature: reports.verifyFeature, report: reports.report,
  }
  return createCampaignCli({ readConfig: async () => ({ ...config, outputRoot }), parseArgs: () => parsed, mode: 'live', eventStore, leaseFor, services })
}
