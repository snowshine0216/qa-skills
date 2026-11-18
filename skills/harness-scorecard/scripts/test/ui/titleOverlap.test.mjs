// Title overlap used by the evidence bundle (SPEC-data-accuracy §4.7) and the queue. Pure.
import { describe, expect, it } from 'vitest'
import { OVERLAP_THRESHOLD, closestByTitle, titleOverlap, titleTokens } from '../../lib/ui/titleOverlap.mjs'

describe('titleTokens', () => {
  it('lowercases, strips leading [Area] tags, drops short words and stopwords', () => {
    expect([...titleTokens('[Report Editor] [P1] Saving the Report shows an error')].sort())
      .toEqual(['error', 'report', 'saving'])
  })

  it('treats punctuation as a separator and returns an empty set for nothing', () => {
    expect([...titleTokens('cancel-execution, `prompt`!')].sort()).toEqual(['cancel', 'execution', 'prompt'])
    expect(titleTokens(null).size).toBe(0)
    expect(titleTokens('').size).toBe(0)
  })
})

describe('titleOverlap', () => {
  it('is |A∩B| / min(|A|,|B|)', () => {
    // A = {grid, filter, prompt}, B = {filter, prompt, cancel, report} → 2 / 3
    expect(titleOverlap('grid filter prompt', 'filter prompt cancel report')).toBeCloseTo(2 / 3)
  })

  it('is 0 when either side has no tokens', () => {
    expect(titleOverlap('', 'filter prompt')).toBe(0)
    expect(titleOverlap('[Area] the a', 'filter')).toBe(0)
  })

  it('ignores the leading tag, so the same words under another area still match fully', () => {
    expect(titleOverlap('[Report Filter] cancel execution prompt', '[Library] cancel execution prompt')).toBe(1)
  })
})

describe('closestByTitle', () => {
  const items = [
    { tc: 'TC-1', title: 'cancel execution with prompt filter' },
    { tc: 'TC-2', title: 'unrelated grid sorting' },
    { tc: 'TC-3', title: 'prompt filter cancel' },
    { tc: 'TC-4', title: 'filter prompt answer' },
  ]

  it('keeps items at or above the threshold, best first, at most `limit`', () => {
    const got = closestByTitle('cancel execution prompt filter', items, { limit: 2 })
    expect(got.map((c) => c.tc)).toEqual(['TC-1', 'TC-3'])
    expect(got[0].score).toBe(1)
  })

  it('returns an empty list when nothing reaches 0.3, and never mutates the input', () => {
    const frozen = Object.freeze(items.map((i) => Object.freeze({ ...i })))
    expect(closestByTitle('completely different words here', frozen)).toEqual([])
    expect(OVERLAP_THRESHOLD).toBe(0.3)
  })

  it('skips a title with fewer than two tokens, so a status-only heading never scores 1.0', () => {
    expect(closestByTitle('report save blocked', [{ title: 'blocked' }, { title: '— blocked' }])).toEqual([])
    expect(closestByTitle('blocked', [{ title: 'report save blocked' }])).toEqual([])
  })

  it('a score of exactly 0.30 is shown; 0.29 is not', () => {
    const ten = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet'
    const three = { title: 'alpha bravo charlie kilo lima mike november oscar papa quebec' } // 3 / 10
    expect(closestByTitle(ten, [three]).map((c) => c.score)).toEqual([0.3])
    const seven = 'alpha bravo charlie delta echo foxtrot golf'
    const two = { title: 'alpha bravo kilo lima mike november oscar' } // 2 / 7 = 0.2857 → 0.29
    expect(titleOverlap(seven, two.title)).toBeCloseTo(2 / 7)
    expect(closestByTitle(seven, [two])).toEqual([])
  })

  it('rounds the score to two decimals', () => {
    expect(closestByTitle('grid filter prompt', [{ title: 'filter prompt cancel report' }])[0].score).toBe(0.67)
  })
})
