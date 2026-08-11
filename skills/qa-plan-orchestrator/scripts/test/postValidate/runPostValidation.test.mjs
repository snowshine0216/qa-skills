// Mirrored leaf test for scripts/lib/postValidate/runPostValidation.mjs —
// the phase-id -> postValidatePhaseN dispatch table runSpawnPhase calls
// after a phase's agent output is on disk. Proves the routing itself (a
// copy-paste error routing phase4b to postValidatePhase4a, say, would leave
// every individual postValidatePhaseN test green while silently validating
// the wrong phase's draft).
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { frozenRuntimeDigest } from '../../lib/frozenEvidence/runtime.mjs'

vi.mock('../../lib/postValidate/postValidatePhase1.mjs', () => ({ postValidatePhase1: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/postValidate/postValidatePhase3.mjs', () => ({ postValidatePhase3: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/postValidate/postValidatePhase4a.mjs', () => ({ postValidatePhase4a: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/postValidate/postValidatePhase4b.mjs', () => ({ postValidatePhase4b: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/postValidate/postValidatePhase4c.mjs', () => ({ postValidatePhase4c: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/postValidate/postValidatePhase5a.mjs', () => ({ postValidatePhase5a: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/postValidate/postValidatePhase5b.mjs', () => ({ postValidatePhase5b: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../lib/postValidate/postValidatePhase6.mjs', () => ({ postValidatePhase6: vi.fn().mockResolvedValue(undefined) }))

const { runPostValidation } = await import('../../lib/postValidate/runPostValidation.mjs')
const { postValidatePhase1 } = await import('../../lib/postValidate/postValidatePhase1.mjs')
const { postValidatePhase3 } = await import('../../lib/postValidate/postValidatePhase3.mjs')
const { postValidatePhase4a } = await import('../../lib/postValidate/postValidatePhase4a.mjs')
const { postValidatePhase4b } = await import('../../lib/postValidate/postValidatePhase4b.mjs')
const { postValidatePhase4c } = await import('../../lib/postValidate/postValidatePhase4c.mjs')
const { postValidatePhase5a } = await import('../../lib/postValidate/postValidatePhase5a.mjs')
const { postValidatePhase5b } = await import('../../lib/postValidate/postValidatePhase5b.mjs')
const { postValidatePhase6 } = await import('../../lib/postValidate/postValidatePhase6.mjs')

const FEATURE_ID = 'TEST-POSTVALIDATE-DISPATCH'

function makeFixture() {
  const runDir = mkdtempSync(join(tmpdir(), 'run-post-validation-'))
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID }, null, 2))
  return runDir
}

describe('runPostValidation — routes each phaseId to exactly its own postValidatePhaseN', () => {
  afterEach(() => vi.clearAllMocks())

  it('phase1 -> postValidatePhase1(state) only', async () => {
    const runDir = makeFixture()
    try {
      await runPostValidation(FEATURE_ID, runDir, 'phase1', 0)
      expect(postValidatePhase1).toHaveBeenCalledTimes(1)
      expect(postValidatePhase3).not.toHaveBeenCalled()
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('phase3 -> postValidatePhase3(featureId, runDir, state) only', async () => {
    const runDir = makeFixture()
    try {
      await runPostValidation(FEATURE_ID, runDir, 'phase3', 0)
      expect(postValidatePhase3).toHaveBeenCalledWith(FEATURE_ID, runDir, expect.any(Object))
      expect(postValidatePhase4a).not.toHaveBeenCalled()
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('phase4a -> postValidatePhase4a(featureId, runDir, state, phaseDurationMs) only', async () => {
    const runDir = makeFixture()
    try {
      await runPostValidation(FEATURE_ID, runDir, 'phase4a', 4200)
      expect(postValidatePhase4a).toHaveBeenCalledWith(FEATURE_ID, runDir, expect.any(Object), 4200)
      expect(postValidatePhase4c).not.toHaveBeenCalled()
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('phase4c -> postValidatePhase4c(featureId, runDir, state) only (never phase4a\'s handler)', async () => {
    const runDir = makeFixture()
    try {
      await runPostValidation(FEATURE_ID, runDir, 'phase4c', 0)
      expect(postValidatePhase4c).toHaveBeenCalledWith(FEATURE_ID, runDir, expect.any(Object))
      expect(postValidatePhase4a).not.toHaveBeenCalled()
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('phase4b -> postValidatePhase4b(runDir, state) — no featureId argument', async () => {
    const runDir = makeFixture()
    try {
      await runPostValidation(FEATURE_ID, runDir, 'phase4b', 0)
      expect(postValidatePhase4b).toHaveBeenCalledWith(runDir, expect.any(Object))
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('phase5a -> postValidatePhase5a; phase5b -> postValidatePhase5b (never each other)', async () => {
    const runDir = makeFixture()
    try {
      await runPostValidation(FEATURE_ID, runDir, 'phase5a', 0)
      expect(postValidatePhase5a).toHaveBeenCalledTimes(1)
      expect(postValidatePhase5b).not.toHaveBeenCalled()
      await runPostValidation(FEATURE_ID, runDir, 'phase5b', 0)
      expect(postValidatePhase5b).toHaveBeenCalledTimes(1)
      expect(postValidatePhase5a).toHaveBeenCalledTimes(1) // unchanged
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('phase6 -> postValidatePhase6(runDir, state) — no featureId argument', async () => {
    const runDir = makeFixture()
    try {
      await runPostValidation(FEATURE_ID, runDir, 'phase6', 0)
      expect(postValidatePhase6).toHaveBeenCalledWith(runDir, expect.any(Object))
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('an unrecognized phaseId throws "Unsupported post phase: <id>"', async () => {
    const runDir = makeFixture()
    try {
      await expect(runPostValidation(FEATURE_ID, runDir, 'phase99_bogus', 0))
        .rejects.toThrow('Unsupported post phase: phase99_bogus')
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('fails closed on a frozen supplemental gap before phase validation runs', async () => {
    const runDir = makeFixture()
    try {
      mkdirSync(join(runDir, 'context'))
      const runtime = {
        manifestPath: '/locked/manifest.json', manifestDigest: 'a'.repeat(64), featureId: FEATURE_ID,
        lane: 'cutoff_clean', trial: 1, asOf: '2026-08-01T00:00:00.000Z', families: {},
      }
      const binding = {
        manifest_path: runtime.manifestPath, manifest_digest: runtime.manifestDigest,
        runtime_digest: frozenRuntimeDigest(runtime), lane: runtime.lane, trial: runtime.trial,
      }
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ ...task, frozen_evidence: binding }))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ frozen_evidence: binding }))
      writeFileSync(join(runDir, 'context', 'frozen_evidence_runtime.json'), JSON.stringify(runtime))
      writeFileSync(join(runDir, 'context', 'frozen_evidence_gap_phase4a.json'), JSON.stringify({ requested_topics: ['topic'] }))
      await expect(runPostValidation(FEATURE_ID, runDir, 'phase4a', 0)).rejects.toThrow('FROZEN_EVIDENCE_GAP')
      expect(postValidatePhase4a).not.toHaveBeenCalled()
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })
})
