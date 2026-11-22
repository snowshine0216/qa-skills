// The owner's free text in corrections.jsonl (a note or a reason) is cleaned the same way before it
// is saved, so the file and terminal output read as they look.
import { describe, expect, it } from 'vitest'
import { cleanFreeText, FREE_TEXT_MAX_CHARS } from '../freeText.mjs'

describe('cleanFreeText', () => {
  it('keeps line breaks and tabs, drops other control characters, C1 controls and bidi or zero-width marks', () => {
    expect(cleanFreeText('a\tb\nc\u0000d\u007f')).toBe('a\tb\ncd')
    expect(cleanFreeText('x\u0085\u202ey\u2066z\u200b\u2028w\u200f')).toBe('xyzw')
  })

  it('normalizes line endings and trims', () => {
    expect(cleanFreeText('  one\r\ntwo\rthree  ')).toBe('one\ntwo\nthree')
  })

  it('caps free text at 2000 characters', () => {
    expect(FREE_TEXT_MAX_CHARS).toBe(2000)
  })
})
