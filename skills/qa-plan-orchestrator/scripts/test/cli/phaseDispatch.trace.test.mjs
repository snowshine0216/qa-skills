// S3: dispatchPhase now brackets the routing table with a stage trace. The
// header on phaseDispatch.mjs says no try/catch wraps the dispatch, because a
// catch that CONVERTS a throw would classify every OrchestratorSpawnSignal — a
// normal spawn pause, which runPhase.mjs turns into SPAWN_MANIFEST + exit 0 —
// as a phase failure. The catch added here observes and rethrows the identical
// value; these tests are what hold that line.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../../lib/spawn/runSpawnPhase.mjs', () => ({ runSpawnPhase: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/phase0/runPhase0.mjs', () => ({ runPhase0: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/final/phase7Finalization.mjs', () => ({ runPhase7: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/runPhase0_5.mjs', () => ({ runPhase0_5: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/runPhase2_5.mjs', () => ({ runPhase2_5: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/runPhase4_5.mjs', () => ({ runPhase4_5: vi.fn().mockResolvedValue(undefined) }))

const { dispatchPhase } = await import('../../lib/cli/phaseDispatch.mjs')
const { runSpawnPhase } = await import('../../lib/spawn/runSpawnPhase.mjs')
const { OrchestratorSpawnSignal } = await import('../../lib/spawnAgents.mjs')

const FEATURE_ID = 'BCIN-DISPATCH-TRACE'

function makeRunDir() {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-dispatch-trace-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  return runDir
}

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const lifecycles = (runDir) => readTrace(runDir).filter((r) => r.kind === 'stage').map((r) => r.lifecycle)

async function withRunDir(fn) {
  const runDir = makeRunDir()
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

describe('dispatchPhase — a stage record per dispatched phase', () => {
  afterEach(() => vi.clearAllMocks())

  // phase2 is absent on purpose: its handler is local to phaseDispatch.mjs and
  // does real artifact-lookup I/O, so it is covered in phaseTrace.test.mjs
  // instead of being faked here.
  it.each(['phase0', 'phase0_5', 'phase2_5', 'phase1', 'phase4a', 'phase4_5', 'phase6', 'phase7'])(
    '%s writes open then close',
    async (phaseId) => {
      await withRunDir(async (runDir) => {
        await dispatchPhase(phaseId, FEATURE_ID, runDir, true)
        expect(lifecycles(runDir)).toEqual(['open', 'close'])
        expect(readTrace(runDir).every((r) => r.stage === phaseId)).toBe(true)
      })
    },
  )

  it('a phase that throws gets a fail row and the SAME error still propagates', async () => {
    await withRunDir(async (runDir) => {
      const boom = new Error('spawn phase exploded')
      runSpawnPhase.mockRejectedValueOnce(boom)
      await expect(dispatchPhase('phase4a', FEATURE_ID, runDir, false)).rejects.toBe(boom)
      expect(lifecycles(runDir)).toEqual(['open', 'fail'])
    })
  })

  // The whole point of landmine (a). runPhase.mjs:44 turns this into
  // SPAWN_MANIFEST + exit 0; a fail row here would libel every normal spawn.
  it('OrchestratorSpawnSignal produces NO fail row and rethrows the identical signal', async () => {
    await withRunDir(async (runDir) => {
      const signal = new OrchestratorSpawnSignal('/tmp/manifest.json')
      runSpawnPhase.mockRejectedValueOnce(signal)
      await expect(dispatchPhase('phase4a', FEATURE_ID, runDir, false)).rejects.toBe(signal)
      expect(lifecycles(runDir)).toEqual(['open'])
      expect(readTrace(runDir).filter((r) => r.kind === 'step').map((r) => r.name)).toEqual(['spawn_pause'])
    })
  })

  it('an unsupported phase still throws its original message', async () => {
    await withRunDir(async (runDir) => {
      await expect(dispatchPhase('phase-nope', FEATURE_ID, runDir, false))
        .rejects.toThrow('Unsupported phase: phase-nope')
    })
  })

  it('routing is unchanged: the traced dispatch still calls the right handler once', async () => {
    await withRunDir(async (runDir) => {
      await dispatchPhase('phase5b', FEATURE_ID, runDir, false)
      expect(runSpawnPhase).toHaveBeenCalledTimes(1)
      expect(runSpawnPhase).toHaveBeenCalledWith(FEATURE_ID, runDir, 'phase5b')
    })
  })
})
