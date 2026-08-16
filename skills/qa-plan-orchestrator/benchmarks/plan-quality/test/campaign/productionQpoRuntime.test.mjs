import { createHash } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as productionQpoRuntime from '../../lib/campaign/productionQpoRuntime.mjs'
import { executeQpo, sealedGeneratorRoot } from '../../lib/campaign/qpoInvocation.mjs'
import { OrchestratorSpawnSignal, runSingleAgent } from '../../../../scripts/lib/spawnAgents.mjs'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'

const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 })
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonical = value => `${JSON.stringify(value, null, 2)}\n`
const roots = []
const { createProductionQpoRuntime } = productionQpoRuntime

describe('terminal QPO trace projection', () => {
  it('treats Phase 4c as terminal only when a legacy run intentionally skipped it', () => {
    expect(productionQpoRuntime.projectTerminalPhaseRows).toBeTypeOf('function')
    if (typeof productionQpoRuntime.projectTerminalPhaseRows !== 'function') return
    const closed = ['phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase3', 'phase4a', 'phase4b', 'phase4_5', 'phase5a', 'phase5b', 'phase6', 'phase7']
      .map(stage => ({ kind: 'stage', stage, lifecycle: 'close' }))

    const legacy = productionQpoRuntime.projectTerminalPhaseRows(closed, { draftingMode: 'legacy' })
    const exhaustive = productionQpoRuntime.projectTerminalPhaseRows(closed, { draftingMode: 'exhaustive' })

    expect(legacy[7]).toEqual({ phase: 'phase_4c_compress', status: 'terminal' })
    expect(exhaustive[7]).toEqual({ phase: 'phase_4c_compress', status: 'missing' })
  })
})

const hashDirectory = async root => {
  const names = await fs.readdir(root)
  const hash = createHash('sha256')
  for (const name of names.toSorted()) hash.update(relative(root, join(root, name))).update('\0').update(await fs.readFile(join(root, name))).update('\0')
  return hash.digest('hex')
}

const runtimeFixture = async () => {
  const root = await fs.mkdtemp(join(tmpdir(), 'production-qpo-materializer-'))
  roots.push(root)
  const outputRoot = join(root, 'output')
  const sourceRoot = join(root, 'source')
  const sourcePath = join(sourceRoot, 'jira.json')
  const confluencePath = join(sourceRoot, 'confluence.json')
  const manifestPath = join(sourceRoot, 'manifest.json')
  const knowledgeRoot = join(root, 'knowledge')
  const receiptPath = join(root, 'orchestrator-receipt.json')
  await fs.mkdir(sourceRoot, { recursive: true })
  await fs.mkdir(knowledgeRoot, { recursive: true })
  await fs.writeFile(sourcePath, 'approved')
  const designUrl = 'https://example.test/wiki/pages/123/Frozen-Design'
  const confluenceBytes = Buffer.from(canonical({ provider: { source_url: designUrl } }))
  await fs.writeFile(confluencePath, confluenceBytes)
  await fs.writeFile(join(knowledgeRoot, 'knowledge.md'), '# frozen\n')
  const qpoCommit = 'b'.repeat(40)
  const manifest = {
    manifest_path: manifestPath,
    feature_id: identity.case_id,
    lane: identity.lane,
    trial: identity.trial,
    as_of: '2026-08-01T00:00:00.000Z',
    captured_at: '2026-08-01T01:00:00.000Z',
    qpo_commit: qpoCommit,
    source_root: sourceRoot,
    families: {
      jira: {
        status: 'frozen',
        files: [{ source_path: 'jira.json', sha256: sha(Buffer.from('approved')), byte_size: 8 }],
      },
      confluence: {
        status: 'frozen',
        files: [{ source_path: 'confluence.json', target_path: 'context/confluence.json', sha256: sha(confluenceBytes), byte_size: confluenceBytes.length }],
      },
    },
  }
  const manifestBytes = Buffer.from(canonical(manifest))
  await fs.writeFile(manifestPath, manifestBytes)
  await fs.writeFile(receiptPath, canonical({
    schema_version: 1,
    runtime: 'codex',
    model: 'gpt-5.6-sol',
    reasoning_effort: 'high',
    model_source: 'parent_attested_runtime',
    ...identity,
    qpo_commit: qpoCommit,
    session_started_at: '2026-08-01T00:00:00.000Z',
  }))
  const lane = Object.freeze({
    manifest_path: manifestPath,
    manifest_digest: sha(manifestBytes),
    as_of: manifest.as_of,
    qpo_commit: qpoCommit,
    orchestrator_receipt_path: receiptPath,
    knowledge_root: knowledgeRoot,
    knowledge_digest: await hashDirectory(knowledgeRoot),
    knowledge_provenance_id: 'knowledge-1',
    families: { confluence: { status: 'frozen' } },
  })
  const approved = Object.freeze({
    lockPath: join(outputRoot, 'inputs.lock.json'),
    lockDigest: 'a'.repeat(64),
    lock: Object.freeze({ frozen_root: root }),
    lane,
  })
  const workspacePath = join(outputRoot, 'workspaces', identity.case_id, identity.lane, 'trial-1', 'attempt-1')
  const workspaceKnowledgePath = join(workspacePath, 'knowledge')
  const baselinePath = join(outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'approved-inputs', 'knowledge')
  const backtestDesignMapDir = join(outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'backtest-design-map')
  const workspace = vi.fn(async ({ publishWorkspaceReady }) => {
    await fs.mkdir(workspaceKnowledgePath, { recursive: true })
    const prepared = { workspacePath, knowledgePath: workspaceKnowledgePath, baselinePath }
    await publishWorkspaceReady({ workspace: prepared })
    return prepared
  })
  const execute = vi.fn(async () => ({ state: 'completed' }))
  const publishReceipt = vi.fn(async () => {})
  const createRuntime = ({ afterDestination = async () => {}, afterLaneValidatedBoundary = async () => {}, executeQpoBoundary = execute, publishWorkspaceExecutionReceiptBoundary = publishReceipt, approvedInputs = approved, refreshRunReportBoundary } = {}) => createProductionQpoRuntime({
    outputRoot,
    repoRoot: root,
    readApprovedInputs: async () => approvedInputs,
    createWorkspaceBoundary: workspace,
    executeQpoBoundary,
    publishWorkspaceExecutionReceiptBoundary,
    ...(refreshRunReportBoundary ? { refreshRunReportBoundary } : {}),
    materializationFs: fs,
    materializationPublisherHooks: { afterDestination },
    afterLaneValidatedBoundary,
    allowLegacyFixture: true,
  })
  return {
    root, outputRoot, sourcePath, confluencePath, designUrl, backtestDesignMapDir, manifestPath, receiptPath, knowledgeRoot, workspace, execute, publishReceipt, approved, createRuntime,
    materializedSourcePath: join(outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'approved-inputs', 'jira.json'),
    materializationReceiptPath: join(outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'approved-inputs', 'materialization.receipt.json'),
  }
}

afterEach(() => Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))))

const invoke = (runtime, method) => runtime[method]({ identity, ...(method === 'resumeQpo' ? { resumeIdentity: identity } : {}) })

const git = (root, args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })
const attemptRoot = outputRoot => join(outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1')
const workspaceRoot = outputRoot => join(outputRoot, 'workspaces', identity.case_id, identity.lane, 'trial-1', 'attempt-1')
const creatingIntent = async ({ root, outputRoot, intent = { identity, state: 'creating' }, events = '', detached = true }) => {
  git(root, ['init'])
  git(root, ['config', 'user.email', 'test@example.com'])
  git(root, ['config', 'user.name', 'Test'])
  git(root, ['commit', '--allow-empty', '-m', 'fixture'])
  const qpoRunDir = join(attemptRoot(outputRoot), 'qpo')
  const statePath = join(attemptRoot(outputRoot), 'workspace.json')
  await fs.mkdir(qpoRunDir, { recursive: true })
  await fs.writeFile(join(outputRoot, 'events.jsonl'), events)
  await fs.writeFile(`${statePath}.intent.json`, canonical({ ...intent, qpo_run_id: await fs.realpath(qpoRunDir) }))
  if (detached) git(root, ['worktree', 'add', '--detach', workspaceRoot(outputRoot), 'HEAD'])
  else {
    git(root, ['branch', 'recovery-attached'])
    git(root, ['worktree', 'add', workspaceRoot(outputRoot), 'recovery-attached'])
  }
}

describe('production QPO approval and materialization gate', () => {
  it('executes only the locked sealed generator workspace', async () => {
    const fixture = await runtimeFixture()
    const executeQpoBoundary = vi.fn(async () => ({ state: 'paused' }))
    const runtime = fixture.createRuntime({ executeQpoBoundary })

    await runtime.runQpo({ identity })

    const invocation = executeQpoBoundary.mock.calls[0][0]
    const dirtyRoot = await fs.realpath(fixture.root)
    expect(invocation).not.toHaveProperty('orchestratorRoot')
    expect(invocation.workspace).toEqual(expect.objectContaining({ workspacePath: expect.any(String) }))
    expect(invocation.workspace.workspacePath).not.toBe(fixture.root)
    expect(invocation.workspace.workspacePath).not.toBe(dirtyRoot)
    expect(() => sealedGeneratorRoot({ workspace: invocation.workspace, generatorRoot: dirtyRoot })).toThrow(/sealed|generatorRoot/i)
    expect(() => sealedGeneratorRoot({ workspace: invocation.workspace, orchestratorRoot: dirtyRoot })).toThrow(/orchestratorRoot|sealed/i)
    await expect(executeQpo({
      identity, workspace: invocation.workspace, qpoRunDir: invocation.qpoRunDir, lane: invocation.lane, orchestratorRoot: dirtyRoot,
    })).rejects.toThrow(/orchestratorRoot|sealed/i)
    expect(sealedGeneratorRoot({ workspace: invocation.workspace })).toBe(invocation.workspace.workspacePath)
  })

  it('publishes the workspace execution receipt before the first QPO spawn', async () => {
    const fixture = await runtimeFixture()
    const order = []
    const publishWorkspaceExecutionReceiptBoundary = vi.fn(async () => { order.push('receipt') })
    const executeQpoBoundary = vi.fn(async () => {
      if (!order.includes('receipt')) throw new Error('executeQpoBoundary ran before workspace execution receipt')
      order.push('execute')
      return { state: 'paused' }
    })
    const runtime = fixture.createRuntime({ executeQpoBoundary, publishWorkspaceExecutionReceiptBoundary })

    await runtime.runQpo({ identity })

    expect(order).toEqual(['receipt', 'execute'])
    expect(publishWorkspaceExecutionReceiptBoundary).toHaveBeenCalledWith(expect.objectContaining({
      identity, workspace: expect.objectContaining({ workspacePath: expect.any(String) }), qpoRunDir: expect.any(String), lane: expect.any(Object),
    }))
    expect(executeQpoBoundary).toHaveBeenCalledTimes(1)
  })

  it('starts QPO fresh on campaign resume when frozen evidence was never bound', async () => {
    const fixture = await runtimeFixture()
    const executeQpoBoundary = vi.fn(async () => ({ state: 'paused' }))
    const runtime = fixture.createRuntime({ executeQpoBoundary })
    await runtime.runQpo({ identity })
    executeQpoBoundary.mockClear()

    await runtime.resumeQpo({ identity, resumeIdentity: identity })

    expect(executeQpoBoundary).toHaveBeenCalledWith(expect.objectContaining({ resume: false }))
  })

  it('passes resume to QPO only after frozen evidence is bound', async () => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    const { join } = await import('node:path')
    const fixture = await runtimeFixture()
    const executeQpoBoundary = vi.fn(async ({ qpoRunDir }) => {
      await mkdir(join(qpoRunDir, 'context'), { recursive: true })
      await writeFile(join(qpoRunDir, 'context', 'frozen_evidence_runtime.json'), '{}\n')
      return { state: 'paused' }
    })
    const runtime = fixture.createRuntime({ executeQpoBoundary })
    await runtime.runQpo({ identity })
    executeQpoBoundary.mockClear()

    await runtime.resumeQpo({ identity, resumeIdentity: identity })

    expect(executeQpoBoundary).toHaveBeenCalledWith(expect.objectContaining({ resume: true }))
  })

  it('forwards an explicit execution-gate assignment source to the QPO subprocess boundary', async () => {
    const fixture = await runtimeFixture()
    const executeQpoBoundary = vi.fn(async () => ({ state: 'paused' }))
    const runtime = fixture.createRuntime({ executeQpoBoundary })

    await runtime.runQpo({ identity, executionGateAssignmentsPath: '/approved/gates.json' })

    expect(executeQpoBoundary).toHaveBeenCalledWith(expect.objectContaining({
      executionGateAssignmentsPath: '/approved/gates.json',
    }))
  })

  it.each(['paused', 'halted', 'failed', 'completed'])('refreshes the attempt report after a %s QPO boundary', async state => {
    const fixture = await runtimeFixture()
    const refreshRunReportBoundary = vi.fn()
    const runtime = fixture.createRuntime({
      executeQpoBoundary: async () => ({ state }),
      refreshRunReportBoundary,
    })

    const result = await runtime.runQpo({ identity })

    expect(result.state).toBe(state)
    expect(refreshRunReportBoundary).toHaveBeenCalledOnce()
    expect(refreshRunReportBoundary).toHaveBeenCalledWith(expect.objectContaining({
      qpoRunDir: await fs.realpath(join(attemptRoot(fixture.outputRoot), 'qpo')), identity, boundary: state,
    }))
  })

  it('refreshes the attempt report before propagating a QPO execution failure', async () => {
    const fixture = await runtimeFixture()
    const refreshRunReportBoundary = vi.fn()
    const runtime = fixture.createRuntime({
      executeQpoBoundary: async () => { throw new Error('QPO failed closed') },
      refreshRunReportBoundary,
    })

    await expect(runtime.runQpo({ identity })).rejects.toThrow('QPO failed closed')
    expect(refreshRunReportBoundary).toHaveBeenCalledWith(expect.objectContaining({ boundary: 'failed', identity }))
  })

  it('keeps a paused QPO paused when observational report publication fails', async () => {
    const fixture = await runtimeFixture()
    const runtime = fixture.createRuntime({
      executeQpoBoundary: async () => ({ state: 'paused' }),
      refreshRunReportBoundary: async () => { throw new Error('report disk full') },
    })

    await expect(runtime.runQpo({ identity })).resolves.toMatchObject({
      state: 'paused', report_refresh: { status: 'failed', reason: 'report disk full' },
    })
  })

  it('preserves the QPO execution error when failure-report publication also fails', async () => {
    const fixture = await runtimeFixture()
    const runtime = fixture.createRuntime({
      executeQpoBoundary: async () => { throw new Error('QPO failed closed') },
      refreshRunReportBoundary: async () => { throw new Error('report disk full') },
    })

    const failure = await runtime.runQpo({ identity }).catch(error => error)
    expect(failure).toMatchObject({
      message: 'QPO failed closed', report_refresh: { status: 'failed', reason: 'report disk full' },
    })
  })

  it('wraps a frozen QPO execution error without mutating it while publishing its failure report', async () => {
    const fixture = await runtimeFixture()
    const original = Object.freeze(new Error('frozen QPO failure'))
    const runtime = fixture.createRuntime({
      executeQpoBoundary: async () => { throw original },
      refreshRunReportBoundary: async () => { throw new Error('report disk full') },
    })

    const failure = await runtime.runQpo({ identity }).catch(error => error)
    expect(failure).not.toBe(original)
    expect(failure).toMatchObject({ message: original.message, cause: original })
    expect(failure.report_refresh).toMatchObject({ status: 'failed', reason: 'report disk full' })
    expect(Object.hasOwn(original, 'report_refresh')).toBe(false)
  })

  it('recovers only the canonical deterministic same-attempt QPO directory for pause authorization', async () => {
    const fixture = await runtimeFixture()
    const runtime = fixture.createRuntime()
    const prepared = await runtime.prepareQpoAttempt({ identity })

    await expect(runtime.resolveQpoRunId({ identity })).resolves.toBe(prepared.qpoRunDir)
  })

  it.each(['missing', 'aliased', 'workspace mismatch'])('rejects a %s QPO run recovery coordinate', async kind => {
    const fixture = await runtimeFixture()
    const runtime = fixture.createRuntime()
    const prepared = await runtime.prepareQpoAttempt({ identity })
    if (kind === 'missing') await fs.rm(prepared.qpoRunDir, { recursive: true })
    if (kind === 'aliased') {
      const foreign = join(fixture.root, 'foreign-qpo')
      await fs.mkdir(foreign); await fs.rm(prepared.qpoRunDir, { recursive: true }); await fs.symlink(foreign, prepared.qpoRunDir)
    }
    if (kind === 'workspace mismatch') {
      const statePath = join(attemptRoot(fixture.outputRoot), 'workspace.json')
      const state = JSON.parse(await fs.readFile(statePath, 'utf8'))
      await fs.writeFile(statePath, canonical({ ...state, qpo_run_id: join(fixture.root, 'foreign-qpo') }))
    }

    await expect(runtime.resolveQpoRunId({ identity })).rejects.toThrow(/QPO run|workspace state/i)
  })

  it.each(['runQpo', 'resumeQpo'])('%s rejects approval failures before workspace or subprocess boundaries', async method => {
    const workspace = vi.fn()
    const execute = vi.fn()
    const runtime = createProductionQpoRuntime({
      outputRoot: '/tmp/qpo-approval-gate',
      repoRoot: '/repo',
      readApprovedInputs: async () => { throw new Error('approved input receipt forged') },
      createWorkspaceBoundary: workspace,
      executeQpoBoundary: execute,
    })

    await expect(invoke(runtime, method)).rejects.toThrow('approved input receipt')
    expect(workspace).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
  })

  describe.each(['runQpo', 'resumeQpo'])('%s real materialization failures', method => {
    it.each([
      ['pre-copy source drift', 'pre-copy'],
      ['mid-copy source drift', 'mid-copy'],
      ['destination digest mismatch', 'destination'],
      ['tampered existing materialization receipt', 'receipt'],
    ])('rejects %s before workspace creation or QPO execution', async (_name, failure) => {
      const fixture = await runtimeFixture()
      const afterDestination = async ({ destination }) => {
        if (destination !== fixture.materializedSourcePath) return
        if (failure === 'mid-copy') await fs.writeFile(fixture.sourcePath, 'changed!')
        if (failure === 'destination') await fs.writeFile(destination, 'tampered')
      }
      const runtime = fixture.createRuntime({ afterDestination })
      if (failure === 'pre-copy') await fs.writeFile(fixture.sourcePath, 'changed!')
      if (failure === 'receipt') {
        await runtime.runQpo({ identity })
        await fs.writeFile(fixture.materializationReceiptPath, '{"tampered":true}\n')
        fixture.workspace.mockClear()
        fixture.execute.mockClear()
      }

      await expect(invoke(runtime, method)).rejects.toThrow(/source drift|permanent drift/i)
      expect(fixture.workspace).not.toHaveBeenCalled()
      expect(fixture.execute).not.toHaveBeenCalled()
    })
  })

  it('reuses exact current bytes across run and resume, then rejects source drift before either boundary', async () => {
    const fixture = await runtimeFixture()
    const runtime = fixture.createRuntime()

    await expect(runtime.runQpo({ identity })).resolves.toMatchObject({ state: 'completed' })
    await expect(runtime.resumeQpo({ identity, resumeIdentity: identity })).resolves.toMatchObject({ state: 'completed' })
    expect(fixture.workspace).toHaveBeenCalledTimes(1)
    expect(fixture.execute).toHaveBeenCalledTimes(2)
    fixture.workspace.mockClear()
    fixture.execute.mockClear()
    await fs.writeFile(fixture.sourcePath, 'changed!')

    await expect(runtime.runQpo({ identity })).rejects.toThrow(/source drift/i)
    await expect(runtime.resumeQpo({ identity, resumeIdentity: identity })).rejects.toThrow(/source drift/i)
    expect(fixture.workspace).not.toHaveBeenCalled()
    expect(fixture.execute).not.toHaveBeenCalled()
  })

  it('passes the issued materialization receipt to workspace preparation for receipt-bound knowledge verification', async () => {
    const fixture = await runtimeFixture()

    await expect(fixture.createRuntime().runQpo({ identity })).resolves.toMatchObject({ state: 'completed' })
    expect(fixture.workspace).toHaveBeenCalledWith(expect.objectContaining({
      lane: expect.objectContaining({ materialization_receipt_path: fixture.materializationReceiptPath }),
    }))
  })

  it('passes a signed frozen-design decision from the approved lock and materialized manifest to QPO execution', async () => {
    const fixture = await runtimeFixture()
    const executeQpoBoundary = vi.fn(async ({ lane }) => ({ state: 'completed', design_environment: lane.design_environment }))

    await expect(fixture.createRuntime({ executeQpoBoundary }).runQpo({ identity })).resolves.toMatchObject({
      state: 'completed',
      design_environment: { FQPO_DESIGN_MAP_DIR: fixture.backtestDesignMapDir },
    })
    expect(executeQpoBoundary).toHaveBeenCalledWith(expect.objectContaining({
      lane: expect.objectContaining({ design_environment: { FQPO_DESIGN_MAP_DIR: fixture.backtestDesignMapDir } }),
    }))
    await expect(fs.readFile(join(fixture.backtestDesignMapDir, `${identity.case_id}.json`), 'utf8')).resolves.toContain(fixture.designUrl)
  })

  it('maps an explicit approved design exclusion to QPO design skipping and rejects disagreement before QPO execution', async () => {
    const fixture = await runtimeFixture()
    const exclusion = { status: 'not_applicable', reason: 'The configured policy excludes design evidence.' }
    const manifest = JSON.parse(await fs.readFile(fixture.manifestPath, 'utf8'))
    const bytes = Buffer.from(canonical({ ...manifest, families: { ...manifest.families, confluence: exclusion } }))
    await fs.writeFile(fixture.manifestPath, bytes)
    const approvedInputs = { ...fixture.approved, lane: { ...fixture.approved.lane, design_evidence: 'excluded', manifest_digest: sha(bytes), families: { confluence: exclusion } } }
    const executeQpoBoundary = vi.fn(async ({ lane }) => ({ state: 'completed', design_environment: lane.design_environment }))

    await expect(fixture.createRuntime({ approvedInputs, executeQpoBoundary }).runQpo({ identity })).resolves.toMatchObject({
      design_environment: { FQPO_DESIGN_INGESTION: 'skipped' },
    })
    expect(executeQpoBoundary).toHaveBeenCalledWith(expect.objectContaining({
      lane: expect.objectContaining({ design_environment: { FQPO_DESIGN_INGESTION: 'skipped' } }),
    }))

    const mismatch = { ...approvedInputs, lane: { ...approvedInputs.lane, families: { confluence: { status: 'frozen' } } } }
    const failedExecute = vi.fn()
    await expect(fixture.createRuntime({ approvedInputs: mismatch, executeQpoBoundary: failedExecute }).runQpo({ identity })).rejects.toThrow(/design ingestion/i)
    expect(failedExecute).not.toHaveBeenCalled()
  })

  it('rejects an orchestrator receipt swap after validation and before its attempt-local copy', async () => {
    const fixture = await runtimeFixture()
    const runtime = fixture.createRuntime({ afterLaneValidatedBoundary: async () => fs.writeFile(fixture.receiptPath, '{"swapped":true}\n') })

    await expect(runtime.runQpo({ identity })).rejects.toThrow(/source drift/i)
    expect(fixture.workspace).not.toHaveBeenCalled()
    expect(fixture.execute).not.toHaveBeenCalled()
  })

  it('rejects a protected knowledge symlink before workspace or QPO boundaries', async () => {
    const fixture = await runtimeFixture(); const external = join(fixture.root, 'answer-key.md')
    await fs.writeFile(external, 'SECRET-ANSWER'); await fs.rm(join(fixture.knowledgeRoot, 'knowledge.md')); await fs.symlink(external, join(fixture.knowledgeRoot, 'knowledge.md'))

    await expect(fixture.createRuntime().runQpo({ identity })).rejects.toThrow(/symlink|escape|knowledge snapshot/i)
    expect(fixture.workspace).not.toHaveBeenCalled()
    expect(fixture.execute).not.toHaveBeenCalled()
  })

  it('rejects a protected knowledge root that escapes through an ancestor symlink before workspace or QPO boundaries', async () => {
    const fixture = await runtimeFixture(); const external = join(fixture.root, 'answer-keys'); const linked = join(fixture.root, 'linked-parent')
    await fs.mkdir(join(external, 'knowledge'), { recursive: true }); await fs.writeFile(join(external, 'knowledge', 'secret.md'), 'SECRET-ANSWER'); await fs.symlink(external, linked)
    const approvedInputs = { ...fixture.approved, lock: { frozen_root: fixture.root }, lane: { ...fixture.approved.lane, knowledge_root: join(linked, 'knowledge') } }

    await expect(fixture.createRuntime({ approvedInputs }).runQpo({ identity })).rejects.toThrow(/symlink|escape|knowledge snapshot/i)
    expect(fixture.workspace).not.toHaveBeenCalled()
    expect(fixture.execute).not.toHaveBeenCalled()
  })

  it('fails closed when a resume workspace record is absent, aliased, escaping, missing, or bound to another QPO run', async () => {
    const absent = await runtimeFixture()
    await expect(absent.createRuntime().resumeQpo({ identity, resumeIdentity: identity })).rejects.toThrow(/workspace state/i)

    const cases = [
      ['missing workspace', async ({ state }) => ({ ...state, workspace: { ...state.workspace, workspacePath: join(state.workspace.workspacePath, 'missing') } })],
      ['aliased workspace', async ({ fixture, state }) => {
        const alias = join(fixture.outputRoot, 'workspace-alias')
        await fs.symlink(state.workspace.workspacePath, alias)
        return { ...state, workspace: { ...state.workspace, workspacePath: alias } }
      }],
      ['escaping workspace', async ({ fixture, state }) => {
        const foreign = join(fixture.root, 'foreign-workspace'); await fs.mkdir(foreign)
        return { ...state, workspace: { ...state.workspace, workspacePath: foreign } }
      }],
      ['contained alternate workspace', async ({ state }) => {
        const alternate = join(state.workspace.workspacePath, 'alternate'); await fs.mkdir(alternate)
        return { ...state, workspace: { ...state.workspace, workspacePath: alternate } }
      }],
      ['escaping knowledge', async ({ fixture, state }) => {
        const foreign = join(fixture.root, 'foreign-knowledge'); await fs.mkdir(foreign)
        return { ...state, workspace: { ...state.workspace, knowledgePath: foreign } }
      }],
      ['contained alternate knowledge', async ({ state }) => {
        const alternate = join(state.workspace.knowledgePath, 'alternate'); await fs.mkdir(alternate)
        return { ...state, workspace: { ...state.workspace, knowledgePath: alternate } }
      }],
      ['escaping baseline', async ({ fixture, state }) => {
        const foreign = join(fixture.root, 'foreign-baseline'); await fs.mkdir(foreign)
        return { ...state, workspace: { ...state.workspace, baselinePath: foreign } }
      }],
      ['contained alternate baseline', async ({ state }) => {
        const alternate = join(state.workspace.baselinePath, 'alternate'); await fs.mkdir(alternate)
        return { ...state, workspace: { ...state.workspace, baselinePath: alternate } }
      }],
      ['mismatched QPO run', async ({ fixture, state }) => {
        const foreign = join(fixture.outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'qpo-other'); await fs.mkdir(foreign)
        return { ...state, qpo_run_id: foreign }
      }],
    ]
    for (const [_name, mutate] of cases) {
      const fixture = await runtimeFixture(); const runtime = fixture.createRuntime()
      await runtime.runQpo({ identity })
      const statePath = join(fixture.outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'workspace.json')
      const state = JSON.parse(await fs.readFile(statePath, 'utf8'))
      await fs.writeFile(statePath, JSON.stringify(await mutate({ fixture, state })))
      await expect(runtime.resumeQpo({ identity, resumeIdentity: identity })).rejects.toThrow(/workspace state/i)
    }
  })

  it('removes and recreates only a registered zero-event creating orphan before QPO execution', async () => {
    const fixture = await runtimeFixture()
    await creatingIntent({ root: fixture.root, outputRoot: fixture.outputRoot })

    await expect(fixture.createRuntime().runQpo({ identity })).resolves.toMatchObject({ state: 'completed' })
    expect(fixture.workspace).toHaveBeenCalledTimes(1)
    expect(fixture.execute).toHaveBeenCalledTimes(1)
    expect(git(fixture.root, ['worktree', 'list', '--porcelain'])).not.toContain(`worktree ${await fs.realpath(workspaceRoot(fixture.outputRoot))}`)
  }, 40_000)

  it('fails closed for an otherwise eligible branch-attached worktree', async () => {
    const fixture = await runtimeFixture()
    await creatingIntent({ root: fixture.root, outputRoot: fixture.outputRoot, detached: false })

    await expect(fixture.createRuntime().runQpo({ identity })).rejects.toThrow(/workspace state/i)
    expect(fixture.workspace).not.toHaveBeenCalled()
    expect(fixture.execute).not.toHaveBeenCalled()
    expect(git(fixture.root, ['worktree', 'list', '--porcelain'])).toContain(`worktree ${await fs.realpath(workspaceRoot(fixture.outputRoot))}`)
  }, 40_000)

  it.each([
    ['mismatched identity', { identity: { ...identity, attempt: 2 }, state: 'creating' }, ''],
    ['created intent', { identity, state: 'created' }, ''],
    ['malformed intent', { identity, state: 'creating', extra: true }, '', '{malformed\n'],
    ['durable workspace state', { identity, state: 'creating' }, '', null, true],
    ['nonempty campaign events', { identity, state: 'creating' }, '{"type":"attempt_started"}\n'],
    ['QPO artifact', { identity, state: 'creating' }, '', null, false, 'task.json'],
  ])('fails closed for a %s creating orphan without recreating or executing QPO', async (_name, intent, events, malformed, durable, artifact) => {
    const fixture = await runtimeFixture()
    await creatingIntent({ root: fixture.root, outputRoot: fixture.outputRoot, intent, events })
    const root = attemptRoot(fixture.outputRoot)
    if (malformed) await fs.writeFile(join(root, 'workspace.json.intent.json'), malformed)
    if (durable) await fs.writeFile(join(root, 'workspace.json'), canonical({ identity }))
    if (artifact) await fs.writeFile(join(root, 'qpo', artifact), '{}\n')

    await expect(fixture.createRuntime().runQpo({ identity })).rejects.toThrow()
    expect(fixture.workspace).not.toHaveBeenCalled()
    expect(fixture.execute).not.toHaveBeenCalled()
    expect(git(fixture.root, ['worktree', 'list', '--porcelain'])).toContain(`worktree ${await fs.realpath(workspaceRoot(fixture.outputRoot))}`)
  }, 40_000)

  it.each(['an unregistered directory', 'a symlink'])('fails closed for %s at the derived workspace path', async kind => {
    const fixture = await runtimeFixture()
    await creatingIntent({ root: fixture.root, outputRoot: fixture.outputRoot })
    const workspace = workspaceRoot(fixture.outputRoot)
    git(fixture.root, ['worktree', 'remove', '--force', workspace])
    if (kind === 'an unregistered directory') await fs.mkdir(workspace, { recursive: true })
    else {
      const foreign = join(fixture.root, 'foreign-workspace')
      await fs.mkdir(foreign)
      await fs.symlink(foreign, workspace)
    }

    await expect(fixture.createRuntime().runQpo({ identity })).rejects.toThrow(/workspace state/i)
    expect(fixture.workspace).not.toHaveBeenCalled()
    expect(fixture.execute).not.toHaveBeenCalled()
  }, 40_000)

  it('turns a real QPO spawn trace dispatch into a durable claimed parent handoff', async () => {
    const fixture = await runtimeFixture()
    const executeQpoBoundary = async ({ qpoRunDir }) => {
      await fs.writeFile(join(qpoRunDir, 'cost_events.jsonl'), `${JSON.stringify({ kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-08-09T00:00:00.000Z', lifecycle: 'open' })}\n`)
      try {
        await runSingleAgent('relay-child', 'write the relay child result', join(qpoRunDir, 'relay-child.md'), {
          phaseId: 'phase4a', runDir: qpoRunDir, agentName: 'qa-coverage-mapper', relayIdentity: identity,
        })
      } catch (error) {
        if (error instanceof OrchestratorSpawnSignal) return { state: 'paused', stdout: `SPAWN_MANIFEST: ${error.manifestPath}\n` }
        throw error
      }
      throw new Error('expected QPO spawn handoff')
    }
    const runtime = fixture.createRuntime({ executeQpoBoundary })

    await expect(runtime.runQpo({ identity })).resolves.toMatchObject({
      state: 'paused',
      relay_claims: [{ state: 'claimed' }],
    })
    const trace = (await fs.readFile(join(fixture.outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'qpo', 'trace.jsonl'), 'utf8'))
      .trim().split('\n').map(JSON.parse)
    expect(trace).toContainEqual(expect.objectContaining({ kind: 'llm', lifecycle: 'dispatched' }))
  })
})
