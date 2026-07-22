// Mirrored leaf test for scripts/lib/spawn/spawnRoundFeedback.mjs — the
// round-feedback plumbing shared by the exhaustive-4a shard dispatch and the
// phase4c compress-group dispatch.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadSpawnRoundFeedback, prependSpawnRoundFeedback } from '../../lib/spawn/spawnRoundFeedback.mjs'

describe('loadSpawnRoundFeedback', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('returns "" when no round-feedback artifact exists for this phase', async () => {
    dir = mkdtempSync(join(tmpdir(), 'spawn-round-feedback-'))
    await expect(loadSpawnRoundFeedback(dir, 'phase4c')).resolves.toBe('')
  })

  it('returns the artifact content when context/<phaseId>_round_feedback.md exists', async () => {
    dir = mkdtempSync(join(tmpdir(), 'spawn-round-feedback-'))
    mkdirSync(join(dir, 'context'), { recursive: true })
    writeFileSync(join(dir, 'context', 'phase4c_round_feedback.md'), '# Round feedback\n\n- fix X\n')
    await expect(loadSpawnRoundFeedback(dir, 'phase4c')).resolves.toBe('# Round feedback\n\n- fix X\n')
  })

  it('is scoped per phaseId — a phase4a feedback file does not leak into a phase4c read', async () => {
    dir = mkdtempSync(join(tmpdir(), 'spawn-round-feedback-'))
    mkdirSync(join(dir, 'context'), { recursive: true })
    writeFileSync(join(dir, 'context', 'phase4a_round_feedback.md'), 'phase4a feedback only\n')
    await expect(loadSpawnRoundFeedback(dir, 'phase4c')).resolves.toBe('')
  })
})

describe('prependSpawnRoundFeedback', () => {
  it('returns the prompt unchanged when feedback is empty or whitespace-only', () => {
    expect(prependSpawnRoundFeedback('do the task', '')).toBe('do the task')
    expect(prependSpawnRoundFeedback('do the task', '   \n  ')).toBe('do the task')
  })

  it('prepends a "PRIOR ROUND FEEDBACK" preamble followed by a separator before the original prompt', () => {
    const result = prependSpawnRoundFeedback('do the task', '- fix X\n- fix Y')
    expect(result).toBe('PRIOR ROUND FEEDBACK — FIX THESE FIRST\n\n- fix X\n- fix Y\n\n---\n\ndo the task')
  })
})
