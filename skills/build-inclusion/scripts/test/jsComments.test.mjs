import { describe, it, expect } from 'vitest'
import { stripComments } from '../lib/jsComments.mjs'

describe('stripComments', () => {
  it('removes line and block comments (a block becomes one space)', () => {
    expect(stripComments('a = 1; // note\n/* block\n more */ b = 2;')).toBe('a = 1; \n  b = 2;')
  })
  it('does not join the identifiers around a block comment', () => {
    expect(stripComments('foo/* x */bar')).toBe('foo bar')
  })
  it('keeps comment markers inside strings', () => {
    expect(stripComments('u = "http://x"; s = \'/* no */\';')).toBe('u = "http://x"; s = \'/* no */\';')
  })
  it('keeps escaped quotes inside strings', () => {
    expect(stripComments('s = "a\\"// b"; // c')).toBe('s = "a\\"// b"; ')
  })
  it('keeps a regex literal containing //', () => {
    const src = 'var u=/^https?:\\/\\//;function applyNewSelectionFix(){return 1}'
    expect(stripComments(src)).toBe(src)
  })
  it('keeps a regex literal containing /* and a quote', () => {
    const src = "s=s.replace(/'/g,'');t=/a\\/*b/.test(x);function applyFix(){}"
    expect(stripComments(src)).toBe(src)
  })
  it('keeps a regex literal with / inside a character class', () => {
    const src = 'r=[/[/]/g, x]; // c'
    expect(stripComments(src)).toBe('r=[/[/]/g, x]; ')
  })
  it('treats / after an identifier, number or ) as division', () => {
    expect(stripComments('a = b / c; // x\nd = (e) / 2 /* y */;')).toBe('a = b / c; \nd = (e) / 2  ;')
  })
  it('detects a regex after a keyword', () => {
    const src = 'function f(){return /\\/\\/x/.test(s)}'
    expect(stripComments(src)).toBe(src)
  })
  it('keeps template literals, comment markers included', () => {
    const src = 'u = `http://${host}/* not */`; // c'
    expect(stripComments(src)).toBe('u = `http://${host}/* not */`; ')
  })
  it('strips comments inside template expressions and handles nesting', () => {
    const src = 'u = `a${ f({k: 1}) /* c */ + `in${x}` }b`;'
    expect(stripComments(src)).toBe('u = `a${ f({k: 1})   + `in${x}` }b`;')
  })
  it('lets a template literal span lines', () => {
    expect(stripComments('t = `l1 //\nl2`; // c')).toBe('t = `l1 //\nl2`; ')
  })
  it('ends an unterminated quoted string at the newline', () => {
    expect(stripComments('s = "abc\ny = 1; // c')).toBe('s = "abc\ny = 1; ')
  })
})
