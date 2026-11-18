import { describe, it, expect } from 'vitest'
import { synthesisOf, unavailableText, validateSynthOutput } from '../../lib/judgment/synthValidate.mjs'

const IDS = new Set(['r:1', 'r:2', 'r:3'])
const note = (letter, over = {}) => ({ letter, text: `Pattern ${letter}: shared selector drift.`, caseIds: ['r:1'], ...over })
const ok = (over = {}) => ({ patternNotes: [note('A'), note('B', { caseIds: ['r:2', 'r:3'] })], headline: 'Two patterns across three cases.', ...over })

describe('validateSynthOutput', () => {
  it('accepts a valid output and an empty note list', () => {
    expect(validateSynthOutput(ok(), IDS)).toEqual({ ok: true, errors: [] })
    expect(validateSynthOutput({ patternNotes: [], headline: 'Nothing in common.' }, IDS).ok).toBe(true)
  })

  it.each([
    ['not an object', [], 'output: must be an object { patternNotes, headline }'],
    ['patternNotes not an array', ok({ patternNotes: 'A' }), 'patternNotes: must be an array'],
    ['a note not an object', ok({ patternNotes: ['A'] }), 'patternNotes[0]: must be { letter, text, caseIds }'],
    ['letters out of order', ok({ patternNotes: [note('A'), note('C')] }), 'patternNotes[1].letter: must be "B"'],
    ['letters not starting at A', ok({ patternNotes: [note('B')] }), 'patternNotes[0].letter: must be "A"'],
    ['lower-case letter', ok({ patternNotes: [note('a')] }), 'patternNotes[0].letter: must be "A"'],
    ['empty text', ok({ patternNotes: [note('A', { text: ' ' })] }), 'patternNotes[0].text: must be a non-empty string'],
    ['text over 400', ok({ patternNotes: [note('A', { text: 'x'.repeat(401) })] }), 'patternNotes[0].text: 401 characters, max 400'],
    ['angle placeholder', ok({ patternNotes: [note('A', { text: 'Open <object> first' })] }), 'patternNotes[0].text: contains a placeholder "‹object›"'],
    ['double braces', ok({ patternNotes: [note('A', { text: 'as {{login}}' })] }), 'patternNotes[0].text: contains a placeholder "{ {login} }"'],
    ['caseIds empty', ok({ patternNotes: [note('A', { caseIds: [] })] }), 'patternNotes[0].caseIds: must be a non-empty array of caseIds'],
    ['caseId unknown', ok({ patternNotes: [note('A', { caseIds: ['r:9'] })] }), 'patternNotes[0].caseIds[0]: "r:9" is not a case of this run'],
    ['headline missing', ok({ headline: undefined }), 'headline: must be a non-empty string'],
    ['headline over 200', ok({ headline: 'h'.repeat(201) }), 'headline: 201 characters, max 200'],
    ['headline placeholder', ok({ headline: 'Fix <thing>' }), 'headline: contains a placeholder "‹thing›"'],
    ['too many notes', ok({ patternNotes: Array.from({ length: 27 }, (_, i) => note(String.fromCharCode(65 + (i % 26)))) }), 'patternNotes: 27 notes, max 26'],
  ])('rejects %s', (_, output, error) => {
    const out = validateSynthOutput(output, IDS)
    expect(out.ok).toBe(false)
    expect(out.errors).toContain(error)
  })

  it('never echoes a raw placeholder in an error', () => {
    const out = validateSynthOutput(ok({ patternNotes: [note('A', { caseIds: ['<x>{{y}}'] })] }), IDS)
    expect(out.errors.join(' ')).not.toMatch(/<|>|\{\{|\}\}/)
  })
})

describe('unavailableText / synthesisOf', () => {
  it('names the first error, neutralized', () => {
    expect(unavailableText('output: missing (judgment/out/_synth.json)')).toBe('Pattern notes unavailable (synthesis output invalid: output: missing (judgment/out/_synth.json))')
    expect(unavailableText('bad <x> {{y}}')).toBe('Pattern notes unavailable (synthesis output invalid: bad ‹x› { {y} })')
  })

  it('a valid output → status ok with its notes and headline', () => {
    expect(synthesisOf(ok(), IDS)).toEqual({ status: 'ok', patternNotes: ok().patternNotes, headline: ok().headline, error: null })
  })

  it('an invalid output → status unavailable with the first error, no notes, no headline', () => {
    expect(synthesisOf(ok({ headline: '' }), IDS)).toEqual({ status: 'unavailable', patternNotes: [], headline: null, error: 'headline: must be a non-empty string' })
  })

  it('a missing output (null) → unavailable naming the missing file', () => {
    expect(synthesisOf(null, IDS, { missing: 'judgment/out/_synth.json' })).toEqual({
      status: 'unavailable', patternNotes: [], headline: null, error: 'output: missing (judgment/out/_synth.json)',
    })
  })
})
