import { createHash } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createProductionQpoRuntime } from '../../lib/campaign/productionQpoRuntime.mjs'
import { OrchestratorSpawnSignal, runSingleAgent } from '../../../../scripts/lib/spawnAgents.mjs'

const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 })
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonical = value => `${JSON.stringify(value, null, 2)}\n`
const roots = []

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
  const manifestPath = join(sourceRoot, 'manifest.json')
  const knowledgeRoot = join(root, 'knowledge')
  const receiptPath = join(root, 'orchestrator-receipt.json')
  await fs.mkdir(sourceRoot, { recursive: true })
  await fs.mkdir(knowledgeRoot, { recursive: true })
  await fs.writeFile(sourcePath, 'approved')
  await fs.writeFile(join(knowledgeRoot, 'knowledge.md'), '# frozen\n')
  const qpoCommit = 'b'.repeat(40)
  const manifest = {
    manifest_path: manifestPath,
    feature_id: identity.case_id,
    lane: identity.lane,
    trial: identity.trial,
    as_of: '2026-08-01T00:00:00.000Z',
    qpo_commit: qpoCommit,
    source_root: sourceRoot,
    families: {
      jira: {
        status: 'frozen',
        files: [{ source_path: 'jira.json', sha256: sha(Buffer.from('approved')), byte_size: 8 }],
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
  const workspace = vi.fn(async ({ publishWorkspaceReady }) => {
    await fs.mkdir(workspaceKnowledgePath, { recursive: true })
    const prepared = { workspacePath, knowledgePath: workspaceKnowledgePath, baselinePath }
    await publishWorkspaceReady({ workspace: prepared })
    return prepared
  })
  const execute = vi.fn(async () => ({ state: 'completed' }))
  const createRuntime = ({ afterDestination = async () => {}, afterLaneValidatedBoundary = async () => {}, executeQpoBoundary = execute, approvedInputs = approved } = {}) => createProductionQpoRuntime({
    outputRoot,
    repoRoot: root,
    readApprovedInputs: async () => approvedInputs,
    createWorkspaceBoundary: workspace,
    executeQpoBoundary,
    materializationFs: fs,
    materializationPublisherHooks: { afterDestination },
    afterLaneValidatedBoundary,
    allowLegacyFixture: true,
  })
  return {
    root, outputRoot, sourcePath, receiptPath, knowledgeRoot, workspace, execute, approved, createRuntime,
    materializedSourcePath: join(outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'approved-inputs', 'jira.json'),
    materializationReceiptPath: join(outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'approved-inputs', 'materialization.receipt.json'),
  }
}

afterEach(() => Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))))

const invoke = (runtime, method) => runtime[method]({ identity, ...(method === 'resumeQpo' ? { resumeIdentity: identity } : {}) })

describe('production QPO approval and materialization gate', () => {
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
