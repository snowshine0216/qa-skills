import { describe, it, expect } from 'vitest'
import { evaluateLocalGreen } from '../../lib/local-run/evaluateLocalGreen.mjs'

const FIVE_OK = [
  '[BCED-5250_01] 👉✅',
  '[BCED-5250_02] 👉✅',
  '[BCED-5250_03] 👉✅',
  '[BCED-5250_04] 👉✅',
  '[BCED-5250_05] 👉✅',
].join('\n')

describe('evaluateLocalGreen', () => {
  it('is green only when WDIO exits 0 and all five prefixes have 👉✅', () => {
    expect(evaluateLocalGreen({ exitCode: 0, stdout: FIVE_OK })).toEqual({
      green: true,
      reason: 'local-green',
    })
  })

  it('is red when only four prefixes have 👉✅', () => {
    const stdout = [
      '[BCED-5250_01] 👉✅',
      '[BCED-5250_02] 👉✅',
      '[BCED-5250_03] 👉✅',
      '[BCED-5250_04] 👉✅',
    ].join('\n')
    const verdict = evaluateLocalGreen({ exitCode: 0, stdout })
    expect(verdict.green).toBe(false)
    expect(verdict.reason).toContain('[BCED-5250_05]')
  })

  it('is red when WDIO exits 1 even with five 👉✅', () => {
    const verdict = evaluateLocalGreen({ exitCode: 1, stdout: FIVE_OK })
    expect(verdict.green).toBe(false)
    expect(verdict.reason).toMatch(/exited 1/)
  })

  it('is red when a listed TC is 👉🚫', () => {
    const stdout = FIVE_OK.replace('[BCED-5250_03] 👉✅', '[BCED-5250_03] 👉🚫')
    const verdict = evaluateLocalGreen({ exitCode: 0, stdout })
    expect(verdict.green).toBe(false)
    expect(verdict.reason).toContain('[BCED-5250_03]')
    expect(verdict.reason).toContain('👉🚫')
  })

  it('is red when a listed TC is Jasmine-skipped (pending / excluded / skipped)', () => {
    for (const word of ['pending', 'EXCLUDED', 'Skipped']) {
      const stdout = `${FIVE_OK}\n[BCED-5250_02] ${word}`
      const verdict = evaluateLocalGreen({ exitCode: 0, stdout })
      expect(verdict.green, word).toBe(false)
      expect(verdict.reason, word).toMatch(/Jasmine-skipped/i)
    }
  })

  it('is red when only one it() passed', () => {
    const verdict = evaluateLocalGreen({
      exitCode: 0,
      stdout: '[BCED-5250_01] 👉✅',
    })
    expect(verdict.green).toBe(false)
  })

  it('is green on the harness specDone order 👉✅ [BCED-5250_NN] title', () => {
    const stdout = [
      '👉👇 [BCED-5250_01] add description on Home',
      '👉✅ [BCED-5250_01] add description on Home',
      '👉✅ [BCED-5250_02] edit description on Home Report',
      '👉✅ [BCED-5250_03] add description on Folder Document',
      '👉✅ [BCED-5250_04] edit description on Folder Report',
      '👉✅ [BCED-5250_05] hide edit description without manage folder',
    ].join('\n')
    expect(evaluateLocalGreen({ exitCode: 0, stdout })).toEqual({
      green: true,
      reason: 'local-green',
    })
  })

  it('is red on harness 👉❌ / 👉🚫 even when WDIO exits 0', () => {
    const failed = [
      '👉✅ [BCED-5250_01] add description on Home',
      '👉❌ [BCED-5250_02] edit description on Home Report',
      '👉✅ [BCED-5250_03] add description on Folder Document',
      '👉✅ [BCED-5250_04] edit description on Folder Report',
      '👉✅ [BCED-5250_05] hide edit description without manage folder',
    ].join('\n')
    const excluded = failed.replace('👉❌ [BCED-5250_02]', '👉🚫 [BCED-5250_02]')
    expect(evaluateLocalGreen({ exitCode: 0, stdout: failed }).green).toBe(false)
    expect(evaluateLocalGreen({ exitCode: 0, stdout: excluded }).reason).toContain('👉🚫')
  })
})
