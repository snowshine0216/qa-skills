import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { OrchestratorSpawnSignal, runSourceFamilyAgents, runSingleAgent } from './spawnAgents.mjs'

describe('OrchestratorSpawnSignal', () => {
  it('is an Error subclass with manifestPath property', () => {
    const sig = new OrchestratorSpawnSignal('/tmp/test-manifest.json')
    expect(sig).toBeInstanceOf(Error)
    expect(sig).toBeInstanceOf(OrchestratorSpawnSignal)
    expect(sig.manifestPath).toBe('/tmp/test-manifest.json')
    expect(sig.message).toBe('SPAWN_MANIFEST: /tmp/test-manifest.json')
  })
})

describe('runSourceFamilyAgents — orchestrator mode', () => {
  let tmpDir
  const origBridge = process.env.SPAWN_BRIDGE

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'spawn-test-'))
    process.env.SPAWN_BRIDGE = 'orchestrator'
  })

  afterEach(async () => {
    if (origBridge === undefined) {
      delete process.env.SPAWN_BRIDGE
    } else {
      process.env.SPAWN_BRIDGE = origBridge
    }
    await rm(tmpDir, { recursive: true, force: true })
  })

  it('throws OrchestratorSpawnSignal when SPAWN_BRIDGE=orchestrator', async () => {
    const agents = [
      { agentId: 'agent-a', prompt: 'Prompt A', outputFile: join(tmpDir, 'a.md') },
      { agentId: 'agent-b', prompt: 'Prompt B', outputFile: join(tmpDir, 'b.md') },
    ]
    await expect(runSourceFamilyAgents(agents)).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('writes a valid openclaw manifest file with 2 requests', async () => {
    const agents = [
      { agentId: 'agent-a', prompt: 'Prompt A', outputFile: join(tmpDir, 'a.md') },
      { agentId: 'agent-b', prompt: 'Prompt B', outputFile: join(tmpDir, 'b.md') },
    ]
    let signal
    try {
      await runSourceFamilyAgents(agents)
    } catch (err) {
      signal = err
    }
    expect(signal).toBeInstanceOf(OrchestratorSpawnSignal)

    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(manifest.requests).toHaveLength(2)
    expect(manifest.requests[0].openclaw.args.task).toBe('Prompt A')
    expect(manifest.requests[0].openclaw.args.label).toBe('agent-a')
    expect(manifest.requests[0].openclaw.args.output_file).toBe(join(tmpDir, 'a.md'))
    expect(manifest.requests[0].openclaw.args.mode).toBe('run')
    expect(manifest.requests[0].openclaw.args.runtime).toBe('subagent')
  })
})

describe('runSingleAgent — orchestrator mode', () => {
  let tmpDir
  const origBridge = process.env.SPAWN_BRIDGE

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'spawn-test-'))
    process.env.SPAWN_BRIDGE = 'orchestrator'
  })

  afterEach(async () => {
    if (origBridge === undefined) {
      delete process.env.SPAWN_BRIDGE
    } else {
      process.env.SPAWN_BRIDGE = origBridge
    }
    await rm(tmpDir, { recursive: true, force: true })
  })

  it('throws OrchestratorSpawnSignal with phaseId prefix in manifest filename', async () => {
    const outputFile = join(tmpDir, 'out.md')
    let signal
    try {
      await runSingleAgent('my-agent', 'Test prompt', outputFile, { phaseId: 'phase3' })
    } catch (err) {
      signal = err
    }
    expect(signal).toBeInstanceOf(OrchestratorSpawnSignal)
    expect(signal.manifestPath).toContain('.orch-phase3-my-agent-manifest.json')

    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].openclaw.args.task).toBe('Test prompt')
    expect(manifest.requests[0].openclaw.args.label).toBe('my-agent')
    expect(manifest.requests[0].openclaw.args.output_file).toBe(outputFile)
  })
})

describe('runSourceFamilyAgents — non-orchestrator mode (regression guard)', () => {
  const origBridge = process.env.SPAWN_BRIDGE

  beforeEach(() => {
    // Use stub bridge to avoid invoking real CLI (claude/codex) which would hang in CI
    process.env.SPAWN_BRIDGE = 'stub'
  })

  afterEach(() => {
    if (origBridge === undefined) {
      delete process.env.SPAWN_BRIDGE
    } else {
      process.env.SPAWN_BRIDGE = origBridge
    }
  })

  it('does NOT throw OrchestratorSpawnSignal when SPAWN_BRIDGE is not orchestrator', async () => {
    // With SPAWN_BRIDGE=stub, callBridge() is called but returns immediately.
    // The function resolves (returns results array) or rejects with a non-OrchestratorSpawnSignal error.
    // Either way, OrchestratorSpawnSignal must NOT be thrown.
    const agents = [{ agentId: 'agent-a', prompt: 'Prompt', outputFile: '/tmp/out.md' }]
    let threw = null
    try {
      await runSourceFamilyAgents(agents)
    } catch (err) {
      threw = err
    }
    expect(threw).not.toBeInstanceOf(OrchestratorSpawnSignal)
  })
})
