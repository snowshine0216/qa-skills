import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFeedbackFile, readFeedbackFile, deleteFeedbackFile, FEEDBACK_LINE_LIMIT } from '../feedbackFile.mjs'

function tmpRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'feedback-test-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  return dir
}

describe('feedbackFile', () => {
  it('writes YAML frontmatter + one section per failing validator, skipping passing ones', async () => {
    const runDir = tmpRunDir()
    try {
      await writeFeedbackFile({
        runDir, phaseId: 'phase4a', round: 1,
        validators: [
          { name: 'phase4a_round_progression', ok: true, failures: [] },
          { name: 'phase4a_journey_synthesis_table', ok: false, failures: ['user_facing draft missing a journey synthesis table'] },
          { name: 'phase4a_draft', ok: false, failures: ['Generic expected-result wording found; excerpt: - The editor remains usable'] },
        ],
      })
      const content = readFileSync(join(runDir, 'context', 'phase4a_round_feedback.md'), 'utf8')
      expect(content).toMatch(/^---\n/)
      expect(content).toMatch(/phase: phase4a\n/)
      expect(content).toMatch(/round_failed: 1\n/)
      expect(content).toMatch(/next_round: 2\n/)
      expect(content).toMatch(/- phase4a_journey_synthesis_table\n/)
      expect(content).toMatch(/- phase4a_draft\n/)
      expect(content).not.toMatch(/- phase4a_round_progression\n/) // skip passing
      expect(content).toMatch(/## phase4a_journey_synthesis_table\n/)
      expect(content).toMatch(/## phase4a_draft\n/)
      expect(content).toMatch(/Enhancement hint: .+journey-table/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('overwrites an existing feedback file', async () => {
    const runDir = tmpRunDir()
    try {
      const path = join(runDir, 'context', 'phase4a_round_feedback.md')
      writeFileSync(path, 'STALE CONTENT FROM PREVIOUS ROUND', 'utf8')
      await writeFeedbackFile({
        runDir, phaseId: 'phase4a', round: 2,
        validators: [{ name: 'phase4a_draft', ok: false, failures: ['banned phrase'] }],
      })
      const content = readFileSync(path, 'utf8')
      expect(content).not.toMatch(/STALE CONTENT/)
      expect(content).toMatch(/round_failed: 2/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('truncates to FEEDBACK_LINE_LIMIT lines and appends a truncated marker', async () => {
    const runDir = tmpRunDir()
    try {
      const validators = Array.from({ length: 40 }, (_, i) => ({
        name: `phase4a_dummy_validator_${i}`,
        ok: false,
        failures: [`failure message ${i} `.repeat(20)],
      }))
      await writeFeedbackFile({ runDir, phaseId: 'phase4a', round: 1, validators })
      const content = readFileSync(join(runDir, 'context', 'phase4a_round_feedback.md'), 'utf8')
      const lines = content.split('\n')
      expect(lines.length).toBeLessThanOrEqual(FEEDBACK_LINE_LIMIT + 2) // + trailing marker/newline
      expect(content).toMatch(/# truncated/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('readFeedbackFile returns null when the file is absent', async () => {
    const runDir = tmpRunDir()
    try {
      const out = await readFeedbackFile({ runDir, phaseId: 'phase4a' })
      expect(out).toBeNull()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('readFeedbackFile returns the file contents when present', async () => {
    const runDir = tmpRunDir()
    try {
      await writeFeedbackFile({
        runDir, phaseId: 'phase4a', round: 1,
        validators: [{ name: 'phase4a_draft', ok: false, failures: ['banned phrase'] }],
      })
      const out = await readFeedbackFile({ runDir, phaseId: 'phase4a' })
      expect(out).toMatch(/phase4a_draft/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('deleteFeedbackFile removes the file and tolerates missing file', async () => {
    const runDir = tmpRunDir()
    try {
      await writeFeedbackFile({
        runDir, phaseId: 'phase4a', round: 1,
        validators: [{ name: 'phase4a_draft', ok: false, failures: ['f'] }],
      })
      const path = join(runDir, 'context', 'phase4a_round_feedback.md')
      expect(existsSync(path)).toBe(true)
      await deleteFeedbackFile({ runDir, phaseId: 'phase4a' })
      expect(existsSync(path)).toBe(false)
      await deleteFeedbackFile({ runDir, phaseId: 'phase4a' }) // second delete should not throw
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
