import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertFrozenPostValidationGate } from '../../lib/frozenEvidence/frozenGapGate.mjs'

const runtime = (families = {}) => ({
  manifestPath: '/locked/manifest.json', manifestDigest: 'a'.repeat(64), featureId: 'BCVE-6124',
  lane: 'cutoff_clean', trial: 1, asOf: '2026-08-01T00:00:00.000Z', families,
})

describe('assertFrozenPostValidationGate', () => {
  it('halts an unresolved frozen supplemental request before the supplied live validator can run', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'frozen-gap-'))
    try {
      mkdirSync(join(runDir, 'context'))
      writeFileSync(join(runDir, 'context', 'frozen_evidence_gap_phase4a.json'), JSON.stringify({
        code: 'FROZEN_EVIDENCE_GAP', phase: 'phase4a', requested_topics: ['marker clustering'],
      }))
      const liveValidator = () => { throw new Error('LIVE_VALIDATOR_TOUCHED') }
      await expect(assertFrozenPostValidationGate({
        runDir, phaseId: 'phase4a', runtime: runtime(), liveValidator,
      })).rejects.toThrow('FROZEN_EVIDENCE_GAP')
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('is a no-op for ordinary runs and does not invoke the supplied live validator itself', async () => {
    let calls = 0
    await expect(assertFrozenPostValidationGate({
      runDir: '/ordinary-run', phaseId: 'phase4a', runtime: null, liveValidator: () => { calls += 1 },
    })).resolves.toEqual({ frozen: false })
    expect(calls).toBe(0)
  })
})
