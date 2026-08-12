import { access, cp, lstat, link, mkdir, open, readFile, readdir, realpath, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { execFile as execFileCallback } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { dirname, isAbsolute, join, relative } from 'node:path'
import { promisify } from 'node:util'
import { createAnswerKeyFirewall } from './answerKeyFirewall.mjs'
import { validateChildReceipts, validateOrchestratorReceipt } from './orchestratorReceipt.mjs'
import { buildQpoCommand, createQpoInvocation, frozenDesignEnvironment, qpoEnvironment, qpoExitFailure } from './qpoInvocation.mjs'
import { createRelayClaimStore } from './relayClaim.mjs'
import { createOwnerLock } from './ownerLock.mjs'
import { hostname } from 'node:os'
import { createGeneratorWorkspace, createNoFollowWalker } from './workspace.mjs'
import { QPO_PHASE_ROWS } from './qpoRunBinding.mjs'
import { createImmutablePublisher } from './immutablePublication.mjs'
import { createInputMaterializer } from './inputMaterialization.mjs'
import { resolvePortableCorpusPath } from './portableFrozenCorpus.mjs'
import { createDurableBindingVerifier, createProductionQpoBinding } from './productionQpoBinding.mjs'
import { generateRunReport } from '../../../../../../lib/run-trace/reportIo.mjs'
import { TRACE_PIPELINE } from '../../../../scripts/lib/workflowState/phasePipeline.mjs'

const execFile = promisify(execFileCallback)
const SHA = /^[0-9a-f]{64}$/
const exists = path => access(path).then(() => true, () => false)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const hashFile = async path => sha(await readFile(path))
const readJson = path => readFile(path, 'utf8').then(JSON.parse)
const canonicalJson = value => `${JSON.stringify(value, null, 2)}\n`
const rootFor = (root, identity) => join(root, 'trials', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const stageNames = Object.freeze(['phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase3', 'phase4a', 'phase4c', 'phase4b', 'phase4_5', 'phase5a', 'phase5b', 'phase6', 'phase7'])
const isLocalProcessAlive = pid => { try { process.kill(pid, 0); return true } catch (error) { return error?.code !== 'ESRCH' } }

export const refreshTrialRunReport = ({ qpoRunDir, generatedAt } = {}) => generateRunReport({
  runDir: qpoRunDir,
  pipeline: TRACE_PIPELINE,
  generatedAt,
})
const reportBoundaryOf = state => ['paused', 'halted', 'failed'].includes(state) ? state : 'completed'
const attachReportDiagnostic = (error, reportRefresh) => Object.assign(
  new Error(error?.message ?? String(error), { cause: error }),
  { name: error?.name ?? 'Error', code: error?.code, report_refresh: reportRefresh },
)

const filesBelow = async root => {
  const walk = async path => (await Promise.all((await readdir(path, { withFileTypes: true })).map(async entry => entry.isDirectory() ? walk(join(path, entry.name)) : [join(path, entry.name)]))).flat()
  return walk(root)
}
const hashDirectory = async root => {
  const hash = createHash('sha256')
  for (const path of (await filesBelow(root)).toSorted()) hash.update(relative(root, path)).update('\0').update(await readFile(path)).update('\0')
  return hash.digest('hex')
}
const directoryRows = async root => Object.fromEntries(await Promise.all((await filesBelow(root)).map(async path => [relative(root, path), await readFile(path)])))
const knowledgeDiff = async ({ beforeRoot, afterRoot }) => {
  const [before, after] = await Promise.all([directoryRows(beforeRoot), directoryRows(afterRoot)])
  const rows = [...new Set([...Object.keys(before), ...Object.keys(after)])].toSorted().filter(path => !before[path]?.equals(after[path] ?? Buffer.alloc(0)))
    .map(path => `diff --knowledge ${path}\n--- ${before[path] ? sha(before[path]) : 'absent'}\n+++ ${after[path] ? sha(after[path]) : 'absent'}\n${after[path]?.toString('base64') ?? ''}\n`)
  return Buffer.from(rows.join(''))
}
const git = async args => execFile('git', args)
const resolveCommit = async (root, revision) => (await git(['-C', root, 'rev-parse', '--verify', `${revision}^{commit}`])).stdout.trim()

const laneFor = (lock, identity) => lock.cases?.[identity.case_id]?.lanes?.[identity.lane]
  ?? (lock.case_id === identity.case_id && lock.lane === identity.lane ? lock : null)
const resolveFrozenDesignUrl = async ({ manifest, snapshotRoot }) => {
  const family = manifest?.families?.confluence
  if (family?.status !== 'frozen') return undefined
  const file = family.files?.find(row => row?.target_path === 'context/confluence.json')
  if (!file || !SHA.test(file.sha256 ?? '') || !Number.isInteger(file.byte_size)) throw new Error('CAMPAIGN_RUNTIME: frozen design source contract is missing')
  const path = join(snapshotRoot, file.source_path ?? '')
  const info = await lstat(path).catch(() => null)
  if (!contained(snapshotRoot, path) || !info?.isFile() || info.isSymbolicLink()) throw new Error('CAMPAIGN_RUNTIME: frozen design source is unsafe')
  const bytes = await readFile(path)
  if (bytes.length !== file.byte_size || sha(bytes) !== file.sha256) throw new Error('CAMPAIGN_RUNTIME: frozen design source drift')
  let source
  try { source = JSON.parse(bytes).provider?.source_url } catch { throw new Error('CAMPAIGN_RUNTIME: frozen design source is malformed') }
  let url
  try { url = new URL(String(source ?? '').trim()) } catch { throw new Error('CAMPAIGN_RUNTIME: frozen design source URL is malformed') }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('CAMPAIGN_RUNTIME: frozen design source URL must be http/https')
  return url.href
}
export const manifestMatchesAttempt = ({ manifest, manifestDigest, lane, identity, task, run, materialization }) => [task?.frozen_evidence, run?.frozen_evidence].every(value => value?.manifest_path === lane?.manifest_path && value?.manifest_digest === manifestDigest && value?.lane === identity?.lane && value?.trial === identity?.trial
  && value?.approved_manifest_path === materialization?.approvedManifestPath && value?.approved_manifest_digest === materialization?.approvedManifestDigest
  && value?.derived_manifest_path === materialization?.manifestPath && value?.derived_manifest_digest === materialization?.manifestDigest
  && value?.materialization_receipt_path === materialization?.receiptPath && value?.materialization_receipt_digest === materialization?.receiptDigest)
  && manifest?.feature_id === identity?.case_id && manifest?.lane === identity?.lane && manifest?.trial === identity?.trial && manifest?.as_of === lane?.as_of && manifest?.qpo_commit === lane?.qpo_commit
  && manifest?.approved_manifest_digest === materialization?.approvedManifestDigest && manifest?.materialization_receipt === materialization?.receiptPath && manifest?.materialization_receipt_digest === materialization?.receiptDigest
const validateLane = async (lane, identity, parentReceiptPath) => {
  if (!lane?.manifest_path || !lane?.as_of || !lane?.qpo_commit || !lane?.knowledge_root || !lane?.knowledge_digest || !lane?.knowledge_provenance_id) throw new Error('CAMPAIGN_RUNTIME: locked manifest, cutoff, QPO commit, and knowledge snapshot are required')
  if (!isAbsolute(parentReceiptPath ?? '')) throw new Error('CAMPAIGN_RUNTIME: an absolute attempt-local parent receipt is required')
  const receiptInfo = await lstat(parentReceiptPath).catch(() => { throw new Error('CAMPAIGN_RUNTIME: parent receipt is missing') })
  if (!receiptInfo.isFile() || receiptInfo.isSymbolicLink()) throw new Error('CAMPAIGN_RUNTIME: parent receipt must be a regular non-symlink file')
  const receiptBytes = await readFile(parentReceiptPath)
  const receipt = JSON.parse(receiptBytes)
  const checked = validateOrchestratorReceipt(receipt, { identity, qpoCommit: lane.qpo_commit })
  if (!checked.ok || await hashDirectory(lane.knowledge_root) !== lane.knowledge_digest) throw new Error('CAMPAIGN_RUNTIME: parent receipt or knowledge snapshot failed verification')
  return { lane, receipt, receiptPath: parentReceiptPath, receiptBytes, receiptDigest: sha(receiptBytes) }
}

const receiptBoundKnowledge = async ({ canonicalRoot, sourceRoot = canonicalRoot, digest, lane, identity }) => {
  const receiptBytes = await readFile(lane.materialization_receipt_path)
  if (sha(receiptBytes) !== lane.materialization_receipt_digest) return false
  let materialization
  try { materialization = JSON.parse(receiptBytes) } catch { return false }
  const files = materialization?.files
  if (materialization?.issuer !== 'plan-quality-input-materializer' || materialization?.status !== 'issued' || materialization?.no_replace !== true || !same(materialization?.identity, identity) || !Array.isArray(files)) return false
  const candidates = files.filter(row => row?.materialized?.path === sourceRoot || contained(sourceRoot, row?.materialized?.path ?? ''))
  if (candidates.some(row => row?.materialized?.path === sourceRoot) || candidates.length === 0) return false
  const rows = candidates
  const expected = new Set(); const content = []
  for (const row of rows) {
    const sourcePath = row?.materialized?.path ?? ''
    const path = sourceRoot === canonicalRoot ? sourcePath : join(canonicalRoot, relative(sourceRoot, sourcePath))
    const publicationReceipt = `${path}.receipt.json`
    if (!contained(sourceRoot, sourcePath) || !contained(canonicalRoot, path) || row?.original?.digest !== row?.materialized?.digest || !SHA.test(row?.materialized?.digest ?? '')) return false
    const [fileInfo, receiptInfo, bytes, publicationBytes] = await Promise.all([lstat(path), lstat(publicationReceipt), readFile(path), readFile(publicationReceipt)])
    if (!fileInfo.isFile() || fileInfo.isSymbolicLink() || !receiptInfo.isFile() || receiptInfo.isSymbolicLink() || sha(bytes) !== row.materialized.digest) return false
    let publication
    try { publication = JSON.parse(publicationBytes) } catch { return false }
    if (publication?.destination !== sourcePath || publication?.destination_digest !== row.materialized.digest || publication?.no_replace !== true || !same(publication?.identity, identity)) return false
    expected.add(path); expected.add(publicationReceipt); content.push({ path, bytes })
  }
  const actual = await filesBelow(canonicalRoot)
  const hash = createHash('sha256')
  for (const row of content.toSorted((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0)) hash.update(relative(canonicalRoot, row.path)).update('\0').update(row.bytes).update('\0')
  return actual.length === expected.size && actual.every(path => expected.has(path)) && hash.digest('hex') === digest
}

const createWorkspace = async ({ outputRoot, repoRoot, identity, lane, receipt, publishWorkspaceReady }) => {
  const firewall = createAnswerKeyFirewall({ exists, lstat, verifyTerminal: async () => { throw new Error('generator cannot open answer keys') } })
  const workspace = await createGeneratorWorkspace({ runGit: git, resolveCommit, cloneDirectoryNoReplace: (source, destination) => cp(source, destination, { recursive: true, errorOnExist: true, force: false }), lstat, walkNoFollow: createNoFollowWalker({ readdir, lstat }), exists, ensureDirectory: path => mkdir(path, { recursive: true }), realpath,
    verifyKnowledgeSnapshot: async value => ({ ...value, immutable: lane.materialization_receipt_path && lane.materialization_receipt_digest
      ? await receiptBoundKnowledge({ canonicalRoot: value.canonicalRoot, sourceRoot: value.sourceRoot, digest: value.digest, lane, identity })
      : await hashDirectory(value.canonicalRoot) === value.digest }), firewall,
  }, { repoPath: repoRoot, qpoCommit: lane.qpo_commit, outputRoot, identity, knowledgeSnapshot: { sourcePath: lane.knowledge_root, frozenInputRoot: lane.knowledge_root, digest: lane.knowledge_digest, provenanceId: lane.knowledge_provenance_id, case_id: identity.case_id, kind: 'generator-knowledge' } })
  const { dispose: _dispose, ...descriptor } = workspace
  const prepared = { ...descriptor, baselinePath: lane.knowledge_root }
  await publishWorkspaceReady({ workspace: prepared })
  return prepared
}

const contained = (root, path) => {
  const child = relative(root, path)
  return child !== '' && !child.startsWith('..') && !child.startsWith('/')
}

const workspaceStateFailure = message => new Error(`CAMPAIGN_RUNTIME: workspace state ${message}`)

const executeQpo = async ({ identity, resume, workspace, qpoRunDir, lane }) => {
  const built = buildQpoCommand({ identity, generatorRoot: workspace.workspacePath, manifestPath: lane.manifest_path, receiptPath: lane.orchestrator_receipt_path, asOf: lane.as_of, resume, noDesign: lane.design_environment?.FQPO_DESIGN_INGESTION === 'skipped' })
  const environment = { ...qpoEnvironment(process.env, { generatorRoot: workspace.workspacePath, qpoRunDir, knowledgeDir: workspace.knowledgePath, identity }), ...lane.design_environment }
  const result = await execFile(built.command, built.args, { cwd: workspace.workspacePath, env: { ...environment, ...built.env } }).catch(error => ({ stdout: error.stdout ?? '', stderr: error.stderr ?? '', exitCode: error.code }))
  const spawn_manifests = String(result.stdout ?? '').split('\n').flatMap(line => /^SPAWN_MANIFEST:\s*(\S+)/.exec(line)?.[1] ?? [])
  if (spawn_manifests.length) return { state: 'paused', reason: 'spawn_manifest', stdout: result.stdout }
  if (result.exitCode) throw qpoExitFailure(result)
  return { state: 'completed', stdout: result.stdout }
}

const terminalDiscovery = async ({ qpoRunDir, identity, repoRoot, lane, inputLockPath, materialization }) => {
  const taskPath = join(qpoRunDir, 'task.json'); const runPath = join(qpoRunDir, 'run.json'); const tracePath = join(qpoRunDir, 'trace.jsonl'); const planPath = join(qpoRunDir, 'qa_plan_final.md')
  const [task, run, traceText] = await Promise.all([readJson(taskPath), readJson(runPath), readFile(tracePath, 'utf8'), readFile(planPath)])
  const traceRows = traceText.trim().split('\n').filter(Boolean).map(JSON.parse)
  const trace = stageNames.map((stage, index) => ({ phase: QPO_PHASE_ROWS[index], status: traceRows.some(row => row.kind === 'stage' && row.stage === stage && row.lifecycle === 'close') ? 'terminal' : 'missing' }))
  const frozen = task.frozen_evidence ?? run.frozen_evidence; const manifest = await readJson(lane.manifest_path); const manifestDigest = await hashFile(lane.manifest_path)
  const frozenBound = manifestMatchesAttempt({ manifest, manifestDigest, lane, identity, task, run, materialization })
  const terminal = task.feature_id === identity.case_id && frozen?.lane === identity.lane && frozen?.trial === identity.trial
    && frozenBound
    && task.overall_status === 'completed' && task.current_phase === 'phase_7_finalization' && Boolean(run.finalized_at) && trace.every(row => row.status === 'terminal')
  const childCalls = traceRows.filter(row => row.kind === 'llm' && row.lifecycle === 'completed').map(row => ({ agentId: row.agent_id, agentName: row.agent_name, outputPath: row.output_path, repoRoot }))
  const hookRow = traceRows.find(row => row.kind === 'step' && row.stage === 'phase7' && row.name === 'wiki_knowledge_injection' && ['ok', 'skipped'].includes(row.status))
  const child_receipt_validation = await validateChildReceipts(childCalls)
  if (!terminal || !hookRow || childCalls.length === 0 || !child_receipt_validation.ok) throw new Error('CAMPAIGN_RUNTIME: QPO task/run/trace, knowledge hook, or child receipts are not terminal')
  const source = async path => ({ path, digest: await hashFile(path), identity })
  return { task, run, trace, childCalls, child_receipt_validation, hook: { phase: 'phase7', status: 'terminal', outcome: hookRow.status }, sources: { task: await source(taskPath), run: await source(runPath), trace: await source(tracePath), plan: await source(planPath), manifest: await source(lane.manifest_path), input_lock: await source(inputLockPath) }, materialization }
}

const archiveChildren = async ({ qpoRunDir, outputRoot, identity, childCalls }) => {
  const source = join(qpoRunDir, 'child-receipts.json'); const value = await Promise.all(childCalls.map(call => readJson(`${call.outputPath}.dispatch-receipt.json`)))
  const bytes = Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
  await writeFile(source, bytes, { flag: 'wx' }).catch(async error => {
    if (error?.code !== 'EEXIST' || !Buffer.from(await readFile(source)).equals(bytes)) throw error
  })
  const destination = join(outputRoot, 'qpo-archives', identity.campaign, identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`, 'child-receipts.json')
  const digest = sha(bytes)
  return { source, destination, bytes, source_digest: digest, destination_digest: digest, created: true, no_replace: true, identity }
}

export const createProductionQpoRuntime = ({ outputRoot, repoRoot, readApprovedInputs, createWorkspaceBoundary = createWorkspace, afterWorkspaceIntentBoundary = async () => {}, afterWorkspaceCreatedBoundary = async () => {}, afterLaneValidatedBoundary = async () => {}, executeQpoBoundary = executeQpo, refreshRunReportBoundary = refreshTrialRunReport, disposeWorkspaceBoundary, materializerBoundary, materializationFs = { readFile, writeFile, mkdir, readdir, lstat, realpath }, materializationPublisherHooks = {}, relaySpawnManifest, allowLegacyFixture = false } = {}) => {
  const syncFile = async path => { const handle = await open(path, 'r'); try { await handle.sync() } finally { await handle.close() } }
  const syncDirectory = async path => { const handle = await open(path, 'r'); try { await handle.sync() } finally { await handle.close() } }
  const publicationDependencies = { fs: { readFile, writeFile, mkdir, link, unlink, syncFile, syncDirectory }, hashBytes: sha, canonicalJson }
  const refreshReport = async args => {
    try {
      await refreshRunReportBoundary(args)
      return { status: 'published', boundary: args.boundary }
    } catch (error) {
      return { status: 'failed', boundary: args.boundary, reason: String(error?.message ?? error) }
    }
  }
  const publisher = createImmutablePublisher(publicationDependencies)
  const materializationPublisher = createImmutablePublisher({ ...publicationDependencies, ...materializationPublisherHooks })
  if (typeof readApprovedInputs !== 'function') throw new Error('CAMPAIGN_RUNTIME: approved input reader is required')
  const resolveTrackedPath = ({ lock, path }) => resolvePortableCorpusPath({ repositoryRoot: repoRoot, lock, path })
  const materializer = materializerBoundary ?? createInputMaterializer({ fs: materializationFs, publisher: materializationPublisher, hashBytes: sha, resolveTrackedPath, allowLegacyFixture })
  const publishBacktestDesignMap = async ({ identity, manifest, materialization, designUrl }) => {
    if (!designUrl) return undefined
    const mapDir = join(rootFor(outputRoot, identity), 'backtest-design-map')
    const destination = join(mapDir, `${identity.case_id}.json`)
    const decidedAt = String(manifest.captured_at ?? manifest.as_of ?? '').trim()
    if (!decidedAt) throw new Error('CAMPAIGN_RUNTIME: frozen design decision timestamp is missing')
    const document = {
      schema_version: 1,
      feature_key: identity.case_id,
      entry: {
        design_ingestion: 'ingest', seed_confluence_url: designUrl,
        decided_by: `frozen-evidence-backtest:${identity.campaign}`, decided_at: decidedAt,
        source_sha256: manifest.families.confluence.files.find(row => row?.target_path === 'context/confluence.json').sha256,
        approved_manifest_digest: materialization.approvedManifestDigest,
        materialization_receipt_digest: materialization.receiptDigest,
      },
    }
    const bytes = Buffer.from(canonicalJson(document))
    await publisher.publish({ destination, receiptPath: `${destination}.receipt`, expectedBytes: bytes, receipt: { destination, destination_digest: sha(bytes), identity, no_replace: true } })
    return mapDir
  }
  const relayRoot = join(outputRoot, 'relay-claims')
  const withClaimLock = async (key, operation) => {
    const lock = createOwnerLock({ fs: { open, readFile, stat: lstat, rename, rm, unlink, link }, path: join(relayRoot, `${key}.lock`), now: () => new Date().toISOString(), hostname: hostname(), pid: process.pid, isLocalProcessAlive })
    const owner = await lock.acquire()
    try { return await operation() } finally { await lock.release(owner.token) }
  }
  const atomicReplace = async (path, bytes, token) => {
    await mkdir(dirname(path), { recursive: true }); const temporary = `${path}.${token}.tmp`
    await writeFile(temporary, bytes, { flag: 'wx' }); await syncFile(temporary); await rename(temporary, path); await syncDirectory(dirname(path))
  }
  const atomicCreate = async (path, bytes, token) => {
    await mkdir(dirname(path), { recursive: true }); const temporary = `${path}.${token}.tmp`
    await writeFile(temporary, bytes, { flag: 'wx' }); await syncFile(temporary)
    try { await link(temporary, path); await syncFile(path); await syncDirectory(dirname(path)); return { created: true } }
    catch (error) { if (error?.code === 'EEXIST') return { created: false }; throw error }
    finally { await unlink(temporary).catch(() => {}) }
  }
  const relayClaims = createRelayClaimStore({ fs: { readFile, writeFile, mkdir }, root: relayRoot, publisher, hashBytes: sha, now: () => new Date().toISOString(), withClaimLock, atomicCreate: (path, bytes) => atomicCreate(path, bytes, randomUUID()), atomicReplace })
  const statePathFor = identity => join(rootFor(outputRoot, identity), 'workspace.json')
  const attemptPaths = identity => ({
    trialRoot: rootFor(outputRoot, identity),
    workspaceRoot: join(outputRoot, 'workspaces', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`),
    qpoRunDir: join(rootFor(outputRoot, identity), 'qpo'),
  })
  const canonicalState = async ({ identity, state }) => {
    if (!same(state?.identity, identity)) throw workspaceStateFailure('identity mismatch')
    const paths = attemptPaths(identity); const output = await realpath(outputRoot)
    const canonical = async (value, root, label) => {
      if (typeof value !== 'string') throw workspaceStateFailure(`${label} is missing`)
      const resolved = await realpath(value).catch(() => { throw workspaceStateFailure(`${label} is missing`) })
      if (resolved !== value) throw workspaceStateFailure(`${label} is aliased`)
      const expectedRoot = await realpath(root)
      if (!contained(output, resolved) || (resolved !== expectedRoot && !contained(expectedRoot, resolved))) throw workspaceStateFailure(`${label} escapes this attempt`)
      return resolved
    }
    const workspacePath = await canonical(state.workspace?.workspacePath, paths.workspaceRoot, 'workspace path')
    const knowledgePath = await canonical(state.workspace?.knowledgePath, workspacePath, 'knowledge path')
    const baselinePath = await canonical(state.workspace?.baselinePath, paths.trialRoot, 'baseline path')
    const qpoRunDir = await canonical(state.qpo_run_id, paths.trialRoot, 'QPO run identity')
    if (workspacePath !== await realpath(paths.workspaceRoot) || knowledgePath !== await realpath(join(paths.workspaceRoot, 'knowledge')) || baselinePath !== await realpath(join(paths.trialRoot, 'approved-inputs', 'knowledge'))) throw workspaceStateFailure('paths do not match the exact prepared attempt')
    if (qpoRunDir !== await realpath(paths.qpoRunDir)) throw workspaceStateFailure('QPO run identity mismatches attempt')
    return Object.freeze({ identity: Object.freeze({ ...identity }), workspace: Object.freeze({ ...state.workspace, workspacePath, knowledgePath, baselinePath }), qpoRunDir })
  }
  const canonicalCreatedWorkspace = async ({ identity, workspace }) => {
    const paths = attemptPaths(identity); const output = await realpath(outputRoot)
    const canonical = async (value, root, label) => {
      if (typeof value !== 'string') throw workspaceStateFailure(`${label} is missing`)
      const resolved = await realpath(value).catch(() => { throw workspaceStateFailure(`${label} is missing`) })
      const expectedRoot = await realpath(root)
      if (!contained(output, resolved) || (resolved !== expectedRoot && !contained(expectedRoot, resolved))) throw workspaceStateFailure(`${label} escapes this attempt`)
      return resolved
    }
    const workspacePath = await canonical(workspace?.workspacePath, paths.workspaceRoot, 'workspace path')
    const knowledgePath = await canonical(workspace?.knowledgePath, workspacePath, 'knowledge path')
    const baselinePath = await canonical(workspace?.baselinePath, paths.trialRoot, 'baseline path')
    if (workspacePath !== await realpath(paths.workspaceRoot) || knowledgePath !== await realpath(join(paths.workspaceRoot, 'knowledge')) || baselinePath !== await realpath(join(paths.trialRoot, 'approved-inputs', 'knowledge'))) throw workspaceStateFailure('paths do not match the exact prepared attempt')
    return Object.freeze({ ...workspace, workspacePath, knowledgePath, baselinePath })
  }
  const resolveQpoRunId = async ({ identity }) => {
    const paths = attemptPaths(identity); const output = await realpath(outputRoot)
    const expected = join(output, 'trials', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`, 'qpo')
    const info = await lstat(paths.qpoRunDir).catch(() => null)
    const qpoRunId = await realpath(paths.qpoRunDir).catch(() => null)
    if (!info?.isDirectory() || info.isSymbolicLink() || qpoRunId !== expected || !contained(output, qpoRunId)) throw workspaceStateFailure('QPO run identity is missing, aliased, or foreign')
    const statePath = statePathFor(identity); const stateInfo = await lstat(statePath).catch(() => null)
    if (stateInfo) {
      if (!stateInfo.isFile() || stateInfo.isSymbolicLink()) throw workspaceStateFailure('QPO workspace state is aliased or invalid')
      const state = await readJson(statePath)
      const canonical = await canonicalState({ identity, state })
      if (canonical.qpoRunDir !== qpoRunId) throw workspaceStateFailure('QPO workspace state mismatches attempt')
    }
    return qpoRunId
  }
  const persistWorkspaceState = async ({ identity, workspace, qpoRunDir }) => {
    const statePath = statePathFor(identity); const state = { identity, workspace, qpo_run_id: qpoRunDir }; const bytes = Buffer.from(canonicalJson(state)); const temporary = `${statePath}.${randomUUID()}.tmp`
    await writeFile(temporary, bytes, { flag: 'wx' }); await syncFile(temporary)
    try {
      await link(temporary, statePath); await syncFile(statePath); await syncDirectory(dirname(statePath))
      return canonicalState({ identity, state })
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      return canonicalState({ identity, state: await readJson(statePath) })
    } finally { await unlink(temporary).catch(() => {}) }
  }
  const isCreatingIntent = ({ intent, identity, qpoRunDir }) => {
    const keys = Object.keys(intent ?? {}).toSorted()
    return keys.length === 3 && keys.every((key, index) => key === ['identity', 'qpo_run_id', 'state'][index])
      && same(intent.identity, identity) && intent.qpo_run_id === qpoRunDir && intent.state === 'creating'
  }
  const registeredWorktree = async ({ root, workspacePath }) => {
    const listing = await git(['-C', root, 'worktree', 'list', '--porcelain'])
    const stanza = listing.stdout.split('\n\n').map(block => block.split('\n').filter(Boolean))
      .find(lines => lines[0] === `worktree ${workspacePath}`)
    return Boolean(stanza?.includes('detached')) && !stanza.some(line => line.startsWith('branch ') || line === 'locked' || line.startsWith('locked ') || line === 'prunable' || line.startsWith('prunable '))
  }
  const recoverCreatingWorkspace = async ({ identity, intent, paths }) => {
    const canonicalOutput = await realpath(outputRoot)
    const workspacePath = await realpath(paths.workspaceRoot).catch(() => null)
    const qpoRunDir = await realpath(paths.qpoRunDir).catch(() => null)
    const expectedWorkspace = join(canonicalOutput, 'workspaces', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)
    const expectedQpoRun = join(canonicalOutput, 'trials', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`, 'qpo')
    const [workspaceInfo, eventsInfo, qpoInfo] = await Promise.all([
      lstat(paths.workspaceRoot).catch(() => null),
      lstat(join(outputRoot, 'events.jsonl')).catch(() => null),
      lstat(paths.qpoRunDir).catch(() => null),
    ])
    if (!isCreatingIntent({ intent, identity, qpoRunDir }) || workspacePath !== expectedWorkspace || qpoRunDir !== expectedQpoRun
      || !workspaceInfo?.isDirectory() || workspaceInfo.isSymbolicLink() || !eventsInfo?.isFile() || eventsInfo.isSymbolicLink()
      || !qpoInfo?.isDirectory() || qpoInfo.isSymbolicLink()) return false
    const [events, qpoEntries, topLevel] = await Promise.all([
      readFile(join(outputRoot, 'events.jsonl'), 'utf8'), readdir(paths.qpoRunDir), git(['-C', repoRoot, 'rev-parse', '--show-toplevel']).then(result => realpath(result.stdout.trim())).catch(() => null),
    ])
    if (events.trim() || qpoEntries.length || topLevel !== await realpath(repoRoot) || !await registeredWorktree({ root: repoRoot, workspacePath })) return false
    await git(['-C', repoRoot, 'worktree', 'remove', '--force', workspacePath])
    return true
  }
  const prepareQpoAttempt = async ({ identity, parentReceiptPath, requireExisting = false }) => {
    const inputLockPath = join(outputRoot, 'inputs.lock.json'); const approved = await readApprovedInputs({ lockPath: inputLockPath, receiptPath: `${inputLockPath}.receipt.json`, identity })
    // The legacy receipt fallback is reachable only through injected unit-test
    // readers. Production readers reject that retired lane-lock field.
    const validated = await validateLane(approved.lane, identity, parentReceiptPath ?? approved.lane.orchestrator_receipt_path)
    await afterLaneValidatedBoundary({ identity, receiptDigest: validated.receiptDigest })
    const materialization = await materializer.materialize({ approvedInputs: approved, identity, attemptRoot: rootFor(outputRoot, identity), validatedOrchestratorReceipt: { path: validated.receiptPath, bytes: validated.receiptBytes, digest: validated.receiptDigest } })
    const materializedReceiptBytes = await readFile(materialization.orchestratorReceiptPath)
    if (!materializedReceiptBytes.equals(validated.receiptBytes)) throw new Error('CAMPAIGN_RUNTIME: materialized orchestrator receipt differs from validated bytes')
    const receipt = JSON.parse(materializedReceiptBytes); const receiptPath = materialization.orchestratorReceiptPath
    const approvedLane = validated.lane
    if (await hashFile(materialization.manifestPath) !== materialization.manifestDigest) throw new Error('CAMPAIGN_RUNTIME: materialized manifest differs from its receipt-bound digest')
    const materializedManifest = await readJson(materialization.manifestPath)
    const designUrl = await resolveFrozenDesignUrl({ manifest: materializedManifest, snapshotRoot: materialization.snapshotRoot })
    const designMapDir = await publishBacktestDesignMap({ identity, manifest: materializedManifest, materialization, designUrl })
    const design_environment = frozenDesignEnvironment({ approvedLane, materializedManifest, designEvidence: approvedLane.design_evidence, designMapDir, inputLockDigest: approved.lockDigest, materializationReceiptDigest: materialization.receiptDigest })
    const lane = { ...approvedLane, manifest_path: materialization.manifestPath, materialization_receipt_path: materialization.receiptPath, materialization_receipt_digest: materialization.receiptDigest, design_environment, ...(materialization.orchestratorReceiptPath ? { orchestrator_receipt_path: materialization.orchestratorReceiptPath } : {}), ...(materialization.knowledgeRoot ? { knowledge_root: materialization.knowledgeRoot } : {}) }
    const { trialRoot, qpoRunDir } = attemptPaths(identity); await mkdir(trialRoot, { recursive: true }); await mkdir(qpoRunDir, { recursive: true })
    const statePath = statePathFor(identity); const intentPath = `${statePath}.intent.json`
    const existing = await readJson(statePath).catch(error => error?.code === 'ENOENT' ? null : Promise.reject(error))
    if (!existing && requireExisting) throw workspaceStateFailure('is absent for resume')
    const intent = await readJson(intentPath).catch(error => error?.code === 'ENOENT' ? null : Promise.reject(error))
    if (intent && (!same(intent.identity, identity) || intent.qpo_run_id !== await realpath(qpoRunDir) || !['creating', 'created'].includes(intent.state))) throw workspaceStateFailure('intent identity mismatch')
    const paths = attemptPaths(identity)
    if (!existing && (!intent || intent.state === 'creating') && await exists(paths.workspaceRoot)) {
      if (!intent) throw workspaceStateFailure('unproven workspace orphan')
      if (!await recoverCreatingWorkspace({ identity, intent, paths })) throw workspaceStateFailure('partial workspace creation')
    }
    if (!existing && !intent) {
      const intentBytes = Buffer.from(canonicalJson({ identity, qpo_run_id: await realpath(qpoRunDir), state: 'creating' }))
      await writeFile(intentPath, intentBytes, { flag: 'wx' }); await syncFile(intentPath); await syncDirectory(dirname(intentPath))
      await afterWorkspaceIntentBoundary({ identity, qpoRunDir: await realpath(qpoRunDir) })
    }
    const orphan = async () => canonicalCreatedWorkspace({ identity, workspace: { workspacePath: await realpath(attemptPaths(identity).workspaceRoot), knowledgePath: await realpath(join(attemptPaths(identity).workspaceRoot, 'knowledge')), baselinePath: await realpath(join(trialRoot, 'approved-inputs', 'knowledge')) } })
    const created = async () => {
      let ready = false
      const publishWorkspaceReady = async ({ workspace }) => {
        if (ready) throw workspaceStateFailure('readiness was published more than once')
        await canonicalCreatedWorkspace({ identity, workspace })
        await atomicReplace(intentPath, Buffer.from(canonicalJson({ identity, qpo_run_id: await realpath(qpoRunDir), state: 'created' })), randomUUID())
        ready = true
      }
      const workspace = await canonicalCreatedWorkspace({ identity, workspace: await createWorkspaceBoundary({ outputRoot, repoRoot, identity, lane, receipt, publishWorkspaceReady }) })
      if (!ready) throw workspaceStateFailure('boundary returned without durable readiness')
      await afterWorkspaceCreatedBoundary({ identity, workspace, qpoRunDir: await realpath(qpoRunDir) })
      return workspace
    }
    const prepared = existing
      ? await canonicalState({ identity, state: existing })
      : await persistWorkspaceState({ identity, workspace: intent?.state === 'created' ? await orphan() : await created(), qpoRunDir: await realpath(qpoRunDir) })
    return Object.freeze({ ...prepared, lane, receipt, receiptPath, inputLockPath, materialization })
  }
  const runQpo = async ({ identity, resumeIdentity, parentReceiptPath }) => {
    const prepared = await prepareQpoAttempt({ identity, parentReceiptPath, requireExisting: Boolean(resumeIdentity) })
    const { workspace, qpoRunDir, lane, receipt, inputLockPath, materialization } = prepared
    let raw
    try {
      raw = await executeQpoBoundary({ identity, resume: Boolean(resumeIdentity), workspace, qpoRunDir, lane })
    } catch (error) {
      const reportRefresh = await refreshReport({ qpoRunDir, identity, boundary: 'failed' })
      throw attachReportDiagnostic(error, reportRefresh)
    }
    const shared = { qpo_run_dir: qpoRunDir, workspace, receipt, receipt_path: materialization.orchestratorReceiptPath ?? lane.orchestrator_receipt_path, lane, input_lock_path: inputLockPath, materialization }
    if (!/SPAWN_MANIFEST:\s*\S+/.test(String(raw.stdout ?? ''))) {
      const result = { ...raw, relay_claims: [], ...shared }
      const reportRefresh = await refreshReport({ qpoRunDir, identity, boundary: reportBoundaryOf(result.state) })
      return { ...result, report_refresh: reportRefresh }
    }
    const invocation = createQpoInvocation({
      runQpo: async () => raw,
      realpath,
      resolveManifest: async path => ({ ...await readJson(path), path, manifest_digest: await hashFile(path) }),
      readPendingManifestRegistry: async ({ identity: registryIdentity }) => {
        const rows = await readFile(join(qpoRunDir, 'trace.jsonl'), 'utf8').then(text => text.split('\n').filter(Boolean).map(JSON.parse))
        const pending = rows.filter(row => row?.kind === 'llm' && row?.lifecycle === 'dispatched' && typeof row?.manifest_path === 'string' && /^[0-9a-f]{64}$/.test(row?.manifest_digest ?? ''))
        return (await Promise.all(pending.map(async row => {
          try { return { path: await realpath(row.manifest_path), identity: registryIdentity, status: 'pending', manifest_digest: row.manifest_digest } } catch { return null }
        }))).filter(Boolean)
      },
      relaySpawnManifest,
      relayClaimStore: relayClaims,
      readCompletionReceipt: async claim => {
        try { const path = await realpath(claim.completion_receipt_path); return path === claim.completion_receipt_path ? await readJson(path) : null } catch { return null }
      },
      readAdjudicationReceipt: async claim => {
        try { const path = await realpath(claim.adjudication_receipt_path); return path === claim.adjudication_receipt_path ? await readJson(path) : null } catch { return null }
      },
      requireDurableRelay: true,
    })
    const relayed = await invocation.invoke({ identity, resumeIdentity, generatorRoot: workspace.workspacePath, qpoRunDir, knowledgeDir: workspace.knowledgePath, environment: process.env })
    const halted = relayed.relay_claims.find(claim => claim.state === 'halted')
    const result = { ...raw, ...(halted ? { state: 'halted', reason: 'confirmed_not_dispatched', claim_digest: halted.claim_digest } : {}), relay_claims: relayed.relay_claims, ...shared }
    const reportRefresh = await refreshReport({ qpoRunDir, identity, boundary: reportBoundaryOf(result.state) })
    return { ...result, report_refresh: reportRefresh }
  }
  const bindingPath = identity => join(rootFor(outputRoot, identity), 'qpo-binding.json')
  const publication = (destination, bytes, identity) => ({ destination, receiptPath: `${destination}.receipt.json`, expectedBytes: bytes, receipt: { destination, destination_digest: sha(bytes), identity, no_replace: true } })
  const deriveBinding = async ({ identity, qpo }) => {
    const discovery = await terminalDiscovery({ qpoRunDir: qpo.qpo_run_dir, identity, repoRoot, lane: qpo.lane, inputLockPath: qpo.input_lock_path, materialization: qpo.materialization }); const child = await archiveChildren({ qpoRunDir: qpo.qpo_run_dir, outputRoot, identity, childCalls: discovery.childCalls })
    const destination = join(outputRoot, 'knowledge-diffs', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}.patch`)
    const bytes = await knowledgeDiff({ beforeRoot: qpo.workspace.baselinePath, afterRoot: qpo.workspace.knowledgePath })
    const diffPublication = publication(destination, bytes, identity); const digest = sha(bytes)
    const diff = { destination, source_digest: digest, destination_digest: digest, created: true, no_replace: true, identity }
    const sources = { ...discovery.sources, receipt: { identity, path: qpo.receipt_path, digest: qpo.receipt_path ? await hashFile(qpo.receipt_path) : null } }
    const materializationProof = { approved_manifest_digest: qpo.materialization.approvedManifestDigest, manifest: { identity, path: qpo.materialization.manifestPath, digest: qpo.materialization.manifestDigest }, receipt: { identity, path: qpo.materialization.receiptPath, digest: qpo.materialization.receiptDigest }, snapshot_root: qpo.materialization.snapshotRoot }
    const raw = { complete: true, identity, trace: discovery.trace, hook: discovery.hook, child_receipt_validation: discovery.child_receipt_validation, sources, materialization: materializationProof }
    const discoveryPublication = publication(join(qpo.qpo_run_dir, 'discovery.json'), Buffer.from(canonicalJson(raw)), identity)
    const issuedPublication = publication(join(qpo.qpo_run_dir, 'issued-receipt.json'), Buffer.from(canonicalJson({ receipt: qpo.receipt, measured_plan_generated: true })), identity)
    const childPublication = publication(child.destination, child.bytes, identity)
    const binding = { ok: true, identity, hook: discovery.hook, sources, materialization: materializationProof, publications: { discovery: { path: discoveryPublication.destination, digest: sha(discoveryPublication.expectedBytes), receipt_path: discoveryPublication.receiptPath }, issued_receipt: { path: issuedPublication.destination, digest: sha(issuedPublication.expectedBytes), receipt_path: issuedPublication.receiptPath } }, child_receipt_validation: discovery.child_receipt_validation, archives: { child_receipts: { ...child, receipt_path: childPublication.receiptPath }, knowledge_diff: { ...diff, receipt_path: diffPublication.receiptPath } } }
    const bindingBytes = Buffer.from(canonicalJson(binding))
    return { bytes: bindingBytes, receipt: { destination: bindingPath(identity), destination_digest: sha(bindingBytes), identity, no_replace: true }, publications: [childPublication, diffPublication, discoveryPublication, issuedPublication], result: { ...binding, issued_receipt: { path: bindingPath(identity), digest: sha(bindingBytes), issued: true } } }
  }
  const verifyDurableBinding = createDurableBindingVerifier({ readJson, hashFile, phaseRows: QPO_PHASE_ROWS })
  const verifyTrial = async ({ identity }) => {
    try { const path = bindingPath(identity); return await verifyDurableBinding({ identity, bindingDigest: await hashFile(path), path }) } catch { return { ok: false } }
  }
  const binding = createProductionQpoBinding({
    bindingPath,
    readBinding: async path => ({ ...await readJson(path), binding_digest: await hashFile(path) }),
    deriveBinding,
    publish: publisher.publish,
    verifyPublishedBinding: verifyDurableBinding,
    workspacePresent: async identity => exists(join(outputRoot, 'workspaces', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)),
    disposeWorkspace: disposeWorkspaceBoundary ?? (async ({ identity }) => git(['-C', repoRoot, 'worktree', 'remove', '--force', join(outputRoot, 'workspaces', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)])),
    verifyArchiveReceipt: async ({ identity, bindingDigest }) => {
      return (await verifyDurableBinding({ identity, bindingDigest, path: bindingPath(identity) })).ok
    },
    canAdoptExisting: async path => readFile(`${path}.receipt.json`).then(() => false, error => error?.code === 'ENOENT'),
  })
  return Object.freeze({ prepareQpoAttempt, resolveQpoRunId, runQpo, resumeQpo: runQpo, bindQpo: binding.prepareBinding, prepareBinding: binding.prepareBinding, verifyBinding: binding.verifyBinding, disposeBoundWorkspace: binding.disposeBoundWorkspace, verifyTrial })
}
