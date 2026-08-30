import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'

// Unit-test the buildOrchManifest shape via the exported runSingleAgent. We test
// the manifest JSON structure directly since buildOrchManifest is private, and
// reach it by catching the OrchestratorSpawnSignal every dispatch throws.

import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runSingleAgent, runSourceFamilyAgents, OrchestratorSpawnSignal } from '../lib/spawnAgents.mjs'

async function captureManifest(agentId, prompt, outputFile, opts = {}) {
  const prev = process.env.SPAWN_BRIDGE
  process.env.SPAWN_BRIDGE = 'orchestrator'
  try {
    await runSingleAgent(agentId, prompt, outputFile, opts)
    throw new Error('Expected OrchestratorSpawnSignal to be thrown')
  } catch (err) {
    if (!(err instanceof OrchestratorSpawnSignal)) throw err
    const raw = await readFile(err.manifestPath, 'utf8')
    return JSON.parse(raw)
  } finally {
    if (prev === undefined) {
      delete process.env.SPAWN_BRIDGE
    } else {
      process.env.SPAWN_BRIDGE = prev
    }
  }
}

describe('buildOrchManifest — agentName field', () => {
  it('refuses to build a manifest at all when agentName is not provided', async () => {
    // This case used to assert that the manifest simply omitted the field. It
    // is now unreachable: an anonymous dispatch loses both its trace attribution
    // and its model pin, so assertAgentIdentity refuses it before any manifest
    // is written. See scripts/lib/spawn/assertAgentIdentity.mjs.
    const dir = await mkdtemp(join(tmpdir(), 'spawn-agents-test-'))
    try {
      await expect(
        captureManifest('phase4a', 'do stuff', join(dir, 'phase4a_output.md'), { phaseId: 'phase4a' })
      ).rejects.toThrow(/HALT_AGENT_IDENTITY_UNRESOLVED/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('includes agentName when opts.agentName is provided', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spawn-agents-test-'))
    try {
      const manifest = await captureManifest('phase5a', 'review task', join(dir, 'phase5a_review_output.md'), { phaseId: 'phase5a', agentName: 'qa-reviewer' })
      expect(manifest.requests[0].dispatch.agentName).toBe('qa-reviewer')
      expect(manifest.requests[0]).not.toHaveProperty('openclaw')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('includes output_draft_path in args when opts.outputDraftPath is provided', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spawn-agents-test-'))
    try {
      const manifest = await captureManifest('phase5a', 'review task', join(dir, 'phase5a_review_output.md'), { phaseId: 'phase5a', agentName: 'qa-reviewer', outputDraftPath: join(dir, 'drafts', 'qa_plan_phase5a_r1.md') })
      expect(manifest.requests[0].dispatch.args.output_draft_path).toBe(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('omits output_draft_path when not provided', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spawn-agents-test-'))
    try {
      const manifest = await captureManifest('phase4a', 'do stuff', join(dir, 'phase4a_output.md'), { phaseId: 'phase4a', agentName: 'qa-subcategory-drafter' })
      expect(manifest.requests[0].dispatch.args).not.toHaveProperty('output_draft_path')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('preserves args regardless of agentName', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spawn-agents-test-'))
    try {
      const manifest = await captureManifest('phase5b', 'checkpoint review', join(dir, 'phase5b_review_output.md'), { phaseId: 'phase5b', agentName: 'qa-reviewer' })
      expect(manifest.requests[0].dispatch.args.task).toBe('checkpoint review')
      expect(manifest.requests[0].dispatch.args.mode).toBe('run')
      expect(manifest.requests[0].dispatch.args.runtime).toBe('subagent')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})


// ─────────────────────────────────────────────────────────────────────────────
// Merged from the colocated lib/spawnAgents.test.mjs (directory-restructure
// stage 1, commit 3) — same import surface, different scenarios.
// ─────────────────────────────────────────────────────────────────────────────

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
      { agentId: 'agent-a', agentName: 'qa-evidence-jira', prompt: 'Prompt A', outputFile: join(tmpDir, 'a.md') },
      { agentId: 'agent-b', agentName: 'qa-evidence-github', prompt: 'Prompt B', outputFile: join(tmpDir, 'b.md') },
    ]
    await expect(runSourceFamilyAgents(agents)).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('writes a valid dispatch manifest file with 2 requests', async () => {
    const agents = [
      { agentId: 'agent-a', agentName: 'qa-evidence-jira', prompt: 'Prompt A', outputFile: join(tmpDir, 'a.md') },
      { agentId: 'agent-b', agentName: 'qa-evidence-github', prompt: 'Prompt B', outputFile: join(tmpDir, 'b.md') },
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
    expect(manifest.requests[0].dispatch.args.task).toBe('Prompt A')
    expect(manifest.requests[0].dispatch.args.label).toBe('agent-a')
    expect(manifest.requests[0].dispatch.args.output_file).toBe(join(tmpDir, 'a.md'))
    expect(manifest.requests[0].dispatch.args.mode).toBe('run')
    expect(manifest.requests[0].dispatch.args.runtime).toBe('subagent')
  })

  it('keeps phase-specific fan-out manifests distinct in one output directory', async () => {
    const dispatch = async (phaseId, agentId, prompt) => {
      try {
        await runSourceFamilyAgents(
          [{
            agentId,
            agentName: 'qa-evidence-jira',
            prompt,
            outputFile: join(tmpDir, `${agentId}.md`),
          }],
          { phaseId }
        )
      } catch (error) {
        if (error instanceof OrchestratorSpawnSignal) return error.manifestPath
        throw error
      }
      throw new Error('Expected OrchestratorSpawnSignal to be thrown')
    }

    const phase1Manifest = await dispatch('phase1', 'jira-source', 'Phase 1 request')
    const phase4cManifest = await dispatch('phase4c', 'compression-auditor', 'Phase 4c request')

    expect(phase1Manifest).toBe(join(tmpDir, '.orch-phase1-manifest.json'))
    expect(phase4cManifest).toBe(join(tmpDir, '.orch-phase4c-manifest.json'))
    expect(phase1Manifest).not.toBe(phase4cManifest)

    const phase1 = JSON.parse(await readFile(phase1Manifest, 'utf8'))
    const phase4c = JSON.parse(await readFile(phase4cManifest, 'utf8'))
    expect(phase1.requests[0].dispatch.args.task).toBe('Phase 1 request')
    expect(phase4c.requests[0].dispatch.args.task).toBe('Phase 4c request')
  })

  it('reuses existing output files and does not emit a manifest', async () => {
    const aPath = join(tmpDir, 'a.md')
    const bPath = join(tmpDir, 'b.md')
    await writeFile(aPath, 'done A\n', 'utf8')
    await writeFile(bPath, 'done B\n', 'utf8')

    const results = await runSourceFamilyAgents([
      { agentId: 'agent-a', agentName: 'qa-evidence-jira', prompt: 'Prompt A', outputFile: aPath },
      { agentId: 'agent-b', agentName: 'qa-evidence-github', prompt: 'Prompt B', outputFile: bPath },
    ], { phaseId: 'phase4a' })

    expect(results).toHaveLength(2)
    expect(results[0].status).toBe('completed')
    expect(results[0].output).toContain('done A')
    expect(results[1].status).toBe('completed')
    expect(results[1].output).toContain('done B')
    const usage = JSON.parse(await readFile(`${aPath}.usage.json`, 'utf8'))
    expect(usage).toMatchObject({ schema_version: 1, source: 'estimated' })
    expect(usage.output_tokens).toBeGreaterThan(0)
  })

  it('preserves a valid exact usage sidecar beside a cached fragment', async () => {
    const outputFile = join(tmpDir, 'exact.md')
    const exact = {
      schema_version: 1, source: 'exact', input_tokens: 100, output_tokens: 200,
      cache_read_tokens: 25, cache_creation_tokens: 5,
    }
    await writeFile(outputFile, 'completed fragment\n', 'utf8')
    await writeFile(`${outputFile}.usage.json`, `${JSON.stringify(exact)}\n`, 'utf8')

    await runSourceFamilyAgents([
      { agentId: 'agent-exact', agentName: 'qa-evidence-jira', prompt: 'Prompt', outputFile },
    ], { phaseId: 'phase4a' })

    expect(JSON.parse(await readFile(`${outputFile}.usage.json`, 'utf8'))).toEqual(exact)
  })

  it('replaces a malformed cached usage sidecar with a valid estimate', async () => {
    const outputFile = join(tmpDir, 'malformed.md')
    await writeFile(outputFile, 'completed fragment with enough content to estimate\n', 'utf8')
    await writeFile(`${outputFile}.usage.json`, `${JSON.stringify({
      schema_version: 1, source: 'exact', input_tokens: 0, output_tokens: 0,
      cache_read_tokens: 0, cache_creation_tokens: 0,
    })}\n`, 'utf8')

    await runSourceFamilyAgents([
      { agentId: 'agent-malformed', agentName: 'qa-evidence-jira', prompt: 'Prompt', outputFile },
    ], { phaseId: 'phase4a' })

    const replacement = JSON.parse(await readFile(`${outputFile}.usage.json`, 'utf8'))
    expect(replacement).toMatchObject({ schema_version: 1, source: 'estimated' })
    expect(replacement.output_tokens).toBeGreaterThan(0)
  })

  it('adds usage sidecars to non-Phase-4a fan-outs on completion', async () => {
    const outputFile = join(tmpDir, 'phase1.md')
    await writeFile(outputFile, 'completed evidence output\n', 'utf8')

    await runSourceFamilyAgents([
      { agentId: 'agent-phase1', agentName: 'qa-evidence-jira', prompt: 'Prompt', outputFile },
    ], { phaseId: 'phase1' })

    const usage = JSON.parse(await readFile(`${outputFile}.usage.json`, 'utf8'))
    expect(usage).toMatchObject({ schema_version: 1, source: 'estimated' })
    expect(usage.output_tokens).toBeGreaterThan(0)
  })

  it('dispatches only missing outputs when clean siblings are already cached', async () => {
    const aPath = join(tmpDir, 'a.md')
    const bPath = join(tmpDir, 'b.md')
    await writeFile(aPath, 'clean cached shard\n', 'utf8')

    let signal
    try {
      await runSourceFamilyAgents([
        { agentId: 'agent-a', agentName: 'qa-evidence-jira', prompt: 'Prompt A', outputFile: aPath },
        { agentId: 'agent-b', agentName: 'qa-evidence-github', prompt: 'Prompt B', outputFile: bPath },
      ])
    } catch (error) {
      signal = error
    }

    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].dispatch.args.label).toBe('agent-b')
    expect(manifest.requests[0].dispatch.args.output_file).toBe(bPath)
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
      await runSingleAgent('my-agent', 'Test prompt', outputFile, { phaseId: 'phase3', agentName: 'qa-coverage-mapper' })
    } catch (err) {
      signal = err
    }
    expect(signal).toBeInstanceOf(OrchestratorSpawnSignal)
    expect(signal.manifestPath).toContain('.orch-phase3-my-agent-manifest.json')

    const manifest = JSON.parse(await readFile(signal.manifestPath, 'utf8'))
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].dispatch.args.task).toBe('Test prompt')
    expect(manifest.requests[0].dispatch.args.label).toBe('my-agent')
    expect(manifest.requests[0].dispatch.args.output_file).toBe(outputFile)
    expect(manifest.requests[0].dispatch.args.dispatch_receipt_path).toBe(`${outputFile}.dispatch-receipt.json`)
  })

  it('records a canonical QPO relay manifest with its current digest before pausing', async () => {
    const outputFile = join(tmpDir, 'relay.md')
    const relayIdentity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
    await writeFile(join(tmpDir, 'cost_events.jsonl'), `${JSON.stringify({ kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-08-09T00:00:00.000Z', lifecycle: 'open' })}\n`)
    let signal
    try {
      await runSingleAgent('relay-child', 'relay task', outputFile, { phaseId: 'phase4a', runDir: tmpDir, agentName: 'qa-coverage-mapper', relayIdentity })
    } catch (error) { signal = error }
    expect(signal).toBeInstanceOf(OrchestratorSpawnSignal)
    const bytes = await readFile(signal.manifestPath)
    const manifest = JSON.parse(String(bytes))
    const trace = (await readFile(join(tmpDir, 'trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)

    expect(manifest).toMatchObject({ qpo_run_dir: await realpath(tmpDir), status: 'pending', identity: relayIdentity })
    expect(trace).toContainEqual(expect.objectContaining({ kind: 'llm', lifecycle: 'dispatched', manifest_path: signal.manifestPath, manifest_digest: createHash('sha256').update(bytes).digest('hex') }))
  })

  it('writes a single-agent manifest at the caller-owned canonical path', async () => {
    const outputFile = join(tmpDir, 'external', 'relay.md')
    const manifestPath = join(tmpDir, '.orch-phase7-wiki-compile-manifest.json')
    let signal
    try {
      await runSingleAgent('wiki-compile', 'compile task', outputFile, {
        phaseId: 'phase7',
        runDir: tmpDir,
        agentName: 'qa-wiki-compiler',
        manifestPath,
      })
    } catch (error) { signal = error }

    expect(signal).toBeInstanceOf(OrchestratorSpawnSignal)
    expect(signal.manifestPath).toBe(manifestPath)
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.args.output_file).toBe(outputFile)
  })

  it('reuses an existing single-agent output and does not emit a manifest', async () => {
    const outputFile = join(tmpDir, 'out.md')
    await writeFile(outputFile, 'precomputed output\n', 'utf8')

    const result = await runSingleAgent('my-agent', 'Test prompt', outputFile, { phaseId: 'phase3', agentName: 'qa-coverage-mapper' })
    expect(result.status).toBe('completed')
    expect(result.output).toContain('precomputed output')
  })
})

describe('orchestrator prompt sidecar', () => {
  let tmpDir
  const origBridge = process.env.SPAWN_BRIDGE

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'spawn-prompt-sidecar-'))
    process.env.SPAWN_BRIDGE = 'orchestrator'
  })

  afterEach(async () => {
    if (origBridge === undefined) delete process.env.SPAWN_BRIDGE
    else process.env.SPAWN_BRIDGE = origBridge
    await rm(tmpDir, { recursive: true, force: true })
  })

  it('runSingleAgent writes <outputFile>.prompt.txt so cost-tracker can estimate input tokens', async () => {
    const outputFile = join(tmpDir, 'phase6_output.md')
    try {
      await runSingleAgent('phase6-agent', 'The orchestrator dispatched prompt body', outputFile, { phaseId: 'phase6', agentName: 'qa-quality-refactor' })
    } catch (err) {
      if (!(err instanceof OrchestratorSpawnSignal)) throw err
    }
    const promptSidecar = await readFile(`${outputFile}.prompt.txt`, 'utf8')
    expect(promptSidecar).toBe('The orchestrator dispatched prompt body')
  })

  it('runSourceFamilyAgents writes a prompt sidecar per agent', async () => {
    const aPath = join(tmpDir, 'a.md')
    const bPath = join(tmpDir, 'b.md')
    try {
      await runSourceFamilyAgents([
        { agentId: 'agent-a', agentName: 'qa-evidence-jira', prompt: 'Prompt A body', outputFile: aPath },
        { agentId: 'agent-b', agentName: 'qa-evidence-github', prompt: 'Prompt B body', outputFile: bPath },
      ])
    } catch (err) {
      if (!(err instanceof OrchestratorSpawnSignal)) throw err
    }
    expect(await readFile(`${aPath}.prompt.txt`, 'utf8')).toBe('Prompt A body')
    expect(await readFile(`${bPath}.prompt.txt`, 'utf8')).toBe('Prompt B body')
  })
})

describe('runSourceFamilyAgents — non-orchestrator mode (regression guard)', () => {
  let tmpDir
  const origBridge = process.env.SPAWN_BRIDGE

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'spawn-test-'))
    // Use stub bridge to avoid invoking real CLI (claude/codex) which would hang in CI
    process.env.SPAWN_BRIDGE = 'stub'
  })

  afterEach(async () => {
    if (origBridge === undefined) {
      delete process.env.SPAWN_BRIDGE
    } else {
      process.env.SPAWN_BRIDGE = origBridge
    }
    await rm(tmpDir, { recursive: true, force: true })
  })

  it('does NOT throw OrchestratorSpawnSignal when SPAWN_BRIDGE is not orchestrator', async () => {
    // With SPAWN_BRIDGE=stub, callBridge() is called but returns immediately.
    // The function resolves (returns results array) or rejects with a non-OrchestratorSpawnSignal error.
    // Either way, OrchestratorSpawnSignal must NOT be thrown.
    const outputFile = join(tmpDir, 'a.md')
    await writeFile(outputFile, 'cached output\n', 'utf8')

    const results = await runSourceFamilyAgents([
      {
        agentId: 'agent-a',
        agentName: 'qa-evidence-jira',
        prompt: 'Prompt',
        outputFile,
      },
    ])

    expect(results).toMatchObject([
      {
        agentId: 'agent-a',
        outputFile,
        status: 'completed',
        output: 'cached output\n',
      },
    ])
  })
})
