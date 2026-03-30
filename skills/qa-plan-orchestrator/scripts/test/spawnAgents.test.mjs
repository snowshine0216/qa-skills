import { describe, it, expect } from 'vitest'

// Unit-test the buildOrchManifest shape via the exported runSingleAgent in orchestrator mode.
// We test the manifest JSON structure directly since buildOrchManifest is private.
// We reach it by mocking the bridge to 'orchestrator' and catching OrchestratorSpawnSignal.

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runSingleAgent, OrchestratorSpawnSignal, requireOrchestratorBridge } from '../lib/spawnAgents.mjs'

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
  it('omits agentName when not provided', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spawn-agents-test-'))
    try {
      const manifest = await captureManifest('phase4a', 'do stuff', join(dir, 'phase4a_output.md'), { phaseId: 'phase4a' })
      expect(manifest.requests[0].openclaw).not.toHaveProperty('agentName')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('includes agentName when opts.agentName is provided', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spawn-agents-test-'))
    try {
      const manifest = await captureManifest('phase5a', 'review task', join(dir, 'phase5a_review_output.md'), { phaseId: 'phase5a', agentName: 'qa-reviewer' })
      expect(manifest.requests[0].openclaw.agentName).toBe('qa-reviewer')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('includes output_draft_path in args when opts.outputDraftPath is provided', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spawn-agents-test-'))
    try {
      const manifest = await captureManifest('phase5a', 'review task', join(dir, 'phase5a_review_output.md'), { phaseId: 'phase5a', agentName: 'qa-reviewer', outputDraftPath: join(dir, 'drafts', 'qa_plan_phase5a_r1.md') })
      expect(manifest.requests[0].openclaw.args.output_draft_path).toBe(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('omits output_draft_path when not provided', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spawn-agents-test-'))
    try {
      const manifest = await captureManifest('phase4a', 'do stuff', join(dir, 'phase4a_output.md'), { phaseId: 'phase4a' })
      expect(manifest.requests[0].openclaw.args).not.toHaveProperty('output_draft_path')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('preserves args regardless of agentName', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spawn-agents-test-'))
    try {
      const manifest = await captureManifest('phase5b', 'checkpoint review', join(dir, 'phase5b_review_output.md'), { phaseId: 'phase5b', agentName: 'qa-reviewer' })
      expect(manifest.requests[0].openclaw.args.task).toBe('checkpoint review')
      expect(manifest.requests[0].openclaw.args.mode).toBe('run')
      expect(manifest.requests[0].openclaw.args.runtime).toBe('subagent')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('requireOrchestratorBridge', () => {
  it('throws when bridge is not orchestrator', () => {
    process.env.SPAWN_BRIDGE = 'claude'
    try {
      expect(() => requireOrchestratorBridge('phase5a')).toThrow('SPAWN_BRIDGE=orchestrator')
      expect(() => requireOrchestratorBridge('phase5a')).toThrow('phase5a')
    } finally {
      delete process.env.SPAWN_BRIDGE
    }
  })

  it('does not throw when bridge is orchestrator', () => {
    process.env.SPAWN_BRIDGE = 'orchestrator'
    try {
      expect(() => requireOrchestratorBridge('phase5a')).not.toThrow()
    } finally {
      delete process.env.SPAWN_BRIDGE
    }
  })
})
