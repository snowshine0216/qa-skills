import { access, mkdtemp, mkdir, readFile as readBytes, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createProductionRuntime as createProductionRuntimeBoundary } from '../../lib/campaign/productionRuntime.mjs'
import { readCampaignConfig } from '../../lib/campaign/campaignConfig.mjs'
import { readFile } from 'node:fs/promises'
import { command, config, fixtureDir, invoke, repoRoot } from './campaignCliProcessSupport.mjs'
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { executeCampaignCaptureWorker } from '../../../../scripts/lib/frozenEvidence/campaignCaptureWorker.mjs'

const captureBoundaries = ['jira', 'github', 'confluence', 'figma', 'research']
const createProductionRuntime = args => createProductionRuntimeBoundary({ ...args, allowLegacyFixtureForTests: true })
const childPath = join(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign/productionRecoveryChild.mjs')
const spawnChild = ({ scenario, phase, outputRoot, controlRoot, operatorDecisionReceipt }) => {
  const child = spawn(process.execPath, [childPath, scenario, phase, outputRoot, controlRoot, repoRoot, ...(operatorDecisionReceipt ? [operatorDecisionReceipt] : [])], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], timeout: NODE_TIMEOUT_MS, killSignal: 'SIGKILL' })
  let stdout = ''; let stderr = ''
  child.stdout.on('data', bytes => { stdout += bytes }); child.stderr.on('data', bytes => { stderr += bytes })
  const exit = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal, stdout, stderr })))
  return { child, exit }
}
const eventually = async (operation, message) => {
  const deadline = Date.now() + NODE_TIMEOUT_MS
  while (Date.now() < deadline) {
    try { return await operation() } catch { await new Promise(resolve => setTimeout(resolve, 20)) }
  }
  throw new Error(`A8 timeout waiting for ${message}`)
}
const marker = path => eventually(async () => { await access(path); return path }, path)
const markerOrChildExit = async ({ child, scenario, path }) => {
  const exited = child.exit.then(result => { throw new Error(`A8 child exited before ${path}; scenario=${scenario}; code=${result.code}; signal=${result.signal}; stdout=${result.stdout}; stderr=${result.stderr}`) })
  try { return await Promise.race([marker(path), exited]) } catch (error) {
    if (child.child.exitCode === null) child.child.kill('SIGKILL')
    await child.exit.catch(() => {})
    throw error
  }
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonical = value => `${JSON.stringify(value, null, 2)}\n`
const directoryDigest = async root => {
  const hash = createHash('sha256')
  for (const name of (await readdir(root)).toSorted()) hash.update(name).update('\0').update(await readBytes(join(root, name))).update('\0')
  return hash.digest('hex')
}
const upgradeFixtureLockToProduction = async ({ outputRoot, repositoryRoot = repoRoot, knowledgeFiles = { 'knowledge.md': '# controlled frozen knowledge\n' } }) => {
  const lockPath = join(outputRoot, 'inputs.lock.json'); const fixtureLock = JSON.parse(await readBytes(lockPath, 'utf8'))
  const fixtureCampaign = await campaign()
  const qpoCommit = execFileSync('git', ['-C', repositoryRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
  const sourceRoot = join(fixtureLock.frozen_root, 'controlled-production-inputs'); const manifestPath = join(sourceRoot, 'manifest.json'); const knowledgeRoot = join(sourceRoot, 'knowledge'); const receiptPath = join(sourceRoot, 'orchestrator-receipt.json')
  await mkdir(knowledgeRoot, { recursive: true }); await Promise.all(Object.entries(knowledgeFiles).map(([name, bytes]) => writeFile(join(knowledgeRoot, name), bytes)))
  const familyViews = await Promise.all(Object.entries(fixtureLock.families).map(async ([name, family]) => {
    const normalized = name === 'confluence' && family?.status === 'not_applicable'
      ? { ...family, reason: 'The configured policy excludes design evidence.' }
      : family
    if (normalized?.status !== 'frozen') return [name, { lock: normalized, manifest: normalized }]
    const rows = await Promise.all(normalized.files.map(async file => {
      const sourceBytes = await readBytes(file.path)
      const bytes = name === 'confluence'
        ? Buffer.from(canonical({ ...JSON.parse(sourceBytes), provider: { source_url: fixtureCampaign.designSources[fixtureLock.case_id].se_url } }))
        : sourceBytes
      const relativePath = join(name, basename(file.path)); const copiedPath = join(sourceRoot, relativePath)
      await mkdir(join(sourceRoot, name), { recursive: true }); await writeFile(copiedPath, bytes)
      return { path: copiedPath, source_path: relativePath, ...(name === 'confluence' ? { target_path: 'context/confluence.json' } : {}), sha256: sha(bytes), byte_size: bytes.length }
    }))
    return [name, { lock: { ...normalized, files: rows.map(({ source_path: _source, ...row }) => row) }, manifest: { ...normalized, files: rows.map(({ path: _path, ...row }) => row) } }]
  }))
  const families = Object.fromEntries(familyViews.map(([name, view]) => [name, view.manifest]))
  const manifest = { manifest_path: manifestPath, feature_id: 'BCVE-6124', lane: 'unified', trial: 1, as_of: fixtureLock.as_of ?? '2026-08-01T00:00:00.000Z', qpo_commit: qpoCommit, source_root: sourceRoot, families }
  const manifestBytes = Buffer.from(canonical(manifest)); await writeFile(manifestPath, manifestBytes)
  const manifest_ledger = await Promise.all([1, 2, 3].map(async trial => {
    const path = join(sourceRoot, `manifest-trial-${trial}.json`); const value = { ...manifest, manifest_path: path, trial }; const bytes = Buffer.from(canonical(value)); await writeFile(path, bytes)
    return { trial, manifest_path: path, manifest_digest: sha(bytes) }
  }))
  await writeFile(receiptPath, canonical({ schema_version: 1, runtime: 'codex', model: 'gpt-5.6-sol', reasoning_effort: 'high', model_source: 'parent_attested_runtime', campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1, qpo_commit: qpoCommit, session_started_at: '2026-08-01T00:00:00.000Z' }))
  const lock = { ...fixtureLock, qpo_commit: qpoCommit, families: Object.fromEntries(familyViews.map(([name, view]) => [name, view.lock])), manifest_ledger, knowledge_root: knowledgeRoot, knowledge_digest: await directoryDigest(knowledgeRoot), knowledge_provenance_id: 'controlled-knowledge-1' }
  const bytes = Buffer.from(canonical(lock)); await writeFile(lockPath, bytes)
  await writeFile(`${lockPath}.receipt.json`, canonical({ schema_version: 1, issuer: 'plan-quality-node-lock', campaign: 'golden-backtest-v1', path: lockPath, digest: sha(bytes), status: 'issued', no_replace: true }))
  return { parentReceiptPath: receiptPath }
}
const campaign = () => readCampaignConfig({ readFile }, join(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json'), join(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/cases.json'))
const counter = name => {
  let calls = 0
  return { liveBoundaries: { [name]: async () => { calls += 1; throw new Error(`LIVE_BOUNDARY_CALLED:${name}`) } }, calls: () => calls }
}
const fixturePrepare = outputRoot => expect(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: outputRoot }, ['prepare', '--campaign', config.id]).status).toBe(0)
const makeWorkspaceRepo = async root => {
  const path = join(root, 'generator-repo')
  await mkdir(path, { recursive: true })
  execFileSync('git', ['init', path], { timeout: SMALL_BINARY_TIMEOUT_MS })
  execFileSync('git', ['-C', path, 'config', 'user.email', 'test@example.com'], { timeout: SMALL_BINARY_TIMEOUT_MS })
  execFileSync('git', ['-C', path, 'config', 'user.name', 'Test'], { timeout: SMALL_BINARY_TIMEOUT_MS })
  execFileSync('git', ['-C', path, 'commit', '--allow-empty', '-m', 'fixture'], { timeout: SMALL_BINARY_TIMEOUT_MS })
  return path
}

describe('production A8 no-live and controlled SIGKILL recovery gate', () => {
  it('emits only relay state, then advances exactly one family after a real worker output and parent receipt', async () => {
    const root = await mkdtemp(join(tmpdir(), 'production-relay-')); const outputRoot = join(root, 'output')
    const localConfig = { id: 'fixture-campaign', cases: ['BCVE-6124'], lanes: ['unified'], answerSets: { cases_manifest: '/fixtures/cases.json', golden_root: fixtureDir }, laneContracts: { unified: { trials_required: 1 } }, designSources: {}, captureContracts: { 'BCVE-6124': { as_of: '2026-08-10T00:00:00.000Z' } }, laneTrialCount: () => 1, laneMaxTrialCount: () => 1 }
    const counters = Object.fromEntries(captureBoundaries.map(name => [name, 0]))
    const liveBoundaries = Object.fromEntries(captureBoundaries.map(name => [name, async () => { counters[name] += 1 }]))
    try {
      const runtime = await createProductionRuntime({ config: localConfig, parsed: { command: 'prepare', campaign: localConfig.id }, outputRoot, repoRoot, liveBoundaries, pinPreparationCommitBoundary: async () => 'a'.repeat(40) })
      await expect(runtime.execute([])).resolves.toMatchObject({ status: 'PREPARATION_PENDING' })
      const manifestPath = join(outputRoot, 'preparation', 'capture-manifest.json'); const manifest = JSON.parse(await readBytes(manifestPath, 'utf8')); const request = manifest.requests[0]; const args = request.dispatch.args
      expect(request.family).toBe('jira_catalog'); expect(counters).toEqual(Object.fromEntries(captureBoundaries.map(name => [name, 0])))
      await mkdir(dirname(args.provider_response_path), { recursive: true })
      await writeFile(join(outputRoot, 'preparation', 'qpo-commit.json'), canonical({ schema_version: 1, qpo_commit: 'a'.repeat(40), no_replace: true }))
      await writeFile(args.provider_response_path, canonical({ schema_version: 1, status: 'complete', coordinates: { case_id: request.case_id, lane: request.lane, family: request.family }, payload: { tree: { root_key: 'BCVE-6124', edges: [] }, issues: [{ key: 'BCVE-6124', fields: { description: null, created: '2026-08-01T00:00:00.000Z', issuetype: { name: 'Feature' } }, description_complete: true, comments_complete: true, comments: [], comment_pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] } }], pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] }, source_partition: { as_of: args.source_contract.as_of, status: 'ok', rows: [{ key: 'BCVE-6124', type: 'Feature', created: '2026-08-01T00:00:00.000Z', excluded: false, reason: null, note: 'feature under test — never excluded' }], included_keys: ['BCVE-6124'], excluded_keys: [], unresolved_keys: [] }, truncated: false } }))
      const trustedPreparation = JSON.parse(await readBytes(join(outputRoot, 'preparation', 'capture-contract.json'), 'utf8'))
      await executeCampaignCaptureWorker({ outputRoot, caseId: request.case_id, lane: request.lane, family: request.family, manifestPath, providerResponsePath: args.provider_response_path, trustedPreparationFor: async () => trustedPreparation })
      const bytes = await readBytes(args.output_file)
      await writeFile(args.dispatch_receipt_path, canonical({ schema_version: 1, runtime: 'codex', agent_id: args.label, agent_type: request.dispatch.agentName, model: 'gpt-5.6-terra', model_source: 'parent_attested_runtime', profile_digest: '', dispatched_at: '2026-08-10T00:00:00.000Z', output_path: args.output_file }))
      await writeFile(args.output_attestation_path, canonical({ schema_version: 1, issuer: 'plan-quality-codex-parent', status: 'completed', no_replace: true, output_path: args.output_file, output_digest: sha(bytes) }))
      await expect(runtime.execute([])).resolves.toMatchObject({ status: 'PREPARATION_PENDING' })
      const next = JSON.parse(await readBytes(manifestPath, 'utf8')).requests[0]
      expect(next.family).toBe('github_eligible_capture')
      await expect(access(join(outputRoot, 'trials'))).rejects.toMatchObject({ code: 'ENOENT' })
      await expect(access(join(outputRoot, 'frozen-inputs', 'BCVE-6124', 'unified', 'lane-lock.json'))).rejects.toMatchObject({ code: 'ENOENT' })
    } finally { await rm(root, { recursive: true, force: true }) }
  })
  it.each(captureBoundaries)('keeps %s uncalled when production prepare validates controlled approved inputs', async boundary => {
    const root = await realpath(await mkdtemp(join(tmpdir(), `production-a8-${boundary}-`))); const outputRoot = join(root, 'output')
    try {
      fixturePrepare(outputRoot); await upgradeFixtureLockToProduction({ outputRoot })
      const boundaryCounter = counter(boundary)
      const runtime = await createProductionRuntime({ config: await campaign(), parsed: { command: 'prepare', campaign: config.id }, outputRoot, repoRoot, ...boundaryCounter })
      await expect(runtime.execute([])).resolves.toMatchObject({ status: 'INPUTS_PREPARED' })
      expect(boundaryCounter.calls()).toBe(0)
    } finally { await rm(root, { recursive: true, force: true }) }
  }, 45_000)

  it('runs QPO from materialized approved knowledge at the production campaign output coordinate', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'production-workspace-coordinate-')))
    const outputRoot = join(root, 'output', 'plan-quality', 'golden-backtest-v1')
    const workspaceRepo = await makeWorkspaceRepo(root)
    let qpoCalls = 0
    try {
      fixturePrepare(outputRoot); const { parentReceiptPath } = await upgradeFixtureLockToProduction({ outputRoot, repositoryRoot: workspaceRepo })
      const runtime = await createProductionRuntime({ config: await campaign(), parsed: { command: 'run', campaign: config.id, identity: { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }, parentReceiptPath }, outputRoot, repoRoot: workspaceRepo,
        liveBoundaries: { qpo: async () => { qpoCalls += 1; return { state: 'paused', reason: 'test boundary' } } } })
      await expect(runtime.execute([])).resolves.toMatchObject({ status: 'QPO_PAUSED' })
      expect(qpoCalls).toBe(1)
      await expect(access(join(outputRoot, 'workspaces', 'BCVE-6124', 'unified', 'trial-1', 'attempt-1', 'knowledge', 'knowledge.md'))).resolves.toBeUndefined()
    } finally { await rm(root, { recursive: true, force: true }) }
  }, 45_000)

  it('blocks an unlisted file added beside receipt-bound materialized knowledge before QPO', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'production-workspace-unlisted-')))
    const outputRoot = join(root, 'output', 'plan-quality', 'golden-backtest-v1')
    const workspaceRepo = await makeWorkspaceRepo(root)
    let qpoCalls = 0
    try {
      fixturePrepare(outputRoot); const { parentReceiptPath } = await upgradeFixtureLockToProduction({ outputRoot, repositoryRoot: workspaceRepo })
      const runtime = await createProductionRuntime({ config: await campaign(), parsed: { command: 'run', campaign: config.id, identity: { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }, parentReceiptPath }, outputRoot, repoRoot: workspaceRepo,
        liveBoundaries: { qpo: async () => { qpoCalls += 1; return { state: 'paused' } } }, qpoRuntimeDependencies: { materializationPublisherHooks: { afterReceipt: async ({ destination }) => {
          if (destination.endsWith('/knowledge/knowledge.md')) await writeFile(join(dirname(destination), 'forged.md'), 'forged')
        } } } })
      await expect(runtime.execute([])).rejects.toThrow(/provenance|digest/i)
      expect(qpoCalls).toBe(0)
    } finally { await rm(root, { recursive: true, force: true }) }
  }, 45_000)

  it('uses canonical code-unit ordering for receipt-bound knowledge digest verification', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'production-workspace-ordering-')))
    const outputRoot = join(root, 'output', 'plan-quality', 'golden-backtest-v1')
    const workspaceRepo = await makeWorkspaceRepo(root)
    let qpoCalls = 0
    try {
      fixturePrepare(outputRoot); const { parentReceiptPath } = await upgradeFixtureLockToProduction({ outputRoot, repositoryRoot: workspaceRepo, knowledgeFiles: { 'Z.md': 'upper\n', 'a.md': 'lower\n' } })
      const runtime = await createProductionRuntime({ config: await campaign(), parsed: { command: 'run', campaign: config.id, identity: { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }, parentReceiptPath }, outputRoot, repoRoot: workspaceRepo,
        liveBoundaries: { qpo: async () => { qpoCalls += 1; return { state: 'paused' } } } })
      await expect(runtime.execute([])).resolves.toMatchObject({ status: 'QPO_PAUSED' })
      expect(qpoCalls).toBe(1)
    } finally { await rm(root, { recursive: true, force: true }) }
  }, 45_000)

  it('keeps QPO uncalled when production resume completes an already-bound attempt', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'production-a8-qpo-'))); const outputRoot = join(root, 'output'); const controlRoot = join(root, 'control'); let first
    try {
      fixturePrepare(outputRoot); await upgradeFixtureLockToProduction({ outputRoot })
      first = spawnChild({ scenario: 'after-bound-disposal', phase: 'first', outputRoot, controlRoot })
      await markerOrChildExit({ child: first, scenario: 'after-bound-disposal', path: join(controlRoot, 'after-bound-disposal.dispose-entered') })
      const bound = await eventually(async () => {
        const events = (await readBytes(join(outputRoot, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse); const value = events.find(event => event.type === 'qpo_bound')
        if (!value) throw new Error('not bound')
        return value
      }, 'durable qpo_bound')
      first.child.kill('SIGKILL'); await expect(first.exit).resolves.toMatchObject({ code: null, signal: 'SIGKILL' })
      const boundaryCounter = counter('qpo')
      const runtime = await createProductionRuntime({ config: await campaign(), parsed: { command: 'resume', campaign: config.id, identity: { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 } }, outputRoot, repoRoot, ...boundaryCounter,
        qpoRuntimeDependencies: { disposeWorkspaceBoundary: async ({ identity }) => rm(join(outputRoot, 'workspaces', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`), { recursive: true, force: true }) } })
      await expect(runtime.execute([])).resolves.toMatchObject({ status: 'QPO_TRIAL_COMPLETE' })
      expect(boundaryCounter.calls()).toBe(0)
      expect(JSON.parse(await readBytes(join(outputRoot, 'campaign-state.json'), 'utf8')).attempts['BCVE-6124/unified/1/1']).toMatchObject({ stage: 'qpo_completed', binding_digest: bound.binding_digest })
      await expect(access(join(controlRoot, 'after-bound-disposal.forbidden-qpo-rerun'))).rejects.toMatchObject({ code: 'ENOENT' })
    } finally { if (first?.child.exitCode === null) first.child.kill('SIGKILL'); await first?.exit; await rm(root, { recursive: true, force: true }) }
  }, 90_000)

  it('keeps semantic uncalled when production evaluate pauses a fixture-completed binding', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'production-a8-semantic-'))); const outputRoot = join(root, 'output')
    try {
      fixturePrepare(outputRoot)
      expect(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: outputRoot }, command('run', 1)).status).toBe(0)
      expect(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: outputRoot }, command('resume', 1)).status).toBe(0)
      const boundaryCounter = counter('semantic')
      const runtime = await createProductionRuntime({ config: await campaign(), parsed: { command: 'evaluate', campaign: config.id, identity: { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 } }, outputRoot, repoRoot, ...boundaryCounter })
      await expect(runtime.execute([])).resolves.toMatchObject({ status: 'EVALUATION_PAUSED' })
      expect(boundaryCounter.calls()).toBe(0)
    } finally { await rm(root, { recursive: true, force: true }) }
  }, 45_000)

  it('after attempt_started SIGKILL restarts the same production attempt recoverably', async () => {
    const root = await mkdtemp(join(tmpdir(), 'production-a8-after-started-')); const outputRoot = join(root, 'output'); const controlRoot = join(root, 'control')
    let first
    try {
      expect(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: outputRoot }, ['prepare', '--campaign', config.id]).status).toBe(0)
      await upgradeFixtureLockToProduction({ outputRoot })
      first = spawnChild({ scenario: 'after-started', phase: 'first', outputRoot, controlRoot })
      await markerOrChildExit({ child: first, scenario: 'after-started', path: join(controlRoot, 'after-started.workspace-prepared') })
      const beforeRelease = await readBytes(join(outputRoot, 'events.jsonl'), 'utf8')
      expect(beforeRelease).not.toContain('attempt_started')
      await writeFile(join(controlRoot, 'after-started.workspace-release'), 'release\n')
      await markerOrChildExit({ child: first, scenario: 'after-started', path: join(controlRoot, 'after-started.qpo-entered') })
      await eventually(async () => {
        const events = (await readBytes(join(outputRoot, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
        if (!events.some(event => event.type === 'attempt_started')) throw new Error('not started')
        return events
      }, 'durable attempt_started')
      first.child.kill('SIGKILL')
      await expect(first.exit).resolves.toMatchObject({ signal: 'SIGKILL' })
      const restart = spawnChild({ scenario: 'after-started', phase: 'restart', outputRoot, controlRoot })
      await expect(restart.exit).resolves.toMatchObject({ code: 0, signal: null })
      await marker(join(controlRoot, 'after-started.restart-complete'))
      const events = (await readBytes(join(outputRoot, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
      expect(events.filter(event => event.type === 'attempt_started')).toHaveLength(1)
      expect(events.at(-1)).toMatchObject({ type: 'qpo_paused' })
    } finally { if (first?.child.exitCode === null) first.child.kill('SIGKILL'); await rm(root, { recursive: true, force: true }) }
  }, 90_000)

  it('adopts the exact orphan workspace after SIGKILL between creation and workspace state publication', async () => {
    const root = await mkdtemp(join(tmpdir(), 'production-a8-orphan-workspace-')); const outputRoot = join(root, 'output'); const controlRoot = join(root, 'control'); let first
    try {
      expect(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: outputRoot }, ['prepare', '--campaign', config.id]).status).toBe(0)
      await upgradeFixtureLockToProduction({ outputRoot })
      first = spawnChild({ scenario: 'after-workspace-created', phase: 'first', outputRoot, controlRoot })
      await markerOrChildExit({ child: first, scenario: 'after-workspace-created', path: join(controlRoot, 'after-workspace-created.workspace-created') })
      const statePath = join(outputRoot, 'trials/BCVE-6124/unified/trial-1/attempt-1/workspace.json')
      await expect(access(statePath)).rejects.toMatchObject({ code: 'ENOENT' })
      await expect(access(join(outputRoot, 'workspaces/BCVE-6124/unified/trial-1/attempt-1/knowledge'))).resolves.toBeUndefined()
      first.child.kill('SIGKILL'); await expect(first.exit).resolves.toMatchObject({ signal: 'SIGKILL' })
      const restart = spawnChild({ scenario: 'after-workspace-created', phase: 'restart', outputRoot, controlRoot })
      await expect(restart.exit).resolves.toMatchObject({ code: 0, signal: null })
      expect(JSON.parse(await readBytes(statePath, 'utf8')).identity).toMatchObject({ attempt: 1 })
      await marker(join(controlRoot, 'after-workspace-created.restart-complete'))
    } finally { if (first?.child.exitCode === null) first.child.kill('SIGKILL'); await rm(root, { recursive: true, force: true }) }
  }, 90_000)

  it('adopts a ready workspace after SIGKILL before its boundary returns', async () => {
    const root = await mkdtemp(join(tmpdir(), 'production-a8-ready-workspace-')); const outputRoot = join(root, 'output'); const controlRoot = join(root, 'control'); let first
    try {
      expect(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: outputRoot }, ['prepare', '--campaign', config.id]).status).toBe(0)
      await upgradeFixtureLockToProduction({ outputRoot })
      first = spawnChild({ scenario: 'after-workspace-ready', phase: 'first', outputRoot, controlRoot })
      await markerOrChildExit({ child: first, scenario: 'after-workspace-ready', path: join(controlRoot, 'after-workspace-ready.workspace-ready') })
      const statePath = join(outputRoot, 'trials/BCVE-6124/unified/trial-1/attempt-1/workspace.json')
      const intentPath = `${statePath}.intent.json`
      await expect(access(statePath)).rejects.toMatchObject({ code: 'ENOENT' })
      expect(JSON.parse(await readBytes(intentPath, 'utf8'))).toMatchObject({ identity: { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }, state: 'created' })
      first.child.kill('SIGKILL'); await expect(first.exit).resolves.toMatchObject({ signal: 'SIGKILL' })
      await expect(spawnChild({ scenario: 'after-workspace-ready', phase: 'restart', outputRoot, controlRoot }).exit).resolves.toMatchObject({ code: 0, signal: null })
      expect(JSON.parse(await readBytes(statePath, 'utf8')).identity).toMatchObject({ attempt: 1 })
      await marker(join(controlRoot, 'after-workspace-ready.restart-complete'))
    } finally { if (first?.child.exitCode === null) first.child.kill('SIGKILL'); await rm(root, { recursive: true, force: true }) }
  }, 90_000)

  it('retries workspace creation after SIGKILL immediately following durable intent publication', async () => {
    const root = await mkdtemp(join(tmpdir(), 'production-a8-intent-')); const outputRoot = join(root, 'output'); const controlRoot = join(root, 'control'); let first
    try {
      expect(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: outputRoot }, ['prepare', '--campaign', config.id]).status).toBe(0); await upgradeFixtureLockToProduction({ outputRoot })
      first = spawnChild({ scenario: 'after-workspace-intent', phase: 'first', outputRoot, controlRoot })
      await markerOrChildExit({ child: first, scenario: 'after-workspace-intent', path: join(controlRoot, 'after-workspace-intent.workspace-intent') })
      await expect(access(join(outputRoot, 'workspaces/BCVE-6124/unified/trial-1/attempt-1'))).rejects.toMatchObject({ code: 'ENOENT' })
      first.child.kill('SIGKILL'); await expect(first.exit).resolves.toMatchObject({ signal: 'SIGKILL' })
      await expect(spawnChild({ scenario: 'after-workspace-intent', phase: 'restart', outputRoot, controlRoot }).exit).resolves.toMatchObject({ code: 0 })
      await marker(join(controlRoot, 'after-workspace-intent.restart-complete'))
    } finally { if (first?.child.exitCode === null) first.child.kill('SIGKILL'); await rm(root, { recursive: true, force: true }) }
  }, 90_000)

  it('fails closed rather than adopting a workspace killed during partial creation', async () => {
    const root = await mkdtemp(join(tmpdir(), 'production-a8-partial-')); const outputRoot = join(root, 'output'); const controlRoot = join(root, 'control'); let first
    try {
      expect(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: outputRoot }, ['prepare', '--campaign', config.id]).status).toBe(0); await upgradeFixtureLockToProduction({ outputRoot })
      first = spawnChild({ scenario: 'during-partial-workspace', phase: 'first', outputRoot, controlRoot })
      await markerOrChildExit({ child: first, scenario: 'during-partial-workspace', path: join(controlRoot, 'during-partial-workspace.partial-workspace') })
      first.child.kill('SIGKILL'); await expect(first.exit).resolves.toMatchObject({ signal: 'SIGKILL' })
      const restart = spawnChild({ scenario: 'during-partial-workspace', phase: 'restart', outputRoot, controlRoot })
      await expect(restart.exit).resolves.toMatchObject({ code: 1 })
      await expect(access(join(controlRoot, 'during-partial-workspace.restart-qpo-entered'))).rejects.toMatchObject({ code: 'ENOENT' })
    } finally { if (first?.child.exitCode === null) first.child.kill('SIGKILL'); await rm(root, { recursive: true, force: true }) }
  }, 90_000)

  it('after qpo_resume_authorized SIGKILL reuses the persisted production workspace', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'production-a8-authorized-'))); const outputRoot = join(root, 'output'); const controlRoot = join(root, 'control')
    let first
    try {
      expect(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: outputRoot }, ['prepare', '--campaign', config.id]).status).toBe(0)
      await upgradeFixtureLockToProduction({ outputRoot })
      await expect(spawnChild({ scenario: 'after-authorized-workspace', phase: 'prime', outputRoot, controlRoot }).exit).resolves.toMatchObject({ code: 0 })
      const attempt = JSON.parse(await readBytes(join(outputRoot, 'campaign-state.json'), 'utf8')).attempts['BCVE-6124/unified/1/1']; const qpoRoot = attempt.qpo_run_id; const receiptPath = join(qpoRoot, 'operator-decisions', `${attempt.lastEventId}.json`)
      await mkdir(join(qpoRoot, 'operator-decisions'), { recursive: true }); const artifact = join(qpoRoot, 'operator-decisions/decision.md'); await writeFile(artifact, 'resume')
      await writeFile(receiptPath, canonical({ schema_version: 1, issuer: 'plan-quality-parent-operator-boundary', status: 'authorized', identity: { campaign: config.id, case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }, qpo_run_id: qpoRoot, halted_event_id: attempt.lastEventId, no_replace: true, operator_id: 'operator-1', authority_source: 'incident-123', decided_at: '2026-08-01T00:00:00.000Z', decision_artifact: { path: artifact, digest: sha(await readBytes(artifact)) } }))
      first = spawnChild({ scenario: 'after-authorized-workspace', phase: 'first', outputRoot, controlRoot, operatorDecisionReceipt: receiptPath })
      await markerOrChildExit({ child: first, scenario: 'after-authorized-workspace', path: join(controlRoot, 'after-authorized-workspace.qpo-entered') })
      await eventually(async () => { const events = (await readBytes(join(outputRoot, 'events.jsonl'), 'utf8')).split('\n'); if (!events.some(line => line.includes('qpo_resume_authorized'))) throw new Error('not authorized'); return events }, 'durable qpo_resume_authorized')
      expect(JSON.parse(await readBytes(join(outputRoot, 'trials/BCVE-6124/unified/trial-1/attempt-1/workspace.json'), 'utf8')).identity).toMatchObject({ attempt: 1 })
      first.child.kill('SIGKILL'); await expect(first.exit).resolves.toMatchObject({ signal: 'SIGKILL' })
      await expect(spawnChild({ scenario: 'after-authorized-workspace', phase: 'restart', outputRoot, controlRoot, operatorDecisionReceipt: receiptPath }).exit).resolves.toMatchObject({ code: 0 })
      await marker(join(controlRoot, 'after-authorized-workspace.restart-complete'))
    } finally { if (first?.child.exitCode === null) first.child.kill('SIGKILL'); await rm(root, { recursive: true, force: true }) }
  }, 90_000)

  it('after durable qpo_bound SIGKILL resumes disposal without rerunning QPO', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'production-a8-bound-'))); const outputRoot = join(root, 'output'); const controlRoot = join(root, 'control'); const identityPath = 'trials/BCVE-6124/unified/trial-1/attempt-1'; let first; let restart
    try {
      expect(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: outputRoot }, ['prepare', '--campaign', config.id]).status).toBe(0)
      await upgradeFixtureLockToProduction({ outputRoot })
      first = spawnChild({ scenario: 'after-bound-disposal', phase: 'first', outputRoot, controlRoot })
      await markerOrChildExit({ child: first, scenario: 'after-bound-disposal', path: join(controlRoot, 'after-bound-disposal.dispose-entered') })
      const bound = await eventually(async () => {
        const events = (await readBytes(join(outputRoot, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse); const value = events.find(event => event.type === 'qpo_bound')
        if (!value) throw new Error('not bound')
        return value
      }, 'durable qpo_bound')
      const bindingPath = join(outputRoot, identityPath, 'qpo-binding.json'); const bindingBytes = await readBytes(bindingPath); const bindingDigest = sha(bindingBytes)
      expect(bound.binding_digest).toBe(bindingDigest)
      expect(JSON.parse(await readBytes(join(outputRoot, 'campaign-state.json'), 'utf8')).attempts['BCVE-6124/unified/1/1']).toMatchObject({ stage: 'qpo_bound', binding_digest: bindingDigest })
      first.child.kill('SIGKILL'); await expect(first.exit).resolves.toMatchObject({ code: null, signal: 'SIGKILL' })
      restart = spawnChild({ scenario: 'after-bound-disposal', phase: 'restart', outputRoot, controlRoot })
      await expect(restart.exit).resolves.toMatchObject({ code: 0, signal: null })
      await Promise.all([marker(join(controlRoot, 'after-bound-disposal.restart-disposed')), marker(join(controlRoot, 'after-bound-disposal.restart-complete'))])
      const events = (await readBytes(join(outputRoot, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
      const completed = events.filter(event => event.type === 'qpo_completed')
      expect(events.filter(event => event.type === 'qpo_bound')).toHaveLength(1)
      expect(completed).toHaveLength(1)
      expect(completed[0].binding_digest).toBe(bindingDigest)
      expect(JSON.parse(await readBytes(join(outputRoot, 'campaign-state.json'), 'utf8')).attempts['BCVE-6124/unified/1/1']).toMatchObject({ stage: 'qpo_completed', binding_digest: bindingDigest })
      expect(await readBytes(bindingPath)).toEqual(bindingBytes)
      await expect(access(join(controlRoot, 'after-bound-disposal.forbidden-qpo-rerun'))).rejects.toMatchObject({ code: 'ENOENT' })
      await expect(access(join(outputRoot, 'workspaces', 'BCVE-6124', 'unified', 'trial-1', 'attempt-1'))).rejects.toMatchObject({ code: 'ENOENT' })
    } finally {
      for (const child of [first, restart]) if (child?.child.exitCode === null) child.child.kill('SIGKILL')
      await Promise.all([first?.exit, restart?.exit].filter(Boolean)); await rm(root, { recursive: true, force: true })
    }
  }, 90_000)
})
