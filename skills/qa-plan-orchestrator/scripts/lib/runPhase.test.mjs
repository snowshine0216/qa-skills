import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { OrchestratorSpawnSignal } from './spawnAgents.mjs'

// Test the OrchestratorSpawnSignal propagation through runPhaseCli's outer catch.
// Strategy: mock runSourceFamilyAgents (the spawn function) to throw OrchestratorSpawnSignal,
// then spy on process.stdout.write and process.exit to verify the catch handler behavior.

vi.mock('./spawnAgents.mjs', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    // runSourceFamilyAgents will be overridden per-test via vi.mocked()
  }
})

describe('runPhaseCli — OrchestratorSpawnSignal outer catch', () => {
  let exitSpy
  let stdoutSpy

  beforeEach(() => {
    exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      // Prevent actual process exit; throw so async chain stops
      throw new Error('process.exit called')
    })
    stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('emits SPAWN_MANIFEST to stdout and calls process.exit(0) when OrchestratorSpawnSignal is thrown', async () => {
    // Import the module under test and the spawn module (mocked)
    const { runPhaseCli } = await import('../test/runPhase.mjs')
    const spawnModule = await import('./spawnAgents.mjs')

    // Make the spawn function throw OrchestratorSpawnSignal with a known manifest path
    const testManifestPath = '/tmp/test-orch-manifest.json'
    vi.spyOn(spawnModule, 'runSourceFamilyAgents').mockRejectedValue(
      new OrchestratorSpawnSignal(testManifestPath)
    )

    // runPhaseCli will call process.exit — we mock it to throw so the test can catch it
    await expect(
      runPhaseCli(['phase1', 'TEST-123', '/tmp/test-rundir'])
    ).rejects.toThrow('process.exit called')

    // Verify the signal was emitted to stdout
    const writeCalls = stdoutSpy.mock.calls.map((c) => c[0])
    expect(writeCalls.some((s) => s === `SPAWN_MANIFEST: ${testManifestPath}\n`)).toBe(true)

    // Verify process.exit(0) was called — not exit(1)
    expect(exitSpy).toHaveBeenCalledWith(0)
  })
})
