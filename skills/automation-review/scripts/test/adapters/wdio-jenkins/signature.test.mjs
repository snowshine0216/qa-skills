import { describe, it, expect } from 'vitest'
import { normalizeMessage, signatureOf } from '../../../lib/adapters/wdio-jenkins/signature.mjs'
import { sha8 } from '../../../../../../lib/qa-review/index.mjs'

describe('normalizeMessage', () => {
  it('lowercases, maps digits to #, drops quotes and collapses whitespace', () => {
    expect(normalizeMessage(`Expected  "Row 12"\n  to equal 'Row 13'`)).toBe('expected row ## to equal row ##')
  })
})

describe('signatureOf', () => {
  it('is sha8 of the normalized message', () => {
    expect(signatureOf('Timeout 3000ms')).toBe(sha8('timeout ####ms'))
  })

  it('treats messages differing only in numbers, quotes and spacing as one signature', () => {
    expect(signatureOf('Row "12"  missing')).toBe(signatureOf("row '99' missing"))
  })
})
