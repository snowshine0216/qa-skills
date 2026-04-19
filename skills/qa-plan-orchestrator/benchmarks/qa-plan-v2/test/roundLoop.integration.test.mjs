import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhaseWithRetries } from '../lib/roundLoop.mjs'
import { writeFeedbackFile, deleteFeedbackFile } from '../lib/feedbackFile.mjs'
import { renderFailureReport } from '../lib/failureReport.mjs'

function tmpRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'roundloop-int-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'eval'), { recursive: true })
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'FEAT1' }) + '\n', 'utf8')
  return dir
}

describe('round-loop integration (rescue)', () => {
  it('rescues on round 2 after feedback is applied', async () => {
    const runDir = tmpRunDir()
    try {
      const failValidators = [
        { name: 'phase4a_journey_synthesis_table', ok: false, failures: ['missing journey table'] },
      ]
      const passValidators = [
        { name: 'phase4a_journey_synthesis_table', ok: true, failures: [] },
      ]
      let call = 0
      const runPhaseOnce = async () => {
        call += 1
        // Round 1: fail unless the feedback file is present → fail
        // Round 2: pass because feedback is now present
        const hasFeedback = existsSync(join(runDir, 'context', 'phase4a_round_feedback.md'))
        return hasFeedback
          ? { ok: true, validators: passValidators, duration_ms: 120 }
          : { ok: false, validators: failValidators, duration_ms: 100 }
      }
      const postFailureHook = async ({ runDir, phaseId, round, validators }) => {
        await writeFeedbackFile({ runDir, phaseId, round, validators })
      }
      const result = await runPhaseWithRetries({
        phaseId: 'phase4a', featureId: 'FEAT1', runDir, fixtureDir: '/tmp/fx',
        maxRounds: 3, runPhaseOnce, postFailureHook,
      })
      if (result.ok) await deleteFeedbackFile({ runDir, phaseId: 'phase4a' })

      expect(result.ok).toBe(true)
      expect(result.finalRound).toBe(2)
      expect(result.rescue).toBe(true)
      expect(result.rounds).toHaveLength(2)
      expect(call).toBe(2)
      expect(existsSync(join(runDir, 'context', 'phase4a_round_feedback.md'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('round-loop integration (exhausted)', () => {
  it('writes a failure report after all 3 rounds fail', async () => {
    const runDir = tmpRunDir()
    try {
      const failValidators = [
        { name: 'phase4a_journey_synthesis_table', ok: false, failures: ['missing journey table'] },
        { name: 'phase4a_draft', ok: false, failures: ['banned phrase; excerpt: The editor remains usable'] },
      ]
      const runPhaseOnce = async () => ({ ok: false, validators: failValidators, duration_ms: 100 })
      const postFailureHook = async ({ runDir, phaseId, round, validators }) => {
        await writeFeedbackFile({ runDir, phaseId, round, validators })
      }
      const result = await runPhaseWithRetries({
        phaseId: 'phase4a', featureId: 'FEAT1', runDir, fixtureDir: '/tmp/fx',
        maxRounds: 3, runPhaseOnce, postFailureHook,
      })
      if (!result.ok) {
        const report = renderFailureReport({
          phaseId: 'phase4a', featureId: 'FEAT1', maxRounds: 3, rounds: result.rounds,
        })
        await writeFile(join(runDir, 'eval', 'failure_report_phase4a.md'), report, 'utf8')
      }

      expect(result.ok).toBe(false)
      expect(result.exhausted).toBe(true)
      expect(result.rounds).toHaveLength(3)
      const report = readFileSync(join(runDir, 'eval', 'failure_report_phase4a.md'), 'utf8')
      expect(report).toMatch(/All 3 rounds failed/)
      expect(report).toMatch(/### Round 1/)
      expect(report).toMatch(/### Round 3/)
      expect(report).toMatch(/## How to enhance/)
      expect(report).toMatch(/phase4a_journey_synthesis_table/)
      expect(report).toMatch(/phase4a_draft/)
      // feedback file should still exist (not deleted on exhaustion — a human might inspect it)
      expect(existsSync(join(runDir, 'context', 'phase4a_round_feedback.md'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
