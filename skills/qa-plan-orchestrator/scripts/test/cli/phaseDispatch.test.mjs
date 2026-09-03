// Mirrored leaf test for scripts/lib/cli/phaseDispatch.mjs (batch-8,
// spawn/CLI domain seam). dispatchPhase is the phase-id -> handler routing
// table runPhaseCli's outer try wraps; a copy-paste error here (e.g. phase4c
// silently routed to the phase4a handler) would misroute an entire phase
// while every individual handler's own tests stay green. This test proves
// the wiring itself: for each supported phaseId, the correct handler is
// invoked with the correct arguments — not merely that dispatchPhase can be
// imported.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../../lib/spawn/runSpawnPhase.mjs', () => ({ runSpawnPhase: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/phase0/runPhase0.mjs', () => ({ runPhase0: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/final/phase7Finalization.mjs', () => ({ runPhase7: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/runPhase0_5.mjs', () => ({ runPhase0_5: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/runPhase2_5.mjs', () => ({ runPhase2_5: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/runPhase4_5.mjs', () => ({ runPhase4_5: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/clarification/runPhaseClarification.mjs', () => ({
  runPhaseClarification: vi.fn().mockResolvedValue(undefined),
}))

const { dispatchPhase } = await import('../../lib/cli/phaseDispatch.mjs')
const { runSpawnPhase } = await import('../../lib/spawn/runSpawnPhase.mjs')
const { runPhase0 } = await import('../../lib/phase0/runPhase0.mjs')
const { runPhase7 } = await import('../../lib/final/phase7Finalization.mjs')
const { runPhase0_5 } = await import('../../lib/runPhase0_5.mjs')
const { runPhase2_5 } = await import('../../lib/runPhase2_5.mjs')
const { runPhase4_5 } = await import('../../lib/runPhase4_5.mjs')
const { runPhaseClarification } = await import('../../lib/clarification/runPhaseClarification.mjs')

const FEATURE_ID = 'TEST-DISPATCH-1'

function makeRunDir() {
  const runDir = mkdtempSync(join(tmpdir(), 'phase-dispatch-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  return runDir
}

describe('dispatchPhase — routes every phaseId that delegates to runSpawnPhase(featureId, runDir, phaseId)', () => {
  afterEach(() => vi.clearAllMocks())

  it.each(['phase1', 'phase3', 'phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase5b', 'phase6'])(
    '%s -> runSpawnPhase(featureId, runDir, "%s") — exactly this phaseId, not a neighbor',
    async (phaseId) => {
      const runDir = makeRunDir()
      try {
        await dispatchPhase(phaseId, FEATURE_ID, runDir, false)
        expect(runSpawnPhase).toHaveBeenCalledTimes(1)
        expect(runSpawnPhase).toHaveBeenCalledWith(FEATURE_ID, runDir, phaseId)
        expect(runPhase0).not.toHaveBeenCalled()
        expect(runPhase7).not.toHaveBeenCalled()
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    }
  )
})

describe('dispatchPhase — non-runSpawnPhase routes', () => {
  afterEach(() => vi.clearAllMocks())

  it('phase0 -> runPhase0(featureId, runDir)', async () => {
    const runDir = makeRunDir()
    try {
      await dispatchPhase('phase0', FEATURE_ID, runDir, false)
      expect(runPhase0).toHaveBeenCalledWith(FEATURE_ID, runDir)
      expect(runSpawnPhase).not.toHaveBeenCalled()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase0_5 -> the dynamically-imported runPhase0_5(featureId, runDir)', async () => {
    const runDir = makeRunDir()
    try {
      await dispatchPhase('phase0_5', FEATURE_ID, runDir, false)
      expect(runPhase0_5).toHaveBeenCalledWith(FEATURE_ID, runDir)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase2_5 -> the dynamically-imported runPhase2_5(featureId, runDir)', async () => {
    const runDir = makeRunDir()
    try {
      await dispatchPhase('phase2_5', FEATURE_ID, runDir, false)
      expect(runPhase2_5).toHaveBeenCalledWith(FEATURE_ID, runDir)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase_clarification -> the dynamically-imported runPhaseClarification(featureId, runDir)', async () => {
    const runDir = makeRunDir()
    try {
      await dispatchPhase('phase_clarification', FEATURE_ID, runDir, false)
      expect(runPhaseClarification).toHaveBeenCalledWith(FEATURE_ID, runDir)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase4_5 -> the dynamically-imported runPhase4_5(featureId, runDir)', async () => {
    const runDir = makeRunDir()
    try {
      await dispatchPhase('phase4_5', FEATURE_ID, runDir, false)
      expect(runPhase4_5).toHaveBeenCalledWith(FEATURE_ID, runDir)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase2 (EVAL_FIXTURES_DIR bypass) completes without calling any phase handler', async () => {
    const runDir = makeRunDir()
    const previous = process.env.EVAL_FIXTURES_DIR
    process.env.EVAL_FIXTURES_DIR = runDir
    try {
      await expect(dispatchPhase('phase2', FEATURE_ID, runDir, false)).resolves.toBeUndefined()
      expect(runSpawnPhase).not.toHaveBeenCalled()
      expect(runPhase0).not.toHaveBeenCalled()
    } finally {
      if (previous === undefined) delete process.env.EVAL_FIXTURES_DIR
      else process.env.EVAL_FIXTURES_DIR = previous
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase7 -> runPhase7(featureId, runDir, dryRun) with dryRun forwarded, then reloads state (wiki injection skipped via EVAL_FIXTURES_DIR)', async () => {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID }, null, 2))
    const previous = process.env.EVAL_FIXTURES_DIR
    process.env.EVAL_FIXTURES_DIR = runDir
    try {
      await dispatchPhase('phase7', FEATURE_ID, runDir, true)
      expect(runPhase7).toHaveBeenCalledWith(FEATURE_ID, runDir, true)
    } finally {
      if (previous === undefined) delete process.env.EVAL_FIXTURES_DIR
      else process.env.EVAL_FIXTURES_DIR = previous
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('an unrecognized phaseId throws "Unsupported phase: <id>"', async () => {
    const runDir = makeRunDir()
    try {
      await expect(dispatchPhase('phase99_bogus', FEATURE_ID, runDir, false))
        .rejects.toThrow('Unsupported phase: phase99_bogus')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
