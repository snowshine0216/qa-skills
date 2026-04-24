import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const mocks = vi.hoisted(() => ({
  callBridge: vi.fn(),
  resolveBridge: vi.fn(),
}))

vi.mock('../../../../../lib/spawn-bridge.mjs', () => ({
  callBridge: mocks.callBridge,
  resolveBridge: mocks.resolveBridge,
}))

import { runSourceFamilyAgents, OrchestratorSpawnSignal } from '../../../scripts/lib/spawnAgents.mjs'

describe('orchestrator parallelism guard', () => {
  beforeEach(() => {
    mocks.callBridge.mockReset()
    mocks.resolveBridge.mockReset()
  })

  afterEach(() => {
    delete process.env.SPAWN_BRIDGE
  })

  it('serializes non-orchestrator bridge execution instead of pretending Promise.all is parallel', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'qpo-orch-parallel-'))
    try {
      mocks.resolveBridge.mockReturnValue('claude')

      let active = 0
      let maxActive = 0
      mocks.callBridge.mockImplementation(async (prompt) => {
        active += 1
        maxActive = Math.max(maxActive, active)
        await new Promise((resolve) => setTimeout(resolve, 10))
        active -= 1
        return `${prompt} done`
      })

      const agents = ['case-a', 'case-b', 'case-c'].map((agentId) => ({
        agentId,
        prompt: agentId,
        outputFile: join(tempDir, `${agentId}.json`),
      }))

      const results = await runSourceFamilyAgents(agents)

      expect(results).toHaveLength(3)
      expect(maxActive).toBe(1)
      expect(readFileSync(join(tempDir, 'case-a.json'), 'utf8')).toContain('case-a done')
      expect(readFileSync(join(tempDir, 'case-b.json'), 'utf8')).toContain('case-b done')
      expect(readFileSync(join(tempDir, 'case-c.json'), 'utf8')).toContain('case-c done')
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it('still emits a single manifest for orchestrator fan-out', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'qpo-orch-parallel-'))
    try {
      mocks.resolveBridge.mockReturnValue('orchestrator')
      const agents = ['case-a', 'case-b'].map((agentId) => ({
        agentId,
        prompt: agentId,
        outputFile: join(tempDir, `${agentId}.json`),
        agentName: 'qa-plan-eval-case-runner',
      }))

      await expect(runSourceFamilyAgents(agents)).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })
})
