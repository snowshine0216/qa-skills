import { describe, it, expect } from 'vitest'
import { categorizeReservoirFailure } from '../../lib/xfAudit/xfReservoirCategorize.mjs'

describe('categorizeReservoirFailure — TIMEOUT (AC-CAT-2)', () => {
  it('classifies ETIMEDOUT', () => {
    const err = Object.assign(new Error('connection timed out'), { code: 'ETIMEDOUT' })
    expect(categorizeReservoirFailure(err)).toEqual({ category: 'TIMEOUT', message: 'connection timed out' })
  })

  it('classifies ECONNRESET as TIMEOUT', () => {
    const err = Object.assign(new Error('peer reset'), { code: 'ECONNRESET' })
    expect(categorizeReservoirFailure(err).category).toBe('TIMEOUT')
  })

  it('classifies ECONNABORTED as TIMEOUT', () => {
    const err = Object.assign(new Error('aborted'), { code: 'ECONNABORTED' })
    expect(categorizeReservoirFailure(err).category).toBe('TIMEOUT')
  })

  it('classifies AbortError by name', () => {
    const err = new Error('user abort')
    err.name = 'AbortError'
    expect(categorizeReservoirFailure(err).category).toBe('TIMEOUT')
  })

  it('classifies message-contains-"timeout" (case-insensitive)', () => {
    const err = new Error('request Timeout exceeded')
    expect(categorizeReservoirFailure(err).category).toBe('TIMEOUT')
  })
})

describe('categorizeReservoirFailure — PARSE_ERROR (AC-CAT-3)', () => {
  it('classifies SyntaxError instances', () => {
    const err = new SyntaxError('Unexpected end of JSON input')
    expect(categorizeReservoirFailure(err).category).toBe('PARSE_ERROR')
  })

  it('classifies plain Error with JSON.parse-style message', () => {
    let caught
    try { JSON.parse('not-json') } catch (e) { caught = e }
    expect(categorizeReservoirFailure(caught).category).toBe('PARSE_ERROR')
  })

  it('classifies plain Error whose message starts with "malformed"', () => {
    const err = new Error('malformed frontmatter at line 3')
    expect(categorizeReservoirFailure(err).category).toBe('PARSE_ERROR')
  })
})

describe('categorizeReservoirFailure — MISSING (AC-CAT-4)', () => {
  it('classifies ENOENT', () => {
    const err = Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' })
    expect(categorizeReservoirFailure(err).category).toBe('MISSING')
  })
})

describe('categorizeReservoirFailure — PROGRAMMING_ERROR (AC-CAT-5, AC-CAT-6)', () => {
  it('classifies TypeError', () => {
    expect(categorizeReservoirFailure(new TypeError('x is not a function')).category).toBe('PROGRAMMING_ERROR')
  })

  it('classifies ReferenceError', () => {
    expect(categorizeReservoirFailure(new ReferenceError('foo is not defined')).category).toBe('PROGRAMMING_ERROR')
  })

  it('classifies RangeError', () => {
    expect(categorizeReservoirFailure(new RangeError('out of range')).category).toBe('PROGRAMMING_ERROR')
  })

  it('falls back to PROGRAMMING_ERROR for unclassifiable Error (AC-CAT-6)', () => {
    const err = new Error('something weird')
    expect(categorizeReservoirFailure(err).category).toBe('PROGRAMMING_ERROR')
  })
})

describe('categorizeReservoirFailure — message preservation (AC-CAT-7)', () => {
  it('preserves normal message', () => {
    expect(categorizeReservoirFailure(new Error('boom')).message).toBe('boom')
  })

  it('falls through to String(err) when message is empty', () => {
    const err = new Error('')
    expect(categorizeReservoirFailure(err).message).toBe(String(err))
  })

  it('returns "<no message>" for null', () => {
    expect(categorizeReservoirFailure(null)).toEqual({ category: 'PROGRAMMING_ERROR', message: '<no message>' })
  })
})

describe('categorizeReservoirFailure — typed errors short-circuit before message-regex (AC-CAT-7 group)', () => {
  it('TypeError whose message contains "timeout" is PROGRAMMING_ERROR, not TIMEOUT', () => {
    expect(categorizeReservoirFailure(new TypeError('operation timeout exceeded')).category).toBe('PROGRAMMING_ERROR')
  })

  it('ReferenceError whose message contains "parse" is PROGRAMMING_ERROR, not PARSE_ERROR', () => {
    expect(categorizeReservoirFailure(new ReferenceError('cannot parse — variable undefined')).category).toBe('PROGRAMMING_ERROR')
  })
})

describe('categorizeReservoirFailure — no stack leak (AC-CAT-8)', () => {
  it('returns exactly { category, message } keys', () => {
    const err = new Error('boom')
    const result = categorizeReservoirFailure(err)
    expect(Object.keys(result).sort()).toEqual(['category', 'message'])
  })
})
