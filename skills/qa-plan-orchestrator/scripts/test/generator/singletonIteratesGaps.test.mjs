import { describe, expect, it } from 'vitest'
import { singletonIteratesGaps } from '../../lib/generator/singletonIteratesGaps.mjs'

describe('singletonIteratesGaps', () => {
  it('emits a blocking gap for a one-value Iterates line', () => {
    const text = '            - Iterates: save-outcome = save-over'
    expect(singletonIteratesGaps(text)).toContain('singleton Iterates: save-outcome = save-over')
  })

  it('does not emit a gap for a two-value loop line', () => {
    const text = '            - Iterates: qualification-kind = attribute qualification; set qualification'
    expect(singletonIteratesGaps(text)).not.toContain(
      'singleton Iterates: qualification-kind = attribute qualification',
    )
    expect(singletonIteratesGaps(text)).toEqual([])
  })

  it('treats duplicate values as a singleton, not a loop', () => {
    const text = '            - Iterates: save-outcome = save-over; save-over'
    expect(singletonIteratesGaps(text)).toContain('singleton Iterates: save-outcome = save-over')
  })

  it('uses an empty string when the only remaining value is blank after split', () => {
    const text = '* Iterates: save-outcome = ;'
    expect(singletonIteratesGaps(text)).toContain('singleton Iterates: save-outcome = ')
  })
})
