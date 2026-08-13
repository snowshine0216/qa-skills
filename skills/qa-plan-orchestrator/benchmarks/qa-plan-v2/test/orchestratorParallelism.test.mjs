// The eval fan-out guard.
//
// This file used to pin BOTH halves of a two-mode dispatcher: an inline mode
// that ran agents strictly serially (asserted via a concurrency counter, so a
// `Promise.all` wrapper could not pass itself off as parallelism), and the
// orchestrator mode that emits ONE manifest for the whole fan-out.
//
// The inline mode is gone (CLAUDE.md "Spawn Bridge"), and with it the only way
// an eval fan-out could silently serialize. What is left to protect is the
// property that actually delivers the parallelism: a single manifest naming
// EVERY agent, emitted once, rather than one dispatch per agent.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { runSourceFamilyAgents, OrchestratorSpawnSignal } from '../../../scripts/lib/spawnAgents.mjs'

const agentSpecs = (dir, ids) => ids.map((agentId) => ({
  agentId,
  prompt: agentId,
  outputFile: join(dir, `${agentId}.json`),
  agentName: 'qa-plan-eval-case-runner',
}))

describe('orchestrator parallelism guard', () => {
  it('emits ONE manifest naming every agent, so the fan-out can run in parallel', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'qpo-orch-parallel-'))
    try {
      const agents = agentSpecs(tempDir, ['case-a', 'case-b', 'case-c'])

      const signal = await runSourceFamilyAgents(agents).then(
        () => { throw new Error('expected an OrchestratorSpawnSignal') },
        (err) => err,
      )

      expect(signal).toBeInstanceOf(OrchestratorSpawnSignal)
      const manifest = JSON.parse(readFileSync(signal.manifestPath, 'utf8'))
      // One manifest, three requests — NOT three manifests. A per-agent manifest
      // would serialize the fan-out no matter how the caller dispatches it.
      expect(manifest.requests).toHaveLength(3)
      expect(manifest.requests.map((r) => r.dispatch.args.label)).toEqual(['case-a', 'case-b', 'case-c'])
      for (const request of manifest.requests) {
        expect(request.dispatch.agentName).toBe('qa-plan-eval-case-runner')
        expect(request.dispatch.args.output_file).toBeTruthy()
      }
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it('returns every agent output on resume, without re-emitting a manifest', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'qpo-orch-parallel-resume-'))
    try {
      const agents = agentSpecs(tempDir, ['case-a', 'case-b'])
      // The dispatched subagents wrote their outputs during the pause.
      for (const agent of agents) writeFileSync(agent.outputFile, `${agent.agentId} done`)

      const results = await runSourceFamilyAgents(agents)

      expect(results).toHaveLength(2)
      expect(results.every((r) => r.status === 'completed')).toBe(true)
      expect(results.map((r) => r.output)).toEqual(['case-a done', 'case-b done'])
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it('re-dispatches the whole fan-out when even one output is still missing', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'qpo-orch-parallel-partial-'))
    try {
      const agents = agentSpecs(tempDir, ['case-a', 'case-b'])
      writeFileSync(agents[0].outputFile, 'case-a done')

      await expect(runSourceFamilyAgents(agents)).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })
})
